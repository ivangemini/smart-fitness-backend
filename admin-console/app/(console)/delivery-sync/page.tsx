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
      setError('Не удалось загрузить данные доставки, уведомлений и Sync.');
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
            Сводное состояние внутренних уведомлений, push-доставки и
            синхронизации без содержимого сообщений, идентификаторов аккаунтов,
            токенов и Sync payload.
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
        <div className="loading-stack" aria-label="Загрузка доставки и Sync">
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
                  <p className="eyebrow">Внутренние уведомления · 7 дней</p>
                  <div className="hero-number">
                    {number.format(data.notifications.createdLast7Days)}
                  </div>
                </div>
                <p className="hero-caption">
                  Создано для{' '}
                  {number.format(data.notifications.uniqueRecipientsLast7Days)}{' '}
                  аккаунтов-получателей. Получатели, инициаторы, цели
                  уведомлений и ключи дедупликации не возвращаются.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Внимание к push-очереди</p>
                  <h2>{number.format(queueAttention)} записей</h2>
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
                {number.format(data.pushOutbox.dueNow)} ожидают обработки или
                повтора
              </div>
              <div className="content-boundary-item">
                <span
                  className={
                    data.pushOutbox.staleClaims === 0
                      ? 'status-dot status-dot-live'
                      : 'security-dot'
                  }
                />
                {number.format(data.pushOutbox.staleClaims)} истёкших блокировок
                обработки
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Диагностика доставки только для чтения
              </div>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Сводка сообщений"
          >
            <MetricCard
              detail={`${number.format(data.notifications.total)} записей за всё время`}
              icon="N"
              label="Уведомления · 7 дней"
              value={data.notifications.createdLast7Days}
            />
            <MetricCard
              detail={`${number.format(data.notifications.readLast7Days)} прочтений за 7 дней`}
              icon="U"
              label="Непрочитанные уведомления"
              value={data.notifications.unread}
            />
            <MetricCard
              detail={`${number.format(data.pushOutbox.deliveredLast7Days)} доставлено · ${number.format(data.pushOutbox.terminalLast7Days)} завершено окончательно`}
              icon="P"
              label="Создано push · 7 дней"
              value={data.pushOutbox.createdLast7Days}
            />
            <MetricCard
              detail={`${number.format(data.pushRegistrations.uniqueUsers)} аккаунтов`}
              icon="D"
              label="Активные push-регистрации"
              value={data.pushRegistrations.active}
            />
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Внутренние уведомления</p>
                  <h2>Созданные типы · 7 дней</h2>
                </div>
              </div>
              <CountDistribution
                items={data.notifications.typeCountsLast7Days}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Внутренние уведомления</p>
                  <h2>Непрочитанные по типам</h2>
                </div>
              </div>
              <CountDistribution
                emptyLabel="Нет непрочитанных уведомлений."
                items={data.notifications.unreadTypeCounts}
              />
            </article>
          </section>

          <section className="grid metric-section" aria-label="Сводка Sync">
            <MetricCard
              detail={`${number.format(data.syncOperations.appliedLast7Days)} применено · ${number.format(data.syncOperations.withErrorLast7Days)} с ошибкой`}
              icon="S"
              label="Операции Sync · 7 дней"
              value={data.syncOperations.totalLast7Days}
            />
            <MetricCard
              detail={`${number.format(data.conflicts.detectedLast7Days)} обнаружено · ${number.format(data.conflicts.resolvedLast7Days)} разрешено за 7 дней`}
              icon="C"
              label="Неразрешённые конфликты"
              value={data.conflicts.unresolved}
            />
            <MetricCard
              detail="Аккаунты с активной push-доставкой"
              icon="A"
              label="Аккаунты с регистрациями"
              value={data.pushRegistrations.uniqueUsers}
            />
            <MetricCard
              detail="Текущие непрочитанные внутренние уведомления"
              icon="R"
              label="Непрочитанные"
              value={data.notifications.unread}
            />
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Push-очередь</p>
                  <h2>Состояния жизненного цикла</h2>
                </div>
              </div>
              <CountDistribution items={data.pushOutbox.statusCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Push-очередь</p>
                  <h2>Коды сбоев · 7 дней</h2>
                </div>
              </div>
              <CountDistribution
                emptyLabel="За этот период кодов сбоев push нет."
                items={data.pushOutbox.failureCodeCountsLast7Days}
              />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Push-регистрации</p>
                  <h2>Платформы</h2>
                </div>
              </div>
              <CountDistribution
                items={data.pushRegistrations.platformCounts}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Push-регистрации</p>
                  <h2>Провайдеры</h2>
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
                  <p className="eyebrow">Синхронизация</p>
                  <h2>Статусы операций · 7 дней</h2>
                </div>
              </div>
              <CountDistribution
                items={data.syncOperations.statusCountsLast7Days}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Конфликты</p>
                  <h2>Текущие статусы</h2>
                </div>
              </div>
              <CountDistribution items={data.conflicts.statusCounts} />
            </article>
          </section>

          <article className="panel distribution-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Конфликты</p>
                <h2>Обнаруженные типы · 7 дней</h2>
              </div>
            </div>
            <CountDistribution items={data.conflicts.typeCountsLast7Days} />
          </article>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Граница безопасности</p>
              <h2>Телеметрия жизненного цикла без содержимого сообщений</h2>
            </div>
            <p className="muted">
              Admin DTO не содержит ID получателей и инициаторов уведомлений, ID
              постов, комментариев и историй, ключи дедупликации, заголовок,
              текст и адрес push, идентификаторы сообщений провайдеров,
              push-токены, ID устройств, Sync payload и error JSON, а также
              содержимое конфликтов. Операции отправки, повтора и отметки
              прочтения здесь недоступны.
            </p>
          </article>

          <p className="muted small operations-footnote">
            Последнее уведомление:{' '}
            {data.notifications.latestCreatedAt
              ? new Date(data.notifications.latestCreatedAt).toLocaleString(
                  'ru-RU',
                )
              : 'нет'}{' '}
            · снимок сформирован{' '}
            {new Date(data.generatedAt).toLocaleString('ru-RU')}.
          </p>
        </>
      ) : null}
    </>
  );
}
