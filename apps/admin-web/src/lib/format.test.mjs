import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatMoneyDecimal,
  formatMoneyMinor,
  formatOrderStatus,
  formatPaymentLabel,
  formatRelativeTime,
  getNextOrderActions,
  slugify,
} from './format.ts';

describe('admin-web format helpers', () => {
  it('formats minor and decimal money values cleanly', () => {
    assert.equal(formatMoneyMinor(45000), 'BDT 450.00');
    assert.equal(formatMoneyDecimal('320.5'), 'BDT 320.50');
    assert.equal(formatMoneyDecimal('bad'), 'BDT 0.00');
  });

  it('generates valid lowercase kebab slugs', () => {
    assert.equal(slugify('Red Gala Apples (1 kg)'), 'red-gala-apples-1-kg');
    assert.equal(slugify('  Dairy & Eggs  '), 'dairy-eggs');
  });

  it('returns honest payment and status labels', () => {
    assert.equal(formatOrderStatus('ready_for_pickup'), 'Ready for pickup');
    assert.equal(formatPaymentLabel('unpaid', 'pay_at_pickup', 'pickup'), 'Pay at pickup');
    assert.equal(formatPaymentLabel('unpaid', 'cod', 'delivery'), 'Cash on delivery');
    assert.equal(formatPaymentLabel('paid', 'cod', 'delivery'), 'Paid');
  });

  it('maps fulfillment actions accurately per method', () => {
    const pickupReady = getNextOrderActions('ready_for_pickup', 'pickup');
    assert.equal(pickupReady[0]?.target, 'completed');
    assert.equal(pickupReady[0]?.requiresHandoverCode, true);

    const deliveryProcessing = getNextOrderActions('processing', 'delivery');
    assert.equal(deliveryProcessing[0]?.target, 'dispatched');
  });

  it('formats relative timestamps', () => {
    const now = new Date('2026-12-29T12:00:00Z').getTime();
    assert.equal(formatRelativeTime('2026-12-29T11:59:45Z', now), 'Just now');
    assert.equal(formatRelativeTime('2026-12-29T11:42:00Z', now), '18m ago');
    assert.equal(formatRelativeTime('2026-12-29T09:00:00Z', now), '3h ago');
  });
});
