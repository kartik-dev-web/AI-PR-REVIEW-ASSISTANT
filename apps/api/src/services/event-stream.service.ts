// Keeps track of the dashboards that are listening for live updates and hands
// each of them the events for repositories it may see.
import { RateLimitError } from '../errors/app-error.js';
import type { ReviewEventBus } from '../lib/review-events.js';
import type { ReviewListItem } from '../schemas/review-event.schema.js';
import type { AccessService } from './access.service.js';
import type { Session } from './auth.service.js';

export interface StreamClient {
  session: Session;
  send: (item: ReviewListItem) => void;
  close: () => void;
}

// A person rarely needs more than a few browser tabs, and every stream holds a
// connection open, so one session cannot take an unlimited number.
const MAX_STREAMS_PER_SESSION = 5;

export function createEventStreamService(access: AccessService, bus: ReviewEventBus) {
  const clients = new Set<StreamClient>();
  let subscription: Promise<() => void> | null = null;

  // Access is checked for every event rather than once at connect time, so a
  // stream stops showing a repository as soon as the user loses access to it.
  // The lookup is cached, so this does not call GitHub for each event.
  async function deliver(item: ReviewListItem): Promise<void> {
    await Promise.all(
      [...clients].map(async (client) => {
        try {
          const repos = await access.listRepos(client.session);
          if (clients.has(client) && repos.some((repo) => repo.id === item.repoId)) {
            client.send(item);
          }
        } catch {
          // The GitHub token expired or GitHub failed. Ending the stream makes
          // the browser reconnect, which reports the problem to the user.
          remove(client);
          client.close();
        }
      }),
    );
  }

  function remove(client: StreamClient): void {
    if (!clients.delete(client) || clients.size > 0) return;
    const stopping = subscription;
    subscription = null;
    // If the subscription itself failed there is nothing to undo, and the
    // failure has already been reported to the client that asked for it.
    void stopping?.then(
      (unsubscribe) => {
        unsubscribe();
      },
      () => undefined,
    );
  }

  async function add(client: StreamClient): Promise<() => void> {
    const open = [...clients].filter((c) => c.session.id === client.session.id).length;
    if (open >= MAX_STREAMS_PER_SESSION) {
      throw new RateLimitError('Too many open live connections for this login');
    }

    clients.add(client);
    try {
      // One bus subscription serves every client; it starts with the first.
      subscription ??= bus.subscribe((item) => void deliver(item));
      await subscription;
    } catch (err) {
      remove(client);
      throw err;
    }
    return () => {
      remove(client);
    };
  }

  // Ends every stream, so a shutting-down server is not held open by them.
  function closeAll(): void {
    for (const client of [...clients]) {
      remove(client);
      client.close();
    }
  }

  return { add, closeAll };
}

export type EventStreamService = ReturnType<typeof createEventStreamService>;
