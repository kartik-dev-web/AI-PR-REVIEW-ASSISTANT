// HTTP edge of the GitHub webhook: authenticates the request, then hands the
// event to the webhook service. All decisions about the event live there.
import type { RequestHandler } from 'express';
import { env } from '../config/index.js';
import { UnauthorizedError, ValidationError } from '../errors/app-error.js';
import { parseOrThrow } from '../lib/validation.js';
import { webhookHeadersSchema } from '../schemas/github-webhook.schema.js';
import { isValidSignature } from '../services/webhook-signature.js';
import { handleGithubWebhook } from '../services/webhook.service.js';

function parseJson(rawBody: Buffer): unknown {
  try {
    return JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new ValidationError('Webhook body is not valid JSON');
  }
}

export const receiveGithubWebhook: RequestHandler = async (req, res) => {
  const headers = parseOrThrow(webhookHeadersSchema, req.headers, 'webhook headers');

  // The route uses a raw body parser because the signature covers the exact
  // bytes GitHub sent. Anything else means the content type was not JSON.
  const rawBody: unknown = req.body;
  if (!Buffer.isBuffer(rawBody)) {
    throw new ValidationError('Webhook body must be sent as application/json');
  }

  if (!isValidSignature(rawBody, headers['x-hub-signature-256'], env.GITHUB_WEBHOOK_SECRET)) {
    throw new UnauthorizedError('Invalid webhook signature');
  }

  const deliveryId = headers['x-github-delivery'];
  const event = headers['x-github-event'];
  const outcome = await handleGithubWebhook({ deliveryId, event, payload: parseJson(rawBody) });

  req.log.info({ deliveryId, event, outcome }, 'Webhook handled');
  res.json({ status: outcome });
};
