'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';

import type { AdminAuditResponse, AdminRole } from '@/lib/control-plane-types';
import { formatDateTimeRu, statusLabelRu } from '@/lib/ru-ui';

const pageSize = 25;
const roleOptions: AdminRole[] = [
  'owner',
  'admin',
  'moderator',
  'support',
  'editor',
];
const outcomeOptions = ['succeeded', 'rejected', 'failed'] as const;
type AuditOutcome = (typeof outcomeOptions)[number];

type AuditFilters = {
  actorRole?: AdminRole;
  outcome?: AuditOutcome;
  action?: string;
  targetType?: string;
  targetId?: string;
  requestId?: string;
};

const shortId = (value: string | null): string => {
  if (!value) return '—';
  if (value.length <= 18) return value;
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
};

const appendFilter = (
  params: URLSearchParams,
  key: keyof AuditFilters,
  value: string | undefined,
) => {
  if (value) params.set(key, value);
};

export default function AuditAdministrationPage() {
  const router = useRouter();
  const [audit, setAudit] = useState<AdminAuditResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [appliedFilters, setAppliedFilters] = useState<AuditFilters>({});
  const [actorRole, setActorRole] = useState<'' | AdminRole>('');
  const [outcome, setOutcome] = useState<'' | AuditOutcome>('');
  const [action, setAction] = useState('');
  const [targetType, setTargetType] = useState('');
  const [targetId, setTargetId] = useState('');
  const [requestId, setRequestId] = useState('');

  const load = useCallback(
    async (nextOffset: number, filters: AuditFilters) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          limit: String(pageSize),
          offset: String(nextOffset),
        });
        appendFilter(params, 'actorRole', filters.actorRole);
        appendFilter(params, 'outcome', filters.outcome);
        appendFilter(params, 'action', filters.action);
        appendFilter(params, 'targetType', filters.targetType);
        appendFilter(params, 'targetId', filters.targetId);
        appendFilter(params, 'requestId', filters.requestId);

        const response = await fetch(`/api/admin/audit?${params.toString()}`, {
          cache: 'no-store',
        });
        if (response.status === 401) {
          router.replace('/login');
          return;
        }
        if (response.status === 403) {
          setAudit(null);
          setError(
            'У вашей роли нет права на просмотр административного аудита.',
          );
          return;
        }
        if (!response.ok) throw new Error('audit request failed');

        setAudit((await response.json()) as AdminAuditResponse);
        setOffset(nextOffset);
      } catch {
        setError('Не удалось загрузить административный аудит.');
      } finally {
        setLoading(false);
      }
    },
    [router],
  );

  useEffect(() => {
    void load(0, {});
  }, [load]);

  const applyFilters = async (event: FormEvent) => {
    event.preventDefault();
    const filters: AuditFilters = {
      ...(actorRole ? { actorRole } : {}),
      ...(outcome ? { outcome } : {}),
      ...(action.trim() ? { action: action.trim() } : {}),
      ...(targetType.trim() ? { targetType: targetType.trim() } : {}),
      ...(targetId.trim() ? { targetId: targetId.trim() } : {}),
      ...(requestId.trim() ? { requestId: requestId.trim() } : {}),
    };
    setAppliedFilters(filters);
    await load(0, filters);
  };

  const resetFilters = async () => {
    setActorRole('');
    setOutcome('');
    setAction('');
    setTargetType('');
    setTargetId('');
    setRequestId('');
    setAppliedFilters({});
    await load(0, {});
  };

  const events = audit?.events ?? [];
  const hasPrevious = offset > 0;
  const hasNext = events.length === pageSize;
  const pageStart = events.length === 0 ? 0 : offset + 1;
  const pageEnd = offset + events.length;

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Администрирование · Контроль</p>
          <h1>Аудит действий</h1>
          <p className="muted">
            Фильтруемый журнал административных операций. Поиск выполняется на
            сервере; содержимое metadata здесь намеренно не раскрывается.
          </p>
        </div>
        <div className="page-header-actions">
          <Link className="secondary" href="/administration">
            Администрирование
          </Link>
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load(offset, appliedFilters)}
            type="button"
          >
            {loading ? 'Обновляем…' : 'Обновить'}
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}

      <section className="panel users-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Фильтры</p>
            <h2>События административного журнала</h2>
          </div>
          <span className="muted small">
            Показано {pageStart}–{pageEnd}
          </span>
        </div>

        <form className="filter-bar" onSubmit={applyFilters}>
          <select
            aria-label="Роль оператора"
            onChange={(event) =>
              setActorRole(event.target.value as '' | AdminRole)
            }
            value={actorRole}
          >
            <option value="">Все роли</option>
            {roleOptions.map((role) => (
              <option key={role} value={role}>
                {statusLabelRu(role)}
              </option>
            ))}
          </select>
          <select
            aria-label="Результат действия"
            onChange={(event) =>
              setOutcome(event.target.value as '' | AuditOutcome)
            }
            value={outcome}
          >
            <option value="">Все результаты</option>
            {outcomeOptions.map((value) => (
              <option key={value} value={value}>
                {statusLabelRu(value)}
              </option>
            ))}
          </select>
          <input
            aria-label="Код действия"
            onChange={(event) => setAction(event.target.value)}
            placeholder="action, например rbac.assignment.set"
            value={action}
          />
          <input
            aria-label="Тип цели"
            onChange={(event) => setTargetType(event.target.value)}
            placeholder="target type"
            value={targetType}
          />
          <input
            aria-label="ID цели"
            onChange={(event) => setTargetId(event.target.value)}
            placeholder="target ID"
            value={targetId}
          />
          <input
            aria-label="Request ID"
            onChange={(event) => setRequestId(event.target.value)}
            placeholder="request ID"
            value={requestId}
          />
          <button className="secondary" disabled={loading} type="submit">
            Применить
          </button>
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void resetFilters()}
            type="button"
          >
            Сбросить
          </button>
        </form>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Время</th>
                <th scope="col">Оператор</th>
                <th scope="col">Действие</th>
                <th scope="col">Цель</th>
                <th scope="col">Результат</th>
                <th scope="col">Request ID</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td>{formatDateTimeRu(event.createdAt)}</td>
                  <td>
                    <span className="account-primary">
                      <strong>{statusLabelRu(event.actorRole)}</strong>
                      <span
                        className="mono-value"
                        title={event.actorUserId ?? undefined}
                      >
                        {shortId(event.actorUserId)}
                      </span>
                    </span>
                  </td>
                  <td className="mono-value">{event.action}</td>
                  <td className="mono-value">
                    {event.targetType}:{shortId(event.targetId)}
                  </td>
                  <td>{statusLabelRu(event.outcome)}</td>
                  <td className="mono-value" title={event.requestId}>
                    {shortId(event.requestId)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!loading && events.length === 0 ? (
          <div className="empty-state">Событий по выбранным фильтрам нет.</div>
        ) : null}

        <div className="page-header-actions">
          <button
            className="secondary"
            disabled={loading || !hasPrevious}
            onClick={() =>
              void load(Math.max(0, offset - pageSize), appliedFilters)
            }
            type="button"
          >
            Назад
          </button>
          <button
            className="secondary"
            disabled={loading || !hasNext}
            onClick={() => void load(offset + pageSize, appliedFilters)}
            type="button"
          >
            Дальше
          </button>
        </div>
      </section>
    </>
  );
}
