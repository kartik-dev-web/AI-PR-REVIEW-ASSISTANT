import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { jsonResponse, REPOS, scorePoint, stubFetch } from '@/test/fixtures';
import type { ScorePoint } from '@/lib/types';
import { ScoreChart } from './ScoreChart';

// Serves a score history per repository name.
function serveHistory(byRepo: Record<string, ScorePoint[]>) {
  return stubFetch((path) => {
    const repo = new URL(path, 'http://x').searchParams.get('repo');
    if (path.startsWith('/stats/score-history') && repo && repo in byRepo) {
      return jsonResponse({ items: byRepo[repo] });
    }
    return undefined;
  });
}

// Testing Library only finds an SVG title that sits directly under the <svg>,
// so the tooltips inside each point are read by hand.
const tooltips = (chart: HTMLElement | SVGElement) =>
  [...chart.querySelectorAll('circle > title')].map((title) => title.textContent);

const history = () => [
  scorePoint({ prNumber: 5, score: 60, risk: 'medium', createdAt: '2026-01-02T12:00:00Z' }),
  scorePoint({ prNumber: 6, score: 90, risk: 'low', createdAt: '2026-01-05T12:00:00Z' }),
];

describe('ScoreChart', () => {
  it('draws one point per review, coloured by risk, once the history has loaded', async () => {
    serveHistory({ 'acme/shop': history() });
    render(<ScoreChart repos={REPOS} preferredRepo={undefined} refreshToken={0} />);

    const chart = await screen.findByRole('img');

    expect(chart.querySelectorAll('circle')).toHaveLength(2);
    expect(chart.getAttribute('aria-label')).toContain('acme/shop');
    expect(chart.getAttribute('aria-label')).toContain('Jan 2 to Jan 5');
  });

  it('gives every point a tooltip', async () => {
    serveHistory({ 'acme/shop': history() });
    render(<ScoreChart repos={REPOS} preferredRepo={undefined} refreshToken={0} />);

    const chart = await screen.findByRole('img');

    expect(tooltips(chart)).toEqual([
      expect.stringContaining('PR #5: 60/100, medium risk'),
      expect.stringContaining('PR #6: 90/100, low risk'),
    ]);
  });

  it('states the latest score', async () => {
    serveHistory({ 'acme/shop': history() });
    render(<ScoreChart repos={REPOS} preferredRepo={undefined} refreshToken={0} />);

    expect(await screen.findByText(/Latest: 90\/100/)).toBeTruthy();
  });

  it('also offers the data as a table, for people who cannot see the chart', async () => {
    serveHistory({ 'acme/shop': history() });
    render(<ScoreChart repos={REPOS} preferredRepo={undefined} refreshToken={0} />);
    await screen.findByRole('img');

    const rows = screen.getAllByRole('row');

    expect(rows).toHaveLength(3);
    expect(rows[1]?.textContent).toContain('#5');
    expect(rows[1]?.textContent).toContain('60');
    expect(rows[1]?.textContent).toContain('medium');
  });

  describe('which repository it charts', () => {
    it('starts with the first one', async () => {
      const fetchMock = serveHistory({ 'acme/shop': history(), 'acme/blog': history() });
      render(<ScoreChart repos={REPOS} preferredRepo={undefined} refreshToken={0} />);
      await screen.findByRole('img');

      expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/stats/score-history?repo=acme%2Fshop');
    });

    it('follows the repository chosen in the list filters', async () => {
      const fetchMock = serveHistory({ 'acme/shop': history(), 'acme/blog': history() });
      render(<ScoreChart repos={REPOS} preferredRepo="acme/blog" refreshToken={0} />);
      await screen.findByRole('img');

      expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/stats/score-history?repo=acme%2Fblog');
    });

    it('lets the user pick another one', async () => {
      const fetchMock = serveHistory({
        'acme/shop': history(),
        'acme/blog': [scorePoint({ prNumber: 77, score: 33, risk: 'high' })],
      });
      render(<ScoreChart repos={REPOS} preferredRepo={undefined} refreshToken={0} />);
      await screen.findByRole('img');

      await userEvent.selectOptions(screen.getByLabelText('Repository for the chart'), 'acme/blog');

      await waitFor(() => {
        expect(tooltips(screen.getByRole('img'))).toEqual([
          expect.stringContaining('PR #77: 33/100, high risk'),
        ]);
      });
      expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/stats/score-history?repo=acme%2Fblog');
    });

    it('shows the name instead of a picker when there is only one repository', async () => {
      serveHistory({ 'acme/shop': history() });
      render(
        <ScoreChart
          repos={[REPOS[0] ?? { id: 1, fullName: 'acme/shop' }]}
          preferredRepo={undefined}
          refreshToken={0}
        />,
      );
      await screen.findByRole('img');

      expect(screen.queryByLabelText('Repository for the chart')).toBeNull();
      expect(screen.getAllByText('acme/shop').length).toBeGreaterThan(0);
    });
  });

  describe('refreshing', () => {
    it('loads the history again when the refresh token changes, keeping the chart meanwhile', async () => {
      const fetchMock = serveHistory({ 'acme/shop': history() });
      const { rerender } = render(
        <ScoreChart repos={REPOS} preferredRepo={undefined} refreshToken={0} />,
      );
      await screen.findByRole('img');

      rerender(<ScoreChart repos={REPOS} preferredRepo={undefined} refreshToken={1} />);

      expect(screen.getByRole('img')).toBeTruthy();
      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('when there is nothing to draw', () => {
    it('says that a repository has no completed reviews yet', async () => {
      serveHistory({ 'acme/shop': [] });
      render(<ScoreChart repos={REPOS} preferredRepo={undefined} refreshToken={0} />);

      expect(await screen.findByText('No completed reviews for acme/shop yet.')).toBeTruthy();
      expect(screen.queryByRole('img')).toBeNull();
    });

    it('says there are no repositories, and asks for nothing', () => {
      const fetchMock = stubFetch(() => undefined);
      render(<ScoreChart repos={[]} preferredRepo={undefined} refreshToken={0} />);

      expect(screen.getByText('No repositories to chart yet.')).toBeTruthy();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('reports a failure to load', async () => {
      stubFetch(() => jsonResponse({ error: { message: 'Repository not found' } }, 404));
      render(<ScoreChart repos={REPOS} preferredRepo={undefined} refreshToken={0} />);

      expect((await screen.findByRole('alert')).textContent).toContain('Repository not found');
    });
  });
});
