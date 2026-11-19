// Calls to the API from the browser. Everything goes through /api on this
// origin, which the dashboard server forwards to the API, so the login cookie
// is sent automatically and no cross-origin setup is needed.
import type { Repo, ReviewDetail, ReviewPage, ScorePoint, Stats, User } from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorBody {
  error?: { message?: string };
}

async function messageFrom(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as ErrorBody;
    return body.error?.message ?? `Request failed (${response.status})`;
  } catch {
    return `Request failed (${response.status})`;
  }
}

// A 401 means the session ended, so there is nothing useful left to show here.
// `replace` keeps the dead page out of the Back button's history.
function sendToSignIn(): void {
  window.location.replace('/');
}

async function request(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('accept', 'application/json');
  const response = await fetch(`/api${path}`, { ...init, headers });
  if (response.status === 401) {
    sendToSignIn();
    throw new ApiError('Your session has ended. Please sign in again.', 401);
  }
  if (!response.ok) throw new ApiError(await messageFrom(response), response.status);
  return response;
}

async function getJson(path: string, signal?: AbortSignal): Promise<unknown> {
  const init: RequestInit = signal ? { signal } : {};
  return (await request(path, init)).json();
}

// The caller states what the endpoint returns; the response is not checked at
// runtime because this app and its API are built and deployed together.
export const api = {
  me: (signal?: AbortSignal) => getJson('/me', signal) as Promise<User>,
  repos: (signal?: AbortSignal) => getJson('/repos', signal) as Promise<{ items: Repo[] }>,
  reviews: (query: string, signal?: AbortSignal) =>
    getJson(`/reviews${query}`, signal) as Promise<ReviewPage>,
  review: (id: string, signal?: AbortSignal) =>
    getJson(`/reviews/${id}`, signal) as Promise<ReviewDetail>,
  stats: (query: string, signal?: AbortSignal) =>
    getJson(`/stats${query}`, signal) as Promise<Stats>,
  scoreHistory: (repo: string, signal?: AbortSignal) =>
    getJson(`/stats/score-history?repo=${encodeURIComponent(repo)}`, signal) as Promise<{
      items: ScorePoint[];
    }>,

  async retry(id: string): Promise<void> {
    await request(`/reviews/${id}/retry`, { method: 'POST' });
  },

  async signOut(): Promise<void> {
    await fetch('/api/auth/logout', { method: 'POST' });
  },
};

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong';
}
