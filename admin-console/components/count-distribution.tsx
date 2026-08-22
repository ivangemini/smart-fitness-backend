import type { AdminCountByKey } from '@/lib/admin-types';
import { labelForCountKeyRu, ruNumber } from '@/lib/ru-ui';

const number = ruNumber;

const labelFor = (key: string): string => labelForCountKeyRu(key);

export function CountDistribution({
  items,
  emptyLabel = 'Пока нет записей.',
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
