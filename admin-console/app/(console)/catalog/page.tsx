'use client';

import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useEffect, useMemo, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type {
  AdminCatalogBrowseKind,
  AdminCatalogBrowseSort,
  AdminContentUsage,
} from '@/lib/admin-types';

const PAGE_SIZE = 25;
const number = new Intl.NumberFormat('ru-RU');
const percent = new Intl.NumberFormat('ru-RU', {
  style: 'percent',
  maximumFractionDigits: 1,
});

const coverage = (value: number, total: number): number =>
  total > 0 ? value / total : 0;

const sortLabel = (sort: AdminCatalogBrowseSort): string => {
  if (sort === 'name_desc') return 'Name Z–A';
  if (sort === 'updated_desc') return 'Recently updated';
  return 'Name A–Z';
};

export default function CatalogOperationsPage() {
  const router = useRouter();
  const [kind, setKind] = useState<AdminCatalogBrowseKind>('exercise');
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<AdminCatalogBrowseSort>('name_asc');
  const [data, setData] = useState<AdminContentUsage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);

    const params = new URLSearchParams({
      catalogKind: kind,
      catalogLimit: String(PAGE_SIZE),
      catalogOffset: String(offset),
      catalogSort: sort,
    });
    if (query) params.set('catalogQuery', query);

    void fetch(`/api/admin/content?${params.toString()}`, { cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.replace('/login');
          return null;
        }
        if (!response.ok) throw new Error('catalog operations request failed');
        return (await response.json()) as AdminContentUsage;
      })
      .then((payload) => {
        if (active && payload) setData(payload);
      })
      .catch(() => {
        if (active) setError('Не удалось загрузить данные каталога.');
      });

    return () => {
      active = false;
    };
  }, [kind, offset, query, router, sort]);

  const applySearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setOffset(0);
    setQuery(search.trim());
  };

  const clearSearch = () => {
    setSearch('');
    setQuery('');
    setOffset(0);
  };

  const changeKind = (nextKind: AdminCatalogBrowseKind) => {
    setKind(nextKind);
    setOffset(0);
  };

  const changeSort = (nextSort: AdminCatalogBrowseSort) => {
    setSort(nextSort);
    setOffset(0);
  };

  const browser = data?.catalogBrowser ?? null;
  const hasPrevious = offset > 0;
  const hasNext = browser
    ? offset + browser.items.length < browser.total
    : false;
  const cacheAttention = useMemo(
    () => data?.catalogs.foodCache.stale30Days ?? 0,
    [data],
  );

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Операции каталога</p>
          <h1>Каталог и кэш</h1>
          <p className="muted">
            Search the shared exercise and food catalogs using bounded admin
            projections while keeping instructions, ingredients, provider
            payloads and synchronization internals outside the response.
          </p>
        </div>
        <div className="page-header-actions">
          {browser ? (
            <span className="status-badge">
              {number.format(browser.total)} matching {browser.kind} records
            </span>
          ) : null}
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? (
        <div className="loading-stack" aria-label="Загрузка операций каталога">
          <div className="grid">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
          <div className="skeleton" />
        </div>
      ) : null}

      {data && browser ? (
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
                  Non-deleted exercise and food records. Provider cache records
                  are tracked separately from this canonical total.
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
                Browser remains read-only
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
                <span className="card-label">Browse result</span>
                <span className="status-badge">{sortLabel(browser.sort)}</span>
              </div>
              <div className="card-value">{number.format(browser.total)}</div>
              <div className="card-detail">
                {query ? `Search: “${query}”` : `All ${kind} records`}
              </div>
            </article>
          </section>

          <section className="panel users-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Просмотр каталога</p>
                <h2>{kind === 'exercise' ? 'Exercises' : 'Foods'}</h2>
              </div>
              <span className="status-badge">
                {sortLabel(sort)} · {number.format(browser.total)} total
              </span>
            </div>

            <form className="search-bar" onSubmit={applySearch}>
              <input
                aria-label={`Search ${kind} catalog`}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={
                  kind === 'exercise'
                    ? 'Search name, category, muscle or equipment'
                    : 'Search name, brand or barcode'
                }
                value={search}
              />
              <button className="primary" type="submit">
                Search
              </button>
              {query ? (
                <button
                  className="secondary"
                  onClick={clearSearch}
                  type="button"
                >
                  Clear
                </button>
              ) : null}
            </form>

            <div className="search-bar" aria-label="Тип и сортировка каталога">
              <button
                aria-pressed={kind === 'exercise'}
                className={kind === 'exercise' ? 'primary' : 'secondary'}
                onClick={() => changeKind('exercise')}
                type="button"
              >
                Exercises
              </button>
              <button
                aria-pressed={kind === 'food'}
                className={kind === 'food' ? 'primary' : 'secondary'}
                onClick={() => changeKind('food')}
                type="button"
              >
                Foods
              </button>
              <button
                aria-pressed={sort === 'name_asc'}
                className={sort === 'name_asc' ? 'primary' : 'secondary'}
                onClick={() => changeSort('name_asc')}
                type="button"
              >
                A–Z
              </button>
              <button
                aria-pressed={sort === 'name_desc'}
                className={sort === 'name_desc' ? 'primary' : 'secondary'}
                onClick={() => changeSort('name_desc')}
                type="button"
              >
                Z–A
              </button>
              <button
                aria-pressed={sort === 'updated_desc'}
                className={sort === 'updated_desc' ? 'primary' : 'secondary'}
                onClick={() => changeSort('updated_desc')}
                type="button"
              >
                Recently updated
              </button>
            </div>

            <div className="table-wrap">
              {kind === 'exercise' ? (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Name</th>
                      <th scope="col">Category</th>
                      <th scope="col">Muscle</th>
                      <th scope="col">Equipment</th>
                      <th scope="col">Type</th>
                      <th scope="col">Difficulty</th>
                      <th scope="col">Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {browser.items.map((item) =>
                      item.kind === 'exercise' ? (
                        <tr key={item.id}>
                          <td>
                            <strong>{item.name}</strong>
                            {item.isCustom ? (
                              <span className="status-badge">Custom</span>
                            ) : null}
                          </td>
                          <td>{item.category || '—'}</td>
                          <td>{item.muscleGroup || '—'}</td>
                          <td>{item.equipment || '—'}</td>
                          <td>
                            {item.exerciseType || item.movementPattern || '—'}
                          </td>
                          <td>{item.difficulty || '—'}</td>
                          <td>
                            {new Date(item.updatedAt).toLocaleString('ru-RU')}
                          </td>
                        </tr>
                      ) : null,
                    )}
                  </tbody>
                </table>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Name</th>
                      <th scope="col">Brand</th>
                      <th scope="col">Barcode</th>
                      <th scope="col">Serving</th>
                      <th scope="col">Calories</th>
                      <th scope="col">Protein</th>
                      <th scope="col">Carbs</th>
                      <th scope="col">Fat</th>
                      <th scope="col">Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {browser.items.map((item) =>
                      item.kind === 'food' ? (
                        <tr key={item.id}>
                          <td>
                            <strong>{item.name}</strong>
                          </td>
                          <td>{item.brand || '—'}</td>
                          <td className="mono-value">{item.barcode || '—'}</td>
                          <td>
                            {item.servingSize} {item.servingUnit}
                          </td>
                          <td>{number.format(item.calories)}</td>
                          <td>{number.format(item.proteinGrams)} g</td>
                          <td>{number.format(item.carbsGrams)} g</td>
                          <td>{number.format(item.fatGrams)} g</td>
                          <td>
                            {new Date(item.updatedAt).toLocaleString('ru-RU')}
                          </td>
                        </tr>
                      ) : null,
                    )}
                  </tbody>
                </table>
              )}
            </div>

            {browser.items.length === 0 ? (
              <div className="empty-state">
                Нет записей каталога, соответствующих этому фильтру.
              </div>
            ) : null}

            <div className="pagination-row">
              <button
                className="secondary"
                disabled={!hasPrevious}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                type="button"
              >
                Previous
              </button>
              <span className="muted small">
                {browser.total === 0
                  ? '0 results'
                  : `${number.format(offset + 1)}–${number.format(
                      offset + browser.items.length,
                    )} of ${number.format(browser.total)}`}
              </span>
              <button
                className="secondary"
                disabled={!hasNext}
                onClick={() => setOffset(offset + PAGE_SIZE)}
                type="button"
              >
                Next
              </button>
            </div>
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
                emptyLabel="Нет закэшированных записей провайдера."
              />
            </article>
          </section>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Data boundary</p>
              <h2>Bounded catalog projection</h2>
            </div>
            <p className="muted">
              Browser rows expose only the fields needed to identify and inspect
              catalog records. Exercise instructions/tips, food ingredients,
              metadata JSON, provider source payloads, device/update authority
              fields and write controls remain excluded. Editing still requires
              a separately reviewed mutation, authorization and audit model.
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
