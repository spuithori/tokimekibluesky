import { describe, expect, it } from 'vitest';
import { RowGeometry } from './row-geometry';

function build(first: number, heights: number[]): RowGeometry {
  const rows = new RowGeometry();
  rows.begin(first);
  let y = 0;
  for (const height of heights) {
    rows.push(y, y + height);
    y += height;
  }
  return rows;
}

describe('RowGeometry', () => {
  it('finds rows by position, including rows without height', () => {
    const rows = build(10, [100, 0, 0, 50, 200]);
    expect(rows.extent).toBe(350);
    expect(rows.firstStartingFrom(0)).toBe(10);
    expect(rows.firstStartingFrom(1)).toBe(11);
    expect(rows.firstStartingFrom(101)).toBe(14);
    expect(rows.firstStartingFrom(999)).toBe(rows.end);
    expect(rows.firstEndingAfter(0)).toBe(10);
    expect(rows.firstEndingAfter(100)).toBe(13);
    expect(rows.firstEndingAfter(350)).toBe(rows.end);
  });

  it('keeps growing past its first allocation and can be reused', () => {
    const rows = build(0, Array.from({ length: 200 }, () => 10));
    expect(rows.end).toBe(200);
    expect(rows.top(199)).toBe(1990);
    rows.begin(5);
    expect(rows.extent).toBe(0);
    expect(rows.has(5)).toBe(false);
  });
});
