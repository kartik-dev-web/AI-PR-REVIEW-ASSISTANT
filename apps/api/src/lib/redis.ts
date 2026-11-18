// Shared Redis connection for sessions and caches. The job queue manages its
// own connections, so this one never carries BullMQ traffic.
import { Redis } from 'ioredis';
import { env } from '../config/index.js';
import { logger } from './logger.js';

export const redis = new Redis(env.REDIS_URL);

// Without a listener, a dropped connection would crash the process with an
// unhandled 'error' event; ioredis reconnects on its own.
redis.on('error', (err: unknown) => {
  logger.error({ err }, 'Redis connection error');
});

export async function closeRedis(): Promise<void> {
  await redis.quit();
}
