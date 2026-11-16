// API entrypoint: connects to dependencies, starts the HTTP server, and shuts
// everything down cleanly.
import { createApp } from './app.js';
import { env } from './config/index.js';
import { logger } from './lib/logger.js';
import { connectMongo, disconnectMongo } from './lib/mongo.js';
import { closeReviewQueue } from './queue/review.queue.js';

// Hosting platforms send SIGKILL shortly after SIGTERM; give in-flight
// requests a bounded window instead of waiting forever on a stuck socket.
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

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  logger.info({ signal }, 'Shutting down');

  const forceExit = setTimeout(() => {
    logger.error('Shutdown timed out, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  try {
    // Stop accepting requests first, then release what those requests used.
    await closeHttpServer();
    await closeReviewQueue();
    await disconnectMongo();
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'Error during shutdown');
    process.exit(1);
  }
}

process.on('SIGTERM', (signal) => void shutdown(signal));
process.on('SIGINT', (signal) => void shutdown(signal));
