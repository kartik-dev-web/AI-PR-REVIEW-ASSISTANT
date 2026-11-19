import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Shared fakes would otherwise carry call counts from one test to the next.
    clearMocks: true,
    // The config module validates process.env on import, so tests need a
    // known environment before any source file loads. Integration tests use
    // their own database and Redis DB index to stay clear of development data.
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      MONGODB_URI: 'mongodb://localhost:27017/pr-review-test',
      REDIS_URL: 'redis://localhost:6379/1',
      GITHUB_WEBHOOK_SECRET: 'test-webhook-secret',
      // The GitHub and LLM clients are replaced by fakes in tests, so these
      // only need to pass validation.
      GITHUB_APP_ID: '12345',
      GITHUB_APP_PRIVATE_KEY_PATH: 'unused-in-tests.pem',
      GITHUB_CLIENT_ID: 'test-client-id',
      GITHUB_CLIENT_SECRET: 'test-client-secret',
      LLM_API_KEY: 'test-llm-key',
      LLM_MODEL: 'test-model',
      // Short so tests that exercise retries do not wait seconds per attempt.
      REVIEW_RETRY_BACKOFF_MS: '20',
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
