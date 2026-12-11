import { describe, it, expect } from 'vitest';
import { formatAgo } from '../src/format.js';

describe('formatAgo', () => {
  it('says "just now" under 10 s, then rounds down to 10 s steps, then minutes', () => {
    expect(formatAgo(0)).toBe('just now');
    expect(formatAgo(9_999)).toBe('just now');
    expect(formatAgo(10_000)).toBe('10 s ago');
    expect(formatAgo(47_000)).toBe('40 s ago');
    expect(formatAgo(60_000)).toBe('1 min ago');
    expect(formatAgo(185_000)).toBe('3 min ago');
  });

  it('never shows a negative age', () => {
    expect(formatAgo(-5_000)).toBe('just now');
  });
});
