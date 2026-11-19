// Builds the Express app without starting it, so tests can exercise the full
// middleware stack through supertest without opening a port.
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/index.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestLogger } from './middleware/request-logger.js';
import { createRoutes } from './routes/index.js';
import type { Services } from './services/index.js';

export function createApp(services: Services): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.use(helmet());
  app.use(requestLogger);
  app.use(createRoutes(services));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
