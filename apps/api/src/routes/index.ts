// Maps URLs to controllers. Route files contain wiring only.
import { Router } from 'express';
import { getHealth } from '../controllers/health.controller.js';
import type { Services } from '../services/index.js';
import { createAuthRoutes } from './auth.routes.js';
import { createDashboardRoutes } from './dashboard.routes.js';
import { webhookRoutes } from './webhook.routes.js';

export function createRoutes(services: Services): Router {
  const routes = Router();

  routes.get('/health', getHealth);
  routes.use('/webhooks', webhookRoutes);
  routes.use(createAuthRoutes(services.auth));
  routes.use(createDashboardRoutes(services));

  return routes;
}
