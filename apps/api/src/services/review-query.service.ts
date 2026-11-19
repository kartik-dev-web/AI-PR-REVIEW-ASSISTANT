// What the dashboard can ask about reviews: list, detail and retry. Each call
// is limited to the repositories the user can access.
import { ConflictError, NotFoundError } from '../errors/app-error.js';
import { requeueReview } from '../queue/review.queue.js';
import {
  findReviewDetail,
  listReviews,
  resetFailedReview,
  type ReviewDetail,
} from '../repositories/review-query.repository.js';
import { markFailed } from '../repositories/review.repository.js';
import type { AccessibleRepo } from '../repositories/session.repository.js';
import type { ReviewListItem } from '../schemas/review-event.schema.js';
import type { ListReviewsQuery } from '../schemas/review-query.schema.js';
import type { AccessService } from './access.service.js';
import type { Session } from './auth.service.js';
import { announceReview } from './review-events.service.js';

export interface ReviewPage {
  items: ReviewListItem[];
  total: number;
  page: number;
  limit: number;
}

// Narrows the user's repositories to the one named in a filter, or to all of
// them. A name the user cannot access yields an empty scope, so asking about
// someone else's repository looks the same as asking about an empty one.
export function scopeToRepo(repos: AccessibleRepo[], fullName?: string): number[] {
  const scoped = fullName ? repos.filter((repo) => repo.fullName === fullName) : repos;
  return scoped.map((repo) => repo.id);
}

export function createReviewQueryService(access: AccessService) {
  async function list(session: Session, query: ListReviewsQuery): Promise<ReviewPage> {
    const repos = await access.listRepos(session);
    const { items, total } = await listReviews(
      {
        repoIds: scopeToRepo(repos, query.repo),
        risk: query.risk,
        status: query.status,
        search: query.search,
      },
      query.page,
      query.limit,
    );
    return { items, total, page: query.page, limit: query.limit };
  }

  // Reviews in repositories the user cannot see are reported as missing rather
  // than forbidden, so their existence is not revealed.
  async function getVisible(session: Session, id: string): Promise<ReviewDetail> {
    const [review, repos] = await Promise.all([findReviewDetail(id), access.listRepos(session)]);
    if (!review || !repos.some((repo) => repo.id === review.repoId)) {
      throw new NotFoundError('Review not found');
    }
    return review;
  }

  async function retry(session: Session, id: string): Promise<void> {
    await getVisible(session, id);
    if (!(await resetFailedReview(id))) {
      throw new ConflictError('Only failed reviews can be retried');
    }
    try {
      await requeueReview(id);
    } catch (err) {
      // Do not leave the review looking queued when no job exists for it.
      await markFailed(id, 'Retry could not be queued');
      await announceReview(id);
      throw err;
    }
    await announceReview(id);
  }

  return { list, get: getVisible, retry };
}

export type ReviewQueryService = ReturnType<typeof createReviewQueryService>;
