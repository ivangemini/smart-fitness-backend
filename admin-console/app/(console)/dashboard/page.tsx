'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { AdminDashboard } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

const metricGroups = (dashboard: AdminDashboard) => [
  {
    label: 'Accounts',
    metrics: [
      ['Total users', dashboard.totalUsers],
      ['New users · 7 days', dashboard.newUsersLast7Days],
      ['New users · 30 days', dashboard.newUsersLast30Days],
      ['Active accounts', dashboard.activeUsers],
    ],
  },
  {
    label: 'Product activity · 7 days',
    metrics: [
      ['Completed workouts', dashboard.completedWorkoutsLast7Days],
      ['Food entries', dashboard.foodEntriesLast7Days],
      ['Coach runs', dashboard.coachRunsLast7Days],
      ['Lab documents', dashboard.labDocumentsLast7Days],
      ['Social workout posts', dashboard.socialPostsLast7Days],
    ],
  },
] as const;

export default function DashboardPage() {
  const router = useRouter();
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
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

    return () => {
      active = false;
    };
  }, [router]);

  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">Operations</p>
          <h1>Dashboard</h1>
          <p className="muted">
            Live server-authoritative account and product activity signals.
          </p>
        </div>
        {dashboard ? (
          <span className="muted">
            Updated {new Date(dashboard.generatedAt).toLocaleString()}
          </span>
        ) : null}
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!dashboard && !error ? (
        <p className="loading">Loading dashboard…</p>
      ) : null}

      {dashboard
        ? metricGroups(dashboard).map((group) => (
            <section className="metric-section" key={group.label}>
              <div className="section-heading">
                <p className="eyebrow">{group.label}</p>
              </div>
              <div className="grid" aria-label={group.label}>
                {group.metrics.map(([label, value]) => (
                  <article className="card" key={label}>
                    <div className="card-label">{label}</div>
                    <div className="card-value">{number.format(value)}</div>
                  </article>
                ))}
              </div>
            </section>
          ))
        : null}

      <section className="panel boundary-panel">
        <div>
          <p className="eyebrow">Security boundary</p>
          <h2>Read-only operations surface</h2>
        </div>
        <p className="muted">
          Metrics are derived from production-authoritative tables without
          exposing password hashes, refresh-token hashes, raw Labs documents,
          provider credentials or hidden model payloads. Mutating admin operations
          remain disabled until persisted roles and durable audit semantics are
          introduced.
        </p>
      </section>
    </>
  );
}
