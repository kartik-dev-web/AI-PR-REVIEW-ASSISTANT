// API entrypoint: connects to dependencies, starts the HTTP server, and shuts
// everything down cleanly.
import { createApp } from './app.js';
import { env } from './config/index.js';
import { logger } from './lib/logger.js';
import { connectMongo, disconnectMongo } from './lib/mongo.js';
import { onShutdown } from './lib/shutdown.js';
import { closeReviewQueue } from './queue/review.queue.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

// Connect before listening so the first webhook never hits a half-ready process.
await connectMongo();

const server = createApp().listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'API listening');
});

function closeHttpServer(): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

onShutdown(async () => {
  // Stop accepting requests first, then release what those requests used.
  await closeHttpServer();
  await closeReviewQueue();
  await disconnectMongo();
}, SHUTDOWN_TIMEOUT_MS);
