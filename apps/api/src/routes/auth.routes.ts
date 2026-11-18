// Login, logout and "who am I" routes.
import { Router } from 'express';
import { createAuthController } from '../controllers/auth.controller.js';
import { rateLimitPerMinute } from '../middleware/rate-limit.js';
import { requireSession } from '../middleware/require-session.js';
import type { AuthService } from '../services/auth.service.js';

// Logging in is rare for a real user, so this is tight enough to frustrate
// guessing without ever bothering a person.
const LOGIN_REQUESTS_PER_MINUTE = 30;
// The dashboard asks who is logged in on every page load.
const ME_REQUESTS_PER_MINUTE = 120;

// Middleware is attached per route, not to the whole router: a router-level
// limiter or login check would also catch unrelated paths that pass through
// this router on their way to other routers or to the 404 handler.
export function createAuthRoutes(auth: AuthService): Router {
  const controller = createAuthController(auth);
  const router = Router();
  const loginLimit = rateLimitPerMinute(LOGIN_REQUESTS_PER_MINUTE);

  router.get('/auth/github/login', loginLimit, controller.login);
  router.get('/auth/github/callback', loginLimit, controller.callback);
  router.post('/auth/logout', loginLimit, controller.logout);
  router.get(
    '/me',
    rateLimitPerMinute(ME_REQUESTS_PER_MINUTE),
    requireSession(auth),
    controller.me,
  );

  return router;
}
