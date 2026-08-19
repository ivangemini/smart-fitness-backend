'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AdminAiOperations, AdminCountByKey } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

const countFor = (items: AdminCountByKey[], key: string): number =>
  items.find((item) => item.key === key)?.count ?? 0;

const labelFor = (key: string): string =>
  key
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

const domainLabel = (key: string): string =>
  ({
    strength: 'Strength',
    nutrition: 'Nutrition',
    safety_recovery: 'Safety & recovery',
    combined: 'Combined',
  })[key] ?? labelFor(key);

const durationLabel = (durationMs: number): string => {
  if (durationMs <= 0) return '—';
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`;
  return `${(durationMs / 1000).toFixed(1)} s`;
};

export default function AiOperationsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminAiOperations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/ai', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('AI operations request failed');
      setData((await response.json()) as AdminAiOperations);
    } catch {
      setError('AI operations data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => {
    if (!data) return null;
    return {
      completed: countFor(data.statusCounts, 'completed'),
      failed: countFor(data.statusCounts, 'failed'),
      rejected: countFor(data.statusCounts, 'rejected'),
      pending:
        countFor(data.statusCounts, 'queued') +
        countFor(data.statusCounts, 'running'),
    };
  }, [data]);

  const maxDomainCount = Math.max(
    1,
    ...(data?.domainCounts.map((item) => item.count) ?? [1]),
  );
  const maxStatusCount = Math.max(
    1,
    ...(data?.statusCounts.map((item) => item.count) ?? [1]),
  );
  const maxRequestCount = Math.max(
    1,
    ...(data?.requestTypeCounts.map((item) => item.count) ?? [1]),
  );
  const maxFailureCount = Math.max(
    1,
    ...(data?.failureCodeCounts.map((item) => item.count) ?? [1]),
  );

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Coach runtime</p>
          <h1>AI Operations</h1>
          <p className="muted">
            Privacy-safe operational telemetry for Coach executions. Request
            text, context snapshots, model outputs and provider payloads stay
            outside the admin response.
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
        <div className="loading-stack" aria-label="Loading AI operations">
          <div className="grid">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
          <div className="skeleton" />
        </div>
      ) : null}

      {data && summary ? (
        <>
          <section
            className="grid metric-section"
            aria-label="AI operations summary"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Coach runs · 7d</span>
                <span className="card-icon">AI</span>
              </div>
              <div className="card-value">
                {number.format(data.totalRunsLast7Days)}
              </div>
              <div className="card-detail">All run statuses combined</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Unique users · 7d</span>
                <span className="card-icon">U</span>
              </div>
              <div className="card-value">
                {number.format(data.uniqueUsersLast7Days)}
              </div>
              <div className="card-detail">
                Distinct accounts requesting Coach
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Avg completed runtime</span>
                <span className="status-badge">Latency</span>
              </div>
              <div className="card-value compact-card-value">
                {durationLabel(data.averageCompletedDurationMs)}
              </div>
              <div className="card-detail">
                Started → completed, successful runs · 7d
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Exceptions · 7d</span>
                <span
                  className={
                    summary.failed > 0
                      ? 'status-badge status-badge-warning'
                      : 'status-badge status-badge-live'
                  }
                >
                  {summary.failed > 0 ? 'Attention' : 'Clear'}
                </span>
              </div>
              <div className="card-value">{number.format(summary.failed)}</div>
              <div className="card-detail">
                {summary.rejected} rejected · {summary.pending} queued/running ·{' '}
                {summary.completed} completed
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Execution state</p>
                  <h2>Run status · 7 days</h2>
                </div>
                <span className="muted small">
                  Updated {new Date(data.generatedAt).toLocaleString()}
                </span>
              </div>
              <div className="distribution-list">
                {data.statusCounts.length === 0 ? (
                  <p className="muted small">No Coach runs in this window.</p>
                ) : (
                  data.statusCounts.map((item) => (
                    <div className="distribution-row" key={item.key}>
                      <div className="distribution-copy">
                        <span>{labelFor(item.key)}</span>
                        <strong>{number.format(item.count)}</strong>
                      </div>
                      <div className="distribution-track">
                        <span
                          style={{
                            width: `${Math.max(
                              4,
                              (item.count / maxStatusCount) * 100,
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Routing</p>
                  <h2>Coach domains · 7 days</h2>
                </div>
              </div>
              <div className="distribution-list">
                {data.domainCounts.length === 0 ? (
                  <p className="muted small">
                    No domain activity in this window.
                  </p>
                ) : (
                  data.domainCounts.map((item) => (
                    <div className="distribution-row" key={item.key}>
                      <div className="distribution-copy">
                        <span>{domainLabel(item.key)}</span>
                        <strong>{number.format(item.count)}</strong>
                      </div>
                      <div className="distribution-track">
                        <span
                          style={{
                            width: `${Math.max(
                              4,
                              (item.count / maxDomainCount) * 100,
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Intent mix</p>
                  <h2>Request types · 7 days</h2>
                </div>
              </div>
              <div className="distribution-list">
                {data.requestTypeCounts.length === 0 ? (
                  <p className="muted small">No request-type activity.</p>
                ) : (
                  data.requestTypeCounts.map((item) => (
                    <div className="distribution-row" key={item.key}>
                      <div className="distribution-copy">
                        <span>{labelFor(item.key)}</span>
                        <strong>{number.format(item.count)}</strong>
                      </div>
                      <div className="distribution-track">
                        <span
                          style={{
                            width: `${Math.max(
                              4,
                              (item.count / maxRequestCount) * 100,
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Failure telemetry</p>
                  <h2>Failure codes · 7 days</h2>
                </div>
              </div>
              <div className="distribution-list">
                {data.failureCodeCounts.length === 0 ? (
                  <div className="quiet-success-state">
                    <span className="status-dot status-dot-live" />
                    No failed Coach runs recorded in this window.
                  </div>
                ) : (
                  data.failureCodeCounts.map((item) => (
                    <div className="distribution-row" key={item.key}>
                      <div className="distribution-copy">
                        <span>{item.key}</span>
                        <strong>{number.format(item.count)}</strong>
                      </div>
                      <div className="distribution-track distribution-track-warning">
                        <span
                          style={{
                            width: `${Math.max(
                              4,
                              (item.count / maxFailureCount) * 100,
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </article>
          </section>

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Privacy boundary</p>
              <h2>Metadata, not conversations</h2>
            </div>
            <p className="muted">
              AI Operations aggregates status, domain, request type, timestamps,
              duration and failure code only. It does not expose user questions,
              context snapshots, generated answers, detailed error messages,
              arbitrary error details, provider payloads or credentials.
            </p>
          </section>

          <p className="muted small operations-footnote">
            Latest recorded Coach run:{' '}
            {data.latestRunAt
              ? new Date(data.latestRunAt).toLocaleString()
              : 'none'}
            . Token/cost analytics are intentionally absent because the current
            canonical run schema does not persist reviewed provider usage
            metadata.
          </p>
        </>
      ) : null}
    </>
  );
}
