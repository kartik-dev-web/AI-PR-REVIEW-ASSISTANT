// The path a pull request takes through the service, as the dashboard draws
// it: six stations, and for any review which of them it has passed, is at, or
// stopped at. Pure functions, so the drawing code stays thin.
import type { ReviewItem, ReviewStage } from './types';

export interface Station {
  key: 'hook' | 'queue' | 'diff' | 'redact' | 'model' | 'comment';
  label: string;
  detail: string;
}

export const STATIONS: readonly Station[] = [
  { key: 'hook', label: 'Webhook', detail: 'Event verified' },
  { key: 'queue', label: 'Queue', detail: 'Waiting its turn' },
  { key: 'diff', label: 'Diff', detail: 'Fetch and filter' },
  { key: 'redact', label: 'Redact', detail: 'Hide secrets' },
  { key: 'model', label: 'Model', detail: 'Read and judge' },
  { key: 'comment', label: 'Comment', detail: 'Post the summary' },
];

export type StationState = 'done' | 'active' | 'pending' | 'failed';

const QUEUE_STATION = 1;
const DIFF_STATION = 2;
const LAST_STATION = STATIONS.length - 1;

// The station each worker stage belongs to. A review reaches the first
// station on arrival and the second while it waits, so stages start at the third.
const STAGE_STATION: Record<ReviewStage, number> = {
  fetching: 2,
  redacting: 3,
  analyzing: 4,
  posting: 5,
};

type Fields = Pick<ReviewItem, 'status' | 'stage'>;

// The station a review is at now, or, for a failed one, where it stopped.
export function stationIndex({ status, stage }: Fields): number {
  switch (status) {
    case 'queued':
      return QUEUE_STATION;
    case 'processing':
      return STAGE_STATION[stage ?? 'fetching'];
    case 'completed':
      return LAST_STATION;
    case 'skipped':
      return DIFF_STATION;
    case 'failed':
      return stage ? STAGE_STATION[stage] : QUEUE_STATION;
  }
}

export function stationStates(item: Fields): StationState[] {
  const here = stationIndex(item);
  return STATIONS.map((_station, index): StationState => {
    if (item.status === 'completed') return 'done';
    // A skipped review passed the diff and stopped there without a fault.
    if (item.status === 'skipped') return index <= here ? 'done' : 'pending';
    if (index < here) return 'done';
    if (index > here) return 'pending';
    return item.status === 'failed' ? 'failed' : 'active';
  });
}

// Whether the review is still moving through the pipeline.
export function isInFlight({ status }: Pick<ReviewItem, 'status'>): boolean {
  return status === 'queued' || status === 'processing';
}

const STAGE_SENTENCES: Record<ReviewStage, string> = {
  fetching: 'Fetching the diff from GitHub',
  redacting: 'Filtering the diff and hiding secrets',
  analyzing: 'The model is reading the diff',
  posting: 'Posting the summary comment',
};

// One line saying what is happening, for people and screen readers.
export function describeProgress(item: Fields & Pick<ReviewItem, 'attempts' | 'error'>): string {
  switch (item.status) {
    case 'queued':
      return item.attempts > 0 && item.error !== null
        ? 'Waiting to try again'
        : 'Waiting in the queue';
    case 'processing':
      return STAGE_SENTENCES[item.stage ?? 'fetching'];
    case 'completed':
      return 'Review posted';
    case 'skipped':
      return 'Skipped';
    case 'failed': {
      // Reviews that failed before stages were recorded cannot say where.
      if (!item.stage) return 'Failed';
      const station = STATIONS[stationIndex(item)];
      return `Failed at the ${station?.label.toLowerCase() ?? 'last'} step`;
    }
  }
}

export interface PipelineState {
  // The review being worked on right now, kept current by live updates.
  active: ReviewItem | null;
  // How many reviews are waiting, retries included.
  queued: number;
  // A review that has just finished, kept on screen briefly.
  finished: ReviewItem | null;
}

export type PipelineAction =
  | { type: 'loaded'; active: ReviewItem | null; queued: number }
  | { type: 'event'; item: ReviewItem }
  | { type: 'settled'; id: string };

export const initialPipelineState: PipelineState = { active: null, queued: 0, finished: null };

// Live updates move things at once; the counts they imply are only estimates
// (an update does not say whether a review was already waiting), so the caller
// reloads shortly afterwards and the loaded numbers take over.
export function pipelineReducer(state: PipelineState, action: PipelineAction): PipelineState {
  switch (action.type) {
    case 'loaded':
      return {
        active: action.active,
        queued: action.queued,
        finished: action.active ? null : state.finished,
      };

    case 'event': {
      const { item } = action;
      if (item.status === 'processing') {
        const leavesQueue = state.active?.id !== item.id;
        return {
          active: item,
          finished: null,
          queued: leavesQueue ? Math.max(0, state.queued - 1) : state.queued,
        };
      }
      if (item.status === 'queued') {
        // Either a new arrival, or a review sent back to wait for another try.
        const wasActive = state.active?.id === item.id;
        return {
          active: wasActive ? null : state.active,
          finished: wasActive ? null : state.finished,
          queued: state.queued + 1,
        };
      }
      // Finished: shown only if it was the one being followed.
      return state.active?.id === item.id ? { ...state, active: null, finished: item } : state;
    }

    case 'settled':
      return state.finished?.id === action.id ? { ...state, finished: null } : state;
  }
}
