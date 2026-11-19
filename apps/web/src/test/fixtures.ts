// Data and fakes shared by the tests.
import { vi } from 'vitest';
import type { Repo, ReviewDetail, ReviewItem, ReviewPage, ScorePoint, Stats } from '@/lib/types';

let counter = 0;

export function reviewItem(overrides: Partial<ReviewItem> = {}): ReviewItem {
  counter += 1;
  return {
    id: `review-${counter}`,
    repoId: 1001,
    repoFullName: 'acme/shop',
    prNumber: counter,
    prTitle: `Pull request ${counter}`,
    prAuthor: 'octocat',
    prUrl: `https://github.com/acme/shop/pull/${counter}`,
    prState: 'open',
    headSha: 'a1b2c3d4e5f6',
    status: 'completed',
    attempts: 1,
    stage: null,
    stageAt: null,
    error: null,
    skipReason: null,
    risk: 'medium',
    score: 72,
    issueCount: 2,
    createdAt: '2026-01-01T10:00:00.000Z',
    completedAt: '2026-01-01T10:01:00.000Z',
    ...overrides,
  };
}

export function reviewDetail(overrides: Partial<ReviewDetail> = {}): ReviewDetail {
  return {
    ...reviewItem(),
    summary: 'Adds rate limiting to the login route.',
    issues: [
      {
        file: 'src/auth.ts',
        line: 42,
        severity: 'high',
        category: 'security',
        comment: 'The limiter trusts a spoofable header.',
        suggestion: 'Key it on the account name.',
      },
      {
        file: 'src/limiter.ts',
        line: 7,
        severity: 'low',
        category: 'style',
        comment: 'Name the constant.',
        suggestion: null,
      },
    ],
    model: 'gemini-test',
    inputTokens: 1500,
    outputTokens: 400,
    filesReviewed: 3,
    skippedFiles: [],
    diffTruncated: false,
    redactedSecrets: [],
    ...overrides,
  };
}

export const REPOS: Repo[] = [
  { id: 1001, fullName: 'acme/shop' },
  { id: 1002, fullName: 'acme/blog' },
];

export const STATS: Stats = {
  totalReviews: 12,
  failedReviews: 0,
  averageScore: 76.7,
  highRiskPrs: 2,
  openIssues: 9,
};

export function page(items: ReviewItem[], overrides: Partial<ReviewPage> = {}): ReviewPage {
  return { items, total: items.length, page: 1, limit: 20, ...overrides };
}

export function scorePoint(overrides: Partial<ScorePoint> = {}): ScorePoint {
  counter += 1;
  return {
    id: `point-${counter}`,
    prNumber: counter,
    headSha: 'a1b2c3d',
    score: 80,
    risk: 'low',
    createdAt: '2026-01-02T12:00:00.000Z',
    ...overrides,
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

type Handler = (path: string, init: RequestInit | undefined) => Response | undefined;

// Replaces fetch. The handler gets the request path (without the /api prefix)
// and returns the response, or nothing for a 404.
export function stubFetch(handler: Handler) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const path = url.replace(/^\/api/, '');
    return Promise.resolve(
      handler(path, init) ?? jsonResponse({ error: { message: `Unhandled ${path}` } }, 404),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

// A stand-in for the browser's EventSource that the test drives by hand.
export class FakeEventSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  static instances: FakeEventSource[] = [];

  readyState: number = FakeEventSource.CONNECTING;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  private readonly listeners = new Map<string, ((event: MessageEvent<string>) => void)[]>();

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (event: MessageEvent<string>) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  close(): void {
    this.closed = true;
    this.readyState = FakeEventSource.CLOSED;
  }

  open(): void {
    this.readyState = FakeEventSource.OPEN;
    this.onopen?.();
  }

  // `giveUp` is the browser abandoning the connection for good.
  fail(giveUp: boolean): void {
    this.readyState = giveUp ? FakeEventSource.CLOSED : FakeEventSource.CONNECTING;
    this.onerror?.();
  }

  send(data: string): void {
    for (const listener of this.listeners.get('review') ?? []) {
      listener(new MessageEvent('review', { data }));
    }
  }

  static latest(): FakeEventSource {
    const latest = FakeEventSource.instances[FakeEventSource.instances.length - 1];
    if (!latest) throw new Error('No EventSource was opened');
    return latest;
  }
}

export function installFakeEventSource(): typeof FakeEventSource {
  FakeEventSource.instances = [];
  vi.stubGlobal('EventSource', FakeEventSource);
  return FakeEventSource;
}
