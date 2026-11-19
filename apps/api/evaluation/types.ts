// The vocabulary the evaluation modules share. A report is saved as JSON and
// can be read back by --rescore, so its shape is a zod schema and the types
// are derived from it.
import { z } from 'zod';
import type { PullRequestFile } from '../src/integrations/github.js';
import { RISK_LEVELS, reviewIssueSchema } from '../src/schemas/review-result.schema.js';
import type { CaseDefinition } from './case-schema.js';

export interface EvalCase extends CaseDefinition {
  id: string;
  files: PullRequestFile[];
}

// How a finding relates to the labels of its case. 'unconfirmed' does not mean
// wrong: labels cannot list everything a good reviewer might notice.
const findingVerdictSchema = z.enum(['expected', 'acceptable', 'unconfirmed']);

const classifiedFindingSchema = z.object({
  issue: reviewIssueSchema,
  verdict: findingVerdictSchema,
  // The known issue a finding points at; only set for 'expected' findings.
  matchedIssueId: z.string().nullable(),
});

const caseOutcomeSchema = z.object({
  id: z.string(),
  // Whether the change was built to contain known defects or to be clean.
  kind: z.enum(['defect', 'clean']),
  knownIssueIds: z.array(z.string()),
  // Set when the case could not be scored; the fields below are then empty.
  error: z.string().nullable(),
  // The provider's daily quota ran out, so no further case can be scored today.
  quotaExhausted: z.boolean(),
  attempts: z.number(),
  risk: z.enum(RISK_LEVELS).nullable(),
  score: z.number().nullable(),
  findings: z.array(classifiedFindingSchema),
  foundIssueIds: z.array(z.string()),
  // How many planted credentials were still in the prompt. Never the values.
  leakedSecrets: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  durationMs: z.number(),
});

const summarySchema = z.object({
  casesTotal: z.number(),
  casesScored: z.number(),
  findings: z.object({
    total: z.number(),
    expected: z.number(),
    acceptable: z.number(),
    unconfirmed: z.number(),
  }),
  // Valid findings over all findings. Null when there were no findings.
  precision: z.number().nullable(),
  knownIssues: z.object({ total: z.number(), found: z.number() }),
  recall: z.number().nullable(),
  defectCases: z.object({ total: z.number(), flagged: z.number() }),
  cleanCases: z.object({ total: z.number(), passed: z.number() }),
  secretLeaks: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
});

export const reportSchema = z.object({
  model: z.string(),
  startedAt: z.string(),
  durationMs: z.number(),
  cases: z.array(caseOutcomeSchema),
  // Cases that were never tried because the run stopped early.
  notRun: z.array(z.string()),
  summary: summarySchema,
});

export type FindingVerdict = z.infer<typeof findingVerdictSchema>;
export type ClassifiedFinding = z.infer<typeof classifiedFindingSchema>;
export type CaseOutcome = z.infer<typeof caseOutcomeSchema>;
export type Summary = z.infer<typeof summarySchema>;
export type Report = z.infer<typeof reportSchema>;
