// The dashboard's filters, kept in the URL so a filtered view can be bookmarked
// or shared, and survives a refresh.
import type { ReviewStatus, Risk } from './types';

export const RISKS: readonly Risk[] = ['low', 'medium', 'high'];
export const STATUSES: readonly ReviewStatus[] = [
  'queued',
  'processing',
  'completed',
  'failed',
  'skipped',
];

export const PAGE_SIZE = 20;
const MAX_SEARCH_LENGTH = 100;
// GitHub's owner/name format; the API rejects anything else.
const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;

export interface Filters {
  repo?: string;
  risk?: Risk;
  status?: ReviewStatus;
  search?: string;
  page: number;
}

interface ParamSource {
  get(name: string): string | null;
}

function oneOf<T extends string>(allowed: readonly T[], value: string | null): T | undefined {
  return allowed.find((candidate) => candidate === value);
}

// Anything in the URL could have been typed by hand, so unknown values are
// dropped instead of being passed on to the API.
export function parseFilters(params: ParamSource): Filters {
  const repo = params.get('repo');
  const search = params.get('search')?.trim().slice(0, MAX_SEARCH_LENGTH);
  const page = Number(params.get('page'));
  const risk = oneOf(RISKS, params.get('risk'));
  const status = oneOf(STATUSES, params.get('status'));

  return {
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    ...(repo && REPO_PATTERN.test(repo) && { repo }),
    ...(risk && { risk }),
    ...(status && { status }),
    ...(search && { search }),
  };
}

function searchParamsOf(filters: Filters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.repo) params.set('repo', filters.repo);
  if (filters.risk) params.set('risk', filters.risk);
  if (filters.status) params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);
  if (filters.page > 1) params.set('page', String(filters.page));
  return params;
}

// The query string for the page's own URL: empty when nothing is filtered.
export function toQueryString(filters: Filters): string {
  const query = searchParamsOf(filters).toString();
  return query ? `?${query}` : '';
}

// The query string for the API's review list, which always has a page size.
export function toReviewsQuery(filters: Filters): string {
  const params = searchParamsOf(filters);
  params.set('limit', String(PAGE_SIZE));
  return `?${params.toString()}`;
}

// The stat cards follow the repository filter and nothing else: risk, status
// and search narrow the list, not the totals.
export function toStatsQuery(filters: Filters): string {
  return filters.repo ? `?repo=${encodeURIComponent(filters.repo)}` : '';
}

export function hasActiveFilters(filters: Filters): boolean {
  return Boolean(filters.repo ?? filters.risk ?? filters.status ?? filters.search);
}
