---
name: add-component
description: Scaffold a new Lit 3 custom element plus a matching Vitest test following this project's conventions. Use when asked to add, create or scaffold a component or custom element.
---

# Add component

Arguments: the tag name (kebab-case with a hyphen, e.g. `account-filter`). If missing, ask for it and for a one-line purpose.

## Steps

1. Check `src/<tag>.js` and `test/<tag>.test.js` do not already exist. Never overwrite.
2. Create `src/<tag>.js` from the template below (class name is PascalCase of the tag).
3. Create `test/<tag>.test.js` from the test template.
4. Run `node .claude/skills/check-constraints/check-constraints.mjs` and `npx vitest run test/<tag>.test.js`; report both.
5. Tell the user where to import it. Do not edit other files unless asked.

## Rules for the component

- Plain JavaScript, Lit 3 only, no UI libraries, no TypeScript.
- Styles only via Lit's `css` tag. Colors, spacing, fonts come from `var(--rx-*)` tokens in `src/tokens.css`. Reuse `buttonStyles` / `badgeStyles` from `src/shared-styles.js`.
- **Wrap the whole template in one root element** (e.g. `<div class="shell">`). happy-dom mis-parses Lit markers at the shadow root, so conditional parts would silently never render in tests.
- Render user data as text only; never `unsafeHTML` / `innerHTML`.
- Never import `src/mock-api.js`; data goes through `src/api.js`.
- Communicate upward with plain `CustomEvent`s (`bubbles: true, composed: true` when it must cross shadow boundaries).
- Interactive elements need keyboard access and a visible `:focus-visible` style.

## `src/<tag>.js` template

```js
import { LitElement, html, css } from 'lit';
import { buttonStyles } from './shared-styles.js';

/** <one-line purpose> */
export class PascalName extends LitElement {
  static properties = {
    // example: label: { type: String },
  };

  static styles = [
    buttonStyles,
    css`
      :host {
        display: block;
        font-family: var(--rx-font-family);
        color: var(--rx-color-text);
      }
    `,
  ];

  render() {
    return html`<div class="shell"><!-- dynamic parts go inside this element --></div>`;
  }
}

customElements.define('<tag>', PascalName);
```

## `test/<tag>.test.js` template

```js
import { describe, it, expect, afterEach } from 'vitest';
import '../src/<tag>.js';

async function mount(attrs = {}) {
  const el = document.createElement('<tag>');
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('<tag>', () => {
  it('renders', async () => {
    const el = await mount();
    expect(el.shadowRoot.querySelector('.shell')).not.toBeNull();
  });
});
```

If the component fetches data, follow `test/account-explorer.test.js`: `vi.mock('../src/api.js')`, a hand-resolved `deferredFetch` that rejects with `AbortError` on abort, fake timers, and a `flush` that advances timers by 0 ms before awaiting `updateComplete`.
