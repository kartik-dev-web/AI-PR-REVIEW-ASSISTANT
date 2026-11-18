// The BullMQ queue that carries review jobs from the API to the worker.
import { Queue } from 'bullmq';
import { env } from '../config/index.js';
import { REVIEW_QUEUE_NAME, redisConnection, type ReviewJobData } from './review-job.js';

const MAX_ATTEMPTS = 3;
// Completed jobs are only needed briefly for debugging; failed jobs are kept
// so they stay visible and can be retried.
const COMPLETED_JOBS_KEPT = 1_000;

export const reviewQueue = new Queue<ReviewJobData>(REVIEW_QUEUE_NAME, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: MAX_ATTEMPTS,
    // With the 5s default, retries wait 5s then 10s: long enough to ride out a
    // brief GitHub or LLM outage without leaving the PR author waiting for minutes.
    backoff: { type: 'exponential', delay: env.REVIEW_RETRY_BACKOFF_MS },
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
