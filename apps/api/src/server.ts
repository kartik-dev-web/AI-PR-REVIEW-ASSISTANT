// API entrypoint: connects to dependencies, starts the HTTP server, and shuts
// everything down cleanly.
import { createApp } from './app.js';
import { env } from './config/index.js';
import { createGithubUserClient } from './integrations/github-user.js';
import { logger } from './lib/logger.js';
import { connectMongo, disconnectMongo } from './lib/mongo.js';
import { closeRedis } from './lib/redis.js';
import { onShutdown } from './lib/shutdown.js';
import { closeReviewQueue } from './queue/review.queue.js';
import { createServices } from './services/index.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

// Connect before listening so the first webhook never hits a half-ready process.
await connectMongo();

const services = createServices(
  createGithubUserClient({
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
    redirectUri: `${env.WEB_URL}/api/auth/github/callback`,
  }),
);

const server = createApp(services).listen(env.PORT, () => {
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
  // Live streams never finish on their own, so end them or the server would
  // wait for them until the shutdown deadline.
  services.events.closeAll();
  await closeHttpServer();
  await closeReviewQueue();
  await closeRedis();
  await disconnectMongo();
}, SHUTDOWN_TIMEOUT_MS);
