'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { AdminDashboard } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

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
          <p className="muted">Live read-only product and account signals.</p>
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

      {dashboard ? (
        <section className="grid" aria-label="Product metrics">
          <article className="card">
            <div className="card-label">Total users</div>
            <div className="card-value">
              {number.format(dashboard.totalUsers)}
            </div>
          </article>
          <article className="card">
            <div className="card-label">New users · 7 days</div>
            <div className="card-value">
              {number.format(dashboard.newUsersLast7Days)}
            </div>
          </article>
          <article className="card">
            <div className="card-label">Active accounts</div>
            <div className="card-value">
              {number.format(dashboard.activeUsers)}
            </div>
          </article>
          <article className="card">
            <div className="card-label">Completed workouts · 7 days</div>
            <div className="card-value">
              {number.format(dashboard.completedWorkoutsLast7Days)}
            </div>
          </article>
        </section>
      ) : null}

      <section className="panel">
        <p className="eyebrow">Foundation</p>
        <h2>Admin console v1</h2>
        <p className="muted">
          This first slice is intentionally read-only. Mutating operations,
          moderation, feature flags, Knowledge publishing and Labs operations
          require explicit privilege and audit contracts before they are enabled
          here.
        </p>
      </section>
    </>
  );
}
