// Listens for live review updates over Server-Sent Events.
//
// Browsers reconnect a dropped stream by themselves, but only when the drop is
// a network error. If the server answers the retry with an error status, as the
// dashboard's proxy does while the API restarts, the browser gives up for good.
// So when that happens this hook starts over itself, with growing pauses.
// Updates sent while the connection was down are lost either way, so every
// reconnect is reported and the caller reloads its data.
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { parseReviewEvent } from './live';
import type { ReviewItem } from './types';

export type LiveState = 'connecting' | 'live' | 'reconnecting';

interface Handlers {
  onReview: (item: ReviewItem) => void;
  onReconnect: () => void;
}

const RETRY_BASE_MS = 1_000;
const RETRY_MAX_MS = 30_000;

export function retryDelay(attempt: number): number {
  return Math.min(RETRY_BASE_MS * 2 ** attempt, RETRY_MAX_MS);
}

export function useLiveReviews(handlers: Handlers): LiveState {
  const [state, setState] = useState<LiveState>('connecting');

  // Read through a ref so the connection is opened once, not on every render.
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    let source: EventSource | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let hasConnected = false;
    let stopped = false;

    function scheduleReconnect(): void {
      if (stopped) return;
      setState('reconnecting');
      retryTimer = setTimeout(() => {
        // Asking who is signed in first means a login that has ended sends
        // the person to the sign-in page, instead of this loop never ending.
        api.me().then(connect, scheduleReconnect);
      }, retryDelay(attempt));
      attempt += 1;
    }

    function connect(): void {
      if (stopped) return;
      const stream = new EventSource('/api/events');
      source = stream;

      stream.onopen = () => {
        attempt = 0;
        setState('live');
        if (hasConnected) handlersRef.current.onReconnect();
        hasConnected = true;
      };
      stream.onerror = () => {
        if (stream.readyState === EventSource.CLOSED) {
          stream.close();
          scheduleReconnect();
        } else {
          // Still connecting: the browser is retrying on its own.
          setState('reconnecting');
        }
      };
      stream.addEventListener('review', (event) => {
        const item = parseReviewEvent((event as MessageEvent<unknown>).data);
        if (item) handlersRef.current.onReview(item);
      });
    }

    connect();

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      source?.close();
    };
  }, []);

  return state;
}
