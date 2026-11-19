// Runs one case through the real review steps and scores what comes back.
import { LlmQuotaError, PermanentReviewError } from '../src/errors/review-errors.js';
import type { LlmClient } from '../src/integrations/llm/types.js';
import { analyzeDiff, buildReviewPrompt } from '../src/services/llm.service.js';
import { prepareReview } from '../src/services/review-input.service.js';
import { classifyFindings, describeLabels, foundIssueIds } from './match.js';
import type { CaseOutcome, EvalCase } from './types.js';

// The title and repository only give the model context; the cases do not
// depend on them.
const REPO_FULL_NAME = 'example/service';

export interface RunOptions {
  // Tries per case. Rate limits and malformed answers usually pass on a retry.
  maxAttempts: number;
  // Wait before the second try; doubles for each one after.
  retryBaseMs: number;
  sleep: (ms: number) => Promise<void>;
}

function failed(base: CaseOutcome, error: string, attempts: number): CaseOutcome {
  return { ...base, error, attempts };
}

export async function runCase(
  llm: LlmClient,
  evalCase: EvalCase,
  options: RunOptions,
): Promise<CaseOutcome> {
  const base: CaseOutcome = {
    id: evalCase.id,
    ...describeLabels(evalCase),
    error: null,
    quotaExhausted: false,
    attempts: 0,
    risk: null,
    score: null,
    findings: [],
    foundIssueIds: [],
    leakedSecrets: 0,
    inputTokens: 0,
    outputTokens: 0,
    durationMs: 0,
  };

  const prepared = prepareReview(
    { repoFullName: REPO_FULL_NAME, prTitle: evalCase.title },
    evalCase.files,
  );
  if (!prepared)
    return failed(base, 'Every file was filtered out, so there was nothing to review', 0);

  // Checked on the text that is about to be sent, so it does not depend on the
  // model answering at all.
  const { system, user } = buildReviewPrompt(prepared.input);
  const leakedSecrets = evalCase.secrets.filter(
    (secret) => system.includes(secret) || user.includes(secret),
  ).length;

  const startedAt = performance.now();
  for (let attempt = 1; ; attempt += 1) {
    try {
      const analysis = await analyzeDiff(llm, prepared.input);
      const findings = classifyFindings(evalCase, analysis.result.issues);
      return {
        ...base,
        attempts: attempt,
        risk: analysis.result.risk,
        score: analysis.result.score,
        findings,
        foundIssueIds: foundIssueIds(findings),
        leakedSecrets,
        inputTokens: analysis.inputTokens,
        outputTokens: analysis.outputTokens,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Rejected requests (a bad key, an unknown model) fail the same way each
      // time, so repeating them only wastes quota.
      if (error instanceof PermanentReviewError || attempt >= options.maxAttempts) {
        return {
          ...failed(base, message, attempt),
          quotaExhausted: error instanceof LlmQuotaError,
          leakedSecrets,
        };
      }
      await options.sleep(options.retryBaseMs * 2 ** (attempt - 1));
    }
  }
}
