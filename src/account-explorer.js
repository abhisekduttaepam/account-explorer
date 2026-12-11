import { LitElement, html, css } from 'lit';
// import { fetchAccounts, fetchAccountDetail } from './mock-api.js';

export class AccountExplorer extends LitElement {
  static properties = {};

  static styles = css`
    :host {
      display: block;
      font-family: var(--rx-font-family);
      color: var(--rx-color-text);
    }
  `;

  render() {
    return html`<h1>Account Explorer</h1>`;
  }
}

customElements.define('account-explorer', AccountExplorer);
