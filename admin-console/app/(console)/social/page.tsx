'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminSocialOperations } from '@/lib/admin-types';

const number = new Intl.NumberFormat('ru-RU');

const countFor = (
  items: readonly { key: string; count: number }[],
  key: string,
): number => items.find((item) => item.key === key)?.count ?? 0;

function MetricCard({
  label,
  value,
  icon,
  detail,
}: {
  label: string;
  value: number;
  icon: string;
  detail: string;
}) {
  return (
    <article className="card">
      <div className="card-topline">
        <span className="card-label">{label}</span>
        <span className="card-icon">{icon}</span>
      </div>
      <div className="card-value">{number.format(value)}</div>
      <div className="card-detail">{detail}</div>
    </article>
  );
}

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
      setError('Не удалось загрузить данные по Соцсети.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const queue = useMemo(() => {
    if (!data) return null;
    const openReports =
      countFor(data.reports.statusCounts, 'received') +
      countFor(data.reports.statusCounts, 'reviewing');
    const governanceAttention =
      data.governance.assets.reviewRequired +
      data.governance.assets.staleProcessingLeases +
      data.governance.appeals.pending +
      data.governance.cleanup.dueNow +
      data.governance.cleanup.staleClaims;

    return {
      openReports,
      governanceAttention,
      total: openReports + governanceAttention,
    };
  }, [data]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Доверие, безопасность и модерация медиа</p>
          <h1>Соцсеть</h1>
          <p className="muted">
            Aggregate report, automated moderation, media review, appeal,
            retention and cleanup health without exposing user-authored content
            or moderation evidence.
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
        <div className="loading-stack" aria-label="Загрузка Соцсети">
          <div className="grid">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
          <div className="skeleton" />
        </div>
      ) : null}

      {data && queue ? (
        <>
          <section className="dashboard-hero">
            <article className="panel hero-panel">
              <div className="hero-panel-content">
                <div>
                  <p className="eyebrow">Bounded review queue</p>
                  <div className="hero-number">
                    {number.format(queue.total)}
                  </div>
                </div>
                <p className="hero-caption">
                  Открытые отчёты Соцсети, медиа на проверке, ожидающие апелляции,
                  устаревшие leases обработки и просроченные/запланированные
                  задачи очистки. Это только объём очереди, а не показатель
                  серьёзности или пользователя.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Queue split</p>
                  <h2>{number.format(queue.openReports)} open reports</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                {number.format(queue.governanceAttention)} media-governance
                attention records
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                {number.format(data.restrictions.active)} active restrictions
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Действия записи модерации или апелляций не доступны
              </div>
            </article>
          </section>

          <section className="grid metric-section" aria-label="Social summary">
            <MetricCard
              detail={`${number.format(data.reports.total)} lifetime reports`}
              icon="R"
              label="Reports · 7d"
              value={data.reports.last7Days}
            />
            <MetricCard
              detail={`${number.format(data.automatedModeration.uniqueUsersLast7Days)} accounts`}
              icon="A"
              label="Automated moderation · 7d"
              value={data.automatedModeration.totalRunsLast7Days}
            />
            <MetricCard
              detail={`${number.format(data.governance.assets.createdLast7Days)} assets created in 7d`}
              icon="M"
              label="Media review required"
              value={data.governance.assets.reviewRequired}
            />
            <MetricCard
              detail={`${number.format(data.governance.appeals.createdLast7Days)} appeals submitted in 7d`}
              icon="P"
              label="Pending appeals"
              value={data.governance.appeals.pending}
            />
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
                  <h2>Failure codes · 7d</h2>
                </div>
              </div>
              <CountDistribution
                emptyLabel="В этом окне нет сбоев модерации."
                items={data.automatedModeration.failureCodeCounts}
              />
            </article>
          </section>

          <section className="section-heading">
            <p className="eyebrow">Media governance</p>
            <span className="muted small">Схема Соцсети v2</span>
          </section>

          <section
            className="grid metric-section"
            aria-label="Media governance"
          >
            <MetricCard
              detail={`${number.format(data.governance.assets.failed)} assets in failed state`}
              icon="Q"
              label="Stale processing leases"
              value={data.governance.assets.staleProcessingLeases}
            />
            <MetricCard
              detail={`${number.format(data.governance.cleanup.staleClaims)} stale cleanup claims`}
              icon="C"
              label="Cleanup due now"
              value={data.governance.cleanup.dueNow}
            />
            <MetricCard
              detail={`${number.format(data.governance.legalHolds.expiringNext7Days)} expire in next 7d`}
              icon="L"
              label="Active legal holds"
              value={data.governance.legalHolds.active}
            />
            <MetricCard
              detail={`${number.format(data.governance.manualReview.evidenceExportsLast7Days)} evidence exports · 7d`}
              icon="H"
              label="Human review actions · 7d"
              value={data.governance.manualReview.actionsLast7Days}
            />
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Media lifecycle</p>
                  <h2>Asset states</h2>
                </div>
              </div>
              <CountDistribution items={data.governance.assets.stateCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Appeals</p>
                  <h2>Status distribution</h2>
                </div>
              </div>
              <CountDistribution items={data.governance.appeals.statusCounts} />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Cleanup</p>
                  <h2>Operation states</h2>
                </div>
              </div>
              <CountDistribution items={data.governance.cleanup.statusCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Cleanup</p>
                  <h2>Events · 7d</h2>
                </div>
              </div>
              <CountDistribution
                items={data.governance.cleanup.eventTypeCountsLast7Days}
              />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Human review</p>
                  <h2>Actions · 7d</h2>
                </div>
              </div>
              <CountDistribution
                items={data.governance.manualReview.actionCountsLast7Days}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Appeals</p>
                  <h2>Reason distribution</h2>
                </div>
              </div>
              <CountDistribution items={data.governance.appeals.reasonCounts} />
            </article>
          </section>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Граница безопасности</p>
              <h2>Lifecycle telemetry, not moderation evidence</h2>
            </div>
            <p className="muted">
              The response excludes media object keys, hashes, classifier/OCR
              payloads, user appeal statements, operator identities, evidence
              export contents, report snapshots and user-authored Social text.
              Legal-hold reason codes are also intentionally omitted.
            </p>
          </article>

          <p className="muted small operations-footnote">
            Updated {new Date(data.generatedAt).toLocaleString('ru-RU')}.
          </p>
        </>
      ) : null}
    </>
  );
}
