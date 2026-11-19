import { act, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialPipelineState, type PipelineState } from '@/lib/pipeline';
import { reviewItem } from '@/test/fixtures';
import { Pipeline } from './Pipeline';

const NOW = new Date('2026-01-01T10:00:20.000Z');

function region() {
  return within(screen.getByRole('region', { name: 'Live review pipeline' }));
}

function currentStation(): string | null {
  const current = region()
    .getAllByRole('listitem')
    .find((item) => item.getAttribute('aria-current') === 'step');
  return current?.textContent ?? null;
}

const working = (overrides = {}) =>
  reviewItem({
    status: 'processing',
    stage: 'analyzing',
    stageAt: '2026-01-01T10:00:06.000Z',
    prTitle: 'Add retries',
    repoFullName: 'acme/shop',
    prNumber: 7,
    ...overrides,
  });

const state = (overrides: Partial<PipelineState>): PipelineState => ({
  ...initialPipelineState,
  ...overrides,
});

describe('Pipeline', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  it('waits at the webhook when nothing is happening', () => {
    render(<Pipeline state={initialPipelineState} />);

    expect(region().getByRole('heading', { name: 'Listening for pull requests' })).toBeTruthy();
    expect(currentStation()).toContain('Webhook');
  });

  it('says how many reviews are waiting when none is being worked on', () => {
    render(<Pipeline state={state({ queued: 3 })} />);

    expect(region().getByRole('heading', { name: '3 pull requests waiting in line' })).toBeTruthy();
    expect(currentStation()).toContain('Queue');
  });

  it('follows the review being worked on to its current stage', () => {
    render(<Pipeline state={state({ active: working(), queued: 2 })} />);

    expect(region().getByRole('heading').textContent).toBe('Reviewing “Add retries”');
    expect(region().getByText('The model is reading the diff')).toBeTruthy();
    expect(currentStation()).toContain('Model');
    expect(region().getByText('acme/shop #7')).toBeTruthy();
    expect(region().getByText('first attempt · 2 waiting')).toBeTruthy();
  });

  it('counts the seconds the review has spent in its stage', () => {
    render(<Pipeline state={state({ active: working() })} />);
    expect(region().getByText('14s')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(3_000);
    });

    expect(region().getByText('17s')).toBeTruthy();
  });

  it('says when a review is on another attempt', () => {
    render(<Pipeline state={state({ active: working({ attempts: 2 }) })} />);

    expect(region().getByText('attempt 2')).toBeTruthy();
  });

  it('shows the result of a review that has just finished', () => {
    const done = reviewItem({
      status: 'completed',
      stage: null,
      prTitle: 'Add retries',
      score: 68,
      risk: 'medium',
      issueCount: 2,
    });
    render(<Pipeline state={state({ finished: done })} />);

    expect(region().getByRole('heading').textContent).toBe('Reviewed “Add retries”');
    expect(
      region().getByText(
        '68/100, medium risk, 2 issues found. The summary is on the pull request.',
      ),
    ).toBeTruthy();
    expect(currentStation()).toBeNull();
  });

  it('shows where a review that has just failed stopped, and why', () => {
    const failed = reviewItem({
      status: 'failed',
      stage: 'analyzing',
      error: 'LLM request failed (503)',
      score: null,
      risk: null,
    });
    render(<Pipeline state={state({ finished: failed })} />);

    expect(region().getByRole('heading').textContent).toContain('Stopped on');
    expect(region().getByText('Failed at the model step. LLM request failed (503)')).toBeTruthy();
  });

  it('prefers the review that just finished over the next one that has started', () => {
    const done = reviewItem({ status: 'completed', stage: null, prTitle: 'Done one' });
    render(
      <Pipeline state={state({ active: working({ prTitle: 'Next one' }), finished: done })} />,
    );

    expect(region().getByRole('heading').textContent).toContain('Done one');
  });
});
