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
      setError('Не удалось загрузить данные по Безопасности.');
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
            Aggregate session, device and password-reset lifecycle telemetry.
            Credentials, token hashes and account-level reset controls stay
            outside this surface.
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
        <div className="loading-stack" aria-label="Загрузка Безопасности">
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
                  <p className="eyebrow">Active sessions</p>
                  <div className="hero-number">
                    {number.format(data.activeSessions)}
                  </div>
                </div>
                <p className="hero-caption">
                  Currently valid, non-revoked authentication sessions. This
                  view is diagnostic only and exposes no session identifiers or
                  refresh-token material.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Password reset flow</p>
                  <h2>
                    {number.format(data.security.passwordResets.active)} active
                    reset tokens
                  </h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                {number.format(
                  data.security.passwordResets.activeUniqueUsers,
                )}{' '}
                accounts represented
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                {number.format(
                  data.security.passwordResets.createdLast7Days,
                )}{' '}
                created in the last 7 days
              </div>
              <div className="content-boundary-item">
                <span className="status-dot status-dot-live" />
                Хеши токенов и действия сброса не показываются
              </div>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Session security"
          >
            <MetricCard
              detail="Currently valid, non-revoked"
              icon="S"
              label="Active sessions"
              value={data.activeSessions}
            />
            <MetricCard
              detail="Created during the last 7 days"
              icon="N"
              label="New sessions · 7d"
              value={data.sessionsCreatedLast7Days}
            />
            <MetricCard
              detail="Revocation events during the last 7 days"
              icon="R"
              label="Revoked sessions · 7d"
              value={data.revokedSessionsLast7Days}
            />
            <MetricCard
              detail="Expired records that were never explicitly revoked"
              icon="E"
              label="Expired unrevoked"
              value={data.security.sessions.expiredUnrevoked}
            />
          </section>

          <section className="section-heading">
            <p className="eyebrow">Password reset lifecycle</p>
            <span className="muted small">Dashboard schema v5</span>
          </section>

          <section
            className="grid metric-section"
            aria-label="Password reset lifecycle"
          >
            <MetricCard
              detail={`${number.format(data.security.passwordResets.activeUniqueUsers)} distinct accounts`}
              icon="A"
              label="Active reset tokens"
              value={data.security.passwordResets.active}
            />
            <MetricCard
              detail="Reset requests created in the last 7 days"
              icon="C"
              label="Created · 7d"
              value={data.security.passwordResets.createdLast7Days}
            />
            <MetricCard
              detail="Reset tokens consumed in the last 7 days"
              icon="U"
              label="Consumed · 7d"
              value={data.security.passwordResets.consumedLast7Days}
            />
            <MetricCard
              detail="Expired without being consumed"
              icon="X"
              label="Expired unused"
              value={data.security.passwordResets.expiredUnused}
            />
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Device fleet</p>
                  <h2>Operational freshness</h2>
                </div>
              </div>
              <div className="content-boundary-list">
                <div className="content-boundary-item">
                  <span className="security-dot" />
                  {number.format(data.totalDevices)} non-deleted devices
                </div>
                <div className="content-boundary-item">
                  <span className="status-dot status-dot-live" />
                  {number.format(data.devicesSeenLast7Days)} seen in the last 7
                  days
                </div>
                <div className="content-boundary-item">
                  <span className="security-dot" />
                  {number.format(data.security.devices.stale30Days)} not seen
                  for 30+ days
                </div>
              </div>
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Device fleet</p>
                  <h2>Platform distribution</h2>
                </div>
              </div>
              <CountDistribution items={data.devicePlatformCounts} />
            </article>
          </section>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Credential boundary</p>
              <h2>Aggregate security metadata only</h2>
            </div>
            <p className="muted">
              Это рабочее пространство никогда не возвращает хеши паролей,
              хеши токенов сброса пароля, хеши refresh-token, идентификаторы
              сессий, идентификаторы/имена устройств, адреса электронной почты
              аккаунтов или получателей токенов сброса. Отзыв сессий и сброс пароля
              остаются недоступны.
            </p>
          </article>

          <p className="muted small operations-footnote">
            Последний запрос на сброс{' '}
            {data.security.passwordResets.latestCreatedAt
              ? new Date(
                  data.security.passwordResets.latestCreatedAt,
                ).toLocaleString('ru-RU')
              : 'none'}{' '}
            · snapshot generated{' '}
            {new Date(data.generatedAt).toLocaleString('ru-RU')}.
          </p>
        </>
      ) : null}
    </>
  );
}
