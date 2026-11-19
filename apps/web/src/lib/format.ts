// Turns review data into the short text the dashboard shows.
import type { ReviewItem, ReviewStatus } from './types';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const RELATIVE_LIMIT_DAYS = 30;

// A fixed locale keeps server and browser output identical.
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
const longDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

export function formatRelativeTime(iso: string, now: number): string {
  const elapsed = now - new Date(iso).getTime();
  if (elapsed < MINUTE) return 'just now';
  if (elapsed < HOUR) return relative.format(-Math.floor(elapsed / MINUTE), 'minute');
  if (elapsed < DAY) return relative.format(-Math.floor(elapsed / HOUR), 'hour');
  if (elapsed < RELATIVE_LIMIT_DAYS * DAY)
    return relative.format(-Math.floor(elapsed / DAY), 'day');
  return shortDate.format(new Date(iso));
}

export function formatShortDate(iso: string): string {
  return shortDate.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return longDate.format(new Date(iso));
}

// Seconds as "14s", or "2m 05s" once it passes a minute.
export function formatElapsed(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
}

export function shortSha(sha: string): string {
  return sha.slice(0, 7);
}

// One decimal at most, so an average like 76.66666 reads as 76.7.
export function formatScore(score: number | null): string {
  return score === null ? '—' : String(Math.round(score * 10) / 10);
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export const STATUS_LABELS: Record<ReviewStatus, string> = {
  queued: 'Queued',
  processing: 'Reviewing',
  completed: 'Reviewed',
  failed: 'Failed',
  skipped: 'Skipped',
};

// A review that failed an attempt and is waiting for the next one is stored as
// queued, with the error attached; to a person that is "retrying", not "queued".
export function isRetrying(item: Pick<ReviewItem, 'status' | 'attempts' | 'error'>): boolean {
  return item.status === 'queued' && item.attempts > 0 && item.error !== null;
}

export function statusLabel(item: Pick<ReviewItem, 'status' | 'attempts' | 'error'>): string {
  return isRetrying(item) ? 'Retrying' : STATUS_LABELS[item.status];
}
