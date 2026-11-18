// The BullMQ worker: pulls review jobs off the queue and hands them to the
// review service. It owns the retry bookkeeping so the service stays unaware
// of BullMQ.
import { UnrecoverableError, Worker } from 'bullmq';
import { PermanentReviewError } from '../errors/review-errors.js';
import { logger } from '../lib/logger.js';
import type { ReviewService } from '../services/review.service.js';
import { REVIEW_QUEUE_NAME, redisConnection, type ReviewJobData } from './review-job.js';

// One at a time on purpose. Two reviews of the same pull request running
// together would each find no existing comment and both create one, breaking
// the one-summary-comment rule. It also keeps the request rate low enough for
// free-tier LLM limits. Running several worker processes would need a per-PR
// lock instead.
const CONCURRENCY = 1;

export function startReviewWorker(service: ReviewService): Worker<ReviewJobData> {
  const worker = new Worker<ReviewJobData>(
    REVIEW_QUEUE_NAME,
    async (job) => {
      const { reviewId } = job.data;
      const log = logger.child({ jobId: job.id, reviewId });

      try {
        await service.processReview(reviewId, log);
      } catch (err) {
        const attempt = job.attemptsMade + 1;
        const permanent = err instanceof PermanentReviewError;
        const isLastAttempt = attempt >= (job.opts.attempts ?? 1);
        log.error({ err, attempt }, 'Review attempt failed');

        await service.recordFailure(reviewId, err, !permanent && !isLastAttempt);
        // UnrecoverableError tells BullMQ not to spend the remaining attempts.
        if (permanent) throw new UnrecoverableError(err.message);
        throw err;
      }
    },
    { connection: redisConnection, concurrency: CONCURRENCY },
  );

  worker.on('error', (err) => {
    logger.error({ err }, 'Worker error');
  });
  return worker;
}
