import { DomainError } from '../../common/errors/domain-error';
import {
  computeAvailableQty,
  fromMilliUnits,
  isLowStock,
  normalizeQuantityDecimal,
  toMilliUnits,
} from './inventory-math';

describe('inventory-math', () => {
  it('converts decimals to and from milli-units without floating-point drift', () => {
    expect(toMilliUnits('0.1') + toMilliUnits('0.2')).toBe(300n);
    expect(fromMilliUnits(toMilliUnits('0.1') + toMilliUnits('0.2'))).toBe('0.300');
    expect(fromMilliUnits(toMilliUnits('-2.5'))).toBe('-2.500');
    expect(normalizeQuantityDecimal('12.34')).toBe('12.340');
    expect(fromMilliUnits(0n)).toBe('0.000');
  });

  it('rejects malformed decimal strings', () => {
    expect(() => toMilliUnits('1.2345')).toThrow(DomainError);
    expect(() => toMilliUnits('abc')).toThrow(DomainError);
  });

  it('computes available quantity and low-stock status', () => {
    expect(computeAvailableQty('10.500', '3.250')).toBe('7.250');
    expect(isLowStock('5.000', '2.000', '3.000')).toBe(true);
    expect(isLowStock('5.000', '1.999', '3.000')).toBe(false);
    expect(isLowStock('1.000', '1.000', null)).toBe(false);
  });
});
