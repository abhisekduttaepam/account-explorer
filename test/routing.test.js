import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

vi.mock('../src/api.js', () => ({ fetchAccounts: vi.fn(), fetchAccountDetail: vi.fn() }));

import { fetchAccounts } from '../src/api.js';
import { accountsCache } from '../src/cache.js';
import { statsStore, initialStats } from '../src/request-stats.js';
import '../src/account-explorer.js';

const flush = async (el) => {
  await vi.advanceTimersByTimeAsync(0);
  await el.updateComplete;
};

async function mountApp(path = '/') {
  window.history.replaceState(null, '', path);
  const el = document.createElement('account-explorer');
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const health = (app) => app.shadowRoot.querySelector('health-page');
const explorer = (app) => app.shadowRoot.querySelector('.list');
const navLink = (app, label) => [...app.shadowRoot.querySelectorAll('nav a')].find((a) => a.textContent.trim() === label);
const value = (app, cls) => health(app).shadowRoot.querySelector(`.${cls}`).textContent.trim();

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  accountsCache.clear();
  statsStore.reset();
  fetchAccounts.mockResolvedValue({ total: 1, rows: [] });
});
afterEach(() => {
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
  vi.useRealTimers();
});

describe('routing inside <account-explorer> (index.html entry point)', () => {
  it('shows the explorer at / and the health page at /health', async () => {
    const app = await mountApp('/');
    expect(explorer(app)).not.toBeNull();
    expect(health(app)).toBeNull();
    app.remove();

    const app2 = await mountApp('/health');
    expect(health(app2)).not.toBeNull();
    expect(explorer(app2)).toBeNull();
    expect(document.title).toContain('Health');
  });

  it('navigates between the routes without a page load, and Back returns to the explorer', async () => {
    const app = await mountApp('/');
    navLink(app, 'Health').click();
    await app.updateComplete;
    expect(window.location.pathname).toBe('/health');
    expect(health(app)).not.toBeNull();
    expect(explorer(app)).toBeNull(); // the list is removed, which cancels its requests
    expect(navLink(app, 'Health').getAttribute('aria-current')).toBe('page');

    window.history.replaceState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await app.updateComplete;
    expect(explorer(app)).not.toBeNull();
    expect(health(app)).toBeNull();
  });

  it('leaves modified clicks (new tab) to the browser', async () => {
    const app = await mountApp('/');
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    navLink(app, 'Health').dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false); // we did not intercept it
    expect(explorer(app)).not.toBeNull(); // and the in-app route did not change
  });

  it('shows a not-found message for unknown paths', async () => {
    const app = await mountApp('/nope');
    expect(app.shadowRoot.textContent).toContain('Page not found');
    expect(explorer(app)).toBeNull();
  });

  it('does not reload the explorer when history changes while on another route', async () => {
    const app = await mountApp('/');
    await flush(app);
    const before = fetchAccounts.mock.calls.length;
    navLink(app, 'Health').click();
    await flush(app);
    window.dispatchEvent(new PopStateEvent('popstate'));
    await flush(app);
    expect(fetchAccounts.mock.calls.length).toBe(before);
  });
});

describe('/health page', () => {
  it('starts at zero', async () => {
    const app = await mountApp('/health');
    expect(value(app, 'requests')).toBe('0');
    expect(value(app, 'cache-hit-rate')).toBe('0.0%');
    expect(health(app).shadowRoot.querySelector('.badge').textContent).toContain('Stable');
  });

  it('shows counters recorded by the explorer, and they survive navigating there and back', async () => {
    const app = await mountApp('/');
    await flush(app); // the explorer loads page 1: one miss, one successful request
    navLink(app, 'Health').click();
    await flush(app);
    expect(value(app, 'requests')).toBe('1');
    expect(value(app, 'failures')).toBe('0');
    expect(value(app, 'cache-misses')).toBe('1');
  });

  it('updates live and reflects the failure rate in the status badge', async () => {
    const app = await mountApp('/health');
    const page = health(app);
    for (const ok of [true, false, false, true]) statsStore.attempt(ok);
    statsStore.retry();
    statsStore.cacheHit();
    await page.updateComplete;

    expect(value(app, 'requests')).toBe('4');
    expect(value(app, 'failures')).toBe('2');
    expect(value(app, 'retries')).toBe('1');
    expect(value(app, 'cache-hits')).toBe('1');
    expect(page.shadowRoot.querySelector('.badge').className).toContain('red'); // 50% failures
    expect(page.shadowRoot.textContent).toContain('Unstable');
  });

  it('resets the counters', async () => {
    const app = await mountApp('/health');
    statsStore.attempt(false);
    await health(app).updateComplete;
    health(app).shadowRoot.querySelector('.reset-counters').click();
    await health(app).updateComplete;
    expect(statsStore.get()).toEqual(initialStats);
    expect(value(app, 'requests')).toBe('0');
  });
});

describe('/health clear cache', () => {
  it('drops cached pages so the next visit to the list fetches fresh data', async () => {
    const app = await mountApp('/');
    await flush(app); // page 1 is fetched and cached
    expect(fetchAccounts).toHaveBeenCalledTimes(1);
    expect(accountsCache.size).toBe(1);

    navLink(app, 'Health').click();
    await flush(app);
    navLink(app, 'Accounts').click();
    await flush(app);
    expect(fetchAccounts).toHaveBeenCalledTimes(1); // served from the cache

    navLink(app, 'Health').click();
    await flush(app);
    health(app).shadowRoot.querySelector('.clear-cache').click();
    await health(app).updateComplete;
    expect(accountsCache.size).toBe(0);
    expect(health(app).shadowRoot.querySelector('.cache-message').textContent).toContain('1 page removed');

    navLink(app, 'Accounts').click();
    await flush(app);
    expect(fetchAccounts).toHaveBeenCalledTimes(2); // had to go back to the network
  });

  it('does not touch the request counters', async () => {
    const app = await mountApp('/health');
    statsStore.attempt(true);
    await health(app).updateComplete;
    health(app).shadowRoot.querySelector('.clear-cache').click();
    await health(app).updateComplete;
    expect(statsStore.get().requests).toBe(1);
  });
});
