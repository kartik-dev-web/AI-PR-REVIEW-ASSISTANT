// Runs one review from start to finish: fetch the diff, clean it, ask the
// model, post the comment, and record every step on the Review.
import type { Logger } from 'pino';
import { PermanentReviewError } from '../errors/review-errors.js';
import type { GithubClient, PullRequestRef, PullRequestSnapshot } from '../integrations/github.js';
import type { LlmClient } from '../integrations/llm/types.js';
import type { Analysis, ReviewStage } from '../models/review.model.js';
import {
  findCommentIdForPr,
  findReviewById,
  markCompleted,
  markFailed,
  markProcessing,
  markRetrying,
  markSkipped,
  saveAnalysis,
  setStage,
  type StoredReview,
} from '../repositories/review.repository.js';
import { formatReviewComment, upsertSummaryComment } from './comment.service.js';
import { prepareDiff, renderDiff } from './diff.service.js';
import { analyzeDiff } from './llm.service.js';
import { announceReview } from './review-events.service.js';
import { redactSecrets } from './secrets.service.js';

export interface ReviewServiceDeps {
  github: GithubClient;
  llm: LlmClient;
}

export type ReviewOutcome = 'completed' | 'skipped';

// Stored on the review and shown in the UI, so long error bodies are cut.
const MAX_ERROR_CHARS = 500;

// A newer commit has its own review, so analysing an old one wastes a model
// call and would overwrite the newer summary with stale findings.
function reasonToSkip(review: StoredReview, pr: PullRequestSnapshot): string | null {
  if (pr.headSha !== review.headSha) return 'Superseded by a newer commit';
  if (pr.state === 'closed') return 'Pull request is closed';
  return null;
}

function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, MAX_ERROR_CHARS);
}

// Records that the review moved on to its next stage and tells the dashboards.
type EnterStage = (stage: ReviewStage) => Promise<void>;

export function createReviewService({ github, llm }: ReviewServiceDeps) {
  async function analyze(
    review: StoredReview,
    ref: PullRequestRef,
    enterStage: EnterStage,
  ): Promise<Analysis | string> {
    const pr = await github.getPullRequest(ref);
    const skipReason = reasonToSkip(review, pr);
    if (skipReason) return skipReason;

    await enterStage('redacting');
    const diff = prepareDiff(pr.files);
    if (diff.files.length === 0) return 'No reviewable files in this change';
    const redacted = redactSecrets(diff.files);

    await enterStage('analyzing');
    const analysis = await analyzeDiff(llm, {
      repoFullName: review.repoFullName,
      prTitle: review.prTitle,
      diffText: renderDiff(redacted.files),
      diffTruncated: diff.truncated,
    });

    return {
      ...analysis,
      filesReviewed: diff.files.length,
      skippedFiles: diff.skipped,
      diffTruncated: diff.truncated,
      redactedSecrets: redacted.findings,
    };
  }

  async function processReview(reviewId: string, log: Logger): Promise<ReviewOutcome> {
    const review = await findReviewById(reviewId);
    if (!review) throw new PermanentReviewError(`Review ${reviewId} does not exist`);
    if (review.status === 'completed' || review.status === 'skipped') {
      log.info({ status: review.status }, 'Review already finished');
      return review.status;
    }

    const enterStage: EnterStage = async (stage) => {
      await setStage(review.id, stage);
      await announceReview(review.id);
    };

    // A retry after a GitHub failure reuses the saved analysis rather than
    // paying for the model call again, so it starts at the last stage.
    await markProcessing(review.id, review.analysis ? 'posting' : 'fetching');
    await announceReview(review.id);
    const ref: PullRequestRef = {
      installationId: review.installationId,
      repoFullName: review.repoFullName,
      prNumber: review.prNumber,
    };

    let analysis = review.analysis;
    if (!analysis) {
      const outcome = await analyze(review, ref, enterStage);
      if (typeof outcome === 'string') {
        await markSkipped(review.id, outcome);
        await announceReview(review.id);
        log.info({ reason: outcome }, 'Review skipped');
        return 'skipped';
      }
      analysis = outcome;
      await saveAnalysis(review.id, analysis);
      await enterStage('posting');
    }

    const knownCommentId = await findCommentIdForPr(review.repoId, review.prNumber);
    const body = formatReviewComment(analysis, review.headSha);
    const commentId = await upsertSummaryComment(github, ref, body, knownCommentId);
    await markCompleted(review.id, commentId);
    await announceReview(review.id);

    log.info({ commentId, issues: analysis.result.issues.length }, 'Review completed');
    return 'completed';
  }

  async function recordFailure(
    reviewId: string,
    error: unknown,
    willRetry: boolean,
  ): Promise<void> {
    const message = describeError(error);
    if (willRetry) await markRetrying(reviewId, message);
    else await markFailed(reviewId, message);
    await announceReview(reviewId);
  }

  return { processReview, recordFailure };
}

export type ReviewService = ReturnType<typeof createReviewService>;
