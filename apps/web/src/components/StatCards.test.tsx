import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { STATS } from '@/test/fixtures';
import { StatCards } from './StatCards';

const noop = () => undefined;

describe('StatCards', () => {
  it('shows the four numbers with their labels', () => {
    render(<StatCards stats={STATS} loading={false} error={null} onShowFailed={noop} />);

    expect(screen.getByText('Total reviews').nextElementSibling?.textContent).toBe('12');
    expect(screen.getByText('Average score').nextElementSibling?.textContent).toBe('76.7/ 100');
    expect(screen.getByText('High-risk PRs').nextElementSibling?.textContent).toBe('2');
    expect(screen.getByText('Open issues').nextElementSibling?.textContent).toBe('9');
  });

  it('shows placeholders, and says it is busy, while loading', () => {
    render(<StatCards stats={undefined} loading error={null} onShowFailed={noop} />);

    expect(screen.getByLabelText('Summary').getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText('12')).toBeNull();
  });

  it('shows a dash instead of an average when nothing has been reviewed', () => {
    const empty = { ...STATS, totalReviews: 0, averageScore: null };

    render(<StatCards stats={empty} loading={false} error={null} onShowFailed={noop} />);

    expect(screen.getByText('Average score').nextElementSibling?.textContent).toBe('—');
  });

  it('draws attention to high-risk pull requests only when there are some', () => {
    const { rerender } = render(
      <StatCards stats={STATS} loading={false} error={null} onShowFailed={noop} />,
    );
    const withRisk = screen.getByText('High-risk PRs').nextElementSibling?.className ?? '';

    rerender(
      <StatCards
        stats={{ ...STATS, highRiskPrs: 0 }}
        loading={false}
        error={null}
        onShowFailed={noop}
      />,
    );
    const without = screen.getByText('High-risk PRs').nextElementSibling?.className ?? '';

    expect(withRisk).not.toBe(without);
  });

  describe('failed reviews', () => {
    it('offers a link to them when there are some', async () => {
      const onShowFailed = vi.fn();
      const stats = { ...STATS, failedReviews: 3 };
      render(<StatCards stats={stats} loading={false} error={null} onShowFailed={onShowFailed} />);

      await userEvent.click(screen.getByRole('button', { name: '3 failed reviews: show' }));

      expect(onShowFailed).toHaveBeenCalledOnce();
    });

    it('uses the singular for one', () => {
      const stats = { ...STATS, failedReviews: 1 };

      render(<StatCards stats={stats} loading={false} error={null} onShowFailed={noop} />);

      expect(screen.getByRole('button', { name: '1 failed review: show' })).toBeTruthy();
    });

    it('has no link when nothing failed', () => {
      render(<StatCards stats={STATS} loading={false} error={null} onShowFailed={noop} />);

      expect(screen.queryByRole('button')).toBeNull();
    });
  });

  describe('errors', () => {
    it('explains the problem when there is nothing to show', () => {
      render(
        <StatCards stats={undefined} loading={false} error="Network down" onShowFailed={noop} />,
      );

      expect(screen.getByRole('alert').textContent).toContain('Network down');
    });

    it('keeps the numbers on screen when only a refresh failed', () => {
      render(<StatCards stats={STATS} loading={false} error="Network down" onShowFailed={noop} />);

      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByText('12')).toBeTruthy();
    });
  });
});
