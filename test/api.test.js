import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../src/mock-api.js', () => ({
  fetchAccounts: vi.fn().mockResolvedValue({ total: 0, rows: [] }),
  fetchAccountDetail: vi.fn().mockResolvedValue({}),
}));
vi.mock('../src/config.js', () => ({ SIMULATED_LATENCY_MS: 5000 }));

import { fetchAccounts as mockFetch } from '../src/mock-api.js';
import { fetchAccounts } from '../src/api.js';

describe('api wrapper (simulated latency)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  it('waits for the configured latency before calling the mock API', async () => {
    const p = fetchAccounts({ search: 'x' });
    await vi.advanceTimersByTimeAsync(4999);
    expect(mockFetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(mockFetch).toHaveBeenCalledWith({ search: 'x' });
  });

  it('aborting during the simulated latency rejects and never hits the mock API', async () => {
    const controller = new AbortController();
    const p = fetchAccounts({ signal: controller.signal });
    const assertion = expect(p).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(1000);
    controller.abort();
    await assertion;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
