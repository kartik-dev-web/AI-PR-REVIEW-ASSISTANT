// State of the review list, as a reducer so each change is easy to follow and
// to test. Live updates patch rows in place; a fetch replaces the whole page.
import type { ReviewItem, ReviewPage } from './types';

export interface ReviewListState {
  // The query the page was loaded for, so a page for old filters is never
  // shown as if it matched the current ones.
  key: string | null;
  page: ReviewPage | null;
  error: string | null;
}

export type ReviewListAction =
  | { type: 'loaded'; key: string; page: ReviewPage }
  | { type: 'failed'; key: string; message: string }
  | { type: 'patched'; item: ReviewItem };

export const initialReviewListState: ReviewListState = { key: null, page: null, error: null };

export function reviewListReducer(
  state: ReviewListState,
  action: ReviewListAction,
): ReviewListState {
  switch (action.type) {
    case 'loaded':
      return { key: action.key, page: action.page, error: null };

    case 'failed':
      // A failed refresh keeps the rows already on screen; only a first load
      // for a new query has nothing to fall back to.
      return {
        key: action.key,
        page: state.key === action.key ? state.page : null,
        error: action.message,
      };

    case 'patched': {
      if (!state.page?.items.some((item) => item.id === action.item.id)) return state;
      const items = state.page.items.map((item) =>
        item.id === action.item.id ? action.item : item,
      );
      return { ...state, page: { ...state.page, items } };
    }
  }
}
