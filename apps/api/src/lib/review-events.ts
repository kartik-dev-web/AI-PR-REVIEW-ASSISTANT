// Carries "this review changed" notices from wherever the change happens (the
// worker, the webhook, a retry) to every API instance that has dashboards
// connected, through Redis pub/sub.
import type { Redis } from 'ioredis';
import { env } from '../config/index.js';
import { type ReviewListItem, reviewListItemSchema } from '../schemas/review-event.schema.js';
import { logger } from './logger.js';
import { redis } from './redis.js';

// Pub/sub channels are shared by every Redis database, so the environment name
// keeps a test run from leaking events into a development server.
export const REVIEW_EVENTS_CHANNEL = `review-events:${env.NODE_ENV}`;

type Handler = (item: ReviewListItem) => void;

export interface ReviewEventBus {
  publish(item: ReviewListItem): Promise<void>;
  // Resolves once the subscription is active, so nothing published afterwards
  // can be missed. The returned function stops listening.
  subscribe(handler: Handler): Promise<() => void>;
}

const handlers = new Set<Handler>();
let connection: Redis | null = null;
let ready: Promise<void> | null = null;

function dispatch(message: string): void {
  let item: ReviewListItem;
  try {
    item = reviewListItemSchema.parse(JSON.parse(message));
  } catch (err) {
    logger.warn({ err }, 'Ignoring malformed review event');
    return;
  }
  for (const handler of handlers) {
    try {
      handler(item);
    } catch (err) {
      // One broken listener must not stop the others from hearing the event.
      logger.error({ err }, 'Review event handler failed');
    }
  }
}

// A Redis connection that has subscribed can do nothing else, so listening
// uses its own connection, opened for the first listener and closed after the last.
function startListening(): Promise<void> {
  const subscriber = redis.duplicate();
  subscriber.on('error', (err: unknown) => {
    logger.error({ err }, 'Review event connection error');
  });
  subscriber.on('message', (_channel: string, message: string) => {
    dispatch(message);
  });
  connection = subscriber;
  return subscriber.subscribe(REVIEW_EVENTS_CHANNEL).then(() => undefined);
}

function stopListening(): void {
  connection?.disconnect();
  connection = null;
  ready = null;
}

export const reviewEvents: ReviewEventBus = {
  async publish(item) {
    await redis.publish(REVIEW_EVENTS_CHANNEL, JSON.stringify(item));
  },

  async subscribe(handler) {
    handlers.add(handler);
    ready ??= startListening();
    try {
      await ready;
    } catch (err) {
      handlers.delete(handler);
      if (handlers.size === 0) stopListening();
      throw err;
    }
    return () => {
      handlers.delete(handler);
      if (handlers.size === 0) stopListening();
    };
  },
};
