'use client';

// The search box and dropdowns above the review list.
import { useEffect, useRef, useState } from 'react';
import { type Filters, hasActiveFilters, RISKS, STATUSES } from '@/lib/filters';
import { STATUS_LABELS } from '@/lib/format';
import type { Repo, ReviewStatus, Risk } from '@/lib/types';
import styles from './Filters.module.css';

// Waiting for a pause in typing avoids a request per keystroke.
const SEARCH_DEBOUNCE_MS = 300;
const MAX_SEARCH_LENGTH = 100;

interface Props {
  filters: Filters;
  repos: Repo[];
  onChange: (patch: Partial<Filters>) => void;
  onClear: () => void;
}

interface Option {
  value: string;
  label: string;
}

function Select({
  label,
  value,
  options,
  onChange,
  wide = false,
}: {
  label: string;
  wide?: boolean;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
}) {
  return (
    <label className={`${styles.field} ${wide ? styles.wide : ''}`}>
      <span className={styles.label}>{label}</span>
      <select
        className={styles.control}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

// Uncontrolled on purpose: the box keeps what is typed, and the filter only
// follows after the pause. A new `key` from the parent resets it.
function SearchBox({ initial, onCommit }: { initial: string; onCommit: (text: string) => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );

  return (
    <label className={`${styles.field} ${styles.wide}`}>
      <span className={styles.label}>Search</span>
      <input
        className={styles.control}
        type="search"
        defaultValue={initial}
        maxLength={MAX_SEARCH_LENGTH}
        placeholder="Title, author or repository"
        onChange={(event) => {
          const text = event.target.value.trim();
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            onCommit(text);
          }, SEARCH_DEBOUNCE_MS);
        }}
      />
    </label>
  );
}

export function FiltersBar({ filters, repos, onChange, onClear }: Props) {
  const [searchKey, setSearchKey] = useState(0);

  // A repository named in the URL by hand may not be one the user can see;
  // keep it selectable so the control does not claim something else is chosen.
  const repoOptions: Option[] = [
    { value: '', label: 'All repositories' },
    ...repos.map((repo) => ({ value: repo.fullName, label: repo.fullName })),
  ];
  if (filters.repo && !repoOptions.some((option) => option.value === filters.repo)) {
    repoOptions.push({ value: filters.repo, label: filters.repo });
  }

  return (
    <form
      className={styles.bar}
      role="search"
      aria-label="Filter reviews"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <SearchBox
        key={searchKey}
        // The box only reads this when it is created. After "Clear filters" the
        // URL has not caught up yet at that moment, so it must start empty
        // instead of taking the search that is about to be removed.
        initial={searchKey === 0 ? (filters.search ?? '') : ''}
        onCommit={(search) => {
          onChange({ search: search || undefined });
        }}
      />
      <Select
        wide
        label="Repository"
        value={filters.repo ?? ''}
        options={repoOptions}
        onChange={(repo) => {
          onChange({ repo: repo || undefined });
        }}
      />
      <Select
        label="Risk"
        value={filters.risk ?? ''}
        options={[
          { value: '', label: 'Any risk' },
          ...RISKS.map((risk) => ({
            value: risk,
            label: `${risk[0]?.toUpperCase()}${risk.slice(1)}`,
          })),
        ]}
        onChange={(risk) => {
          onChange({ risk: RISKS.find((candidate): candidate is Risk => candidate === risk) });
        }}
      />
      <Select
        label="Status"
        value={filters.status ?? ''}
        options={[
          { value: '', label: 'Any status' },
          ...STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] })),
        ]}
        onChange={(status) => {
          onChange({
            status: STATUSES.find((candidate): candidate is ReviewStatus => candidate === status),
          });
        }}
      />
      {hasActiveFilters(filters) && (
        <div className={`${styles.actions} ${styles.wide}`}>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setSearchKey((key) => key + 1);
              onClear();
            }}
          >
            Clear filters
          </button>
        </div>
      )}
    </form>
  );
}
