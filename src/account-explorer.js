import { LitElement, html, css } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { fetchAccounts } from './api.js';
import { formatCurrency, formatDateTime, formatAgo, HEALTH_LABEL } from './format.js';
import { buttonStyles, badgeStyles } from './shared-styles.js';
import { parseUrlState, toSearchString } from './url-state.js';
import { withRetry } from './retry.js';
import { describeError } from './errors.js';
import { MAX_RETRIES, RETRY_BASE_DELAY_MS, CACHE_TTL_MS } from './config.js';
import { statsStore } from './request-stats.js';
import { accountsCache, cacheKey } from './cache.js';
import './account-detail-panel.js';
import './health-page.js';

// Routes: this element is the app's entry point (index.html), so it also decides between the list and /health.
const normalizePath = (path) => (path.length > 1 ? path.replace(/\/+$/, '') : path);
const TITLES = { '/': 'Account Explorer', '/health': 'Health · Account Explorer' };

export const PAGE_SIZE = 10;
export const SEARCH_DEBOUNCE_MS = 300;
export const FRESHNESS_TICK_MS = 10_000; // how often the "Updated … ago" label re-renders

const COLUMNS = [
  { key: 'name', label: 'Name' },
  { key: 'arr', label: 'ARR', numeric: true },
  { key: 'health', label: 'Health' },
  { key: 'owner', label: 'Owner' },
  { key: 'createdAt', label: 'Created' },
];

export class AccountExplorer extends LitElement {
  static properties = {
    _rows: { state: true },
    _total: { state: true },
    _status: { state: true }, // 'loading' | 'success' | 'error'
    _errorInfo: { state: true }, // { title, hint, code } for the error panel
    _retryAttempt: { state: true }, // 0, or the attempt number currently being retried
    _search: { state: true }, // what is typed in the box
    _query: { state: true }, // debounced value actually sent to the API
    _page: { state: true },
    _sort: { state: true },
    _dir: { state: true },
    _selectedId: { state: true },
    _updatedAt: { state: true }, // when the rows on screen were fetched (ms since epoch)
    _now: { state: true }, // clock for the "Updated … ago" label
    _route: { state: true }, // '/' (the list), '/health', or anything else (not found)
  };

  static styles = [
    buttonStyles,
    badgeStyles,
    css`
      :host {
        display: block;
        font-family: var(--rx-font-family);
        color: var(--rx-color-text);
      }
      /* App header: logo + main navigation */
      .app-header {
        position: sticky;
        top: 0;
        z-index: 1;
        background: var(--rx-color-background);
        border-bottom: 1px solid var(--rx-color-border-subtle);
        box-shadow: var(--rx-shadow-sm);
      }
      .app-header-inner,
      .content {
        max-width: 1280px;
        margin: 0 auto;
        padding-inline: var(--rx-space-lg);
      }
      .app-header-inner {
        display: flex;
        align-items: center;
        gap: var(--rx-space-lg);
        min-height: 64px;
      }
      .brand {
        display: flex;
        align-items: center;
        gap: 10px;
        font-weight: 700;
        font-size: var(--rx-font-size-lg);
        letter-spacing: -0.01em;
        color: var(--rx-color-text);
        text-decoration: none;
      }
      .logo {
        display: grid;
        place-items: center;
        width: 34px;
        height: 34px;
        border-radius: 10px;
        background: var(--rx-color-brand-gradient);
        color: var(--rx-color-background);
        box-shadow: var(--rx-shadow-md);
      }
      .logo svg {
        width: 20px;
        height: 20px;
      }
      .main-nav {
        display: flex;
        gap: var(--rx-space-xs);
        align-self: stretch;
        margin-left: var(--rx-space-md);
      }
      .main-nav a {
        display: flex;
        align-items: center;
        padding: 0 var(--rx-space-md);
        color: var(--rx-color-text-secondary);
        font-weight: 500;
        text-decoration: none;
        border-bottom: 2px solid transparent;
        transition: color var(--rx-transition), background var(--rx-transition);
      }
      .main-nav a:hover {
        color: var(--rx-color-text);
        background: var(--rx-color-background-secondary);
      }
      .main-nav a:focus-visible {
        outline: 2px solid var(--rx-color-focus);
        outline-offset: -2px;
      }
      .main-nav a[aria-current='page'] {
        color: var(--rx-color-brand);
        border-bottom-color: var(--rx-color-brand);
      }
      .user {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-left: auto;
        font-weight: 500;
      }
      .avatar {
        display: grid;
        place-items: center;
        width: 34px;
        height: 34px;
        border-radius: 50%;
        background: var(--rx-color-brand-soft);
        color: var(--rx-color-brand-strong);
        font-weight: 700;
      }
      @media (max-width: 640px) {
        .user {
          display: none;
        }
        .refresh-label {
          display: none;
        }
        /* 44 x 44 px touch target (icon-only on small screens). */
        .refresh {
          min-width: 44px;
          min-height: 44px;
          justify-content: center;
        }
        .app-header-inner {
          gap: var(--rx-space-md);
        }
      }
      .content {
        padding-block: var(--rx-space-lg);
      }
      .page-head {
        margin-bottom: var(--rx-space-lg);
      }
      h1 {
        margin: 0;
        font-size: 24px;
        font-weight: 700;
        letter-spacing: -0.02em;
      }
      .subtitle {
        margin: var(--rx-space-xs) 0 0;
        color: var(--rx-color-text-secondary);
      }
      .toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--rx-space-md);
        margin-bottom: var(--rx-space-md);
      }
      .search {
        position: relative;
        width: min(420px, 100%);
      }
      .search svg {
        position: absolute;
        left: 14px;
        top: 50%;
        width: 18px;
        height: 18px;
        transform: translateY(-50%);
        color: var(--rx-color-text-secondary);
        pointer-events: none;
      }
      input[type='search'] {
        box-sizing: border-box;
        width: 100%;
        padding: 11px var(--rx-space-md) 11px 42px;
        border: 1px solid var(--rx-color-border);
        border-radius: 999px;
        background: var(--rx-color-background);
        box-shadow: var(--rx-shadow-sm);
        font: inherit;
        transition: border-color var(--rx-transition), box-shadow var(--rx-transition);
      }
      input[type='search']::placeholder {
        color: var(--rx-color-text-secondary);
      }
      input[type='search']:hover {
        border-color: var(--rx-color-text-secondary);
      }
      input[type='search']:focus-visible {
        outline: none;
        border-color: var(--rx-color-brand);
        box-shadow: var(--rx-focus-ring);
      }
      .status {
        color: var(--rx-color-text-secondary);
        font-size: var(--rx-font-size-sm);
      }
      .toolbar .status {
        padding: 4px 10px;
        border-radius: 999px;
        background: var(--rx-color-brand-soft);
        color: var(--rx-color-brand-strong);
        font-weight: 600;
        white-space: nowrap;
      }
      .toolbar .status:empty {
        display: none;
      }
      .updated {
        color: var(--rx-color-text-secondary);
        font-size: var(--rx-font-size-sm);
        white-space: nowrap;
      }
      .refresh {
        display: inline-flex;
        align-items: center;
        gap: var(--rx-space-sm);
        margin-left: auto;
        border-radius: 999px;
      }
      /* aria-disabled, not disabled: a disabled button drops keyboard focus the moment a refresh starts. */
      .refresh[aria-disabled='true'],
      .refresh[aria-disabled='true']:hover {
        background: var(--rx-color-background);
        border-color: var(--rx-color-border);
        color: inherit;
        cursor: progress;
        opacity: 0.6;
      }
      .refresh svg {
        width: 16px;
        height: 16px;
      }
      .refresh.spinning svg {
        animation: spin 0.9s linear infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
      .table-wrap {
        overflow-x: auto;
        border: 1px solid var(--rx-color-border-subtle);
        border-radius: var(--rx-radius-lg);
        background: var(--rx-color-background);
        box-shadow: var(--rx-shadow-md);
      }
      table {
        width: 100%;
        border-collapse: collapse;
      }
      th,
      td {
        padding: 14px var(--rx-space-lg);
        border-bottom: 1px solid var(--rx-color-border-subtle);
        text-align: left;
        white-space: nowrap;
      }
      th.num,
      td.num {
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      th {
        padding-block: 12px;
        background: var(--rx-color-background-secondary);
        font-size: var(--rx-font-size-sm);
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--rx-color-text-secondary);
      }
      th button {
        display: inline-flex;
        align-items: center;
        gap: var(--rx-space-xs);
        padding: 2px 0;
        border: 0;
        background: none;
        font: inherit;
        text-transform: inherit;
        letter-spacing: inherit;
        color: inherit;
        font-weight: 600;
        transition: color var(--rx-transition);
      }
      th button:hover {
        color: var(--rx-color-brand);
      }
      th button span {
        font-size: 10px;
        opacity: 0.6;
      }
      th[aria-sort='ascending'] button,
      th[aria-sort='descending'] button {
        color: var(--rx-color-brand);
      }
      th[aria-sort='ascending'] button span,
      th[aria-sort='descending'] button span {
        opacity: 1;
      }
      tbody tr:last-child td {
        border-bottom: 0;
      }
      tbody tr.row {
        cursor: pointer;
        transition: background var(--rx-transition);
      }
      tbody tr.row:hover {
        background: var(--rx-color-row-hover);
      }
      .row-open {
        padding: 0;
        border: 0;
        background: none;
        font-weight: 600;
        color: var(--rx-color-text);
      }
      tbody tr.row:hover .row-open {
        color: var(--rx-color-brand);
        text-decoration: underline;
      }
      .muted {
        color: var(--rx-color-text-secondary);
      }
      table.reloading tbody {
        opacity: 0.45;
        pointer-events: none;
      }
      .skeleton-cell {
        display: block;
        height: 14px;
        border-radius: var(--rx-radius);
        background: linear-gradient(90deg, var(--rx-color-background-secondary) 25%, var(--rx-color-border-subtle) 50%, var(--rx-color-background-secondary) 75%);
        background-size: 200% 100%;
        animation: shimmer 1.2s linear infinite;
      }
      @keyframes shimmer {
        to {
          background-position: -200% 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .skeleton-cell,
        .refresh.spinning svg {
          animation: none;
        }
        * {
          transition: none !important;
        }
      }
      .message {
        padding: var(--rx-space-lg);
        text-align: center;
      }
      .message.empty {
        padding-block: 48px;
        color: var(--rx-color-text-secondary);
      }
      /* Error state: a friendly card instead of a bare red line */
      .message.error {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding-block: 48px;
      }
      .error-icon {
        display: grid;
        place-items: center;
        width: 56px;
        height: 56px;
        margin-bottom: var(--rx-space-md);
        border-radius: 50%;
        background: var(--rx-color-red-soft);
        color: var(--rx-color-red);
      }
      .error-icon svg {
        width: 28px;
        height: 28px;
      }
      .message button {
        margin-top: var(--rx-space-md);
      }
      .error-title {
        display: block;
        font-size: var(--rx-font-size-lg);
        color: var(--rx-color-text);
      }
      .error-hint {
        max-width: 420px;
        margin: var(--rx-space-xs) 0 0;
        color: var(--rx-color-text-secondary);
      }
      .error-code {
        margin: var(--rx-space-sm) 0 0;
        padding: 2px 10px;
        border-radius: 999px;
        background: var(--rx-color-background-secondary);
        font-size: var(--rx-font-size-sm);
        color: var(--rx-color-text-secondary);
      }
      .pagination {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--rx-space-md);
        margin-top: var(--rx-space-md);
      }
      .pagination .controls {
        display: flex;
        align-items: center;
        gap: var(--rx-space-sm);
      }
      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
        white-space: nowrap;
      }
    `,  ];

  constructor() {
    super();
    this._rows = [];
    this._total = 0;
    this._status = 'loading';
    this._errorInfo = null;
    this._retryAttempt = 0;
    // Initial view state comes from the URL (validated), so refresh / shared links restore it.
    const url = parseUrlState(window.location.search);
    this._search = url.query;
    this._query = url.query;
    this._page = url.page;
    this._sort = url.sort;
    this._dir = url.dir;
    this._selectedId = null;
    this._updatedAt = null;
    this._now = Date.now();
    this._controller = null;
    this._debounceTimer = null;
    this._route = normalizePath(window.location.pathname);
    this._onVisibility = () => {
      // A tab left in the background can hold data older than the cache allows: refresh it when the manager returns.
      if (document.visibilityState !== 'visible' || this._route !== '/' || this._status !== 'success') return;
      this._now = Date.now();
      if (this._now - this._updatedAt >= CACHE_TTL_MS) this._load();
    };
    this._onPopState = () => {
      const route = normalizePath(window.location.pathname);
      if (route !== this._route) this._enterRoute(route);
      else if (route === '/') this._restoreFromUrl();
    };
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('popstate', this._onPopState);
    document.addEventListener('visibilitychange', this._onVisibility);
    this._tick = setInterval(() => {
      this._now = Date.now();
    }, FRESHNESS_TICK_MS);
    document.title = TITLES[this._route] ?? 'Not found · Account Explorer';
    if (this._route === '/') this._load();
  }

  /** Switches page. Leaving the list cancels its request and pending search; entering it re-applies the URL. */
  _enterRoute(route) {
    if (this._route === '/') {
      clearTimeout(this._debounceTimer);
      this._controller?.abort();
      this._selectedId = null;
    }
    this._route = route;
    document.title = TITLES[route] ?? 'Not found · Account Explorer';
    if (route === '/') this._restoreFromUrl();
  }

  /** Plain left-clicks on in-app links navigate without a page load, so the request counters survive. */
  _onNavClick(e) {
    const link = e.target.closest?.('a[href]');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const url = new URL(link.href, window.location.href);
    const route = normalizePath(url.pathname);
    if (url.origin !== window.location.origin || !(route in TITLES)) return;
    e.preventDefault();
    if (route === this._route) return;
    window.history.pushState(null, '', url.pathname + url.search);
    this._enterRoute(route);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('popstate', this._onPopState);
    document.removeEventListener('visibilitychange', this._onVisibility);
    clearInterval(this._tick);
    clearTimeout(this._debounceTimer);
    this._controller?.abort();
  }

  /** Writes the current view to the URL. `replace` avoids adding a history entry. */
  _syncUrl({ replace = false } = {}) {
    const { pathname, search, hash } = window.location;
    const next = toSearchString({ query: this._query, page: this._page, sort: this._sort, dir: this._dir });
    if (next === search) return;
    window.history[replace ? 'replaceState' : 'pushState'](null, '', `${pathname}${next}${hash}`);
  }

  /** Browser Back / Forward: re-apply the URL's state and reload. */
  _restoreFromUrl() {
    const url = parseUrlState(window.location.search);
    clearTimeout(this._debounceTimer);
    this._query = url.query;
    this._search = url.query;
    this._page = url.page;
    this._sort = url.sort;
    this._dir = url.dir;
    this._load();
  }

  get _totalPages() {
    return Math.max(1, Math.ceil(this._total / PAGE_SIZE));
  }

  _params() {
    return { search: this._query, page: this._page, pageSize: PAGE_SIZE, sort: this._sort, dir: this._dir };
  }

  /** Throws away the cached copy of the page on screen and fetches it again. */
  _refresh() {
    if (this._status === 'loading') return;
    accountsCache.delete(cacheKey(this._params()));
    this._load();
  }

  /**
   * Always cancels the previous request, so only the latest one can ever update the UI.
   * A fresh cached page is shown immediately without touching the network.
   */
  async _load() {
    this._controller?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    this._controller = controller;
    const params = this._params();
    const key = cacheKey(params);
    let result = accountsCache.get(key);
    if (result) {
      statsStore.cacheHit();
    } else {
      statsStore.cacheMiss();
      this._status = 'loading';
      this._retryAttempt = 0;
      try {
        result = await withRetry(() => this._attempt(params, signal), {
          retries: MAX_RETRIES,
          baseDelayMs: RETRY_BASE_DELAY_MS,
          signal,
          onRetry: ({ attempt }) => {
            if (signal.aborted) return;
            statsStore.retry();
            this._retryAttempt = attempt;
          },
        });
      } catch (err) {
        if (signal.aborted || err?.name === 'AbortError') return;
        this._errorInfo = describeError(err, { what: 'your accounts' });
        this._retryAttempt = 0;
        this._status = 'error';
        return; // failures are never cached, so Retry always goes back to the network
      }
      if (signal.aborted) return;
      accountsCache.set(key, result);
    }
    const { total, rows } = result;
    const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (this._page > lastPage) {
      // e.g. the result set shrank while we were on a later page
      this._page = lastPage;
      this._syncUrl({ replace: true });
      return this._load();
    }
    this._total = total;
    this._rows = rows;
    this._now = Date.now();
    this._updatedAt = accountsCache.storedAt(key) ?? this._now;
    this._retryAttempt = 0;
    this._status = 'success';
  }

  /** One network attempt; records it in the request counters (aborted requests are not failures). */
  async _attempt(params, signal) {
    try {
      const result = await fetchAccounts({ ...params, signal });
      if (!signal.aborted) statsStore.attempt(true);
      return result;
    } catch (err) {
      if (!signal.aborted && err?.name !== 'AbortError') statsStore.attempt(false);
      throw err;
    }
  }

  _onSearchInput(e) {
    this._search = e.target.value;
    // Abort immediately: whatever is in flight is about to be stale.
    this._controller?.abort();
    clearTimeout(this._debounceTimer);
    this._debounceTimer = setTimeout(() => {
      this._query = this._search.trim();
      this._page = 1;
      this._syncUrl({ replace: true }); // typing shouldn't flood the history
      this._load();
    }, SEARCH_DEBOUNCE_MS);
  }

  _onSort(key) {
    if (this._sort === key) {
      this._dir = this._dir === 'asc' ? 'desc' : 'asc';
    } else {
      this._sort = key;
      this._dir = 'asc';
    }
    this._page = 1;
    this._syncUrl();
    this._load();
  }

  _goToPage(page) {
    this._page = Math.min(Math.max(1, page), this._totalPages);
    this._syncUrl();
    this._load();
  }

  _ariaSort(key) {
    if (this._sort !== key) return 'none';
    return this._dir === 'asc' ? 'ascending' : 'descending';
  }

  _openDetail(id) {
    this._selectedId = id;
  }

  async _closeDetail() {
    const id = this._selectedId;
    this._selectedId = null;
    await this.updateComplete;
    // Return focus to the row that opened the panel.
    this.shadowRoot.querySelector(`tr[data-id="${id}"] .row-open`)?.focus();
  }

  render() {
    // Single root element: keeps every dynamic part inside an element (happy-dom mis-parses root-level markers).
    return html`<div class="shell" @click=${this._onNavClick}>
      <header class="app-header" ?inert=${this._route === '/' && this._selectedId !== null}>
        <div class="app-header-inner">
          <a class="brand" href="/" aria-label="Account Explorer home">
            <span class="logo" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
              </svg>
            </span>
          </a>
          <nav class="main-nav" aria-label="Main">
            <a href="/" aria-current=${this._route === '/' ? 'page' : 'false'}>Accounts</a>
            <a href="/health" aria-current=${this._route === '/health' ? 'page' : 'false'}>Health</a>
          </nav>
          <div class="user">
            <span class="greeting">Hello, John!</span>
            <span class="avatar" aria-hidden="true">J</span>
          </div>
        </div>
      </header>
      <main class="content">${this._renderRoute()}</main>
    </div>`;
  }

  _renderRoute() {
    if (this._route === '/health') return html`<health-page></health-page>`;
    if (this._route !== '/') return html`<p>Page not found. <a href="/">Back to accounts</a></p>`;
    return this._renderList();
  }

  _renderList() {
    const panelOpen = this._selectedId !== null;
    return html`<div class="list">
      <div ?inert=${panelOpen}>
        <div class="page-head">
          <h1>Account Explorer</h1>
          <p class="subtitle">Browse, search and review the health of your accounts.</p>
        </div>
        <div class="toolbar">
          <label class="sr-only" for="search">Search accounts by name</label>
          <div class="search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              id="search"
              type="search"
              placeholder="Search by name…"
              .value=${this._search}
              @input=${this._onSearchInput}
            />
          </div>
          <span class="status" role="status" aria-live="polite">${this._statusText()}</span>
          <span class="updated">${this._updatedText()}</span>
          <button
            class="btn refresh ${this._status === 'loading' ? 'spinning' : ''}"
            type="button"
            aria-label="Refresh accounts"
            aria-disabled=${this._status === 'loading' ? 'true' : 'false'}
            @click=${this._refresh}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.6-6.4" />
              <path d="M21 4v5h-5" />
            </svg>
            <span class="refresh-label">Refresh</span>
          </button>
        </div>
        ${this._renderBody()} ${this._renderPagination()}
      </div>
      ${panelOpen
        ? html`<account-detail-panel
            account-id=${this._selectedId}
            @close=${this._closeDetail}
          ></account-detail-panel>`
        : ''}
    </div>`;
  }

  /** "Updated 40 s ago": how old the rows on screen are. Empty until the first successful load. */
  _updatedText() {
    if (this._status !== 'success' || this._updatedAt === null) return '';
    return `Updated ${formatAgo(this._now - this._updatedAt)}`;
  }

  _statusText() {
    if (this._status === 'loading') {
      return this._retryAttempt > 1
        ? `Having trouble connecting. Retrying (attempt ${this._retryAttempt} of ${MAX_RETRIES + 1})…`
        : 'Loading…';
    }
    if (this._status === 'error') return '';
    return `${this._total.toLocaleString()} ${this._total === 1 ? 'account' : 'accounts'}`;
  }

  _renderBody() {
    if (this._status === 'error') {
      return html`<div class="table-wrap">
        <div class="message error" role="alert">
          <span class="error-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 9v4M12 17h.01" />
              <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
            </svg>
          </span>
          <strong class="error-title">${this._errorInfo.title}</strong>
          <p class="error-hint">${this._errorInfo.hint}</p>
          ${this._errorInfo.code ? html`<p class="error-code">Error code: ${this._errorInfo.code}</p>` : ''}
          <button class="btn primary" type="button" @click=${() => this._load()}>Retry</button>
        </div>
      </div>`;
    }
    if (this._status === 'success' && this._rows.length === 0) {
      return html`<div class="table-wrap">
        <div class="message empty">
          ${this._query ? html`No accounts match “${this._query}”.` : 'No accounts to show.'}
        </div>
      </div>`;
    }

    const loading = this._status === 'loading';
    const firstLoad = loading && this._rows.length === 0;
    return html`
      <div class="table-wrap">
        <table class=${loading && !firstLoad ? 'reloading' : ''} aria-busy=${loading ? 'true' : 'false'}>
          <caption class="sr-only">Accounts</caption>
          <thead>
            <tr>
              ${COLUMNS.map(
                (col) => html`<th scope="col" class=${col.numeric ? 'num' : ''} aria-sort=${this._ariaSort(col.key)}>
                  <button type="button" @click=${() => this._onSort(col.key)}>
                    ${col.label}
                    <span aria-hidden="true">${this._sort === col.key ? (this._dir === 'asc' ? '▲' : '▼') : '↕'}</span>
                  </button>
                </th>`,
              )}
            </tr>
          </thead>
          <tbody>
            ${firstLoad ? this._renderSkeleton() : this._renderRows()}
          </tbody>
        </table>
      </div>
    `;
  }

  _renderSkeleton() {
    return Array.from(
      { length: PAGE_SIZE },
      () => html`<tr aria-hidden="true">
        ${COLUMNS.map(() => html`<td><span class="skeleton-cell"></span></td>`)}
      </tr>`,
    );
  }

  _renderRows() {
    return repeat(
      this._rows,
      (a) => a.id,
      (a) => html`<tr class="row" data-id=${a.id} @click=${() => this._openDetail(a.id)}>
        <td><button class="row-open" type="button">${a.name}</button></td>
        <td class="num">${formatCurrency(a.arr)}</td>
        <td><span class="badge ${a.health}">${HEALTH_LABEL[a.health] ?? a.health}</span></td>
        <td>${a.owner ?? html`<span class="muted">Unassigned</span>`}</td>
        <td>${formatDateTime(a.createdAt)}</td>
      </tr>`,
    );
  }

  _renderPagination() {
    const firstLoad = this._status === 'loading' && this._rows.length === 0;
    if (firstLoad || this._status === 'error' || (this._status === 'success' && this._total === 0)) return '';
    const pages = this._totalPages;
    return html`<nav class="pagination" aria-label="Pagination">
      <span class="status">Page ${this._page} of ${pages}</span>
      <div class="controls">
        <button class="btn" type="button" ?disabled=${this._page <= 1} @click=${() => this._goToPage(this._page - 1)}>
          Previous
        </button>
        <button class="btn" type="button" ?disabled=${this._page >= pages} @click=${() => this._goToPage(this._page + 1)}>
          Next
        </button>
      </div>
    </nav>`;
  }
}

customElements.define('account-explorer', AccountExplorer);
