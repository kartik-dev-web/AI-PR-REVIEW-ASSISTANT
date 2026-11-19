import { describe, expect, it } from 'vitest';
import { serializeRequest, serializeResponse } from '../../src/middleware/request-logger.js';

describe('serializeRequest', () => {
  const callback = {
    id: 'req-1',
    method: 'GET',
    url: '/auth/github/callback?code=one-time-code&state=abc',
    remoteAddress: '::1',
    headers: { cookie: 'sid=secret-session-id', authorization: 'Bearer token' },
  };

  it('drops the query string, which holds the one-time login code', () => {
    expect(JSON.stringify(serializeRequest(callback))).not.toContain('one-time-code');
    expect(serializeRequest(callback).url).toBe('/auth/github/callback');
  });

  it('drops headers, which hold the session cookie', () => {
    const logged = JSON.stringify(serializeRequest(callback));

    expect(logged).not.toContain('secret-session-id');
    expect(logged).not.toContain('Bearer');
  });

  it('keeps what is needed to follow a request', () => {
    expect(serializeRequest(callback)).toEqual({
      id: 'req-1',
      method: 'GET',
      url: '/auth/github/callback',
      remoteAddress: '::1',
    });
  });

  it('leaves a URL without a query string as it is', () => {
    expect(serializeRequest({ url: '/reviews' }).url).toBe('/reviews');
  });
});

describe('serializeResponse', () => {
  it('keeps the status code and drops Set-Cookie headers', () => {
    const res = { statusCode: 302, headers: { 'set-cookie': ['sid=secret-session-id'] } };

    expect(serializeResponse(res)).toEqual({ statusCode: 302 });
  });
});
