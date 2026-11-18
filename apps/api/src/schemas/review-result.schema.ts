// The shape the model must return for a review. Model output is untrusted, so
// it is validated against this schema before anything is stored or posted.
import { z } from 'zod';

export const RISK_LEVELS = ['low', 'medium', 'high'] as const;
export const SEVERITIES = ['low', 'medium', 'high'] as const;
export const CATEGORIES = [
  'bug',
  'security',
  'performance',
  'maintainability',
  'testing',
  'style',
  'other',
] as const;

// The prompt asks for at most 15 issues; the schema allows some slack so a
// slightly over-eager answer is accepted instead of costing a retry.
const MAX_ISSUES = 25;

export const reviewIssueSchema = z.object({
  file: z.string().min(1),
  line: z.number().int().positive(),
  severity: z.enum(SEVERITIES),
  category: z.enum(CATEGORIES),
  comment: z.string().min(1),
  suggestion: z.string().min(1).nullish(),
});

export const reviewResultSchema = z.object({
  summary: z.string().min(1),
  risk: z.enum(RISK_LEVELS),
  score: z.number().int().min(0).max(100),
  issues: z.array(reviewIssueSchema).max(MAX_ISSUES),
});

export type ReviewIssue = z.infer<typeof reviewIssueSchema>;
export type ReviewResult = z.infer<typeof reviewResultSchema>;
export type Severity = (typeof SEVERITIES)[number];
