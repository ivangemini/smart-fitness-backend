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
  if (sort === 'name_desc') return 'Название Я–А';
  if (sort === 'updated_desc') return 'Недавно обновлённые';
  return 'Название А–Я';
};

const kindLabel = (kind: AdminCatalogBrowseKind): string =>
  kind === 'exercise' ? 'упражнений' : 'продуктов';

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
            Поиск по общим каталогам упражнений и продуктов через ограниченные
            админ-проекции. Инструкции, ингредиенты, payload провайдеров и
            внутренние данные синхронизации в ответ не включаются.
          </p>
        </div>
        <div className="page-header-actions">
          {browser ? (
            <span className="status-badge">
              {number.format(browser.total)} записей {kindLabel(browser.kind)}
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
                  <p className="eyebrow">Записи общих каталогов</p>
                  <div className="hero-number">
                    {number.format(
                      data.catalogs.exercises.total + data.catalogs.foods.total,
                    )}
                  </div>
                </div>
                <p className="hero-caption">
                  Неудалённые записи упражнений и продуктов. Записи кэша
                  провайдера учитываются отдельно от этого канонического итога.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Внимание к кэшу</p>
                  <h2>{number.format(cacheAttention)} устаревших</h2>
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
                Записи кэша продуктов, не обновлявшиеся 30 дней
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                {number.format(data.catalogs.foodCache.verified)} проверенных
                записей кэша
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Просмотр остаётся только для чтения
              </div>
            </article>
          </section>

          <section className="grid metric-section" aria-label="Сводка каталога">
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Каталог упражнений</span>
                <span className="card-icon">E</span>
              </div>
              <div className="card-value">
                {number.format(data.catalogs.exercises.total)}
              </div>
              <div className="card-detail">
                {number.format(data.catalogs.exercises.custom)} пользовательских
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Каталог продуктов</span>
                <span className="card-icon">F</span>
              </div>
              <div className="card-value">
                {number.format(data.catalogs.foods.total)}
              </div>
              <div className="card-detail">
                {number.format(data.catalogs.foods.withBarcode)} со штрихкодом ·{' '}
                {number.format(data.catalogs.foods.branded)} брендовых
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Кэш продуктов</span>
                <span className="card-icon">C</span>
              </div>
              <div className="card-value">
                {number.format(data.catalogs.foodCache.total)}
              </div>
              <div className="card-detail">
                {number.format(data.catalogs.foodCache.verified)} проверено ·{' '}
                {number.format(data.catalogs.foodCache.stale30Days)} устарело за
                30 дней
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Результаты просмотра</span>
                <span className="status-badge">{sortLabel(browser.sort)}</span>
              </div>
              <div className="card-value">{number.format(browser.total)}</div>
              <div className="card-detail">
                {query ? `Поиск: «${query}»` : `Все записи ${kindLabel(kind)}`}
              </div>
            </article>
          </section>

          <section className="panel users-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Просмотр каталога</p>
                <h2>{kind === 'exercise' ? 'Упражнения' : 'Продукты'}</h2>
              </div>
              <span className="status-badge">
                {sortLabel(sort)} · всего {number.format(browser.total)}
              </span>
            </div>

            <form className="search-bar" onSubmit={applySearch}>
              <input
                aria-label={`Поиск в каталоге ${kindLabel(kind)}`}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={
                  kind === 'exercise'
                    ? 'Название, категория, мышца или оборудование'
                    : 'Название, бренд или штрихкод'
                }
                value={search}
              />
              <button className="primary" type="submit">
                Найти
              </button>
              {query ? (
                <button
                  className="secondary"
                  onClick={clearSearch}
                  type="button"
                >
                  Очистить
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
                Упражнения
              </button>
              <button
                aria-pressed={kind === 'food'}
                className={kind === 'food' ? 'primary' : 'secondary'}
                onClick={() => changeKind('food')}
                type="button"
              >
                Продукты
              </button>
              <button
                aria-pressed={sort === 'name_asc'}
                className={sort === 'name_asc' ? 'primary' : 'secondary'}
                onClick={() => changeSort('name_asc')}
                type="button"
              >
                А–Я
              </button>
              <button
                aria-pressed={sort === 'name_desc'}
                className={sort === 'name_desc' ? 'primary' : 'secondary'}
                onClick={() => changeSort('name_desc')}
                type="button"
              >
                Я–А
              </button>
              <button
                aria-pressed={sort === 'updated_desc'}
                className={sort === 'updated_desc' ? 'primary' : 'secondary'}
                onClick={() => changeSort('updated_desc')}
                type="button"
              >
                Недавно обновлённые
              </button>
            </div>

            <div className="table-wrap">
              {kind === 'exercise' ? (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Название</th>
                      <th scope="col">Категория</th>
                      <th scope="col">Мышца</th>
                      <th scope="col">Оборудование</th>
                      <th scope="col">Тип</th>
                      <th scope="col">Сложность</th>
                      <th scope="col">Обновлено</th>
                    </tr>
                  </thead>
                  <tbody>
                    {browser.items.map((item) =>
                      item.kind === 'exercise' ? (
                        <tr key={item.id}>
                          <td>
                            <strong>{item.name}</strong>
                            {item.isCustom ? (
                              <span className="status-badge">
                                Пользовательское
                              </span>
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
                      <th scope="col">Название</th>
                      <th scope="col">Бренд</th>
                      <th scope="col">Штрихкод</th>
                      <th scope="col">Порция</th>
                      <th scope="col">Калории</th>
                      <th scope="col">Белки</th>
                      <th scope="col">Углеводы</th>
                      <th scope="col">Жиры</th>
                      <th scope="col">Обновлено</th>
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
                          <td>{number.format(item.proteinGrams)} г</td>
                          <td>{number.format(item.carbsGrams)} г</td>
                          <td>{number.format(item.fatGrams)} г</td>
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
                Назад
              </button>
              <span className="muted small">
                {browser.total === 0
                  ? '0 результатов'
                  : `${number.format(offset + 1)}–${number.format(
                      offset + browser.items.length,
                    )} из ${number.format(browser.total)}`}
              </span>
              <button
                className="secondary"
                disabled={!hasNext}
                onClick={() => setOffset(offset + PAGE_SIZE)}
                type="button"
              >
                Далее
              </button>
            </div>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Каталог упражнений</p>
                  <h2>Заполненность метаданных</h2>
                </div>
              </div>
              <div className="distribution-list">
                {[
                  ['Категория', data.catalogs.exercises.withCategory],
                  ['Группа мышц', data.catalogs.exercises.withMuscleGroup],
                  ['Инструкции', data.catalogs.exercises.withInstructions],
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
                  <p className="eyebrow">Кэш продуктов</p>
                  <h2>Провайдеры</h2>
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
              <p className="eyebrow">Граница данных</p>
              <h2>Ограниченная проекция каталога</h2>
            </div>
            <p className="muted">
              Строки показывают только поля, нужные для идентификации и проверки
              записей каталога. Инструкции и подсказки упражнений, ингредиенты,
              metadata JSON, исходные payload провайдеров, поля полномочий
              устройства/обновления и элементы записи исключены. Редактирование
              требует отдельно проверенной модели мутаций, авторизации и аудита.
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
