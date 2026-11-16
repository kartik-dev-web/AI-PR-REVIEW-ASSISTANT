// Maps URLs to controllers. Route files contain wiring only.
import { Router } from 'express';
import { getHealth } from '../controllers/health.controller.js';

export const routes = Router();

routes.get('/health', getHealth);
