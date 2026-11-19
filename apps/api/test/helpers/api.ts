// Builds the API for tests with GitHub login faked, and logs test users in
// without going through the OAuth redirect.
import type { Express } from 'express';
import type { Response } from 'supertest';
import { vi } from 'vitest';
import { createApp } from '../../src/app.js';
import type { GithubUserClient, UserRepo } from '../../src/integrations/github-user.js';
import { createSession } from '../../src/repositories/session.repository.js';
import { createServices } from '../../src/services/index.js';

export const ACCESSIBLE_REPOS: UserRepo[] = [
  { id: 1001, fullName: 'acme/shop', installationId: 7 },
  { id: 1002, fullName: 'acme/blog', installationId: 7 },
];

export const TEST_USER = {
  githubId: 77,
  login: 'octocat',
  avatarUrl: 'https://avatars.example.com/octocat.png',
};

export function createFakeGithubUser(repos: UserRepo[] = ACCESSIBLE_REPOS) {
  return {
    authorizeUrl: vi.fn(
      (state: string) => `https://github.com/login/oauth/authorize?state=${state}`,
    ),
    exchangeCode: vi.fn((_code: string) =>
      Promise.resolve({ accessToken: 'gho_fake_token', expiresInSeconds: 28_800 }),
    ),
    getUser: vi.fn((_accessToken: string) => Promise.resolve(TEST_USER)),
    listAccessibleRepos: vi.fn((_accessToken: string) => Promise.resolve(repos)),
  } satisfies GithubUserClient;
}

export type FakeGithubUser = ReturnType<typeof createFakeGithubUser>;

export function createTestApp(githubUser: GithubUserClient = createFakeGithubUser()): Express {
  return createApp(createServices(githubUser));
}

// A Cookie header value for a freshly created session.
export async function sessionCookie(): Promise<string> {
  const sessionId = await createSession({ ...TEST_USER, accessToken: 'gho_fake_token' }, 3600);
  return `sid=${sessionId}`;
}

export function setCookieHeaders(response: Response): string[] {
  const raw: unknown = response.headers['set-cookie'];
  return Array.isArray(raw) ? raw.map(String) : [];
}

export function findSetCookie(response: Response, name: string): string | undefined {
  return setCookieHeaders(response).find((cookie) => cookie.startsWith(`${name}=`));
}

export function cookieValue(setCookie: string): string {
  return setCookie.slice(setCookie.indexOf('=') + 1, setCookie.indexOf(';'));
}
