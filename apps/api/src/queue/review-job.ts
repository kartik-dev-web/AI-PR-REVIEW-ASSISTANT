// Definitions shared by the side that adds review jobs (API) and the side that
// runs them (worker), kept apart from the Queue instance so the worker does
// not open a producer connection it never uses.
import type { ConnectionOptions } from 'bullmq';
import { env } from '../config/index.js';

export const REVIEW_QUEUE_NAME = 'reviews';

export interface ReviewJobData {
  reviewId: string;
}

export const redisConnection: ConnectionOptions = { url: env.REDIS_URL };
