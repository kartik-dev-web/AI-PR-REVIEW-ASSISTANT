import { describe, expect, it } from 'vitest';
import { reviewItem } from '@/test/fixtures';
import { changesTotals, parseReviewEvent } from './live';

describe('parseReviewEvent', () => {
  it('reads a review sent by the API', () => {
    const item = reviewItem({ status: 'processing' });

    expect(parseReviewEvent(JSON.stringify(item))).toEqual(item);
  });

  it.each([
    ['text that is not JSON', 'not json'],
    ['JSON that is not an object', '"just a string"'],
    ['an object without the review fields', '{"hello":"world"}'],
    ['a review with an unknown status', JSON.stringify({ ...reviewItem(), status: 'exploded' })],
    ['a review whose ID is not a string', JSON.stringify({ ...reviewItem(), id: 42 })],
  ])('refuses %s', (_label, data) => {
    expect(parseReviewEvent(data)).toBeNull();
  });

  it('refuses data that is not text', () => {
    expect(parseReviewEvent(undefined)).toBeNull();
    expect(parseReviewEvent({ id: 'x' })).toBeNull();
  });
});

describe('changesTotals', () => {
  it('is false while a review is only progressing', () => {
    expect(changesTotals('processing')).toBe(false);
  });

  it.each(['queued', 'completed', 'failed', 'skipped'] as const)('is true for %s', (status) => {
    expect(changesTotals(status)).toBe(true);
  });
});
