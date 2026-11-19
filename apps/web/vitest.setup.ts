// Runs before every test file: rendered components are removed after each
// test, and anything a test replaced on the global object (fetch,
// EventSource, timers) is put back, so one test never leaks into the next.
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
