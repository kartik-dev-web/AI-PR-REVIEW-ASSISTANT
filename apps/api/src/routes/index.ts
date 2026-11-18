// Maps URLs to controllers. Route files contain wiring only.
import { Router } from 'express';
import { getHealth } from '../controllers/health.controller.js';
import { webhookRoutes } from './webhook.routes.js';

export const routes = Router();

routes.get('/health', getHealth);
routes.use('/webhooks', webhookRoutes);
