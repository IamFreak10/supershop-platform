import { canTransitionOrder, FULFILLMENT_TRANSITIONS } from './fulfillment.service';

describe('fulfillment state machine', () => {
  it('allows the pickup lifecycle', () => {
    expect(canTransitionOrder('pending', 'confirmed')).toBe(true);
    expect(canTransitionOrder('confirmed', 'processing')).toBe(true);
    expect(canTransitionOrder('processing', 'ready_for_pickup')).toBe(true);
    expect(canTransitionOrder('ready_for_pickup', 'completed')).toBe(true);
  });

  it('allows the delivery lifecycle', () => {
    expect(canTransitionOrder('processing', 'dispatched')).toBe(true);
    expect(canTransitionOrder('dispatched', 'completed')).toBe(true);
  });

  it('rejects skips, reversals, and terminal-state changes', () => {
    expect(canTransitionOrder('pending', 'processing')).toBe(false);
    expect(canTransitionOrder('confirmed', 'ready_for_pickup')).toBe(false);
    expect(canTransitionOrder('completed', 'processing')).toBe(false);
    expect(canTransitionOrder('cancelled', 'confirmed')).toBe(false);
    expect(FULFILLMENT_TRANSITIONS.completed).toEqual([]);
  });
});
