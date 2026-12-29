import { buildOrderNotificationCopy } from './notifications.service';

describe('buildOrderNotificationCopy', () => {
  it('builds distinct notification copy for every order status', () => {
    expect(buildOrderNotificationCopy('pending', 'ORD-101', 'pickup')).toEqual({
      type: 'order.placed',
      title: 'Order #ORD-101 received',
      body: 'Your order was sent to the store and is waiting for confirmation.',
    });
    expect(buildOrderNotificationCopy('confirmed', 'ORD-101', 'pickup').type).toBe(
      'order.confirmed',
    );
    expect(buildOrderNotificationCopy('processing', 'ORD-101', 'pickup').type).toBe(
      'order.processing',
    );
    expect(buildOrderNotificationCopy('ready_for_pickup', 'ORD-101', 'pickup').title).toContain(
      'ready for pickup',
    );
    expect(buildOrderNotificationCopy('dispatched', 'ORD-101', 'delivery').title).toContain(
      'out for delivery',
    );
    expect(buildOrderNotificationCopy('completed', 'ORD-101', 'pickup').body).toContain(
      'picking up',
    );
    expect(buildOrderNotificationCopy('completed', 'ORD-101', 'delivery').body).toContain(
      'delivered',
    );
    expect(buildOrderNotificationCopy('cancelled', 'ORD-101', 'delivery').type).toBe(
      'order.cancelled',
    );
  });
});
