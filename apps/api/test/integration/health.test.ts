import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/api.js';

const app = createTestApp();

describe('GET /health', () => {
  it('reports that the service is up', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok' });
  });

  it('returns a request ID header', async () => {
    const response = await request(app).get('/health');

    expect(response.headers['x-request-id']).toEqual(expect.any(String));
  });

  it('echoes a request ID supplied by an upstream proxy', async () => {
    const response = await request(app).get('/health').set('x-request-id', 'upstream-123');

    expect(response.headers['x-request-id']).toBe('upstream-123');
  });
});

describe('unknown routes', () => {
  it('returns a structured 404', async () => {
    const response = await request(app).get('/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'No route for GET /does-not-exist' },
    });
  });
});
