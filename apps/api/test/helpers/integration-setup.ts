// Runs around every integration test file: connects to the real MongoDB and
// Redis from docker-compose and resets their state between tests.
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { connectMongo, disconnectMongo } from '../../src/lib/mongo.js';
import { closeRedis, redis } from '../../src/lib/redis.js';
import { closeReviewQueue, reviewQueue } from '../../src/queue/review.queue.js';

beforeAll(async () => {
  await connectMongo();
  // Unique indexes carry the dedupe guarantees, so they must exist before
  // the first test writes anything.
  await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
});

beforeEach(async () => {
  await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
  await reviewQueue.obliterate({ force: true });
  const sessionKeys = await redis.keys('session:*');
  if (sessionKeys.length > 0) await redis.del(...sessionKeys);
});

afterAll(async () => {
  await closeReviewQueue();
  await closeRedis();
  await disconnectMongo();
});
