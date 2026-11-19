// Entry point of `npm run evaluate`: loads the cases, runs them through the
// real review pipeline against the configured model, and prints the report.
// With --rescore it only re-reads a saved report and makes no requests.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLlmEnv } from '../src/config/env.js';
import { createOpenAiCompatibleClient } from '../src/integrations/llm/openai-compatible.js';
import { loadCases } from './load-cases.js';
import { type Options, parseOptions, USAGE } from './options.js';
import { formatReport } from './report.js';
import { parseReport, rescoreReport } from './rescore.js';
import { runEvaluation } from './run-evaluation.js';
import type { CaseOutcome, EvalCase, Report } from './types.js';

const CASES_DIR = fileURLToPath(new URL('./cases', import.meta.url));
// Every attempt is a request, and free tiers allow few per day, so a failed
// call gets one more try, not several.
const MAX_ATTEMPTS = 2;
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

function selectCases(all: EvalCase[], only: string[]): EvalCase[] {
  const unknown = only.filter((id) => !all.some((c) => c.id === id));
  if (unknown.length > 0) throw new Error(`No such case: ${unknown.join(', ')}`);
  return only.length > 0 ? all.filter((c) => only.includes(c.id)) : all;
}

async function runAgainstModel(options: Options, all: EvalCase[]): Promise<Report> {
  const env = parseLlmEnv(process.env);
  const cases = selectCases(all, options.only);

  print(
    `Running ${cases.length === 1 ? '1 case' : `${cases.length} cases`} against ${env.LLM_MODEL}`,
  );
  print('Each case is one request, plus one for a retry. Some free tiers allow only 20 a day.');
  return runEvaluation(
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
}

async function rescoreSavedReport(file: string, all: EvalCase[]): Promise<Report> {
  print(`Scoring ${file} again against the current labels. No requests are made.`);
  return rescoreReport(parseReport(JSON.parse(await readFile(file, 'utf8'))), all);
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) {
    print(USAGE);
    return;
  }

  const all = await loadCases(CASES_DIR);
  const report = options.rescore
    ? await rescoreSavedReport(options.rescore, all)
    : await runAgainstModel(options, all);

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
