/** Extracts an HTTP status from messages like "503 Service Unavailable"; null if there isn't one. */
export function statusOf(err) {
  const match = /^(\d{3})\b/.exec(err?.message ?? '');
  return match ? Number(match[1]) : null;
}

/**
 * Turns a raw error into something a manager can read.
 * `what` is the thing we tried to load, e.g. "accounts". `code` is kept for support requests.
 */
export function describeError(err, { what = 'this page' } = {}) {
  const status = statusOf(err);
  const tried = err?.attempts > 1 ? ` We tried ${err.attempts} times.` : '';
  const title = `We couldn't load ${what}`;

  if (status === 404) return { title, hint: 'It may have been removed or moved.', code: status };
  if (status === 429) return { title, hint: 'There have been too many requests. Please wait a moment and try again.', code: status };
  if (status !== null && status >= 500) {
    return { title, hint: `The service is temporarily unavailable.${tried} Please try again in a moment.`, code: status };
  }
  if (status === null && (err instanceof TypeError || globalThis.navigator?.onLine === false)) {
    return { title, hint: `We can't reach the server. Check your internet connection and try again.${tried}`, code: null };
  }
  return { title, hint: `Something unexpected happened.${tried} Please try again.`, code: status };
}
