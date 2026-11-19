// Entry point of `npm run evaluate`: loads the cases, runs them through the
// real review pipeline against the configured model, and prints the report.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLlmEnv } from '../src/config/env.js';
import { createOpenAiCompatibleClient } from '../src/integrations/llm/openai-compatible.js';
import { loadCases } from './load-cases.js';
import { parseOptions, USAGE } from './options.js';
import { formatReport } from './report.js';
import { runEvaluation } from './run-evaluation.js';
import type { CaseOutcome } from './types.js';

const CASES_DIR = fileURLToPath(new URL('./cases', import.meta.url));
const MAX_ATTEMPTS = 3;
const RETRY_BASE_MS = 10_000;

const print = (text: string): void => {
  process.stdout.write(`${text}\n`);
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

function progressLine(outcome: CaseOutcome, index: number, total: number): string {
  const status = outcome.error === null ? `risk ${outcome.risk ?? '-'}` : 'not scored';
  return `[${index + 1}/${total}] ${outcome.id}: ${status}`;
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) {
    print(USAGE);
    return;
  }

  const env = parseLlmEnv(process.env);
  const all = await loadCases(CASES_DIR);
  const cases = options.only.length > 0 ? all.filter((c) => options.only.includes(c.id)) : all;
  const unknown = options.only.filter((id) => !all.some((c) => c.id === id));
  if (unknown.length > 0) throw new Error(`No such case: ${unknown.join(', ')}`);

  print(`Running ${cases.length} cases against ${env.LLM_MODEL}`);
  const report = await runEvaluation(
    createOpenAiCompatibleClient({
      baseUrl: env.LLM_BASE_URL,
      apiKey: env.LLM_API_KEY,
      model: env.LLM_MODEL,
    }),
    cases,
    {
      model: env.LLM_MODEL,
      delayMs: options.delayMs,
      maxAttempts: MAX_ATTEMPTS,
      retryBaseMs: RETRY_BASE_MS,
      sleep,
      onOutcome: (outcome, index, total) => {
        print(progressLine(outcome, index, total));
      },
    },
  );

  print(`\n${formatReport(report)}`);
  if (options.out) {
    await mkdir(dirname(options.out), { recursive: true });
    await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`);
    print(`Full report written to ${options.out}`);
  }

  // A run in which the model never answered measured nothing.
  if (report.summary.casesScored === 0) process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
