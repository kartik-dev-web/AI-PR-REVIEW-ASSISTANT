import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { page, reviewItem } from '@/test/fixtures';
import type { ReviewPage } from '@/lib/types';
import { ReviewList } from './ReviewList';

function setup(overrides: Partial<Parameters<typeof ReviewList>[0]> = {}) {
  const handlers = {
    onReload: vi.fn(),
    onClearFilters: vi.fn(),
    onPageChange: vi.fn(),
    onRetryReview: vi.fn(() => Promise.resolve()),
  };
  render(
    <ReviewList
      page={undefined}
      loading={false}
      error={null}
      filtered={false}
      hasRepos
      {...handlers}
      {...overrides}
    />,
  );
  return handlers;
}

const twoReviews = () =>
  page([reviewItem({ prTitle: 'First PR' }), reviewItem({ prTitle: 'Second PR' })]);

describe('ReviewList', () => {
  describe('loading', () => {
    it('shows placeholders, and says it is busy, before the first page arrives', () => {
      setup({ loading: true });

      expect(screen.getByLabelText('Loading reviews').getAttribute('aria-busy')).toBe('true');
    });

    it('keeps the old rows on screen, marked busy, while the next page loads', () => {
      setup({ page: twoReviews(), loading: true });

      expect(screen.getByText('First PR')).toBeTruthy();
      expect(
        screen.getByRole('list', { name: 'Pull request reviews' }).getAttribute('aria-busy'),
      ).toBe('true');
    });

    it('is not busy once loaded', () => {
      setup({ page: twoReviews() });

      expect(
        screen.getByRole('list', { name: 'Pull request reviews' }).getAttribute('aria-busy'),
      ).toBe('false');
    });
  });

  describe('errors', () => {
    it('explains a failed first load and offers another try', async () => {
      const { onReload } = setup({ error: 'Network down' });

      expect(screen.getByRole('alert').textContent).toContain('Network down');
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

      expect(onReload).toHaveBeenCalledOnce();
    });

    it('keeps the rows and adds a notice when only a refresh failed', () => {
      setup({ page: twoReviews(), error: 'Network down' });

      expect(screen.getByRole('status').textContent).toContain('Network down');
      expect(screen.getByText('First PR')).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  describe('when there is nothing to list', () => {
    const empty = () => page([]);

    it('suggests changing the filters, and can clear them', async () => {
      const { onClearFilters } = setup({ page: empty(), filtered: true });

      expect(screen.getByText('No reviews match these filters')).toBeTruthy();
      await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

      expect(onClearFilters).toHaveBeenCalledOnce();
    });

    it('explains that the app is not installed anywhere yet', () => {
      setup({ page: empty(), hasRepos: false });

      expect(screen.getByText('No repositories yet')).toBeTruthy();
    });

    it('explains how a first review gets here', () => {
      setup({ page: empty() });

      expect(screen.getByText('No reviews yet')).toBeTruthy();
    });

    it('prefers the filter explanation over the installation one', () => {
      setup({ page: empty(), filtered: true, hasRepos: false });

      expect(screen.getByText('No reviews match these filters')).toBeTruthy();
    });
  });

  describe('paging', () => {
    const middle = (): ReviewPage =>
      page([reviewItem(), reviewItem()], { page: 2, limit: 20, total: 45 });

    it('says which reviews are showing', () => {
      setup({ page: middle() });

      expect(screen.getByRole('navigation', { name: 'Pagination' }).textContent).toContain(
        'Showing 21–22 of 45',
      );
    });

    it('moves to the previous and next page', async () => {
      const { onPageChange } = setup({ page: middle() });

      await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
      await userEvent.click(screen.getByRole('button', { name: 'Next' }));

      expect(onPageChange).toHaveBeenNthCalledWith(1, 1);
      expect(onPageChange).toHaveBeenNthCalledWith(2, 3);
    });

    it('cannot go before the first page', () => {
      setup({ page: twoReviews() });

      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Previous' }).disabled).toBe(
        true,
      );
    });

    it('cannot go past the last page', () => {
      setup({ page: page([reviewItem()], { page: 3, limit: 20, total: 41 }) });

      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next' }).disabled).toBe(true);
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Previous' }).disabled).toBe(
        false,
      );
    });
  });
});
