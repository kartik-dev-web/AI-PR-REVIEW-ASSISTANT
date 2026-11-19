// The Redis-backed event bus, against a real Redis.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { redis } from '../../src/lib/redis.js';
import { REVIEW_EVENTS_CHANNEL, reviewEvents } from '../../src/lib/review-events.js';
import type { ReviewListItem } from '../../src/schemas/review-event.schema.js';
import { reviewItem } from '../helpers/review-items.js';

const stops: (() => void)[] = [];

async function listen(handler: (item: ReviewListItem) => void) {
  const stop = await reviewEvents.subscribe(handler);
  stops.push(stop);
  return stop;
}

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

describe('reviewEvents', () => {
  it('delivers a published review to a subscriber, with its dates restored', async () => {
    const received: ReviewListItem[] = [];
    await listen((item) => received.push(item));
    const item = reviewItem({ status: 'processing', completedAt: null });

    await reviewEvents.publish(item);

    await vi.waitFor(() => {
      expect(received).toHaveLength(1);
    });
    expect(received[0]).toEqual(item);
    expect(received[0]?.createdAt).toBeInstanceOf(Date);
  });

  it('delivers to every subscriber through one shared connection', async () => {
    const first: ReviewListItem[] = [];
    const second: ReviewListItem[] = [];
    await listen((item) => first.push(item));
    await listen((item) => second.push(item));

    await reviewEvents.publish(reviewItem());

    await vi.waitFor(() => {
      expect(first).toHaveLength(1);
      expect(second).toHaveLength(1);
    });
  });

  it('stops delivering after a subscriber unsubscribes', async () => {
    const received: ReviewListItem[] = [];
    const stop = await listen((item) => received.push(item));
    const other: ReviewListItem[] = [];
    await listen((item) => other.push(item));

    stop();
    await reviewEvents.publish(reviewItem());

    await vi.waitFor(() => {
      expect(other).toHaveLength(1);
    });
    expect(received).toHaveLength(0);
  });

  it('ignores a malformed message and keeps working', async () => {
    const received: ReviewListItem[] = [];
    await listen((item) => received.push(item));

    await redis.publish(REVIEW_EVENTS_CHANNEL, 'this is not json');
    await redis.publish(REVIEW_EVENTS_CHANNEL, JSON.stringify({ id: 'missing the other fields' }));
    await reviewEvents.publish(reviewItem());

    await vi.waitFor(() => {
      expect(received).toHaveLength(1);
    });
  });

  it('lets the other subscribers hear an event even when one handler throws', async () => {
    const received: ReviewListItem[] = [];
    await listen(() => {
      throw new Error('broken listener');
    });
    await listen((item) => received.push(item));

    await reviewEvents.publish(reviewItem());

    await vi.waitFor(() => {
      expect(received).toHaveLength(1);
    });
  });

  it('can subscribe again after the last subscriber left', async () => {
    const stop = await reviewEvents.subscribe(() => undefined);
    stop();
    const received: ReviewListItem[] = [];

    await listen((item) => received.push(item));
    await reviewEvents.publish(reviewItem());

    await vi.waitFor(() => {
      expect(received).toHaveLength(1);
    });
  });
});
