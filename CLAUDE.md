# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A live-coding exercise (see `README.md` for the four stages): an `<account-explorer>` Lit 3 component that lets a manager browse accounts with server-side search, sort and pagination, plus an `<account-detail-panel>` side panel. Plain JavaScript (no TypeScript), no UI libraries, CSS only via Lit's `css` tag and the design tokens in `src/tokens.css`.

## Commands

```bash
npm install
npm run dev                     # Vite on http://localhost:5173
npm run build                   # production build to dist/
npm test                        # vitest run (happy-dom)
npm run test:watch
npm run coverage                # text table + HTML report in coverage/
npx vitest run test/retry.test.js              # one file
npx vitest run -t "stale response can never win"   # one test by name
```

There is no linter configured.

## Architecture

Data flow: `account-explorer.js` → `api.js` (adds simulated latency) → `mock-api.js` (fake REST API). Components never import `mock-api.js` directly.

- **`src/mock-api.js` must not be modified** (stated in the README). It has 5,000 accounts, its own 0.3–1.2 s delay, a 10% random `503` failure rate, and only searches on `name`. Everything else adapts around it.
- **`src/api.js`** wraps the mock. `fetchAccounts` waits `SIMULATED_LATENCY_MS` (`src/config.js`, currently 1000) before calling the mock; the wait honours the `AbortSignal` (`src/delay.js`). `fetchAccountDetail` is deliberately *not* delayed. Retry settings (`MAX_RETRIES`, `RETRY_BASE_DELAY_MS`) also live in `config.js`.
- **Request lifecycle in `account-explorer.js` (`_load`)**: every load aborts the previous `AbortController` first, so only the latest request can update state. Aborts are never treated as errors. Search is debounced (`SEARCH_DEBOUNCE_MS`) and the keystroke itself also aborts the in-flight request. Sort, search and page changes all go through `_load`; search and sort reset to page 1.
- **Retry (`src/retry.js`)**: `withRetry` retries only 5xx / network (`TypeError`) failures with doubling backoff, never 4xx or aborts. The final error gets an `attempts` property. The detail panel uses the same helper. Manual Retry in the UI starts a fresh cycle.
- **Error wording (`src/errors.js`)**: `describeError` maps raw errors (the mock throws `"503 Service Unavailable"`-style messages, parsed by `statusOf`) to `{ title, hint, code }`. UI shows these, never the raw message.
- **URL state (`src/url-state.js`)**: search/sort/dir/page are mirrored to the query string (`?q=&sort=&dir=&page=`), defaults omitted, values validated against a whitelist. Page and sort changes `pushState`; the debounced search uses `replaceState`; `popstate` re-applies the URL and reloads.
- **Detail panel** is a separate element (`account-detail-panel.js`) that fetches its own data from an `account-id` attribute and emits a plain `close` event. The parent removes it and returns focus to the row. While it is open the rest of the page is `inert`.
- **`src/request-stats.js`**: pure counter functions plus a shared `statsStore` (requests, failures, retries, cache hits/misses). The explorer records into it; the `/health` page (`src/health-page.js`) subscribes and shows it live. Counters are in-memory, per page load, and only survive client-side navigation (a full reload resets them).
- **Routing (inside `account-explorer.js`)**: the entry point stays `<account-explorer>` in `index.html` (a `check-constraints` rule). The element holds a `_route` state: `/` renders the list, `/health` renders `<health-page>`, anything else a not-found message. Nav links use `pushState`, so counters survive. Leaving `/` aborts the request and pending search; entering it re-applies the URL. A static host needs an SPA fallback to `index.html` for `/health` (Vite dev/preview already do this).
- **Caching (`src/cache.js`)**: `accountsCache` (TTL `CACHE_TTL_MS`, LRU cap `CACHE_MAX_ENTRIES`, both in `config.js`) stores successful account-list pages keyed by search/sort/dir/page/pageSize. A fresh hit skips the network and the loading state. Failures are never cached, so the Retry button always refetches. The detail panel is not cached. The `/health` page has a "Clear cache" button for when a manager needs fresh data before the TTL expires. The list also has a **Refresh** button (drops only the cached page on screen and refetches), an "Updated … ago" label (`formatAgo` in `format.js`, re-rendered every `FRESHNESS_TICK_MS`), and a `visibilitychange` handler that reloads when a returning tab's data is older than the TTL. `TtlCache` exposes `storedAt(key)` and `delete(key)` for this.
- Shared CSS (buttons, health badges) is in `src/shared-styles.js`; formatting (currency, locale/time-zone dates) in `src/format.js`.

## Gotchas

- Account `ACC-42` has HTML in `notes` (XSS test data). Render user data as text only; never use `unsafeHTML`.
- `owner` is `null` for every 7th account; show "Unassigned". The mock's sort comparator is not null-safe (returns `-1` both ways for null/equal values), so sorting by Owner (and ties generally) is unreliable. This is a mock bug, not a frontend one; do not "fix" it by sorting client-side, which would break server-side pagination.
- **happy-dom quirk**: Lit's dynamic markers placed directly at the root of a shadow root are mis-parsed on re-render, so conditional parts silently never appear in tests. `account-explorer.js` therefore wraps its whole template in a single `<div class="shell">`. Keep dynamic parts inside an element.

## Testing conventions

- The cache and stats store are module-level singletons: call `accountsCache.clear()` and `statsStore.reset()` in `beforeEach` of any test that mounts the explorer, or earlier tests leak pages and counters into later ones.
- Tests mock `../src/api.js` (`vi.mock`) and drive requests with a hand-resolved promise helper (`deferredFetch`) that rejects with `AbortError` on abort, to test races and retries deterministically.
- Explorer tests use fake timers; the `flush` helper advances timers by 0 ms to drain the fetch → retry → state promise chain before awaiting `updateComplete`. After rejecting a request, advance by `RETRY_BASE_DELAY_MS` (then ×2) to trigger the next attempt.
- URL-state tests reset the URL with `history.replaceState(null, '', '/')` in `afterEach`; "Back" is simulated by setting the URL and dispatching `popstate`.
