import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { rateLimitPerMinute } from '../../src/middleware/rate-limit.js';

describe('rateLimitPerMinute', () => {
  it('rejects requests over the limit with a structured 429', async () => {
    const app = express();
    app.get('/limited', rateLimitPerMinute(2), (_req, res) => {
      res.json({ ok: true });
    });
    app.use(errorHandler);

    const first = await request(app).get('/limited');
    const second = await request(app).get('/limited');
    const third = await request(app).get('/limited');

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(third.status).toBe(429);
    expect(third.body).toEqual({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } });
  });
});
