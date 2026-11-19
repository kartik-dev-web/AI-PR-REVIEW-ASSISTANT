import { describe, expect, it } from 'vitest';
import { page, reviewItem } from '@/test/fixtures';
import { initialReviewListState, reviewListReducer, type ReviewListState } from './review-list';

describe('reviewListReducer', () => {
  it('stores a loaded page with the query it was loaded for', () => {
    const loaded = page([reviewItem()]);

    const state = reviewListReducer(initialReviewListState, {
      type: 'loaded',
      key: '?limit=20',
      page: loaded,
    });

    expect(state).toEqual({ key: '?limit=20', page: loaded, error: null });
  });

  it('clears an earlier error when a load succeeds', () => {
    const failed: ReviewListState = { key: 'a', page: null, error: 'boom' };

    const state = reviewListReducer(failed, { type: 'loaded', key: 'a', page: page([]) });

    expect(state.error).toBeNull();
  });

  it('keeps the rows on screen when a refresh of the same query fails', () => {
    const shown = page([reviewItem()]);
    const state = reviewListReducer(
      { key: 'a', page: shown, error: null },
      { type: 'failed', key: 'a', message: 'offline' },
    );

    expect(state).toEqual({ key: 'a', page: shown, error: 'offline' });
  });

  it('shows no rows when the first load of a new query fails', () => {
    const state = reviewListReducer(
      { key: 'a', page: page([reviewItem()]), error: null },
      { type: 'failed', key: 'b', message: 'offline' },
    );

    expect(state).toEqual({ key: 'b', page: null, error: 'offline' });
  });

  describe('patched', () => {
    it('replaces the matching row and leaves the others alone', () => {
      const first = reviewItem({ status: 'processing' });
      const second = reviewItem();
      const state: ReviewListState = { key: 'a', page: page([first, second]), error: null };

      const next = reviewListReducer(state, {
        type: 'patched',
        item: { ...first, status: 'completed', score: 91 },
      });

      expect(next.page?.items[0]).toMatchObject({ id: first.id, status: 'completed', score: 91 });
      expect(next.page?.items[1]).toBe(second);
    });

    it('keeps the page totals', () => {
      const item = reviewItem();
      const state: ReviewListState = {
        key: 'a',
        page: page([item], { total: 45, page: 2 }),
        error: null,
      };

      const next = reviewListReducer(state, { type: 'patched', item: { ...item, score: 10 } });

      expect(next.page).toMatchObject({ total: 45, page: 2 });
    });

    it('ignores a review that is not on this page', () => {
      const state: ReviewListState = { key: 'a', page: page([reviewItem()]), error: null };

      const next = reviewListReducer(state, { type: 'patched', item: reviewItem() });

      expect(next).toBe(state);
    });

    it('ignores an update that arrives before anything has loaded', () => {
      const next = reviewListReducer(initialReviewListState, {
        type: 'patched',
        item: reviewItem(),
      });

      expect(next).toBe(initialReviewListState);
    });
  });
});
