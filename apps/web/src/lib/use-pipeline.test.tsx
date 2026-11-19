import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { jsonResponse, page, reviewItem, stubFetch } from '@/test/fixtures';
import { FINISHED_VISIBLE_MS, usePipeline } from './use-pipeline';
import type { ReviewItem } from './types';

const working = () => reviewItem({ status: 'processing', stage: 'analyzing' });

// What the API says: the review being processed, and how many wait.
function serve(options: { processing?: ReviewItem[]; queued?: number } = {}) {
  return stubFetch((path) => {
    if (path.startsWith('/reviews?status=processing')) {
      return jsonResponse(page(options.processing ?? []));
    }
    if (path.startsWith('/reviews?status=queued')) {
      return jsonResponse(page([], { total: options.queued ?? 0 }));
    }
    return undefined;
  });
}

describe('usePipeline', () => {
  it('starts with nothing in the pipeline', () => {
    serve();

    const { result } = renderHook(() => usePipeline(0));

    expect(result.current.state).toEqual({ active: null, queued: 0, finished: null });
  });

  it('loads the review being worked on and the length of the queue', async () => {
    const item = working();
    serve({ processing: [item], queued: 4 });

    const { result } = renderHook(() => usePipeline(0));

    await waitFor(() => {
      expect(result.current.state).toMatchObject({ active: item, queued: 4 });
    });
  });

  it('asks for one review in each of the two states, not for whole lists', () => {
    const fetchMock = serve();

    renderHook(() => usePipeline(0));

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/reviews?status=processing&limit=1',
      '/api/reviews?status=queued&limit=1',
    ]);
  });

  it('loads again when asked to refresh', async () => {
    const fetchMock = serve();
    const { rerender } = renderHook(({ token }) => usePipeline(token), {
      initialProps: { token: 0 },
    });

    rerender({ token: 1 });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });
  });

  it('stays as it was when the pipeline cannot be loaded', async () => {
    const fetchMock = stubFetch(() => jsonResponse({ error: { message: 'Bad gateway' } }, 502));

    const { result } = renderHook(() => usePipeline(0));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    expect(result.current.state).toEqual({ active: null, queued: 0, finished: null });
  });

  it('moves a review through the pipeline as live updates arrive', () => {
    serve();
    const { result } = renderHook(() => usePipeline(0));
    const item = working();

    act(() => {
      result.current.handleEvent(item);
    });

    expect(result.current.state.active).toEqual(item);
  });

  describe('when a review finishes', () => {
    it('keeps it on screen for a few seconds, then lets it go', () => {
      vi.useFakeTimers();
      serve();
      const { result } = renderHook(() => usePipeline(0));
      const item = working();
      act(() => {
        result.current.handleEvent(item);
      });

      act(() => {
        result.current.handleEvent({ ...item, status: 'completed', stage: null });
      });
      expect(result.current.state.finished?.id).toBe(item.id);

      act(() => {
        vi.advanceTimersByTime(FINISHED_VISIBLE_MS - 1);
      });
      expect(result.current.state.finished?.id).toBe(item.id);

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current.state.finished).toBeNull();
    });

    it("does not let the first review's timer remove the next one early", () => {
      vi.useFakeTimers();
      serve();
      const { result } = renderHook(() => usePipeline(0));
      const first = working();
      const second = working();
      act(() => {
        result.current.handleEvent(first);
        result.current.handleEvent({ ...first, status: 'completed', stage: null });
      });
      act(() => {
        vi.advanceTimersByTime(FINISHED_VISIBLE_MS - 1_000);
        result.current.handleEvent(second);
        result.current.handleEvent({ ...second, status: 'completed', stage: null });
      });

      act(() => {
        vi.advanceTimersByTime(1_000);
      });

      expect(result.current.state.finished?.id).toBe(second.id);
    });

    it('does not start the timer for a review that is still moving', () => {
      vi.useFakeTimers();
      serve();
      const { result } = renderHook(() => usePipeline(0));
      const item = working();

      act(() => {
        result.current.handleEvent(item);
        vi.advanceTimersByTime(FINISHED_VISIBLE_MS * 2);
      });

      expect(result.current.state.active).toEqual(item);
    });

    it('clears its timers when the page goes away', () => {
      vi.useFakeTimers();
      serve();
      const { result, unmount } = renderHook(() => usePipeline(0));
      const item = working();
      act(() => {
        result.current.handleEvent(item);
        result.current.handleEvent({ ...item, status: 'completed', stage: null });
      });

      unmount();

      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
