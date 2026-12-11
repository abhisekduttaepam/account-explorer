// Session-level request health, shown in the UI. Pure functions on a plain object so it is easy to test.
export const initialStats = { requests: 0, failures: 0, retries: 0 };

export const recordAttempt = (s, ok) => ({ ...s, requests: s.requests + 1, failures: s.failures + (ok ? 0 : 1) });
export const recordRetry = (s) => ({ ...s, retries: s.retries + 1 });
export const failureRate = (s) => (s.requests === 0 ? 0 : s.failures / s.requests);

// Thresholds for the status label next to the rate.
export function healthLevel(rate) {
  if (rate < 0.05) return { level: 'green', label: 'Stable' };
  if (rate < 0.2) return { level: 'yellow', label: 'Degraded' };
  return { level: 'red', label: 'Unstable' };
}
