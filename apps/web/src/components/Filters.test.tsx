import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { REPOS } from '@/test/fixtures';
import type { Filters } from '@/lib/filters';
import { FiltersBar } from './Filters';

function setup(filters: Filters = { page: 1 }) {
  const onChange = vi.fn();
  const onClear = vi.fn();
  render(<FiltersBar filters={filters} repos={REPOS} onChange={onChange} onClear={onClear} />);
  return { onChange, onClear };
}

describe('FiltersBar', () => {
  describe('dropdowns', () => {
    it('filters by repository', async () => {
      const { onChange } = setup();

      await userEvent.selectOptions(screen.getByLabelText('Repository'), 'acme/blog');

      expect(onChange).toHaveBeenCalledWith({ repo: 'acme/blog' });
    });

    it('lists every repository the user can see', () => {
      setup();

      const options = [...screen.getByLabelText('Repository').querySelectorAll('option')];

      expect(options.map((option) => option.textContent)).toEqual([
        'All repositories',
        'acme/shop',
        'acme/blog',
      ]);
    });

    it('keeps a repository from the address bar selectable even if it is not in the list', () => {
      setup({ page: 1, repo: 'someone/else' });

      expect(screen.getByLabelText<HTMLSelectElement>('Repository').value).toBe('someone/else');
    });

    it('filters by risk, and clears the filter with "Any risk"', async () => {
      const { onChange } = setup({ page: 1, risk: 'high' });

      await userEvent.selectOptions(screen.getByLabelText('Risk'), 'medium');
      await userEvent.selectOptions(screen.getByLabelText('Risk'), 'Any risk');

      expect(onChange).toHaveBeenNthCalledWith(1, { risk: 'medium' });
      expect(onChange).toHaveBeenNthCalledWith(2, { risk: undefined });
    });

    it('filters by status using the names people see', async () => {
      const { onChange } = setup();
      const options = [...screen.getByLabelText('Status').querySelectorAll('option')];

      await userEvent.selectOptions(screen.getByLabelText('Status'), 'Reviewing');

      expect(options.map((option) => option.textContent)).toEqual([
        'Any status',
        'Queued',
        'Reviewing',
        'Reviewed',
        'Failed',
        'Skipped',
      ]);
      expect(onChange).toHaveBeenCalledWith({ status: 'processing' });
    });

    it('shows the filters that are already set', () => {
      setup({ page: 1, repo: 'acme/blog', risk: 'low', status: 'failed' });

      expect(screen.getByLabelText<HTMLSelectElement>('Repository').value).toBe('acme/blog');
      expect(screen.getByLabelText<HTMLSelectElement>('Risk').value).toBe('low');
      expect(screen.getByLabelText<HTMLSelectElement>('Status').value).toBe('failed');
    });
  });

  describe('search', () => {
    it('waits for a pause in typing, then filters once', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ delay: null });
      const { onChange } = setup();

      await user.type(screen.getByLabelText('Search'), 'rate');
      expect(onChange).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(300));

      expect(onChange).toHaveBeenCalledOnce();
      expect(onChange).toHaveBeenCalledWith({ search: 'rate' });
    });

    it('trims the text, and treats blank text as no search', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ delay: null });
      const { onChange } = setup({ page: 1, search: 'old' });

      await user.clear(screen.getByLabelText('Search'));
      await user.type(screen.getByLabelText('Search'), '   ');
      await act(() => vi.advanceTimersByTimeAsync(300));

      expect(onChange).toHaveBeenLastCalledWith({ search: undefined });
    });

    it('starts with the search already in the address', () => {
      setup({ page: 1, search: 'login' });

      expect(screen.getByLabelText<HTMLInputElement>('Search').value).toBe('login');
    });

    it('does not filter after the page has been closed', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ delay: null });
      const onChange = vi.fn();
      const { unmount } = render(
        <FiltersBar filters={{ page: 1 }} repos={REPOS} onChange={onChange} onClear={vi.fn()} />,
      );

      await user.type(screen.getByLabelText('Search'), 'x');
      unmount();
      await act(() => vi.advanceTimersByTimeAsync(1_000));

      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe('clear filters', () => {
    it('is not offered when nothing is filtered', () => {
      setup();

      expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
    });

    it('is offered, and works, when a filter is on', async () => {
      const { onClear } = setup({ page: 1, risk: 'high' });

      await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

      expect(onClear).toHaveBeenCalledOnce();
    });

    it('empties the search box too', async () => {
      setup({ page: 1, search: 'login' });

      await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

      expect(screen.getByLabelText<HTMLInputElement>('Search').value).toBe('');
    });
  });
});
