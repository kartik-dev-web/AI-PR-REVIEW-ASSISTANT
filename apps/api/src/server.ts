// API entrypoint: starts the HTTP server and shuts it down cleanly.
import { createApp } from './app.js';
import { env } from './config/index.js';
import { logger } from './lib/logger.js';

// Hosting platforms send SIGKILL shortly after SIGTERM; give in-flight
// requests a bounded window instead of waiting forever on a stuck socket.
const SHUTDOWN_TIMEOUT_MS = 10_000;

const server = createApp().listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'API listening');
});

function shutdown(signal: NodeJS.Signals): void {
  logger.info({ signal }, 'Shutting down');

  const forceExit = setTimeout(() => {
    logger.error('Shutdown timed out, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  server.close((err) => {
    if (err) {
      logger.error({ err }, 'Error while closing HTTP server');
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
