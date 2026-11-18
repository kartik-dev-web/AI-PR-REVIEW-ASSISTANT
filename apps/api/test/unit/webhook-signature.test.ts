import { describe, expect, it } from 'vitest';
import { isValidSignature, signPayload } from '../../src/services/webhook-signature.js';

const SECRET = "It's a Secret to Everybody";
const BODY = Buffer.from('Hello, World!');

describe('signPayload', () => {
  // Reference values from GitHub's "Validating webhook deliveries" docs.
  it('matches the signature GitHub documents for a known payload', () => {
    expect(signPayload(BODY, SECRET)).toBe(
      'sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17',
    );
  });
});

describe('isValidSignature', () => {
  it('accepts a signature made with the shared secret', () => {
    expect(isValidSignature(BODY, signPayload(BODY, SECRET), SECRET)).toBe(true);
  });

  it('rejects a signature made with a different secret', () => {
    expect(isValidSignature(BODY, signPayload(BODY, 'another-secret'), SECRET)).toBe(false);
  });

  it('rejects when the body was changed after signing', () => {
    const signature = signPayload(BODY, SECRET);

    expect(isValidSignature(Buffer.from('Hello, World?'), signature, SECRET)).toBe(false);
  });

  it('rejects a signature of the wrong length instead of throwing', () => {
    expect(isValidSignature(BODY, 'sha256=abc', SECRET)).toBe(false);
  });
});
