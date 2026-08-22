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
          <h1>Использование и активация</h1>
          <p className="muted">
            Сводная активность за 7 и 30 дней по тренировкам, питанию, Coach,
            анализам, соцсети и знаниям. Детали тренировок, записи питания,
            вопросы, результаты анализов, контент соцсети и идентификаторы
            учебных данных не возвращаются.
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
                  <p className="eyebrow">Новые аккаунты · 30 дней</p>
                  <div className="hero-number">
                    {number.format(data.newUsersLast30Days)}
                  </div>
                </div>
                <p className="hero-caption">
                  Активация означает, что новый аккаунт, созданный за последние
                  30 дней, породил хотя бы одну подходящую запись домена после
                  регистрации. Для знаний учитывается прочтение точной версии.
                  Это не показатель удержания, соблюдения рекомендаций или
                  успеха.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Максимальный охват · 30 дней</p>
                  <h2>{mostAdopted?.label ?? 'Пока нет активности'}</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span className="status-dot status-dot-live" />
                {number.format(
                  mostAdopted?.value.uniqueUsersLast30Days ?? 0,
                )}{' '}
                уникальных аккаунтов
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Только агрегированные счётчики аккаунтов
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Нет индивидуальных поведенческих профилей
              </div>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Охват доменов за 30 дней"
          >
            {rows.map((row) => (
              <article className="card" key={row.key}>
                <div className="card-topline">
                  <span className="card-label">
                    {row.label} · пользователи за 30 дней
                  </span>
                  <span className="card-icon">{row.shortLabel}</span>
                </div>
                <div className="card-value">
                  {number.format(row.value.uniqueUsersLast30Days)}
                </div>
                <div className="card-detail">
                  {number.format(row.value.eventsLast7Days)} событий за 7 дней ·{' '}
                  {number.format(row.value.eventsLast30Days)} за 30 дней
                </div>
              </article>
            ))}
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Активация новых аккаунтов · 30 дней</p>
                  <h2>Первое зафиксированное использование домена</h2>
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
                  <p className="eyebrow">Последняя активность</p>
                  <h2>Актуальность по доменам</h2>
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
                        : 'активность не зафиксирована'}
                    </span>
                  </div>
                ))}
              </div>
            </article>
          </section>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Граница интерпретации</p>
              <h2>Операционные сигналы продукта, а не оценка пользователей</h2>
            </div>
            <p className="muted">
              Счётчики описывают зафиксированное использование функций. События
              знаний — это состояния прочтения точных версий, а не попытки
              викторин или повторные просмотры страницы. Метрики не оценивают
              качество тренировок, соблюдение питания, медицинские исходы,
              полезность Coach, состояние анализов, качество соцсети или
              обучения и никогда не ранжируют отдельные аккаунты.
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
