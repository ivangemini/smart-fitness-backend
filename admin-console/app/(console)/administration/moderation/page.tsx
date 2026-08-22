'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { formatDateTimeRu, statusLabelRu } from '@/lib/ru-ui';

type ReportStatus = 'received' | 'reviewing' | 'actioned' | 'dismissed';
type Report = {
  id: string;
  targetType: 'profile' | 'workout_post' | 'workout_comment';
  reason: string;
  status: ReportStatus;
  createdAt: string;
  updatedAt: string;
};
type QueueResponse = { reports: Report[] };

const errorMessage = async (response: Response, fallback: string) => {
  const value = (await response.json().catch(() => null)) as {
    message?: string;
    error?: string;
  } | null;
  return value?.message || value?.error || fallback;
};

export default function ModerationAdministrationPage() {
  const router = useRouter();
  const [status, setStatus] = useState<ReportStatus>('received');
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/social/reports?status=${encodeURIComponent(status)}&limit=50`,
        { cache: 'no-store' },
      );
      if (response.status === 401) {
        router.replace('/login');
        return;
      }
      if (response.status === 403) {
        setReports([]);
        setError('У вашей роли нет права на действия модерации.');
        return;
      }
      if (!response.ok)
        throw new Error(
          await errorMessage(response, 'Не удалось загрузить очередь.'),
        );
      setReports(((await response.json()) as QueueResponse).reports);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось загрузить очередь.',
      );
    } finally {
      setLoading(false);
    }
  }, [router, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const transition = async (
    report: Report,
    toStatus: ReportStatus,
    reasonCode: string,
  ) => {
    if (toStatus === 'actioned' || toStatus === 'dismissed') {
      const confirmed = window.confirm(
        toStatus === 'actioned'
          ? `Применить меры по жалобе ${report.id}? Это зафиксирует решение модерации.`
          : `Отклонить жалобу ${report.id}? Это зафиксирует решение «нарушения нет».`,
      );
      if (!confirmed) return;
    }

    setBusy(report.id);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/social/reports/${encodeURIComponent(report.id)}/transition`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ toStatus, reasonCode }),
        },
      );
      if (!response.ok) {
        throw new Error(
          await errorMessage(response, 'Не удалось изменить статус жалобы.'),
        );
      }
      await load();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось изменить статус жалобы.',
      );
    } finally {
      setBusy(null);
    }
  };

  const restriction = async (report: Report, action: 'hide' | 'restore') => {
    const confirmed = window.confirm(
      action === 'hide'
        ? `Скрыть объект по жалобе ${report.id}? Контент станет недоступен пользователям.`
        : `Восстановить объект по жалобе ${report.id}? Контент снова станет доступен пользователям.`,
    );
    if (!confirmed) return;

    setBusy(report.id);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/social/reports/${encodeURIComponent(report.id)}/restriction`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            action,
            reason: action === 'hide' ? 'policy_violation' : 'manual_restore',
          }),
        },
      );
      if (!response.ok) {
        throw new Error(
          await errorMessage(response, 'Не удалось изменить ограничение.'),
        );
      }
      await load();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось изменить ограничение.',
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Администрирование · Доверие и безопасность</p>
          <h1>Управление модерацией</h1>
          <p className="muted">
            Действия с жалобами и ограничениями соцсети доступны только ролям с
            соответствующим разрешением. Тексты жалоб и пользовательский контент
            на этот экран не передаются.
          </p>
        </div>
        <div className="page-header-actions">
          <Link className="secondary" href="/administration">
            Администрирование
          </Link>
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
            type="button"
          >
            {loading ? 'Обновляем…' : 'Обновить'}
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}

      <section className="panel">
        <div className="filter-bar">
          <label className="muted small" htmlFor="moderation-status">
            Очередь
          </label>
          <select
            id="moderation-status"
            onChange={(event) => setStatus(event.target.value as ReportStatus)}
            value={status}
          >
            <option value="received">Получено</option>
            <option value="reviewing">На проверке</option>
            <option value="actioned">Обработано</option>
            <option value="dismissed">Отклонено</option>
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Жалоба</th>
                <th scope="col">Объект</th>
                <th scope="col">Причина</th>
                <th scope="col">Обновлено</th>
                <th scope="col">Действия</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((report) => {
                const isBusy = busy === report.id;
                return (
                  <tr key={report.id}>
                    <td className="mono-value">{report.id}</td>
                    <td>{statusLabelRu(report.targetType)}</td>
                    <td>{report.reason}</td>
                    <td>{formatDateTimeRu(report.updatedAt)}</td>
                    <td>
                      <div className="page-header-actions">
                        {report.status === 'received' ? (
                          <button
                            className="secondary"
                            disabled={isBusy}
                            onClick={() =>
                              void transition(report, 'reviewing', 'triage')
                            }
                            type="button"
                          >
                            Взять в работу
                          </button>
                        ) : null}
                        {report.status === 'reviewing' ? (
                          <>
                            <button
                              className="secondary"
                              disabled={isBusy}
                              onClick={() =>
                                void transition(
                                  report,
                                  'actioned',
                                  'policy_violation',
                                )
                              }
                              type="button"
                            >
                              Применить меры
                            </button>
                            <button
                              className="secondary"
                              disabled={isBusy}
                              onClick={() =>
                                void transition(
                                  report,
                                  'dismissed',
                                  'no_violation',
                                )
                              }
                              type="button"
                            >
                              Отклонить
                            </button>
                          </>
                        ) : null}
                        {report.status === 'actioned' ||
                        report.status === 'dismissed' ? (
                          <button
                            className="secondary"
                            disabled={isBusy}
                            onClick={() =>
                              void transition(report, 'reviewing', 'reopened')
                            }
                            type="button"
                          >
                            Переоткрыть
                          </button>
                        ) : null}
                        <button
                          className="secondary"
                          disabled={isBusy}
                          onClick={() => void restriction(report, 'hide')}
                          type="button"
                        >
                          Скрыть
                        </button>
                        <button
                          className="secondary"
                          disabled={isBusy}
                          onClick={() => void restriction(report, 'restore')}
                          type="button"
                        >
                          Восстановить
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!loading && reports.length === 0 ? (
          <div className="empty-state">В этой очереди жалоб нет.</div>
        ) : null}
      </section>
    </>
  );
}
