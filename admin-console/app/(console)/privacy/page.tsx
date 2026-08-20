'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminPrivacyOperations } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

export default function PrivacyOperationsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminPrivacyOperations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/privacy', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('privacy operations request failed');
      setData((await response.json()) as AdminPrivacyOperations);
    } catch {
      setError('Privacy operations data could not be loaded.');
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
          <p className="eyebrow">Account lifecycle</p>
          <h1>Privacy & Data Operations</h1>
          <p className="muted">
            Aggregate health for data-access exports, delivery cleanup and
            account deletion. Identifiers, secrets and exported content stay out
            of the console.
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
        <div className="loading-stack" aria-label="Loading privacy operations">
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
                  <p className="eyebrow">Export requests · 7 days</p>
                  <div className="hero-number">
                    {number.format(data.exportRequests.last7Days)}
                  </div>
                </div>
                <p className="hero-caption">
                  Recent privacy export demand. This surface observes lifecycle
                  state only; it cannot open export artifacts or identify the
                  requesting account.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Cleanup signal</p>
                  <h2>Retention deadlines</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span
                  className={
                    data.cleanup.overdue === 0
                      ? 'status-dot status-dot-live'
                      : 'security-dot'
                  }
                />
                {number.format(data.cleanup.overdue)} overdue cleanup operations
              </div>
              <p
                className={data.cleanup.overdue === 0 ? 'muted small' : 'error'}
              >
                {data.cleanup.overdue === 0
                  ? 'No overdue non-completed export cleanup operation is visible.'
                  : 'Attention required: one or more cleanup operations are past due.'}
              </p>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Privacy operations summary"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Export requests</span>
                <span className="card-icon">R</span>
              </div>
              <div className="card-value">
                {number.format(data.exportRequests.total)}
              </div>
              <div className="card-detail">
                All persisted preparation receipts
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Export artifacts</span>
                <span className="card-icon">A</span>
              </div>
              <div className="card-value">
                {number.format(data.exportArtifacts.total)}
              </div>
              <div className="card-detail">
                Lifecycle records, not artifact contents
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Active download grants</span>
                <span className="card-icon">G</span>
              </div>
              <div className="card-value">
                {number.format(data.activeDownloadGrants)}
              </div>
              <div className="card-detail">
                Unrevoked grants that have not expired
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Deletion requests · 7 days</span>
                <span className="card-icon">D</span>
              </div>
              <div className="card-value">
                {number.format(data.deletionReceipts.createdLast7Days)}
              </div>
              <div className="card-detail">
                {number.format(data.deletionReceipts.completedLast7Days)}{' '}
                completed in 7 days
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Data export</p>
                  <h2>Artifact lifecycle</h2>
                </div>
              </div>
              <CountDistribution items={data.exportArtifacts.stateCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Retention worker</p>
                  <h2>Cleanup status</h2>
                </div>
              </div>
              <CountDistribution items={data.cleanup.statusCounts} />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Account deletion</p>
                  <h2>Request status</h2>
                </div>
              </div>
              <CountDistribution items={data.deletionReceipts.statusCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Blocked deletion</p>
                  <h2>Blocker codes</h2>
                </div>
              </div>
              <CountDistribution
                emptyLabel="No blocked-deletion reason is currently recorded."
                items={data.deletionReceipts.blockerCodeCounts}
              />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Export failures</p>
                  <h2>Bounded failure codes</h2>
                </div>
              </div>
              <CountDistribution
                emptyLabel="No export artifact failure is currently recorded."
                items={data.exportArtifacts.failureCodeCounts}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Boundary</p>
                  <h2>No private payload inspection</h2>
                </div>
              </div>
              <div className="editorial-boundary-copy">
                <p>
                  Account IDs, request references, object keys, filenames,
                  fingerprints, status-secret hashes and download-token hashes
                  are deliberately absent from this response.
                </p>
                <p>
                  The console exposes no deletion, grant, artifact or cleanup
                  mutation. Those controls need a separately reviewed operator
                  permission and audit contract.
                </p>
              </div>
            </article>
          </section>

          <p className="muted small operations-footnote">
            Updated {new Date(data.generatedAt).toLocaleString()}.
            {data.exportRequests.latestCreatedAt
              ? ` Latest export request ${new Date(data.exportRequests.latestCreatedAt).toLocaleString()}.`
              : ''}
            {data.deletionReceipts.latestCreatedAt
              ? ` Latest deletion request ${new Date(data.deletionReceipts.latestCreatedAt).toLocaleString()}.`
              : ''}
          </p>
        </>
      ) : null}
    </>
  );
}
