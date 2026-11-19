// Everything that happens to a pull request's files before the model sees
// them: filter, redact secrets, render. The worker and the evaluation script
// both call this, so the script measures the pipeline that really runs.
import type { PullRequestFile } from '../integrations/github.js';
import type { SecretFinding, SkippedFile } from '../models/review.model.js';
import { prepareDiff, renderDiff } from './diff.service.js';
import type { ReviewInput } from './llm.service.js';
import { redactSecrets } from './secrets.service.js';

export interface PreparedReview {
  input: ReviewInput;
  filesReviewed: number;
  skippedFiles: SkippedFile[];
  diffTruncated: boolean;
  redactedSecrets: SecretFinding[];
}

interface PullRequestDetails {
  repoFullName: string;
  prTitle: string;
}

// Returns null when no file is worth reviewing, which is not an error: the
// change may only touch lockfiles or generated code.
export function prepareReview(
  { repoFullName, prTitle }: PullRequestDetails,
  files: PullRequestFile[],
): PreparedReview | null {
  const diff = prepareDiff(files);
  if (diff.files.length === 0) return null;

  const redacted = redactSecrets(diff.files);
  return {
    input: {
      repoFullName,
      prTitle,
      diffText: renderDiff(redacted.files),
      diffTruncated: diff.truncated,
    },
    filesReviewed: diff.files.length,
    skippedFiles: diff.skipped,
    diffTruncated: diff.truncated,
    redactedSecrets: redacted.findings,
  };
}
