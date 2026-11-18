// Verifies that a webhook body was signed by GitHub with the shared secret.
import { createHmac, timingSafeEqual } from 'node:crypto';

const SIGNATURE_PREFIX = 'sha256=';

export function signPayload(rawBody: Buffer, secret: string): string {
  return SIGNATURE_PREFIX + createHmac('sha256', secret).update(rawBody).digest('hex');
}

export function isValidSignature(rawBody: Buffer, signature: string, secret: string): boolean {
  const expected = Buffer.from(signPayload(rawBody, secret));
  const received = Buffer.from(signature);
  // timingSafeEqual throws on different lengths, and a plain === comparison
  // would leak how many leading characters matched.
  return expected.length === received.length && timingSafeEqual(expected, received);
}
