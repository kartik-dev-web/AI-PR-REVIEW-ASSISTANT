'use client';

// The list of reviews, with its loading, error and empty states, and paging.
import type { ReviewItem, ReviewPage } from '@/lib/types';
import styles from './ReviewList.module.css';
import { ReviewRow } from './ReviewRow';

interface Props {
  page: ReviewPage | undefined;
  loading: boolean;
  error: string | null;
  // Whether any filter is on, which changes what an empty list means.
  filtered: boolean;
  // Whether the user can see any repository at all.
  hasRepos: boolean;
  onReload: () => void;
  onClearFilters: () => void;
  onPageChange: (page: number) => void;
  onRetryReview: (item: ReviewItem) => Promise<void>;
}

const SKELETON_ROWS = 4;
// Rows rise one after another, but only the first few: a long page should not
// make the last row wait.
const MAX_STAGGERED_ROWS = 6;

function EmptyState({
  filtered,
  hasRepos,
  onClearFilters,
}: Pick<Props, 'filtered' | 'hasRepos' | 'onClearFilters'>) {
  if (filtered) {
    return (
      <div className={styles.state}>
        <h3>No reviews match these filters</h3>
        <p>Try a different search, or remove a filter.</p>
        <button type="button" className="btn" onClick={onClearFilters}>
          Clear filters
        </button>
      </div>
    );
  }
  if (!hasRepos) {
    return (
      <div className={styles.state}>
        <h3>No repositories yet</h3>
        <p>
          The GitHub App is not installed on any repository you can access. Install it on a
          repository, then open a pull request.
        </p>
      </div>
    );
  }
  return (
    <div className={styles.state}>
      <h3>No reviews yet</h3>
      <p>
        Open or update a pull request in a repository where the app is installed. Its review shows
        up here as soon as it starts.
      </p>
    </div>
  );
}

export function ReviewList(props: Props) {
  const { page, loading, error, onReload, onPageChange, onRetryReview } = props;

  if (!page) {
    if (error) {
      return (
        <div className={`${styles.state} ${styles.errorState}`} role="alert">
          <h3>Could not load reviews</h3>
          <p>{error}</p>
          <button type="button" className="btn" onClick={onReload}>
            Try again
          </button>
        </div>
      );
    }
    if (loading) {
      return (
        <div aria-busy="true" aria-label="Loading reviews" className={styles.list}>
          {Array.from({ length: SKELETON_ROWS }, (_, index) => (
            <div key={index} className={styles.skeleton} />
          ))}
        </div>
      );
    }
    return null;
  }

  if (page.items.length === 0) return <EmptyState {...props} />;

  const first = (page.page - 1) * page.limit + 1;
  const last = first + page.items.length - 1;
  const hasPrevious = page.page > 1;
  const hasNext = last < page.total;

  return (
    <>
      {error && (
        <p className={styles.banner} role="status">
          Could not refresh the list ({error}). Showing the last loaded results.
        </p>
      )}
      <ol
        className={`${styles.list} ${loading ? styles.refreshing : ''}`}
        aria-label="Pull request reviews"
        aria-busy={loading}
      >
        {page.items.map((item, index) => (
          <ReviewRow
            key={item.id}
            item={item}
            order={Math.min(index, MAX_STAGGERED_ROWS) * 0.5}
            onRetry={onRetryReview}
          />
        ))}
      </ol>
      <nav className={styles.pager} aria-label="Pagination">
        <span>
          Showing {first}&ndash;{last} of {page.total}
        </span>
        <span className={styles.pagerButtons}>
          <button
            type="button"
            className="btn btn-small"
            disabled={!hasPrevious}
            onClick={() => {
              onPageChange(page.page - 1);
            }}
          >
            Previous
          </button>
          <button
            type="button"
            className="btn btn-small"
            disabled={!hasNext}
            onClick={() => {
              onPageChange(page.page + 1);
            }}
          >
            Next
          </button>
        </span>
      </nav>
    </>
  );
}
