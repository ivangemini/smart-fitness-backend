'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminAiOperations, AdminCountByKey } from '@/lib/admin-types';

const number = new Intl.NumberFormat('ru-RU');
const countFor = (items: AdminCountByKey[], key: string): number =>
  items.find((item) => item.key === key)?.count ?? 0;
const durationLabel = (durationMs: number): string => {
  if (durationMs <= 0) return '—';
  if (durationMs < 1000) return `${Math.round(durationMs)} мс`;
  return `${(durationMs / 1000).toFixed(1)} с`;
};

export default function AiOperationsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminAiOperations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/ai', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('AI operations request failed');
      setData((await response.json()) as AdminAiOperations);
    } catch {
      setError('Не удалось загрузить данные по ИИ.');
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
      failed: countFor(data.statusCounts, 'failed'),
      agentFailed: countFor(data.agents.statusCountsLast7Days, 'failed'),
    };
  }, [data]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Работа Coach</p>
          <h1>ИИ</h1>
          <p className="muted">
            Сводная телеметрия запусков Coach и агентов. Вопросы, снимки
            контекста, ответы моделей, данные провайдеров и произвольные детали
            ошибок в этот экран не попадают.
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
        <div className="loading-stack" aria-label="Загрузка данных по ИИ">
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
            aria-label="Сводка по ИИ"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Запуски Coach · 7 дней</span>
                <span className="card-icon">AI</span>
              </div>
              <div className="card-value">
                {number.format(data.totalRunsLast7Days)}
              </div>
              <div className="card-detail">
                {number.format(data.uniqueUsersLast7Days)} уникальных аккаунтов
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Запуски агентов · 7 дней</span>
                <span className="card-icon">AG</span>
              </div>
              <div className="card-value">
                {number.format(data.agents.totalRunsLast7Days)}
              </div>
              <div className="card-detail">
                {number.format(data.agents.uniqueUsersLast7Days)} уникальных
                аккаунтов
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Среднее время Coach</span>
                <span className="status-badge">Задержка</span>
              </div>
              <div className="card-value compact-card-value">
                {durationLabel(data.averageCompletedDurationMs)}
              </div>
              <div className="card-detail">Завершённые запуски Coach · 7 дней</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Сбои выполнения · 7 дней</span>
                <span
                  className={
                    summary.failed + summary.agentFailed > 0
                      ? 'status-badge status-badge-warning'
                      : 'status-badge status-badge-live'
                  }
                >
                  {summary.failed + summary.agentFailed > 0
                    ? 'Требует внимания'
                    : 'В норме'}
                </span>
              </div>
              <div className="card-value">
                {number.format(summary.failed + summary.agentFailed)}
              </div>
              <div className="card-detail">
                {summary.failed} Coach · {summary.agentFailed} агент
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Выполнение Coach</p>
                  <h2>Статусы · 7 дней</h2>
                </div>
              </div>
              <CountDistribution items={data.statusCounts} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Маршрутизация Coach</p>
                  <h2>Домены · 7 дней</h2>
                </div>
              </div>
              <CountDistribution items={data.domainCounts} />
            </article>
          </section>
          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Выполнение агентов</p>
                  <h2>Статусы · 7 дней</h2>
                </div>
              </div>
              <CountDistribution items={data.agents.statusCountsLast7Days} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Состав агентов</p>
                  <h2>Агенты · 7 дней</h2>
                </div>
                <span className="muted small">
                  {number.format(data.agents.withPolicyVersionLast7Days)} с
                  версией политики
                </span>
              </div>
              <CountDistribution items={data.agents.agentNameCountsLast7Days} />
            </article>
          </section>
          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Типы запросов</p>
                  <h2>Запросы · 7 дней</h2>
                </div>
              </div>
              <CountDistribution items={data.requestTypeCounts} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Телеметрия сбоев</p>
                  <h2>Коды сбоев Coach · 7 дней</h2>
                </div>
              </div>
              <CountDistribution items={data.failureCodeCounts} />
            </article>
          </section>

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Граница конфиденциальности</p>
              <h2>Метаданные выполнения, а не переписки</h2>
            </div>
            <p className="muted">
              Панель показывает только агрегированные статусы, маршрутизацию,
              имена агентов, наличие версии политики, временные метки,
              длительность и ограниченные коды сбоев. Снимки входных данных,
              ответы, вопросы, скрытые рассуждения, подробные ошибки и учётные
              данные остаются закрытыми.
            </p>
          </section>
          <p className="muted small operations-footnote">
            Обновлено {new Date(data.generatedAt).toLocaleString('ru-RU')}.
            Последний запуск Coach:{' '}
            {data.latestRunAt
              ? new Date(data.latestRunAt).toLocaleString('ru-RU')
              : 'нет'}
            . Последний запуск агента:{' '}
            {data.agents.latestRunAt
              ? new Date(data.agents.latestRunAt).toLocaleString('ru-RU')
              : 'нет'}
            .
          </p>
        </>
      ) : null}
    </>
  );
}
