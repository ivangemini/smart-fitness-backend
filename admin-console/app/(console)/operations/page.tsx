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
type OperationsSnapshot = {
  dashboard: AdminDashboard;
  ai: AdminAiOperations;
  labs: AdminLabsOperations;
  knowledge: AdminKnowledgeOperations;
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
      // Keep protected BFF reads serialized so one expired access token cannot
      // race the single-use refresh-token rotation across parallel requests.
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
      )
        return;
      setError('Не удалось загрузить данные центра операций.');
    } finally {
      setLoading(false);
    }
  }, [get]);

  useEffect(() => {
    void load();
  }, [load]);

  const signals = useMemo(() => {
    if (!data) return null;
    const coachFailures =
      countFor(data.ai.statusCounts, 'failed') +
      countFor(data.ai.agents.statusCountsLast7Days, 'failed');
    const labFailures =
      countFor(data.labs.documentStatusCounts, 'failed') +
      countFor(data.labs.processingJobStatusCounts, 'failed') +
      countFor(data.labs.interpretation.statusCountsLast7Days, 'failed');
    const knowledgeIntegrity =
      data.knowledge.versions.tier3PublishedWithoutHumanReview;
    const securityAttention =
      data.dashboard.security.sessions.expiredUnrevoked +
      data.dashboard.security.devices.stale30Days +
      data.dashboard.security.passwordResets.expiredUnused;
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
        detail: 'Failed Coach or agent executions',
      },
      {
        key: 'labs',
        label: 'Labs',
        href: '/labs',
        count: labFailures,
        detail: 'Failed documents, jobs or interpretations',
      },
      {
        key: 'knowledge',
        label: 'Knowledge',
        href: '/knowledge',
        count: knowledgeIntegrity,
        detail: 'Tier-3 publication-integrity violations',
      },
      {
        key: 'security',
        label: 'Security',
        href: '/security',
        count: securityAttention,
        detail: 'Expired sessions, stale devices or expired reset records',
      },
      {
        key: 'social',
        label: 'Social',
        href: '/social',
        count: openReports + moderationFailures + mediaGovernanceAttention,
        detail: 'Reports, moderation failures and media backlog',
      },
      {
        key: 'delivery',
        label: 'Delivery & Sync',
        href: '/delivery-sync',
        count: deliveryAttention,
        detail: 'Due queue work, stale claims or conflicts',
      },
      {
        key: 'privacy',
        label: 'Privacy',
        href: '/privacy',
        count: privacyOverdue,
        detail: 'Overdue cleanup operations',
      },
    ];
    return {
      rows,
      attentionTotal: rows.reduce((sum, row) => sum + row.count, 0),
      domainsWithAttention: rows.filter((row) => row.count > 0).length,
    };
  }, [data]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Центр операций</p>
          <h1>Очередь внимания</h1>
          <p className="muted">
            Сводные только для чтения сигналы по Coach, Анализам, Знаниям,
            Безопасности, Соцсети, Доставке/Sync и Приватности.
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
        <div className="loading-stack" aria-label="Загрузка центра операций">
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
                  Итог ограниченных сигналов по бэклогу, сбоям и инвариантам.
                  Это объём очереди, а не показатель серьёзности, пользователя
                  или здоровья.
                </p>
              </div>
            </article>
            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Domains requiring review</p>
                  <h2>{signals.domainsWithAttention} of 7</h2>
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
                  ? 'Ограниченных сигналов внимания не обнаружено'
                  : 'Одна или несколько операционных очередей требуют проверки'}
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Защита только для чтения
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Нет агрегации приватных payload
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
                <Link className="quick-link" href={row.href}>
                  <span className="quick-link-copy">
                    <strong>Открыть {row.label}</strong>
                    <span>Проверить агрегированные диагностические данные</span>
                  </span>
                  <span className="quick-link-arrow">→</span>
                </Link>
              </article>
            ))}
          </section>
          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Request boundary</p>
              <h2>Serialized protected reads</h2>
            </div>
            <p className="muted">
              Центр операций намеренно читает защищённые админ-источники
              sequentially. Это предотвращает гонки ротации refresh-token и
              сохраняет существующую закрытую границу авторизации. Эта операция
              не выполняет изменений.
            </p>
          </article>
          <p className="muted small operations-footnote">
            Обновление повторно читает семь защищённых агрегированных источников
            в фиксированном sequence.
          </p>
        </>
      ) : null}
    </>
  );
}
