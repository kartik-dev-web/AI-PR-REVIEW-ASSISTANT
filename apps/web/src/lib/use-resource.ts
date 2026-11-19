// Loads one piece of data from the API and keeps it fresh without flicker:
// while a refresh is in flight the previous data stays on screen.
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from './api';

export interface Resource<T> {
  data: T | undefined;
  error: string | null;
  // True only while there is nothing to show yet, not during a refresh.
  loading: boolean;
}

interface Result<T> {
  key: string;
  data: T | undefined;
  error: string | null;
}

// `key` names what is being loaded (a null key loads nothing). Changing it
// starts a new load; changing `refreshToken` reloads the same thing quietly.
export function useResource<T>(
  key: string | null,
  fetcher: (signal: AbortSignal) => Promise<T>,
  refreshToken: string | number = 0,
): Resource<T> {
  const [result, setResult] = useState<Result<T> | null>(null);

  // The fetcher is a new function on every render; reading it through a ref
  // lets the effect depend only on what actually should trigger a load.
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();

    fetcherRef
      .current(controller.signal)
      .then(
        (data) => {
          // A newer request has replaced this one; its answer must not
          // overwrite the newer data if it happens to arrive late.
          if (controller.signal.aborted) return;
          setResult({ key, data, error: null });
        },
        (err: unknown) => {
          // An aborted request means the view moved on; it is not an error.
          if (controller.signal.aborted) return;
          setResult((previous) => ({
            key,
            data: previous?.key === key ? previous.data : undefined,
            error: errorMessage(err),
          }));
        },
      )
      .catch(() => undefined);

    return () => {
      controller.abort();
    };
  }, [key, refreshToken]);

  const current = result?.key === key ? result : null;
  return {
    data: current?.data,
    error: current?.error ?? null,
    loading: key !== null && current === null,
  };
}
