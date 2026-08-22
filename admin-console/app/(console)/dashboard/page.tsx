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
          detail: 'Неудалённые аккаунты',
          symbol: 'U',
        },
        {
          label: 'Новые пользователи · 7 дней',
          value: dashboard.newUsersLast7Days,
          detail: 'Недавние регистрации',
          symbol: '7',
        },
        {
          label: 'Новые пользователи · 30 дней',
          value: dashboard.newUsersLast30Days,
          detail: 'Регистрации за месяц',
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
      label: 'Клиентские устройства',
      metrics: [
        {
          label: 'Зарегистрированные устройства',
          value: dashboard.totalDevices,
          detail: 'Неудалённые записи устройств',
          symbol: 'D',
        },
        {
          label: 'Активные устройства · 7 дней',
          value: dashboard.devicesSeenLast7Days,
          detail: 'Устройства с недавней активностью',
          symbol: 'S',
        },
        {
          label: 'Активные аккаунты · 7 дней',
          value: dashboard.uniqueDeviceUsersLast7Days,
          detail: 'Уникальные аккаунты с активными устройствами',
          symbol: 'U',
        },
        {
          label: 'Активные сессии',
          value: dashboard.activeSessions,
          detail: 'Действующие и неотозванные сессии',
          symbol: 'A',
        },
        {
          label: 'Создано сессий · 7 дней',
          value: dashboard.sessionsCreatedLast7Days,
          detail: 'Недавно созданные сессии аутентификации',
          symbol: '7',
        },
        {
          label: 'Отозвано сессий · 7 дней',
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
          detail: 'Завершённые тренировочные сессии',
          symbol: 'W',
        },
        {
          label: 'Записи питания',
          value: dashboard.foodEntriesLast7Days,
          detail: 'Активность дневника питания',
          symbol: 'N',
        },
        {
          label: 'Запуски Coach',
          value: dashboard.coachRunsLast7Days,
          detail: 'Выполнения Coach',
          symbol: 'C',
        },
        {
          label: 'Документы анализов',
          value: dashboard.labDocumentsLast7Days,
          detail: 'Приватные загрузки анализов',
          symbol: 'L',
        },
        {
          label: 'Посты о тренировках',
          value: dashboard.socialPostsLast7Days,
          detail: 'Опубликованные посты в соцсети',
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
          <h1>Продакшен в одном экране</h1>
          <p className="muted">
            Серверные сигналы по аккаунтам, устройствам и активности продукта из
            рабочего backend Peptonio.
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
                  <p className="eyebrow">Объём сигналов · 7 дней</p>
                  <div className="hero-number">
                    {number.format(totalActivity)}
                  </div>
                </div>
                <p className="hero-caption">
                  Сумма завершённых тренировок, записей питания, запусков Coach,
                  документов анализов и постов о тренировках. Это показатель
                  операционного объёма, а не оценка вовлечённости.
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
                  aria-label="Объём сигналов продукта за 14 дней"
                >
                  {trend.days.map((day) => (
                    <div
                      className="trend-column"
                      key={day.date}
                      title={`${day.date}: ${day.signals} сигналов`}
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
                  aria-label="Регистрации аккаунтов за 14 дней"
                >
                  {trend.days.map((day) => (
                    <div
                      className="trend-column"
                      key={day.date}
                      title={`${day.date}: ${day.newUsers} новых пользователей`}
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
                    Обновлено{' '}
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
                  <p className="eyebrow">Клиентские устройства</p>
                  <h2>Распределение по платформам</h2>
                </div>
                <span className="status-badge">
                  {number.format(platforms.total)} устройств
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
                Значения платформ сведены в фиксированные группы. Имена и ID
                устройств, а также строки версии приложения не входят в этот
                агрегированный экран.
              </p>
            </section>
          ) : null}

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Граница безопасности</p>
              <h2>Только для чтения по замыслу</h2>
            </div>
            <p className="muted">
              Эта консоль выводит операционные сигналы без раскрытия хэшей
              паролей и refresh-токенов, сырых документов анализов, учётных
              данных провайдеров или скрытых payload модели. Изменяющие элементы
              управления остаются отключёнными, пока не появятся постоянные
              админ-роли и семантика аудита.
            </p>
          </section>
        </>
      ) : null}
    </>
  );
}
