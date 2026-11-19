// All MongoDB access for reviews. Services call these functions and never
// touch the Mongoose model directly.
import {
  type Analysis,
  type PrState,
  ReviewModel,
  type ReviewStage,
  type ReviewStatus,
} from '../models/review.model.js';

export interface NewReview {
  installationId: number;
  repoId: number;
  repoFullName: string;
  prNumber: number;
  prTitle: string;
  prAuthor: string;
  prUrl: string;
  headSha: string;
}

export interface ReviewRef {
  id: string;
  status: ReviewStatus;
}

export interface StoredReview extends NewReview, ReviewRef {
  // Present once the model has analysed the PR; lets a retry skip that work.
  analysis: Analysis | null;
}

// Returns the review for this commit, creating it as `queued` if it does not
// exist yet. An atomic upsert means two events for the same commit can never
// create two reviews.
export async function findOrCreateReview(input: NewReview): Promise<ReviewRef> {
  const { repoId, prNumber, headSha, ...details } = input;
  const review = await ReviewModel.findOneAndUpdate(
    { repoId, prNumber, headSha },
    { $setOnInsert: details },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
  return { id: review.id, status: review.status };
}

export async function setPrState(repoId: number, prNumber: number, state: PrState): Promise<void> {
  await ReviewModel.updateMany({ repoId, prNumber }, { prState: state });
}

export async function findReviewById(id: string): Promise<StoredReview | null> {
  const doc = await ReviewModel.findById(id).lean();
  if (!doc) return null;

  const analysis: Analysis | null =
    doc.result && doc.model
      ? {
          result: {
            summary: doc.result.summary,
            risk: doc.result.risk,
            score: doc.result.score,
            issues: doc.result.issues.map((issue) => ({
              file: issue.file,
              line: issue.line,
              severity: issue.severity,
              category: issue.category,
              comment: issue.comment,
              suggestion: issue.suggestion ?? null,
            })),
          },
          model: doc.model,
          inputTokens: doc.inputTokens ?? 0,
          outputTokens: doc.outputTokens ?? 0,
          filesReviewed: doc.filesReviewed ?? 0,
          skippedFiles: doc.skippedFiles,
          diffTruncated: doc.diffTruncated ?? false,
          redactedSecrets: doc.redactedSecrets.map((secret) => ({
            kind: secret.kind,
            file: secret.file,
            line: secret.line ?? null,
          })),
        }
      : null;

  return {
    id: String(doc._id),
    status: doc.status,
    installationId: doc.installationId,
    repoId: doc.repoId,
    repoFullName: doc.repoFullName,
    prNumber: doc.prNumber,
    prTitle: doc.prTitle,
    prAuthor: doc.prAuthor,
    prUrl: doc.prUrl,
    headSha: doc.headSha,
    analysis,
  };
}

// The comment ID of any earlier review of this PR, so a new commit updates the
// existing summary instead of adding another one.
export async function findCommentIdForPr(repoId: number, prNumber: number): Promise<number | null> {
  const review = await ReviewModel.findOne({ repoId, prNumber, commentId: { $exists: true } })
    .sort({ updatedAt: -1 })
    .select('commentId')
    .lean();
  return review?.commentId ?? null;
}

// Starts an attempt. It begins at `stage`, which is later than the first when
// the model's answer was already saved by an earlier attempt.
export async function markProcessing(id: string, stage: ReviewStage): Promise<void> {
  const now = new Date();
  await ReviewModel.updateOne(
    { _id: id },
    {
      $set: { status: 'processing', startedAt: now, stage, stageAt: now },
      $inc: { attempts: 1 },
      $unset: { error: '' },
    },
  );
}

export async function setStage(id: string, stage: ReviewStage): Promise<void> {
  await ReviewModel.updateOne({ _id: id }, { $set: { stage, stageAt: new Date() } });
}

export async function saveAnalysis(id: string, analysis: Analysis): Promise<void> {
  await ReviewModel.updateOne(
    { _id: id },
    {
      $set: {
        result: analysis.result,
        model: analysis.model,
        inputTokens: analysis.inputTokens,
        outputTokens: analysis.outputTokens,
        filesReviewed: analysis.filesReviewed,
        skippedFiles: analysis.skippedFiles,
        diffTruncated: analysis.diffTruncated,
        redactedSecrets: analysis.redactedSecrets,
      },
    },
  );
}

// A finished review is no longer anywhere in the pipeline.
export async function markCompleted(id: string, commentId: number): Promise<void> {
  await ReviewModel.updateOne(
    { _id: id },
    {
      $set: { status: 'completed', commentId, completedAt: new Date() },
      $unset: { error: '', stage: '', stageAt: '' },
    },
  );
}

export async function markSkipped(id: string, reason: string): Promise<void> {
  await ReviewModel.updateOne(
    { _id: id },
    {
      $set: { status: 'skipped', skipReason: reason, completedAt: new Date() },
      $unset: { stage: '', stageAt: '' },
    },
  );
}

// Between attempts the review shows as queued, with the last error, so the
// dashboard can tell "waiting to retry" apart from "never started". The stage
// is kept on purpose: it records where the attempt stopped.
export async function markRetrying(id: string, error: string): Promise<void> {
  await ReviewModel.updateOne({ _id: id }, { $set: { status: 'queued', error } });
}

export async function markFailed(id: string, error: string): Promise<void> {
  await ReviewModel.updateOne(
    { _id: id },
    { $set: { status: 'failed', error, completedAt: new Date() } },
  );
}
