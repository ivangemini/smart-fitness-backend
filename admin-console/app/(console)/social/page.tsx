'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminSocialOperations } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

const countFor = (
  items: AdminSocialOperations['reports']['statusCounts'],
  key: string,
): number => items.find((item) => item.key === key)?.count ?? 0;

export default function SocialOperationsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminSocialOperations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/social', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('social operations request failed');
      setData((await response.json()) as AdminSocialOperations);
    } catch {
      setError('Social operations data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const openReports = useMemo(() => {
    if (!data) return 0;
    return (
      countFor(data.reports.statusCounts, 'received') +
      countFor(data.reports.statusCounts, 'reviewing')
    );
  }, [data]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Trust & safety</p>
          <h1>Social & Moderation</h1>
          <p className="muted">
            Aggregate report, restriction and automated moderation health. User
            content, evidence snapshots and operator identities stay outside
            this surface.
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
        <div className="loading-stack" aria-label="Loading Social operations">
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
                  <p className="eyebrow">Reports received</p>
                  <div className="hero-number">
                    {number.format(data.reports.total)}
                  </div>
                </div>
                <p className="hero-caption">
                  Durable Social reports across profiles, workout posts and
                  comments. This page exposes queue state only, never report
                  snapshots or reported content.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Review queue</p>
                  <h2>{number.format(openReports)} open reports</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span className="status-dot status-dot-live" />
                {number.format(data.reports.last7Days)} received in the last 7
                days
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                {number.format(data.restrictions.active)} active restrictions
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                No moderation write actions exposed
              </div>
            </article>
          </section>

          <section className="grid metric-section" aria-label="Social summary">
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Reports · 7d</span>
                <span className="card-icon">R</span>
              </div>
              <div className="card-value">
                {number.format(data.reports.last7Days)}
              </div>
              <div className="card-detail">
                Latest{' '}
                {data.reports.latestCreatedAt
                  ? new Date(data.reports.latestCreatedAt).toLocaleString()
                  : 'none'}
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Moderator actions · 7d</span>
                <span className="card-icon">M</span>
              </div>
              <div className="card-value">
                {number.format(data.moderationActions.last7Days)}
              </div>
              <div className="card-detail">
                {number.format(data.moderationActions.total)} durable actions
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Active restrictions</span>
                <span className="card-icon">H</span>
              </div>
              <div className="card-value">
                {number.format(data.restrictions.active)}
              </div>
              <div className="card-detail">
                Hidden Social targets still active
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Automated moderation · 7d</span>
                <span className="card-icon">A</span>
              </div>
              <div className="card-value">
                {number.format(data.automatedModeration.totalRunsLast7Days)}
              </div>
              <div className="card-detail">
                {number.format(data.automatedModeration.uniqueUsersLast7Days)}{' '}
                accounts ·{' '}
                {Math.round(data.automatedModeration.averageLatencyMs)} ms
                average
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Reports</p>
                  <h2>Queue status</h2>
                </div>
              </div>
              <CountDistribution items={data.reports.statusCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Reports</p>
                  <h2>Reason distribution</h2>
                </div>
              </div>
              <CountDistribution items={data.reports.reasonCounts} />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Automated moderation</p>
                  <h2>Decisions · 7d</h2>
                </div>
              </div>
              <CountDistribution
                items={data.automatedModeration.decisionCounts}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Automated moderation</p>
                  <h2>Terminal states · 7d</h2>
                </div>
              </div>
              <CountDistribution
                items={data.automatedModeration.terminalStateCounts}
              />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Coverage</p>
                  <h2>Moderation surfaces · 7d</h2>
                </div>
              </div>
              <CountDistribution
                items={data.automatedModeration.surfaceCounts}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Moderation pipeline</p>
                  <h2>Failure codes · 7d</h2>
                </div>
              </div>
              <CountDistribution
                items={data.automatedModeration.failureCodeCounts}
                emptyLabel="No moderation failures in this window."
              />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Restrictions</p>
                  <h2>Active target types</h2>
                </div>
              </div>
              <CountDistribution
                items={data.restrictions.activeTargetTypeCounts}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Human moderation</p>
                  <h2>Action history</h2>
                </div>
              </div>
              <CountDistribution items={data.moderationActions.actionCounts} />
            </article>
          </section>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Security boundary</p>
              <h2>Aggregate trust-and-safety telemetry only</h2>
            </div>
            <p className="muted">
              The admin DTO excludes reporter/target account identifiers,
              moderation evidence snapshots, user-authored text, submission
              keys, content hashes, provider/model identifiers and moderator
              operator identities.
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
