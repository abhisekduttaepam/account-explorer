import { describe, it, expect, afterEach } from 'vitest';
import '../src/account-explorer.js';

describe('account-explorer', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('is registered as a custom element', () => {
    expect(customElements.get('account-explorer')).toBeDefined();
  });

  it('renders a heading', async () => {
    const el = document.createElement('account-explorer');
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot.querySelector('h1').textContent).toBe('Account Explorer');
  });
});
