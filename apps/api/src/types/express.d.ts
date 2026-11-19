// Adds the logged-in session, set by the requireSession middleware, to the
// Express request type.
import type { Session } from '../services/auth.service.js';

declare global {
  namespace Express {
    interface Request {
      session?: Session;
    }
  }
}
