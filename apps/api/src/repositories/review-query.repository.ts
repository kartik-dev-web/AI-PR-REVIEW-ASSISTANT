// Read-side queries for the dashboard. Every function takes the list of
// repository IDs the user may see, so nothing here can return another
// user's reviews.
import type { QueryFilter } from 'mongoose';
import {
  type PrState,
  ReviewModel,
  type ReviewStatus,
  type SecretFinding,
  type SkippedFile,
} from '../models/review.model.js';
import type { ReviewIssue, Severity } from '../schemas/review-result.schema.js';

export interface ReviewListItem {
  id: string;
  repoId: number;
  repoFullName: string;
  prNumber: number;
  prTitle: string;
  prAuthor: string;
  prUrl: string;
  prState: PrState;
  headSha: string;
  status: ReviewStatus;
  attempts: number;
  error: string | null;
  skipReason: string | null;
  risk: Severity | null;
  score: number | null;
  issueCount: number;
  createdAt: Date;
  completedAt: Date | null;
}

export interface ReviewDetail extends ReviewListItem {
  summary: string | null;
  issues: ReviewIssue[];
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  filesReviewed: number | null;
  skippedFiles: SkippedFile[];
  diffTruncated: boolean;
  redactedSecrets: SecretFinding[];
}

export interface ReviewFilter {
  repoIds: number[];
  risk?: Severity | undefined;
  status?: ReviewStatus | undefined;
  search?: string | undefined;
}

export interface RawStats {
  totalReviews: number;
  failedReviews: number;
  averageScore: number | null;
  highRiskPrs: number;
  openIssues: number;
}

export interface ScorePoint {
  id: string;
  prNumber: number;
  headSha: string;
  score: number;
  risk: Severity;
  createdAt: Date;
}

type ReviewDoc = NonNullable<Awaited<ReturnType<typeof findOneLean>>>;

function findOneLean(id: string) {
  return ReviewModel.findById(id).lean();
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toListItem(doc: ReviewDoc): ReviewListItem {
  return {
    id: String(doc._id),
    repoId: doc.repoId,
    repoFullName: doc.repoFullName,
    prNumber: doc.prNumber,
    prTitle: doc.prTitle,
    prAuthor: doc.prAuthor,
    prUrl: doc.prUrl,
    prState: doc.prState,
    headSha: doc.headSha,
    status: doc.status,
    attempts: doc.attempts,
    error: doc.error ?? null,
    skipReason: doc.skipReason ?? null,
    risk: doc.result?.risk ?? null,
    score: doc.result?.score ?? null,
    issueCount: doc.result?.issues.length ?? 0,
    createdAt: doc.createdAt,
    completedAt: doc.completedAt ?? null,
  };
}

function buildQuery(filter: ReviewFilter): QueryFilter<ReviewDoc> {
  const query: QueryFilter<ReviewDoc> = { repoId: { $in: filter.repoIds } };
  if (filter.risk) query['result.risk'] = filter.risk;
  if (filter.status) query.status = filter.status;
  if (filter.search) {
    // Escaped because the text comes from the user and is used as a pattern.
    const pattern = new RegExp(escapeRegex(filter.search), 'i');
    query.$or = [{ prTitle: pattern }, { prAuthor: pattern }, { repoFullName: pattern }];
  }
  return query;
}

export async function listReviews(
  filter: ReviewFilter,
  page: number,
  limit: number,
): Promise<{ items: ReviewListItem[]; total: number }> {
  const query = buildQuery(filter);
  const [docs, total] = await Promise.all([
    ReviewModel.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ReviewModel.countDocuments(query),
  ]);
  return { items: docs.map(toListItem), total };
}

export async function findReviewDetail(id: string): Promise<ReviewDetail | null> {
  const doc = await findOneLean(id);
  if (!doc) return null;
  return {
    ...toListItem(doc),
    summary: doc.result?.summary ?? null,
    issues: (doc.result?.issues ?? []).map((issue) => ({
      file: issue.file,
      line: issue.line,
      severity: issue.severity,
      category: issue.category,
      comment: issue.comment,
      suggestion: issue.suggestion ?? null,
    })),
    model: doc.model ?? null,
    inputTokens: doc.inputTokens ?? null,
    outputTokens: doc.outputTokens ?? null,
    filesReviewed: doc.filesReviewed ?? null,
    skippedFiles: doc.skippedFiles.map(({ filename, reason }) => ({ filename, reason })),
    diffTruncated: doc.diffTruncated ?? false,
    redactedSecrets: doc.redactedSecrets.map(({ kind, file, line }) => ({
      kind,
      file,
      line: line ?? null,
    })),
  };
}

interface LatestPerPrTotals {
  averageScore: number | null;
  highRiskPrs: number;
  openIssues: number;
}

// A PR is reviewed once per pushed commit, but only its latest review says
// where it stands now. Averages and issue counts therefore look at the latest
// completed review of each PR, so a PR with ten pushes counts once.
async function totalsForLatestReviews(repoIds: number[]): Promise<LatestPerPrTotals> {
  const [totals] = await ReviewModel.aggregate<LatestPerPrTotals>([
    { $match: { repoId: { $in: repoIds }, status: 'completed' } },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: { repoId: '$repoId', prNumber: '$prNumber' },
        score: { $first: '$result.score' },
        risk: { $first: '$result.risk' },
        prState: { $first: '$prState' },
        issueCount: { $first: { $size: { $ifNull: ['$result.issues', []] } } },
      },
    },
    {
      $group: {
        _id: null,
        averageScore: { $avg: '$score' },
        highRiskPrs: {
          $sum: {
            $cond: [{ $and: [{ $eq: ['$prState', 'open'] }, { $eq: ['$risk', 'high'] }] }, 1, 0],
          },
        },
        openIssues: { $sum: { $cond: [{ $eq: ['$prState', 'open'] }, '$issueCount', 0] } },
      },
    },
    { $project: { _id: 0 } },
  ]);
  return totals ?? { averageScore: null, highRiskPrs: 0, openIssues: 0 };
}

export async function computeStats(repoIds: number[]): Promise<RawStats> {
  const [totalReviews, failedReviews, latest] = await Promise.all([
    ReviewModel.countDocuments({ repoId: { $in: repoIds }, status: 'completed' }),
    ReviewModel.countDocuments({ repoId: { $in: repoIds }, status: 'failed' }),
    totalsForLatestReviews(repoIds),
  ]);
  return { totalReviews, failedReviews, ...latest };
}

// Oldest first, because the dashboard draws it left to right.
export async function listScoreHistory(repoId: number, limit: number): Promise<ScorePoint[]> {
  const docs = await ReviewModel.find({ repoId, status: 'completed' })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
  return docs.reverse().flatMap((doc) =>
    doc.result
      ? [
          {
            id: String(doc._id),
            prNumber: doc.prNumber,
            headSha: doc.headSha,
            score: doc.result.score,
            risk: doc.result.risk,
            createdAt: doc.createdAt,
          },
        ]
      : [],
  );
}

// Only a failed review can be retried; the status check is part of the update
// so two quick clicks cannot both succeed. The saved analysis is kept, which
// lets a review that failed while posting skip the model call.
export async function resetFailedReview(id: string): Promise<boolean> {
  const result = await ReviewModel.updateOne(
    { _id: id, status: 'failed' },
    { $set: { status: 'queued', attempts: 0 }, $unset: { error: '', completedAt: '' } },
  );
  return result.modifiedCount === 1;
}
