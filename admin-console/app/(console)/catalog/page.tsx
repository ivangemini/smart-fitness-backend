'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminContentUsage } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', {
  style: 'percent',
  maximumFractionDigits: 1,
});

const coverage = (value: number, total: number): number =>
  total > 0 ? value / total : 0;

export default function CatalogOperationsPage() {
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
      if (!response.ok) throw new Error('catalog operations request failed');
      setData((await response.json()) as AdminContentUsage);
    } catch {
      setError('Catalog operations data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const cacheAttention = useMemo(
    () => data?.catalogs.foodCache.stale30Days ?? 0,
    [data],
  );

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Catalog operations</p>
          <h1>Catalog & Cache</h1>
          <p className="muted">
            Aggregate health for the shared exercise catalog, food catalog and
            barcode food cache without returning names, ingredients or provider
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
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? (
        <div className="loading-stack" aria-label="Loading catalog operations">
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
                  <p className="eyebrow">Shared catalog records</p>
                  <div className="hero-number">
                    {number.format(
                      data.catalogs.exercises.total + data.catalogs.foods.total,
                    )}
                  </div>
                </div>
                <p className="hero-caption">
                  Non-deleted exercise and food catalog records. Cached provider
                  records are tracked separately and are not counted in this
                  canonical total.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Cache attention</p>
                  <h2>{number.format(cacheAttention)} stale</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span
                  className={
                    cacheAttention === 0
                      ? 'status-dot status-dot-live'
                      : 'security-dot'
                  }
                />
                Food-cache records not updated in 30 days
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                {number.format(data.catalogs.foodCache.verified)} verified cache
                records
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Read-only catalog diagnostics
              </div>
            </article>
          </section>

          <section className="grid metric-section" aria-label="Catalog summary">
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Exercise catalog</span>
                <span className="card-icon">E</span>
              </div>
              <div className="card-value">
                {number.format(data.catalogs.exercises.total)}
              </div>
              <div className="card-detail">
                {number.format(data.catalogs.exercises.custom)} marked custom
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Food catalog</span>
                <span className="card-icon">F</span>
              </div>
              <div className="card-value">
                {number.format(data.catalogs.foods.total)}
              </div>
              <div className="card-detail">
                {number.format(data.catalogs.foods.withBarcode)} with barcode ·{' '}
                {number.format(data.catalogs.foods.branded)} branded
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Food cache</span>
                <span className="card-icon">C</span>
              </div>
              <div className="card-value">
                {number.format(data.catalogs.foodCache.total)}
              </div>
              <div className="card-detail">
                {number.format(data.catalogs.foodCache.verified)} verified ·{' '}
                {number.format(data.catalogs.foodCache.stale30Days)} stale 30d
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Cache freshness</span>
                <span className="card-icon">U</span>
              </div>
              <div className="card-value">
                {data.catalogs.foodCache.latestUpdatedAt ? 'Live' : '—'}
              </div>
              <div className="card-detail">
                {data.catalogs.foodCache.latestUpdatedAt
                  ? `Latest ${new Date(data.catalogs.foodCache.latestUpdatedAt).toLocaleString()}`
                  : 'No cache records'}
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Exercise catalog</p>
                  <h2>Metadata coverage</h2>
                </div>
              </div>
              <div className="distribution-list">
                {[
                  ['Category', data.catalogs.exercises.withCategory],
                  ['Muscle group', data.catalogs.exercises.withMuscleGroup],
                  ['Instructions', data.catalogs.exercises.withInstructions],
                ].map(([label, value]) => {
                  const count = Number(value);
                  const rate = coverage(count, data.catalogs.exercises.total);
                  return (
                    <div className="distribution-row" key={String(label)}>
                      <div className="distribution-copy">
                        <span>{label}</span>
                        <strong>
                          {number.format(count)} · {percent.format(rate)}
                        </strong>
                      </div>
                      <div className="distribution-track">
                        <span style={{ width: `${rate * 100}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Food cache</p>
                  <h2>Providers</h2>
                </div>
              </div>
              <CountDistribution
                items={data.catalogs.foodCache.providerCounts}
                emptyLabel="No cached provider records."
              />
            </article>
          </section>

          <article className="panel distribution-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Food cache</p>
                <h2>Confidence distribution</h2>
              </div>
            </div>
            <CountDistribution
              items={data.catalogs.foodCache.confidenceCounts}
              emptyLabel="No cached confidence records."
            />
          </article>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Data boundary</p>
              <h2>Catalog health, not catalog contents</h2>
            </div>
            <p className="muted">
              This workspace excludes exercise/food names, instructions,
              ingredients, barcodes, brands, source IDs, raw provider payloads,
              image URLs and nutrient JSON. Editing remains unavailable until a
              reviewed catalog-write authority and audit model exists.
            </p>
          </article>

          <p className="muted small operations-footnote">
            Updated {new Date(data.generatedAt).toLocaleString()}.
          </p>
        </>
      ) : null}
    </>
  );
}
