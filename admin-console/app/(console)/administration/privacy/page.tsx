'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { formatDateTimeRu, statusLabelRu } from '@/lib/ru-ui';

type ExportArtifact = {
  artifactReference: string;
  state: string;
  failureCode: string | null;
  expiresAt: string;
  updatedAt: string;
  cleanupStatus: string | null;
  cleanupDueAt: string | null;
  cleanupAttemptCount: number | null;
  cleanupLastErrorCode: string | null;
};
type BlockedDeletion = {
  requestId: string;
  blockerCode: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
};
type ExportsResponse = { artifacts: ExportArtifact[] };
type DeletionsResponse = { receipts: BlockedDeletion[] };

const readError = async (response: Response, fallback: string) => {
  const value = (await response.json().catch(() => null)) as {
    message?: string;
    error?: string;
  } | null;
  return value?.message || value?.error || fallback;
};

export default function PrivacyAdministrationPage() {
  const router = useRouter();
  const [artifacts, setArtifacts] = useState<ExportArtifact[]>([]);
  const [deletions, setDeletions] = useState<BlockedDeletion[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const exportsResponse = await fetch(
        '/api/admin/privacy/exports?limit=50',
        { cache: 'no-store' },
      );
      if (exportsResponse.status === 401) {
        router.replace('/login');
        return;
      }
      if (exportsResponse.status === 403) {
        setArtifacts([]);
        setDeletions([]);
        setError('У вашей роли нет права на операции с приватностью.');
        return;
      }
      if (!exportsResponse.ok) {
        throw new Error(
          await readError(
            exportsResponse,
            'Не удалось загрузить очередь экспортов.',
          ),
        );
      }
      setArtifacts(
        ((await exportsResponse.json()) as ExportsResponse).artifacts,
      );

      const deletionsResponse = await fetch(
        '/api/admin/privacy/deletions/blocked?limit=50',
        { cache: 'no-store' },
      );
      if (deletionsResponse.status === 401) {
        router.replace('/login');
        return;
      }
      if (deletionsResponse.status === 403) {
        setArtifacts([]);
        setDeletions([]);
        setError('У вашей роли нет права на операции с приватностью.');
        return;
      }
      if (!deletionsResponse.ok) {
        throw new Error(
          await readError(
            deletionsResponse,
            'Не удалось загрузить очередь удаления.',
          ),
        );
      }
      setDeletions(
        ((await deletionsResponse.json()) as DeletionsResponse).receipts,
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось загрузить очереди приватности.',
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const artifactAction = async (
    artifactReference: string,
    action: 'revoke' | 'schedule-cleanup',
  ) => {
    const confirmed = window.confirm(
      action === 'revoke'
        ? `Отозвать экспорт ${artifactReference}? Пользователь потеряет доступ к этому артефакту.`
        : `Запланировать очистку экспорта ${artifactReference}? Артефакт будет удалён штатным cleanup-процессом.`,
    );
    if (!confirmed) return;

    setBusy(`artifact:${artifactReference}`);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/privacy/exports/${encodeURIComponent(artifactReference)}/${action}`,
        { method: 'POST' },
      );
      if (!response.ok)
        throw new Error(
          await readError(
            response,
            'Не удалось выполнить действие с экспортом.',
          ),
        );
      await load();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось выполнить действие с экспортом.',
      );
    } finally {
      setBusy(null);
    }
  };

  const retryDeletion = async (requestId: string) => {
    const confirmed = window.confirm(
      `Повторить проверки очистки для запроса ${requestId}? Если блокирующие условия сняты, штатный процесс удаления сможет продолжиться.`,
    );
    if (!confirmed) return;

    setBusy(`deletion:${requestId}`);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/privacy/deletions/${encodeURIComponent(requestId)}/retry-cleanup`,
        { method: 'POST' },
      );
      if (!response.ok)
        throw new Error(
          await readError(response, 'Не удалось повторить очистку удаления.'),
        );
      await load();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось повторить очистку удаления.',
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Администрирование · Приватность</p>
          <h1>Управление приватностью</h1>
          <p className="muted">
            Отзыв экспортов, планирование очистки по сроку хранения и
            восстановление заблокированных процедур удаления. Админка не может
            обходить проверку пароля или legal hold и не удаляет аккаунты
            напрямую.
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
            <p className="eyebrow">Доступ к данным</p>
            <h2>Артефакты экспорта</h2>
          </div>
          <span className="muted small">Записей: {artifacts.length}</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Артефакт</th>
                <th scope="col">Состояние</th>
                <th scope="col">Очистка</th>
                <th scope="col">Ошибка</th>
                <th scope="col">Истекает</th>
                <th scope="col">Действия</th>
              </tr>
            </thead>
            <tbody>
              {artifacts.map((artifact) => {
                const isBusy =
                  busy === `artifact:${artifact.artifactReference}`;
                return (
                  <tr key={artifact.artifactReference}>
                    <td className="mono-value">{artifact.artifactReference}</td>
                    <td>{statusLabelRu(artifact.state)}</td>
                    <td>
                      {artifact.cleanupStatus
                        ? statusLabelRu(artifact.cleanupStatus)
                        : '—'}
                      {artifact.cleanupAttemptCount === null
                        ? ''
                        : ` · попыток: ${artifact.cleanupAttemptCount}`}
                    </td>
                    <td>
                      {artifact.failureCode ??
                        artifact.cleanupLastErrorCode ??
                        '—'}
                    </td>
                    <td>{formatDateTimeRu(artifact.expiresAt)}</td>
                    <td>
                      <div className="page-header-actions">
                        <button
                          className="secondary"
                          disabled={isBusy || artifact.state === 'revoked'}
                          onClick={() =>
                            void artifactAction(
                              artifact.artifactReference,
                              'revoke',
                            )
                          }
                          type="button"
                        >
                          Отозвать
                        </button>
                        <button
                          className="secondary"
                          disabled={
                            isBusy || artifact.cleanupStatus === 'completed'
                          }
                          onClick={() =>
                            void artifactAction(
                              artifact.artifactReference,
                              'schedule-cleanup',
                            )
                          }
                          type="button"
                        >
                          Запланировать очистку
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!loading && artifacts.length === 0 ? (
          <div className="empty-state">Активных артефактов экспорта нет.</div>
        ) : null}
      </section>

      <section className="panel users-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Удаление аккаунта</p>
            <h2>Заблокированные условия очистки</h2>
          </div>
          <span className="muted small">Записей: {deletions.length}</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Запрос</th>
                <th scope="col">Блокирующая причина</th>
                <th scope="col">Обновлено</th>
                <th scope="col">Истекает</th>
                <th scope="col">Действие</th>
              </tr>
            </thead>
            <tbody>
              {deletions.map((deletion) => {
                const isBusy = busy === `deletion:${deletion.requestId}`;
                const legalHold = deletion.blockerCode === 'legal_hold_active';
                return (
                  <tr key={deletion.requestId}>
                    <td className="mono-value">{deletion.requestId}</td>
                    <td>{deletion.blockerCode}</td>
                    <td>{formatDateTimeRu(deletion.updatedAt)}</td>
                    <td>{formatDateTimeRu(deletion.expiresAt)}</td>
                    <td>
                      <button
                        className="secondary"
                        disabled={isBusy || legalHold}
                        onClick={() => void retryDeletion(deletion.requestId)}
                        title={
                          legalHold
                            ? 'Legal hold нельзя обойти из админки'
                            : 'Повторить штатную проверку условий очистки'
                        }
                        type="button"
                      >
                        Повторить проверки очистки
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!loading && deletions.length === 0 ? (
          <div className="empty-state">
            Заблокированных запросов на удаление нет.
          </div>
        ) : null}
      </section>
    </>
  );
}
