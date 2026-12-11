import { LitElement, html, css, nothing } from 'lit';
import { fetchAccountDetail } from './api.js';
import { withRetry } from './retry.js';
import { describeError } from './errors.js';
import { MAX_RETRIES, RETRY_BASE_DELAY_MS } from './config.js';
import { formatCurrency, formatDateTime, HEALTH_LABEL } from './format.js';
import { buttonStyles, badgeStyles } from './shared-styles.js';

/** First visible character of a name (safe for emoji, blanks and non-strings). */
function initial(name) {
  return (Array.from(String(name ?? '').trim())[0] ?? '?').toUpperCase();
}

/**
 * Side panel with account details.
 * Emits a `close` event (Escape, close button or backdrop click); the parent decides to remove it.
 */
export class AccountDetailPanel extends LitElement {
  static properties = {
    accountId: { type: String, attribute: 'account-id' },
    _status: { state: true },
    _detail: { state: true },
    _errorInfo: { state: true },
    _retryAttempt: { state: true },
  };

  static styles = [
    buttonStyles,
    badgeStyles,
    css`
      :host {
        position: fixed;
        inset: 0;
        z-index: 10;
        font-family: var(--rx-font-family);
        color: var(--rx-color-text);
      }
      .backdrop {
        position: absolute;
        inset: 0;
        background: var(--rx-color-backdrop);
        backdrop-filter: blur(2px);
        animation: fade-in 200ms ease;
      }
      .panel {
        position: absolute;
        top: 0;
        right: 0;
        bottom: 0;
        width: min(440px, 100%);
        box-sizing: border-box;
        padding: 0 var(--rx-space-lg) var(--rx-space-lg);
        overflow-y: auto;
        background: var(--rx-color-background);
        border-radius: var(--rx-radius-lg) 0 0 var(--rx-radius-lg);
        box-shadow: var(--rx-shadow-lg);
        animation: slide-in 220ms ease;
      }
      header {
        position: sticky;
        top: 0;
        z-index: 1;
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--rx-space-md);
        margin: 0 calc(-1 * var(--rx-space-lg));
        padding: var(--rx-space-lg) var(--rx-space-lg) var(--rx-space-md);
        background: var(--rx-color-background);
        border-bottom: 1px solid var(--rx-color-border-subtle);
      }
      .eyebrow {
        display: block;
        margin-bottom: var(--rx-space-xs);
        font-size: var(--rx-font-size-sm);
        font-weight: 600;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--rx-color-brand);
      }
      .title { min-width: 0; overflow-wrap: anywhere; }
      h2 {
        margin: 0;
        font-size: 22px;
        letter-spacing: -0.01em;
      }
      .close {
        flex: none;
        width: 36px;
        height: 36px;
        padding: 0;
        border-radius: 50%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .close svg { width: 16px; height: 16px; }
      .body { padding-top: var(--rx-space-md); }
      h3 {
        margin: var(--rx-space-lg) 0 var(--rx-space-sm);
        font-size: var(--rx-font-size-sm);
        font-weight: 600;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--rx-color-text-secondary);
      }
      dl {
        display: grid;
        grid-template-columns: max-content 1fr;
        gap: 0;
        margin: 0;
        border: 1px solid var(--rx-color-border-subtle);
        border-radius: var(--rx-radius-lg);
        box-shadow: var(--rx-shadow-sm);
        overflow: hidden;
      }
      dt, dd {
        padding: 12px var(--rx-space-md);
        border-bottom: 1px solid var(--rx-color-border-subtle);
      }
      dt:nth-last-of-type(1), dd:nth-last-of-type(1) { border-bottom: 0; }
      dt {
        padding-right: var(--rx-space-lg);
        color: var(--rx-color-text-secondary);
        background: var(--rx-color-background-secondary);
      }
      dd { margin: 0; overflow-wrap: anywhere; font-weight: 500; }
      .notes {
        margin: 0;
        padding: var(--rx-space-md);
        border-radius: var(--rx-radius-lg);
        background: var(--rx-color-brand-soft);
        line-height: 1.5;
        overflow-wrap: anywhere;
      }
      ul {
        display: grid;
        gap: var(--rx-space-sm);
        margin: 0;
        padding: 0;
        list-style: none;
      }
      li {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px var(--rx-space-md);
        border: 1px solid var(--rx-color-border-subtle);
        border-radius: var(--rx-radius-lg);
        box-shadow: var(--rx-shadow-sm);
        transition: border-color var(--rx-transition), background var(--rx-transition);
      }
      li:hover {
        border-color: var(--rx-color-brand);
        background: var(--rx-color-row-hover);
      }
      .avatar {
        flex: none;
        width: 36px;
        height: 36px;
        border-radius: 50%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: 600;
        color: var(--rx-color-background);
        background: var(--rx-color-brand-gradient);
      }
      .contact { min-width: 0; line-height: 1.4; overflow-wrap: anywhere; }
      .muted { color: var(--rx-color-text-secondary); }
      .error {
        padding: var(--rx-space-md);
        border: 1px solid var(--rx-color-red);
        border-radius: var(--rx-radius-lg);
        background: var(--rx-color-red-soft);
        color: var(--rx-color-red);
      }
      .error p { margin: var(--rx-space-xs) 0; }
      .error button { margin-top: var(--rx-space-sm); }
      .skeleton {
        height: 16px;
        margin-bottom: var(--rx-space-md);
        border-radius: var(--rx-radius);
        background: linear-gradient(90deg, var(--rx-color-background-secondary) 25%, var(--rx-color-border) 50%, var(--rx-color-background-secondary) 75%);
        background-size: 200% 100%;
        animation: shimmer 1.2s linear infinite;
      }
      @keyframes fade-in { from { opacity: 0; } }
      @keyframes slide-in { from { transform: translateX(24px); opacity: 0; } }
      @keyframes shimmer {
        to { background-position: -200% 0; }
      }
      @media (prefers-reduced-motion: reduce) {
        .skeleton, .backdrop, .panel { animation: none; }
        li { transition: none; }
      }
      /* 44 x 44 px touch target on small screens. */
      @media (max-width: 640px) {
        .close { width: 44px; height: 44px; }
      }
    `,
  ];

  constructor() {
    super();
    this.accountId = '';
    this._status = 'loading';
    this._detail = null;
    this._errorInfo = null;
    this._retryAttempt = 0;
    this._controller = null;
    this._onKeydown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        this._close();
      } else if (e.key === 'Tab') {
        this._trapTab(e);
      }
    };
  }

  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('keydown', this._onKeydown);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this._onKeydown);
    this._controller?.abort();
  }

  firstUpdated() {
    // Move focus into the dialog so keyboard and screen-reader users land inside it.
    this.shadowRoot.querySelector('.close')?.focus();
  }

  updated(changed) {
    if (changed.has('accountId')) this._load();
    // The Retry button disappears once loading starts; don't leave focus on <body>.
    if (changed.has('_status') && !this.shadowRoot.activeElement) {
      this.shadowRoot.querySelector('.close')?.focus();
    }
  }

  /** Keep Tab / Shift+Tab cycling inside the dialog (the page behind is inert, this makes it explicit). */
  _trapTab(e) {
    const items = [...this.shadowRoot.querySelectorAll('button:not([disabled]), [tabindex]:not([tabindex="-1"])')];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = this.shadowRoot.activeElement;
    if (e.shiftKey && (active === first || !active)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !active)) {
      e.preventDefault();
      first.focus();
    }
  }

  async _load() {
    this._controller?.abort();
    const controller = new AbortController();
    this._controller = controller;
    this._status = 'loading';
    this._detail = null;
    this._retryAttempt = 0;
    try {
      const detail = await withRetry(() => fetchAccountDetail(this.accountId, { signal: controller.signal }), {
        retries: MAX_RETRIES,
        baseDelayMs: RETRY_BASE_DELAY_MS,
        signal: controller.signal,
        onRetry: ({ attempt }) => {
          if (!controller.signal.aborted) this._retryAttempt = attempt;
        },
      });
      if (controller.signal.aborted) return;
      this._detail = detail;
      this._status = 'success';
    } catch (err) {
      if (controller.signal.aborted || err?.name === 'AbortError') return;
      this._errorInfo = describeError(err, { what: 'this account' });
      this._status = 'error';
    }
  }

  _close() {
    this.dispatchEvent(new CustomEvent('close'));
  }

  render() {
    return html`
      <div class="backdrop" @click=${this._close}></div>
      <section class="panel" role="dialog" aria-modal="true" aria-labelledby="title">
        <header>
          <div class="title">
            <span class="eyebrow">Account</span>
            <h2 id="title">${this._detail?.name ?? this.accountId}</h2>
          </div>
          <button class="btn close" type="button" @click=${this._close} aria-label="Close account details">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
          </button>
        </header>
        <div class="body">${this._renderBody()}</div>
      </section>
    `;
  }

  _renderBody() {
    if (this._status === 'loading') {
      return html`
        <div role="status" aria-live="polite">
          <span class="muted">${this._retryAttempt > 1
            ? `Having trouble connecting. Retrying (attempt ${this._retryAttempt} of ${MAX_RETRIES + 1})…`
            : 'Loading account details…'}</span>
          <div class="skeleton" style="width: 80%; margin-top: 16px"></div>
          <div class="skeleton" style="width: 60%"></div>
          <div class="skeleton" style="width: 70%"></div>
        </div>
      `;
    }
    if (this._status === 'error') {
      return html`
        <div class="error" role="alert">
          <strong>${this._errorInfo.title}</strong>
          <p>${this._errorInfo.hint}</p>
          ${this._errorInfo.code ? html`<p class="muted">Error code: ${this._errorInfo.code}</p>` : nothing}
          <button class="btn" type="button" @click=${this._load}>Retry</button>
        </div>
      `;
    }
    const d = this._detail;
    return html`
      <dl>
        <dt>ID</dt><dd>${d.id}</dd>
        <dt>Health</dt>
        <dd><span class="badge ${d.health}">${HEALTH_LABEL[d.health] ?? d.health}</span></dd>
        <dt>ARR</dt><dd>${formatCurrency(d.arr)}</dd>
        <dt>Owner</dt><dd>${d.owner ?? html`<span class="muted">Unassigned</span>`}</dd>
        <dt>Created</dt><dd>${formatDateTime(d.createdAt)}</dd>
        <dt>Open cases</dt><dd>${d.openCases}</dd>
      </dl>
      <h3>Notes</h3>
      <!-- Rendered as text. Never unsafeHTML: notes can contain markup. -->
      <p class="notes">${d.notes || html`<span class="muted">No notes</span>`}</p>
      <h3>Contacts</h3>
      ${d.contacts?.length
        ? html`<ul>
            ${d.contacts.map(
              (c) => html`<li>
                <span class="avatar" aria-hidden="true">${initial(c.name)}</span>
                <span class="contact"><strong>${c.name}</strong> · ${c.role}<br /><span class="muted">${c.email}</span></span>
              </li>`,
            )}
          </ul>`
        : nothing}
    `;
  }
}

customElements.define('account-detail-panel', AccountDetailPanel);
