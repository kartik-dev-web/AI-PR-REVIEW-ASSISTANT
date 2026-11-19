// Parses and validates environment variables. Kept free of side effects so
// the validation rules can be unit tested without touching process.env.
import { z } from 'zod';

// The language model settings are their own schema because the evaluation
// script needs them and nothing else: it must not demand GitHub credentials
// or database URLs just to score the model.
const llmEnvSchema = z.object({
  // Reviews run on Gemini's free tier through its OpenAI-compatible endpoint.
  LLM_API_KEY: z.string().min(1),
  LLM_BASE_URL: z.url().default('https://generativelanguage.googleapis.com/v1beta/openai/'),
  // No default: Google retires and renames models often, so a baked-in name
  // would break silently. List the current ones in Google AI Studio.
  LLM_MODEL: z.string().min(1),
});

const envSchema = z.object({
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
  // How many reverse proxies sit in front of the API. Rate limits are applied
  // per client address, and behind a proxy the real address is only in the
  // X-Forwarded-For header, which Express trusts for exactly this many hops.
  // Too high lets clients spoof their address; too low makes everyone share
  // the proxy's address. 1 suits the dashboard's /api proxy or one host proxy.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  // The GitHub App's OAuth credentials, used to log dashboard users in.
  GITHUB_CLIENT_ID: z.string().min(1),
  GITHUB_CLIENT_SECRET: z.string().min(1),
  // Where the dashboard is served. Login redirects back here, and the OAuth
  // callback URL registered on the GitHub App is `${WEB_URL}/api/auth/github/callback`
  // because the dashboard proxies /api to this server.
  WEB_URL: z
    .url()
    .default('http://localhost:3000')
    .transform((url) => url.replace(/\/+$/, '')),
  ...llmEnvSchema.shape,
  // Base delay for the first retry of a failed review job; doubles each attempt.
  REVIEW_RETRY_BACKOFF_MS: z.coerce.number().int().min(1).default(5_000),
});

export type Env = z.infer<typeof envSchema>;
export type LlmEnv = z.infer<typeof llmEnvSchema>;

export class InvalidEnvError extends Error {
  constructor(problems: string[]) {
    super(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'InvalidEnvError';
  }
}

function parseWith<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined>,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    throw new InvalidEnvError(problems);
  }
  return result.data;
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  return parseWith(envSchema, source);
}

export function parseLlmEnv(source: Record<string, string | undefined>): LlmEnv {
  return parseWith(llmEnvSchema, source);
}
