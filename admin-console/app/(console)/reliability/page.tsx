'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type {
  AdminAiOperations,
  AdminDashboard,
  AdminDeliverySyncOperations,
  AdminKnowledgeOperations,
  AdminLabsOperations,
  AdminPrivacyOperations,
  AdminSocialOperations,
} from '@/lib/admin-types';

const number = new Intl.NumberFormat('ru-RU');

type ReliabilitySnapshot = {
  dashboard: AdminDashboard;
  ai: AdminAiOperations;
  labs: AdminLabsOperations;
  knowledge: AdminKnowledgeOperations;
  social: AdminSocialOperations;
  delivery: AdminDeliverySyncOperations;
  privacy: AdminPrivacyOperations;
};

type ReliabilityRow = {
  key: string;
  label: string;
  href: string;
  volume: number;
  exceptions: number;
  latestAt: string | null;
  detail: string;
};

const countFor = (
  items: readonly { key: string; count: number }[],
  key: string,
): number => items.find((item) => item.key === key)?.count ?? 0;

const sumCounts = (items: readonly { count: number }[]): number =>
  items.reduce((sum, item) => sum + item.count, 0);

const latestTimestamp = (...values: Array<string | null>): string | null => {
  const timestamps = values
    .filter((value): value is string => Boolean(value))
    .map((value) => Date.parse(value))
    .filter((value) => Number.isFinite(value));

  return timestamps.length > 0
    ? new Date(Math.max(...timestamps)).toISOString()
    : null;
};

const formatDate = (value: string | null): string =>
  value ? new Date(value).toLocaleString('ru-RU') : 'Нет записей';

export default function ReliabilityPage() {
  const router = useRouter();
  const [data, setData] = useState<ReliabilitySnapshot | null>(null);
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
      // Keep protected reads serialized so an expired access cookie cannot make
      // several requests race the single-use refresh-token rotation.
      const dashboard = await get<AdminDashboard>('/api/admin/dashboard');
      const ai = await get<AdminAiOperations>('/api/admin/ai');
      const labs = await get<AdminLabsOperations>('/api/admin/labs');
      const knowledge = await get<AdminKnowledgeOperations>(
        '/api/admin/knowledge',
      );
      const social = await get<AdminSocialOperations>('/api/admin/social');
      const delivery = await get<AdminDeliverySyncOperations>(
        '/api/admin/delivery-sync',
      );
      const privacy = await get<AdminPrivacyOperations>('/api/admin/privacy');
      setData({ dashboard, ai, labs, knowledge, social, delivery, privacy });
    } catch (loadError) {
      if (
        loadError instanceof Error &&
        loadError.message === 'admin authorization required'
      ) {
        return;
      }
      setError('Не удалось загрузить телеметрию надёжности.');
    } finally {
      setLoading(false);
    }
  }, [get]);

  useEffect(() => {
    void load();
  }, [load]);

  const matrix = useMemo(() => {
    if (!data) return null;

    const coachExceptions =
      countFor(data.ai.statusCounts, 'failed') +
      countFor(data.ai.agents.statusCountsLast7Days, 'failed');

    const labsExceptions =
      countFor(data.labs.documentStatusCounts, 'failed') +
      countFor(data.labs.processingJobStatusCounts, 'failed') +
      countFor(data.labs.interpretation.statusCountsLast7Days, 'failed');

    const knowledgeExceptions =
      data.knowledge.versions.tier3PublishedWithoutHumanReview;

    const openReports =
      countFor(data.social.reports.statusCounts, 'received') +
      countFor(data.social.reports.statusCounts, 'reviewing');
    const socialExceptions =
      openReports +
      sumCounts(data.social.automatedModeration.failureCodeCounts) +
      data.social.governance.assets.failed +
      data.social.governance.assets.staleProcessingLeases +
      data.social.governance.appeals.pending +
      data.social.governance.cleanup.dueNow +
      data.social.governance.cleanup.staleClaims;

    const deliveryExceptions =
      data.delivery.pushOutbox.dueNow +
      data.delivery.pushOutbox.staleClaims +
      sumCounts(data.delivery.pushOutbox.failureCodeCountsLast7Days) +
      data.delivery.syncOperations.withErrorLast7Days +
      data.delivery.conflicts.unresolved;

    const privacyExceptions =
      data.privacy.cleanup.overdue +
      sumCounts(data.privacy.exportArtifacts.failureCodeCounts) +
      sumCounts(data.privacy.deletionReceipts.blockerCodeCounts);

    const securityExceptions =
      data.dashboard.security.sessions.expiredUnrevoked +
      data.dashboard.security.devices.stale30Days +
      data.dashboard.security.passwordResets.expiredUnused;

    const rows: ReliabilityRow[] = [
      {
        key: 'coach',
        label: 'Coach',
        href: '/ai',
        volume: data.ai.totalRunsLast7Days + data.ai.agents.totalRunsLast7Days,
        exceptions: coachExceptions,
        latestAt: latestTimestamp(
          data.ai.latestRunAt,
          data.ai.agents.latestRunAt,
        ),
        detail: 'Coach runs + agent executions · failed terminal records only',
      },
      {
        key: 'labs',
        label: 'Labs',
        href: '/labs',
        volume:
          data.labs.documentsLast7Days +
          data.labs.interpretation.totalRunsLast7Days,
        exceptions: labsExceptions,
        latestAt: latestTimestamp(
          data.labs.latestDocumentAt,
          data.labs.interpretation.latestRunAt,
        ),
        detail: 'Documents + interpretation runs · failed pipeline records',
      },
      {
        key: 'knowledge',
        label: 'Knowledge',
        href: '/knowledge',
        volume:
          data.knowledge.learning.readsLast7Days +
          data.knowledge.learning.understoodLast7Days,
        exceptions: knowledgeExceptions,
        latestAt: latestTimestamp(
          data.knowledge.learning.latestActivityAt,
          data.knowledge.versions.latestCreatedAt,
        ),
        detail: 'Learning evidence · canonical Tier-3 publication invariant',
      },
      {
        key: 'social',
        label: 'Social',
        href: '/social',
        volume:
          data.social.reports.last7Days +
          data.social.automatedModeration.totalRunsLast7Days +
          data.social.governance.assets.createdLast7Days,
        exceptions: socialExceptions,
        latestAt: data.social.reports.latestCreatedAt,
        detail:
          'Reports + moderation/media flow · bounded review/backlog signals',
      },
      {
        key: 'delivery',
        label: 'Delivery & Sync',
        href: '/delivery-sync',
        volume:
          data.delivery.pushOutbox.createdLast7Days +
          data.delivery.syncOperations.totalLast7Days +
          data.delivery.notifications.createdLast7Days,
        exceptions: deliveryExceptions,
        latestAt: data.delivery.notifications.latestCreatedAt,
        detail:
          'Push + sync + in-app notifications · queue/conflict/error signals',
      },
      {
        key: 'privacy',
        label: 'Privacy',
        href: '/privacy',
        volume:
          data.privacy.exportRequests.last7Days +
          data.privacy.deletionReceipts.createdLast7Days,
        exceptions: privacyExceptions,
        latestAt: latestTimestamp(
          data.privacy.exportRequests.latestCreatedAt,
          data.privacy.deletionReceipts.latestCreatedAt,
        ),
        detail:
          'Export/deletion requests · cleanup, failure and blocker signals',
      },
      {
        key: 'security',
        label: 'Security',
        href: '/security',
        volume:
          data.dashboard.sessionsCreatedLast7Days +
          data.dashboard.security.passwordResets.createdLast7Days,
        exceptions: securityExceptions,
        latestAt: latestTimestamp(
          data.dashboard.security.passwordResets.latestCreatedAt,
          data.dashboard.generatedAt,
        ),
        detail:
          'Sessions + password reset flow · expired/stale hygiene records',
      },
    ];

    return {
      rows,
      exceptionTotal: rows.reduce((sum, row) => sum + row.exceptions, 0),
      domainsWithExceptions: rows.filter((row) => row.exceptions > 0).length,
      observedVolume: rows.reduce((sum, row) => sum + row.volume, 0),
    };
  }, [data]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Надёжность</p>
          <h1>Runtime matrix</h1>
          <p className="muted">
            One read-only view of recent operational volume, bounded exception
            signals and latest recorded activity across seven backend domains.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
            type="button"
          >
            {loading ? 'Обновление…' : 'Обновить'}
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? (
        <div className="loading-stack" aria-label="Загрузка матрицы надёжности">
          <div className="grid">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
          <div className="skeleton" />
        </div>
      ) : null}

      {data && matrix ? (
        <>
          <section
            className="grid metric-section"
            aria-label="Reliability summary"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Observed volume · 7d</span>
                <span className="card-icon">7</span>
              </div>
              <div className="card-value">
                {number.format(matrix.observedVolume)}
              </div>
              <div className="card-detail">
                Summed operational events represented below
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Exception records</span>
                <span
                  className={
                    matrix.exceptionTotal > 0
                      ? 'status-badge status-badge-warning'
                      : 'status-badge status-badge-live'
                  }
                >
                  {matrix.exceptionTotal > 0 ? 'Review' : 'Clear'}
                </span>
              </div>
              <div className="card-value">
                {number.format(matrix.exceptionTotal)}
              </div>
              <div className="card-detail">
                Bounded queue, failure, stale or invariant records
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Domains with exceptions</span>
                <span className="card-icon">D</span>
              </div>
              <div className="card-value">
                {matrix.domainsWithExceptions} / 7
              </div>
              <div className="card-detail">
                Not a severity or availability score
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Snapshot generated</span>
                <span className="status-badge">Read only</span>
              </div>
              <div className="card-value compact-card-value">
                {new Date(data.dashboard.generatedAt).toLocaleTimeString()}
              </div>
              <div className="card-detail">
                Source timestamps remain domain-owned
              </div>
            </article>
          </section>

          <section className="panel users-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Cross-domain telemetry</p>
                <h2>Матрица надёжности</h2>
              </div>
              <span className="muted small">7-day volume where available</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Domain</th>
                    <th scope="col">Observed volume</th>
                    <th scope="col">Exceptions</th>
                    <th scope="col">Latest signal</th>
                    <th scope="col">Definition</th>
                    <th scope="col">Workspace</th>
                  </tr>
                </thead>
                <tbody>
                  {matrix.rows.map((row) => (
                    <tr key={row.key}>
                      <td>
                        <strong>{row.label}</strong>
                      </td>
                      <td>{number.format(row.volume)}</td>
                      <td>
                        <span
                          className={
                            row.exceptions > 0
                              ? 'status-badge status-badge-warning'
                              : 'status-badge status-badge-live'
                          }
                        >
                          {number.format(row.exceptions)}
                        </span>
                      </td>
                      <td>{formatDate(row.latestAt)}</td>
                      <td className="muted small">{row.detail}</td>
                      <td>
                        <Link className="quick-link" href={row.href}>
                          Inspect →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Interpretation boundary</p>
              <h2>Telemetry, not an SLO or user score</h2>
            </div>
            <p className="muted">
              Эта матрица собирает уже существующие безопасные агрегаты админки.
              Нулевая активность может означать отсутствие событий и не доказывает
              сбой; количество исключений — это объём очереди или инварианта и не
              отражает серьёзность. В этом рабочем пространстве не появляются
              пользовательский контент, значения Анализов, полезные нагрузки Coach,
              токены, payload'ы провайдеров или поведенческие профили на уровне
              аккаунта.
            </p>
          </section>
        </>
      ) : null}
    </>
  );
}
