// Command line options for the evaluation script.
import { parseArgs } from 'node:util';

export interface Options {
  // Run only these cases; all of them when empty.
  only: string[];
  delayMs: number;
  // Where to write the JSON report, if anywhere.
  out: string | null;
  // A saved report to score again instead of running the model.
  rescore: string | null;
  help: boolean;
}

// Gemini's free tier allows roughly ten requests a minute for Flash models.
const DEFAULT_DELAY_MS = 7_000;

export const USAGE = `Usage: npm run evaluate -- [options]

Runs the review pipeline on the known pull requests in evaluation/cases and
reports how many of the findings are valid.

Options:
  --only <ids>      Run only these cases (comma separated).
  --delay-ms <ms>   Pause between cases to respect rate limits (default ${DEFAULT_DELAY_MS}).
  --out <file>      Also write the full report as JSON.
  --rescore <file>  Score a saved JSON report again against the current labels.
                    Makes no requests, so it costs no quota.
  --help            Show this message.
`;

export function parseOptions(argv: string[]): Options {
  const { values } = parseArgs({
    args: argv,
    options: {
      only: { type: 'string' },
      'delay-ms': { type: 'string' },
      out: { type: 'string' },
      rescore: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
    strict: true,
  });

  const delay = values['delay-ms'] === undefined ? DEFAULT_DELAY_MS : Number(values['delay-ms']);
  if (!Number.isInteger(delay) || delay < 0) {
    throw new Error('--delay-ms must be a whole number of milliseconds, zero or more');
  }

  if (values.rescore !== undefined && values.only !== undefined) {
    throw new Error('--only cannot be combined with --rescore: a report is scored as a whole');
  }

  return {
    only:
      values.only
        ?.split(',')
        .map((id) => id.trim())
        .filter(Boolean) ?? [],
    delayMs: delay,
    out: values.out ?? null,
    rescore: values.rescore ?? null,
    help: values.help ?? false,
  };
}
