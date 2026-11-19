import { describe, expect, it, vi } from 'vitest';
import { jsonResponse, stubFetch } from '@/test/fixtures';
import { api, ApiError, errorMessage } from './api';

describe('api', () => {
  it('calls the API through /api and asks for JSON', async () => {
    const fetchMock = stubFetch(() => jsonResponse({ items: [] }));

    await api.repos();

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/repos');
    expect(new Headers(init?.headers).get('accept')).toBe('application/json');
  });

  it('returns the parsed body', async () => {
    stubFetch(() => jsonResponse({ items: [{ id: 1, fullName: 'acme/shop' }] }));

    await expect(api.repos()).resolves.toEqual({ items: [{ id: 1, fullName: 'acme/shop' }] });
  });

  it('puts the query string and the repository name on the right endpoints', async () => {
    const fetchMock = stubFetch(() => jsonResponse({}));

    await api.reviews('?risk=high&limit=20');
    await api.stats('?repo=acme%2Fshop');
    await api.scoreHistory('acme/shop');
    await api.review('abc123');

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/reviews?risk=high&limit=20',
      '/api/stats?repo=acme%2Fshop',
      '/api/stats/score-history?repo=acme%2Fshop',
      '/api/reviews/abc123',
    ]);
  });

  it('passes the abort signal on, so a superseded request can be cancelled', async () => {
    const fetchMock = stubFetch(() => jsonResponse({}));
    const controller = new AbortController();

    await api.repos(controller.signal);

    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
  });

  it('sends a retry as a POST', async () => {
    const fetchMock = stubFetch(() => jsonResponse({ status: 'queued' }, 202));

    await api.retry('abc123');

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/reviews/abc123/retry');
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
  });

  it('signs out with a POST', async () => {
    const fetchMock = stubFetch(() => new Response(null, { status: 204 }));

    await api.signOut();

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/auth/logout');
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
  });

  describe('errors', () => {
    it('uses the message the API sent', async () => {
      stubFetch(() =>
        jsonResponse({ error: { code: 'CONFLICT', message: 'Only failed reviews' } }, 409),
      );

      const failure = api.retry('abc123');

      await expect(failure).rejects.toBeInstanceOf(ApiError);
      await expect(failure).rejects.toMatchObject({ status: 409, message: 'Only failed reviews' });
    });

    it('falls back to the status when the body is not the expected shape', async () => {
      stubFetch(() => new Response('<html>Bad gateway</html>', { status: 502 }));

      await expect(api.repos()).rejects.toMatchObject({
        status: 502,
        message: 'Request failed (502)',
      });
    });

    it('sends the person to the sign-in page when the session has ended', async () => {
      const replace = vi.fn();
      vi.stubGlobal('location', { replace });
      stubFetch(() => jsonResponse({ error: { message: 'Please log in' } }, 401));

      await expect(api.stats('')).rejects.toMatchObject({ status: 401 });

      expect(replace).toHaveBeenCalledWith('/');
    });
  });
});

describe('errorMessage', () => {
  it('reads the message of an Error', () => {
    expect(errorMessage(new Error('Network down'))).toBe('Network down');
  });

  it('copes with something that is not an Error', () => {
    expect(errorMessage('weird')).toBe('Something went wrong');
  });
});
