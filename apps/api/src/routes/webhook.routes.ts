// Routes for inbound webhooks.
import express, { Router } from 'express';
import { receiveGithubWebhook } from '../controllers/webhook.controller.js';
import { rateLimitPerMinute } from '../middleware/rate-limit.js';

// Generous enough for a burst of pushes across many repositories, but low
// enough to blunt someone hammering the endpoint with unsigned requests.
const WEBHOOKS_PER_MINUTE = 300;
// pull_request payloads are well under 1 MB; GitHub's own cap is 25 MB.
const MAX_BODY_SIZE = '5mb';

export const webhookRoutes = Router();

webhookRoutes.post(
  '/github',
  rateLimitPerMinute(WEBHOOKS_PER_MINUTE),
  express.raw({ type: 'application/json', limit: MAX_BODY_SIZE }),
  receiveGithubWebhook,
);
