import { computeLineTotalMinor, decimalPriceToMinor } from './pricing.service';

describe('pricing math helpers', () => {
  it('converts decimal BDT prices to integer minor units (poisha)', () => {
    expect(decimalPriceToMinor('125.50')).toBe(12550);
    expect(decimalPriceToMinor('100')).toBe(10000);
    expect(decimalPriceToMinor('0.99')).toBe(99);
    expect(decimalPriceToMinor('12.5')).toBe(1250);
  });

  it('rejects invalid price strings', () => {
    expect(() => decimalPriceToMinor('-5.00')).toThrow();
    expect(() => decimalPriceToMinor('12.345')).toThrow();
    expect(() => decimalPriceToMinor('abc')).toThrow();
  });

  it('computes line totals using exact milli-unit arithmetic', () => {
    expect(computeLineTotalMinor(10000, '2.000')).toBe(20000);
    expect(computeLineTotalMinor(12550, '1.5')).toBe(18825);
    expect(computeLineTotalMinor(333, '0.333')).toBe(111);
  });
});
