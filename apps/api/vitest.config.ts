import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // The config module validates process.env on import, so tests need a
    // known environment before any source file loads.
    env: { NODE_ENV: 'test', LOG_LEVEL: 'silent' },
  },
});
