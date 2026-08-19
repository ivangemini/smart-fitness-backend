'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AdminCountByKey, AdminLabsOperations } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

const countFor = (items: AdminCountByKey[], key: string): number =>
  items.find((item) => item.key === key)?.count ?? 0;

const labelFor = (key: string): string =>
  key
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

export default function LabsOperationsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminLabsOperations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/labs', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('Labs operations request failed');
      setData((await response.json()) as AdminLabsOperations);
    } catch {
      setError('Labs operations data could not be loaded.');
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
      confirmed: countFor(data.documentStatusCounts, 'confirmed'),
      reviewRequired: countFor(data.documentStatusCounts, 'review_required'),
      failedDocuments: countFor(data.documentStatusCounts, 'failed'),
      queuedJobs: countFor(data.processingJobStatusCounts, 'queued'),
      runningJobs: countFor(data.processingJobStatusCounts, 'running'),
      failedJobs: countFor(data.processingJobStatusCounts, 'failed'),
    };
  }, [data]);

  const maxDocumentCount = Math.max(
    1,
    ...(data?.documentStatusCounts.map((item) => item.count) ?? [1]),
  );
  const maxJobCount = Math.max(
    1,
    ...(data?.processingJobStatusCounts.map((item) => item.count) ?? [1]),
  );

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Private processing</p>
          <h1>Labs Operations</h1>
          <p className="muted">
            Pipeline-level visibility for private Labs documents and processing
            jobs. Patient values, marker results, filenames and stored files are
            not returned to this workspace.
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
        <div className="loading-stack" aria-label="Loading Labs operations">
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
            aria-label="Labs operations summary"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">All documents</span>
                <span className="card-icon">L</span>
              </div>
              <div className="card-value">
                {number.format(data.totalDocuments)}
              </div>
              <div className="card-detail">Private Labs document records</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">New documents · 7d</span>
                <span className="card-icon">7</span>
              </div>
              <div className="card-value">
                {number.format(data.documentsLast7Days)}
              </div>
              <div className="card-detail">Created in the last seven days</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Review required</span>
                <span
                  className={
                    summary.reviewRequired > 0
                      ? 'status-badge status-badge-warning'
                      : 'status-badge'
                  }
                >
                  Review
                </span>
              </div>
              <div className="card-value">
                {number.format(summary.reviewRequired)}
              </div>
              <div className="card-detail">Documents awaiting user review</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Pipeline exceptions</span>
                <span
                  className={
                    summary.failedDocuments + summary.failedJobs > 0
                      ? 'status-badge status-badge-warning'
                      : 'status-badge status-badge-live'
                  }
                >
                  {summary.failedDocuments + summary.failedJobs > 0
                    ? 'Attention'
                    : 'Clear'}
                </span>
              </div>
              <div className="card-value">
                {number.format(summary.failedDocuments + summary.failedJobs)}
              </div>
              <div className="card-detail">
                {summary.failedDocuments} documents · {summary.failedJobs} jobs
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Documents</p>
                  <h2>Lifecycle state</h2>
                </div>
                <span className="muted small">
                  {summary.confirmed} confirmed
                </span>
              </div>
              <div className="distribution-list">
                {data.documentStatusCounts.length === 0 ? (
                  <p className="muted small">No Labs documents yet.</p>
                ) : (
                  data.documentStatusCounts.map((item) => (
                    <div className="distribution-row" key={item.key}>
                      <div className="distribution-copy">
                        <span>{labelFor(item.key)}</span>
                        <strong>{number.format(item.count)}</strong>
                      </div>
                      <div className="distribution-track">
                        <span
                          style={{
                            width: `${Math.max(4, (item.count / maxDocumentCount) * 100)}%`,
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
                  <p className="eyebrow">Worker queue</p>
                  <h2>Processing jobs</h2>
                </div>
                <span className="muted small">
                  {summary.queuedJobs} queued · {summary.runningJobs} running
                </span>
              </div>
              <div className="distribution-list">
                {data.processingJobStatusCounts.length === 0 ? (
                  <p className="muted small">No processing jobs recorded.</p>
                ) : (
                  data.processingJobStatusCounts.map((item) => (
                    <div className="distribution-row" key={item.key}>
                      <div className="distribution-copy">
                        <span>{labelFor(item.key)}</span>
                        <strong>{number.format(item.count)}</strong>
                      </div>
                      <div className="distribution-track">
                        <span
                          style={{
                            width: `${Math.max(4, (item.count / maxJobCount) * 100)}%`,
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
              <p className="eyebrow">Sensitive-data boundary</p>
              <h2>Pipeline state only</h2>
            </div>
            <p className="muted">
              Labs Operations exposes aggregate document and worker states only.
              It deliberately excludes filenames, object keys, raw uploads,
              extracted drafts, marker names, values, reference intervals and
              interpretations.
            </p>
          </section>

          <p className="muted small operations-footnote">
            Latest Labs document record:{' '}
            {data.latestDocumentAt
              ? new Date(data.latestDocumentAt).toLocaleString()
              : 'none'}{' '}
            · Updated {new Date(data.generatedAt).toLocaleString()}.
          </p>
        </>
      ) : null}
    </>
  );
}
