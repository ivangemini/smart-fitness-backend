'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type {
  AdminProductAnalytics,
  AdminProductDomainAnalytics,
} from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', {
  style: 'percent',
  maximumFractionDigits: 1,
});

const domainRows = (
  data: AdminProductAnalytics,
): Array<{
  key: string;
  label: string;
  shortLabel: string;
  value: AdminProductDomainAnalytics;
}> => [
  {
    key: 'workouts',
    label: 'Workouts',
    shortLabel: 'W',
    value: data.workouts,
  },
  {
    key: 'nutrition',
    label: 'Nutrition',
    shortLabel: 'N',
    value: data.nutrition,
  },
  { key: 'coach', label: 'Coach', shortLabel: 'C', value: data.coach },
  { key: 'labs', label: 'Labs', shortLabel: 'L', value: data.labs },
  { key: 'social', label: 'Social', shortLabel: 'S', value: data.social },
  {
    key: 'knowledge',
    label: 'Knowledge',
    shortLabel: 'K',
    value: data.knowledge,
  },
];

const activationRate = (
  activated: number,
  newUsersLast30Days: number,
): number => (newUsersLast30Days > 0 ? activated / newUsersLast30Days : 0);

export default function ProductAnalyticsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminProductAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/product', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('product analytics request failed');
      setData((await response.json()) as AdminProductAnalytics);
    } catch {
      setError('Product analytics could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => (data ? domainRows(data) : []), [data]);
  const mostAdopted = useMemo(
    () =>
      rows.reduce<(typeof rows)[number] | null>(
        (best, row) =>
          !best ||
          row.value.uniqueUsersLast30Days > best.value.uniqueUsersLast30Days
            ? row
            : best,
        null,
      ),
    [rows],
  );

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Product analytics</p>
          <h1>Adoption & Activation</h1>
          <p className="muted">
            Aggregate 7-day and 30-day product usage across Workouts, Nutrition,
            Coach, Labs, Social and Knowledge. No workout details, food records,
            questions, Labs results, Social content or learning evidence
            identities are returned.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
            type="button"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? (
        <div className="loading-stack" aria-label="Loading product analytics">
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
                  <p className="eyebrow">New accounts · 30d</p>
                  <div className="hero-number">
                    {number.format(data.newUsersLast30Days)}
                  </div>
                </div>
                <p className="hero-caption">
                  Activation means a new account created in the last 30 days
                  produced at least one qualifying domain record after account
                  creation. Knowledge uses exact-version read evidence. This is
                  not a retention, adherence or success score.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Largest 30d reach</p>
                  <h2>{mostAdopted?.label ?? 'No activity yet'}</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span className="status-dot status-dot-live" />
                {number.format(
                  mostAdopted?.value.uniqueUsersLast30Days ?? 0,
                )}{' '}
                unique accounts
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Aggregate account counts only
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                No per-account behavioral profiles
              </div>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Thirty day domain reach"
          >
            {rows.map((row) => (
              <article className="card" key={row.key}>
                <div className="card-topline">
                  <span className="card-label">{row.label} · 30d users</span>
                  <span className="card-icon">{row.shortLabel}</span>
                </div>
                <div className="card-value">
                  {number.format(row.value.uniqueUsersLast30Days)}
                </div>
                <div className="card-detail">
                  {number.format(row.value.eventsLast7Days)} events in 7d ·{' '}
                  {number.format(row.value.eventsLast30Days)} in 30d
                </div>
              </article>
            ))}
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">New-account activation · 30d</p>
                  <h2>First recorded domain use</h2>
                </div>
              </div>
              <div className="distribution-list">
                {rows.map((row) => {
                  const rate = activationRate(
                    row.value.newUserActivationLast30Days,
                    data.newUsersLast30Days,
                  );
                  return (
                    <div className="distribution-row" key={row.key}>
                      <div className="distribution-copy">
                        <span>{row.label}</span>
                        <strong>
                          {number.format(row.value.newUserActivationLast30Days)}{' '}
                          · {percent.format(rate)}
                        </strong>
                      </div>
                      <div className="distribution-track">
                        <span
                          style={{
                            width: `${Math.max(
                              row.value.newUserActivationLast30Days > 0 ? 4 : 0,
                              Math.min(100, rate * 100),
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Latest activity</p>
                  <h2>Freshness by domain</h2>
                </div>
              </div>
              <div className="content-boundary-list">
                {rows.map((row) => (
                  <div className="content-boundary-item" key={row.key}>
                    <span className="status-dot status-dot-live" />
                    <span>
                      {row.label}:{' '}
                      {row.value.latestActivityAt
                        ? new Date(row.value.latestActivityAt).toLocaleString()
                        : 'no recorded activity'}
                    </span>
                  </div>
                ))}
              </div>
            </article>
          </section>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Interpretation boundary</p>
              <h2>Operational product signals, not user scoring</h2>
            </div>
            <p className="muted">
              Counts describe recorded feature use. Knowledge events are
              exact-version read-state records, not quiz attempts or repeated
              page views. Metrics do not measure workout quality, nutrition
              adherence, health outcomes, Coach usefulness, Labs status, Social
              quality or learning quality, and they never rank individual
              accounts.
            </p>
          </article>

          <p className="muted small operations-footnote">
            Updated {new Date(data.generatedAt).toLocaleString()}.
          </p>
        </>
      ) : null}
    </>
  );
}
