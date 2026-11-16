import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/errors/app-error.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { requestLogger } from '../../src/middleware/request-logger.js';

function appThatThrows(error: Error): Express {
  const app = express();
  app.use(requestLogger);
  app.get('/boom', () => {
    throw error;
  });
  app.use(errorHandler);
  return app;
}

describe('errorHandler', () => {
  it('maps an AppError to its status code and error code', async () => {
    const app = appThatThrows(new AppError('Slow down', 429, 'RATE_LIMITED'));

    const response = await request(app).get('/boom');

    expect(response.status).toBe(429);
    expect(response.body).toEqual({ error: { code: 'RATE_LIMITED', message: 'Slow down' } });
  });

  it('hides the details of unexpected errors', async () => {
    const app = appThatThrows(new Error('connection string mongodb://user:pass@host'));

    const response = await request(app).get('/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
  });
});
