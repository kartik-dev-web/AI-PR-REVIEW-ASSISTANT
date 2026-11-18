import { RequestError } from 'octokit';
import { describe, expect, it } from 'vitest';
import { llmRequestError, PermanentReviewError } from '../../src/errors/review-errors.js';
import { classifyGithubError } from '../../src/integrations/github.js';

const REQUEST = {
  method: 'GET' as const,
  url: 'https://api.github.com/repos/acme/shop',
  headers: {},
};

function githubError(status: number, headers: Record<string, string> = {}): RequestError {
  return new RequestError('GitHub said no', status, {
    request: REQUEST,
    response: { status, url: REQUEST.url, headers, data: {} },
  });
}

describe('classifyGithubError', () => {
  it.each([401, 404])('treats a %i as permanent', (status) => {
    expect(classifyGithubError(githubError(status))).toBeInstanceOf(PermanentReviewError);
  });

  it('treats a 403 for missing permissions as permanent', () => {
    expect(classifyGithubError(githubError(403))).toBeInstanceOf(PermanentReviewError);
  });

  it('treats a 403 caused by rate limiting as retryable', () => {
    const error = githubError(403, { 'x-ratelimit-remaining': '0' });

    expect(classifyGithubError(error)).toBe(error);
  });

  it('treats a secondary rate limit with Retry-After as retryable', () => {
    const error = githubError(403, { 'retry-after': '30' });

    expect(classifyGithubError(error)).toBe(error);
  });

  it('treats server errors as retryable', () => {
    const error = githubError(502);

    expect(classifyGithubError(error)).toBe(error);
  });

  it('passes through errors that did not come from GitHub', () => {
    const error = new Error('socket hang up');

    expect(classifyGithubError(error)).toBe(error);
  });
});

describe('llmRequestError', () => {
  it.each([400, 401, 403, 404])('treats a %i as permanent', (status) => {
    expect(llmRequestError(status, 'nope')).toBeInstanceOf(PermanentReviewError);
  });

  it.each([408, 429, 500, 503, undefined])('treats %s as retryable', (status) => {
    expect(llmRequestError(status, 'later')).not.toBeInstanceOf(PermanentReviewError);
  });
});
