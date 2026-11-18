import { describe, expect, it } from 'vitest';
import { readCookie } from '../../src/lib/cookies.js';
import { scopeToRepo } from '../../src/services/review-query.service.js';

const REPOS = [
  { id: 1, fullName: 'acme/shop', installationId: 7 },
  { id: 2, fullName: 'acme/blog', installationId: 7 },
];

describe('scopeToRepo', () => {
  it('covers every accessible repository when no filter is given', () => {
    expect(scopeToRepo(REPOS)).toEqual([1, 2]);
  });

  it('narrows to the named repository', () => {
    expect(scopeToRepo(REPOS, 'acme/blog')).toEqual([2]);
  });

  it('gives an empty scope for a repository the user cannot access', () => {
    expect(scopeToRepo(REPOS, 'acme/secret')).toEqual([]);
  });

  it('gives an empty scope when the user has no repositories', () => {
    expect(scopeToRepo([])).toEqual([]);
  });
});

describe('readCookie', () => {
  it('finds a cookie among several', () => {
    expect(readCookie('theme=dark; sid=abc123; lang=en', 'sid')).toBe('abc123');
  });

  it('returns undefined for a missing cookie or header', () => {
    expect(readCookie('theme=dark', 'sid')).toBeUndefined();
    expect(readCookie(undefined, 'sid')).toBeUndefined();
  });
});
