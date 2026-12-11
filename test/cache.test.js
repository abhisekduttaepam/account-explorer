import { describe, it, expect } from 'vitest';
import { TtlCache, cacheKey } from '../src/cache.js';

const clock = (start = 0) => {
  const c = { t: start, now: () => c.t, advance: (ms) => (c.t += ms) };
  return c;
};

describe('TtlCache', () => {
  it('reports when an entry was stored, and can delete one entry', () => {
    const c = clock(500);
    const cache = new TtlCache({ ttlMs: 1000, maxEntries: 5, now: c.now });
    cache.set('a', 1);
    cache.set('b', 2);
    c.advance(300);
    expect(cache.storedAt('a')).toBe(500);
    expect(cache.storedAt('missing')).toBeUndefined();
    cache.delete('a');
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBe(2);
    c.advance(1000);
    expect(cache.storedAt('b')).toBeUndefined(); // expired
  });

  it('returns what was stored, and undefined for unknown keys', () => {
    const cache = new TtlCache({ ttlMs: 1000, maxEntries: 5, now: clock().now });
    cache.set('a', 1);
    expect(cache.get('a')).toBe(1);
    expect(cache.get('b')).toBeUndefined();
  });

  it('expires entries after the TTL', () => {
    const c = clock();
    const cache = new TtlCache({ ttlMs: 1000, maxEntries: 5, now: c.now });
    cache.set('a', 1);
    c.advance(999);
    expect(cache.get('a')).toBe(1);
    c.advance(1);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.size).toBe(0); // expired entries are dropped, not kept around
  });

  it('evicts the least recently used entry past maxEntries', () => {
    const cache = new TtlCache({ ttlMs: 1000, maxEntries: 2, now: clock().now });
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a'); // a is now more recent than b
    cache.set('c', 3);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);
    expect(cache.size).toBe(2);
  });

  it('clear() empties it', () => {
    const cache = new TtlCache({ ttlMs: 1000, maxEntries: 2, now: clock().now });
    cache.set('a', 1);
    cache.clear();
    expect(cache.get('a')).toBeUndefined();
  });
});

describe('cacheKey', () => {
  const base = { search: '', page: 1, pageSize: 10, sort: 'name', dir: 'asc' };
  it('differs for every parameter that changes the result', () => {
    const keys = [
      base,
      { ...base, search: 'acme' },
      { ...base, page: 2 },
      { ...base, pageSize: 20 },
      { ...base, sort: 'arr' },
      { ...base, dir: 'desc' },
    ].map(cacheKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('ignores the abort signal and other extras', () => {
    expect(cacheKey({ ...base, signal: new AbortController().signal })).toBe(cacheKey(base));
  });
});
