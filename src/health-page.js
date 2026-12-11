import { LitElement, html, css } from 'lit';
import { badgeStyles, buttonStyles } from './shared-styles.js';
import { accountsCache } from './cache.js';
import { CACHE_TTL_MS, CACHE_MAX_ENTRIES } from './config.js';
import { statsStore, failureRate, cacheHitRate, healthLevel } from './request-stats.js';

const percent = (rate) => `${(rate * 100).toFixed(1)}%`;

/** The /health route: live request, failure, retry and cache counters for this page load. */
export class HealthPage extends LitElement {
  static properties = {
    _stats: { state: true },
    _cacheMessage: { state: true },
  };

  static styles = [
    badgeStyles,
    buttonStyles,
    css`
      :host {
        display: block;
        font-family: var(--rx-font-family);
        color: var(--rx-color-text);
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
      .note {
        margin: var(--rx-space-xs) 0 0;
        color: var(--rx-color-text-secondary);
      }
      .summary {
        display: flex;
        align-items: center;
        gap: var(--rx-space-md);
        margin-bottom: var(--rx-space-md);
        padding: var(--rx-space-md) var(--rx-space-lg);
        background: var(--rx-color-background);
        border: 1px solid var(--rx-color-border-subtle);
        border-radius: var(--rx-radius-lg);
        box-shadow: var(--rx-shadow-md);
        font-weight: 500;
      }
      .summary .badge {
        font-size: var(--rx-font-size-md);
        padding: 4px 14px;
      }
      dl {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
        gap: var(--rx-space-md);
        margin: 0 0 var(--rx-space-lg);
      }
      .stat {
        padding: var(--rx-space-lg);
        background: var(--rx-color-background);
        border: 1px solid var(--rx-color-border-subtle);
        border-radius: var(--rx-radius-lg);
        box-shadow: var(--rx-shadow-md);
      }
      .stat.accent {
        background: var(--rx-color-brand-soft);
        border-color: var(--rx-color-brand-soft);
      }
      dt {
        color: var(--rx-color-text-secondary);
        font-size: var(--rx-font-size-sm);
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.06em;
      }
      dd {
        margin: var(--rx-space-sm) 0 0;
        font-size: 32px;
        font-weight: 700;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
      }
      .stat.accent dd {
        color: var(--rx-color-brand-strong);
      }
      .actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--rx-space-sm);
      }
      .cache-note {
        margin: var(--rx-space-sm) 0 0;
        color: var(--rx-color-text-secondary);
        font-size: var(--rx-font-size-sm);
      }
    `,
  ];

  constructor() {
    super();
    this._stats = statsStore.get();
    this._cacheMessage = '';
  }

  /** Drops every cached page, so the next visit to the list loads fresh data from the server. */
  _clearCache() {
    const dropped = accountsCache.size;
    accountsCache.clear();
    this._cacheMessage = `Cache cleared (${dropped} ${dropped === 1 ? 'page' : 'pages'} removed). The next visit loads fresh data.`;
  }

  connectedCallback() {
    super.connectedCallback();
    this._unsubscribe = statsStore.subscribe((stats) => {
      this._stats = stats;
    });
    this._stats = statsStore.get(); // pick up anything recorded before we subscribed
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._unsubscribe?.();
  }

  render() {
    const s = this._stats;
    const rate = failureRate(s);
    const { level, label } = healthLevel(rate);
    return html`<div class="shell">
      <div class="page-head">
        <h1>Request health</h1>
        <p class="note">
          Counted since this page was loaded. Only real network attempts count as requests; cache hits and cancelled
          requests do not.
        </p>
      </div>
      <div class="summary" role="status" aria-live="polite">
        <span class="badge ${level}">${label}</span>
        <span>Failure rate ${percent(rate)}</span>
      </div>
      <dl>
        <div class="stat"><dt>Requests</dt><dd class="requests">${s.requests}</dd></div>
        <div class="stat"><dt>Failures</dt><dd class="failures">${s.failures}</dd></div>
        <div class="stat"><dt>Retries</dt><dd class="retries">${s.retries}</dd></div>
        <div class="stat"><dt>Cache hits</dt><dd class="cache-hits">${s.cacheHits}</dd></div>
        <div class="stat"><dt>Cache misses</dt><dd class="cache-misses">${s.cacheMisses}</dd></div>
        <div class="stat accent"><dt>Cache hit rate</dt><dd class="cache-hit-rate">${percent(cacheHitRate(s))}</dd></div>
      </dl>
      <div class="actions">
        <button class="btn reset-counters" type="button" @click=${() => statsStore.reset()}>Reset counters</button>
        <button class="btn primary clear-cache" type="button" @click=${this._clearCache}>Clear cache</button>
      </div>
      <p class="cache-note">
        Pages are cached for up to ${CACHE_TTL_MS / 1000} s (at most ${CACHE_MAX_ENTRIES} pages). Clear the cache if you
        need to see the latest numbers right away.
      </p>
      <p class="cache-note cache-message" role="status" aria-live="polite">${this._cacheMessage}</p>
    </div>`;
  }
}

customElements.define('health-page', HealthPage);
