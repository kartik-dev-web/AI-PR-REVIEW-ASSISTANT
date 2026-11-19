import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { UnauthorizedError } from '../../src/errors/app-error.js';
import { redis } from '../../src/lib/redis.js';
import { UserModel } from '../../src/models/user.model.js';
import {
  cookieValue,
  createFakeGithubUser,
  createTestApp,
  findSetCookie,
  sessionCookie,
  TEST_USER,
} from '../helpers/api.js';

const github = createFakeGithubUser();
let app: Express;

beforeEach(() => {
  app = createTestApp(github);
});

async function startLogin() {
  const response = await request(app).get('/auth/github/login');
  const stateCookie = findSetCookie(response, 'oauth_state') ?? '';
  return { response, stateCookie, state: cookieValue(stateCookie) };
}

describe('GET /auth/github/login', () => {
  it('redirects to GitHub and remembers the state in an httpOnly cookie', async () => {
    const { response, stateCookie, state } = await startLogin();

    expect(response.status).toBe(302);
    expect(response.headers.location).toContain(`state=${state}`);
    expect(state).toHaveLength(32);
    expect(stateCookie).toMatch(/HttpOnly/i);
    expect(stateCookie).toMatch(/SameSite=Lax/i);
  });
});

describe('GET /auth/github/callback', () => {
  async function callback(query: string, cookie?: string) {
    const req = request(app).get(`/auth/github/callback?${query}`);
    return cookie ? req.set('Cookie', cookie) : req;
  }

  it('logs the user in and redirects to the dashboard', async () => {
    const { state } = await startLogin();

    const response = await callback(`code=abc&state=${state}`, `oauth_state=${state}`);

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('http://localhost:3000');
    const session = findSetCookie(response, 'sid') ?? '';
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/Max-Age=28800/);
    expect(github.exchangeCode).toHaveBeenCalledWith('abc');
  });

  it('forgets the state cookie once it has been used', async () => {
    const { state } = await startLogin();

    const response = await callback(`code=abc&state=${state}`, `oauth_state=${state}`);

    expect(findSetCookie(response, 'oauth_state')).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('stores the session on the server and keeps the token out of the cookie', async () => {
    const { state } = await startLogin();

    const response = await callback(`code=abc&state=${state}`, `oauth_state=${state}`);

    const sessionId = cookieValue(findSetCookie(response, 'sid') ?? '');
    expect(sessionId).not.toContain('gho_');
    const stored = JSON.parse((await redis.get(`session:${sessionId}`)) ?? '{}') as {
      accessToken?: string;
    };
    expect(stored.accessToken).toBe('gho_fake_token');
  });

  it('records the user and refreshes them on the next login', async () => {
    for (const login of ['octocat', 'octocat-renamed']) {
      github.getUser.mockResolvedValueOnce({ ...TEST_USER, login });
      const { state } = await startLogin();
      await callback(`code=abc&state=${state}`, `oauth_state=${state}`);
    }

    const users = await UserModel.find().lean();
    expect(users).toHaveLength(1);
    expect(users[0]?.login).toBe('octocat-renamed');
  });

  it('rejects a state that does not match the cookie', async () => {
    const { state } = await startLogin();

    const response = await callback(`code=abc&state=forged`, `oauth_state=${state}`);

    expect(response.status).toBe(400);
    expect(findSetCookie(response, 'sid')).toBeUndefined();
    expect(github.exchangeCode).not.toHaveBeenCalled();
  });

  it('rejects a callback that never started here', async () => {
    const response = await callback('code=abc&state=anything');

    expect(response.status).toBe(400);
  });

  it('returns 401 when GitHub does not accept the code', async () => {
    github.exchangeCode.mockRejectedValueOnce(
      new UnauthorizedError('GitHub did not accept the login code'),
    );
    const { state } = await startLogin();

    const response = await callback(`code=stale&state=${state}`, `oauth_state=${state}`);

    expect(response.status).toBe(401);
    expect(findSetCookie(response, 'sid')).toBeUndefined();
  });

  it('sends the user back to the dashboard when they cancel on GitHub', async () => {
    const { state } = await startLogin();

    const response = await callback(`error=access_denied&state=${state}`, `oauth_state=${state}`);

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('http://localhost:3000/?login=denied');
    expect(findSetCookie(response, 'sid')).toBeUndefined();
  });
});

describe('rate limiting by client address', () => {
  it('counts each client behind the proxy separately', async () => {
    const login = (client: string) =>
      request(app).get('/auth/github/login').set('X-Forwarded-For', client);

    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) statuses.push((await login('203.0.113.5')).status);
    const otherClient = await login('203.0.113.6');

    expect(statuses.slice(0, 30).every((status) => status === 302)).toBe(true);
    expect(statuses[30]).toBe(429);
    expect(otherClient.status).toBe(302);
  });
});

describe('GET /me', () => {
  it('tells caches not to keep the response', async () => {
    const response = await request(app)
      .get('/me')
      .set('Cookie', await sessionCookie());

    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('returns the logged-in user without the access token', async () => {
    const response = await request(app)
      .get('/me')
      .set('Cookie', await sessionCookie());

    expect(response.status).toBe(200);
    expect(response.body).toEqual(TEST_USER);
  });

  it.each([
    ['no cookie', undefined],
    ['a garbage cookie', 'sid=not-a-session'],
    ['an unknown session', `sid=${'a'.repeat(64)}`],
  ])('rejects %s with 401', async (_label, cookie) => {
    const req = request(app).get('/me');
    const response = await (cookie ? req.set('Cookie', cookie) : req);

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
  });
});

describe('POST /auth/logout', () => {
  it('ends the session on the server and clears the cookie', async () => {
    const cookie = await sessionCookie();

    const logout = await request(app).post('/auth/logout').set('Cookie', cookie);
    const afterwards = await request(app).get('/me').set('Cookie', cookie);

    expect(logout.status).toBe(204);
    expect(findSetCookie(logout, 'sid')).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(afterwards.status).toBe(401);
  });

  it('succeeds when nobody is logged in', async () => {
    const response = await request(app).post('/auth/logout');

    expect(response.status).toBe(204);
  });
});
