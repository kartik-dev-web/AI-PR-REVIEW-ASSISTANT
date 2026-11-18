import { describe, expect, it } from 'vitest';
import { type DiffFile, parsePatch } from '../../src/services/diff.service.js';
import { redactSecrets } from '../../src/services/secrets.service.js';

// Token-shaped values are built at runtime so that this file never contains a
// literal that secret scanners (including GitHub push protection) would flag.
const FAKE = {
  githubToken: `ghp_${'a1B2'.repeat(9)}`,
  awsKey: `AKIA${'Q'.repeat(16)}`,
  anthropicKey: `sk-ant-${'x9'.repeat(20)}`,
  googleKey: `AIza${'k'.repeat(35)}`,
  stripeKey: `sk_live_${'z'.repeat(24)}`,
  jwt: `eyJ${'h'.repeat(12)}.eyJ${'p'.repeat(12)}.${'s'.repeat(12)}`,
};

function fileWithLines(...codeLines: string[]): DiffFile {
  const patch = [`@@ -1,${codeLines.length} +1,${codeLines.length} @@`, ...codeLines].join('\n');
  return { filename: 'src/config.ts', lines: parsePatch(patch) };
}

function textOf(file: DiffFile): string {
  return file.lines.map((line) => line.text).join('\n');
}

describe('redactSecrets', () => {
  it.each([
    ['GitHub token', FAKE.githubToken],
    ['AWS access key', FAKE.awsKey],
    ['Anthropic API key', FAKE.anthropicKey],
    ['Google API key', FAKE.googleKey],
    ['Stripe live key', FAKE.stripeKey],
    ['JSON web token', FAKE.jwt],
  ])('redacts a %s and reports where it was', (kind, secret) => {
    const { files, findings } = redactSecrets([fileWithLines(`+const value = '${secret}';`)]);

    expect(textOf(files[0] as DiffFile)).not.toContain(secret);
    expect(textOf(files[0] as DiffFile)).toContain(`[REDACTED:${kind}]`);
    expect(findings).toEqual([{ kind, file: 'src/config.ts', line: 1 }]);
  });

  it('redacts only the value of a hard-coded credential', () => {
    const { files, findings } = redactSecrets([fileWithLines('+const password = "hunter2";')]);

    expect(textOf(files[0] as DiffFile)).toContain(
      '+const password = "[REDACTED:hard-coded credential]";',
    );
    expect(findings).toEqual([{ kind: 'hard-coded credential', file: 'src/config.ts', line: 1 }]);
  });

  it('catches credentials assigned in object and environment style', () => {
    const { findings } = redactSecrets([
      fileWithLines(
        '+  apiKey: "abcdef123456",',
        "+DB_PASSWORD='s3cretvalue'",
        '+  "token": "abc12345"',
      ),
    ]);

    expect(findings.map((finding) => finding.line)).toEqual([1, 2, 3]);
  });

  it('leaves template placeholders and short values alone', () => {
    const { files, findings } = redactSecrets([
      fileWithLines(
        '+const password = "${DB_PASSWORD}";',
        '+const token = "abc";',
        '+const x = 1;',
      ),
    ]);

    expect(findings).toEqual([]);
    expect(textOf(files[0] as DiffFile)).toContain('${DB_PASSWORD}');
  });

  it('records the line number from the new file, not the position in the patch', () => {
    const file: DiffFile = {
      filename: 'a.ts',
      lines: parsePatch(`@@ -1,1 +40,2 @@\n+const ok = 1;\n+const key = '${FAKE.awsKey}';`),
    };

    expect(redactSecrets([file]).findings).toEqual([
      { kind: 'AWS access key', file: 'a.ts', line: 41 },
    ]);
  });

  it('reports one finding per kind per line even when the secret repeats', () => {
    const { findings } = redactSecrets([
      fileWithLines(`+const pair = ['${FAKE.awsKey}', '${FAKE.awsKey}'];`),
    ]);

    expect(findings).toHaveLength(1);
  });

  it('redacts every line of a multi-line private key', () => {
    const { files, findings } = redactSecrets([
      fileWithLines(
        '+-----BEGIN RSA PRIVATE KEY-----',
        '+MIIEowIBAAKCAQEAu1SU1LfVLPHCozMxH2Mo',
        '+4lgOEePzNm0tRgeLezV6ffAt0gunVTLw7onL',
        '+-----END RSA PRIVATE KEY-----',
        '+const after = 1;',
      ),
    ]);

    const text = textOf(files[0] as DiffFile);
    expect(text).not.toContain('MIIEow');
    expect(text).not.toContain('PRIVATE KEY-----');
    expect(text).toContain('+const after = 1;');
    expect(findings).toEqual([{ kind: 'private key', file: 'src/config.ts', line: 1 }]);
  });

  it('leaves clean files untouched', () => {
    const file = fileWithLines('+export const add = (a: number, b: number) => a + b;');

    const result = redactSecrets([file]);

    expect(result.files).toEqual([file]);
    expect(result.findings).toEqual([]);
  });

  it('keeps findings tied to the file they came from', () => {
    const second: DiffFile = {
      filename: 'src/other.ts',
      lines: parsePatch(`@@ -1 +1 @@\n+const k = '${FAKE.googleKey}';`),
    };

    const { findings } = redactSecrets([fileWithLines('+const fine = 1;'), second]);

    expect(findings).toEqual([{ kind: 'Google API key', file: 'src/other.ts', line: 1 }]);
  });
});
