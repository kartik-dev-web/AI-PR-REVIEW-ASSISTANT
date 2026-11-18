// Validation for the dashboard's query-string and path parameters.
import { z } from 'zod';
import { REVIEW_STATUSES } from '../models/review.model.js';
import { RISK_LEVELS } from './review-result.schema.js';

const MAX_PAGE_SIZE = 50;

// GitHub's owner/name format; also keeps odd characters out of later lookups.
const repoFullName = z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'must look like owner/name');

export const listReviewsQuerySchema = z.object({
  repo: repoFullName.optional(),
  risk: z.enum(RISK_LEVELS).optional(),
  status: z.enum(REVIEW_STATUSES).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
});

export type ListReviewsQuery = z.infer<typeof listReviewsQuerySchema>;

export const statsQuerySchema = z.object({ repo: repoFullName.optional() });

export const scoreHistoryQuerySchema = z.object({
  repo: repoFullName,
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

// A Mongo ObjectId as a string.
export const reviewIdParamsSchema = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) });

export const oauthCallbackQuerySchema = z.object({
  code: z.string().min(1).max(200).optional(),
  state: z.string().min(1).max(200),
  error: z.string().max(100).optional(),
});
