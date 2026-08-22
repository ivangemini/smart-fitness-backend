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
      setError('Не удалось загрузить данные соцсети.');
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
            Агрегированное состояние жалоб, автоматической модерации, проверки
            медиа, апелляций, хранения и очистки без раскрытия пользовательского
            контента или доказательств модерации.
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
        <div className="loading-stack" aria-label="Загрузка данных соцсети">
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
                  <p className="eyebrow">Ограниченная очередь проверки</p>
                  <div className="hero-number">
                    {number.format(queue.total)}
                  </div>
                </div>
                <p className="hero-caption">
                  Открытые жалобы, медиа на проверке, ожидающие апелляции,
                  устаревшие блокировки обработки и запланированные или
                  просроченные задачи очистки. Это объём очереди, а не показатель
                  серьёзности или пользователя.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Структура очереди</p>
                  <h2>{number.format(queue.openReports)} открытых жалоб</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                {number.format(queue.governanceAttention)} записей управления
                медиа, требующих внимания
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                {number.format(data.restrictions.active)} активных ограничений
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Операции записи модерации и апелляций недоступны
              </div>
            </article>
          </section>

          <section className="grid metric-section" aria-label="Сводка соцсети">
            <MetricCard
              detail={`${number.format(data.reports.total)} жалоб за всё время`}
              icon="R"
              label="Жалобы · 7 дней"
              value={data.reports.last7Days}
            />
            <MetricCard
              detail={`${number.format(data.automatedModeration.uniqueUsersLast7Days)} аккаунтов`}
              icon="A"
              label="Автоматическая модерация · 7 дней"
              value={data.automatedModeration.totalRunsLast7Days}
            />
            <MetricCard
              detail={`${number.format(data.governance.assets.createdLast7Days)} медиа создано за 7 дней`}
              icon="M"
              label="Медиа требуют проверки"
              value={data.governance.assets.reviewRequired}
            />
            <MetricCard
              detail={`${number.format(data.governance.appeals.createdLast7Days)} апелляций подано за 7 дней`}
              icon="P"
              label="Ожидающие апелляции"
              value={data.governance.appeals.pending}
            />
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Жалобы</p>
                  <h2>Статус очереди</h2>
                </div>
              </div>
              <CountDistribution items={data.reports.statusCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Жалобы</p>
                  <h2>Распределение причин</h2>
                </div>
              </div>
              <CountDistribution items={data.reports.reasonCounts} />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Автоматическая модерация</p>
                  <h2>Решения · 7 дней</h2>
                </div>
              </div>
              <CountDistribution
                items={data.automatedModeration.decisionCounts}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Автоматическая модерация</p>
                  <h2>Коды сбоев · 7 дней</h2>
                </div>
              </div>
              <CountDistribution
                emptyLabel="За этот период сбоев модерации нет."
                items={data.automatedModeration.failureCodeCounts}
              />
            </article>
          </section>

          <section className="section-heading">
            <p className="eyebrow">Управление медиа</p>
            <span className="muted small">Схема соцсети v2</span>
          </section>

          <section
            className="grid metric-section"
            aria-label="Управление медиа"
          >
            <MetricCard
              detail={`${number.format(data.governance.assets.failed)} медиа в состоянии сбоя`}
              icon="Q"
              label="Устаревшие блокировки обработки"
              value={data.governance.assets.staleProcessingLeases}
            />
            <MetricCard
              detail={`${number.format(data.governance.cleanup.staleClaims)} устаревших заявок очистки`}
              icon="C"
              label="Очистка требуется сейчас"
              value={data.governance.cleanup.dueNow}
            />
            <MetricCard
              detail={`${number.format(data.governance.legalHolds.expiringNext7Days)} истекут в следующие 7 дней`}
              icon="L"
              label="Активные юридические удержания"
              value={data.governance.legalHolds.active}
            />
            <MetricCard
              detail={`${number.format(data.governance.manualReview.evidenceExportsLast7Days)} экспортов доказательств · 7 дней`}
              icon="H"
              label="Действия ручной проверки · 7 дней"
              value={data.governance.manualReview.actionsLast7Days}
            />
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Жизненный цикл медиа</p>
                  <h2>Состояния объектов</h2>
                </div>
              </div>
              <CountDistribution items={data.governance.assets.stateCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Апелляции</p>
                  <h2>Распределение статусов</h2>
                </div>
              </div>
              <CountDistribution items={data.governance.appeals.statusCounts} />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Очистка</p>
                  <h2>Состояния операций</h2>
                </div>
              </div>
              <CountDistribution items={data.governance.cleanup.statusCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Очистка</p>
                  <h2>События · 7 дней</h2>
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
                  <p className="eyebrow">Ручная проверка</p>
                  <h2>Действия · 7 дней</h2>
                </div>
              </div>
              <CountDistribution
                items={data.governance.manualReview.actionCountsLast7Days}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Апелляции</p>
                  <h2>Распределение причин</h2>
                </div>
              </div>
              <CountDistribution items={data.governance.appeals.reasonCounts} />
            </article>
          </section>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Граница безопасности</p>
              <h2>Телеметрия жизненного цикла без доказательств модерации</h2>
            </div>
            <p className="muted">
              Ответ исключает object keys и хэши медиа, payload классификаторов
              и OCR, заявления пользователей в апелляциях, идентичности
              операторов, содержимое экспортов доказательств, снимки жалоб и
              пользовательский текст соцсети. Коды причин юридического удержания
              также намеренно не возвращаются.
            </p>
          </article>

          <p className="muted small operations-footnote">
            Обновлено {new Date(data.generatedAt).toLocaleString('ru-RU')}.
          </p>
        </>
      ) : null}
    </>
  );
}
