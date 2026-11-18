// The BullMQ queue that carries review jobs from the API to the worker.
import { Queue } from 'bullmq';
import { env } from '../config/index.js';

export const REVIEW_QUEUE_NAME = 'reviews';

export interface ReviewJobData {
  reviewId: string;
}

const MAX_ATTEMPTS = 3;
// Retries wait 5s, then 10s: long enough to ride out a brief GitHub or
// Anthropic outage without leaving the PR author waiting for minutes.
const BACKOFF_BASE_MS = 5_000;
// Completed jobs are only needed briefly for debugging; failed jobs are kept
// so they stay visible and can be retried.
const COMPLETED_JOBS_KEPT = 1_000;

export const reviewQueue = new Queue<ReviewJobData>(REVIEW_QUEUE_NAME, {
  connection: { url: env.REDIS_URL },
  defaultJobOptions: {
    attempts: MAX_ATTEMPTS,
    backoff: { type: 'exponential', delay: BACKOFF_BASE_MS },
    removeOnComplete: { count: COMPLETED_JOBS_KEPT },
  },
});

export async function enqueueReview(reviewId: string): Promise<void> {
  // Using the review ID as the job ID makes enqueueing idempotent: BullMQ
  // ignores a second job with the same ID.
  await reviewQueue.add('review', { reviewId }, { jobId: reviewId });
}

export async function closeReviewQueue(): Promise<void> {
  await reviewQueue.close();
}
