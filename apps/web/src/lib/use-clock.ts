// The current time, refreshed on a schedule, so "3 minutes ago" and "14s" keep
// moving while the page stays open. A plain Date.now() in a component would be
// read once and then go stale.
import { useSyncExternalStore } from 'react';

// Each clock only ticks while something is using it, and every user of one
// shares its timer.
function createClock(intervalMs: number): () => number {
  let now = Date.now();

  function subscribe(onChange: () => void): () => void {
    // Catch up first: the page may have sat idle with nobody subscribed.
    now = Date.now();
    const timer = setInterval(() => {
      now = Date.now();
      onChange();
    }, intervalMs);
    return () => {
      clearInterval(timer);
    };
  }

  return () =>
    useSyncExternalStore(
      subscribe,
      () => now,
      () => now,
    );
}

// For relative times, which change slowly.
export const useNow = createClock(30_000);

// For the elapsed-seconds counter on a running review.
export const useSecondClock = createClock(1_000);
