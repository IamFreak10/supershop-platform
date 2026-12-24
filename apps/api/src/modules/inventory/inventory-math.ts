import { DomainError } from '../../common/errors/domain-error';

const SCALE = 1000n;
const DECIMAL_PATTERN = /^(-)?(\d+)(?:\.(\d{1,3}))?$/;

/**
 * Converts a decimal string with up to 3 fractional digits into exact integer milli-units.
 * Avoids JavaScript floating-point rounding drift for numeric(12,3) inventory quantities.
 */
export function toMilliUnits(value: string): bigint {
  const trimmed = value.trim();
  const match = DECIMAL_PATTERN.exec(trimmed);
  if (!match || match[2] === undefined) {
    throw DomainError.badRequest(`Invalid quantity decimal: "${value}".`);
  }
  const negative = match[1] === '-';
  const integerPart = BigInt(match[2]);
  const fractionalPadded = (match[3] ?? '').padEnd(3, '0');
  const fractionalPart = BigInt(fractionalPadded);
  const magnitude = integerPart * SCALE + fractionalPart;
  return negative ? -magnitude : magnitude;
}

/**
 * Formats integer milli-units back into a canonical decimal string with 3 fractional digits.
 */
export function fromMilliUnits(milli: bigint): string {
  const negative = milli < 0n;
  const abs = negative ? -milli : milli;
  const integerPart = abs / SCALE;
  const fractionalPart = abs % SCALE;
  const formatted = `${integerPart}.${fractionalPart.toString().padStart(3, '0')}`;
  return negative && abs > 0n ? `-${formatted}` : formatted;
}

export function normalizeQuantityDecimal(value: string): string {
  return fromMilliUnits(toMilliUnits(value));
}

export function computeAvailableQty(onHandQty: string, reservedQty: string): string {
  return fromMilliUnits(toMilliUnits(onHandQty) - toMilliUnits(reservedQty));
}

export function isLowStock(
  onHandQty: string,
  reservedQty: string,
  lowStockThreshold: string | null,
): boolean {
  if (lowStockThreshold === null) {
    return false;
  }
  const available = toMilliUnits(onHandQty) - toMilliUnits(reservedQty);
  return available <= toMilliUnits(lowStockThreshold);
}
