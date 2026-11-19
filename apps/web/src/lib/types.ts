// The shapes the API returns. They mirror apps/api (review-event.schema.ts and
// the review query and stats services) and must be kept in step with them.
// Dates arrive as ISO strings because they have been through JSON.

export type ReviewStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'skipped';
export type Risk = 'low' | 'medium' | 'high';
// Where a review that is being processed currently is, in order.
export type ReviewStage = 'fetching' | 'redacting' | 'analyzing' | 'posting';
export type IssueCategory =
  'bug' | 'security' | 'performance' | 'maintainability' | 'testing' | 'style' | 'other';

export interface User {
  githubId: number;
  login: string;
  avatarUrl: string;
}

export interface Repo {
  id: number;
  fullName: string;
}

export interface ReviewItem {
  id: string;
  repoId: number;
  repoFullName: string;
  prNumber: number;
  prTitle: string;
  prAuthor: string;
  prUrl: string;
  prState: 'open' | 'closed';
  headSha: string;
  status: ReviewStatus;
  attempts: number;
  // The pipeline stage, and since when. Kept after a failure to show where
  // the attempt stopped; empty once a review has finished.
  stage: ReviewStage | null;
  stageAt: string | null;
  error: string | null;
  skipReason: string | null;
  risk: Risk | null;
  score: number | null;
  issueCount: number;
  createdAt: string;
  completedAt: string | null;
}

export interface ReviewIssue {
  file: string;
  line: number;
  severity: Risk;
  category: IssueCategory;
  comment: string;
  suggestion: string | null;
}

export interface SkippedFile {
  filename: string;
  reason: string;
}

export interface SecretFinding {
  kind: string;
  file: string;
  line: number | null;
}

export interface ReviewDetail extends ReviewItem {
  summary: string | null;
  issues: ReviewIssue[];
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  filesReviewed: number | null;
  skippedFiles: SkippedFile[];
  diffTruncated: boolean;
  redactedSecrets: SecretFinding[];
}

export interface ReviewPage {
  items: ReviewItem[];
  total: number;
  page: number;
  limit: number;
}

export interface Stats {
  totalReviews: number;
  failedReviews: number;
  averageScore: number | null;
  highRiskPrs: number;
  openIssues: number;
}

export interface ScorePoint {
  id: string;
  prNumber: number;
  headSha: string;
  score: number;
  risk: Risk;
  createdAt: string;
}
