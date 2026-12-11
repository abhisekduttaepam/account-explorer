import { CACHE_TTL_MS, CACHE_MAX_ENTRIES } from './config.js';

/** Small in-memory cache: entries expire after `ttlMs`, and the least recently used one is evicted past `maxEntries`. */
export class TtlCache {
  constructor({ ttlMs, maxEntries, now = () => Date.now() }) {
    this._ttlMs = ttlMs;
    this._maxEntries = maxEntries;
    this._now = now;
    this._entries = new Map(); // insertion order == recency order
  }

  get size() {
    return this._entries.size;
  }

  /** The cached value, or undefined if missing or expired. A hit marks the entry as recently used. */
  get(key) {
    const entry = this._entries.get(key);
    if (!entry) return undefined;
    if (this._now() >= entry.expiresAt) {
      this._entries.delete(key);
      return undefined;
    }
    this._entries.delete(key);
    this._entries.set(key, entry);
    return entry.value;
  }

  /** When the entry was stored (ms since epoch), or undefined if missing or expired. Does not count as a use. */
  storedAt(key) {
    const entry = this._entries.get(key);
    return entry && this._now() < entry.expiresAt ? entry.storedAt : undefined;
  }

  delete(key) {
    this._entries.delete(key);
  }

  set(key, value) {
    this._entries.delete(key);
    const storedAt = this._now();
    this._entries.set(key, { value, storedAt, expiresAt: storedAt + this._ttlMs });
    while (this._entries.size > this._maxEntries) {
      this._entries.delete(this._entries.keys().next().value);
    }
  }

  clear() {
    this._entries.clear();
  }
}

/** Shared by every explorer instance, so pages survive leaving and re-entering the route. */
export const accountsCache = new TtlCache({ ttlMs: CACHE_TTL_MS, maxEntries: CACHE_MAX_ENTRIES });

export const cacheKey = ({ search, page, pageSize, sort, dir }) => JSON.stringify([search, page, pageSize, sort, dir]);
