export type KeyDiff =
  | { type: 'same' }
  | { type: 'append'; count: number }
  | { type: 'prepend'; count: number }
  | { type: 'mixed' };

export function diffKeys(previous: string[], next: string[]): KeyDiff {
  const shared = Math.min(previous.length, next.length);
  let head = 0;
  while (head < shared && previous[head] === next[head]) head++;

  if (head === previous.length) {
    return next.length === previous.length ? { type: 'same' } : { type: 'append', count: next.length - previous.length };
  }

  const offset = next.length - previous.length;
  if (head === 0 && offset > 0) {
    let i = previous.length - 1;
    while (i >= 0 && previous[i] === next[i + offset]) i--;
    if (i < 0) return { type: 'prepend', count: offset };
  }

  return { type: 'mixed' };
}
