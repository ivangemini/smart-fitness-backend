'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import type { AdminDashboard } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

type SystemHealth = {
  status: 'healthy' | 'unavailable';
  httpStatus: number | null;
  checkedAt: string;
};

const metricGroups = (dashboard: AdminDashboard) =>
  [
    {
      label: 'Accounts',
      metrics: [
        {
          label: 'Total users',
          value: dashboard.totalUsers,
          detail: 'Non-deleted accounts',
          symbol: 'U',
        },
        {
          label: 'New users · 7d',
          value: dashboard.newUsersLast7Days,
          detail: 'Recent registrations',
          symbol: '7',
        },
        {
          label: 'New users · 30d',
          value: dashboard.newUsersLast30Days,
          detail: 'Monthly registrations',
          symbol: '30',
        },
        {
          label: 'Active accounts',
          value: dashboard.activeUsers,
          detail: 'Accounts with active sessions',
          symbol: 'A',
        },
      ],
    },
    {
      label: 'Client fleet',
      metrics: [
        {
          label: 'Registered devices',
          value: dashboard.totalDevices,
          detail: 'Non-deleted device records',
          symbol: 'D',
        },
        {
          label: 'Seen devices · 7d',
          value: dashboard.devicesSeenLast7Days,
          detail: 'Devices with recent activity',
          symbol: 'S',
        },
        {
          label: 'Seen accounts · 7d',
          value: dashboard.uniqueDeviceUsersLast7Days,
          detail: 'Distinct accounts with seen devices',
          symbol: 'U',
        },
        {
          label: 'Active sessions',
          value: dashboard.activeSessions,
          detail: 'Valid non-revoked sessions',
          symbol: 'A',
        },
        {
          label: 'Sessions · 7d',
          value: dashboard.sessionsCreatedLast7Days,
          detail: 'Authentication sessions created',
          symbol: '7',
        },
        {
          label: 'Revocations · 7d',
          value: dashboard.revokedSessionsLast7Days,
          detail: 'Sessions revoked recently',
          symbol: 'R',
        },
      ],
    },
    {
      label: 'Product activity · 7 days',
      metrics: [
        {
          label: 'Completed workouts',
          value: dashboard.completedWorkoutsLast7Days,
          detail: 'Completed sessions',
          symbol: 'W',
        },
        {
          label: 'Food entries',
          value: dashboard.foodEntriesLast7Days,
          detail: 'Nutrition log activity',
          symbol: 'N',
        },
        {
          label: 'Coach runs',
          value: dashboard.coachRunsLast7Days,
          detail: 'Coach executions',
          symbol: 'C',
        },
        {
          label: 'Lab documents',
          value: dashboard.labDocumentsLast7Days,
          detail: 'Private Labs uploads',
          symbol: 'L',
        },
        {
          label: 'Social workout posts',
          value: dashboard.socialPostsLast7Days,
          detail: 'Published workout posts',
          symbol: 'S',
        },
      ],
    },
  ] as const;

const dayLabel = (date: string): string =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00.000Z`));

const platformLabel = (key: string): string => {
  if (key === 'ios') return 'iOS';
  if (key === 'android') return 'Android';
  if (key === 'web-admin') return 'Web Admin';
  return 'Other';
};

export default function DashboardPage() {
  const router = useRouter();
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void fetch('/api/admin/dashboard', { cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.replace('/login');
          return null;
        }
        if (!response.ok) throw new Error('dashboard request failed');
        return (await response.json()) as AdminDashboard;
      })
      .then((payload) => {
        if (active && payload) setDashboard(payload);
      })
      .catch(() => {
        if (active) setError('Dashboard data could not be loaded.');
      });

    void fetch('/api/system/health', { cache: 'no-store' })
      .then(async (response) => (await response.json()) as SystemHealth)
      .then((payload) => {
        if (active) setHealth(payload);
      })
      .catch(() => {
        if (active) {
          setHealth({
            status: 'unavailable',
            httpStatus: null,
            checkedAt: new Date().toISOString(),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [router]);

  const totalActivity = useMemo(() => {
    if (!dashboard) return 0;
    return (
      dashboard.completedWorkoutsLast7Days +
      dashboard.foodEntriesLast7Days +
      dashboard.coachRunsLast7Days +
      dashboard.labDocumentsLast7Days +
      dashboard.socialPostsLast7Days
    );
  }, [dashboard]);

  const trend = useMemo(() => {
    if (!dashboard) return null;
    const days = dashboard.activityTrend.map((day) => ({
      ...day,
      signals:
        day.completedWorkouts +
        day.foodEntries +
        day.coachRuns +
        day.labDocuments +
        day.socialPosts,
    }));
    return {
      days,
      maxSignals: Math.max(1, ...days.map((day) => day.signals)),
      maxUsers: Math.max(1, ...days.map((day) => day.newUsers)),
    };
  }, [dashboard]);

  const platforms = useMemo(() => {
    if (!dashboard) return null;
    const counts = new Map(
      dashboard.devicePlatformCounts.map((item) => [item.key, item.count]),
    );
    const rows = ['ios', 'android', 'web-admin', 'other'].map((key) => ({
      key,
      label: platformLabel(key),
      count: counts.get(key) ?? 0,
    }));
    return {
      rows,
      total: rows.reduce((sum, row) => sum + row.count, 0),
    };
  }, [dashboard]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Operations overview</p>
          <h1>Production at a glance</h1>
          <p className="muted">
            Server-authoritative account, client and product activity signals
            from the live Peptonio backend.
          </p>
        </div>
        <div className="page-header-actions">
          <span
            className={
              health?.status === 'healthy'
                ? 'status-badge status-badge-live'
                : 'status-badge'
            }
          >
            <span
              className={
                health?.status === 'healthy'
                  ? 'status-dot status-dot-live'
                  : 'status-dot'
              }
            />
            {health?.status === 'healthy'
              ? 'API healthy'
              : health
                ? 'API unavailable'
                : 'Checking API'}
          </span>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!dashboard && !error ? (
        <div className="loading-stack" aria-label="Loading dashboard">
          <div className="skeleton" />
          <div className="grid">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
        </div>
      ) : null}

      {dashboard ? (
        <>
          <section className="dashboard-hero">
            <article className="panel hero-panel">
              <div className="hero-panel-content">
                <div>
                  <p className="eyebrow">Seven-day signal volume</p>
                  <div className="hero-number">
                    {number.format(totalActivity)}
                  </div>
                </div>
                <p className="hero-caption">
                  Combined completed workouts, nutrition entries, Coach runs,
                  Labs documents and Social workout posts. This is an operations
                  volume indicator, not an engagement score.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Quick access</p>
                  <h2>Operations</h2>
                </div>
              </div>
              <Link className="quick-link" href="/users">
                <span className="quick-link-copy">
                  <strong>Account directory</strong>
                  <span>Search and inspect users</span>
                </span>
                <span className="quick-link-arrow">→</span>
              </Link>
              <Link className="quick-link" href="/content">
                <span className="quick-link-copy">
                  <strong>Content & usage</strong>
                  <span>Feature adoption without private payloads</span>
                </span>
                <span className="quick-link-arrow">→</span>
              </Link>
              <Link className="quick-link" href="/system">
                <span className="quick-link-copy">
                  <strong>System status</strong>
                  <span>Authorization, runtime and API connectivity</span>
                </span>
                <span className="quick-link-arrow">→</span>
              </Link>
            </article>
          </section>

          {trend ? (
            <section className="operations-split trend-section">
              <article className="panel trend-panel">
                <div className="panel-header">
                  <div>
                    <p className="eyebrow">14-day UTC trend</p>
                    <h2>Product signal volume</h2>
                  </div>
                  <span className="muted small">Daily aggregate</span>
                </div>
                <div
                  className="trend-chart"
                  aria-label="Fourteen-day product signal volume"
                >
                  {trend.days.map((day) => (
                    <div
                      className="trend-column"
                      key={day.date}
                      title={`${day.date}: ${day.signals} signals`}
                    >
                      <div className="trend-value">{day.signals}</div>
                      <div className="trend-bar-zone">
                        <span
                          className="trend-bar"
                          style={{
                            height: `${Math.max(3, (day.signals / trend.maxSignals) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="trend-label">{dayLabel(day.date)}</span>
                    </div>
                  ))}
                </div>
              </article>

              <article className="panel trend-panel">
                <div className="panel-header">
                  <div>
                    <p className="eyebrow">14-day UTC trend</p>
                    <h2>New accounts</h2>
                  </div>
                  <span className="muted small">Registrations</span>
                </div>
                <div
                  className="trend-chart"
                  aria-label="Fourteen-day account registrations"
                >
                  {trend.days.map((day) => (
                    <div
                      className="trend-column"
                      key={day.date}
                      title={`${day.date}: ${day.newUsers} new users`}
                    >
                      <div className="trend-value">{day.newUsers}</div>
                      <div className="trend-bar-zone">
                        <span
                          className="trend-bar trend-bar-secondary"
                          style={{
                            height: `${Math.max(3, (day.newUsers / trend.maxUsers) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="trend-label">{dayLabel(day.date)}</span>
                    </div>
                  ))}
                </div>
              </article>
            </section>
          ) : null}

          {metricGroups(dashboard).map((group) => (
            <section className="metric-section" key={group.label}>
              <div className="section-heading">
                <p className="eyebrow">{group.label}</p>
                {group.label === 'Accounts' ? (
                  <span className="muted small">
                    Updated {new Date(dashboard.generatedAt).toLocaleString()}
                  </span>
                ) : null}
              </div>
              <div className="grid" aria-label={group.label}>
                {group.metrics.map((metric) => (
                  <article className="card" key={metric.label}>
                    <div className="card-topline">
                      <div className="card-label">{metric.label}</div>
                      <span className="card-icon" aria-hidden="true">
                        {metric.symbol}
                      </span>
                    </div>
                    <div className="card-value">
                      {number.format(metric.value)}
                    </div>
                    <div className="card-detail">{metric.detail}</div>
                  </article>
                ))}
              </div>
            </section>
          ))}

          {platforms ? (
            <section className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Client fleet</p>
                  <h2>Platform distribution</h2>
                </div>
                <span className="status-badge">
                  {number.format(platforms.total)} devices
                </span>
              </div>
              <div className="distribution-list">
                {platforms.rows.map((item) => (
                  <div className="distribution-row" key={item.key}>
                    <div className="distribution-copy">
                      <span>{item.label}</span>
                      <strong>{number.format(item.count)}</strong>
                    </div>
                    <div className="distribution-track" aria-hidden="true">
                      <span
                        style={{
                          width: `${platforms.total > 0 ? (item.count / platforms.total) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="muted small operations-footnote">
                Platform values are collapsed into fixed buckets. Device names,
                device IDs and app-version strings are not included in this
                aggregate surface.
              </p>
            </section>
          ) : null}

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Security boundary</p>
              <h2>Read-only by design</h2>
            </div>
            <p className="muted">
              This console derives operational signals without exposing password
              hashes, refresh-token hashes, raw Labs documents, provider
              credentials or hidden model payloads. Mutating controls stay
              disabled until durable admin roles and audit semantics are
              introduced.
            </p>
          </section>
        </>
      ) : null}
    </>
  );
}
