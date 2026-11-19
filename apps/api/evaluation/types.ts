// The vocabulary the evaluation modules share.
import type { PullRequestFile } from '../src/integrations/github.js';
import type { ReviewIssue, ReviewResult } from '../src/schemas/review-result.schema.js';
import type { CaseDefinition } from './case-schema.js';

export interface EvalCase extends CaseDefinition {
  id: string;
  files: PullRequestFile[];
}

// How a finding relates to the labels of its case. 'unconfirmed' does not mean
// wrong: labels cannot list everything a good reviewer might notice.
export type FindingVerdict = 'expected' | 'acceptable' | 'unconfirmed';

export interface ClassifiedFinding {
  issue: ReviewIssue;
  verdict: FindingVerdict;
  // The known issue a finding points at; only set for 'expected' findings.
  matchedIssueId: string | null;
}

export interface CaseOutcome {
  id: string;
  // Whether the change was built to contain known defects or to be clean.
  kind: 'defect' | 'clean';
  knownIssueIds: string[];
  // Set when the case could not be scored; the fields below are then empty.
  error: string | null;
  attempts: number;
  risk: ReviewResult['risk'] | null;
  score: number | null;
  findings: ClassifiedFinding[];
  foundIssueIds: string[];
  // How many planted credentials were still in the prompt. Never the values.
  leakedSecrets: number;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

export interface Summary {
  casesTotal: number;
  casesScored: number;
  findings: { total: number; expected: number; acceptable: number; unconfirmed: number };
  // Valid findings over all findings. Null when there were no findings.
  precision: number | null;
  knownIssues: { total: number; found: number };
  recall: number | null;
  defectCases: { total: number; flagged: number };
  cleanCases: { total: number; passed: number };
  secretLeaks: number;
  inputTokens: number;
  outputTokens: number;
}

export interface Report {
  model: string;
  startedAt: string;
  durationMs: number;
  cases: CaseOutcome[];
  summary: Summary;
}
