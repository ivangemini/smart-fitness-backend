'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminCountByKey, AdminLabsOperations } from '@/lib/admin-types';

const number = new Intl.NumberFormat('ru-RU');
const countFor = (items: AdminCountByKey[], key: string): number =>
  items.find((item) => item.key === key)?.count ?? 0;
const durationLabel = (durationMs: number): string => {
  if (durationMs <= 0) return '—';
  if (durationMs < 1000) return `${Math.round(durationMs)} мс`;
  return `${(durationMs / 1000).toFixed(1)} с`;
};

export default function LabsOperationsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminLabsOperations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/labs', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('Labs operations request failed');
      setData((await response.json()) as AdminLabsOperations);
    } catch {
      setError('Не удалось загрузить данные по анализам.');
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
      reviewRequired: countFor(data.documentStatusCounts, 'review_required'),
      failedDocuments: countFor(data.documentStatusCounts, 'failed'),
      failedJobs: countFor(data.processingJobStatusCounts, 'failed'),
      failedInterpretations: countFor(
        data.interpretation.statusCountsLast7Days,
        'failed',
      ),
    };
  }, [data]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Приватная обработка</p>
          <h1>Анализы</h1>
          <p className="muted">
            Телеметрия уровня конвейера: документы, проверка извлечения и
            интерпретация. Имена файлов, сами файлы, маркеры, значения,
            референсные интервалы и содержимое интерпретаций исключены.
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
        <div className="loading-stack" aria-label="Загрузка данных анализов">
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
            aria-label="Сводка операций с анализами"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Документы</span>
                <span className="card-icon">L</span>
              </div>
              <div className="card-value">
                {number.format(data.totalDocuments)}
              </div>
              <div className="card-detail">
                {number.format(data.documentsLast7Days)} создано за 7 дней
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Черновые строки</span>
                <span className="card-icon">D</span>
              </div>
              <div className="card-value">
                {number.format(data.drafts.total)}
              </div>
              <div className="card-detail">Записи извлечения для проверки</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Подтверждённые результаты</span>
                <span className="card-icon">✓</span>
              </div>
              <div className="card-value">
                {number.format(data.confirmedResults)}
              </div>
              <div className="card-detail">
                Структурированные подтверждённые строки результатов
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Исключения конвейера</span>
                <span
                  className={
                    summary.failedDocuments +
                      summary.failedJobs +
                      summary.failedInterpretations >
                    0
                      ? 'status-badge status-badge-warning'
                      : 'status-badge status-badge-live'
                  }
                >
                  {summary.failedDocuments +
                    summary.failedJobs +
                    summary.failedInterpretations >
                  0
                    ? 'Требует внимания'
                    : 'В норме'}
                </span>
              </div>
              <div className="card-value">
                {number.format(
                  summary.failedDocuments +
                    summary.failedJobs +
                    summary.failedInterpretations,
                )}
              </div>
              <div className="card-detail">
                Документы + задачи + интерпретации
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Документы</p>
                  <h2>Состояние жизненного цикла</h2>
                </div>
                <span className="muted small">
                  {summary.reviewRequired} требуют проверки
                </span>
              </div>
              <CountDistribution items={data.documentStatusCounts} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Проверка извлечения</p>
                  <h2>Состояния проверки черновиков</h2>
                </div>
              </div>
              <CountDistribution items={data.drafts.reviewStateCounts} />
            </article>
          </section>
          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Очередь обработчиков</p>
                  <h2>Статусы обработки</h2>
                </div>
              </div>
              <CountDistribution items={data.processingJobStatusCounts} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Типы обработчиков</p>
                  <h2>Виды задач обработки</h2>
                </div>
              </div>
              <CountDistribution items={data.processingJobKindCounts} />
            </article>
          </section>
          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Выполнение интерпретаций</p>
                  <h2>Статусы · 7 дней</h2>
                </div>
                <span className="muted small">
                  Средняя задержка успешных запусков{' '}
                  {durationLabel(data.interpretation.averageSucceededLatencyMs)}
                </span>
              </div>
              <CountDistribution
                items={data.interpretation.statusCountsLast7Days}
              />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Сбои интерпретаций</p>
                  <h2>Коды сбоев · 7 дней</h2>
                </div>
              </div>
              <CountDistribution
                items={data.interpretation.failureCodeCountsLast7Days}
              />
            </article>
          </section>

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Граница чувствительных данных</p>
              <h2>Только метаданные конвейера</h2>
            </div>
            <p className="muted">
              Экран показывает только агрегированные метаданные жизненного
              цикла, проверки, очередей и выполнения интерпретаций. Он исключает
              идентичности документов, имена файлов, object keys, исходные
              загрузки, извлечённые значения, названия маркеров, референсные
              интервалы, идентификаторы провайдеров и моделей, счётчики токенов
              и сгенерированное содержимое интерпретаций.
            </p>
          </section>
          <p className="muted small operations-footnote">
            Обновлено {new Date(data.generatedAt).toLocaleString('ru-RU')}.
            Последний документ:{' '}
            {data.latestDocumentAt
              ? new Date(data.latestDocumentAt).toLocaleString('ru-RU')
              : 'нет'}
            . Последний запуск интерпретации:{' '}
            {data.interpretation.latestRunAt
              ? new Date(data.interpretation.latestRunAt).toLocaleString(
                  'ru-RU',
                )
              : 'нет'}
            .
          </p>
        </>
      ) : null}
    </>
  );
}
