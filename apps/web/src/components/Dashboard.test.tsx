import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReviewItem, Stats } from '@/lib/types';
import {
  FakeEventSource,
  installFakeEventSource,
  jsonResponse,
  page,
  REPOS,
  reviewItem,
  scorePoint,
  STATS,
  stubFetch,
} from '@/test/fixtures';
import { Dashboard } from './Dashboard';

// The filters live in the address bar and are read through Next.js. Here the
// address bar is the real one, and anything that rewrites it tells the hook.
const navigation = vi.hoisted(() => ({ listeners: new Set<() => void>() }));

vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useSearchParams: () => {
      const search = useSyncExternalStore(
        (notify) => {
          navigation.listeners.add(notify);
          return () => {
            navigation.listeners.delete(notify);
          };
        },
        () => window.location.search,
        () => '',
      );
      return new URLSearchParams(search);
    },
  };
});

const USER = { githubId: 1, login: 'octocat', avatarUrl: 'https://example.com/octocat.png' };

interface Server {
  reviews: ReviewItem[];
  // The review being worked on, as the pipeline asks for it.
  processing: ReviewItem[];
  queued: number;
  stats: Stats;
  // Makes the review list fail until switched off.
  listFails: boolean;
}

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

// A stand-in API whose answers the test can change between requests.
function serve(initial: Partial<Server> = {}) {
  const server: Server = {
    reviews: [],
    processing: [],
    queued: 0,
    stats: STATS,
    listFails: false,
    ...initial,
  };

  const fetchMock = stubFetch((path, init) => {
    if (path === '/repos') return jsonResponse({ items: REPOS });
    if (path.startsWith('/stats/score-history')) {
      return jsonResponse({ items: [scorePoint({ score: 60 }), scorePoint({ score: 90 })] });
    }
    if (path.startsWith('/stats')) return jsonResponse(server.stats);
    if (path.startsWith('/reviews?status=processing&limit=1')) {
      return jsonResponse(page(server.processing));
    }
    if (path.startsWith('/reviews?status=queued&limit=1')) {
      return jsonResponse(page([], { total: server.queued }));
    }
    if (path.startsWith('/reviews?')) {
      return server.listFails
        ? jsonResponse({ error: { message: 'The database is down' } }, 500)
        : jsonResponse(page(server.reviews));
    }
    if (path.endsWith('/retry') && init?.method === 'POST') return jsonResponse({}, 202);
    if (path === '/auth/logout' && init?.method === 'POST') return jsonResponse({});
    return undefined;
  });

  const urls = () => fetchMock.mock.calls.map(([input]) => urlOf(input));
  return {
    server,
    fetchMock,
    // Requests for the review list itself, not the pipeline's two small ones.
    listRequests: () =>
      urls().filter((url) => url.startsWith('/api/reviews?') && url.includes('limit=20')),
    statsRequests: () => urls().filter((url) => /^\/api\/stats(\?|$)/.test(url)),
  };
}

function renderDashboard() {
  const view = render(<Dashboard user={USER} />);
  // The stream is open as soon as the page is, which is when updates start.
  return { ...view, stream: () => FakeEventSource.latest() };
}

const send = (item: ReviewItem) => {
  act(() => {
    FakeEventSource.latest().send(JSON.stringify(item));
  });
};

const reviewList = () => screen.getByRole('list', { name: 'Pull request reviews' });
const pipeline = () => within(screen.getByRole('region', { name: 'Live review pipeline' }));

describe('Dashboard', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/dashboard');
    const replaceState = window.history.replaceState.bind(window.history);
    vi.spyOn(window.history, 'replaceState').mockImplementation((...args) => {
      replaceState(...args);
      for (const notify of navigation.listeners) notify();
    });
    installFakeEventSource();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  describe('on load', () => {
    it('shows the summary, the chart and the reviews', async () => {
      const item = reviewItem({ prTitle: 'Add rate limiting' });
      serve({ reviews: [item] });

      renderDashboard();

      expect(await screen.findByText('Add rate limiting')).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Pull request reviews' })).toBeTruthy();
      const summary = within(screen.getByLabelText('Summary'));
      await waitFor(() => {
        expect(summary.getByText('12')).toBeTruthy();
      });
      expect(screen.getByRole('heading', { name: 'Score over time' })).toBeTruthy();
      expect(
        await screen.findByRole('img', { name: /Score for each review of acme\/shop/ }),
      ).toBeTruthy();
    });

    it('says who is signed in', () => {
      serve();

      renderDashboard();

      expect(screen.getByText('octocat')).toBeTruthy();
    });

    it('shows the live connection as live once the stream opens', () => {
      serve();
      const { stream } = renderDashboard();
      expect(screen.getByRole('status', { name: /Connecting/ })).toBeTruthy();

      act(() => {
        stream().open();
      });

      expect(screen.getByRole('status', { name: /New results appear here/ })).toBeTruthy();
    });

    it('shows a review that is already being worked on in the pipeline', async () => {
      const item = reviewItem({
        status: 'processing',
        stage: 'redacting',
        stageAt: new Date().toISOString(),
        prTitle: 'Half done',
      });
      serve({ reviews: [item], processing: [item], queued: 2 });

      renderDashboard();

      await waitFor(() => {
        expect(pipeline().getByRole('heading').textContent).toBe('Reviewing “Half done”');
      });
      expect(pipeline().getByText('Filtering the diff and hiding secrets')).toBeTruthy();
      expect(pipeline().getByText('first attempt · 2 waiting')).toBeTruthy();
    });

    it('waits quietly for the next pull request when nothing is happening', async () => {
      serve({ reviews: [reviewItem()] });

      renderDashboard();

      expect(await screen.findByText(/Pull request \d+/)).toBeTruthy();
      expect(pipeline().getByRole('heading', { name: 'Listening for pull requests' })).toBeTruthy();
    });
  });

  describe('live updates', () => {
    it('change a row at once, without reloading the list', async () => {
      const item = reviewItem({ status: 'queued', attempts: 0, risk: null, score: null });
      const { listRequests } = serve({ reviews: [item] });
      const { stream } = renderDashboard();
      await screen.findByText(item.prTitle);
      act(() => {
        stream().open();
      });
      const before = listRequests().length;

      send({ ...item, status: 'processing', stage: 'fetching', stageAt: new Date().toISOString() });

      expect(within(reviewList()).getByText('Reviewing')).toBeTruthy();
      expect(listRequests()).toHaveLength(before);
    });

    it('move the review along the pipeline, stage by stage', async () => {
      const item = reviewItem({ status: 'queued', attempts: 0, risk: null, score: null });
      serve({ reviews: [item], queued: 1 });
      renderDashboard();
      await screen.findByText(item.prTitle);
      const running = { ...item, status: 'processing' as const, stageAt: new Date().toISOString() };

      send({ ...running, stage: 'fetching' });
      expect(pipeline().getByText('Fetching the diff from GitHub')).toBeTruthy();

      send({ ...running, stage: 'analyzing' });
      expect(pipeline().getByText('The model is reading the diff')).toBeTruthy();

      send({ ...running, stage: 'posting' });
      expect(pipeline().getByText('Posting the summary comment')).toBeTruthy();
    });

    it('show the result in the pipeline when a review finishes', async () => {
      const item = reviewItem({ status: 'queued', attempts: 0, risk: null, score: null });
      serve({ reviews: [item] });
      renderDashboard();
      await screen.findByText(item.prTitle);

      send({ ...item, status: 'processing', stage: 'posting', stageAt: new Date().toISOString() });
      send({ ...item, status: 'completed', stage: null, score: 81, risk: 'low', issueCount: 1 });

      expect(pipeline().getByText(/81\/100, low risk, 1 issue found/)).toBeTruthy();
    });

    it('reload the totals once a review finishes', async () => {
      const item = reviewItem({ status: 'processing', stage: 'posting', risk: null, score: null });
      const { server, statsRequests } = serve({ reviews: [item] });
      renderDashboard();
      await screen.findByText(item.prTitle);
      server.stats = { ...STATS, totalReviews: 13 };
      const before = statsRequests().length;

      send({ ...item, status: 'completed', stage: null });

      await waitFor(() => {
        expect(within(screen.getByLabelText('Summary')).getByText('13')).toBeTruthy();
      });
      expect(statsRequests().length).toBeGreaterThan(before);
    });

    it('do not reload anything while a review is only moving along', async () => {
      const item = reviewItem({ status: 'processing', stage: 'fetching', risk: null, score: null });
      const { statsRequests, listRequests } = serve({ reviews: [item] });
      renderDashboard();
      await screen.findByText(item.prTitle);
      const stats = statsRequests().length;
      const list = listRequests().length;

      send({ ...item, stage: 'redacting' });
      send({ ...item, stage: 'analyzing' });
      // Longer than the pause before a reload, so a reload would have happened.
      await new Promise((resolve) => setTimeout(resolve, 600));

      expect(statsRequests()).toHaveLength(stats);
      expect(listRequests()).toHaveLength(list);
    });

    it('bring in a new pull request by reloading the list', async () => {
      const existing = reviewItem({ prTitle: 'Already here' });
      const arrival = reviewItem({
        status: 'queued',
        attempts: 0,
        prTitle: 'Brand new',
        risk: null,
        score: null,
      });
      const { server } = serve({ reviews: [existing] });
      renderDashboard();
      await screen.findByText('Already here');
      server.reviews = [arrival, existing];
      server.queued = 1;

      send(arrival);

      expect(await screen.findByText('Brand new')).toBeTruthy();
      await waitFor(() => {
        expect(
          pipeline().getByRole('heading', { name: '1 pull request waiting in line' }),
        ).toBeTruthy();
      });
    });

    it('reload everything after the connection came back', async () => {
      const { server, listRequests } = serve({ reviews: [reviewItem({ prTitle: 'Before' })] });
      const { stream } = renderDashboard();
      await screen.findByText('Before');
      act(() => {
        stream().open();
      });
      const before = listRequests().length;
      server.reviews = [reviewItem({ prTitle: 'Missed while offline' })];

      act(() => {
        stream().fail(false);
      });
      act(() => {
        stream().open();
      });

      expect(await screen.findByText('Missed while offline')).toBeTruthy();
      expect(listRequests().length).toBeGreaterThan(before);
    });
  });

  describe('filters', () => {
    it('ask the API for what was typed in the search box', async () => {
      const { listRequests } = serve({ reviews: [reviewItem()] });
      renderDashboard();
      await screen.findByText(/Pull request \d+/);

      await userEvent.type(screen.getByRole('searchbox'), 'rate');

      await waitFor(() => {
        expect(listRequests().some((url) => url.includes('search=rate'))).toBe(true);
      });
      expect(window.location.search).toBe('?search=rate');
    });

    it('ask the API for one risk level', async () => {
      const { listRequests } = serve({ reviews: [reviewItem()] });
      renderDashboard();
      await screen.findByText(/Pull request \d+/);

      await userEvent.selectOptions(screen.getByLabelText('Risk'), 'high');

      await waitFor(() => {
        expect(listRequests().some((url) => url.includes('risk=high'))).toBe(true);
      });
    });

    it('narrow the list to failed reviews from the summary', async () => {
      serve({ reviews: [reviewItem()], stats: { ...STATS, failedReviews: 2 } });
      renderDashboard();

      await userEvent.click(await screen.findByRole('button', { name: '2 failed reviews: show' }));

      expect(window.location.search).toBe('?status=failed');
      expect(screen.getByLabelText<HTMLSelectElement>('Status').value).toBe('failed');
    });

    it('start from the filters already in the address bar', async () => {
      window.history.replaceState(null, '', '/dashboard?risk=high&repo=acme%2Fshop');
      const { listRequests } = serve({ reviews: [reviewItem()] });

      renderDashboard();

      await waitFor(() => {
        expect(
          listRequests().some(
            (url) => url.includes('risk=high') && url.includes('repo=acme%2Fshop'),
          ),
        ).toBe(true);
      });
      expect(screen.getByLabelText<HTMLSelectElement>('Risk').value).toBe('high');
    });

    it('say so when nothing matches, and offer to start over', async () => {
      window.history.replaceState(null, '', '/dashboard?risk=high');
      serve({ reviews: [] });
      renderDashboard();

      expect(await screen.findByText('No reviews match these filters')).toBeTruthy();
      await userEvent.click(
        screen.getAllByRole('button', { name: 'Clear filters' })[0] as HTMLElement,
      );

      expect(window.location.search).toBe('');
    });
  });

  describe('the list', () => {
    it('explains that there is nothing to show yet', async () => {
      serve({ reviews: [] });

      renderDashboard();

      expect(await screen.findByText('No reviews yet')).toBeTruthy();
    });

    it('reports a list that cannot be loaded, and tries again on request', async () => {
      const { server } = serve({
        listFails: true,
        reviews: [reviewItem({ prTitle: 'Back again' })],
      });
      renderDashboard();
      expect((await screen.findByRole('alert')).textContent).toContain('The database is down');

      server.listFails = false;
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

      expect(await screen.findByText('Back again')).toBeTruthy();
    });

    it('retries a failed review and shows it queued again at once', async () => {
      const failed = reviewItem({
        status: 'failed',
        attempts: 3,
        stage: 'analyzing',
        error: 'overloaded',
        risk: null,
        score: null,
      });
      const { fetchMock } = serve({ reviews: [failed] });
      renderDashboard();

      await userEvent.click(await screen.findByRole('button', { name: 'Retry review' }));

      await waitFor(() => {
        expect(within(reviewList()).getByText('Queued')).toBeTruthy();
      });
      const retry = fetchMock.mock.calls.find(([input]) => urlOf(input).endsWith('/retry'));
      expect(retry?.[1]?.method).toBe('POST');
      expect(urlOf(retry?.[0] ?? '')).toBe(`/api/reviews/${failed.id}/retry`);
    });
  });

  describe('signing out', () => {
    it('ends the session and goes back to the start', async () => {
      const replace = vi.fn();
      vi.stubGlobal('location', { replace, search: '' });
      const { fetchMock } = serve();
      renderDashboard();

      await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

      await waitFor(() => {
        expect(replace).toHaveBeenCalledWith('/');
      });
      expect(fetchMock.mock.calls.some(([input]) => urlOf(input) === '/api/auth/logout')).toBe(
        true,
      );
    });
  });
});
