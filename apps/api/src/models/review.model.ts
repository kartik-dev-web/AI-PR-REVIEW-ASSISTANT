// One Review per commit pushed to a pull request. It tracks the review job
// from the moment the webhook arrives until the result is posted.
import { model, Schema } from 'mongoose';

export const REVIEW_STATUSES = ['queued', 'processing', 'completed', 'failed', 'skipped'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const PR_STATES = ['open', 'closed'] as const;
export type PrState = (typeof PR_STATES)[number];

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
  },
  { timestamps: true },
);

// A commit is reviewed at most once, even if GitHub sends several events for it.
reviewSchema.index({ repoId: 1, prNumber: 1, headSha: 1 }, { unique: true });
// Serves the dashboard's "latest reviews for these repos" listing.
reviewSchema.index({ repoId: 1, createdAt: -1 });

export const ReviewModel = model('Review', reviewSchema);
