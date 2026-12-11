import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { withRetry, isRetryable } from '../src/retry.js';
import { describeError } from '../src/errors.js';
import { recordAttempt, recordRetry, failureRate, healthLevel, initialStats } from '../src/request-stats.js';

const err = (msg) => new Error(msg);

describe('withRetry', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('retries transient failures with doubling backoff, then succeeds', async () => {
    const fn = vi.fn().mockRejectedValueOnce(err('503 Service Unavailable')).mockRejectedValueOnce(err('503 x')).mockResolvedValue('ok');
    const onRetry = vi.fn();
    const p = withRetry(fn, { retries: 2, baseDelayMs: 500, onRetry });

    await vi.advanceTimersByTimeAsync(499);
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1); // 500 ms: second attempt
    expect(fn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(999);
    expect(fn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1); // +1000 ms: third attempt
    expect(await p).toBe('ok');
    expect(onRetry.mock.calls.map(([a]) => a.attempt)).toEqual([2, 3]);
  });

  it('gives up after the last attempt and reports how many were made', async () => {
    const fn = vi.fn().mockRejectedValue(err('503 Service Unavailable'));
    const p = withRetry(fn, { retries: 2, baseDelayMs: 10 });
    const assertion = expect(p).rejects.toMatchObject({ attempts: 3 });
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('does not retry client errors such as 404', async () => {
    const fn = vi.fn().mockRejectedValue(err('404 Account ACC-1 not found'));
    await expect(withRetry(fn, { retries: 2, baseDelayMs: 10 })).rejects.toMatchObject({ attempts: 1 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('stops waiting between attempts when aborted', async () => {
    const controller = new AbortController();
    const fn = vi.fn().mockRejectedValue(err('503 Service Unavailable'));
    const p = withRetry(fn, { retries: 2, baseDelayMs: 500, signal: controller.signal });
    const assertion = expect(p).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(100);
    controller.abort();
    await assertion;
    await vi.advanceTimersByTimeAsync(5000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('classifies errors', () => {
    expect(isRetryable(err('503 Service Unavailable'))).toBe(true);
    expect(isRetryable(new TypeError('Failed to fetch'))).toBe(true);
    expect(isRetryable(err('404 nope'))).toBe(false);
    expect(isRetryable(new DOMException('Aborted', 'AbortError'))).toBe(false);
  });
});

describe('describeError', () => {
  it('hides raw technical text and keeps the code for support', () => {
    const e = Object.assign(err('503 Service Unavailable'), { attempts: 3 });
    const info = describeError(e, { what: 'your accounts' });
    expect(info.title).toBe("We couldn't load your accounts");
    expect(info.hint).toContain('temporarily unavailable');
    expect(info.hint).toContain('We tried 3 times');
    expect(info.code).toBe(503);
    expect(JSON.stringify(info)).not.toContain('Service Unavailable');
  });

  it('has a distinct message for network problems and not-found', () => {
    expect(describeError(new TypeError('Failed to fetch')).hint).toContain('internet connection');
    expect(describeError(err('404 Account ACC-1 not found'), { what: 'this account' }).hint).toContain('removed or moved');
  });
});

describe('request stats', () => {
  it('computes the failure rate and a health level', () => {
    let s = initialStats;
    for (const ok of [true, true, true, true, true, true, true, true, true, false]) s = recordAttempt(s, ok);
    s = recordRetry(s);
    expect(s).toMatchObject({ requests: 10, failures: 1, retries: 1 });
    expect(failureRate(s)).toBeCloseTo(0.1);
    expect(healthLevel(0.1).level).toBe('yellow');
    expect(healthLevel(0.01).level).toBe('green');
    expect(healthLevel(0.5).level).toBe('red');
    expect(failureRate(initialStats)).toBe(0);
  });
});
