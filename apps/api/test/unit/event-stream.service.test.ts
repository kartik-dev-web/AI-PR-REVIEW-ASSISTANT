import { describe, expect, it, vi } from 'vitest';
import { RateLimitError, UnauthorizedError } from '../../src/errors/app-error.js';
import type { ReviewEventBus } from '../../src/lib/review-events.js';
import type { AccessibleRepo } from '../../src/repositories/session.repository.js';
import type { ReviewListItem } from '../../src/schemas/review-event.schema.js';
import type { AccessService } from '../../src/services/access.service.js';
import type { Session } from '../../src/services/auth.service.js';
import {
  createEventStreamService,
  type StreamClient,
} from '../../src/services/event-stream.service.js';
import { reviewItem } from '../helpers/review-items.js';

const SHOP: AccessibleRepo = { id: 1001, fullName: 'acme/shop', installationId: 7 };
const BLOG: AccessibleRepo = { id: 1002, fullName: 'acme/blog', installationId: 7 };

function session(id: string): Session {
  return { id, githubId: 1, login: id, avatarUrl: 'https://example.com/a.png', accessToken: 't' };
}

// Lets the asynchronous delivery inside the service run to completion.
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup(reposBySession: Record<string, AccessibleRepo[] | Error> = {}) {
  let emit: ((item: ReviewListItem) => void) | undefined;
  const unsubscribe = vi.fn();
  const bus = {
    publish: vi.fn(() => Promise.resolve()),
    subscribe: vi.fn((handler: (item: ReviewListItem) => void) => {
      emit = handler;
      return Promise.resolve(unsubscribe);
    }),
  } satisfies ReviewEventBus;
  const access = {
    listRepos: vi.fn((s: Session) => {
      const repos = reposBySession[s.id] ?? [SHOP];
      return repos instanceof Error ? Promise.reject(repos) : Promise.resolve(repos);
    }),
  } satisfies AccessService;

  const service = createEventStreamService(access, bus);

  function client(id: string) {
    return {
      session: session(id),
      send: vi.fn<StreamClient['send']>(),
      close: vi.fn<StreamClient['close']>(),
    };
  }

  return {
    service,
    bus,
    unsubscribe,
    client,
    publish: (item: ReviewListItem) => {
      emit?.(item);
    },
  };
}

describe('createEventStreamService', () => {
  it('delivers an event to a client that can see its repository', async () => {
    const { service, client, publish } = setup();
    const alice = client('alice');
    await service.add(alice);
    const item = reviewItem({ repoId: SHOP.id });

    publish(item);
    await flush();

    expect(alice.send).toHaveBeenCalledWith(item);
  });

  it('skips a client that cannot see the repository', async () => {
    const { service, client, publish } = setup({ bob: [BLOG] });
    const alice = client('alice');
    const bob = client('bob');
    await service.add(alice);
    await service.add(bob);

    publish(reviewItem({ repoId: SHOP.id }));
    await flush();

    expect(alice.send).toHaveBeenCalledOnce();
    expect(bob.send).not.toHaveBeenCalled();
  });

  it('checks access for every event, so lost access takes effect at once', async () => {
    const repos: Record<string, AccessibleRepo[]> = { alice: [SHOP] };
    const { service, client, publish } = setup(repos);
    const alice = client('alice');
    await service.add(alice);

    publish(reviewItem({ repoId: SHOP.id }));
    await flush();
    // Alice loses access to the repository between the two events.
    repos.alice = [BLOG];
    publish(reviewItem({ repoId: SHOP.id }));
    await flush();

    expect(alice.send).toHaveBeenCalledOnce();
  });

  it('subscribes to the bus once for all clients and stops after the last one leaves', async () => {
    const { service, bus, unsubscribe, client } = setup();
    const leaveA = await service.add(client('alice'));
    const leaveB = await service.add(client('bob'));

    expect(bus.subscribe).toHaveBeenCalledOnce();

    leaveA();
    await flush();
    expect(unsubscribe).not.toHaveBeenCalled();

    leaveB();
    await flush();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('subscribes again when a client arrives after everyone left', async () => {
    const { service, bus, client } = setup();
    const leave = await service.add(client('alice'));
    leave();
    await flush();

    await service.add(client('bob'));

    expect(bus.subscribe).toHaveBeenCalledTimes(2);
  });

  it('stops sending to a client once it has left', async () => {
    const { service, client, publish } = setup();
    const alice = client('alice');
    const stay = client('bob');
    const leave = await service.add(alice);
    await service.add(stay);
    leave();

    publish(reviewItem({ repoId: SHOP.id }));
    await flush();

    expect(alice.send).not.toHaveBeenCalled();
    expect(stay.send).toHaveBeenCalledOnce();
  });

  it('ends every stream and unsubscribes when closing all', async () => {
    const { service, unsubscribe, client } = setup();
    const alice = client('alice');
    const bob = client('bob');
    await service.add(alice);
    await service.add(bob);

    service.closeAll();
    await flush();

    expect(alice.close).toHaveBeenCalledOnce();
    expect(bob.close).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('limits how many streams one login can hold open', async () => {
    const { service, client } = setup();
    for (let i = 0; i < 5; i++) await service.add(client('alice'));

    await expect(service.add(client('alice'))).rejects.toBeInstanceOf(RateLimitError);
    // Another person is unaffected.
    await expect(service.add(client('bob'))).resolves.toBeTypeOf('function');
  });

  it('frees a slot when a stream closes', async () => {
    const { service, client } = setup();
    const leaves: (() => void)[] = [];
    for (let i = 0; i < 5; i++) leaves.push(await service.add(client('alice')));

    leaves[0]?.();

    await expect(service.add(client('alice'))).resolves.toBeTypeOf('function');
  });

  it('ends a stream whose access check fails and keeps serving the others', async () => {
    const { service, client, publish } = setup({
      expired: new UnauthorizedError('GitHub session expired'),
    });
    const expired = client('expired');
    const healthy = client('healthy');
    await service.add(expired);
    await service.add(healthy);

    publish(reviewItem({ repoId: SHOP.id }));
    await flush();

    expect(expired.close).toHaveBeenCalledOnce();
    expect(expired.send).not.toHaveBeenCalled();
    expect(healthy.send).toHaveBeenCalledOnce();
  });

  it('does not keep a client whose subscription failed, so the next one can retry', async () => {
    const { service, bus, client } = setup();
    bus.subscribe.mockRejectedValueOnce(new Error('Redis is down'));

    await expect(service.add(client('alice'))).rejects.toThrow('Redis is down');
    await expect(service.add(client('alice'))).resolves.toBeTypeOf('function');
    expect(bus.subscribe).toHaveBeenCalledTimes(2);
  });
});
