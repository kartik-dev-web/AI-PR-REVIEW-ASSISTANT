// Reads the live update events the API pushes over Server-Sent Events.
import type { ReviewItem, ReviewStatus } from './types';

const STATUSES: readonly string[] = ['queued', 'processing', 'completed', 'failed', 'skipped'];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// Only the fields the dashboard relies on are checked: enough to refuse
// garbage, without repeating the API's whole schema here.
function isReviewItem(value: unknown): value is ReviewItem {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.repoId === 'number' &&
    typeof value.prNumber === 'number' &&
    typeof value.status === 'string' &&
    STATUSES.includes(value.status)
  );
}

export function parseReviewEvent(data: unknown): ReviewItem | null {
  if (typeof data !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(data);
    return isReviewItem(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// Totals and charts change only when a review finishes or a new one appears,
// so a review that is merely progressing does not need them reloaded.
export function changesTotals(status: ReviewStatus): boolean {
  return status !== 'processing';
}
