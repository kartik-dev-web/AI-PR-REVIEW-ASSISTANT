import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useResource } from './use-resource';

// A promise the test settles by hand, to control the order answers arrive in.
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useResource', () => {
  it('loads the data for its key', async () => {
    const { result } = renderHook(() => useResource('a', () => Promise.resolve('hello')));

    expect(result.current).toEqual({ data: undefined, error: null, loading: true });
    await waitFor(() => {
      expect(result.current.data).toBe('hello');
    });
    expect(result.current).toEqual({ data: 'hello', error: null, loading: false });
  });

  it('loads nothing while the key is null', () => {
    const fetcher = vi.fn(() => Promise.resolve('x'));

    const { result } = renderHook(() => useResource(null, fetcher));

    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });

  it('starts over when the key changes, without showing the old key’s data', async () => {
    const { result, rerender } = renderHook(
      ({ key }) => useResource(key, () => Promise.resolve(`data for ${key}`)),
      { initialProps: { key: 'a' } },
    );
    await waitFor(() => {
      expect(result.current.data).toBe('data for a');
    });

    rerender({ key: 'b' });

    expect(result.current).toEqual({ data: undefined, error: null, loading: true });
    await waitFor(() => {
      expect(result.current.data).toBe('data for b');
    });
  });

  it('keeps showing the data while a refresh of the same key is in flight', async () => {
    const second = deferred<string>();
    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('first')
      .mockReturnValueOnce(second.promise);
    const { result, rerender } = renderHook(({ token }) => useResource('a', fetcher, token), {
      initialProps: { token: 0 },
    });
    await waitFor(() => {
      expect(result.current.data).toBe('first');
    });

    rerender({ token: 1 });

    expect(result.current).toEqual({ data: 'first', error: null, loading: false });
    second.resolve('second');
    await waitFor(() => {
      expect(result.current.data).toBe('second');
    });
  });

  it('reports the error when the first load fails', async () => {
    const { result } = renderHook(() =>
      useResource('a', () => Promise.reject(new Error('Network down'))),
    );

    await waitFor(() => {
      expect(result.current.error).toBe('Network down');
    });
    expect(result.current).toEqual({ data: undefined, error: 'Network down', loading: false });
  });

  it('keeps the old data, and reports the problem, when a refresh fails', async () => {
    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('first')
      .mockRejectedValueOnce(new Error('Network down'));
    const { result, rerender } = renderHook(({ token }) => useResource('a', fetcher, token), {
      initialProps: { token: 0 },
    });
    await waitFor(() => {
      expect(result.current.data).toBe('first');
    });

    rerender({ token: 1 });

    await waitFor(() => {
      expect(result.current.error).toBe('Network down');
    });
    expect(result.current.data).toBe('first');
  });

  it('clears the error once a later load succeeds', async () => {
    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce('recovered');
    const { result, rerender } = renderHook(({ token }) => useResource('a', fetcher, token), {
      initialProps: { token: 0 },
    });
    await waitFor(() => {
      expect(result.current.error).toBe('Network down');
    });

    rerender({ token: 1 });

    await waitFor(() => {
      expect(result.current).toEqual({ data: 'recovered', error: null, loading: false });
    });
  });

  it('ignores a slow answer from a request that has been replaced', async () => {
    const slow = deferred<string>();
    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce('newer');
    const { result, rerender } = renderHook(({ token }) => useResource('a', fetcher, token), {
      initialProps: { token: 0 },
    });

    rerender({ token: 1 });
    await waitFor(() => {
      expect(result.current.data).toBe('newer');
    });
    slow.resolve('older');
    await Promise.resolve();

    expect(result.current.data).toBe('newer');
  });

  it('aborts the request when the component goes away', () => {
    let signal: AbortSignal | undefined;
    const { unmount } = renderHook(() =>
      useResource('a', (s) => {
        signal = s;
        return new Promise<string>(() => undefined);
      }),
    );

    unmount();

    expect(signal?.aborted).toBe(true);
  });
});
