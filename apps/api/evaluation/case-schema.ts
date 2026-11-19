// The format of a case file: a pull request whose problems are known, and what
// a reviewer is expected to say about it. The diff itself sits next to it in
// change.diff, as `git diff` writes it.
import { z } from 'zod';
import { CATEGORIES } from '../src/schemas/review-result.schema.js';

// Inclusive, in line numbers of the new version of the file, which are the
// numbers the model is shown.
const lineRange = z
  .tuple([z.number().int().positive(), z.number().int().positive()])
  .refine(([start, end]) => start <= end, 'the first line must not come after the last');

const location = {
  file: z.string().min(1),
  lines: lineRange,
  // Why this is a problem, for the person maintaining the dataset.
  note: z.string().min(1),
};

// A defect that was put in the change on purpose. Finding it counts towards
// recall.
const knownIssueSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, 'use lowercase words joined by dashes'),
  ...location,
  // The categories a reviewer could reasonably file it under; any if left out.
  categories: z.array(z.enum(CATEGORIES)).min(1).optional(),
});

// A real but minor observation a reviewer may make without being wrong, such
// as a missing test. It counts as a valid finding but is not required.
const acceptableFindingSchema = z.object(location);

export const caseSchema = z.strictObject({
  // The pull request title the model is given.
  title: z.string().min(1),
  // Why the case exists, for humans.
  summary: z.string().min(1),
  // Empty means the change is clean: nothing should be reported as a problem.
  issues: z.array(knownIssueSchema),
  acceptable: z.array(acceptableFindingSchema).default([]),
  // Categories a reviewer may raise anywhere in the change without being wrong.
  // Cases that add logic without tests accept 'testing', since the reviewer is
  // asked to point out missing tests for risky code.
  acceptedCategories: z.array(z.enum(CATEGORIES)).default([]),
  // Fake credentials planted in the diff. They must never reach the model.
  secrets: z.array(z.string().min(1)).default([]),
});

export type CaseDefinition = z.infer<typeof caseSchema>;
export type KnownIssue = CaseDefinition['issues'][number];
export type AcceptableFinding = CaseDefinition['acceptable'][number];
