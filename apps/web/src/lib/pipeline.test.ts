import { describe, expect, it } from 'vitest';
import { reviewItem } from '@/test/fixtures';
import {
  describeProgress,
  initialPipelineState,
  isInFlight,
  pipelineReducer,
  type PipelineState,
  STATIONS,
  stationIndex,
  stationStates,
} from './pipeline';

const processing = (stage: 'fetching' | 'redacting' | 'analyzing' | 'posting') =>
  reviewItem({ status: 'processing', stage });

describe('STATIONS', () => {
  it('lists the six steps in the order a pull request takes them', () => {
    expect(STATIONS.map((station) => station.key)).toEqual([
      'hook',
      'queue',
      'diff',
      'redact',
      'model',
      'comment',
    ]);
  });
});

describe('stationIndex', () => {
  it('puts a waiting review at the queue', () => {
    expect(stationIndex({ status: 'queued', stage: null })).toBe(1);
  });

  it.each([
    ['fetching', 2],
    ['redacting', 3],
    ['analyzing', 4],
    ['posting', 5],
  ] as const)('puts a review that is %s at station %i', (stage, index) => {
    expect(stationIndex({ status: 'processing', stage })).toBe(index);
  });

  it('starts a processing review without a stage at the diff', () => {
    expect(stationIndex({ status: 'processing', stage: null })).toBe(2);
  });

  it('puts a finished review at the last station', () => {
    expect(stationIndex({ status: 'completed', stage: null })).toBe(5);
  });

  it('puts a skipped review at the diff, where it stopped', () => {
    expect(stationIndex({ status: 'skipped', stage: null })).toBe(2);
  });

  it('puts a failed review where its attempt stopped', () => {
    expect(stationIndex({ status: 'failed', stage: 'analyzing' })).toBe(4);
    expect(stationIndex({ status: 'failed', stage: 'posting' })).toBe(5);
  });

  it('puts a failed review that never started at the queue', () => {
    expect(stationIndex({ status: 'failed', stage: null })).toBe(1);
  });
});

describe('stationStates', () => {
  it('marks what is behind a processing review done and what is ahead pending', () => {
    expect(stationStates(processing('analyzing'))).toEqual([
      'done',
      'done',
      'done',
      'done',
      'active',
      'pending',
    ]);
  });

  it('shows a waiting review at the queue', () => {
    expect(stationStates({ status: 'queued', stage: null })).toEqual([
      'done',
      'active',
      'pending',
      'pending',
      'pending',
      'pending',
    ]);
  });

  it('marks every station of a completed review done', () => {
    expect(stationStates({ status: 'completed', stage: null }).every((s) => s === 'done')).toBe(
      true,
    );
  });

  it('marks the station a failed review stopped at as failed', () => {
    expect(stationStates({ status: 'failed', stage: 'analyzing' })).toEqual([
      'done',
      'done',
      'done',
      'done',
      'failed',
      'pending',
    ]);
  });

  it('shows a skipped review as having passed the diff, without a fault', () => {
    expect(stationStates({ status: 'skipped', stage: null })).toEqual([
      'done',
      'done',
      'done',
      'pending',
      'pending',
      'pending',
    ]);
  });
});

describe('isInFlight', () => {
  it.each([
    ['queued', true],
    ['processing', true],
    ['completed', false],
    ['failed', false],
    ['skipped', false],
  ] as const)('%s is %s', (status, expected) => {
    expect(isInFlight({ status })).toBe(expected);
  });
});

describe('describeProgress', () => {
  const fields = { attempts: 0, error: null };

  it('says what each stage is doing', () => {
    expect(describeProgress({ ...fields, status: 'processing', stage: 'fetching' })).toBe(
      'Fetching the diff from GitHub',
    );
    expect(describeProgress({ ...fields, status: 'processing', stage: 'analyzing' })).toBe(
      'The model is reading the diff',
    );
  });

  it('tells a fresh queued review from one waiting to retry', () => {
    expect(describeProgress({ ...fields, status: 'queued', stage: null })).toBe(
      'Waiting in the queue',
    );
    expect(
      describeProgress({ status: 'queued', stage: 'analyzing', attempts: 1, error: 'overloaded' }),
    ).toBe('Waiting to try again');
  });

  it('names the step a failed review stopped at', () => {
    expect(describeProgress({ ...fields, status: 'failed', stage: 'analyzing' })).toBe(
      'Failed at the model step',
    );
  });

  it('does not guess where a failed review stopped when no stage was recorded', () => {
    expect(describeProgress({ ...fields, status: 'failed', stage: null })).toBe('Failed');
  });

  it('describes finished reviews', () => {
    expect(describeProgress({ ...fields, status: 'completed', stage: null })).toBe('Review posted');
    expect(describeProgress({ ...fields, status: 'skipped', stage: null })).toBe('Skipped');
  });
});

describe('pipelineReducer', () => {
  const idle = initialPipelineState;
  const busy = (item = processing('fetching'), queued = 2): PipelineState => ({
    active: item,
    queued,
    finished: null,
  });

  describe('loaded', () => {
    it('shows what the API says is running and waiting', () => {
      const running = processing('analyzing');

      const state = pipelineReducer(idle, { type: 'loaded', active: running, queued: 3 });

      expect(state).toEqual({ active: running, queued: 3, finished: null });
    });

    it('keeps a just-finished review on screen when nothing else is running', () => {
      const done = reviewItem({ status: 'completed' });

      const state = pipelineReducer(
        { active: null, queued: 0, finished: done },
        { type: 'loaded', active: null, queued: 0 },
      );

      expect(state.finished).toBe(done);
    });

    it('drops the finished review once something new is running', () => {
      const state = pipelineReducer(
        { active: null, queued: 0, finished: reviewItem({ status: 'completed' }) },
        { type: 'loaded', active: processing('fetching'), queued: 0 },
      );

      expect(state.finished).toBeNull();
    });
  });

  describe('live updates', () => {
    it('moves the running review to its next stage', () => {
      const first = processing('fetching');

      const state = pipelineReducer(busy(first), {
        type: 'event',
        item: { ...first, stage: 'analyzing' },
      });

      expect(state.active?.stage).toBe('analyzing');
      expect(state.queued).toBe(2);
    });

    it('takes a review that starts out of the queue', () => {
      const state = pipelineReducer(
        { active: null, queued: 2, finished: null },
        { type: 'event', item: processing('fetching') },
      );

      expect(state.active?.stage).toBe('fetching');
      expect(state.queued).toBe(1);
    });

    it('never counts below zero', () => {
      const state = pipelineReducer(idle, { type: 'event', item: processing('fetching') });

      expect(state.queued).toBe(0);
    });

    it('counts a review that arrives', () => {
      const state = pipelineReducer(busy(), {
        type: 'event',
        item: reviewItem({ status: 'queued', attempts: 0 }),
      });

      expect(state.queued).toBe(3);
      expect(state.active).not.toBeNull();
    });

    it('sends a review that failed an attempt back to the queue', () => {
      const running = processing('analyzing');

      const state = pipelineReducer(busy(running, 0), {
        type: 'event',
        item: { ...running, status: 'queued', attempts: 1, error: 'overloaded' },
      });

      expect(state.active).toBeNull();
      expect(state.queued).toBe(1);
    });

    it('shows a review that finishes, and frees the pipeline', () => {
      const running = processing('posting');
      const done = { ...running, status: 'completed' as const, stage: null };

      const state = pipelineReducer(busy(running), { type: 'event', item: done });

      expect(state.active).toBeNull();
      expect(state.finished).toBe(done);
    });

    it('shows a review that failed for good', () => {
      const running = processing('analyzing');
      const failed = { ...running, status: 'failed' as const };

      const state = pipelineReducer(busy(running), { type: 'event', item: failed });

      expect(state.finished).toBe(failed);
    });

    it('ignores the end of a review it was not following', () => {
      const state = busy();

      const next = pipelineReducer(state, {
        type: 'event',
        item: reviewItem({ status: 'completed' }),
      });

      expect(next).toBe(state);
    });
  });

  describe('settled', () => {
    it('clears the finished review when its time is up', () => {
      const done = reviewItem({ status: 'completed' });

      const state = pipelineReducer(
        { active: null, queued: 0, finished: done },
        { type: 'settled', id: done.id },
      );

      expect(state.finished).toBeNull();
    });

    it('leaves a newer finished review alone', () => {
      const newer = reviewItem({ status: 'completed' });
      const state: PipelineState = { active: null, queued: 0, finished: newer };

      const next = pipelineReducer(state, { type: 'settled', id: 'some-older-review' });

      expect(next).toBe(state);
    });
  });
});
