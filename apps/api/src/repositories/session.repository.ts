// Login sessions and the per-session repository cache, kept in Redis so they
// expire on their own and are shared by every API instance.
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { redis } from '../lib/redis.js';

const sessionDataSchema = z.object({
  githubId: z.number().int(),
  login: z.string(),
  avatarUrl: z.string(),
  // The user's GitHub token stays on the server; the browser only ever holds
  // the opaque session ID.
  accessToken: z.string(),
});

export type SessionData = z.infer<typeof sessionDataSchema>;

const accessibleRepoSchema = z.object({
  id: z.number().int(),
  fullName: z.string(),
  installationId: z.number().int(),
});

export type AccessibleRepo = z.infer<typeof accessibleRepoSchema>;

// 256 bits of randomness, hex encoded.
const SESSION_ID_PATTERN = /^[a-f0-9]{64}$/;

const sessionKey = (id: string): string => `session:${id}`;
const reposKey = (id: string): string => `session:${id}:repos`;

export function isSessionId(value: string): boolean {
  return SESSION_ID_PATTERN.test(value);
}

export async function createSession(data: SessionData, ttlSeconds: number): Promise<string> {
  const id = randomBytes(32).toString('hex');
  await redis.set(sessionKey(id), JSON.stringify(data), 'EX', ttlSeconds);
  return id;
}

export async function findSession(id: string): Promise<SessionData | null> {
  const raw = await redis.get(sessionKey(id));
  if (raw === null) return null;
  const parsed = sessionDataSchema.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
}

export async function deleteSession(id: string): Promise<void> {
  await redis.del(sessionKey(id), reposKey(id));
}

export async function findCachedRepos(id: string): Promise<AccessibleRepo[] | null> {
  const raw = await redis.get(reposKey(id));
  if (raw === null) return null;
  const parsed = z.array(accessibleRepoSchema).safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
}

export async function cacheRepos(
  id: string,
  repos: AccessibleRepo[],
  ttlSeconds: number,
): Promise<void> {
  await redis.set(reposKey(id), JSON.stringify(repos), 'EX', ttlSeconds);
}
