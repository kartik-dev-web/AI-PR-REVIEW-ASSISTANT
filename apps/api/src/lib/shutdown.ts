// Runs cleanup once when the process is asked to stop, with a deadline. Shared
// by the API and the worker so both shut down the same way.
import { logger } from './logger.js';

export function onShutdown(cleanup: () => Promise<void>, timeoutMs: number): void {
  let started = false;

  const handle = (signal: NodeJS.Signals): void => {
    // A second Ctrl+C or SIGTERM must not start a second cleanup.
    if (started) return;
    started = true;
    logger.info({ signal }, 'Shutting down');

    // Hosting platforms send SIGKILL shortly after SIGTERM; exit on our own
    // terms instead of waiting forever on a stuck connection.
    const forceExit = setTimeout(() => {
      logger.error('Shutdown timed out, forcing exit');
      process.exit(1);
    }, timeoutMs);
    forceExit.unref();

    cleanup().then(
      () => process.exit(0),
      (err: unknown) => {
        logger.error({ err }, 'Error during shutdown');
        process.exit(1);
      },
    );
  };

  process.on('SIGTERM', handle);
  process.on('SIGINT', handle);
}
