// Maps URLs to controllers. Route files contain wiring only.
import { Router } from 'express';
import { getHealth } from '../controllers/health.controller.js';
import type { AccessService } from '../services/access.service.js';
import type { AuthService } from '../services/auth.service.js';
import type { ReviewQueryService } from '../services/review-query.service.js';
import type { StatsService } from '../services/stats.service.js';
import { createAuthRoutes } from './auth.routes.js';
import { createDashboardRoutes } from './dashboard.routes.js';
import { webhookRoutes } from './webhook.routes.js';

export interface Services {
  auth: AuthService;
  access: AccessService;
  reviews: ReviewQueryService;
  stats: StatsService;
}

export function createRoutes(services: Services): Router {
  const routes = Router();

  routes.get('/health', getHealth);
  routes.use('/webhooks', webhookRoutes);
  routes.use(createAuthRoutes(services.auth));
  routes.use(createDashboardRoutes(services));

  return routes;
}
