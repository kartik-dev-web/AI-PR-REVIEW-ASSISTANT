import { describe, expect, it } from 'vitest';
import { InvalidEnvError, parseEnv } from '../../src/config/env.js';

const REQUIRED = {
  MONGODB_URI: 'mongodb://localhost:27017/app',
  REDIS_URL: 'redis://localhost:6379',
  GITHUB_WEBHOOK_SECRET: 'a-long-enough-secret',
  GITHUB_APP_ID: '12345',
  GITHUB_APP_PRIVATE_KEY_PATH: '/secrets/app.pem',
  LLM_API_KEY: 'llm-key',
  LLM_MODEL: 'some-model',
};

describe('parseEnv', () => {
  it('applies defaults when optional variables are missing', () => {
    expect(parseEnv(REQUIRED)).toEqual({
      ...REQUIRED,
      GITHUB_APP_ID: 12345,
      NODE_ENV: 'development',
      PORT: 4000,
      LOG_LEVEL: 'info',
      LLM_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
      REVIEW_RETRY_BACKOFF_MS: 5000,
    });
  });

  it('coerces PORT from a string to a number', () => {
    expect(parseEnv({ ...REQUIRED, PORT: '8080' }).PORT).toBe(8080);
  });

  it('rejects a port that is not a number', () => {
    expect(() => parseEnv({ ...REQUIRED, PORT: 'abc' })).toThrow(InvalidEnvError);
  });

  it('names every missing required variable in the error message', () => {
    expect(() => parseEnv({})).toThrow(
      /MONGODB_URI[\s\S]*REDIS_URL[\s\S]*GITHUB_WEBHOOK_SECRET[\s\S]*GITHUB_APP_ID[\s\S]*LLM_API_KEY[\s\S]*LLM_MODEL/,
    );
  });

  it('accepts an Atlas connection string', () => {
    const env = parseEnv({ ...REQUIRED, MONGODB_URI: 'mongodb+srv://user:pw@cluster.example.net' });

    expect(env.MONGODB_URI).toMatch(/^mongodb\+srv:/);
  });

  it('rejects a webhook secret that is too short', () => {
    expect(() => parseEnv({ ...REQUIRED, GITHUB_WEBHOOK_SECRET: 'short' })).toThrow(
      /GITHUB_WEBHOOK_SECRET: must be at least 16 characters/,
    );
  });

  it('rejects an App ID that is not numeric', () => {
    expect(() => parseEnv({ ...REQUIRED, GITHUB_APP_ID: 'Iv1.abc123' })).toThrow(
      /GITHUB_APP_ID: must be the numeric App ID/,
    );
  });

  it('requires a model name instead of guessing one', () => {
    const { LLM_MODEL: _omitted, ...withoutModel } = REQUIRED;

    expect(() => parseEnv(withoutModel)).toThrow(/LLM_MODEL/);
  });

  it('lets the LLM endpoint be overridden for another OpenAI-compatible provider', () => {
    const env = parseEnv({ ...REQUIRED, LLM_BASE_URL: 'https://api.groq.com/openai/v1' });

    expect(env.LLM_BASE_URL).toBe('https://api.groq.com/openai/v1');
  });

  it('rejects an LLM endpoint that is not a URL', () => {
    expect(() => parseEnv({ ...REQUIRED, LLM_BASE_URL: 'not-a-url' })).toThrow(/LLM_BASE_URL/);
  });
});
