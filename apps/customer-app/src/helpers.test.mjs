import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createIdempotencyKey,
  formatMoney,
  formatPaymentLabel,
  formatStatusLabel,
  formatUnitPriceLabel,
  getDiscountPercent,
  groupByDayBucket,
  isActiveOrderStatus,
  parseDecimalMajorToMinor,
} from './helpers.ts';

describe('customer-app helpers', () => {
  it('converts major-unit decimal strings to exact integer minor units', () => {
    assert.equal(parseDecimalMajorToMinor('450.00'), 45000);
    assert.equal(parseDecimalMajorToMinor('99.5'), 9950);
    assert.equal(parseDecimalMajorToMinor('12'), 1200);
    assert.equal(parseDecimalMajorToMinor(19.99), 1999);
    assert.equal(parseDecimalMajorToMinor('invalid'), 0);
  });

  it('formats minor units as currency strings', () => {
    assert.equal(formatMoney(45000, 'BDT'), 'BDT 450.00');
    assert.equal(formatMoney(0, 'BDT'), 'BDT 0.00');
  });

  it('calculates discount percent only when compareAt exceeds selling', () => {
    assert.equal(getDiscountPercent(32000, 38000), 16);
    assert.equal(getDiscountPercent(32000, 32000), null);
    assert.equal(getDiscountPercent(32000, null), null);
  });

  it('formats order status and payment labels honestly', () => {
    assert.equal(formatStatusLabel('ready_for_pickup'), 'Ready for pickup');
    assert.equal(formatStatusLabel('dispatched'), 'Out for delivery');
    assert.equal(formatPaymentLabel('unpaid', 'pay_at_pickup', 'pickup'), 'Pay at pickup');
    assert.equal(formatPaymentLabel('unpaid', 'cod', 'delivery'), 'Cash on delivery');
    assert.equal(formatPaymentLabel('paid', 'cod', 'delivery'), 'Paid');
    assert.equal(formatPaymentLabel('refunded', 'cod', 'delivery'), 'Refunded');
  });

  it('generates distinct idempotency keys', () => {
    const a = createIdempotencyKey('mobile');
    const b = createIdempotencyKey('mobile');
    assert.match(a, /^mobile-/);
    assert.notEqual(a, b);
  });

  it('groups alerts by Today, Yesterday, and Earlier and checks active status', () => {
    const now = new Date('2026-12-29T12:00:00Z').getTime();
    const groups = groupByDayBucket(
      [
        { id: '1', createdAt: '2026-12-29T11:30:00Z' },
        { id: '2', createdAt: '2026-12-28T15:00:00Z' },
        { id: '3', createdAt: '2026-12-20T09:00:00Z' },
      ],
      now,
    );
    assert.deepEqual(
      groups.map((g) => [g.label, g.items.map((i) => i.id)]),
      [
        ['Today', ['1']],
        ['Yesterday', ['2']],
        ['Earlier', ['3']],
      ],
    );
    assert.equal(isActiveOrderStatus('ready_for_pickup'), true);
    assert.equal(isActiveOrderStatus('completed'), false);
    assert.equal(isActiveOrderStatus('cancelled'), false);
    assert.equal(formatUnitPriceLabel(32000, 'BDT', 'kg', '1 kg'), 'BDT 320.00 / 1 kg');
  });
});
