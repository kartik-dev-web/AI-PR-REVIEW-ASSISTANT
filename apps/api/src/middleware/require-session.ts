// Protects a route: the request must carry a valid session cookie.
import type { Request, RequestHandler } from 'express';
import { UnauthorizedError } from '../errors/app-error.js';
import { readCookie, SESSION_COOKIE } from '../lib/cookies.js';
import type { AuthService, Session } from '../services/auth.service.js';

export function requireSession(auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    // What follows is specific to one user, so no cache between here and the
    // browser may keep a copy.
    res.set('Cache-Control', 'no-store');

    const sessionId = readCookie(req.headers.cookie, SESSION_COOKIE);
    const session = sessionId ? await auth.findSession(sessionId) : null;
    if (!session) throw new UnauthorizedError('Please log in');

    req.session = session;
    next();
  };
}

// For handlers behind requireSession: gives the session a non-optional type.
export function currentSession(req: Request): Session {
  if (!req.session) throw new UnauthorizedError('Please log in');
  return req.session;
}
