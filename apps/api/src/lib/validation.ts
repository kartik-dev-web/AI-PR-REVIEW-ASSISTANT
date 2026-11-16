// Validates untrusted input against a zod schema and converts failures into
// the API's own ValidationError, so every endpoint rejects bad input the same way.
import type { z } from 'zod';
import { ValidationError } from '../errors/app-error.js';

export function parseOrThrow<T extends z.ZodType>(
  schema: T,
  input: unknown,
  what: string,
): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new ValidationError(`Invalid ${what}`, details);
  }
  return result.data;
}
