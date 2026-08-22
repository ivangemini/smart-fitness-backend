'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminDashboard } from '@/lib/admin-types';

const number = new Intl.NumberFormat('ru-RU');

function MetricCard({
  label,
  value,
  icon,
  detail,
}: {
  label: string;
  value: number;
  icon: string;
  detail: string;
}) {
  return (
    <article className="card">
      <div className="card-topline">
        <span className="card-label">{label}</span>
        <span className="card-icon">{icon}</span>
      </div>
      <div className="card-value">{number.format(value)}</div>
      <div className="card-detail">{detail}</div>
    </article>
  );
}

export default function SecurityOperationsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/dashboard', {
        cache: 'no-store',
      });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('security operations request failed');
      setData((await response.json()) as AdminDashboard);
    } catch {
      setError('Не удалось загрузить данные безопасности.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Безопасность и доступ</p>
          <h1>Безопасность</h1>
          <p className="muted">
            Агрегированная телеметрия жизненного цикла сессий, устройств и
            сброса пароля. Учётные данные, хэши токенов и действия сброса для
            отдельных аккаунтов остаются за пределами этого экрана.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
            type="button"
          >
            {loading ? 'Обновление…' : 'Обновить'}
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? (
        <div
          className="loading-stack"
          aria-label="Загрузка данных безопасности"
        >
          <div className="grid">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
          <div className="skeleton" />
        </div>
      ) : null}

      {data ? (
        <>
          <section className="dashboard-hero">
            <article className="panel hero-panel">
              <div className="hero-panel-content">
                <div>
                  <p className="eyebrow">Активные сессии</p>
                  <div className="hero-number">
                    {number.format(data.activeSessions)}
                  </div>
                </div>
                <p className="hero-caption">
                  Текущие действующие и неотозванные сессии аутентификации.
                  Экран предназначен только для диагностики и не раскрывает ID
                  сессий или данные refresh-токенов.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Сброс пароля</p>
                  <h2>
                    {number.format(data.security.passwordResets.active)}{' '}
                    активных токенов сброса
                  </h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                {number.format(
                  data.security.passwordResets.activeUniqueUsers,
                )}{' '}
                аккаунтов
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                {number.format(
                  data.security.passwordResets.createdLast7Days,
                )}{' '}
                создано за последние 7 дней
              </div>
              <div className="content-boundary-item">
                <span className="status-dot status-dot-live" />
                Хэши токенов и действия сброса не показываются
              </div>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Безопасность сессий"
          >
            <MetricCard
              detail="Действующие и неотозванные"
              icon="S"
              label="Активные сессии"
              value={data.activeSessions}
            />
            <MetricCard
              detail="Создано за последние 7 дней"
              icon="N"
              label="Новые сессии · 7 дней"
              value={data.sessionsCreatedLast7Days}
            />
            <MetricCard
              detail="События отзыва за последние 7 дней"
              icon="R"
              label="Отозванные сессии · 7 дней"
              value={data.revokedSessionsLast7Days}
            />
            <MetricCard
              detail="Истёкшие записи, которые не были явно отозваны"
              icon="E"
              label="Истёкшие, но неотозванные"
              value={data.security.sessions.expiredUnrevoked}
            />
          </section>

          <section className="section-heading">
            <p className="eyebrow">Жизненный цикл сброса пароля</p>
            <span className="muted small">Схема панели v5</span>
          </section>

          <section
            className="grid metric-section"
            aria-label="Жизненный цикл сброса пароля"
          >
            <MetricCard
              detail={`${number.format(data.security.passwordResets.activeUniqueUsers)} уникальных аккаунтов`}
              icon="A"
              label="Активные токены сброса"
              value={data.security.passwordResets.active}
            />
            <MetricCard
              detail="Запросы сброса, созданные за последние 7 дней"
              icon="C"
              label="Создано · 7 дней"
              value={data.security.passwordResets.createdLast7Days}
            />
            <MetricCard
              detail="Токены сброса, использованные за последние 7 дней"
              icon="U"
              label="Использовано · 7 дней"
              value={data.security.passwordResets.consumedLast7Days}
            />
            <MetricCard
              detail="Истекли без использования"
              icon="X"
              label="Истекли неиспользованными"
              value={data.security.passwordResets.expiredUnused}
            />
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Парк устройств</p>
                  <h2>Операционная актуальность</h2>
                </div>
              </div>
              <div className="content-boundary-list">
                <div className="content-boundary-item">
                  <span className="security-dot" />
                  {number.format(data.totalDevices)} неудалённых устройств
                </div>
                <div className="content-boundary-item">
                  <span className="status-dot status-dot-live" />
                  {number.format(data.devicesSeenLast7Days)} были активны за
                  последние 7 дней
                </div>
                <div className="content-boundary-item">
                  <span className="security-dot" />
                  {number.format(data.security.devices.stale30Days)} не были
                  активны 30+ дней
                </div>
              </div>
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Парк устройств</p>
                  <h2>Распределение по платформам</h2>
                </div>
              </div>
              <CountDistribution items={data.devicePlatformCounts} />
            </article>
          </section>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Граница учётных данных</p>
              <h2>Только агрегированные метаданные безопасности</h2>
            </div>
            <p className="muted">
              Этот экран никогда не возвращает хэши паролей, хэши токенов
              сброса, хэши refresh-токенов, ID сессий, ID или имена устройств,
              адреса электронной почты аккаунтов или получателей токенов сброса.
              Отзыв сессий и сброс пароля здесь недоступны.
            </p>
          </article>

          <p className="muted small operations-footnote">
            Последний запрос на сброс:{' '}
            {data.security.passwordResets.latestCreatedAt
              ? new Date(
                  data.security.passwordResets.latestCreatedAt,
                ).toLocaleString('ru-RU')
              : 'нет'}{' '}
            · снимок сформирован{' '}
            {new Date(data.generatedAt).toLocaleString('ru-RU')}.
          </p>
        </>
      ) : null}
    </>
  );
}
