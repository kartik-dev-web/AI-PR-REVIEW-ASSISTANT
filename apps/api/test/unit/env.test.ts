import { describe, expect, it } from 'vitest';
import { InvalidEnvError, parseEnv } from '../../src/config/env.js';

describe('parseEnv', () => {
  it('applies defaults when optional variables are missing', () => {
    expect(parseEnv({})).toEqual({ NODE_ENV: 'development', PORT: 4000, LOG_LEVEL: 'info' });
  });

  it('coerces PORT from a string to a number', () => {
    expect(parseEnv({ PORT: '8080' }).PORT).toBe(8080);
  });

  it('rejects a port that is not a number', () => {
    expect(() => parseEnv({ PORT: 'abc' })).toThrow(InvalidEnvError);
  });

  it('names every invalid variable in the error message', () => {
    expect(() => parseEnv({ NODE_ENV: 'staging', LOG_LEVEL: 'loud' })).toThrow(
      /NODE_ENV[\s\S]*LOG_LEVEL/,
    );
  });
});
