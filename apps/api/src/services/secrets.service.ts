// Finds credentials in a diff and replaces them before the diff leaves our
// systems. It records where a secret was, never what it was.
import type { SecretFinding } from '../models/review.model.js';
import type { DiffFile, DiffLine } from './diff.service.js';

interface Rule {
  kind: string;
  pattern: RegExp;
}

// Patterns favour precision: a missed secret is bad, but so is flooding every
// review with false alarms, so only well-known token formats and explicit
// `password = "..."` style assignments are matched.
const RULES: Rule[] = [
  { kind: 'AWS access key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  {
    kind: 'GitHub token',
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/g,
  },
  { kind: 'Anthropic API key', pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { kind: 'OpenAI API key', pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/g },
  { kind: 'Google API key', pattern: /\bAIza[0-9A-Za-z_-]{35}/g },
  { kind: 'Slack token', pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { kind: 'Stripe live key', pattern: /\b[sr]k_live_[0-9A-Za-z]{16,}/g },
  {
    kind: 'JSON web token',
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  },
  {
    // Only the quoted value is replaced (via the lookbehind); values that look
    // like template placeholders are left alone.
    kind: 'hard-coded credential',
    pattern:
      /(?<=(?:password|passwd|pwd|secret|token|api[_-]?key)\w*["']?\s*[:=]\s*["'])(?![$<{])[^"'\s]{6,}(?=["'])/gi,
  },
];

const PRIVATE_KEY_BEGIN = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/;
const PRIVATE_KEY_END = /-----END (?:[A-Z]+ )*PRIVATE KEY-----/;
const PRIVATE_KEY_KIND = 'private key';

function redactLine(text: string): { text: string; kinds: string[] } {
  const kinds: string[] = [];
  let redacted = text;
  for (const { kind, pattern } of RULES) {
    redacted = redacted.replace(pattern, () => {
      kinds.push(kind);
      return `[REDACTED:${kind}]`;
    });
  }
  return { text: redacted, kinds };
}

function redactFile(file: DiffFile): { file: DiffFile; findings: SecretFinding[] } {
  const findings: SecretFinding[] = [];
  let insidePrivateKey = false;

  const record = (line: DiffLine, kinds: string[]): void => {
    for (const kind of new Set(kinds)) {
      findings.push({ kind, file: file.filename, line: line.newLine });
    }
  };

  const lines = file.lines.map((line): DiffLine => {
    // A private key spans many lines and only the first one names it, so every
    // line up to the END marker has to be redacted, not just the header.
    if (insidePrivateKey || PRIVATE_KEY_BEGIN.test(line.text)) {
      if (!insidePrivateKey) record(line, [PRIVATE_KEY_KIND]);
      insidePrivateKey = !PRIVATE_KEY_END.test(line.text);
      return { ...line, text: `${line.text.slice(0, 1)}[REDACTED:${PRIVATE_KEY_KIND}]` };
    }

    const { text, kinds } = redactLine(line.text);
    record(line, kinds);
    return { ...line, text };
  });

  return { file: { ...file, lines }, findings };
}

export function redactSecrets(files: DiffFile[]): { files: DiffFile[]; findings: SecretFinding[] } {
  const results = files.map(redactFile);
  return {
    files: results.map((result) => result.file),
    findings: results.flatMap((result) => result.findings),
  };
}
