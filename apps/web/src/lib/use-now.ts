// The current time, refreshed periodically, so "3 minutes ago" keeps moving
// while the page stays open. A plain Date.now() in a component would be
// calculated once and then go stale.
import { useSyncExternalStore } from 'react';

const TICK_MS = 30_000;

let now = Date.now();

function subscribe(onChange: () => void): () => void {
  // Catch up first: the page may have sat idle with nobody subscribed.
  now = Date.now();
  const timer = setInterval(() => {
    now = Date.now();
    onChange();
  }, TICK_MS);
  return () => {
    clearInterval(timer);
  };
}

export function useNow(): number {
  return useSyncExternalStore(
    subscribe,
    () => now,
    () => now,
  );
}
