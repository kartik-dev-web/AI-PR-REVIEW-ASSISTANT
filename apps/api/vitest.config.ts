import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // The config module validates process.env on import, so tests need a
    // known environment before any source file loads. Integration tests use
    // their own database and Redis DB index to stay clear of development data.
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      MONGODB_URI: 'mongodb://localhost:27017/pr-review-test',
      REDIS_URL: 'redis://localhost:6379/1',
      GITHUB_WEBHOOK_SECRET: 'test-webhook-secret',
    },
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['test/unit/**/*.test.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/integration/**/*.test.ts'],
          setupFiles: ['test/helpers/integration-setup.ts'],
          // These suites share one database and one queue.
          fileParallelism: false,
        },
      },
    ],
  },
});
