'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

type SystemHealth = {
  status: 'healthy' | 'unavailable';
  httpStatus: number | null;
  latencyMs: number;
  checkedAt: string;
  deploymentEnvironment: string;
  deploymentCommit: string | null;
  deploymentRef: string | null;
};

type AdminSession = {
  schemaVersion: 1;
  admin: {
    id: string;
    email: string;
    displayName: string | null;
    role: 'admin';
  };
};

type AdminCapabilities = {
  schemaVersion: 1;
  generatedAt: string;
  capabilities: {
    adminConsoleEnabled: boolean;
    foodCacheEnabled: boolean;
    coachModelEnabled: boolean;
    labInterpretationEnabled: boolean;
    socialModerationEnforced: boolean;
    dataExportDeliveryEnabled: boolean;
  };
};

const shortCommit = (value: string | null | undefined): string =>
  value ? value.slice(0, 10) : '—';

const deploymentEnvironmentLabel = (
  value: string | null | undefined,
): string => {
  if (!value) return '—';
  if (value === 'production') return 'Продакшен';
  if (value === 'preview') return 'Превью';
  if (value === 'development') return 'Разработка';
  return value;
};

function CapabilityStatus({ enabled }: { enabled: boolean | undefined }) {
  if (enabled === undefined) {
    return (
      <span className="status-badge status-badge-warning">
        <span className="status-dot" />
        Недоступно
      </span>
    );
  }

  return (
    <span
      className={enabled ? 'status-badge status-badge-live' : 'status-badge'}
    >
      <span className={enabled ? 'status-dot status-dot-live' : 'status-dot'} />
      {enabled ? 'Включено' : 'Выключено'}
    </span>
  );
}

export default function SystemPage() {
  const router = useRouter();
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [session, setSession] = useState<AdminSession | null>(null);
  const [capabilities, setCapabilities] = useState<AdminCapabilities | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const [healthResult, sessionResult] = await Promise.allSettled([
        fetch('/api/system/health', { cache: 'no-store' }),
        fetch('/api/admin/session', { cache: 'no-store' }),
      ]);

      if (
        sessionResult.status === 'fulfilled' &&
        (sessionResult.value.status === 401 ||
          sessionResult.value.status === 403)
      ) {
        router.replace('/login');
        return;
      }

      let nextHealth: SystemHealth | null = null;
      let nextSession: AdminSession | null = null;
      let nextCapabilities: AdminCapabilities | null = null;

      if (healthResult.status === 'fulfilled' && healthResult.value.ok) {
        try {
          nextHealth = (await healthResult.value.json()) as SystemHealth;
        } catch {
          nextHealth = null;
        }
      }

      if (sessionResult.status === 'fulfilled' && sessionResult.value.ok) {
        try {
          nextSession = (await sessionResult.value.json()) as AdminSession;
        } catch {
          nextSession = null;
        }
      }

      const capabilitiesResult = await fetch('/api/admin/capabilities', {
        cache: 'no-store',
      }).catch(() => null);

      if (
        capabilitiesResult &&
        (capabilitiesResult.status === 401 || capabilitiesResult.status === 403)
      ) {
        router.replace('/login');
        return;
      }

      if (capabilitiesResult?.ok) {
        try {
          nextCapabilities =
            (await capabilitiesResult.json()) as AdminCapabilities;
        } catch {
          nextCapabilities = null;
        }
      }

      setHealth(nextHealth);
      setSession(nextSession);
      setCapabilities(nextCapabilities);

      const unavailable: string[] = [];
      if (!nextHealth) unavailable.push('проверка backend и развёртывания');
      if (!nextSession) unavailable.push('админ-сессия');
      if (!nextCapabilities) unavailable.push('возможности runtime');
      if (unavailable.length > 0) {
        setError(
          `Частичный статус системы: недоступно — ${unavailable.join(', ')}. Независимые проверки всё равно показаны.`,
        );
      }
    } catch {
      setHealth(null);
      setSession(null);
      setCapabilities(null);
      setError('Не удалось загрузить состояние системы.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const backendStatus = health
    ? health.status === 'healthy'
      ? 'Работает'
      : 'Недоступно'
    : loading
      ? 'Проверка'
      : 'Недоступно';
  const adminStatus = session
    ? 'Авторизован'
    : loading
      ? 'Проверка'
      : 'Недоступно';

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Платформа</p>
          <h1>Система</h1>
          <p className="muted">
            Проверки подключения, идентичности развёртывания, возможностей
            runtime и авторизации для операционной консоли Peptonio. Экран
            предназначен только для чтения.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
            type="button"
          >
            {loading ? 'Проверка…' : 'Обновить статус'}
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}

      <section className="system-grid" aria-label="Сводка состояния системы">
        <article className="card system-card">
          <div className="system-card-header">
            <span className="card-label">Backend API</span>
            <span
              className={
                health?.status === 'healthy'
                  ? 'status-badge status-badge-live'
                  : 'status-badge status-badge-warning'
              }
            >
              <span
                className={
                  health?.status === 'healthy'
                    ? 'status-dot status-dot-live'
                    : 'status-dot'
                }
              />
              {backendStatus}
            </span>
          </div>
          <div className="system-value">
            {health?.httpStatus ? `HTTP ${health.httpStatus}` : '—'}
          </div>
          <p className="system-detail">
            {health
              ? `${health.latencyMs} мс · серверная проверка`
              : loading
                ? 'Ожидание проверки'
                : 'Проверка недоступна'}
          </p>
        </article>

        <article className="card system-card">
          <div className="system-card-header">
            <span className="card-label">Контур администрирования</span>
            <span
              className={
                session
                  ? 'status-badge status-badge-live'
                  : 'status-badge status-badge-warning'
              }
            >
              <span
                className={
                  session ? 'status-dot status-dot-live' : 'status-dot'
                }
              />
              {adminStatus}
            </span>
          </div>
          <div className="system-value">{session?.admin.role ?? '—'}</div>
          <p className="system-detail">
            Сервер проверяет текущий аккаунт при каждом запросе к Admin API.
          </p>
        </article>

        <article className="card system-card">
          <div className="system-card-header">
            <span className="card-label">Развёртывание</span>
            <span className="status-badge">VPS</span>
          </div>
          <div className="system-value">
            {deploymentEnvironmentLabel(health?.deploymentEnvironment) ||
              (loading ? 'Проверка' : 'Недоступно')}
          </div>
          <p className="system-detail">
            {health?.deploymentRef ||
              (loading ? 'Ожидание Git ref' : 'Git ref неизвестен')}{' '}
            · {shortCommit(health?.deploymentCommit)}
          </p>
        </article>
      </section>

      <section className="operations-split">
        <article className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Подключение</p>
              <h2>Текущая админ-сессия</h2>
            </div>
          </div>
          <div className="system-list">
            <div className="system-row">
              <span className="system-row-label">Администратор</span>
              <span className="system-row-value">
                {session?.admin.displayName || session?.admin.email || '—'}
              </span>
            </div>
            <div className="system-row">
              <span className="system-row-label">Email администратора</span>
              <span className="system-row-value">
                {session?.admin.email ?? '—'}
              </span>
            </div>
            <div className="system-row">
              <span className="system-row-label">Роль авторизации</span>
              <span className="system-row-value">
                {session?.admin.role ?? '—'}
              </span>
            </div>
          </div>
        </article>

        <article className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Идентичность развёртывания</p>
              <h2>Текущая веб-сборка</h2>
            </div>
          </div>
          <div className="system-list">
            <div className="system-row">
              <span className="system-row-label">Среда</span>
              <span className="system-row-value">
                {deploymentEnvironmentLabel(health?.deploymentEnvironment)}
              </span>
            </div>
            <div className="system-row">
              <span className="system-row-label">Git ref</span>
              <span className="system-row-value">
                {health?.deploymentRef ?? '—'}
              </span>
            </div>
            <div className="system-row">
              <span className="system-row-label">Git commit</span>
              <span className="system-row-value mono-value">
                {health?.deploymentCommit ?? '—'}
              </span>
            </div>
          </div>
        </article>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Runtime</p>
            <h2>Возможности runtime</h2>
          </div>
          <span className="status-badge">
            {capabilities
              ? `Проверено ${new Date(capabilities.generatedAt).toLocaleTimeString('ru-RU')}`
              : loading
                ? 'Проверка'
                : 'Недоступно'}
          </span>
        </div>
        <div className="system-list">
          <div className="system-row">
            <span className="system-row-label">Админ-консоль</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.adminConsoleEnabled}
            />
          </div>
          <div className="system-row">
            <span className="system-row-label">Кэш продуктов</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.foodCacheEnabled}
            />
          </div>
          <div className="system-row">
            <span className="system-row-label">Модель Coach</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.coachModelEnabled}
            />
          </div>
          <div className="system-row">
            <span className="system-row-label">Интерпретация анализов</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.labInterpretationEnabled}
            />
          </div>
          <div className="system-row">
            <span className="system-row-label">Модерация соцсети</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.socialModerationEnforced}
            />
          </div>
          <div className="system-row">
            <span className="system-row-label">Доставка экспорта данных</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.dataExportDeliveryEnabled}
            />
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Проверка API</p>
            <h2>Последняя проверка backend</h2>
          </div>
        </div>
        <div className="system-list">
          <div className="system-row">
            <span className="system-row-label">Последняя проверка API</span>
            <span className="system-row-value">
              {health
                ? new Date(health.checkedAt).toLocaleString('ru-RU')
                : '—'}
            </span>
          </div>
          <div className="system-row">
            <span className="system-row-label">Ответ backend</span>
            <span className="system-row-value">
              {health?.httpStatus ? `HTTP ${health.httpStatus}` : 'Нет ответа'}
            </span>
          </div>
          <div className="system-row">
            <span className="system-row-label">Серверная задержка</span>
            <span className="system-row-value">
              {health ? `${health.latencyMs} мс` : '—'}
            </span>
          </div>
        </div>
      </section>

      <section className="panel boundary-panel">
        <div>
          <p className="eyebrow">Безопасность</p>
          <h2>Только рабочая идентичность и булевы проверки</h2>
        </div>
        <p className="muted">
          Этот экран показывает состояние, режим развёртывания, публичную
          идентичность Git-сборки, текущего авторизованного администратора и
          выбранные булевы флаги runtime. Он не возвращает исходные значения
          переменных среды, списки разрешений, идентификаторы моделей, URL
          провайдеров, токены, учётные данные, строки подключения к базе или
          секреты.
        </p>
      </section>
    </>
  );
}
