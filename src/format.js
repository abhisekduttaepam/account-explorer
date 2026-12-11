const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
// `undefined` locale/timeZone = the user's own browser locale and time zone.
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const formatCurrency = (n) => currency.format(n);

export function formatDateTime(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dateTime.format(d);
}

export const HEALTH_LABEL = { green: 'Healthy', yellow: 'At risk', red: 'Critical' };
