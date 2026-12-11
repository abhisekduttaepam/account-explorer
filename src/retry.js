import { delay } from './delay.js';
import { statusOf } from './errors.js';

/** Transient problems are worth retrying: server errors (5xx) and network failures. Never aborts or 4xx. */
export function isRetryable(err) {
  if (err?.name === 'AbortError') return false;
  const status = statusOf(err);
  return status === null ? err instanceof TypeError : status >= 500;
}

/**
 * Runs `fn`, retrying transient failures with exponential backoff (baseDelayMs, 2x, 4x, ...).
 * Aborting `signal` stops everything, including the wait between attempts.
 * The final error gets an `attempts` property so the UI can say how many tries were made.
 */
export async function withRetry(fn, { retries, baseDelayMs, signal, onRetry, shouldRetry = isRetryable }) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (signal?.aborted || attempt >= retries || !shouldRetry(err)) {
        if (err && typeof err === 'object') err.attempts = attempt + 1;
        throw err;
      }
      onRetry?.({ attempt: attempt + 2, maxAttempts: retries + 1, error: err });
      await delay(baseDelayMs * 2 ** attempt, signal);
    }
  }
}
