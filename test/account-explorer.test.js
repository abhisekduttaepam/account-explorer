import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

// The component talks to ./api.js (mock API + simulated latency). Replace it so tests control timing.
vi.mock('../src/api.js', () => ({ fetchAccounts: vi.fn(), fetchAccountDetail: vi.fn() }));

import { fetchAccounts, fetchAccountDetail } from '../src/api.js';
import { SEARCH_DEBOUNCE_MS } from '../src/account-explorer.js';
import { RETRY_BASE_DELAY_MS, CACHE_TTL_MS } from '../src/config.js';
import { accountsCache } from '../src/cache.js';
import { statsStore } from '../src/request-stats.js';
import '../src/account-detail-panel.js';

const account = (n, extra = {}) => ({
  id: `ACC-${n}`,
  name: `Account ${n}`,
  arr: 1000 * n,
  createdAt: '2025-01-15T10:30:00.000Z',
  health: 'green',
  owner: `Owner ${n}`,
  notes: '',
  ...extra,
});

/** A fetchAccounts stand-in whose promise we resolve by hand, and which honours AbortSignal. */
function deferredFetch() {
  const calls = [];
  fetchAccounts.mockImplementation((params) => {
    return new Promise((resolve, reject) => {
      const call = { params, resolve, reject };
      calls.push(call);
      params.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
  });
  return calls;
}

// Drains pending promise chains (fetch -> retry wrapper -> state) under fake timers, then waits for the render.
const flush = async (el) => {
  await vi.advanceTimersByTimeAsync(0);
  await el.updateComplete;
};

async function mount() {
  const el = document.createElement('account-explorer');
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const rowNames = (el) => [...el.shadowRoot.querySelectorAll('tbody tr.row .row-open')].map((b) => b.textContent.trim());

describe('account-explorer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    accountsCache.clear();
    statsStore.reset();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
    vi.useRealTimers();
  });

  it('shows skeleton rows while loading, then the data', async () => {
    const calls = deferredFetch();
    const el = await mount();
    expect(el.shadowRoot.querySelectorAll('.skeleton-cell').length).toBeGreaterThan(0);

    calls[0].resolve({ total: 2, rows: [account(1), account(2, { owner: null })] });
    await flush(el);

    expect(rowNames(el)).toEqual(['Account 1', 'Account 2']);
    expect(el.shadowRoot.textContent).toContain('Unassigned');
    expect(el.shadowRoot.querySelectorAll('.skeleton-cell').length).toBe(0);
  });

  it('automatically retries a 503 and recovers without the user doing anything', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].reject(new Error('503 Service Unavailable'));
    await flush(el);

    expect(el.shadowRoot.querySelector('[role="status"]').textContent).toContain('Retrying (attempt 2 of 3)');
    expect(calls).toHaveLength(1); // waiting for the backoff

    await vi.advanceTimersByTimeAsync(RETRY_BASE_DELAY_MS);
    expect(calls).toHaveLength(2);
    calls[1].resolve({ total: 1, rows: [account(1)] });
    await flush(el);

    expect(rowNames(el)).toEqual(['Account 1']);
    expect(el.shadowRoot.querySelector('[role="alert"]')).toBeNull();
    expect(el.shadowRoot.querySelector('.health')).toBeNull(); // health readout is hidden for now
  });

  it('after the retries run out, shows a friendly error (no raw "503 Service Unavailable") and manual retry works', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].reject(new Error('503 Service Unavailable'));
    await flush(el);
    await vi.advanceTimersByTimeAsync(RETRY_BASE_DELAY_MS);
    calls[1].reject(new Error('503 Service Unavailable'));
    await flush(el);
    await vi.advanceTimersByTimeAsync(RETRY_BASE_DELAY_MS * 2);
    calls[2].reject(new Error('503 Service Unavailable'));
    await flush(el);

    const alert = el.shadowRoot.querySelector('[role="alert"]');
    expect(alert.textContent).toContain("We couldn't load your accounts");
    expect(alert.textContent).toContain('We tried 3 times');
    expect(alert.textContent).toContain('Error code: 503');
    expect(alert.textContent).not.toContain('Service Unavailable');

    alert.querySelector('button').click(); // manual retry starts a fresh cycle
    await flush(el);
    expect(calls).toHaveLength(4);
    calls[3].resolve({ total: 1, rows: [account(1)] });
    await flush(el);
    expect(rowNames(el)).toEqual(['Account 1']);
  });

  it('cleans up when removed from the page: aborts the in-flight request and drops a pending search', async () => {
    const calls = deferredFetch();
    const el = await mount();
    expect(calls).toHaveLength(1);
    const { signal } = calls[0].params;
    expect(signal.aborted).toBe(false);

    const input = el.shadowRoot.querySelector('#search');
    input.value = 'acme';
    input.dispatchEvent(new Event('input'));
    el.remove();
    expect(signal.aborted).toBe(true);

    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS * 2);
    expect(calls).toHaveLength(1); // the debounced search never fired
  });

  it('shows an empty state when a search matches nothing', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 1, rows: [account(1)] });
    await flush(el);

    const input = el.shadowRoot.querySelector('input[type="search"]');
    input.value = 'zzz';
    input.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    await el.updateComplete;
    calls[1].resolve({ total: 0, rows: [] });
    await flush(el);

    expect(el.shadowRoot.textContent).toContain('No accounts match');
  });

  it('keeps the UI correct when the user types quickly: a stale response can never win', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 1, rows: [account(1)] });
    await flush(el);

    const input = el.shadowRoot.querySelector('input[type="search"]');
    const type = (value) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    type('a');
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS); // request for "a" starts
    expect(calls[1].params.search).toBe('a');

    type('ab'); // user keeps typing: the "a" request must be aborted right away
    expect(calls[1].params.signal.aborted).toBe(true);
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    expect(calls[2].params.search).toBe('ab');

    // The slow, stale response arrives late and must be ignored.
    calls[1].resolve({ total: 1, rows: [account(99)] });
    calls[2].resolve({ total: 1, rows: [account(2)] });
    await flush(el);

    expect(rowNames(el)).toEqual(['Account 2']);
  });

  it('debounces: only one request for a burst of keystrokes', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 0, rows: [] });
    await flush(el);

    const input = el.shadowRoot.querySelector('input[type="search"]');
    for (const v of ['a', 'ac', 'acc']) {
      input.value = v;
      input.dispatchEvent(new Event('input'));
      vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS / 3);
    }
    expect(calls).toHaveLength(1);
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    expect(calls).toHaveLength(2);
    expect(calls[1].params.search).toBe('acc');
  });

  it('sorts on header click, toggles direction, and resets to page 1', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 50, rows: [account(1)] });
    await flush(el);

    el.shadowRoot.querySelector('nav button:last-child').click(); // go to page 2
    await el.updateComplete;
    expect(calls[1].params.page).toBe(2);
    calls[1].resolve({ total: 50, rows: [account(11)] });
    await flush(el);

    const arrHeader = [...el.shadowRoot.querySelectorAll('th button')].find((b) => b.textContent.includes('ARR'));
    arrHeader.click();
    expect(calls[2].params).toMatchObject({ sort: 'arr', dir: 'asc', page: 1 });
    calls[2].resolve({ total: 50, rows: [account(1)] });
    await flush(el);
    expect(arrHeader.closest('th').getAttribute('aria-sort')).toBe('ascending');

    arrHeader.click();
    expect(calls[3].params).toMatchObject({ sort: 'arr', dir: 'desc' });
  });

  it('opens the detail panel on row click and closes it on the close event', async () => {
    const calls = deferredFetch();
    fetchAccountDetail.mockResolvedValue({ ...account(1), contacts: [], openCases: 3 });
    const el = await mount();
    calls[0].resolve({ total: 1, rows: [account(1)] });
    await flush(el);

    el.shadowRoot.querySelector('tr.row').click();
    await el.updateComplete;
    const panel = el.shadowRoot.querySelector('account-detail-panel');
    expect(panel.getAttribute('account-id')).toBe('ACC-1');

    panel.dispatchEvent(new CustomEvent('close'));
    await el.updateComplete;
    expect(el.shadowRoot.querySelector('account-detail-panel')).toBeNull();
  });

  it('makes the header and the list inert while the panel is open, and restores them on close', async () => {
    const calls = deferredFetch();
    fetchAccountDetail.mockResolvedValue({ ...account(1), contacts: [], openCases: 3 });
    const el = await mount();
    calls[0].resolve({ total: 1, rows: [account(1)] });
    await flush(el);
    const header = el.shadowRoot.querySelector('header.app-header');
    const list = () => el.shadowRoot.querySelector('.list > div');
    expect(header.hasAttribute('inert')).toBe(false);

    el.shadowRoot.querySelector('tr.row').click();
    await el.updateComplete;
    expect(header.hasAttribute('inert')).toBe(true);
    expect(list().hasAttribute('inert')).toBe(true);
    // The dialog itself must stay reachable: it is not inside anything inert.
    expect(el.shadowRoot.querySelector('account-detail-panel').closest('[inert]')).toBeNull();

    el.shadowRoot.querySelector('account-detail-panel').dispatchEvent(new CustomEvent('close'));
    await el.updateComplete;
    expect(header.hasAttribute('inert')).toBe(false);
    expect(list().hasAttribute('inert')).toBe(false);
  });

  it('drops the open panel when Back leaves the accounts route, and does not reopen it on return', async () => {
    const calls = deferredFetch();
    fetchAccountDetail.mockResolvedValue({ ...account(1), contacts: [], openCases: 3 });
    const el = await mount();
    calls[0].resolve({ total: 1, rows: [account(1)] });
    await flush(el);
    el.shadowRoot.querySelector('tr.row').click();
    await el.updateComplete;
    expect(el.shadowRoot.querySelector('account-detail-panel')).not.toBeNull();

    window.history.pushState(null, '', '/health');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await el.updateComplete;
    expect(el.shadowRoot.querySelector('account-detail-panel')).toBeNull();
    expect(el.shadowRoot.querySelector('[inert]')).toBeNull();
    expect(el.shadowRoot.querySelector('health-page')).not.toBeNull();

    // Coming back to the list must not reopen the old panel (a stale selection would).
    window.history.pushState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await flush(el);
    expect(el.shadowRoot.querySelector('account-detail-panel')).toBeNull();
    expect(el.shadowRoot.querySelector('header.app-header').hasAttribute('inert')).toBe(false);
    expect(el.shadowRoot.querySelector('.list > div').hasAttribute('inert')).toBe(false);
  });
});

describe('account-explorer caching and request counters', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    accountsCache.clear();
    statsStore.reset();
  });
  afterEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
    vi.useRealTimers();
  });

  const goToPage = async (el, label, calls, result) => {
    [...el.shadowRoot.querySelectorAll('nav button')].find((b) => b.textContent.includes(label)).click();
    if (result) calls.at(-1).resolve(result);
    await flush(el);
  };

  it('serves a page you have already seen from the cache: instantly, with no request', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 50, rows: [account(1)] });
    await flush(el);
    await goToPage(el, 'Next', calls, null);
    calls[1].resolve({ total: 50, rows: [account(11)] });
    await flush(el);
    expect(calls).toHaveLength(2);

    await goToPage(el, 'Prev', calls, null); // page 1 again
    expect(calls).toHaveLength(2); // no new request
    expect(rowNames(el)).toEqual(['Account 1']);
    expect(el.shadowRoot.querySelector('table').getAttribute('aria-busy')).toBe('false');
    expect(statsStore.get()).toMatchObject({ cacheHits: 1, cacheMisses: 2, requests: 2 });
  });

  it('refetches once a cached page is older than the TTL', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 50, rows: [account(1)] });
    await flush(el);
    await goToPage(el, 'Next', calls, null);
    calls[1].resolve({ total: 50, rows: [account(11)] });
    await flush(el);

    await vi.advanceTimersByTimeAsync(CACHE_TTL_MS + 1);
    await goToPage(el, 'Prev', calls, null);
    expect(calls).toHaveLength(3); // page 1 expired, so it went back to the network
  });

  it('never caches a failure: Retry goes back to the network', async () => {
    const calls = deferredFetch();
    const el = await mount();
    for (let i = 0; i < 3; i++) {
      calls[i].reject(new Error('503 Service Unavailable'));
      await flush(el);
      await vi.advanceTimersByTimeAsync(RETRY_BASE_DELAY_MS * 2 ** i);
    }
    expect(el.shadowRoot.querySelector('[role="alert"]')).not.toBeNull();
    expect(accountsCache.size).toBe(0);

    el.shadowRoot.querySelector('[role="alert"] button').click();
    await flush(el);
    expect(calls).toHaveLength(4);
  });

  it('counts requests, failures, retries and cache lookups for the /health page', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].reject(new Error('503 Service Unavailable'));
    await flush(el);
    await vi.advanceTimersByTimeAsync(RETRY_BASE_DELAY_MS);
    calls[1].resolve({ total: 1, rows: [account(1)] });
    await flush(el);

    expect(statsStore.get()).toEqual({ requests: 2, failures: 1, retries: 1, cacheHits: 0, cacheMisses: 1 });
  });
});

describe('account-explorer freshness', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    accountsCache.clear();
    statsStore.reset();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
    delete document.visibilityState; // drop the stub from setVisibility; falls back to the real getter
    vi.useRealTimers();
  });

  const updatedText = (el) => el.shadowRoot.querySelector('.updated').textContent.trim();
  const refreshButton = (el) => el.shadowRoot.querySelector('button.refresh');
  const refreshBusy = (el) => refreshButton(el).getAttribute('aria-disabled') === 'true';
  const setVisibility = (state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('shows how old the data is and keeps the label up to date', async () => {
    const calls = deferredFetch();
    const el = await mount();
    expect(updatedText(el)).toBe('');
    calls[0].resolve({ total: 1, rows: [account(1)] });
    await flush(el);
    expect(updatedText(el)).toBe('Updated just now');

    await vi.advanceTimersByTimeAsync(40_000);
    await el.updateComplete;
    expect(updatedText(el)).toBe('Updated 40 s ago');
  });

  it('Refresh skips the cache and fetches the current page again', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 1, rows: [account(1)] });
    await flush(el);
    expect(refreshBusy(el)).toBe(false);

    refreshButton(el).click();
    await flush(el);
    expect(calls).toHaveLength(2); // a fresh request, not a cache hit
    expect(refreshBusy(el)).toBe(true); // busy while loading
    expect(refreshButton(el).disabled).toBe(false); // but never truly disabled, so keyboard focus is not lost

    calls[1].resolve({ total: 1, rows: [account(1, { arr: 999 })] });
    await flush(el);
    expect(refreshBusy(el)).toBe(false);
    expect(updatedText(el)).toBe('Updated just now');
  });

  it('Refresh only drops the page on screen; other cached pages stay', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 50, rows: [account(1)] });
    await flush(el);
    el.shadowRoot.querySelectorAll('nav button')[1].click(); // Next -> page 2
    await flush(el);
    calls[1].resolve({ total: 50, rows: [account(11)] });
    await flush(el);
    expect(accountsCache.size).toBe(2);

    refreshButton(el).click(); // refresh page 2
    await flush(el);
    expect(calls).toHaveLength(3);
    expect(accountsCache.size).toBe(1); // page 2 dropped, page 1 kept
    calls[2].resolve({ total: 50, rows: [account(11, { arr: 5 })] });
    await flush(el);
    expect(accountsCache.size).toBe(2);

    el.shadowRoot.querySelectorAll('nav button')[0].click(); // Previous -> page 1, still cached
    await flush(el);
    expect(calls).toHaveLength(3); // no request: page 1 survived the refresh
    expect(rowNames(el)).toEqual(['Account 1']);
  });

  it('Refresh that fails shows the error state, and Refresh recovers', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 1, rows: [account(1)] });
    await flush(el);

    refreshButton(el).click();
    await flush(el);
    for (let i = 1; i <= 3; i++) {
      calls[i].reject(new Error('503 Service Unavailable'));
      await flush(el);
      await vi.advanceTimersByTimeAsync(RETRY_BASE_DELAY_MS * 2 ** (i - 1));
    }
    expect(el.shadowRoot.querySelector('[role="alert"]')).not.toBeNull();
    expect(updatedText(el)).toBe(''); // no "Updated" claim while showing an error
    expect(accountsCache.size).toBe(0); // the refreshed page was dropped and the failure not cached
    expect(refreshBusy(el)).toBe(false);

    refreshButton(el).click(); // Refresh also works from the error state
    await flush(el);
    calls.at(-1).resolve({ total: 1, rows: [account(1)] });
    await flush(el);
    expect(el.shadowRoot.querySelector('[role="alert"]')).toBeNull();
    expect(rowNames(el)).toEqual(['Account 1']);
  });

  it('ignores a Refresh click while a load is already running', async () => {
    const calls = deferredFetch();
    const el = await mount(); // first load still in flight
    refreshButton(el).click();
    await flush(el);
    expect(calls).toHaveLength(1);
  });

  it('refetches when the tab becomes visible after the cache has expired', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 1, rows: [account(1)] });
    await flush(el);

    setVisibility('visible');
    await flush(el);
    expect(calls).toHaveLength(1); // still fresh: nothing to do

    await vi.advanceTimersByTimeAsync(CACHE_TTL_MS + 1);
    setVisibility('hidden');
    await flush(el);
    expect(calls).toHaveLength(1); // hidden tabs never fetch

    setVisibility('visible');
    await flush(el);
    expect(calls).toHaveLength(2);
  });

  it('does not refetch on return while loading, in the error state, or off the accounts route', async () => {
    const calls = deferredFetch();
    const el = await mount();
    // 1. still loading the first page
    setVisibility('visible');
    await flush(el);
    expect(calls).toHaveLength(1);

    // 2. error state (retries exhausted)
    for (let i = 0; i < 3; i++) {
      calls[i].reject(new Error('503 Service Unavailable'));
      await flush(el);
      await vi.advanceTimersByTimeAsync(RETRY_BASE_DELAY_MS * 2 ** i);
    }
    expect(el.shadowRoot.querySelector('[role="alert"]')).not.toBeNull();
    const afterErrors = calls.length;
    setVisibility('visible');
    await flush(el);
    expect(calls).toHaveLength(afterErrors);

    // 3. on /health, even with an expired cache
    el.shadowRoot.querySelector('[role="alert"] button').click();
    await flush(el);
    calls.at(-1).resolve({ total: 1, rows: [account(1)] });
    await flush(el);
    el.shadowRoot.querySelector('a[href="/health"]').click();
    await flush(el);
    const onHealth = calls.length;
    await vi.advanceTimersByTimeAsync(CACHE_TTL_MS + 1);
    setVisibility('visible');
    await flush(el);
    expect(calls).toHaveLength(onHealth);
  });

  it('stops listening and ticking once removed from the page', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 1, rows: [account(1)] });
    await flush(el);
    el.remove();
    await vi.advanceTimersByTimeAsync(CACHE_TTL_MS + 1);
    setVisibility('visible');
    await flush(el);
    expect(calls).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('account-explorer URL state', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    accountsCache.clear();
    statsStore.reset();
    window.history.replaceState(null, '', '/');
  });
  afterEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
    vi.useRealTimers();
  });

  it('restores search, sort and page from the URL on load', async () => {
    window.history.replaceState(null, '', '/?q=acme&sort=arr&dir=desc&page=3');
    const calls = deferredFetch();
    const el = await mount();
    expect(calls[0].params).toMatchObject({ search: 'acme', sort: 'arr', dir: 'desc', page: 3 });
    expect(el.shadowRoot.querySelector('input[type="search"]').value).toBe('acme');
  });

  it('ignores invalid URL values and falls back to defaults', async () => {
    window.history.replaceState(null, '', '/?sort=hacker&dir=sideways&page=-4');
    const calls = deferredFetch();
    await mount();
    expect(calls[0].params).toMatchObject({ search: '', sort: 'name', dir: 'asc', page: 1 });
  });

  it('writes sort and page changes to the URL and restores them on Back', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 50, rows: [account(1)] });
    await flush(el);

    el.shadowRoot.querySelector('nav button:last-child').click(); // page 2
    expect(window.location.search).toBe('?page=2');
    calls[1].resolve({ total: 50, rows: [account(11)] });
    await flush(el);

    [...el.shadowRoot.querySelectorAll('th button')].find((b) => b.textContent.includes('ARR')).click();
    expect(window.location.search).toBe('?sort=arr'); // sort change resets to page 1
    calls[2].resolve({ total: 50, rows: [account(1)] });
    await flush(el);

    // Simulate the browser's Back button: URL returns to the previous entry, then `popstate` fires.
    window.history.replaceState(null, '', '/?page=2');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await el.updateComplete;
    // Page 2 (default sort) was loaded earlier, so Back shows it from the cache without a request.
    expect(calls).toHaveLength(3);
    expect(rowNames(el)).toEqual(['Account 11']);
    expect(el.shadowRoot.querySelector('select, [aria-busy="true"]')).toBeNull();
  });

  it('puts the debounced search in the URL (and drops defaults)', async () => {
    const calls = deferredFetch();
    const el = await mount();
    calls[0].resolve({ total: 1, rows: [account(1)] });
    await flush(el);

    const input = el.shadowRoot.querySelector('input[type="search"]');
    input.value = 'acme corp';
    input.dispatchEvent(new Event('input'));
    expect(window.location.search).toBe(''); // not before the debounce fires
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    expect(window.location.search).toBe('?q=acme+corp');
  });
});

describe('account-detail-panel', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    document.body.innerHTML = '';
  });

  async function mountPanel() {
    const el = document.createElement('account-detail-panel');
    el.setAttribute('account-id', 'ACC-42');
    document.body.appendChild(el);
    await el.updateComplete;
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;
    return el;
  }

  it('renders notes as text, never as HTML (XSS)', async () => {
    fetchAccountDetail.mockResolvedValue({
      ...account(42, { notes: '<img src=x onerror=alert("xss")>' }),
      contacts: [],
      openCases: 0,
    });
    const el = await mountPanel();
    expect(el.shadowRoot.querySelector('img')).toBeNull();
    expect(el.shadowRoot.textContent).toContain('<img src=x onerror=alert("xss")>');
  });

  it('emits `close` on Escape and on the close button', async () => {
    fetchAccountDetail.mockResolvedValue({ ...account(42), contacts: [], openCases: 0 });
    const el = await mountPanel();
    const onClose = vi.fn();
    el.addEventListener('close', onClose);

    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    el.shadowRoot.querySelector('.close').click();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('moves focus into the dialog and keeps Tab / Shift+Tab inside it', async () => {
    fetchAccountDetail.mockResolvedValue({ ...account(42), contacts: [], openCases: 0 });
    const el = await mountPanel();
    const close = el.shadowRoot.querySelector('.close');
    expect(el.shadowRoot.activeElement).toBe(close);

    const tab = (shiftKey) => {
      const ev = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      return ev;
    };
    // Close is both the first and the last focusable element, so focus must never leave it.
    expect(tab(false).defaultPrevented).toBe(true);
    expect(el.shadowRoot.activeElement).toBe(close);
    expect(tab(true).defaultPrevented).toBe(true);
    expect(el.shadowRoot.activeElement).toBe(close);
  });
});

describe('account-detail-panel error and retry paths', () => {
  const detail = () => ({ ...account(42), contacts: [], openCases: 3 });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  async function mountPanel() {
    const el = document.createElement('account-detail-panel');
    el.setAttribute('account-id', 'ACC-42');
    document.body.appendChild(el);
    await el.updateComplete;
    await vi.advanceTimersByTimeAsync(0);
    await el.updateComplete;
    return el;
  }
  const flush = async (el, ms = 0) => {
    await vi.advanceTimersByTimeAsync(ms);
    await el.updateComplete;
  };

  it('shows the 404 hint, hides the raw message, and does not retry a client error', async () => {
    fetchAccountDetail.mockRejectedValue(new Error('404 Not Found'));
    const el = await mountPanel();
    await flush(el, RETRY_BASE_DELAY_MS * 4); // long enough for any retry to have fired

    const alert = el.shadowRoot.querySelector('[role="alert"]');
    expect(alert.textContent).toContain("We couldn't load this account");
    expect(alert.textContent).toContain('It may have been removed or moved.');
    expect(alert.textContent).toContain('Error code: 404');
    expect(alert.textContent).not.toContain('Not Found');
    expect(fetchAccountDetail).toHaveBeenCalledTimes(1);
  });

  it('retries a 503 automatically and recovers without user action', async () => {
    fetchAccountDetail.mockRejectedValueOnce(new Error('503 Service Unavailable')).mockResolvedValue(detail());
    const el = await mountPanel();
    expect(fetchAccountDetail).toHaveBeenCalledTimes(1);
    expect(el.shadowRoot.querySelector('[role="alert"]')).toBeNull();

    await flush(el, RETRY_BASE_DELAY_MS);
    expect(fetchAccountDetail).toHaveBeenCalledTimes(2);
    expect(el.shadowRoot.querySelector('[role="alert"]')).toBeNull();
    expect(el.shadowRoot.textContent).toContain('Account 42');
    expect(el.shadowRoot.textContent).toContain('Open cases');
  });

  it('after the retries run out shows a friendly error, and the Retry button starts a fresh cycle', async () => {
    fetchAccountDetail.mockRejectedValue(new Error('503 Service Unavailable'));
    const el = await mountPanel();
    await flush(el, RETRY_BASE_DELAY_MS);
    await flush(el, RETRY_BASE_DELAY_MS * 2);
    expect(fetchAccountDetail).toHaveBeenCalledTimes(3);

    const alert = el.shadowRoot.querySelector('[role="alert"]');
    expect(alert.textContent).toContain('We tried 3 times');
    expect(alert.textContent).toContain('Error code: 503');
    expect(alert.textContent).not.toContain('Service Unavailable');

    fetchAccountDetail.mockReset().mockResolvedValue(detail());
    alert.querySelector('button').click();
    await flush(el);
    expect(fetchAccountDetail).toHaveBeenCalledTimes(1);
    expect(el.shadowRoot.querySelector('[role="alert"]')).toBeNull();
    expect(el.shadowRoot.textContent).toContain('Account 42');
    // The Retry button is gone, so focus must not be lost to <body>.
    expect(el.shadowRoot.activeElement).toBe(el.shadowRoot.querySelector('.close'));
  });
  it('says it is retrying while the backoff wait is in progress', async () => {
    fetchAccountDetail.mockRejectedValueOnce(new Error('503 Service Unavailable')).mockResolvedValue(detail());
    const el = await mountPanel();

    const status = el.shadowRoot.querySelector('[role="status"]');
    expect(status.textContent).toContain('Having trouble connecting. Retrying (attempt 2 of 3)');
    expect(el.shadowRoot.querySelector('[role="alert"]')).toBeNull();

    await flush(el, RETRY_BASE_DELAY_MS);
    expect(el.shadowRoot.querySelector('[role="status"]')).toBeNull();
    expect(el.shadowRoot.textContent).toContain('Account 42');
  });

  it('wraps Tab and Shift+Tab between Close and Retry in the error state', async () => {
    fetchAccountDetail.mockRejectedValue(new Error('404 Not Found'));
    const el = await mountPanel();
    const close = el.shadowRoot.querySelector('.close');
    const retry = el.shadowRoot.querySelector('[role="alert"] button');
    expect(retry).not.toBeNull();

    const press = (shiftKey) => {
      const ev = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      return ev;
    };

    close.focus();
    expect(press(true).defaultPrevented).toBe(true); // Shift+Tab on the first element wraps to the last
    expect(el.shadowRoot.activeElement).toBe(retry);

    expect(press(false).defaultPrevented).toBe(true); // Tab on the last element wraps to the first
    expect(el.shadowRoot.activeElement).toBe(close);

    expect(press(false).defaultPrevented).toBe(false); // Tab in the middle is left to the browser
  });
});
