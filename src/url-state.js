// Keeps the list view (search, sort, page) in the URL so a refresh or a shared link restores it.
// Defaults are omitted to keep URLs short: /?q=acme&sort=arr&dir=desc&page=3

export const SORT_KEYS = ['name', 'arr', 'createdAt', 'health', 'owner'];

/** Parses and validates a query string. Anything unexpected falls back to the default. */
export function parseUrlState(search) {
  const params = new URLSearchParams(search);
  const page = Number.parseInt(params.get('page'), 10);
  const sort = params.get('sort');
  return {
    query: (params.get('q') ?? '').trim(),
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    sort: SORT_KEYS.includes(sort) ? sort : 'name',
    dir: params.get('dir') === 'desc' ? 'desc' : 'asc',
  };
}

/** Builds a query string ('' or '?...') containing only non-default values. */
export function toSearchString({ query, page, sort, dir }) {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (sort !== 'name') params.set('sort', sort);
  if (dir !== 'asc') params.set('dir', dir);
  if (page > 1) params.set('page', String(page));
  const s = params.toString();
  return s ? `?${s}` : '';
}
