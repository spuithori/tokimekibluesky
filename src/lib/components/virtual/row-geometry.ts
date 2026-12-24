export class RowGeometry {
  first = 0;
  count = 0;
  private tops = new Float64Array(32);
  private bottoms = new Float64Array(32);

  begin(first: number): void {
    this.first = first;
    this.count = 0;
  }

  push(top: number, bottom: number): void {
    if (this.count === this.tops.length) {
      this.tops = this.grow(this.tops);
      this.bottoms = this.grow(this.bottoms);
    }
    this.tops[this.count] = top;
    this.bottoms[this.count] = bottom;
    this.count++;
  }

  get end(): number { return this.first + this.count; }
  get extent(): number { return this.count > 0 ? this.bottoms[this.count - 1] : 0; }

  has(index: number): boolean { return index >= this.first && index < this.end; }
  top(index: number): number { return this.tops[index - this.first]; }
  bottom(index: number): number { return this.bottoms[index - this.first]; }

  firstStartingFrom(y: number): number {
    return this.first + this.search(this.tops, y, false);
  }

  firstEndingAfter(y: number): number {
    return this.first + this.search(this.bottoms, y, true);
  }

  private search(values: Float64Array, y: number, strict: boolean): number {
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (strict ? values[mid] > y : values[mid] >= y) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  private grow(values: Float64Array): Float64Array<ArrayBuffer> {
    const next = new Float64Array(values.length * 2);
    next.set(values);
    return next;
  }
}
