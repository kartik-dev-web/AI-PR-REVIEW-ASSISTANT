// The review list for the current filters: fetched from the API, then patched
// in place as live updates arrive.
import { useCallback, useEffect, useReducer } from 'react';
import { api, errorMessage } from './api';
import { type Filters, toReviewsQuery } from './filters';
import { initialReviewListState, reviewListReducer } from './review-list';
import type { ReviewItem, ReviewPage } from './types';

export interface ReviewListResource {
  // The latest page that loaded. While a new one is on its way this is still
  // the previous page, so the list can stay on screen instead of blinking out.
  page: ReviewPage | undefined;
  error: string | null;
  // True while the page on screen is not yet the one for the current filters.
  loading: boolean;
  patch: (item: ReviewItem) => void;
}

export function useReviewList(filters: Filters, refreshToken: number): ReviewListResource {
  const [state, dispatch] = useReducer(reviewListReducer, initialReviewListState);
  const key = toReviewsQuery(filters);

  useEffect(() => {
    const controller = new AbortController();

    api
      .reviews(key, controller.signal)
      .then(
        (page) => {
          // Same reasoning as useResource: a superseded request stays silent.
          if (controller.signal.aborted) return;
          dispatch({ type: 'loaded', key, page });
        },
        (err: unknown) => {
          if (controller.signal.aborted) return;
          dispatch({ type: 'failed', key, message: errorMessage(err) });
        },
      )
      .catch(() => undefined);

    return () => {
      controller.abort();
    };
  }, [key, refreshToken]);

  const patch = useCallback((item: ReviewItem) => {
    dispatch({ type: 'patched', item });
  }, []);

  const current = state.key === key;
  return {
    page: state.page ?? undefined,
    error: current ? state.error : null,
    loading: !current,
    patch,
  };
}
