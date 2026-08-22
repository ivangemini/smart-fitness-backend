'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminDeliverySyncOperations } from '@/lib/admin-types';

const number = new Intl.NumberFormat('ru-RU');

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
      if (!response.ok) {
        throw new Error('delivery sync operations request failed');
      }
      setData((await response.json()) as AdminDeliverySyncOperations);
    } catch {
      setError('Не удалось загрузить данные по Доставке, уведомлениям и Sync.');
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
          <p className="eyebrow">Надёжность и сообщения</p>
          <h1>Доставка, уведомления и Sync</h1>
          <p className="muted">
            Aggregate in-app notification, push-delivery and synchronization
            health without message content, account identifiers, tokens or sync
            payloads.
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
        <div className="loading-stack" aria-label="Загрузка Доставки и Sync">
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
                  <p className="eyebrow">In-app notifications · 7d</p>
                  <div className="hero-number">
                    {number.format(data.notifications.createdLast7Days)}
                  </div>
                </div>
                <p className="hero-caption">
                  Created across{' '}
                  {number.format(data.notifications.uniqueRecipientsLast7Days)}{' '}
                  recipient accounts. Notification recipients, actors, targets
                  and dedupe keys are not returned.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Push queue attention</p>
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
                Read-only delivery diagnostics
              </div>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Messaging summary"
          >
            <MetricCard
              detail={`${number.format(data.notifications.total)} lifetime records`}
              icon="N"
              label="Notifications · 7d"
              value={data.notifications.createdLast7Days}
            />
            <MetricCard
              detail={`${number.format(data.notifications.readLast7Days)} read events in 7d`}
              icon="U"
              label="Unread notifications"
              value={data.notifications.unread}
            />
            <MetricCard
              detail={`${number.format(data.pushOutbox.deliveredLast7Days)} delivered · ${number.format(data.pushOutbox.terminalLast7Days)} terminal`}
              icon="P"
              label="Push created · 7d"
              value={data.pushOutbox.createdLast7Days}
            />
            <MetricCard
              detail={`${number.format(data.pushRegistrations.uniqueUsers)} accounts`}
              icon="D"
              label="Active push registrations"
              value={data.pushRegistrations.active}
            />
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">In-app notifications</p>
                  <h2>Types created · 7d</h2>
                </div>
              </div>
              <CountDistribution
                items={data.notifications.typeCountsLast7Days}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">In-app notifications</p>
                  <h2>Unread by type</h2>
                </div>
              </div>
              <CountDistribution
                emptyLabel="Нет непрочитанных уведомлений."
                items={data.notifications.unreadTypeCounts}
              />
            </article>
          </section>

          <section className="grid metric-section" aria-label="Sync summary">
            <MetricCard
              detail={`${number.format(data.syncOperations.appliedLast7Days)} applied · ${number.format(data.syncOperations.withErrorLast7Days)} with error`}
              icon="S"
              label="Sync operations · 7d"
              value={data.syncOperations.totalLast7Days}
            />
            <MetricCard
              detail={`${number.format(data.conflicts.detectedLast7Days)} detected · ${number.format(data.conflicts.resolvedLast7Days)} resolved in 7d`}
              icon="C"
              label="Unresolved conflicts"
              value={data.conflicts.unresolved}
            />
            <MetricCard
              detail="Accounts with active push delivery"
              icon="A"
              label="Registration accounts"
              value={data.pushRegistrations.uniqueUsers}
            />
            <MetricCard
              detail="In-app notification records currently unread"
              icon="R"
              label="Unread in-app"
              value={data.notifications.unread}
            />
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
                emptyLabel="No push failure codes in this window."
                items={data.pushOutbox.failureCodeCountsLast7Days}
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
              <p className="eyebrow">Граница безопасности</p>
              <h2>Lifecycle telemetry, not message payloads</h2>
            </div>
            <p className="muted">
              The admin DTO excludes notification recipient/actor IDs, post,
              comment and story IDs, dedupe keys, push title/body/destination,
              provider message identifiers, push tokens, device IDs, sync
              payload/error JSON and conflict payloads. Send, retry and
              mark-read mutations remain unavailable.
            </p>
          </article>

          <p className="muted small operations-footnote">
            Latest notification{' '}
            {data.notifications.latestCreatedAt
              ? new Date(data.notifications.latestCreatedAt).toLocaleString(
                  'ru-RU',
                )
              : 'none'}{' '}
            · snapshot generated{' '}
            {new Date(data.generatedAt).toLocaleString('ru-RU')}.
          </p>
        </>
      ) : null}
    </>
  );
}
