'use client';

// The signed-in dashboard. It owns the filters, loads the data, and keeps
// everything current as the live connection reports changes.
import { useCallback } from 'react';
import { api } from '@/lib/api';
import { cssVars } from '@/lib/css';
import { hasActiveFilters, toStatsQuery } from '@/lib/filters';
import { changesTotals } from '@/lib/live';
import type { Repo, ReviewItem, User } from '@/lib/types';
import { useFilters } from '@/lib/use-filters';
import { useLiveReviews } from '@/lib/use-live-reviews';
import { usePipeline } from '@/lib/use-pipeline';
import { useRefreshToken } from '@/lib/use-refresh-token';
import { useResource } from '@/lib/use-resource';
import { useReviewList } from '@/lib/use-review-list';
import styles from './Dashboard.module.css';
import { FiltersBar } from './Filters';
import { Header } from './Header';
import { Pipeline } from './pipeline/Pipeline';
import { ReviewList } from './ReviewList';
import { ScoreChart } from './ScoreChart';
import { StatCards } from './StatCards';

// A review produces several live updates in quick succession; waiting for
// them to settle turns them into one reload of the numbers.
const RELOAD_DELAY_MS = 400;

// A shared empty list keeps its identity between renders.
const NO_REPOS: Repo[] = [];

export function Dashboard({ user }: { user: User }) {
  const [filters, updateFilters, clearFilters] = useFilters();
  const [refreshToken, requestRefresh] = useRefreshToken(RELOAD_DELAY_MS);

  const repos = useResource('repos', (signal) => api.repos(signal));
  const statsQuery = toStatsQuery(filters);
  const stats = useResource(
    `stats${statsQuery}`,
    (signal) => api.stats(statsQuery, signal),
    refreshToken,
  );
  const list = useReviewList(filters, refreshToken);
  const { patch } = list;
  const pipeline = usePipeline(refreshToken);
  const { handleEvent } = pipeline;

  // An update changes its row, and moves the review along the pipeline, at
  // once. Anything that can alter the totals, or that may belong on a different
  // page or filter, is then settled by one reload instead of re-implementing
  // the server's filtering here.
  const live = useLiveReviews({
    onReview: (item) => {
      patch(item);
      handleEvent(item);
      if (changesTotals(item.status)) requestRefresh();
    },
    // Updates sent while the connection was down are gone, so start over.
    onReconnect: requestRefresh,
  });

  const retryReview = useCallback(
    async (item: ReviewItem) => {
      await api.retry(item.id);
      patch({ ...item, status: 'queued', attempts: 0, error: null, completedAt: null });
      requestRefresh();
    },
    [patch, requestRefresh],
  );

  return (
    <>
      <Header user={user} live={live} />
      <main id="main" className={styles.main}>
        <div className={`${styles.hero} reveal`} style={cssVars({ '--i': 0 })}>
          <h1 className={styles.title}>
            Pull request <em>reviews</em>
          </h1>
          <p className={styles.subtitle}>
            Automated reviews of the repositories where the app is installed.
          </p>
        </div>

        <div className="reveal" style={cssVars({ '--i': 1 })}>
          <Pipeline state={pipeline.state} />
        </div>

        <StatCards
          stats={stats.data}
          loading={stats.loading}
          error={stats.error}
          onShowFailed={() => {
            updateFilters({ status: 'failed' });
          }}
        />

        <div className="reveal" style={cssVars({ '--i': 6 })}>
          <ScoreChart
            repos={repos.data?.items ?? NO_REPOS}
            preferredRepo={filters.repo}
            refreshToken={refreshToken}
          />
        </div>

        <section className="reveal" style={cssVars({ '--i': 7 })} aria-labelledby="reviews-heading">
          <h2 id="reviews-heading" className={styles.sectionTitle}>
            Reviews
          </h2>
          <FiltersBar
            filters={filters}
            repos={repos.data?.items ?? NO_REPOS}
            onChange={updateFilters}
            onClear={clearFilters}
          />
          <ReviewList
            page={list.page}
            loading={list.loading}
            error={list.error}
            filtered={hasActiveFilters(filters)}
            hasRepos={(repos.data?.items.length ?? 0) > 0}
            onReload={requestRefresh}
            onClearFilters={clearFilters}
            onPageChange={(page) => {
              updateFilters({ page });
            }}
            onRetryReview={retryReview}
          />
        </section>
      </main>
    </>
  );
}
