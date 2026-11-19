// The summary of one review, as listed on the dashboard and as pushed live
// when its status changes. Dates travel as ISO strings and come back as Date.
import { z } from 'zod';
import { PR_STATES, REVIEW_STAGES, REVIEW_STATUSES } from '../models/review.model.js';
import { RISK_LEVELS } from './review-result.schema.js';

export const reviewListItemSchema = z.object({
  id: z.string(),
  repoId: z.number().int(),
  repoFullName: z.string(),
  prNumber: z.number().int(),
  prTitle: z.string(),
  prAuthor: z.string(),
  prUrl: z.string(),
  prState: z.enum(PR_STATES),
  headSha: z.string(),
  status: z.enum(REVIEW_STATUSES),
  attempts: z.number().int(),
  stage: z.enum(REVIEW_STAGES).nullable(),
  stageAt: z.coerce.date().nullable(),
  error: z.string().nullable(),
  skipReason: z.string().nullable(),
  risk: z.enum(RISK_LEVELS).nullable(),
  score: z.number().nullable(),
  issueCount: z.number().int(),
  createdAt: z.coerce.date(),
  completedAt: z.coerce.date().nullable(),
});

export type ReviewListItem = z.infer<typeof reviewListItemSchema>;
