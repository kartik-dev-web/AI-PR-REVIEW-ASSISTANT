// Logs dashboard users in with GitHub and manages their sessions.
import { randomBytes } from 'node:crypto';
import type { GithubUserClient } from '../integrations/github-user.js';
import {
  createSession,
  deleteSession,
  findSession,
  isSessionId,
  type SessionData,
} from '../repositories/session.repository.js';
import { upsertUser } from '../repositories/user.repository.js';

export interface Session extends SessionData {
  id: string;
}

// GitHub App user tokens last 8 hours; a session never outlives its token.
const MAX_SESSION_SECONDS = 8 * 60 * 60;

export function createAuthService(github: GithubUserClient) {
  return {
    // `state` is echoed back by GitHub and compared with a cookie, which stops
    // an attacker from logging a victim into the attacker's account.
    startLogin(): { state: string; url: string } {
      const state = randomBytes(16).toString('hex');
      return { state, url: github.authorizeUrl(state) };
    },

    async completeLogin(code: string): Promise<{ sessionId: string; ttlSeconds: number }> {
      const token = await github.exchangeCode(code);
      const user = await github.getUser(token.accessToken);
      await upsertUser(user);

      const ttlSeconds = Math.min(
        token.expiresInSeconds ?? MAX_SESSION_SECONDS,
        MAX_SESSION_SECONDS,
      );
      const sessionId = await createSession(
        { ...user, accessToken: token.accessToken },
        ttlSeconds,
      );
      return { sessionId, ttlSeconds };
    },

    async findSession(sessionId: string): Promise<Session | null> {
      // Reject malformed IDs before they reach Redis.
      if (!isSessionId(sessionId)) return null;
      const data = await findSession(sessionId);
      return data ? { id: sessionId, ...data } : null;
    },

    async logout(sessionId: string): Promise<void> {
      if (isSessionId(sessionId)) await deleteSession(sessionId);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
