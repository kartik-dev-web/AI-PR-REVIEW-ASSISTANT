import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FakeEventSource,
  installFakeEventSource,
  jsonResponse,
  reviewItem,
  stubFetch,
} from '@/test/fixtures';
import { retryDelay, useLiveReviews } from './use-live-reviews';

const USER = { githubId: 1, login: 'octocat', avatarUrl: 'https://example.com/a.png' };

function setup() {
  const onReview = vi.fn();
  const onReconnect = vi.fn();
  const view = renderHook(() => useLiveReviews({ onReview, onReconnect }));
  return { ...view, onReview, onReconnect };
}

// Moves the fake clock forward and lets the promises it unblocks finish.
const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('retryDelay', () => {
  it('doubles from one second and stops growing at half a minute', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 10].map(retryDelay)).toEqual([
      1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000,
    ]);
  });
});

describe('useLiveReviews', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installFakeEventSource();
    stubFetch((path) => (path === '/me' ? jsonResponse(USER) : undefined));
  });

  it('opens one connection to the events stream and reports it as connecting', () => {
    const { result } = setup();

    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.latest().url).toBe('/api/events');
    expect(result.current).toBe('connecting');
  });

  it('reports that it is live once the connection opens', () => {
    const { result } = setup();

    act(() => {
      FakeEventSource.latest().open();
    });

    expect(result.current).toBe('live');
  });

  it('hands each review update to the caller', () => {
    const { onReview } = setup();
    const item = reviewItem({ status: 'processing' });
    act(() => {
      FakeEventSource.latest().open();
    });

    act(() => {
      FakeEventSource.latest().send(JSON.stringify(item));
    });

    expect(onReview).toHaveBeenCalledWith(item);
  });

  it('ignores an update it cannot read', () => {
    const { onReview } = setup();
    act(() => {
      FakeEventSource.latest().open();
    });

    act(() => {
      FakeEventSource.latest().send('not json');
      FakeEventSource.latest().send(JSON.stringify({ hello: 'world' }));
    });

    expect(onReview).not.toHaveBeenCalled();
  });

  it('does not report a reconnect for the first connection', () => {
    const { onReconnect } = setup();

    act(() => {
      FakeEventSource.latest().open();
    });

    expect(onReconnect).not.toHaveBeenCalled();
  });

  describe('when the browser retries by itself', () => {
    it('shows "reconnecting", then reloads once it is back', () => {
      const { result, onReconnect } = setup();
      const source = FakeEventSource.latest();
      act(() => {
        source.open();
      });

      act(() => {
        source.fail(false);
      });
      expect(result.current).toBe('reconnecting');

      act(() => {
        source.open();
      });
      expect(result.current).toBe('live');
      expect(onReconnect).toHaveBeenCalledOnce();
      expect(FakeEventSource.instances).toHaveLength(1);
    });
  });

  describe('when the browser gives up', () => {
    it('opens a new connection itself after a pause, once the login is confirmed', async () => {
      const { result, onReconnect } = setup();
      act(() => {
        FakeEventSource.latest().open();
      });

      act(() => {
        FakeEventSource.latest().fail(true);
      });
      expect(result.current).toBe('reconnecting');
      expect(FakeEventSource.instances).toHaveLength(1);

      await tick(1_000);
      expect(FakeEventSource.instances).toHaveLength(2);

      act(() => {
        FakeEventSource.latest().open();
      });
      expect(result.current).toBe('live');
      expect(onReconnect).toHaveBeenCalledOnce();
    });

    it('waits longer after each failed attempt', async () => {
      setup();
      act(() => {
        FakeEventSource.latest().fail(true);
      });

      await tick(1_000);
      expect(FakeEventSource.instances).toHaveLength(2);
      act(() => {
        FakeEventSource.latest().fail(true);
      });

      await tick(1_999);
      expect(FakeEventSource.instances).toHaveLength(2);
      await tick(1);
      expect(FakeEventSource.instances).toHaveLength(3);
    });

    it('starts the pauses over once a connection has worked', async () => {
      setup();
      act(() => {
        FakeEventSource.latest().fail(true);
      });
      await tick(1_000);
      act(() => {
        FakeEventSource.latest().fail(true);
      });
      await tick(2_000);
      act(() => {
        FakeEventSource.latest().open();
        FakeEventSource.latest().fail(true);
      });

      await tick(1_000);

      expect(FakeEventSource.instances).toHaveLength(4);
    });

    it('keeps waiting while the server cannot be reached', async () => {
      stubFetch(() => jsonResponse({ error: { message: 'Bad gateway' } }, 502));
      setup();
      act(() => {
        FakeEventSource.latest().fail(true);
      });

      await tick(1_000);
      expect(FakeEventSource.instances).toHaveLength(1);

      await tick(2_000);
      expect(FakeEventSource.instances).toHaveLength(1);
    });

    it('sends the person to sign in when the login has ended', async () => {
      const replace = vi.fn();
      vi.stubGlobal('location', { replace });
      stubFetch(() => jsonResponse({ error: { message: 'Please log in' } }, 401));
      setup();
      act(() => {
        FakeEventSource.latest().fail(true);
      });

      await tick(1_000);

      expect(replace).toHaveBeenCalledWith('/');
    });
  });

  it('closes the connection and stops retrying when the component goes away', async () => {
    const { unmount } = setup();
    const first = FakeEventSource.latest();
    act(() => {
      first.fail(true);
    });

    unmount();
    await tick(60_000);

    expect(first.closed).toBe(true);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it('calls the latest handler without opening another connection', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(
      ({ onReview }) => useLiveReviews({ onReview, onReconnect: vi.fn() }),
      {
        initialProps: { onReview: first },
      },
    );
    act(() => {
      FakeEventSource.latest().open();
    });

    rerender({ onReview: second });
    act(() => {
      FakeEventSource.latest().send(JSON.stringify(reviewItem()));
    });

    expect(FakeEventSource.instances).toHaveLength(1);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });
});
