import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatMoney,
  formatPaymentLabel,
  formatStatusLabel,
  formatUnitPriceLabel,
  getDiscountPercent,
  groupByDayBucket,
  isActiveOrderStatus,
  parseDecimalMajorToMinor,
} from './money.ts';

describe('storefront money helpers', () => {
  it('converts major-unit decimal strings into exact integer minor units', () => {
    assert.equal(parseDecimalMajorToMinor('450.00'), 45000);
    assert.equal(parseDecimalMajorToMinor('125.5'), 12550);
    assert.equal(parseDecimalMajorToMinor('0.99'), 99);
    assert.equal(parseDecimalMajorToMinor('bad'), 0);
  });

  it('formats currency, discounts, statuses, and honest payment labels', () => {
    assert.equal(formatMoney(76000, 'BDT'), 'BDT 760.00');
    assert.equal(getDiscountPercent(76000, 82000), 7);
    assert.equal(getDiscountPercent(76000, null), null);
    assert.equal(formatStatusLabel('processing'), 'Preparing');
    assert.equal(formatPaymentLabel('unpaid', 'cod', 'delivery'), 'Cash on delivery');
    assert.equal(formatPaymentLabel('paid', 'pay_at_pickup', 'pickup'), 'Paid');
  });

  it('groups alerts by day bucket, detects active orders, and formats unit prices', () => {
    const now = new Date('2026-12-29T12:00:00Z').getTime();
    const groups = groupByDayBucket(
      [
        { id: '1', createdAt: '2026-12-29T10:00:00Z' },
        { id: '2', createdAt: '2026-12-28T10:00:00Z' },
        { id: '3', createdAt: '2026-12-21T10:00:00Z' },
      ],
      now,
    );
    assert.deepEqual(
      groups.map((g) => g.label),
      ['Today', 'Yesterday', 'Earlier'],
    );
    assert.equal(isActiveOrderStatus('pending'), true);
    assert.equal(isActiveOrderStatus('completed'), false);
    assert.equal(formatUnitPriceLabel(11000, 'BDT', 'L', null), 'BDT 110.00 / L');
  });
});
