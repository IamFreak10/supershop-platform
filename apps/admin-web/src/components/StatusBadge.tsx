import { formatOrderStatus } from '../lib/format';

export function OrderStatusBadge({ status }: { status: string }) {
  const tone =
    status === 'pending'
      ? 'badge-amber'
      : status === 'confirmed' || status === 'processing'
        ? 'badge-teal'
        : status === 'ready_for_pickup' || status === 'dispatched'
          ? 'badge-blue'
          : status === 'completed'
            ? 'badge-green'
            : status === 'cancelled'
              ? 'badge-red'
              : 'badge-neutral';
  return <span className={`badge ${tone}`}>{formatOrderStatus(status)}</span>;
}

export function ActiveBadge({
  active,
  trueLabel = 'Active',
  falseLabel = 'Hidden',
}: {
  active: boolean;
  trueLabel?: string;
  falseLabel?: string;
}) {
  return (
    <span className={`badge ${active ? 'badge-green' : 'badge-neutral'}`}>
      {active ? trueLabel : falseLabel}
    </span>
  );
}
