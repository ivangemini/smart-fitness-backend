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
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`;
  return `${(durationMs / 1000).toFixed(1)} s`;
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
      setError('Не удалось загрузить данные по Анализам.');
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
            Pipeline-level document, extraction-review and interpretation
            telemetry. Filenames, files, markers, values, reference intervals
            and interpretation content remain excluded.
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
        <div className="loading-stack" aria-label="Загрузка Анализов">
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
            aria-label="Labs operations summary"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Documents</span>
                <span className="card-icon">L</span>
              </div>
              <div className="card-value">
                {number.format(data.totalDocuments)}
              </div>
              <div className="card-detail">
                {number.format(data.documentsLast7Days)} created in 7 days
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Draft rows</span>
                <span className="card-icon">D</span>
              </div>
              <div className="card-value">
                {number.format(data.drafts.total)}
              </div>
              <div className="card-detail">Reviewable extraction records</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Confirmed results</span>
                <span className="card-icon">✓</span>
              </div>
              <div className="card-value">
                {number.format(data.confirmedResults)}
              </div>
              <div className="card-detail">
                Structured confirmed result rows
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Pipeline exceptions</span>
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
                    ? 'Attention'
                    : 'Clear'}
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
                Documents + jobs + interpretations
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Documents</p>
                  <h2>Lifecycle state</h2>
                </div>
                <span className="muted small">
                  {summary.reviewRequired} review required
                </span>
              </div>
              <CountDistribution items={data.documentStatusCounts} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Extraction review</p>
                  <h2>Draft review states</h2>
                </div>
              </div>
              <CountDistribution items={data.drafts.reviewStateCounts} />
            </article>
          </section>
          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Worker queue</p>
                  <h2>Processing status</h2>
                </div>
              </div>
              <CountDistribution items={data.processingJobStatusCounts} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Worker mix</p>
                  <h2>Processing job kinds</h2>
                </div>
              </div>
              <CountDistribution items={data.processingJobKindCounts} />
            </article>
          </section>
          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Interpretation runtime</p>
                  <h2>Status · 7 days</h2>
                </div>
                <span className="muted small">
                  Avg success latency{' '}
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
                  <p className="eyebrow">Interpretation failures</p>
                  <h2>Failure codes · 7 days</h2>
                </div>
              </div>
              <CountDistribution
                items={data.interpretation.failureCodeCountsLast7Days}
              />
            </article>
          </section>

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Sensitive-data boundary</p>
              <h2>Pipeline metadata only</h2>
            </div>
            <p className="muted">
              Этот экран показывает только агрегированные метаданные жизненного
              цикла, ревью, очередей и выполнения интерпретации. Он исключает
              идентичности документов, имена файлов, object keys, raw uploads,
              извлечённые значения, имена маркеров, reference intervals,
              идентификаторы провайдеров/моделей, счётчики токенов и сгенерированный
              контент интерпретации.
            </p>
          </section>
          <p className="muted small operations-footnote">
            Updated {new Date(data.generatedAt).toLocaleString('ru-RU')}. Latest
            document:{' '}
            {data.latestDocumentAt
              ? new Date(data.latestDocumentAt).toLocaleString('ru-RU')
              : 'none'}
            . Latest interpretation run:{' '}
            {data.interpretation.latestRunAt
              ? new Date(data.interpretation.latestRunAt).toLocaleString(
                  'ru-RU',
                )
              : 'none'}
            .
          </p>
        </>
      ) : null}
    </>
  );
}
