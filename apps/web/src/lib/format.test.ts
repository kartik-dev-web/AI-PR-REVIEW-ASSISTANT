import { describe, expect, it } from 'vitest';
import {
  formatElapsed,
  formatRelativeTime,
  formatScore,
  formatShortDate,
  isRetrying,
  plural,
  shortSha,
  statusLabel,
} from './format';

const NOW = new Date('2026-06-15T12:00:00.000Z').getTime();
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('formatRelativeTime', () => {
  it('says "just now" for the last minute', () => {
    expect(formatRelativeTime(ago(20_000), NOW)).toBe('just now');
  });

  it.each([
    [MINUTE, '1 minute ago'],
    [5 * MINUTE + 30_000, '5 minutes ago'],
    [HOUR, '1 hour ago'],
    [3 * HOUR, '3 hours ago'],
    [DAY, 'yesterday'],
    [6 * DAY, '6 days ago'],
  ])('describes %i ms as "%s"', (elapsed, expected) => {
    expect(formatRelativeTime(ago(elapsed), NOW)).toBe(expected);
  });

  it('switches to a date once it is a month old', () => {
    expect(formatRelativeTime('2026-04-02T12:00:00.000Z', NOW)).toBe('Apr 2');
  });
});

describe('formatShortDate', () => {
  it('writes the month and day', () => {
    expect(formatShortDate('2026-03-15T12:00:00.000Z')).toBe('Mar 15');
  });
});

describe('formatScore', () => {
  it('shows a dash when there is no score', () => {
    expect(formatScore(null)).toBe('—');
  });

  it('keeps one decimal at most', () => {
    expect(formatScore(76.66666)).toBe('76.7');
    expect(formatScore(72)).toBe('72');
  });
});

describe('plural', () => {
  it('uses the singular for exactly one', () => {
    expect(plural(1, 'issue')).toBe('1 issue');
  });

  it('uses the plural otherwise, including zero', () => {
    expect(plural(0, 'issue')).toBe('0 issues');
    expect(plural(3, 'issue')).toBe('3 issues');
  });

  it('accepts an irregular plural', () => {
    expect(plural(2, 'person', 'people')).toBe('2 people');
  });
});

describe('shortSha', () => {
  it('keeps the first seven characters', () => {
    expect(shortSha('a1b2c3d4e5f6')).toBe('a1b2c3d');
  });
});

describe('statusLabel', () => {
  it.each([
    ['queued', 'Queued'],
    ['processing', 'Reviewing'],
    ['completed', 'Reviewed'],
    ['failed', 'Failed'],
    ['skipped', 'Skipped'],
  ] as const)('labels %s as %s', (status, label) => {
    expect(statusLabel({ status, attempts: 0, error: null })).toBe(label);
  });

  it('calls a queued review that already failed an attempt "Retrying"', () => {
    const waiting = { status: 'queued', attempts: 1, error: 'LLM request failed (503)' } as const;

    expect(isRetrying(waiting)).toBe(true);
    expect(statusLabel(waiting)).toBe('Retrying');
  });

  it('does not call a fresh queued review "Retrying"', () => {
    expect(isRetrying({ status: 'queued', attempts: 0, error: null })).toBe(false);
  });
});

describe('formatElapsed', () => {
  it.each([
    [0, '0s'],
    [14.9, '14s'],
    [59, '59s'],
    [60, '1m 00s'],
    [125, '2m 05s'],
    [3_725, '62m 05s'],
  ])('writes %f seconds as "%s"', (seconds, expected) => {
    expect(formatElapsed(seconds)).toBe(expected);
  });

  it('never goes below zero when the clocks disagree slightly', () => {
    expect(formatElapsed(-3)).toBe('0s');
  });
});
