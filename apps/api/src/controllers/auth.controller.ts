// HTTP edge of GitHub login: sets and checks the cookies, and leaves the
// actual login to the auth service.
import type { RequestHandler } from 'express';
import { env } from '../config/index.js';
import { ValidationError } from '../errors/app-error.js';
import {
  baseCookieOptions,
  cookieOptions,
  readCookie,
  SESSION_COOKIE,
  STATE_COOKIE,
} from '../lib/cookies.js';
import { parseOrThrow } from '../lib/validation.js';
import { currentSession } from '../middleware/require-session.js';
import { oauthCallbackQuerySchema } from '../schemas/review-query.schema.js';
import type { AuthService } from '../services/auth.service.js';

// Long enough to finish signing in at GitHub, short enough not to linger.
const STATE_COOKIE_SECONDS = 10 * 60;

export function createAuthController(auth: AuthService) {
  const login: RequestHandler = (_req, res) => {
    const { state, url } = auth.startLogin();
    res.cookie(STATE_COOKIE, state, cookieOptions(STATE_COOKIE_SECONDS));
    res.redirect(url);
  };

  const callback: RequestHandler = async (req, res) => {
    const query = parseOrThrow(oauthCallbackQuerySchema, req.query, 'login callback');
    const expectedState = readCookie(req.headers.cookie, STATE_COOKIE);
    if (!expectedState || expectedState !== query.state) {
      throw new ValidationError('Login state did not match, please try again');
    }
    res.clearCookie(STATE_COOKIE, baseCookieOptions);

    // The user pressed "Cancel" on GitHub's page.
    if (query.error || !query.code) {
      res.redirect(`${env.WEB_URL}/?login=denied`);
      return;
    }

    const { sessionId, ttlSeconds } = await auth.completeLogin(query.code);
    res.cookie(SESSION_COOKIE, sessionId, cookieOptions(ttlSeconds));
    res.redirect(env.WEB_URL);
  };

  const logout: RequestHandler = async (req, res) => {
    const sessionId = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (sessionId) await auth.logout(sessionId);
    res.clearCookie(SESSION_COOKIE, baseCookieOptions);
    res.status(204).end();
  };

  // Deliberately leaves out the access token: it must never reach the browser.
  const me: RequestHandler = (req, res) => {
    const { githubId, login: username, avatarUrl } = currentSession(req);
    res.json({ githubId, login: username, avatarUrl });
  };

  return { login, callback, logout, me };
}
