// The width of an element, kept current as the window changes size, so the
// chart can be drawn at its real size and its text stays readable on phones.
import { useCallback, useState } from 'react';

export function useElementWidth(
  fallback: number,
): [ref: (node: HTMLElement | null) => void, width: number] {
  const [width, setWidth] = useState(fallback);

  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (!node) return;
      setWidth(node.clientWidth || fallback);
      // Not every environment has it (for example the test renderer).
      if (typeof ResizeObserver === 'undefined') return;

      const observer = new ResizeObserver(([entry]) => {
        if (entry) setWidth(Math.floor(entry.contentRect.width) || fallback);
      });
      observer.observe(node);
      return () => {
        observer.disconnect();
      };
    },
    [fallback],
  );

  return [ref, width];
}
