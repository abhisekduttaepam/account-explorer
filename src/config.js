// Artificial latency added on top of the mock API's own delay, applied to every account-list
// request (load, search, sort, paging). The detail panel is not delayed. Tests mock this module or set it to 0.
export const SIMULATED_LATENCY_MS = 1000;

// Automatic retry for transient failures (5xx / network). Total attempts = 1 + MAX_RETRIES.
// The wait doubles each time: 500 ms, then 1000 ms.
export const MAX_RETRIES = 2;
export const RETRY_BASE_DELAY_MS = 500;
