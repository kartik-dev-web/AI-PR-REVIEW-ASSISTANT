// Builds GitHub webhook requests for tests, signed the same way GitHub signs them.
import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import request, { type Response } from 'supertest';
import { env } from '../../src/config/index.js';
import type { PullRequestEvent } from '../../src/schemas/github-webhook.schema.js';
import { signPayload } from '../../src/services/webhook-signature.js';

export function pullRequestEvent(overrides: Partial<PullRequestEvent> = {}): PullRequestEvent {
  return {
    action: 'opened',
    number: 42,
    pull_request: {
      title: 'Add login rate limiting',
      html_url: 'https://github.com/acme/shop/pull/42',
      draft: false,
      head: { sha: 'a1b2c3d4e5f6' },
      user: { login: 'octocat' },
    },
    repository: { id: 1001, full_name: 'acme/shop' },
    installation: { id: 7 },
    ...overrides,
  };
}

interface DeliveryOptions {
  event?: string;
  deliveryId?: string;
  signature?: string;
}

export function deliverWebhook(
  app: Express,
  payload: unknown,
  options: DeliveryOptions = {},
): Promise<Response> {
  const body = JSON.stringify(payload);
  const signature = options.signature ?? signPayload(Buffer.from(body), env.GITHUB_WEBHOOK_SECRET);

  return request(app)
    .post('/webhooks/github')
    .set('content-type', 'application/json')
    .set('x-github-event', options.event ?? 'pull_request')
    .set('x-github-delivery', options.deliveryId ?? randomUUID())
    .set('x-hub-signature-256', signature)
    .send(body);
}
