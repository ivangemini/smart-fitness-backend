import type { AdminCountByKey } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

const labelFor = (key: string): string =>
  key
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

export function CountDistribution({
  items,
  emptyLabel = 'No records yet.',
}: {
  items: AdminCountByKey[];
  emptyLabel?: string;
}) {
  if (items.length === 0) {
    return <p className="muted small">{emptyLabel}</p>;
  }

  const maxCount = Math.max(1, ...items.map((item) => item.count));

  return (
    <div className="distribution-list">
      {items.map((item) => (
        <div className="distribution-row" key={item.key}>
          <div className="distribution-copy">
            <span>{labelFor(item.key)}</span>
            <strong>{number.format(item.count)}</strong>
          </div>
          <div className="distribution-track">
            <span
              style={{
                width: `${Math.max(4, (item.count / maxCount) * 100)}%`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
