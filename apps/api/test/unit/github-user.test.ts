import { afterEach, describe, expect, it, vi } from 'vitest';
import { UnauthorizedError } from '../../src/errors/app-error.js';
import { createGithubUserClient } from '../../src/integrations/github-user.js';

const client = createGithubUserClient({
  clientId: 'client-123',
  clientSecret: 'secret-456',
  redirectUri: 'http://localhost:3000/api/auth/github/callback',
});

function stubFetch(body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('authorizeUrl', () => {
  it('sends the user to GitHub with the client ID, redirect and state', () => {
    const url = new URL(client.authorizeUrl('state-abc'));

    expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'client-123',
      redirect_uri: 'http://localhost:3000/api/auth/github/callback',
      state: 'state-abc',
    });
  });
});

describe('exchangeCode', () => {
  it('returns the token and its lifetime', async () => {
    stubFetch({ access_token: 'ghu_token', expires_in: 28_800 });

    await expect(client.exchangeCode('the-code')).resolves.toEqual({
      accessToken: 'ghu_token',
      expiresInSeconds: 28_800,
    });
  });

  it('reports an unknown lifetime as null', async () => {
    stubFetch({ access_token: 'ghu_token' });

    await expect(client.exchangeCode('the-code')).resolves.toMatchObject({
      expiresInSeconds: null,
    });
  });

  it('sends the code with the client credentials', async () => {
    const fetchMock = stubFetch({ access_token: 'ghu_token' });

    await client.exchangeCode('the-code');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://github.com/login/oauth/access_token');
    expect(JSON.parse(init.body as string)).toMatchObject({
      client_id: 'client-123',
      client_secret: 'secret-456',
      code: 'the-code',
    });
  });

  it('turns a rejected code into a 401, even though GitHub answers with HTTP 200', async () => {
    stubFetch({ error: 'bad_verification_code', error_description: 'expired' });

    await expect(client.exchangeCode('stale')).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('turns an unexpected response into a 401', async () => {
    stubFetch({ surprise: true });

    await expect(client.exchangeCode('code')).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
