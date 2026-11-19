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
  // Called with the report as it stands after every case. Runs are slow and
  // spend scarce quota, so a caller can save it and lose nothing if the run is
  // interrupted; the cases not reached yet are listed as not run.
  onSnapshot?: (report: Report) => void;
}

export async function runEvaluation(
  llm: LlmClient,
  cases: EvalCase[],
  options: EvaluationOptions,
): Promise<Report> {
  const startedAt = new Date();
  const outcomes: CaseOutcome[] = [];

  const snapshot = (notRun: string[]): Report => ({
    model: options.model,
    startedAt: startedAt.toISOString(),
    durationMs: Date.now() - startedAt.getTime(),
    cases: [...outcomes],
    notRun,
    summary: summarize(outcomes, notRun.length),
  });
  const remainingAfter = (index: number): string[] =>
    cases.slice(index + 1).map((remaining) => remaining.id);

  for (const [index, evalCase] of cases.entries()) {
    if (index > 0) await options.sleep(options.delayMs);
    const outcome = await runCase(llm, evalCase, options);
    outcomes.push(outcome);
    options.onOutcome?.(outcome, index, cases.length);

    // Every later case would fail the same way and cost minutes of retries, so
    // the run stops and says what is left.
    if (outcome.quotaExhausted) {
      const stopped = snapshot(remainingAfter(index));
      options.onSnapshot?.(stopped);
      return stopped;
    }
    options.onSnapshot?.(snapshot(remainingAfter(index)));
  }

  return snapshot([]);
}
