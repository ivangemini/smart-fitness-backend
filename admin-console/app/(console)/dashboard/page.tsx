'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import type { AdminDashboard } from '@/lib/admin-types';
import { formatUtcDayRu } from '@/lib/ru-ui';

const number = new Intl.NumberFormat('ru-RU');

type SystemHealth = {
  status: 'healthy' | 'unavailable';
  httpStatus: number | null;
  checkedAt: string;
};

const metricGroups = (dashboard: AdminDashboard) =>
  [
    {
      label: 'Аккаунты',
      metrics: [
        {
          label: 'Всего пользователей',
          value: dashboard.totalUsers,
          detail: 'Аккаунты без удаления',
          symbol: 'U',
        },
        {
          label: 'Новые пользователи · 7д',
          value: dashboard.newUsersLast7Days,
          detail: 'Недавние регистрации',
          symbol: '7',
        },
        {
          label: 'Новые пользователи · 30д',
          value: dashboard.newUsersLast30Days,
          detail: 'Месячные регистрации',
          symbol: '30',
        },
        {
          label: 'Активные аккаунты',
          value: dashboard.activeUsers,
          detail: 'Аккаунты с активными сессиями',
          symbol: 'A',
        },
      ],
    },
    {
      label: 'Клиентский парк',
      metrics: [
        {
          label: 'Зарегистрированные устройства',
          value: dashboard.totalDevices,
          detail: 'Записи устройств без удаления',
          symbol: 'D',
        },
        {
          label: 'Увиденные устройства · 7д',
          value: dashboard.devicesSeenLast7Days,
          detail: 'Устройства с недавней активностью',
          symbol: 'S',
        },
        {
          label: 'Увиденные аккаунты · 7д',
          value: dashboard.uniqueDeviceUsersLast7Days,
          detail: 'Уникальные аккаунты с замеченными устройствами',
          symbol: 'U',
        },
        {
          label: 'Активные сессии',
          value: dashboard.activeSessions,
          detail: 'Действующие, не отозванные сессии',
          symbol: 'A',
        },
        {
          label: 'Сессии · 7д',
          value: dashboard.sessionsCreatedLast7Days,
          detail: 'Созданные авторизационные сессии',
          symbol: '7',
        },
        {
          label: 'Отзываемые · 7д',
          value: dashboard.revokedSessionsLast7Days,
          detail: 'Недавно отозванные сессии',
          symbol: 'R',
        },
      ],
    },
    {
      label: 'Активность продукта · 7 дней',
      metrics: [
        {
          label: 'Завершённые тренировки',
          value: dashboard.completedWorkoutsLast7Days,
          detail: 'Завершённые сессии',
          symbol: 'W',
        },
        {
          label: 'Записи питания',
          value: dashboard.foodEntriesLast7Days,
          detail: 'Активность пищевого дневника',
          symbol: 'N',
        },
        {
          label: 'Запуски Coach',
          value: dashboard.coachRunsLast7Days,
          detail: 'Выполнения Coach',
          symbol: 'C',
        },
        {
          label: 'Документы Анализов',
          value: dashboard.labDocumentsLast7Days,
          detail: 'Приватные загрузки Анализов',
          symbol: 'L',
        },
        {
          label: 'Посты о тренировках в Соцсети',
          value: dashboard.socialPostsLast7Days,
          detail: 'Опубликованные посты о тренировках',
          symbol: 'S',
        },
      ],
    },
  ] as const;

const dayLabel = (date: string): string => formatUtcDayRu(date);

const platformLabel = (key: string): string => {
  if (key === 'ios') return 'iOS';
  if (key === 'android') return 'Android';
  if (key === 'web-admin') return 'Веб-админка';
  return 'Другое';
};

export default function DashboardPage() {
  const router = useRouter();
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void fetch('/api/admin/dashboard', { cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.replace('/login');
          return null;
        }
        if (!response.ok) throw new Error('dashboard request failed');
        return (await response.json()) as AdminDashboard;
      })
      .then((payload) => {
        if (active && payload) setDashboard(payload);
      })
      .catch(() => {
        if (active) setError('Не удалось загрузить данные панели.');
      });

    void fetch('/api/system/health', { cache: 'no-store' })
      .then(async (response) => (await response.json()) as SystemHealth)
      .then((payload) => {
        if (active) setHealth(payload);
      })
      .catch(() => {
        if (active) {
          setHealth({
            status: 'unavailable',
            httpStatus: null,
            checkedAt: new Date().toISOString(),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [router]);

  const totalActivity = useMemo(() => {
    if (!dashboard) return 0;
    return (
      dashboard.completedWorkoutsLast7Days +
      dashboard.foodEntriesLast7Days +
      dashboard.coachRunsLast7Days +
      dashboard.labDocumentsLast7Days +
      dashboard.socialPostsLast7Days
    );
  }, [dashboard]);

  const trend = useMemo(() => {
    if (!dashboard) return null;
    const days = dashboard.activityTrend.map((day) => ({
      ...day,
      signals:
        day.completedWorkouts +
        day.foodEntries +
        day.coachRuns +
        day.labDocuments +
        day.socialPosts,
    }));
    return {
      days,
      maxSignals: Math.max(1, ...days.map((day) => day.signals)),
      maxUsers: Math.max(1, ...days.map((day) => day.newUsers)),
    };
  }, [dashboard]);

  const platforms = useMemo(() => {
    if (!dashboard) return null;
    const counts = new Map(
      dashboard.devicePlatformCounts.map((item) => [item.key, item.count]),
    );
    const rows = ['ios', 'android', 'web-admin', 'other'].map((key) => ({
      key,
      label: platformLabel(key),
      count: counts.get(key) ?? 0,
    }));
    return {
      rows,
      total: rows.reduce((sum, row) => sum + row.count, 0),
    };
  }, [dashboard]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Обзор операций</p>
          <h1>Продакшен в одном взгляде</h1>
          <p className="muted">
            Серверные сигналы по аккаунтам, устройствам и продуктовой активности
            из живого backend Peptonio.
          </p>
        </div>
        <div className="page-header-actions">
          <span
            className={
              health?.status === 'healthy'
                ? 'status-badge status-badge-live'
                : 'status-badge'
            }
          >
            <span
              className={
                health?.status === 'healthy'
                  ? 'status-dot status-dot-live'
                  : 'status-dot'
              }
            />
            {health?.status === 'healthy'
              ? 'API работает'
              : health
                ? 'API недоступен'
                : 'Проверка API'}
          </span>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!dashboard && !error ? (
        <div className="loading-stack" aria-label="Загрузка панели">
          <div className="skeleton" />
          <div className="grid">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
        </div>
      ) : null}

      {dashboard ? (
        <>
          <section className="dashboard-hero">
            <article className="panel hero-panel">
              <div className="hero-panel-content">
                <div>
                  <p className="eyebrow">Seven-day signal volume</p>
                  <div className="hero-number">
                    {number.format(totalActivity)}
                  </div>
                </div>
                <p className="hero-caption">
                  Combined completed workouts, nutrition entries, Coach runs,
                  Документы Анализов и посты о тренировках в Соцсети. Это
                  показатель операционного volume indicator, not an engagement
                  score.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Быстрый доступ</p>
                  <h2>Операции</h2>
                </div>
              </div>
              <Link className="quick-link" href="/users">
                <span className="quick-link-copy">
                  <strong>Каталог аккаунтов</strong>
                  <span>Поиск и просмотр пользователей</span>
                </span>
                <span className="quick-link-arrow">→</span>
              </Link>
              <Link className="quick-link" href="/content">
                <span className="quick-link-copy">
                  <strong>Контент и использование</strong>
                  <span>Использование функций без приватных данных</span>
                </span>
                <span className="quick-link-arrow">→</span>
              </Link>
              <Link className="quick-link" href="/system">
                <span className="quick-link-copy">
                  <strong>Состояние системы</strong>
                  <span>Авторизация, runtime и соединение с API</span>
                </span>
                <span className="quick-link-arrow">→</span>
              </Link>
            </article>
          </section>

          {trend ? (
            <section className="operations-split trend-section">
              <article className="panel trend-panel">
                <div className="panel-header">
                  <div>
                    <p className="eyebrow">Тренд за 14 дней UTC</p>
                    <h2>Объём сигналов продукта</h2>
                  </div>
                  <span className="muted small">Суточная агрегация</span>
                </div>
                <div
                  className="trend-chart"
                  aria-label="Fourteen-day product signal volume"
                >
                  {trend.days.map((day) => (
                    <div
                      className="trend-column"
                      key={day.date}
                      title={`${day.date}: ${day.signals} signals`}
                    >
                      <div className="trend-value">{day.signals}</div>
                      <div className="trend-bar-zone">
                        <span
                          className="trend-bar"
                          style={{
                            height: `${Math.max(3, (day.signals / trend.maxSignals) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="trend-label">{dayLabel(day.date)}</span>
                    </div>
                  ))}
                </div>
              </article>

              <article className="panel trend-panel">
                <div className="panel-header">
                  <div>
                    <p className="eyebrow">Тренд за 14 дней UTC</p>
                    <h2>Новые аккаунты</h2>
                  </div>
                  <span className="muted small">Регистрации</span>
                </div>
                <div
                  className="trend-chart"
                  aria-label="Fourteen-day account registrations"
                >
                  {trend.days.map((day) => (
                    <div
                      className="trend-column"
                      key={day.date}
                      title={`${day.date}: ${day.newUsers} new users`}
                    >
                      <div className="trend-value">{day.newUsers}</div>
                      <div className="trend-bar-zone">
                        <span
                          className="trend-bar trend-bar-secondary"
                          style={{
                            height: `${Math.max(3, (day.newUsers / trend.maxUsers) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="trend-label">{dayLabel(day.date)}</span>
                    </div>
                  ))}
                </div>
              </article>
            </section>
          ) : null}

          {metricGroups(dashboard).map((group) => (
            <section className="metric-section" key={group.label}>
              <div className="section-heading">
                <p className="eyebrow">{group.label}</p>
                {group.label === 'Аккаунты' ? (
                  <span className="muted small">
                    Updated{' '}
                    {new Date(dashboard.generatedAt).toLocaleString('ru-RU')}
                  </span>
                ) : null}
              </div>
              <div className="grid" aria-label={group.label}>
                {group.metrics.map((metric) => (
                  <article className="card" key={metric.label}>
                    <div className="card-topline">
                      <div className="card-label">{metric.label}</div>
                      <span className="card-icon" aria-hidden="true">
                        {metric.symbol}
                      </span>
                    </div>
                    <div className="card-value">
                      {number.format(metric.value)}
                    </div>
                    <div className="card-detail">{metric.detail}</div>
                  </article>
                ))}
              </div>
            </section>
          ))}

          {platforms ? (
            <section className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Client fleet</p>
                  <h2>Platform distribution</h2>
                </div>
                <span className="status-badge">
                  {number.format(platforms.total)} devices
                </span>
              </div>
              <div className="distribution-list">
                {platforms.rows.map((item) => (
                  <div className="distribution-row" key={item.key}>
                    <div className="distribution-copy">
                      <span>{item.label}</span>
                      <strong>{number.format(item.count)}</strong>
                    </div>
                    <div className="distribution-track" aria-hidden="true">
                      <span
                        style={{
                          width: `${platforms.total > 0 ? (item.count / platforms.total) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="muted small operations-footnote">
                Platform values are collapsed into fixed buckets. Device names,
                device IDs and app-version strings are not included in this
                aggregate surface.
              </p>
            </section>
          ) : null}

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Граница безопасности</p>
              <h2>Только для чтения по замыслу</h2>
            </div>
            <p className="muted">
              Эта консоль выводит операционные сигналы без раскрытия хешей
              паролей, хешей refresh-token, сырых документов Анализов, учётных
              данных провайдеров или скрытых payload модели. Изменяющие элементы
              управления остаются отключёнными, пока не появятся постоянные
              админ-роли и семантики аудита.
            </p>
          </section>
        </>
      ) : null}
    </>
  );
}
