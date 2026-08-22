'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';

import type {
  AdminAuditResponse,
  AdminFeatureFlagsResponse,
  AdminRole,
  AdminRolesResponse,
  AdminSessionResponse,
} from '@/lib/control-plane-types';
import { formatDateTimeRu, statusLabelRu } from '@/lib/ru-ui';

const roleOptions: AdminRole[] = [
  'owner',
  'admin',
  'moderator',
  'support',
  'editor',
];

export default function AdministrationPage() {
  const router = useRouter();
  const [session, setSession] = useState<AdminSessionResponse | null>(null);
  const [roles, setRoles] = useState<AdminRolesResponse | null>(null);
  const [audit, setAudit] = useState<AdminAuditResponse | null>(null);
  const [flags, setFlags] = useState<AdminFeatureFlagsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [targetUserId, setTargetUserId] = useState('');
  const [targetRole, setTargetRole] = useState<AdminRole>('support');
  const [targetActive, setTargetActive] = useState(true);
  const [newFlagKey, setNewFlagKey] = useState('');
  const [newFlagDescription, setNewFlagDescription] = useState('');

  const canManageRbac = useMemo(
    () => session?.admin.permissions.includes('admin.rbac.manage') ?? false,
    [session],
  );
  const canWriteFlags = useMemo(
    () =>
      session?.admin.permissions.includes('admin.feature_flags.write') ?? false,
    [session],
  );
  const canReadAudit = useMemo(
    () => session?.admin.permissions.includes('admin.audit.read') ?? false,
    [session],
  );

  const load = useCallback(async () => {
    setError(null);
    const sessionResponse = await fetch('/api/admin/session', {
      cache: 'no-store',
    });
    if (sessionResponse.status === 401 || sessionResponse.status === 403) {
      router.replace('/login');
      return;
    }
    if (!sessionResponse.ok) throw new Error('session request failed');
    const nextSession = (await sessionResponse.json()) as AdminSessionResponse;
    setSession(nextSession);

    const flagsResponse = await fetch('/api/admin/feature-flags', {
      cache: 'no-store',
    });
    if (flagsResponse.status === 401 || flagsResponse.status === 403) {
      router.replace('/login');
      return;
    }
    if (!flagsResponse.ok) throw new Error('feature flags request failed');
    setFlags((await flagsResponse.json()) as AdminFeatureFlagsResponse);

    if (nextSession.admin.permissions.includes('admin.rbac.manage')) {
      const rolesResponse = await fetch('/api/admin/roles', {
        cache: 'no-store',
      });
      if (rolesResponse.status === 401) {
        router.replace('/login');
        return;
      }
      if (rolesResponse.ok) {
        setRoles((await rolesResponse.json()) as AdminRolesResponse);
      } else if (rolesResponse.status === 403) {
        setRoles(null);
      } else {
        throw new Error('roles request failed');
      }
    } else {
      setRoles(null);
    }

    if (nextSession.admin.permissions.includes('admin.audit.read')) {
      const auditResponse = await fetch('/api/admin/audit?limit=50&offset=0', {
        cache: 'no-store',
      });
      if (auditResponse.status === 401) {
        router.replace('/login');
        return;
      }
      if (auditResponse.ok) {
        setAudit((await auditResponse.json()) as AdminAuditResponse);
      } else if (auditResponse.status === 403) {
        setAudit(null);
      } else {
        throw new Error('audit request failed');
      }
    } else {
      setAudit(null);
    }
  }, [router]);

  useEffect(() => {
    void load().catch(() =>
      setError('Не удалось загрузить данные администрирования.'),
    );
  }, [load]);

  const submitRole = async (event: FormEvent) => {
    event.preventDefault();
    const userId = targetUserId.trim();
    if (!userId) return;
    setBusy('role');
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/roles/${encodeURIComponent(userId)}`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ role: targetRole, active: targetActive }),
        },
      );
      if (!response.ok) throw new Error('role update failed');
      setTargetUserId('');
      await load();
    } catch {
      setError('Не удалось обновить назначение роли.');
    } finally {
      setBusy(null);
    }
  };

  const toggleFlag = async (
    key: string,
    enabled: boolean,
    description: string | null,
  ) => {
    setBusy(`flag:${key}`);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/feature-flags/${encodeURIComponent(key)}`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ enabled, description }),
        },
      );
      if (!response.ok) throw new Error('flag update failed');
      await load();
    } catch {
      setError('Не удалось обновить флаг функции.');
    } finally {
      setBusy(null);
    }
  };

  const createFlag = async (event: FormEvent) => {
    event.preventDefault();
    const key = newFlagKey.trim();
    if (!key) return;
    await toggleFlag(key, false, newFlagDescription.trim() || null);
    setNewFlagKey('');
    setNewFlagDescription('');
  };

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Контур управления</p>
          <h1>Администрирование</h1>
          <p className="muted">
            Роли и права доступа, аудит административных действий и постоянные
            операционные флаги функций.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            className="secondary"
            onClick={() => void load()}
            type="button"
          >
            Обновить
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Текущий оператор</p>
            <h2>{session?.admin.email ?? 'Загрузка…'}</h2>
          </div>
          {session ? (
            <span className="status-badge status-badge-live">
              {statusLabelRu(session.admin.role)}
            </span>
          ) : null}
        </div>
        {session ? (
          <div className="system-list">
            <div className="system-row">
              <span className="system-row-label">Источник доступа</span>
              <span className="system-row-value">
                {statusLabelRu(session.admin.source)}
              </span>
            </div>
            <div className="system-row">
              <span className="system-row-label">Разрешения</span>
              <span className="system-row-value">
                {session.admin.permissions.join(', ')}
              </span>
            </div>
          </div>
        ) : null}
      </section>

      {canManageRbac ? (
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">RBAC</p>
              <h2>Назначения ролей</h2>
            </div>
          </div>
          <form className="filter-bar" onSubmit={submitRole}>
            <input
              aria-label="ID пользователя"
              onChange={(event) => setTargetUserId(event.target.value)}
              placeholder="UUID пользователя"
              value={targetUserId}
            />
            <select
              aria-label="Роль"
              onChange={(event) =>
                setTargetRole(event.target.value as AdminRole)
              }
              value={targetRole}
            >
              {roleOptions.map((role) => (
                <option key={role} value={role}>
                  {statusLabelRu(role)}
                </option>
              ))}
            </select>
            <label className="muted small">
              <input
                checked={targetActive}
                onChange={(event) => setTargetActive(event.target.checked)}
                type="checkbox"
              />{' '}
              Активна
            </label>
            <button
              className="secondary"
              disabled={busy === 'role'}
              type="submit"
            >
              {busy === 'role' ? 'Сохраняем…' : 'Назначить роль'}
            </button>
          </form>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">ID пользователя</th>
                  <th scope="col">Роль</th>
                  <th scope="col">Статус</th>
                  <th scope="col">Обновлено</th>
                </tr>
              </thead>
              <tbody>
                {roles?.roles.map((assignment) => (
                  <tr key={assignment.userId}>
                    <td className="mono-value">{assignment.userId}</td>
                    <td>{statusLabelRu(assignment.role)}</td>
                    <td>{assignment.active ? 'Активна' : 'Отключена'}</td>
                    <td>{formatDateTimeRu(assignment.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Управление рантаймом</p>
            <h2>Флаги функций</h2>
          </div>
        </div>
        {canWriteFlags ? (
          <form className="filter-bar" onSubmit={createFlag}>
            <input
              aria-label="Ключ флага функции"
              onChange={(event) => setNewFlagKey(event.target.value)}
              placeholder="feature.key"
              value={newFlagKey}
            />
            <input
              aria-label="Описание флага функции"
              onChange={(event) => setNewFlagDescription(event.target.value)}
              placeholder="Описание"
              value={newFlagDescription}
            />
            <button className="secondary" type="submit">
              Создать выключенный флаг
            </button>
          </form>
        ) : null}
        <div className="system-list">
          {flags?.flags.length ? (
            flags.flags.map((flag) => (
              <div className="system-row" key={flag.key}>
                <span className="system-row-label">
                  <span className="mono-value">{flag.key}</span>
                  {flag.description ? (
                    <small> · {flag.description}</small>
                  ) : null}
                </span>
                <span className="system-row-value">
                  <span
                    className={
                      flag.enabled
                        ? 'status-badge status-badge-live'
                        : 'status-badge'
                    }
                  >
                    {flag.enabled ? 'Включено' : 'Выключено'}
                  </span>{' '}
                  {canWriteFlags ? (
                    <button
                      className="secondary"
                      disabled={busy === `flag:${flag.key}`}
                      onClick={() =>
                        void toggleFlag(
                          flag.key,
                          !flag.enabled,
                          flag.description,
                        )
                      }
                      type="button"
                    >
                      {flag.enabled ? 'Выключить' : 'Включить'}
                    </button>
                  ) : null}
                </span>
              </div>
            ))
          ) : (
            <div className="empty-state">Постоянных флагов пока нет.</div>
          )}
        </div>
      </section>

      {canReadAudit ? (
        <section className="panel users-panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Аудит</p>
              <h2>Последние административные изменения</h2>
            </div>
            <span className="muted small">Последние 50 событий</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Время</th>
                  <th scope="col">Оператор</th>
                  <th scope="col">Действие</th>
                  <th scope="col">Цель</th>
                  <th scope="col">Результат</th>
                </tr>
              </thead>
              <tbody>
                {audit?.events.map((event) => (
                  <tr key={event.id}>
                    <td>{formatDateTimeRu(event.createdAt)}</td>
                    <td>{statusLabelRu(event.actorRole)}</td>
                    <td className="mono-value">{event.action}</td>
                    <td className="mono-value">
                      {event.targetType}:{event.targetId ?? '—'}
                    </td>
                    <td>{statusLabelRu(event.outcome)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}
