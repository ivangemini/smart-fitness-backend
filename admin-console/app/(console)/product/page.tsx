'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type {
  AdminProductAnalytics,
  AdminProductDomainAnalytics,
} from '@/lib/admin-types';

const number = new Intl.NumberFormat('ru-RU');
const percent = new Intl.NumberFormat('ru-RU', {
  style: 'percent',
  maximumFractionDigits: 1,
});

const domainRows = (
  data: AdminProductAnalytics,
): Array<{
  key: string;
  label: string;
  shortLabel: string;
  value: AdminProductDomainAnalytics;
}> => [
  {
    key: 'workouts',
    label: 'Тренировки',
    shortLabel: 'W',
    value: data.workouts,
  },
  {
    key: 'nutrition',
    label: 'Питание',
    shortLabel: 'N',
    value: data.nutrition,
  },
  { key: 'coach', label: 'Coach', shortLabel: 'C', value: data.coach },
  { key: 'labs', label: 'Анализы', shortLabel: 'L', value: data.labs },
  { key: 'social', label: 'Соцсеть', shortLabel: 'S', value: data.social },
  {
    key: 'knowledge',
    label: 'Знания',
    shortLabel: 'K',
    value: data.knowledge,
  },
];

const activationRate = (
  activated: number,
  newUsersLast30Days: number,
): number => (newUsersLast30Days > 0 ? activated / newUsersLast30Days : 0);

export default function ProductAnalyticsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminProductAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/product', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('product analytics request failed');
      setData((await response.json()) as AdminProductAnalytics);
    } catch {
      setError('Не удалось загрузить аналитику продукта.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => (data ? domainRows(data) : []), [data]);
  const mostAdopted = useMemo(
    () =>
      rows.reduce<(typeof rows)[number] | null>(
        (best, row) =>
          !best ||
          row.value.uniqueUsersLast30Days > best.value.uniqueUsersLast30Days
            ? row
            : best,
        null,
      ),
    [rows],
  );

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Аналитика продукта</p>
          <h1>Принятие и активация</h1>
          <p className="muted">
            Сводная 7- и 30-дневная продуктовая активность по Тренировкам,
            Питанию, Coach, Анализам, Соцсети и Знаниям. Детали тренировок,
            записи питания, вопросы, результаты Анализов, контент Соцсети и
            идентификаторы свидетельств обучения не возвращаются.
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
        <div className="loading-stack" aria-label="Загрузка аналитики продукта">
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
                  <p className="eyebrow">New accounts · 30d</p>
                  <div className="hero-number">
                    {number.format(data.newUsersLast30Days)}
                  </div>
                </div>
                <p className="hero-caption">
                  Активация означает, что новая учётная запись, созданная за
                  последние 30 дней, породила хотя бы одну подходящую запись
                  домена после создания аккаунта. Знания используют чтение точной
                  версии. Это не показатель удержания, соблюдения или успеха.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Largest 30d reach</p>
                  <h2>{mostAdopted?.label ?? 'Пока нет активности'}</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span className="status-dot status-dot-live" />
                {number.format(
                  mostAdopted?.value.uniqueUsersLast30Days ?? 0,
                )}{' '}
                unique accounts
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Aggregate account counts only
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Нет индивидуальных поведенческих профилей по аккаунтам
              </div>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Thirty day domain reach"
          >
            {rows.map((row) => (
              <article className="card" key={row.key}>
                <div className="card-topline">
                  <span className="card-label">{row.label} · 30d users</span>
                  <span className="card-icon">{row.shortLabel}</span>
                </div>
                <div className="card-value">
                  {number.format(row.value.uniqueUsersLast30Days)}
                </div>
                <div className="card-detail">
                  {number.format(row.value.eventsLast7Days)} events in 7d ·{' '}
                  {number.format(row.value.eventsLast30Days)} in 30d
                </div>
              </article>
            ))}
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">New-account activation · 30d</p>
                  <h2>First recorded domain use</h2>
                </div>
              </div>
              <div className="distribution-list">
                {rows.map((row) => {
                  const rate = activationRate(
                    row.value.newUserActivationLast30Days,
                    data.newUsersLast30Days,
                  );
                  return (
                    <div className="distribution-row" key={row.key}>
                      <div className="distribution-copy">
                        <span>{row.label}</span>
                        <strong>
                          {number.format(row.value.newUserActivationLast30Days)}{' '}
                          · {percent.format(rate)}
                        </strong>
                      </div>
                      <div className="distribution-track">
                        <span
                          style={{
                            width: `${Math.max(
                              row.value.newUserActivationLast30Days > 0 ? 4 : 0,
                              Math.min(100, rate * 100),
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Latest activity</p>
                  <h2>Freshness by domain</h2>
                </div>
              </div>
              <div className="content-boundary-list">
                {rows.map((row) => (
                  <div className="content-boundary-item" key={row.key}>
                    <span className="status-dot status-dot-live" />
                    <span>
                      {row.label}:{' '}
                      {row.value.latestActivityAt
                        ? new Date(row.value.latestActivityAt).toLocaleString(
                            'ru-RU',
                          )
                        : 'no recorded activity'}
                    </span>
                  </div>
                ))}
              </div>
            </article>
          </section>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Interpretation boundary</p>
              <h2>Operational product signals, not user scoring</h2>
            </div>
            <p className="muted">
              Счётчики описывают зафиксированное использование функций. События
              Знаний — exact-version read-state records, not quiz attempts or
              repeated page views. Metrics do not measure workout quality,
              nutrition приверженность, медицинские исходы, полезность Coach,
              статус Анализов, Соцсеть quality or learning quality, and they
              never rank individual accounts.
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
