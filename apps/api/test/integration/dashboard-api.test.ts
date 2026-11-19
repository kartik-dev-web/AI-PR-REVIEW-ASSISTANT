import type { Express } from 'express';
import request, { type Response } from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { UnauthorizedError } from '../../src/errors/app-error.js';
import { ReviewModel } from '../../src/models/review.model.js';
import { reviewQueue } from '../../src/queue/review.queue.js';
import { createFakeGithubUser, createTestApp, sessionCookie } from '../helpers/api.js';
import { issues, seedReview } from '../helpers/reviews.js';

interface ReviewItem {
  id: string;
  prTitle: string;
  status: string;
  attempts: number;
  stage: string | null;
  error: string | null;
  risk: string | null;
  score: number | null;
  issueCount: number;
}

interface ReviewPage {
  items: ReviewItem[];
  total: number;
  page: number;
  limit: number;
}

interface IssueBody {
  file: string;
  line: number;
  severity: string;
  category: string;
  comment: string;
  suggestion: string | null;
}

interface ReviewDetailBody extends ReviewItem {
  summary: string;
  issues: IssueBody[];
}

interface ScorePointBody {
  prNumber: number;
  score: number;
  risk: string;
}

// supertest types the body as `any`; this gives each test the shape it expects.
// The type parameter is the whole point (a typed cast), so the rule that wants
// it used twice does not apply.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
function json<T>(response: Response): T {
  return response.body as T;
}

const titlesOf = (response: Response): string[] =>
  json<ReviewPage>(response).items.map((item) => item.prTitle);

const github = createFakeGithubUser();
// A fresh app per test also gives each test a fresh rate limiter.
let app: Express;

beforeEach(() => {
  app = createTestApp(github);
});

async function get(path: string, cookie?: string) {
  return request(app)
    .get(path)
    .set('Cookie', cookie ?? (await sessionCookie()));
}

// A repository the test user cannot access.
const OTHER = { repoId: 2000, repoFullName: 'someone/else' };
const BLOG = { repoId: 1002, repoFullName: 'acme/blog' };

describe('authentication', () => {
  it.each([
    '/repos',
    '/reviews',
    '/reviews/65f1a2b3c4d5e6f708192a3b',
    '/stats',
    '/stats/score-history?repo=acme/shop',
  ])('GET %s requires a login', async (path) => {
    const response = await request(app).get(path);

    expect(response.status).toBe(401);
  });

  it('POST /reviews/:id/retry requires a login', async () => {
    const response = await request(app).post('/reviews/65f1a2b3c4d5e6f708192a3b/retry');

    expect(response.status).toBe(401);
  });

  it('answers unknown paths with 404 rather than asking for a login', async () => {
    const response = await request(app).get('/no-such-page');

    expect(response.status).toBe(404);
  });
});

describe('rate limiting', () => {
  it('limits reads per client with a structured 429', async () => {
    const cookie = await sessionCookie();

    const statuses: number[] = [];
    for (let i = 0; i < 121; i++) statuses.push((await get('/repos', cookie)).status);

    expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
    expect(statuses[120]).toBe(429);
  });

  it('does not count dashboard reads against the login limit', async () => {
    const cookie = await sessionCookie();

    for (let i = 0; i < 40; i++) await get('/repos', cookie);
    const login = await request(app).get('/auth/github/login');

    expect(login.status).toBe(302);
  });
});

describe('GET /repos', () => {
  it('lists the repositories the user can access, without installation IDs', async () => {
    const response = await get('/repos');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [
        { id: 1001, fullName: 'acme/shop' },
        { id: 1002, fullName: 'acme/blog' },
      ],
    });
  });

  it('asks GitHub once per session, not on every request', async () => {
    const cookie = await sessionCookie();

    await get('/repos', cookie);
    await get('/reviews', cookie);
    await get('/stats', cookie);

    expect(github.listAccessibleRepos).toHaveBeenCalledOnce();
  });

  it('ends the session when GitHub says the token has expired', async () => {
    github.listAccessibleRepos.mockRejectedValueOnce(
      new UnauthorizedError('GitHub session expired'),
    );
    const cookie = await sessionCookie();

    const first = await get('/repos', cookie);
    const second = await request(app).get('/me').set('Cookie', cookie);

    expect(first.status).toBe(401);
    expect(second.status).toBe(401);
  });
});

describe('GET /reviews', () => {
  it('returns only reviews from repositories the user can access', async () => {
    await seedReview({ prTitle: 'In shop' });
    await seedReview({ ...BLOG, prTitle: 'In blog' });
    await seedReview({ ...OTHER, prTitle: 'Not yours' });

    const response = await get('/reviews');

    expect(response.status).toBe(200);
    expect(json<ReviewPage>(response).total).toBe(2);
    expect(titlesOf(response).sort()).toEqual(['In blog', 'In shop']);
  });

  it('lists the newest reviews first', async () => {
    await seedReview({ prTitle: 'Old', createdAt: new Date('2026-01-01') });
    await seedReview({ prTitle: 'New', createdAt: new Date('2026-03-01') });
    await seedReview({ prTitle: 'Middle', createdAt: new Date('2026-02-01') });

    expect(titlesOf(await get('/reviews'))).toEqual(['New', 'Middle', 'Old']);
  });

  it('filters by repository', async () => {
    await seedReview({ prTitle: 'In shop' });
    await seedReview({ ...BLOG, prTitle: 'In blog' });

    expect(titlesOf(await get('/reviews?repo=acme/blog'))).toEqual(['In blog']);
  });

  it('returns nothing, not an error, for a repository the user cannot access', async () => {
    await seedReview({ ...OTHER, prTitle: 'Not yours' });

    const response = await get('/reviews?repo=someone/else');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ items: [], total: 0 });
  });

  it('filters by risk level', async () => {
    const result = (risk: 'low' | 'high') => ({ summary: 's', risk, score: 50, issues: [] });
    await seedReview({ prTitle: 'Safe', result: result('low') });
    await seedReview({ prTitle: 'Dangerous', result: result('high') });

    expect(titlesOf(await get('/reviews?risk=high'))).toEqual(['Dangerous']);
  });

  it('filters by status so failed jobs can be found', async () => {
    await seedReview({ prTitle: 'Fine' });
    await seedReview({
      prTitle: 'Broken',
      status: 'failed',
      attempts: 3,
      error: 'Gemini overloaded',
    });

    const response = await get('/reviews?status=failed');

    expect(json<ReviewPage>(response).items).toHaveLength(1);
    expect(json<ReviewPage>(response).items[0]).toMatchObject({
      prTitle: 'Broken',
      status: 'failed',
      attempts: 3,
      error: 'Gemini overloaded',
      risk: null,
      score: null,
    });
  });

  it('says which stage a review is in, and which one a failed review stopped at', async () => {
    await seedReview({ prTitle: 'Running', status: 'processing', stage: 'analyzing' });
    await seedReview({ prTitle: 'Broken', status: 'failed', error: 'x', stage: 'posting' });
    await seedReview({ prTitle: 'Done' });

    const response = await get('/reviews');
    const stages = Object.fromEntries(
      json<ReviewPage>(response).items.map((item) => [item.prTitle, item.stage]),
    );

    expect(stages).toEqual({ Running: 'analyzing', Broken: 'posting', Done: null });
  });

  it('searches titles and authors without regard to case', async () => {
    await seedReview({ prTitle: 'Add Login throttling', prAuthor: 'alice' });
    await seedReview({ prTitle: 'Fix typo', prAuthor: 'LOGINBOT' });
    await seedReview({ prTitle: 'Unrelated', prAuthor: 'bob' });

    expect(json<ReviewPage>(await get('/reviews?search=login')).total).toBe(2);
  });

  it('treats search text literally instead of as a pattern', async () => {
    await seedReview({ prTitle: 'Plain title' });
    await seedReview({ prTitle: 'Handle (edge) case' });

    expect(json<ReviewPage>(await get('/reviews?search=.*')).total).toBe(0);
    expect(json<ReviewPage>(await get('/reviews?search=(edge)')).total).toBe(1);
  });

  it('pages through results and reports the total', async () => {
    for (let day = 1; day <= 5; day++) {
      await seedReview({ prTitle: `PR ${day}`, createdAt: new Date(`2026-01-0${day}`) });
    }

    const response = await get('/reviews?limit=2&page=2');

    expect(response.body).toMatchObject({ total: 5, page: 2, limit: 2 });
    expect(titlesOf(response)).toEqual(['PR 3', 'PR 2']);
  });

  it('summarises each review without the full issue list', async () => {
    await seedReview({
      result: { summary: 'Risky.', risk: 'high', score: 41, issues: issues(3) },
    });

    const [item] = json<ReviewPage>(await get('/reviews')).items;

    expect(item).toMatchObject({ risk: 'high', score: 41, issueCount: 3 });
    expect(item).not.toHaveProperty('issues');
  });

  it.each(['risk=extreme', 'limit=500', 'page=0', 'repo=not-a-repo', 'status=done'])(
    'rejects invalid input (%s) with 400',
    async (query) => {
      const response = await get(`/reviews?${query}`);

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
    },
  );
});

describe('GET /reviews/:id', () => {
  it('returns the summary and every issue', async () => {
    const review = await seedReview({
      result: {
        summary: 'Adds throttling.',
        risk: 'medium',
        score: 72,
        issues: [
          {
            file: 'src/auth.ts',
            line: 42,
            severity: 'high',
            category: 'security',
            comment: 'Keyed on a spoofable header.',
            suggestion: 'Key on req.ip.',
          },
          ...issues(1),
        ],
      },
    });

    const response = await get(`/reviews/${review.id}`);
    const body = json<ReviewDetailBody>(response);

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ id: review.id, summary: 'Adds throttling.', score: 72 });
    expect(body.issues).toHaveLength(2);
    expect(body.issues[0]).toEqual({
      file: 'src/auth.ts',
      line: 42,
      severity: 'high',
      category: 'security',
      comment: 'Keyed on a spoofable header.',
      suggestion: 'Key on req.ip.',
    });
    expect(body.issues[1]?.suggestion).toBeNull();
  });

  it('reports a review in someone else’s repository as not found', async () => {
    const review = await seedReview(OTHER);

    const response = await get(`/reviews/${review.id}`);

    expect(response.status).toBe(404);
  });

  it('returns 404 for an ID that does not exist', async () => {
    const response = await get('/reviews/65f1a2b3c4d5e6f708192a3b');

    expect(response.status).toBe(404);
  });

  it('returns 400 for an ID that is not an ObjectId', async () => {
    const response = await get('/reviews/not-an-id');

    expect(response.status).toBe(400);
  });
});

describe('POST /reviews/:id/retry', () => {
  async function retry(id: string, cookie?: string) {
    return request(app)
      .post(`/reviews/${id}/retry`)
      .set('Cookie', cookie ?? (await sessionCookie()));
  }

  it('puts a failed review back in the queue', async () => {
    const review = await seedReview({ status: 'failed', attempts: 3, error: 'Gemini overloaded' });

    const response = await retry(review.id);

    expect(response.status).toBe(202);
    const after = await ReviewModel.findById(review.id).lean();
    expect(after).toMatchObject({ status: 'queued', attempts: 0 });
    expect(after?.error).toBeUndefined();
    const waiting = await reviewQueue.getJobs(['waiting']);
    expect(waiting.map((job) => job.data.reviewId)).toEqual([review.id]);
  });

  it('forgets where the last attempt stopped, since the review starts over', async () => {
    const review = await seedReview({
      status: 'failed',
      error: 'x',
      stage: 'analyzing',
      stageAt: new Date(),
    });

    await retry(review.id);

    const after = await ReviewModel.findById(review.id).lean();
    expect(after?.stage).toBeUndefined();
    expect(after?.stageAt).toBeUndefined();
  });

  it('keeps an earlier analysis so only the comment needs posting again', async () => {
    const review = await seedReview({
      status: 'failed',
      error: 'GitHub is down',
      result: { summary: 'Saved.', risk: 'low', score: 90, issues: [] },
    });

    await retry(review.id);

    const after = await ReviewModel.findById(review.id).lean();
    expect(after?.result?.summary).toBe('Saved.');
  });

  it('refuses to retry a review that has not failed', async () => {
    const review = await seedReview({ status: 'completed' });

    const response = await retry(review.id);

    expect(response.status).toBe(409);
    expect(await reviewQueue.getJobs(['waiting'])).toHaveLength(0);
  });

  it('cannot be used on a review in someone else’s repository', async () => {
    const review = await seedReview({ ...OTHER, status: 'failed', error: 'x' });

    const response = await retry(review.id);

    expect(response.status).toBe(404);
    expect((await ReviewModel.findById(review.id).lean())?.status).toBe('failed');
  });

  it('queues only one job when the button is pressed twice', async () => {
    const review = await seedReview({ status: 'failed', error: 'x' });
    const cookie = await sessionCookie();

    const [first, second] = await Promise.all([retry(review.id, cookie), retry(review.id, cookie)]);

    expect([first.status, second.status].sort()).toEqual([202, 409]);
    expect(await reviewQueue.getJobs(['waiting'])).toHaveLength(1);
  });

  it('limits retries more tightly than reads', async () => {
    const cookie = await sessionCookie();

    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const review = await seedReview({ status: 'failed', error: 'x' });
      statuses.push((await retry(review.id, cookie)).status);
    }

    expect(statuses.slice(0, 10).every((status) => status === 202)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

describe('GET /stats', () => {
  async function seedScenario() {
    // PR 1 was pushed twice; only the newer review describes where it stands.
    await seedReview({
      prNumber: 1,
      headSha: 'a',
      createdAt: new Date('2026-01-01'),
      result: { summary: 's', risk: 'high', score: 50, issues: issues(4) },
    });
    await seedReview({
      prNumber: 1,
      headSha: 'b',
      createdAt: new Date('2026-01-02'),
      result: { summary: 's', risk: 'low', score: 90, issues: issues(3) },
    });
    await seedReview({
      prNumber: 2,
      result: { summary: 's', risk: 'high', score: 60, issues: issues(2) },
    });
    await seedReview({
      prNumber: 3,
      prState: 'closed',
      result: { summary: 's', risk: 'medium', score: 80, issues: issues(5) },
    });
    await seedReview({ prNumber: 4, status: 'failed', error: 'x' });
    await seedReview({ prNumber: 5, status: 'queued' });
    await seedReview({
      ...OTHER,
      prNumber: 6,
      result: { summary: 's', risk: 'high', score: 10, issues: issues(9) },
    });
  }

  it('counts completed reviews, failures, and the state of open pull requests', async () => {
    await seedScenario();

    const response = await get('/stats');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      totalReviews: 4,
      failedReviews: 1,
      // Latest review per PR: 90, 60 and 80.
      averageScore: 76.7,
      // PR 2 is the only open PR whose latest review is high risk.
      highRiskPrs: 1,
      // Open PRs only: 3 (PR 1, latest) + 2 (PR 2). The closed PR is excluded.
      openIssues: 5,
    });
  });

  it('never counts reviews from repositories the user cannot access', async () => {
    await seedReview({
      ...OTHER,
      result: { summary: 's', risk: 'high', score: 10, issues: issues(9) },
    });

    const response = await get('/stats');

    expect(response.body).toMatchObject({ totalReviews: 0, highRiskPrs: 0, openIssues: 0 });
  });

  it('can be limited to one repository', async () => {
    await seedScenario();
    await seedReview({
      ...BLOG,
      result: { summary: 's', risk: 'low', score: 100, issues: [] },
    });

    const response = await get('/stats?repo=acme/blog');

    expect(response.body).toMatchObject({ totalReviews: 1, averageScore: 100, openIssues: 0 });
  });

  it('reports no average when nothing has been reviewed', async () => {
    const response = await get('/stats');

    expect(response.body).toEqual({
      totalReviews: 0,
      failedReviews: 0,
      averageScore: null,
      highRiskPrs: 0,
      openIssues: 0,
    });
  });
});

describe('GET /stats/score-history', () => {
  const scores = (response: Response): number[] =>
    json<{ items: ScorePointBody[] }>(response).items.map((point) => point.score);

  it('returns completed reviews of the repository, oldest first', async () => {
    const result = (score: number) => ({ summary: 's', risk: 'low' as const, score, issues: [] });
    await seedReview({ prNumber: 10, createdAt: new Date('2026-01-03'), result: result(70) });
    await seedReview({ prNumber: 11, createdAt: new Date('2026-01-01'), result: result(50) });
    await seedReview({ prNumber: 12, createdAt: new Date('2026-01-02'), result: result(60) });
    await seedReview({ prNumber: 13, status: 'failed', error: 'x' });
    await seedReview({ ...BLOG, result: result(99) });

    const response = await get('/stats/score-history?repo=acme/shop');

    expect(response.status).toBe(200);
    expect(scores(response)).toEqual([50, 60, 70]);
    expect(json<{ items: ScorePointBody[] }>(response).items[0]).toMatchObject({
      prNumber: 11,
      risk: 'low',
    });
  });

  it('keeps the most recent points when limited', async () => {
    for (let day = 1; day <= 4; day++) {
      await seedReview({
        createdAt: new Date(`2026-01-0${day}`),
        result: { summary: 's', risk: 'low', score: day * 10, issues: [] },
      });
    }

    const response = await get('/stats/score-history?repo=acme/shop&limit=2');

    expect(scores(response)).toEqual([30, 40]);
  });

  it('returns 404 for a repository the user cannot access', async () => {
    const response = await get('/stats/score-history?repo=someone/else');

    expect(response.status).toBe(404);
  });

  it('requires a repository', async () => {
    const response = await get('/stats/score-history');

    expect(response.status).toBe(400);
  });
});
