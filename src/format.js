const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
// `undefined` locale/timeZone = the user's own browser locale and time zone.
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const formatCurrency = (n) => currency.format(n);

export function formatDateTime(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dateTime.format(d);
}

export const HEALTH_LABEL = { green: 'Healthy', yellow: 'At risk', red: 'Critical' };

/** "just now", "40 s ago", "3 min ago": how long ago something happened, for freshness labels. */
export function formatAgo(ms) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${Math.floor(seconds / 10) * 10} s ago`;
  return `${Math.floor(seconds / 60)} min ago`;
}
