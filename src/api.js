import { fetchAccounts as mockFetchAccounts, fetchAccountDetail as mockFetchAccountDetail } from './mock-api.js';
import { SIMULATED_LATENCY_MS } from './config.js';
import { delay } from './delay.js';

export async function fetchAccounts(params = {}) {
  await delay(SIMULATED_LATENCY_MS, params.signal);
  return mockFetchAccounts(params);
}

// The detail call is intentionally not delayed: only the list request simulates latency.
export const fetchAccountDetail = mockFetchAccountDetail;
