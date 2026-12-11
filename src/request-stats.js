// Session-level request health, shown on the /health page. The functions are pure (easy to test);
// `statsStore` below holds the live counters for this page load.
export const initialStats = { requests: 0, failures: 0, retries: 0, cacheHits: 0, cacheMisses: 0 };

export const recordAttempt = (s, ok) => ({ ...s, requests: s.requests + 1, failures: s.failures + (ok ? 0 : 1) });
export const recordRetry = (s) => ({ ...s, retries: s.retries + 1 });
export const recordCacheHit = (s) => ({ ...s, cacheHits: s.cacheHits + 1 });
export const recordCacheMiss = (s) => ({ ...s, cacheMisses: s.cacheMisses + 1 });
export const failureRate = (s) => (s.requests === 0 ? 0 : s.failures / s.requests);
export const cacheHitRate = (s) => {
  const lookups = s.cacheHits + s.cacheMisses;
  return lookups === 0 ? 0 : s.cacheHits / lookups;
};

// Thresholds for the status label next to the rate.
export function healthLevel(rate) {
  if (rate < 0.05) return { level: 'green', label: 'Stable' };
  if (rate < 0.2) return { level: 'yellow', label: 'Degraded' };
  return { level: 'red', label: 'Unstable' };
}

/** Tiny observable holder so the explorer can record and the health page can render live. */
function createStatsStore() {
  let stats = initialStats;
  const listeners = new Set();
  const set = (next) => {
    stats = next;
    listeners.forEach((fn) => fn(stats));
  };
  return {
    get: () => stats,
    attempt: (ok) => set(recordAttempt(stats, ok)),
    retry: () => set(recordRetry(stats)),
    cacheHit: () => set(recordCacheHit(stats)),
    cacheMiss: () => set(recordCacheMiss(stats)),
    reset: () => set(initialStats),
    /** Returns an unsubscribe function. */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const statsStore = createStatsStore();
