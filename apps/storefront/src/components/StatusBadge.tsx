import { formatStatusLabel } from '../lib/money';
import type { OrderStatusHistoryItem } from '../lib/types';

const STATUS_META: Record<string, { tone: string; step: number }> = {
  pending: { tone: 'amber', step: 0 },
  confirmed: { tone: 'primary', step: 1 },
  processing: { tone: 'primary', step: 2 },
  ready_for_pickup: { tone: 'blue', step: 3 },
  dispatched: { tone: 'blue', step: 3 },
  completed: { tone: 'green', step: 4 },
  cancelled: { tone: 'red', step: -1 },
};

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { tone: 'neutral', step: 0 };
  return (
    <span className={`status-badge status-${meta.tone}`}>
      <span className="status-dot" aria-hidden="true" />
      {formatStatusLabel(status)}
    </span>
  );
}

export function OrderTimeline({
  status,
  fulfillmentMethod,
  history,
}: {
  status: string;
  fulfillmentMethod: string;
  history?: OrderStatusHistoryItem[];
}) {
  const currentStep = STATUS_META[status]?.step ?? 0;
  const steps = [
    'Placed',
    'Confirmed',
    'Preparing',
    fulfillmentMethod === 'pickup' ? 'Ready' : 'On the way',
    'Done',
  ];

  return (
    <div className="timeline">
      {currentStep === -1 ? (
        <div className="cancelled-bar">This order was cancelled.</div>
      ) : (
        <ol className="timeline-track" aria-label="Order progress">
          {steps.map((label, idx) => {
            const done = idx <= currentStep;
            return (
              <li key={label} className={`timeline-step ${done ? 'is-done' : ''}`}>
                <div className="timeline-node-row" aria-hidden="true">
                  <span
                    className={`timeline-line ${idx === 0 ? 'is-empty' : done ? 'is-done' : ''}`}
                  />
                  <span className="timeline-dot" />
                  <span
                    className={`timeline-line ${idx === steps.length - 1 ? 'is-empty' : idx < currentStep ? 'is-done' : ''}`}
                  />
                </div>
                <span className="timeline-label">{label}</span>
              </li>
            );
          })}
        </ol>
      )}

      {history && history.length > 0 && (
        <ol className="history-list" aria-label="Order status history">
          {history.map((event, idx) => (
            <li
              key={event.id}
              className={`history-item ${idx === history.length - 1 ? 'is-latest' : ''}`}
            >
              <span className="history-rail" aria-hidden="true">
                <span className="history-dot" />
                {idx < history.length - 1 && <span className="history-line" />}
              </span>
              <div className="history-body">
                <div className="history-head">
                  <strong>{formatStatusLabel(event.toStatus)}</strong>
                  <time dateTime={event.createdAt} className="tabular">
                    {new Date(event.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </div>
                {event.reason && <p>{event.reason}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
