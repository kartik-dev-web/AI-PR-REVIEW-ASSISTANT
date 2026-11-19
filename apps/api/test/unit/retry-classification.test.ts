import { RequestError } from 'octokit';
import { describe, expect, it } from 'vitest';
import {
  LlmQuotaError,
  llmRequestError,
  PermanentReviewError,
} from '../../src/errors/review-errors.js';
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

  describe('when the daily quota is used up', () => {
    // What Gemini's free tier sends, shortened.
    const DAILY_BODY = `[{ "error": { "code": 429, "message": "You exceeded your current quota.\\n* Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, description: Generate content requests per day limit exceeded on Free Tier.\\nPlease retry in 1h28m36.140078152s.", "status": "RESOURCE_EXHAUSTED" } }]`;

    it('fails at once, since trying again today cannot work', () => {
      const error = llmRequestError(429, DAILY_BODY);

      expect(error).toBeInstanceOf(LlmQuotaError);
      expect(error).toBeInstanceOf(PermanentReviewError);
    });

    it('says when the quota comes back, without the fractions of a second', () => {
      expect(llmRequestError(429, DAILY_BODY).message).toBe(
        "The LLM's daily request quota is used up; it frees up in 1h28m36s",
      );
    });

    it('still reads well when the provider gives no wait', () => {
      expect(llmRequestError(429, 'Requests per day exceeded').message).toBe(
        "The LLM's daily request quota is used up",
      );
    });

    it('is not mistaken for a per-minute limit, which passes within a minute', () => {
      const perMinute = 'Quota exceeded: requests per minute limit. Please retry in 20s.';

      expect(llmRequestError(429, perMinute)).not.toBeInstanceOf(PermanentReviewError);
    });

    it('only applies to rate limit responses', () => {
      expect(llmRequestError(500, 'quota per day')).not.toBeInstanceOf(LlmQuotaError);
    });
  });

  it('cuts a long error body so it fits where it is stored and shown', () => {
    const message = llmRequestError(500, 'x'.repeat(5_000)).message;

    expect(message.length).toBeLessThan(400);
  });
});
