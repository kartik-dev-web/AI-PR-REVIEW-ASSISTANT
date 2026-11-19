import { describe, expect, it } from 'vitest';
import {
  listReviewsQuerySchema,
  reviewIdParamsSchema,
  scoreHistoryQuerySchema,
} from '../../src/schemas/review-query.schema.js';

describe('listReviewsQuerySchema', () => {
  it('uses the first page of 20 when nothing is given', () => {
    expect(listReviewsQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
  });

  it('reads numbers from query strings', () => {
    const query = listReviewsQuerySchema.parse({ page: '3', limit: '10' });

    expect(query).toMatchObject({ page: 3, limit: 10 });
  });

  it('accepts every filter together', () => {
    const query = listReviewsQuerySchema.parse({
      repo: 'acme/shop',
      risk: 'high',
      status: 'failed',
      search: 'login',
    });

    expect(query).toMatchObject({
      repo: 'acme/shop',
      risk: 'high',
      status: 'failed',
      search: 'login',
    });
  });

  it('trims the search text', () => {
    expect(listReviewsQuerySchema.parse({ search: '  login  ' }).search).toBe('login');
  });

  it.each([
    ['an unknown risk', { risk: 'extreme' }],
    ['an unknown status', { status: 'done' }],
    ['a page below one', { page: '0' }],
    ['a page size above the cap', { limit: '51' }],
    ['a repo that is not owner/name', { repo: 'just-a-name' }],
    ['a repo with a path in it', { repo: 'acme/shop/../../etc' }],
    ['blank search text', { search: '   ' }],
    ['over-long search text', { search: 'x'.repeat(101) }],
  ])('rejects %s', (_label, input) => {
    expect(listReviewsQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe('scoreHistoryQuerySchema', () => {
  it('requires a repository', () => {
    expect(scoreHistoryQuerySchema.safeParse({}).success).toBe(false);
  });

  it('defaults to the last 100 points', () => {
    expect(scoreHistoryQuerySchema.parse({ repo: 'acme/shop' }).limit).toBe(100);
  });
});

describe('reviewIdParamsSchema', () => {
  it('accepts a Mongo ObjectId', () => {
    expect(reviewIdParamsSchema.safeParse({ id: '65f1a2b3c4d5e6f708192a3b' }).success).toBe(true);
  });

  it.each(['abc', '65f1a2b3c4d5e6f708192a3', '65f1a2b3c4d5e6f708192a3bz', '$ne'])(
    'rejects %s',
    (id) => {
      expect(reviewIdParamsSchema.safeParse({ id }).success).toBe(false);
    },
  );
});
