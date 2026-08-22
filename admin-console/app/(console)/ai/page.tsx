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
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`;
  return `${(durationMs / 1000).toFixed(1)} s`;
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
          <p className="eyebrow">Время работы Coach</p>
          <h1>ИИ</h1>
          <p className="muted">
            Aggregate Coach and agent execution telemetry. Questions, context
            snapshots, model outputs, provider payloads and arbitrary error
            detail remain excluded.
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
        <div className="loading-stack" aria-label="Загрузка ИИ">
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
            aria-label="AI operations summary"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Coach runs · 7d</span>
                <span className="card-icon">AI</span>
              </div>
              <div className="card-value">
                {number.format(data.totalRunsLast7Days)}
              </div>
              <div className="card-detail">
                {number.format(data.uniqueUsersLast7Days)} distinct accounts
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Agent runs · 7d</span>
                <span className="card-icon">AG</span>
              </div>
              <div className="card-value">
                {number.format(data.agents.totalRunsLast7Days)}
              </div>
              <div className="card-detail">
                {number.format(data.agents.uniqueUsersLast7Days)} distinct
                accounts
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Avg Coach runtime</span>
                <span className="status-badge">Latency</span>
              </div>
              <div className="card-value compact-card-value">
                {durationLabel(data.averageCompletedDurationMs)}
              </div>
              <div className="card-detail">Completed Coach runs · 7d</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Execution failures · 7d</span>
                <span
                  className={
                    summary.failed + summary.agentFailed > 0
                      ? 'status-badge status-badge-warning'
                      : 'status-badge status-badge-live'
                  }
                >
                  {summary.failed + summary.agentFailed > 0
                    ? 'Attention'
                    : 'Clear'}
                </span>
              </div>
              <div className="card-value">
                {number.format(summary.failed + summary.agentFailed)}
              </div>
              <div className="card-detail">
                {summary.failed} Coach · {summary.agentFailed} agent
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Coach execution</p>
                  <h2>Status · 7 days</h2>
                </div>
              </div>
              <CountDistribution items={data.statusCounts} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Coach routing</p>
                  <h2>Domains · 7 days</h2>
                </div>
              </div>
              <CountDistribution items={data.domainCounts} />
            </article>
          </section>
          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Agent execution</p>
                  <h2>Status · 7 days</h2>
                </div>
              </div>
              <CountDistribution items={data.agents.statusCountsLast7Days} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Agent mix</p>
                  <h2>Agent names · 7 days</h2>
                </div>
                <span className="muted small">
                  {number.format(data.agents.withPolicyVersionLast7Days)} with
                  policy version
                </span>
              </div>
              <CountDistribution items={data.agents.agentNameCountsLast7Days} />
            </article>
          </section>
          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Intent mix</p>
                  <h2>Request types · 7 days</h2>
                </div>
              </div>
              <CountDistribution items={data.requestTypeCounts} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Failure telemetry</p>
                  <h2>Coach failure codes · 7 days</h2>
                </div>
              </div>
              <CountDistribution items={data.failureCodeCounts} />
            </article>
          </section>

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Приватная граница</p>
              <h2>Execution metadata, not conversations</h2>
            </div>
            <p className="muted">
              The workspace exposes aggregate status, routing, agent name,
              policy-version presence, timestamps, duration and bounded failure
              codes only. Input snapshots, outputs, questions, answers, hidden
              reasoning, detailed errors and credentials stay private.
            </p>
          </section>
          <p className="muted small operations-footnote">
            Updated {new Date(data.generatedAt).toLocaleString('ru-RU')}. Latest
            Coach run:{' '}
            {data.latestRunAt
              ? new Date(data.latestRunAt).toLocaleString('ru-RU')
              : 'none'}
            . Latest agent run:{' '}
            {data.agents.latestRunAt
              ? new Date(data.agents.latestRunAt).toLocaleString('ru-RU')
              : 'none'}
            .
          </p>
        </>
      ) : null}
    </>
  );
}
