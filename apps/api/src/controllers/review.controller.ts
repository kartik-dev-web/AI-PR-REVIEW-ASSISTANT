// HTTP edge of the review endpoints: validates input, calls the service,
// shapes the response.
import type { RequestHandler } from 'express';
import { parseOrThrow } from '../lib/validation.js';
import { currentSession } from '../middleware/require-session.js';
import { listReviewsQuerySchema, reviewIdParamsSchema } from '../schemas/review-query.schema.js';
import type { ReviewQueryService } from '../services/review-query.service.js';

export function createReviewController(reviews: ReviewQueryService) {
  const list: RequestHandler = async (req, res) => {
    const query = parseOrThrow(listReviewsQuerySchema, req.query, 'query');
    res.json(await reviews.list(currentSession(req), query));
  };

  const get: RequestHandler = async (req, res) => {
    const { id } = parseOrThrow(reviewIdParamsSchema, req.params, 'review id');
    res.json(await reviews.get(currentSession(req), id));
  };

  const retry: RequestHandler = async (req, res) => {
    const { id } = parseOrThrow(reviewIdParamsSchema, req.params, 'review id');
    await reviews.retry(currentSession(req), id);
    // Accepted, not done: the worker picks the job up asynchronously.
    res.status(202).json({ status: 'queued' });
  };

  return { list, get, retry };
}
