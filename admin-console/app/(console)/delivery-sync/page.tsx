'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminDeliverySyncOperations } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

export default function DeliverySyncOperationsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminDeliverySyncOperations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/delivery-sync', {
        cache: 'no-store',
      });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok)
        throw new Error('delivery sync operations request failed');
      setData((await response.json()) as AdminDeliverySyncOperations);
    } catch {
      setError('Delivery and sync operations data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const queueAttention = useMemo(() => {
    if (!data) return 0;
    return data.pushOutbox.dueNow + data.pushOutbox.staleClaims;
  }, [data]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Reliability</p>
          <h1>Delivery & Sync</h1>
          <p className="muted">
            Push-delivery queue and synchronization health without notification
            content, device identifiers, tokens, sync payloads or conflict data.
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
        <div className="loading-stack" aria-label="Loading delivery and sync">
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
                  <p className="eyebrow">Active push registrations</p>
                  <div className="hero-number">
                    {number.format(data.pushRegistrations.active)}
                  </div>
                </div>
                <p className="hero-caption">
                  Active server-side delivery registrations across{' '}
                  {number.format(data.pushRegistrations.uniqueUsers)} accounts.
                  Push tokens and device identifiers are not returned.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Queue attention</p>
                  <h2>{number.format(queueAttention)} records</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span
                  className={
                    data.pushOutbox.dueNow === 0
                      ? 'status-dot status-dot-live'
                      : 'security-dot'
                  }
                />
                {number.format(data.pushOutbox.dueNow)} due pending/retryable
              </div>
              <div className="content-boundary-item">
                <span
                  className={
                    data.pushOutbox.staleClaims === 0
                      ? 'status-dot status-dot-live'
                      : 'security-dot'
                  }
                />
                {number.format(data.pushOutbox.staleClaims)} expired claim
                leases
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Read-only queue diagnostics
              </div>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Delivery summary"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Push created · 7d</span>
                <span className="card-icon">P</span>
              </div>
              <div className="card-value">
                {number.format(data.pushOutbox.createdLast7Days)}
              </div>
              <div className="card-detail">
                {number.format(data.pushOutbox.deliveredLast7Days)} delivered ·{' '}
                {number.format(data.pushOutbox.terminalLast7Days)} terminal
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Sync operations · 7d</span>
                <span className="card-icon">S</span>
              </div>
              <div className="card-value">
                {number.format(data.syncOperations.totalLast7Days)}
              </div>
              <div className="card-detail">
                {number.format(data.syncOperations.appliedLast7Days)} applied ·{' '}
                {number.format(data.syncOperations.withErrorLast7Days)} with
                error
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Unresolved conflicts</span>
                <span className="card-icon">C</span>
              </div>
              <div className="card-value">
                {number.format(data.conflicts.unresolved)}
              </div>
              <div className="card-detail">
                {number.format(data.conflicts.detectedLast7Days)} detected ·{' '}
                {number.format(data.conflicts.resolvedLast7Days)} resolved in 7d
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Registration accounts</span>
                <span className="card-icon">U</span>
              </div>
              <div className="card-value">
                {number.format(data.pushRegistrations.uniqueUsers)}
              </div>
              <div className="card-detail">
                Accounts with active push delivery
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Push outbox</p>
                  <h2>Lifecycle states</h2>
                </div>
              </div>
              <CountDistribution items={data.pushOutbox.statusCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Push outbox</p>
                  <h2>Failure codes · 7d</h2>
                </div>
              </div>
              <CountDistribution
                items={data.pushOutbox.failureCodeCountsLast7Days}
                emptyLabel="No push failure codes in this window."
              />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Push registrations</p>
                  <h2>Platforms</h2>
                </div>
              </div>
              <CountDistribution
                items={data.pushRegistrations.platformCounts}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Push registrations</p>
                  <h2>Providers</h2>
                </div>
              </div>
              <CountDistribution
                items={data.pushRegistrations.providerCounts}
              />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Synchronization</p>
                  <h2>Operation status · 7d</h2>
                </div>
              </div>
              <CountDistribution
                items={data.syncOperations.statusCountsLast7Days}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Conflicts</p>
                  <h2>Current status</h2>
                </div>
              </div>
              <CountDistribution items={data.conflicts.statusCounts} />
            </article>
          </section>

          <article className="panel distribution-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Conflicts</p>
                <h2>Types detected · 7d</h2>
              </div>
            </div>
            <CountDistribution items={data.conflicts.typeCountsLast7Days} />
          </article>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Security boundary</p>
              <h2>Operational metadata, not delivery payloads</h2>
            </div>
            <p className="muted">
              The admin DTO excludes push title/body/destination, provider
              message identifiers, push tokens, device IDs, idempotency keys,
              sync payload/error JSON, conflict payloads, revisions and
              resolution request material.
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
