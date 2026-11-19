// One Review per commit pushed to a pull request. It tracks the review job
// from the moment the webhook arrives until the result is posted.
import { model, Schema } from 'mongoose';
import {
  CATEGORIES,
  RISK_LEVELS,
  type ReviewResult,
  SEVERITIES,
} from '../schemas/review-result.schema.js';

export const REVIEW_STATUSES = ['queued', 'processing', 'completed', 'failed', 'skipped'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

// The step of the pipeline a review is in while it is being processed, in
// order. The dashboard draws these as the stations of a live pipeline.
export const REVIEW_STAGES = ['fetching', 'redacting', 'analyzing', 'posting'] as const;
export type ReviewStage = (typeof REVIEW_STAGES)[number];

export const PR_STATES = ['open', 'closed'] as const;
export type PrState = (typeof PR_STATES)[number];

// Why a changed file was left out of the review. `no_diff` covers files for
// which GitHub supplies no text diff: binaries and very large changes.
export const SKIP_REASONS = ['lockfile', 'generated', 'no_diff', 'size_limit'] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

export interface SkippedFile {
  filename: string;
  reason: SkipReason;
}

// Records where a secret was found, never the secret itself.
export interface SecretFinding {
  kind: string;
  file: string;
  line: number | null;
}

// Everything learned by analysing a pull request, stored as one unit.
export interface Analysis {
  result: ReviewResult;
  model: string;
  inputTokens: number;
  outputTokens: number;
  filesReviewed: number;
  skippedFiles: SkippedFile[];
  diffTruncated: boolean;
  redactedSecrets: SecretFinding[];
}

const issueSchema = new Schema(
  {
    file: { type: String, required: true },
    line: { type: Number, required: true },
    severity: { type: String, enum: SEVERITIES, required: true },
    category: { type: String, enum: CATEGORIES, required: true },
    comment: { type: String, required: true },
    suggestion: { type: String },
  },
  { _id: false },
);

const skippedFileSchema = new Schema(
  {
    filename: { type: String, required: true },
    reason: { type: String, enum: SKIP_REASONS, required: true },
  },
  { _id: false },
);

const secretFindingSchema = new Schema(
  {
    kind: { type: String, required: true },
    file: { type: String, required: true },
    line: { type: Number },
  },
  { _id: false },
);

const resultSchema = new Schema(
  {
    summary: { type: String, required: true },
    risk: { type: String, enum: RISK_LEVELS, required: true },
    score: { type: Number, required: true },
    issues: { type: [issueSchema], default: [] },
  },
  { _id: false },
);

const reviewSchema = new Schema(
  {
    installationId: { type: Number, required: true },
    repoId: { type: Number, required: true },
    repoFullName: { type: String, required: true },
    prNumber: { type: Number, required: true },
    prTitle: { type: String, required: true },
    prAuthor: { type: String, required: true },
    prUrl: { type: String, required: true },
    prState: { type: String, enum: PR_STATES, default: 'open', required: true },
    headSha: { type: String, required: true },
    status: { type: String, enum: REVIEW_STATUSES, default: 'queued', required: true },
    attempts: { type: Number, default: 0, required: true },
    // Where the review is in the pipeline, and since when. Kept after a failure
    // so the dashboard can show where it stopped; cleared on completion.
    stage: { type: String, enum: REVIEW_STAGES },
    stageAt: { type: Date },
    // Last failure message while retrying, final one once the review has failed.
    error: { type: String },
    skipReason: { type: String },
    // Set when the review is analysed; kept separately from `status` so a
    // retry after a GitHub failure does not pay for the model call again.
    result: { type: resultSchema },
    model: { type: String },
    inputTokens: { type: Number },
    outputTokens: { type: Number },
    filesReviewed: { type: Number },
    skippedFiles: { type: [skippedFileSchema], default: [] },
    diffTruncated: { type: Boolean },
    redactedSecrets: { type: [secretFindingSchema], default: [] },
    commentId: { type: Number },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  { timestamps: true },
);

// A commit is reviewed at most once, even if GitHub sends several events for it.
reviewSchema.index({ repoId: 1, prNumber: 1, headSha: 1 }, { unique: true });
// Serves the dashboard's "latest reviews for these repos" listing.
reviewSchema.index({ repoId: 1, createdAt: -1 });

export const ReviewModel = model('Review', reviewSchema);
