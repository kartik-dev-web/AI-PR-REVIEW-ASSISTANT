// What the live pipeline shows: the review being worked on and how many wait.
// It loads that once, follows live updates from then on, and keeps a review
// that has just finished on screen for a few seconds before going quiet.
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { api } from './api';
import { initialPipelineState, isInFlight, pipelineReducer, type PipelineState } from './pipeline';
import type { ReviewItem } from './types';

// Long enough to see the result of a review, short enough not to linger.
export const FINISHED_VISIBLE_MS = 9_000;

export interface PipelineResource {
  state: PipelineState;
  // Feed every live update to this.
  handleEvent: (item: ReviewItem) => void;
}

export function usePipeline(refreshToken: number): PipelineResource {
  const [state, dispatch] = useReducer(pipelineReducer, initialPipelineState);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    // Two small requests: the review being processed, and the size of the line.
    Promise.all([
      api.reviews('?status=processing&limit=1', signal),
      api.reviews('?status=queued&limit=1', signal),
    ])
      .then(
        ([processing, queued]) => {
          if (signal.aborted) return;
          dispatch({ type: 'loaded', active: processing.items[0] ?? null, queued: queued.total });
        },
        // The pipeline is a bonus view: if it cannot load it stays as it was.
        () => undefined,
      )
      .catch(() => undefined);

    return () => {
      controller.abort();
    };
  }, [refreshToken]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) clearTimeout(timer);
    };
  }, []);

  const handleEvent = useCallback((item: ReviewItem) => {
    dispatch({ type: 'event', item });
    if (isInFlight(item)) return;

    const timer = setTimeout(() => {
      timers.current.delete(timer);
      dispatch({ type: 'settled', id: item.id });
    }, FINISHED_VISIBLE_MS);
    timers.current.add(timer);
  }, []);

  return { state, handleEvent };
}
