// A number that goes up when something asks for a reload. Several requests in
// quick succession (a review produces a handful of live updates) collapse into
// one reload after things settle.
import { useCallback, useEffect, useRef, useState } from 'react';

export function useRefreshToken(delayMs: number): [token: number, requestRefresh: () => void] {
  const [token, setToken] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const requestRefresh = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setToken((current) => current + 1);
    }, delayMs);
  }, [delayMs]);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );

  return [token, requestRefresh];
}
