'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';

import type { AdminUsersPage } from '@/lib/admin-types';
import type { AdminAccountControl } from '@/lib/control-plane-types';
import { formatDateTimeRu } from '@/lib/ru-ui';

const readError = async (response: Response, fallback: string) => {
  const value = (await response.json().catch(() => null)) as {
    message?: string;
    error?: string;
  } | null;
  return value?.message || value?.error || fallback;
};

const shortId = (id: string): string => `${id.slice(0, 8)}…${id.slice(-4)}`;

export default function UserControlsAdministrationPage() {
  const router = useRouter();
  const [userId, setUserId] = useState('');
  const [accountQuery, setAccountQuery] = useState('');
  const [searchResults, setSearchResults] = useState<AdminUsersPage | null>(
    null,
  );
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [control, setControl] = useState<AdminAccountControl | null>(null);
  const [reasonCode, setReasonCode] = useState('policy_violation');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadControl = async (targetUserId: string) => {
    const response = await fetch(
      `/api/admin/users/${encodeURIComponent(targetUserId)}/control`,
      { cache: 'no-store' },
    );
    if (response.status === 401) {
      router.replace('/login');
      throw new Error('Сессия администратора истекла.');
    }
    if (!response.ok) {
      throw new Error(
        await readError(response, 'Не удалось загрузить управление аккаунтом.'),
      );
    }
    setControl((await response.json()) as AdminAccountControl);
    setLoadedUserId(targetUserId);
    setUserId(targetUserId);
  };

  const searchAccounts = async (event: FormEvent) => {
    event.preventDefault();
    const query = accountQuery.trim();
    if (!query) return;
    setBusy('search');
    setError(null);
    setMessage(null);
    try {
      const params = new URLSearchParams({
        activity: 'all',
        limit: '10',
        offset: '0',
        query,
        sort: 'newest',
      });
      const response = await fetch(`/api/admin/users?${params.toString()}`, {
        cache: 'no-store',
      });
      if (response.status === 401) {
        router.replace('/login');
        return;
      }
      if (!response.ok) {
        throw new Error(
          await readError(response, 'Поиск аккаунтов не удался.'),
        );
      }
      setSearchResults((await response.json()) as AdminUsersPage);
    } catch (failure) {
      setSearchResults(null);
      setError(
        failure instanceof Error
          ? failure.message
          : 'Поиск аккаунтов не удался.',
      );
    } finally {
      setBusy(null);
    }
  };

  const searchById = async (event: FormEvent) => {
    event.preventDefault();
    const target = userId.trim();
    if (!target) return;
    setBusy('load');
    setError(null);
    setMessage(null);
    try {
      await loadControl(target);
    } catch (failure) {
      setControl(null);
      setLoadedUserId(null);
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось загрузить управление аккаунтом.',
      );
    } finally {
      setBusy(null);
    }
  };

  const selectAccount = async (targetUserId: string) => {
    setBusy(`select:${targetUserId}`);
    setError(null);
    setMessage(null);
    try {
      await loadControl(targetUserId);
      setSearchResults(null);
      setAccountQuery('');
    } catch (failure) {
      setControl(null);
      setLoadedUserId(null);
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось загрузить управление аккаунтом.',
      );
    } finally {
      setBusy(null);
    }
  };

  const setSuspended = async (suspended: boolean) => {
    if (!loadedUserId) return;
    const confirmed = window.confirm(
      suspended
        ? `Приостановить аккаунт ${loadedUserId}? Все активные сессии будут отозваны, а push-регистрации — аннулированы.`
        : `Снять приостановку с аккаунта ${loadedUserId}?`,
    );
    if (!confirmed) return;

    setBusy('suspension');
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(loadedUserId)}/suspension`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(
            suspended ? { suspended: true, reasonCode } : { suspended: false },
          ),
        },
      );
      if (!response.ok) {
        throw new Error(
          await readError(response, 'Не удалось изменить состояние аккаунта.'),
        );
      }
      await loadControl(loadedUserId);
      setMessage(
        suspended
          ? 'Аккаунт приостановлен, активные сессии отозваны.'
          : 'Приостановка аккаунта снята.',
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось изменить состояние аккаунта.',
      );
    } finally {
      setBusy(null);
    }
  };

  const revokeSessions = async () => {
    if (!loadedUserId) return;
    const confirmed = window.confirm(
      `Отозвать все активные сессии аккаунта ${loadedUserId}? Push-регистрации также будут аннулированы.`,
    );
    if (!confirmed) return;

    setBusy('sessions');
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(loadedUserId)}/sessions/revoke`,
        { method: 'POST' },
      );
      if (!response.ok) {
        throw new Error(
          await readError(response, 'Не удалось отозвать сессии.'),
        );
      }
      await loadControl(loadedUserId);
      setMessage('Активные сессии отозваны, push-регистрации аннулированы.');
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось отозвать сессии.',
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Администрирование · Аккаунты</p>
          <h1>Управление пользователями</h1>
          <p className="muted">
            Найдите аккаунт по email или отображаемому имени, затем выполните
            аудируемую приостановку или отзыв сессий. Критичные действия требуют
            явного подтверждения.
          </p>
        </div>
        <div className="page-header-actions">
          <Link className="secondary" href="/users">
            Каталог пользователей
          </Link>
          <Link className="secondary" href="/administration">
            Администрирование
          </Link>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {message ? <p className="muted">{message}</p> : null}

      <section className="panel users-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Поиск аккаунта</p>
            <h2>Поиск по данным пользователя</h2>
          </div>
          <span className="muted small">Email или отображаемое имя</span>
        </div>
        <form className="filter-bar" onSubmit={searchAccounts}>
          <input
            aria-label="Поиск аккаунта по email или отображаемому имени"
            onChange={(event) => setAccountQuery(event.target.value)}
            placeholder="name@example.com или имя"
            value={accountQuery}
          />
          <button
            className="secondary"
            disabled={busy === 'search'}
            type="submit"
          >
            {busy === 'search' ? 'Ищем…' : 'Найти аккаунты'}
          </button>
        </form>

        {searchResults ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Аккаунт</th>
                    <th scope="col">ID аккаунта</th>
                    <th scope="col">Активные сессии</th>
                    <th scope="col">Создан</th>
                    <th scope="col">Действие</th>
                  </tr>
                </thead>
                <tbody>
                  {searchResults.users.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <span className="account-primary">
                          <strong>{user.displayName || user.email}</strong>
                          <span>{user.email}</span>
                        </span>
                      </td>
                      <td className="mono-value" title={user.id}>
                        {shortId(user.id)}
                      </td>
                      <td>{user.activeSessions}</td>
                      <td>{formatDateTimeRu(user.createdAt)}</td>
                      <td>
                        <button
                          className="secondary"
                          disabled={busy === `select:${user.id}`}
                          onClick={() => void selectAccount(user.id)}
                          type="button"
                        >
                          {busy === `select:${user.id}`
                            ? 'Загрузка…'
                            : 'Открыть управление'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {searchResults.users.length === 0 ? (
              <div className="empty-state">Совпадений не найдено.</div>
            ) : null}
            {searchResults.total > searchResults.users.length ? (
              <p className="muted small">
                Показаны первые {searchResults.users.length} из{' '}
                {searchResults.total}. Уточните запрос, чтобы сузить результаты.
              </p>
            ) : null}
          </>
        ) : null}
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Прямой поиск</p>
            <h2>Открыть по ID аккаунта</h2>
          </div>
          <span className="muted small">Резервный путь поддержки</span>
        </div>
        <form className="filter-bar" onSubmit={searchById}>
          <input
            aria-label="UUID пользователя"
            onChange={(event) => setUserId(event.target.value)}
            placeholder="UUID пользователя"
            value={userId}
          />
          <button
            className="secondary"
            disabled={busy === 'load'}
            type="submit"
          >
            {busy === 'load' ? 'Загрузка…' : 'Загрузить управление аккаунтом'}
          </button>
        </form>
      </section>

      {loadedUserId && control ? (
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Управление аккаунтом</p>
              <h2 className="mono-value">{loadedUserId}</h2>
            </div>
            <span
              className={
                control.suspended
                  ? 'status-badge status-badge-warning'
                  : 'status-badge status-badge-live'
              }
            >
              {control.suspended ? 'Приостановлен' : 'Активен'}
            </span>
          </div>

          <div className="system-list">
            <div className="system-row">
              <span className="system-row-label">Приостановлен</span>
              <span className="system-row-value">
                {formatDateTimeRu(control.suspendedAt)}
              </span>
            </div>
            <div className="system-row">
              <span className="system-row-label">Код причины</span>
              <span className="system-row-value">
                {control.suspensionReasonCode ?? '—'}
              </span>
            </div>
          </div>

          <div className="filter-bar">
            <input
              aria-label="Код причины приостановки"
              disabled={control.suspended}
              onChange={(event) => setReasonCode(event.target.value)}
              placeholder="reason_code"
              value={reasonCode}
            />
            {control.suspended ? (
              <button
                className="secondary"
                disabled={busy === 'suspension'}
                onClick={() => void setSuspended(false)}
                type="button"
              >
                Снять приостановку
              </button>
            ) : (
              <button
                className="secondary"
                disabled={busy === 'suspension'}
                onClick={() => void setSuspended(true)}
                type="button"
              >
                Приостановить аккаунт
              </button>
            )}
            <button
              className="secondary"
              disabled={busy === 'sessions'}
              onClick={() => void revokeSessions()}
              type="button"
            >
              Отозвать сессии
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}
