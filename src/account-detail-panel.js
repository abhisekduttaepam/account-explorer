import { LitElement, html, css, nothing } from 'lit';
import { fetchAccountDetail } from './api.js';
import { withRetry } from './retry.js';
import { describeError } from './errors.js';
import { MAX_RETRIES, RETRY_BASE_DELAY_MS } from './config.js';
import { formatCurrency, formatDateTime, HEALTH_LABEL } from './format.js';
import { buttonStyles, badgeStyles } from './shared-styles.js';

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
        background: rgb(0 0 0 / 0.35);
      }
      .panel {
        position: absolute;
        top: 0;
        right: 0;
        bottom: 0;
        width: min(420px, 100%);
        box-sizing: border-box;
        padding: var(--rx-space-lg);
        overflow-y: auto;
        background: var(--rx-color-background);
        box-shadow: -4px 0 16px rgb(0 0 0 / 0.2);
      }
      header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--rx-space-md);
        margin-bottom: var(--rx-space-md);
      }
      h2 {
        margin: 0;
        font-size: var(--rx-font-size-lg);
      }
      h3 {
        margin: var(--rx-space-lg) 0 var(--rx-space-sm);
        font-size: var(--rx-font-size-md);
      }
      dl {
        display: grid;
        grid-template-columns: max-content 1fr;
        gap: var(--rx-space-sm) var(--rx-space-md);
        margin: 0;
      }
      dt { color: var(--rx-color-text-secondary); }
      dd { margin: 0; overflow-wrap: anywhere; }
      ul {
        margin: 0;
        padding: 0;
        list-style: none;
      }
      li {
        padding: var(--rx-space-sm) 0;
        border-bottom: 1px solid var(--rx-color-border);
      }
      .muted { color: var(--rx-color-text-secondary); }
      .error {
        padding: var(--rx-space-md);
        border: 1px solid var(--rx-color-red);
        border-radius: var(--rx-radius);
        color: var(--rx-color-red);
      }
      .error button { margin-top: var(--rx-space-sm); }
      .skeleton {
        height: 16px;
        margin-bottom: var(--rx-space-md);
        border-radius: var(--rx-radius);
        background: linear-gradient(90deg, var(--rx-color-background-secondary) 25%, var(--rx-color-border) 50%, var(--rx-color-background-secondary) 75%);
        background-size: 200% 100%;
        animation: shimmer 1.2s linear infinite;
      }
      @keyframes shimmer {
        to { background-position: -200% 0; }
      }
      @media (prefers-reduced-motion: reduce) {
        .skeleton { animation: none; }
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
          <h2 id="title">${this._detail?.name ?? this.accountId}</h2>
          <button class="btn close" type="button" @click=${this._close} aria-label="Close account details">✕</button>
        </header>
        ${this._renderBody()}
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
      <p>${d.notes || html`<span class="muted">No notes</span>`}</p>
      <h3>Contacts</h3>
      ${d.contacts?.length
        ? html`<ul>
            ${d.contacts.map(
              (c) => html`<li><strong>${c.name}</strong> · ${c.role}<br /><span class="muted">${c.email}</span></li>`,
            )}
          </ul>`
        : nothing}
    `;
  }
}

customElements.define('account-detail-panel', AccountDetailPanel);
