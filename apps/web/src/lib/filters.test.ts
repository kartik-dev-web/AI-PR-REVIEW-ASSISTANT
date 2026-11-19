import { describe, expect, it } from 'vitest';
import {
  hasActiveFilters,
  parseFilters,
  toQueryString,
  toReviewsQuery,
  toStatsQuery,
} from './filters';

const params = (query: string) => parseFilters(new URLSearchParams(query));

describe('parseFilters', () => {
  it('starts on the first page with nothing filtered', () => {
    expect(params('')).toEqual({ page: 1 });
  });

  it('reads every filter', () => {
    expect(params('repo=acme/shop&risk=high&status=failed&search=login&page=3')).toEqual({
      repo: 'acme/shop',
      risk: 'high',
      status: 'failed',
      search: 'login',
      page: 3,
    });
  });

  it('drops values that could not have come from the dashboard', () => {
    expect(params('risk=extreme&status=done&repo=not-a-repo')).toEqual({ page: 1 });
  });

  it.each(['0', '-2', '2.5', 'abc', ''])('treats page "%s" as the first page', (page) => {
    expect(params(`page=${page}`).page).toBe(1);
  });

  it('trims the search text and ignores a blank one', () => {
    expect(params('search=%20%20login%20%20').search).toBe('login');
    expect(params('search=%20%20').search).toBeUndefined();
  });

  it('cuts a very long search to what the API accepts', () => {
    expect(params(`search=${'x'.repeat(300)}`).search).toHaveLength(100);
  });
});

describe('toQueryString', () => {
  it('is empty when nothing is filtered, so the address stays clean', () => {
    expect(toQueryString({ page: 1 })).toBe('');
  });

  it('includes only what is set, and the page only after the first', () => {
    expect(toQueryString({ page: 2, risk: 'low' })).toBe('?risk=low&page=2');
  });

  it('survives a round trip through parseFilters', () => {
    const filters = {
      repo: 'acme/shop',
      risk: 'medium' as const,
      status: 'completed' as const,
      search: 'rate limiting',
      page: 4,
    };

    expect(params(toQueryString(filters))).toEqual(filters);
  });
});

describe('toReviewsQuery', () => {
  it('always asks for a page size', () => {
    expect(toReviewsQuery({ page: 1 })).toBe('?limit=20');
  });

  it('adds the filters and the page', () => {
    expect(toReviewsQuery({ page: 2, repo: 'acme/shop', status: 'failed' })).toBe(
      '?repo=acme%2Fshop&status=failed&page=2&limit=20',
    );
  });
});

describe('toStatsQuery', () => {
  it('follows the repository only', () => {
    expect(toStatsQuery({ page: 3, repo: 'acme/shop', risk: 'high', search: 'x' })).toBe(
      '?repo=acme%2Fshop',
    );
    expect(toStatsQuery({ page: 1, risk: 'high' })).toBe('');
  });
});

describe('hasActiveFilters', () => {
  it('ignores the page', () => {
    expect(hasActiveFilters({ page: 5 })).toBe(false);
  });

  it.each([
    { repo: 'a/b' },
    { risk: 'low' as const },
    { status: 'failed' as const },
    { search: 'x' },
  ])('is true for %o', (filter) => {
    expect(hasActiveFilters({ page: 1, ...filter })).toBe(true);
  });
});
