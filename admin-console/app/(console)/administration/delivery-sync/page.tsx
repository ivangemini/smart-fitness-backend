'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { statusLabelRu } from '@/lib/ru-ui';

type DeliveryJob = {
  id: string;
  status: 'retryable' | 'terminal';
  attemptCount: number;
  lastErrorCode: string | null;
  updatedAt: string;
  hasActiveRegistration: boolean;
};
type SyncConflict = {
  id: string;
  entityType: string;
  conflictType: string;
  expectedConflictRevision: number;
  expectedRemoteRevision: number;
  localState: 'present' | 'deleted';
  remoteState: 'present' | 'deleted';
  updatedAt: string;
};

type JobsResponse = { jobs: DeliveryJob[] };
type ConflictsResponse = { conflicts: SyncConflict[] };

const readError = async (response: Response, fallback: string) => {
  const value = (await response.json().catch(() => null)) as {
    message?: string;
    error?: string;
  } | null;
  return value?.message || value?.error || fallback;
};

export default function DeliverySyncAdministrationPage() {
  const router = useRouter();
  const [jobs, setJobs] = useState<DeliveryJob[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let jobsForbidden = false;
      const jobsResponse = await fetch('/api/admin/delivery/jobs?limit=50', {
        cache: 'no-store',
      });
      if (jobsResponse.status === 401) {
        router.replace('/login');
        return;
      }
      if (jobsResponse.ok) {
        setJobs(((await jobsResponse.json()) as JobsResponse).jobs);
      } else if (jobsResponse.status === 403) {
        jobsForbidden = true;
        setJobs([]);
      } else {
        throw new Error(
          await readError(
            jobsResponse,
            'Не удалось загрузить очередь доставки.',
          ),
        );
      }

      let conflictsForbidden = false;
      const conflictsResponse = await fetch(
        '/api/admin/sync/conflicts?limit=50',
        { cache: 'no-store' },
      );
      if (conflictsResponse.status === 401) {
        router.replace('/login');
        return;
      }
      if (conflictsResponse.ok) {
        setConflicts(
          ((await conflictsResponse.json()) as ConflictsResponse).conflicts,
        );
      } else if (conflictsResponse.status === 403) {
        conflictsForbidden = true;
        setConflicts([]);
      } else {
        throw new Error(
          await readError(
            conflictsResponse,
            'Не удалось загрузить очередь синхронизации.',
          ),
        );
      }

      if (jobsForbidden && conflictsForbidden) {
        setError(
          'У вашей роли нет прав на действия доставки или синхронизации.',
        );
      }
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось загрузить операционные очереди.',
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const deliveryAction = async (
    jobId: string,
    action: 'retry' | 'invalidate-registration',
  ) => {
    if (action === 'invalidate-registration') {
      const confirmed = window.confirm(
        `Аннулировать push-регистрацию для задания ${jobId}? Устройство перестанет получать push до повторной регистрации.`,
      );
      if (!confirmed) return;
    }

    setBusy(`delivery:${jobId}`);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/delivery/jobs/${encodeURIComponent(jobId)}/${action}`,
        { method: 'POST' },
      );
      if (!response.ok)
        throw new Error(
          await readError(response, 'Не удалось выполнить действие доставки.'),
        );
      await load();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось выполнить действие доставки.',
      );
    } finally {
      setBusy(null);
    }
  };

  const resolveConflict = async (
    conflict: SyncConflict,
    choice: 'keep_local' | 'keep_remote',
  ) => {
    const confirmed = window.confirm(
      choice === 'keep_local'
        ? `Разрешить конфликт ${conflict.id} в пользу локального состояния? Удалённое состояние будет отброшено для этого конфликта.`
        : `Разрешить конфликт ${conflict.id} в пользу удалённого состояния? Локальное состояние будет отброшено для этого конфликта.`,
    );
    if (!confirmed) return;

    setBusy(`sync:${conflict.id}`);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/sync/conflicts/${encodeURIComponent(conflict.id)}/resolve`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            expectedConflictRevision: conflict.expectedConflictRevision,
            expectedRemoteRevision: conflict.expectedRemoteRevision,
            choice,
          }),
        },
      );
      if (!response.ok)
        throw new Error(
          await readError(
            response,
            'Не удалось разрешить конфликт синхронизации.',
          ),
        );
      await load();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось разрешить конфликт синхронизации.',
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Администрирование · Надёжность</p>
          <h1>Доставка и синхронизация</h1>
          <p className="muted">
            Контролируемое восстановление push-доставки и разрешение конфликтов.
            Тексты уведомлений, токены, ID устройств и sync-payload на этот
            экран не передаются.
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

      <section className="panel users-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Восстановление push</p>
            <h2>Задания со сбоями</h2>
          </div>
          <span className="muted small">Записей: {jobs.length}</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Задание</th>
                <th scope="col">Состояние</th>
                <th scope="col">Попытки</th>
                <th scope="col">Ошибка</th>
                <th scope="col">Регистрация</th>
                <th scope="col">Действия</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => {
                const isBusy = busy === `delivery:${job.id}`;
                return (
                  <tr key={job.id}>
                    <td className="mono-value">{job.id}</td>
                    <td>{statusLabelRu(job.status)}</td>
                    <td>{job.attemptCount}</td>
                    <td>{job.lastErrorCode ?? '—'}</td>
                    <td>
                      {job.hasActiveRegistration ? 'Активна' : 'Неактивна'}
                    </td>
                    <td>
                      <div className="page-header-actions">
                        <button
                          className="secondary"
                          disabled={isBusy || !job.hasActiveRegistration}
                          onClick={() => void deliveryAction(job.id, 'retry')}
                          type="button"
                        >
                          Повторить сейчас
                        </button>
                        <button
                          className="secondary"
                          disabled={isBusy}
                          onClick={() =>
                            void deliveryAction(
                              job.id,
                              'invalidate-registration',
                            )
                          }
                          type="button"
                        >
                          Аннулировать регистрацию
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!loading && jobs.length === 0 ? (
          <div className="empty-state">Заданий доставки со сбоями нет.</div>
        ) : null}
      </section>

      <section className="panel users-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Синхронизация</p>
            <h2>Разрешимые конфликты</h2>
          </div>
          <span className="muted small">Записей: {conflicts.length}</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Конфликт</th>
                <th scope="col">Сущность</th>
                <th scope="col">Локально</th>
                <th scope="col">Удалённо</th>
                <th scope="col">Ревизии</th>
                <th scope="col">Действия</th>
              </tr>
            </thead>
            <tbody>
              {conflicts.map((conflict) => {
                const isBusy = busy === `sync:${conflict.id}`;
                return (
                  <tr key={conflict.id}>
                    <td className="mono-value">{conflict.id}</td>
                    <td>{conflict.entityType}</td>
                    <td>{statusLabelRu(conflict.localState)}</td>
                    <td>{statusLabelRu(conflict.remoteState)}</td>
                    <td>
                      {conflict.expectedConflictRevision} /{' '}
                      {conflict.expectedRemoteRevision}
                    </td>
                    <td>
                      <div className="page-header-actions">
                        <button
                          className="secondary"
                          disabled={isBusy}
                          onClick={() =>
                            void resolveConflict(conflict, 'keep_local')
                          }
                          type="button"
                        >
                          Оставить локальную
                        </button>
                        <button
                          className="secondary"
                          disabled={isBusy}
                          onClick={() =>
                            void resolveConflict(conflict, 'keep_remote')
                          }
                          type="button"
                        >
                          Оставить удалённую
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!loading && conflicts.length === 0 ? (
          <div className="empty-state">
            Безопасно разрешимых конфликтов нет.
          </div>
        ) : null}
      </section>
    </>
  );
}
