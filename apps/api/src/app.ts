// Builds the Express app without starting it, so tests can exercise the full
// middleware stack through supertest without opening a port.
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/index.js';
import type { GithubUserClient } from './integrations/github-user.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestLogger } from './middleware/request-logger.js';
import { createRoutes } from './routes/index.js';
import { createAccessService } from './services/access.service.js';
import { createAuthService } from './services/auth.service.js';
import { createReviewQueryService } from './services/review-query.service.js';
import { createStatsService } from './services/stats.service.js';

export interface AppDeps {
  githubUser: GithubUserClient;
}

export function createApp({ githubUser }: AppDeps): Express {
  const access = createAccessService(githubUser);
  const services = {
    auth: createAuthService(githubUser),
    access,
    reviews: createReviewQueryService(access),
    stats: createStatsService(access),
  };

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
