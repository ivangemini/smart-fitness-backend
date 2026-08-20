'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type {
  AdminAiOperations,
  AdminDeliverySyncOperations,
  AdminLabsOperations,
  AdminPrivacyOperations,
  AdminSocialOperations,
} from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

type OperationsSnapshot = {
  ai: AdminAiOperations;
  labs: AdminLabsOperations;
  social: AdminSocialOperations;
  delivery: AdminDeliverySyncOperations;
  privacy: AdminPrivacyOperations;
};

const countFor = (
  items: readonly { key: string; count: number }[],
  key: string,
): number => items.find((item) => item.key === key)?.count ?? 0;

const sumCounts = (items: readonly { count: number }[]): number =>
  items.reduce((sum, item) => sum + item.count, 0);

export default function OperationsCenterPage() {
  const router = useRouter();
  const [data, setData] = useState<OperationsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const get = useCallback(
    async <T,>(path: string): Promise<T> => {
      const response = await fetch(path, { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        throw new Error('admin authorization required');
      }
      if (!response.ok) throw new Error(`request failed: ${path}`);
      return (await response.json()) as T;
    },
    [router],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      // Keep protected BFF requests serialized. A simultaneous 401 across several
      // requests could otherwise race the single-use refresh-token rotation.
      const ai = await get<AdminAiOperations>('/api/admin/ai');
      const labs = await get<AdminLabsOperations>('/api/admin/labs');
      const social = await get<AdminSocialOperations>('/api/admin/social');
      const delivery = await get<AdminDeliverySyncOperations>(
        '/api/admin/delivery-sync',
      );
      const privacy = await get<AdminPrivacyOperations>('/api/admin/privacy');
      setData({ ai, labs, social, delivery, privacy });
    } catch (loadError) {
      if (
        loadError instanceof Error &&
        loadError.message === 'admin authorization required'
      ) {
        return;
      }
      setError('Operations Center data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [get]);

  useEffect(() => {
    void load();
  }, [load]);

  const signals = useMemo(() => {
    if (!data) return null;

    const coachFailures = countFor(data.ai.statusCounts, 'failed');
    const failedLabDocuments = countFor(
      data.labs.documentStatusCounts,
      'failed',
    );
    const failedLabJobs = countFor(
      data.labs.processingJobStatusCounts,
      'failed',
    );
    const openReports =
      countFor(data.social.reports.statusCounts, 'received') +
      countFor(data.social.reports.statusCounts, 'reviewing');
    const moderationFailures = sumCounts(
      data.social.automatedModeration.failureCodeCounts,
    );
    const mediaGovernanceAttention =
      data.social.governance.assets.reviewRequired +
      data.social.governance.assets.staleProcessingLeases +
      data.social.governance.appeals.pending +
      data.social.governance.cleanup.dueNow +
      data.social.governance.cleanup.staleClaims;
    const deliveryAttention =
      data.delivery.pushOutbox.dueNow +
      data.delivery.pushOutbox.staleClaims +
      data.delivery.conflicts.unresolved;
    const privacyOverdue = data.privacy.cleanup.overdue;

    const rows = [
      {
        key: 'coach',
        label: 'Coach',
        href: '/ai',
        count: coachFailures,
        detail: 'Failed runs in the last 7 days',
        breakdown: `${number.format(data.ai.totalRunsLast7Days)} total runs · ${number.format(data.ai.uniqueUsersLast7Days)} accounts`,
      },
      {
        key: 'labs',
        label: 'Labs',
        href: '/labs',
        count: failedLabDocuments + failedLabJobs,
        detail: 'Failed document or processing records',
        breakdown: `${number.format(failedLabDocuments)} documents · ${number.format(failedLabJobs)} jobs`,
      },
      {
        key: 'social',
        label: 'Social',
        href: '/social',
        count: openReports + moderationFailures + mediaGovernanceAttention,
        detail: 'Reports, moderation failures and media-governance backlog',
        breakdown: `${number.format(openReports)} reports · ${number.format(moderationFailures)} moderation failures · ${number.format(mediaGovernanceAttention)} media`,
      },
      {
        key: 'delivery',
        label: 'Delivery & Sync',
        href: '/delivery-sync',
        count: deliveryAttention,
        detail: 'Due queue work, stale claims or unresolved conflicts',
        breakdown: `${number.format(data.delivery.pushOutbox.dueNow)} due · ${number.format(data.delivery.pushOutbox.staleClaims)} stale · ${number.format(data.delivery.conflicts.unresolved)} conflicts`,
      },
      {
        key: 'privacy',
        label: 'Privacy',
        href: '/privacy',
        count: privacyOverdue,
        detail: 'Overdue non-completed cleanup operations',
        breakdown: `${number.format(data.privacy.exportRequests.last7Days)} export requests in 7d`,
      },
    ];

    return {
      rows,
      attentionTotal: rows.reduce((sum, row) => sum + row.count, 0),
      domainsWithAttention: rows.filter((row) => row.count > 0).length,
      social: {
        openReports,
        moderationFailures,
        mediaGovernanceAttention,
      },
    };
  }, [data]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Operations center</p>
          <h1>Attention Queue</h1>
          <p className="muted">
            Consolidated read-only operational records that may need review
            across AI, Labs, moderation, media governance, delivery, sync and
            privacy.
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
        <div className="loading-stack" aria-label="Loading operations center">
          <div className="grid">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
          <div className="skeleton" />
        </div>
      ) : null}

      {data && signals ? (
        <>
          <section className="dashboard-hero">
            <article className="panel hero-panel">
              <div className="hero-panel-content">
                <div>
                  <p className="eyebrow">Attention records</p>
                  <div className="hero-number">
                    {number.format(signals.attentionTotal)}
                  </div>
                </div>
                <p className="hero-caption">
                  Sum of bounded operational backlog/failure signals below. This
                  is queue volume, not a severity score or system health score.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Domains requiring review</p>
                  <h2>{signals.domainsWithAttention} of 5</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span
                  className={
                    signals.domainsWithAttention === 0
                      ? 'status-dot status-dot-live'
                      : 'security-dot'
                  }
                />
                {signals.domainsWithAttention === 0
                  ? 'No bounded attention signals detected'
                  : 'One or more operational queues need review'}
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Read-only diagnostics
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                No user payload aggregation
              </div>
            </article>
          </section>

          <section className="grid metric-section" aria-label="Attention queue">
            {signals.rows.map((row) => (
              <article className="card" key={row.key}>
                <div className="card-topline">
                  <span className="card-label">{row.label}</span>
                  <span
                    className={
                      row.count === 0
                        ? 'status-dot status-dot-live'
                        : 'security-dot'
                    }
                  />
                </div>
                <div className="card-value">{number.format(row.count)}</div>
                <div className="card-detail">{row.detail}</div>
                <p className="muted small">{row.breakdown}</p>
                <Link className="quick-link" href={row.href}>
                  <span className="quick-link-copy">
                    <strong>Open {row.label}</strong>
                    <span>Inspect aggregate diagnostics</span>
                  </span>
                  <span className="quick-link-arrow">→</span>
                </Link>
              </article>
            ))}
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Delivery detail</p>
                  <h2>Queue and conflict pressure</h2>
                </div>
              </div>
              <div className="content-boundary-list">
                <div className="content-boundary-item">
                  <span className="security-dot" />
                  {number.format(data.delivery.pushOutbox.dueNow)} due push
                  records
                </div>
                <div className="content-boundary-item">
                  <span className="security-dot" />
                  {number.format(data.delivery.pushOutbox.staleClaims)} stale
                  claim leases
                </div>
                <div className="content-boundary-item">
                  <span className="security-dot" />
                  {number.format(data.delivery.conflicts.unresolved)} unresolved
                  sync conflicts
                </div>
              </div>
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Trust & safety detail</p>
                  <h2>Reports and media governance</h2>
                </div>
              </div>
              <div className="content-boundary-list">
                <div className="content-boundary-item">
                  <span className="security-dot" />
                  {number.format(signals.social.openReports)} open reports
                </div>
                <div className="content-boundary-item">
                  <span className="security-dot" />
                  {number.format(signals.social.moderationFailures)} automated
                  moderation failures
                </div>
                <div className="content-boundary-item">
                  <span className="security-dot" />
                  {number.format(signals.social.mediaGovernanceAttention)} media
                  governance attention records
                </div>
                <div className="content-boundary-item">
                  <span className="status-dot status-dot-live" />
                  {number.format(data.social.governance.legalHolds.active)}{' '}
                  active legal holds tracked separately from queue volume
                </div>
              </div>
            </article>
          </section>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Request boundary</p>
              <h2>Serialized protected reads</h2>
            </div>
            <p className="muted">
              Operations Center deliberately reads its protected admin sources
              sequentially. This prevents simultaneous expired-token requests
              from racing the single-use refresh-token rotation while preserving
              the existing fail-closed admin authorization boundary.
            </p>
          </article>

          <p className="muted small operations-footnote">
            Data timestamps remain owned by each source workspace. Refresh reads
            the five protected sources again in a fixed sequence.
          </p>
        </>
      ) : null}
    </>
  );
}
