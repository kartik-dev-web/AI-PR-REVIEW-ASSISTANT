// Runs every case, one after another, and gathers the outcomes into a report.
// They run one at a time on purpose: Gemini's free tier allows only a few
// requests a minute, and parallel calls would just trade accuracy for 429s.
import type { LlmClient } from '../src/integrations/llm/types.js';
import { type RunOptions, runCase } from './run-case.js';
import { summarize } from './score.js';
import type { CaseOutcome, EvalCase, Report } from './types.js';

export interface EvaluationOptions extends RunOptions {
  model: string;
  // Pause between cases, to stay under the provider's rate limit.
  delayMs: number;
  // Called as each case finishes, so a long run shows progress.
  onOutcome?: (outcome: CaseOutcome, index: number, total: number) => void;
}

export async function runEvaluation(
  llm: LlmClient,
  cases: EvalCase[],
  options: EvaluationOptions,
): Promise<Report> {
  const startedAt = new Date();
  const outcomes: CaseOutcome[] = [];
  let notRun: string[] = [];

  for (const [index, evalCase] of cases.entries()) {
    if (index > 0) await options.sleep(options.delayMs);
    const outcome = await runCase(llm, evalCase, options);
    outcomes.push(outcome);
    options.onOutcome?.(outcome, index, cases.length);

    // Every later case would fail the same way and cost minutes of retries, so
    // the run stops and says what is left.
    if (outcome.quotaExhausted) {
      notRun = cases.slice(index + 1).map((remaining) => remaining.id);
      break;
    }
  }

  return {
    model: options.model,
    startedAt: startedAt.toISOString(),
    durationMs: Date.now() - startedAt.getTime(),
    cases: outcomes,
    notRun,
    summary: summarize(outcomes, notRun.length),
  };
}
