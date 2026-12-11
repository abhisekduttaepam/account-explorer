# Account Explorer — Live Coding Exercise

Build an `<account-explorer>` Lit component that lets a Manager browse their accounts.

**Use your AI tools (Claude Code, Devin, Cursor, etc.) exactly as you normally would.** We care about how you work, not typing speed. Please narrate your thinking as you go.

## Setup

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # vitest
```

Requires Node 18+.

## Project layout

| File | Purpose |
|---|---|
| `src/account-explorer.js` | Your starting point (empty shell) |
| `src/mock-api.js` | Fake REST API — **do not modify** |
| `src/tokens.css` | Design tokens (CSS custom properties) — please use these |
| `test/` | Vitest + happy-dom tests |

## Requirements

Please complete all stages. Correctness and judgment matter as much as completeness.

### Stage 1 — Core table
- Fetch accounts with `fetchAccounts()` and render a table: **Name, ARR** (currency), **Health** (colored badge), **Owner**.
- Loading, error (with retry), and empty states.
- Server-side pagination.

### Stage 2 — Interactivity
- Search box that filters by name (server-side).
- Click a column header to sort.
- The table must stay correct even when the user types quickly.

### Stage 3 — Drill-down
- Clicking a row opens a side panel showing `fetchAccountDetail()` data.
- The panel is a **separate custom element** (`<account-detail-panel>`) that emits a `close` event the parent listens to.
- The panel must be keyboard accessible.

### Stage 4 — Quality
- Add at least two meaningful tests.
- Be ready to discuss: *"If this shipped to production tomorrow, what would worry you?"*

## API reference

```js
import { fetchAccounts, fetchAccountDetail } from './mock-api.js';

await fetchAccounts({ search, page, pageSize, sort, dir, signal });
// → { total: number, rows: Account[] }
// sort: 'name' | 'arr' | 'createdAt' | 'health' | 'owner'   dir: 'asc' | 'desc'

await fetchAccountDetail(id, { signal });
// → Account & { contacts: Contact[], openCases: number }
```

```ts
type Account = {
  id: string;
  name: string;
  arr: number;            // USD
  createdAt: string;    // ISO 8601
  health: 'green' | 'yellow' | 'red';
  owner: string | null;
  notes: string;
};
```

The API behaves like a real network service — expect variable latency and the occasional failure.
