// Parses and validates environment variables. Kept free of side effects so
// the validation rules can be unit tested without touching process.env.
import { z } from 'zod';

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must be a mongodb:// connection string'),
  REDIS_URL: z.string().regex(/^rediss?:\/\//, 'must be a redis:// connection string'),
  // A short secret makes the webhook signature guessable, so enforce a floor.
  GITHUB_WEBHOOK_SECRET: z.string().min(16, 'must be at least 16 characters'),
  GITHUB_APP_ID: z
    .string()
    .regex(/^\d+$/, 'must be the numeric App ID from the GitHub App settings page')
    .transform(Number),
  // A path rather than the key itself: PEM files are multi-line, which is
  // awkward in .env files, and hosts such as Render mount secrets as files.
  GITHUB_APP_PRIVATE_KEY_PATH: z.string().min(1),
  LLM_API_KEY: z.string().min(1),
  // Base delay for the first retry of a failed review job; doubles each attempt.
  REVIEW_RETRY_BACKOFF_MS: z.coerce.number().int().min(1).default(5_000),
});

// The provider decides which extra settings are required, so each variant
// declares its own and the app fails at startup if one is missing.
const llmSchema = z.discriminatedUnion('LLM_PROVIDER', [
  z.object({
    LLM_PROVIDER: z.literal('anthropic'),
    LLM_MODEL: z.string().min(1).default('claude-sonnet-5-5'),
  }),
  z.object({
    LLM_PROVIDER: z.literal('openai-compatible'),
    LLM_BASE_URL: z.url(),
    LLM_MODEL: z.string().min(1),
  }),
]);

const envSchema = z.preprocess(
  (source) => ({ LLM_PROVIDER: 'anthropic', ...(source as Record<string, unknown>) }),
  z.intersection(baseSchema, llmSchema),
);

export type Env = z.infer<typeof envSchema>;

export class InvalidEnvError extends Error {
  constructor(problems: string[]) {
    super(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'InvalidEnvError';
  }
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    throw new InvalidEnvError(problems);
  }
  return result.data;
}
