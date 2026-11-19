// Reads the filters from the URL and writes changes back to it.
import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { type Filters, parseFilters, toQueryString } from './filters';

function replaceUrl(filters: Filters): void {
  // The History API updates the address bar without asking the server for a
  // new page, and Next.js keeps useSearchParams in step with it.
  window.history.replaceState(null, '', `${window.location.pathname}${toQueryString(filters)}`);
}

export function useFilters(): [
  filters: Filters,
  update: (patch: Partial<Filters>) => void,
  clear: () => void,
] {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const filters = useMemo(() => parseFilters(new URLSearchParams(query)), [query]);

  // Changes merge into what the address bar holds right now, not into the
  // filters of the render that created the callback. A search typed a moment
  // ago and a dropdown changed since would otherwise undo each other.
  const update = useCallback((patch: Partial<Filters>) => {
    const current = parseFilters(new URLSearchParams(window.location.search));
    // Any filter change goes back to the first page, unless it is a page change.
    replaceUrl({ ...current, page: 1, ...patch });
  }, []);

  const clear = useCallback(() => {
    replaceUrl({ page: 1 });
  }, []);

  return [filters, update, clear];
}
