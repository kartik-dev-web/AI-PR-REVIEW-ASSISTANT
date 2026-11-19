import { describe, expect, it } from 'vitest';
import { parseOptions, USAGE } from '../../../evaluation/options.js';

describe('parseOptions', () => {
  it('runs everything with a pause that suits the free tier by default', () => {
    expect(parseOptions([])).toEqual({
      only: [],
      delayMs: 7_000,
      out: null,
      rescore: [],
      help: false,
    });
  });

  it('selects cases by id', () => {
    expect(parseOptions(['--only', 'a, b,,c']).only).toEqual(['a', 'b', 'c']);
  });

  it('takes a pause in milliseconds, including none at all', () => {
    expect(parseOptions(['--delay-ms', '1500']).delayMs).toBe(1_500);
    expect(parseOptions(['--delay-ms', '0']).delayMs).toBe(0);
  });

  it('rejects a pause that is not a whole number of milliseconds', () => {
    expect(() => parseOptions(['--delay-ms', 'soon'])).toThrow(/--delay-ms/);
    expect(() => parseOptions(['--delay-ms', '-5'])).toThrow(/--delay-ms/);
    expect(() => parseOptions(['--delay-ms', '1.5'])).toThrow(/--delay-ms/);
  });

  it('takes a file for the JSON report', () => {
    expect(parseOptions(['--out', 'results/run.json']).out).toBe('results/run.json');
  });

  it('takes a saved report to score again', () => {
    expect(parseOptions(['--rescore', 'results/run.json']).rescore).toEqual(['results/run.json']);
  });

  it('takes several saved reports to combine', () => {
    expect(parseOptions(['--rescore', 'a.json, b.json']).rescore).toEqual(['a.json', 'b.json']);
  });

  it('refuses to score a saved report for only some cases', () => {
    expect(() => parseOptions(['--rescore', 'run.json', '--only', 'a'])).toThrow(/--rescore/);
  });

  it('refuses options it does not know, so a typo is not ignored', () => {
    expect(() => parseOptions(['--dely-ms', '5'])).toThrow();
  });

  it('shows the usage text for --help', () => {
    expect(parseOptions(['--help']).help).toBe(true);
    expect(USAGE).toContain('--only');
  });
});
