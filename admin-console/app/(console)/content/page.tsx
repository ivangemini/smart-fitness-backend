'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AdminContentUsage } from '@/lib/admin-types';

const number = new Intl.NumberFormat('ru-RU');

const labelFor = (key: string): string =>
  key
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

export default function ContentUsagePage() {
  const router = useRouter();
  const [data, setData] = useState<AdminContentUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/content', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('content operations request failed');
      setData((await response.json()) as AdminContentUsage);
    } catch {
      setError('Content usage data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalRecords = useMemo(() => {
    if (!data) return 0;
    return (
      data.customExercises.total +
      data.trainingPrograms.total +
      data.mealTemplates.total +
      data.nutritionLibraryItems.total
    );
  }, [data]);

  const maxKindCount = Math.max(
    1,
    ...(data?.nutritionLibraryItems.kindCounts.map((item) => item.count) ?? [
      1,
    ]),
  );

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Контент продукта</p>
          <h1>Контент и использование</h1>
          <p className="muted">
            Aggregate adoption of account-owned programs, exercises and
            nutrition library features. User-authored names and payloads stay
            private.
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
        <div
          className="loading-stack"
          aria-label="Загрузка контента и использования"
        >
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
                  <p className="eyebrow">Stored product records</p>
                  <div className="hero-number">
                    {number.format(totalRecords)}
                  </div>
                </div>
                <p className="hero-caption">
                  Non-deleted account-owned custom exercises, training programs,
                  meal templates and saved nutrition-library records. This
                  measures stored product usage, not content quality or user
                  performance.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Boundary</p>
                  <h2>Aggregate only</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span className="status-dot status-dot-live" />
                Counts and distinct-account adoption
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Имена, описания и JSON payloads не показываются
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Нет межаккаунтных controls редактирования
              </div>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Сводка по контенту и использованию"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Custom exercises</span>
                <span className="card-icon">E</span>
              </div>
              <div className="card-value">
                {number.format(data.customExercises.total)}
              </div>
              <div className="card-detail">
                {number.format(data.customExercises.uniqueUsers)} accounts using
                custom exercises
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Training programs</span>
                <span className="card-icon">P</span>
              </div>
              <div className="card-value">
                {number.format(data.trainingPrograms.total)}
              </div>
              <div className="card-detail">
                {number.format(data.trainingPrograms.active)} active ·{' '}
                {number.format(data.trainingPrograms.uniqueUsers)} accounts
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Meal templates</span>
                <span className="card-icon">M</span>
              </div>
              <div className="card-value">
                {number.format(data.mealTemplates.total)}
              </div>
              <div className="card-detail">
                {number.format(data.mealTemplates.uniqueUsers)} accounts with
                saved templates
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Nutrition library</span>
                <span className="card-icon">N</span>
              </div>
              <div className="card-value">
                {number.format(data.nutritionLibraryItems.total)}
              </div>
              <div className="card-detail">
                {number.format(data.nutritionLibraryItems.uniqueUsers)} accounts
                with saved items
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Nutrition library</p>
                  <h2>Saved item kinds</h2>
                </div>
              </div>
              <div className="distribution-list">
                {data.nutritionLibraryItems.kindCounts.length === 0 ? (
                  <p className="muted small">
                    Нет сохранённых элементов библиотеки питания.
                  </p>
                ) : (
                  data.nutritionLibraryItems.kindCounts.map((item) => (
                    <div className="distribution-row" key={item.key}>
                      <div className="distribution-copy">
                        <span>{labelFor(item.key)}</span>
                        <strong>{number.format(item.count)}</strong>
                      </div>
                      <div className="distribution-track">
                        <span
                          style={{
                            width: `${Math.max(4, (item.count / maxKindCount) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Editorial boundary</p>
                  <h2>Why this is not an editor</h2>
                </div>
              </div>
              <div className="editorial-boundary-copy">
                <p>
                  These records belong to individual accounts and synchronize as
                  private product state. An admin content editor must not
                  overwrite them across accounts.
                </p>
                <p>
                  Shared canonical content should get its own reviewed
                  ownership, publication and audit model before write controls
                  are exposed here.
                </p>
              </div>
            </article>
          </section>

          <p className="muted small operations-footnote">
            Updated {new Date(data.generatedAt).toLocaleString('ru-RU')}.
          </p>
        </>
      ) : null}
    </>
  );
}
