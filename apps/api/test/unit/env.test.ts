import { describe, expect, it } from 'vitest';
import { InvalidEnvError, parseEnv } from '../../src/config/env.js';

const REQUIRED = {
  MONGODB_URI: 'mongodb://localhost:27017/app',
  REDIS_URL: 'redis://localhost:6379',
  GITHUB_WEBHOOK_SECRET: 'a-long-enough-secret',
  GITHUB_APP_ID: '12345',
  GITHUB_APP_PRIVATE_KEY_PATH: '/secrets/app.pem',
  LLM_API_KEY: 'llm-key',
};

const OPENAI_COMPATIBLE = {
  ...REQUIRED,
  LLM_PROVIDER: 'openai-compatible',
  LLM_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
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
      LLM_PROVIDER: 'anthropic',
      LLM_MODEL: 'claude-sonnet-5-5',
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
      /MONGODB_URI[\s\S]*REDIS_URL[\s\S]*GITHUB_WEBHOOK_SECRET[\s\S]*GITHUB_APP_ID/,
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

  it('lets the Anthropic model be overridden', () => {
    expect(parseEnv({ ...REQUIRED, LLM_MODEL: 'claude-haiku-5-5' }).LLM_MODEL).toBe(
      'claude-haiku-5-5',
    );
  });

  describe('with the openai-compatible provider', () => {
    it('accepts a base URL and model', () => {
      const env = parseEnv(OPENAI_COMPATIBLE);

      expect(env).toMatchObject({ LLM_PROVIDER: 'openai-compatible', LLM_MODEL: 'some-model' });
    });

    it('requires a base URL and a model', () => {
      const { LLM_BASE_URL: _url, LLM_MODEL: _model, ...incomplete } = OPENAI_COMPATIBLE;

      expect(() => parseEnv(incomplete)).toThrow(
        /LLM_BASE_URL[\s\S]*LLM_MODEL|LLM_MODEL[\s\S]*LLM_BASE_URL/,
      );
    });

    it('rejects a base URL that is not a URL', () => {
      expect(() => parseEnv({ ...OPENAI_COMPATIBLE, LLM_BASE_URL: 'not-a-url' })).toThrow(
        /LLM_BASE_URL/,
      );
    });
  });

  it('rejects an unknown provider', () => {
    expect(() => parseEnv({ ...REQUIRED, LLM_PROVIDER: 'carrier-pigeon' })).toThrow(
      InvalidEnvError,
    );
  });
});
