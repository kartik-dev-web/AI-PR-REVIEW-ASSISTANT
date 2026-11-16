// The single place where errors become HTTP responses. Controllers and
// services throw; nothing else writes error responses.
import type { ErrorRequestHandler, RequestHandler, Response } from 'express';
import { AppError, NotFoundError } from '../errors/app-error.js';

interface ErrorBody {
  code: string;
  message: string;
  details?: readonly string[];
}

function sendError(res: Response, statusCode: number, error: ErrorBody): void {
  res.status(statusCode).json({ error });
}

// Express's body parsers reject with their own error type (e.g. 413 when the
// payload is too large). Those are the client's fault, not bugs.
function isBodyParserClientError(err: unknown): err is { status: number; message: string } {
  if (typeof err !== 'object' || err === null) return false;
  const { status, expose } = err as { status?: unknown; expose?: unknown };
  return expose === true && typeof status === 'number' && status >= 400 && status < 500;
}

export const notFoundHandler: RequestHandler = (req) => {
  throw new NotFoundError(`No route for ${req.method} ${req.path}`);
};

// Express identifies error middleware by its four-argument signature, so the
// unused `next` parameter has to stay.
export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, _next) => {
  if (err instanceof AppError) {
    const { code, message, details } = err;
    sendError(res, err.statusCode, details ? { code, message, details } : { code, message });
    return;
  }

  if (isBodyParserClientError(err)) {
    sendError(res, err.status, { code: 'BAD_REQUEST', message: err.message });
    return;
  }

  // Unknown errors are bugs: log the details, but never leak them to clients.
  req.log.error({ err }, 'Unhandled error');
  sendError(res, 500, { code: 'INTERNAL_ERROR', message: 'Internal server error' });
};
