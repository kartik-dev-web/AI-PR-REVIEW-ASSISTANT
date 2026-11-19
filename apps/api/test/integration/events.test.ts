// The live update stream over real HTTP: the browser's view of Server-Sent Events.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { reviewEvents } from '../../src/lib/review-events.js';
import { announceReview } from '../../src/services/review-events.service.js';
import { createServices } from '../../src/services/index.js';
import { createFakeGithubUser, sessionCookie } from '../helpers/api.js';
import { openEventStream } from '../helpers/event-stream.js';
import { reviewItem } from '../helpers/review-items.js';
import { seedReview } from '../helpers/reviews.js';

let server: Server;
let services: ReturnType<typeof createServices>;
let baseUrl: string;
const openStreams: { close: () => void }[] = [];

async function connect(cookie: string) {
  const stream = await openEventStream(`${baseUrl}/events`, cookie);
  openStreams.push(stream);
  return stream;
}

beforeEach(async () => {
  services = createServices(createFakeGithubUser());
  server = createApp(services).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  for (const stream of openStreams.splice(0)) stream.close();
  services.events.closeAll();
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
});

describe('GET /events', () => {
  it('requires a login', async () => {
    const response = await request(baseUrl).get('/events');

    expect(response.status).toBe(401);
  });

  it('opens an event stream that tells the browser how long to wait before reconnecting', async () => {
    const stream = await connect(await sessionCookie());

    expect(stream.response.status).toBe(200);
    expect(stream.response.headers.get('content-type')).toContain('text/event-stream');
    expect(stream.response.headers.get('cache-control')).toContain('no-transform');
    expect(stream.response.headers.get('x-accel-buffering')).toBe('no');
    expect((await stream.nextFrame()).retry).toBe('5000');
  });

  it('delivers an update for a repository the user can access', async () => {
    const stream = await connect(await sessionCookie());
    const item = reviewItem({ repoId: 1001, status: 'processing', completedAt: null });

    await reviewEvents.publish(item);

    expect(await stream.nextReview()).toMatchObject({
      id: item.id,
      status: 'processing',
      repoFullName: 'acme/shop',
      completedAt: null,
    });
  });

  it('never delivers updates for a repository the user cannot access', async () => {
    const stream = await connect(await sessionCookie());
    const hidden = reviewItem({ repoId: 2000, repoFullName: 'someone/else' });
    const visible = reviewItem({ repoId: 1002, repoFullName: 'acme/blog' });

    await reviewEvents.publish(hidden);
    await reviewEvents.publish(visible);

    // The hidden update came first; if it had been delivered it would arrive first.
    expect(await stream.nextReview()).toMatchObject({ id: visible.id });
  });

  it('delivers what announceReview reads from the database', async () => {
    const stream = await connect(await sessionCookie());
    const review = await seedReview({ status: 'failed', attempts: 3, error: 'Gemini overloaded' });

    await announceReview(review.id);

    expect(await stream.nextReview()).toMatchObject({
      id: review.id,
      status: 'failed',
      attempts: 3,
      error: 'Gemini overloaded',
      risk: null,
    });
  });

  it('serves several browser tabs of one login at once', async () => {
    const cookie = await sessionCookie();
    const first = await connect(cookie);
    const second = await connect(cookie);
    const item = reviewItem({ repoId: 1001 });

    await reviewEvents.publish(item);

    expect(await first.nextReview()).toMatchObject({ id: item.id });
    expect(await second.nextReview()).toMatchObject({ id: item.id });
  });

  it('refuses a sixth open stream for the same login', async () => {
    const cookie = await sessionCookie();
    for (let i = 0; i < 5; i++) await connect(cookie);

    const sixth = await fetch(`${baseUrl}/events`, { headers: { cookie } });

    expect(sixth.status).toBe(429);
    await sixth.body?.cancel();
  });

  it('ends the stream when the server shuts down', async () => {
    const stream = await connect(await sessionCookie());
    await stream.nextFrame();

    services.events.closeAll();

    expect(await stream.ended()).toBe(true);
  });

  it('stops sending to a browser that disconnected', async () => {
    const cookie = await sessionCookie();
    const leaving = await connect(cookie);
    const staying = await connect(cookie);
    await leaving.nextFrame();
    leaving.close();

    const item = reviewItem({ repoId: 1001 });
    await reviewEvents.publish(item);

    expect(await staying.nextReview()).toMatchObject({ id: item.id });
  });
});
