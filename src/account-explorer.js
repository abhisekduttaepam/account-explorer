import { LitElement, html, css } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { fetchAccounts } from './api.js';
import { formatCurrency, formatDateTime, HEALTH_LABEL } from './format.js';
import { buttonStyles, badgeStyles } from './shared-styles.js';
import { parseUrlState, toSearchString } from './url-state.js';
import { withRetry } from './retry.js';
import { describeError } from './errors.js';
import { MAX_RETRIES, RETRY_BASE_DELAY_MS } from './config.js';
import { statsStore } from './request-stats.js';
import { accountsCache, cacheKey } from './cache.js';
import './account-detail-panel.js';
import './health-page.js';

// Routes: this element is the app's entry point (index.html), so it also decides between the list and /health.
const normalizePath = (path) => (path.length > 1 ? path.replace(/\/+$/, '') : path);
const TITLES = { '/': 'Account Explorer', '/health': 'Health · Account Explorer' };

export const PAGE_SIZE = 10;
export const SEARCH_DEBOUNCE_MS = 300;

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
      h1 {
        margin: 0 0 var(--rx-space-md);
        font-size: var(--rx-font-size-lg);
      }
      .toolbar {
        display: flex;
        align-items: center;
        gap: var(--rx-space-md);
        margin-bottom: var(--rx-space-md);
      }
      input[type='search'] {
        box-sizing: border-box;
        width: min(360px, 100%);
        padding: var(--rx-space-sm) var(--rx-space-md);
        border: 1px solid var(--rx-color-border);
        border-radius: var(--rx-radius);
        font: inherit;
      }
      input[type='search']:focus-visible {
        outline: 2px solid var(--rx-color-focus);
        outline-offset: 1px;
      }
      .status {
        color: var(--rx-color-text-secondary);
        font-size: var(--rx-font-size-sm);
      }
      .table-wrap {
        overflow-x: auto;
        border: 1px solid var(--rx-color-border);
        border-radius: var(--rx-radius);
        background: var(--rx-color-background);
      }
      table {
        width: 100%;
        border-collapse: collapse;
      }
      th,
      td {
        padding: var(--rx-space-sm) var(--rx-space-md);
        border-bottom: 1px solid var(--rx-color-border);
        text-align: left;
        white-space: nowrap;
      }
      th.num,
      td.num {
        text-align: right;
      }
      th {
        background: var(--rx-color-background-secondary);
        font-size: var(--rx-font-size-sm);
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--rx-color-text-secondary);
      }
      th button {
        display: inline-flex;
        align-items: center;
        gap: var(--rx-space-xs);
        padding: 0;
        border: 0;
        background: none;
        font: inherit;
        text-transform: inherit;
        letter-spacing: inherit;
        color: inherit;
        font-weight: 600;
      }
      th[aria-sort='ascending'] button,
      th[aria-sort='descending'] button {
        color: var(--rx-color-text);
      }
      tbody tr:last-child td {
        border-bottom: 0;
      }
      tbody tr.row {
        cursor: pointer;
      }
      tbody tr.row:hover {
        background: var(--rx-color-background-secondary);
      }
      .row-open {
        padding: 0;
        border: 0;
        background: none;
        font-weight: 600;
        color: var(--rx-color-focus);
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
        background: linear-gradient(90deg, var(--rx-color-background-secondary) 25%, var(--rx-color-border) 50%, var(--rx-color-background-secondary) 75%);
        background-size: 200% 100%;
        animation: shimmer 1.2s linear infinite;
      }
      @keyframes shimmer {
        to {
          background-position: -200% 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .skeleton-cell {
          animation: none;
        }
      }
      .message {
        padding: var(--rx-space-lg);
        text-align: center;
      }
      .message.error {
        color: var(--rx-color-red);
      }
      .message button {
        margin-top: var(--rx-space-sm);
      }
      .error-title {
        display: block;
        font-size: var(--rx-font-size-md);
      }
      .error-hint {
        margin: var(--rx-space-xs) 0 0;
        color: var(--rx-color-text);
      }
      .error-code {
        margin: var(--rx-space-xs) 0 0;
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
      .main-nav {
        display: flex;
        gap: var(--rx-space-md);
        margin-bottom: var(--rx-space-md);
      }
      .main-nav a {
        padding: var(--rx-space-xs) 0;
        color: var(--rx-color-text-secondary);
        text-decoration: none;
        border-bottom: 2px solid transparent;
      }
      .main-nav a:focus-visible {
        outline: 2px solid var(--rx-color-focus);
        outline-offset: 2px;
      }
      .main-nav a[aria-current='page'] {
        color: var(--rx-color-text);
        border-bottom-color: var(--rx-color-focus);
      }
      .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
        white-space: nowrap;
      }
    `,
  ];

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
    this._controller = null;
    this._debounceTimer = null;
    this._route = normalizePath(window.location.pathname);
    this._onPopState = () => {
      const route = normalizePath(window.location.pathname);
      if (route !== this._route) this._enterRoute(route);
      else if (route === '/') this._restoreFromUrl();
    };
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('popstate', this._onPopState);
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

  /**
   * Always cancels the previous request, so only the latest one can ever update the UI.
   * A fresh cached page is shown immediately without touching the network.
   */
  async _load() {
    this._controller?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    this._controller = controller;
    const params = {
      search: this._query,
      page: this._page,
      pageSize: PAGE_SIZE,
      sort: this._sort,
      dir: this._dir,
    };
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
      <nav class="main-nav" aria-label="Main">
        <a href="/" aria-current=${this._route === '/' ? 'page' : 'false'}>Accounts</a>
        <a href="/health" aria-current=${this._route === '/health' ? 'page' : 'false'}>Health</a>
      </nav>
      ${this._renderRoute()}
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
        <h1>Account Explorer</h1>
        <div class="toolbar">
          <label class="sr-only" for="search">Search accounts by name</label>
          <input
            id="search"
            type="search"
            placeholder="Search by name…"
            .value=${this._search}
            @input=${this._onSearchInput}
          />
          <span class="status" role="status" aria-live="polite">${this._statusText()}</span>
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
          <strong class="error-title">${this._errorInfo.title}</strong>
          <p class="error-hint">${this._errorInfo.hint}</p>
          ${this._errorInfo.code ? html`<p class="error-code">Error code: ${this._errorInfo.code}</p>` : ''}
          <button class="btn" type="button" @click=${() => this._load()}>Retry</button>
        </div>
      </div>`;
    }
    if (this._status === 'success' && this._rows.length === 0) {
      return html`<div class="table-wrap">
        <div class="message">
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
