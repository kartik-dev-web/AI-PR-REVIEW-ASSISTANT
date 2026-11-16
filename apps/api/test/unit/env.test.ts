import { describe, expect, it } from 'vitest';
import { InvalidEnvError, parseEnv } from '../../src/config/env.js';

const REQUIRED = {
  MONGODB_URI: 'mongodb://localhost:27017/app',
  REDIS_URL: 'redis://localhost:6379',
  GITHUB_WEBHOOK_SECRET: 'a-long-enough-secret',
};

describe('parseEnv', () => {
  it('applies defaults when optional variables are missing', () => {
    expect(parseEnv(REQUIRED)).toEqual({
      ...REQUIRED,
      NODE_ENV: 'development',
      PORT: 4000,
      LOG_LEVEL: 'info',
    });
  });

  it('coerces PORT from a string to a number', () => {
    expect(parseEnv({ ...REQUIRED, PORT: '8080' }).PORT).toBe(8080);
  });

  it('rejects a port that is not a number', () => {
    expect(() => parseEnv({ ...REQUIRED, PORT: 'abc' })).toThrow(InvalidEnvError);
  });

  it('names every missing required variable in the error message', () => {
    expect(() => parseEnv({})).toThrow(/MONGODB_URI[\s\S]*REDIS_URL[\s\S]*GITHUB_WEBHOOK_SECRET/);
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
});
