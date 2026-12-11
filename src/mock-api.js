// Fake REST API for the exercise. Do not modify this file.
// It simulates a real backend: network latency, occasional failures, and imperfect data.

function seededRandom(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const rand = seededRandom(42);
const DAY = 864e5;
const NOW = Date.now();

const ACCOUNTS = Array.from({ length: 5000 }, (_, i) => ({
  id: `ACC-${i + 1}`,
  name: `Account ${i + 1}`,
  arr: Math.round(rand() * 2_000_000),
  createdAt: new Date(NOW - rand() * 365 * DAY).toISOString(),
  health: ['green', 'yellow', 'red'][i % 3],
  owner: i % 7 === 0 ? null : `Owner ${i % 25}`,
  notes: i === 41 ? '<img src=x onerror=alert("xss")>' : i % 11 === 0 ? 'Expansion opportunity flagged by AE.' : '',
}));

/**
 * GET /accounts
 * @param {object} [params]
 * @param {string} [params.search]   case-insensitive match on name
 * @param {number} [params.page]     1-based
 * @param {number} [params.pageSize]
 * @param {'name'|'arr'|'createdAt'|'health'|'owner'} [params.sort]
 * @param {'asc'|'desc'} [params.dir]
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{ total: number, rows: Array<object> }>}
 */
export async function fetchAccounts({ search = '', page = 1, pageSize = 50, sort = 'name', dir = 'asc', signal } = {}) {
  await delay(300 + Math.random() * 900, signal);
  if (Math.random() < 0.1) throw new Error('503 Service Unavailable');
  const rows = ACCOUNTS.filter((a) => a.name.toLowerCase().includes(search.toLowerCase()));
  rows.sort((a, b) => (a[sort] > b[sort] ? 1 : -1) * (dir === 'asc' ? 1 : -1));
  return { total: rows.length, rows: rows.slice((page - 1) * pageSize, page * pageSize) };
}

/**
 * GET /accounts/:id
 * @param {string} id
 * @param {object} [options]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<object>}
 */
export async function fetchAccountDetail(id, { signal } = {}) {
  await delay(400, signal);
  const account = ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`404 Account ${id} not found`);
  return {
    ...account,
    contacts: [
      { name: 'Jane Doe', role: 'CIO', email: 'jane.doe@example.com' },
      { name: 'Raj Patel', role: 'IT Director', email: 'raj.patel@example.com' },
    ],
    openCases: Math.floor(Math.random() * 10),
  };
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
}
