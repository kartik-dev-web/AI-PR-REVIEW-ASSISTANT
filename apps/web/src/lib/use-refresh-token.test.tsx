import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useRefreshToken } from './use-refresh-token';

describe('useRefreshToken', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('starts at zero and stays there until something asks for a refresh', () => {
    const { result } = renderHook(() => useRefreshToken(400));

    act(() => {
      vi.advanceTimersByTime(5_000);
    });

    expect(result.current[0]).toBe(0);
  });

  it('goes up once the delay has passed', () => {
    const { result } = renderHook(() => useRefreshToken(400));

    act(() => {
      result.current[1]();
    });
    expect(result.current[0]).toBe(0);
    act(() => {
      vi.advanceTimersByTime(400);
    });

    expect(result.current[0]).toBe(1);
  });

  it('turns a burst of requests into a single refresh', () => {
    const { result } = renderHook(() => useRefreshToken(400));

    act(() => {
      result.current[1]();
      vi.advanceTimersByTime(300);
      result.current[1]();
      vi.advanceTimersByTime(300);
      result.current[1]();
      vi.advanceTimersByTime(400);
    });

    expect(result.current[0]).toBe(1);
  });

  it('handles a later burst as a new refresh', () => {
    const { result } = renderHook(() => useRefreshToken(400));

    act(() => {
      result.current[1]();
      vi.advanceTimersByTime(400);
    });
    act(() => {
      result.current[1]();
      vi.advanceTimersByTime(400);
    });

    expect(result.current[0]).toBe(2);
  });

  it('gives its function a stable identity so effects that use it do not rerun', () => {
    const { result, rerender } = renderHook(() => useRefreshToken(400));
    const first = result.current[1];

    rerender();

    expect(result.current[1]).toBe(first);
  });

  it('drops a pending refresh when the component goes away', () => {
    const { result, unmount } = renderHook(() => useRefreshToken(400));
    act(() => {
      result.current[1]();
    });

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
