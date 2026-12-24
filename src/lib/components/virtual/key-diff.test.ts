import { describe, expect, it } from 'vitest';
import { diffKeys } from './key-diff';

const keys = (text: string) => text.split('');

describe('diffKeys', () => {
  it('sees rows added at either end', () => {
    expect(diffKeys(keys('abc'), keys('abcde'))).toEqual({ type: 'append', count: 2 });
    expect(diffKeys(keys('abc'), keys('xyabc'))).toEqual({ type: 'prepend', count: 2 });
    expect(diffKeys([], keys('ab'))).toEqual({ type: 'append', count: 2 });
  });

  it('does not depend on how many rows were added above', () => {
    const old = Array.from({ length: 50 }, (_, i) => `old${i}`);
    const added = Array.from({ length: 3000 }, (_, i) => `new${i}`);
    expect(diffKeys(old, [...added, ...old])).toEqual({ type: 'prepend', count: 3000 });
  });

  it('notices a change hidden between unchanged ends', () => {
    expect(diffKeys(keys('abcde'), keys('abcde'))).toEqual({ type: 'same' });
    expect(diffKeys(keys('abcde'), keys('abxde'))).toEqual({ type: 'mixed' });
    expect(diffKeys(keys('abcde'), keys('xyabde'))).toEqual({ type: 'mixed' });
    expect(diffKeys(keys('abcde'), keys('axcdef'))).toEqual({ type: 'mixed' });
  });

  it('treats a refresh that trims the tail as mixed', () => {
    expect(diffKeys(keys('abcde'), keys('xyabc'))).toEqual({ type: 'mixed' });
    expect(diffKeys(keys('abcde'), keys('abc'))).toEqual({ type: 'mixed' });
    expect(diffKeys(keys('abc'), [])).toEqual({ type: 'mixed' });
  });
});
