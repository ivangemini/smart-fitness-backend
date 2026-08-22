'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { AdminUserDetail } from '@/lib/admin-types';
import { statusLabelRu } from '@/lib/ru-ui';

const number = new Intl.NumberFormat('ru-RU');
const formatOptionalDate = (value: string | null): string =>
  value ? new Date(value).toLocaleString('ru-RU') : '—';
const sessionBadgeClass = (
  status: 'active' | 'expired' | 'revoked',
): string => {
  if (status === 'active') return 'status-badge status-badge-live';
  if (status === 'revoked') return 'status-badge status-badge-warning';
  return 'status-badge';
};

export default function UserDetailPage() {
  const params = useParams<{ userId: string }>();
  const router = useRouter();
  const userId = params.userId;
  const [user, setUser] = useState<AdminUserDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setUser(null);
    setError(null);
    void fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      cache: 'no-store',
    })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.replace('/login');
          return null;
        }
        if (response.status === 404) {
          if (active) setError('Аккаунт не найден.');
          return null;
        }
        if (!response.ok) throw new Error('account detail request failed');
        return (await response.json()) as AdminUserDetail;
      })
      .then((payload) => {
        if (active && payload) setUser(payload);
      })
      .catch(() => {
        if (active) setError('Не удалось загрузить данные аккаунта.');
      });
    return () => {
      active = false;
    };
  }, [router, userId]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Аккаунты · Детали</p>
          <h1>{user?.displayName || user?.email || 'Аккаунт'}</h1>
          <p className="muted">
            Только для чтения: активность аккаунта, счётчики состояния продукта
            и сведения о сессиях аутентификации для диагностики поддержки.
          </p>
        </div>
        <div className="page-header-actions">
          <Link className="secondary" href="/users">
            Назад к пользователям
          </Link>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!user && !error ? (
        <div className="loading-stack" aria-label="Загрузка аккаунта">
          <div className="grid">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
          <div className="skeleton" />
        </div>
      ) : null}

      {user ? (
        <>
          <section
            className="grid metric-section"
            aria-label="Сводка активности аккаунта"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Активные сессии</span>
                <span
                  className={
                    user.activeSessions > 0
                      ? 'status-badge status-badge-live'
                      : 'status-badge'
                  }
                >
                  {user.activeSessions > 0 ? 'Есть доступ' : 'Нет'}
                </span>
              </div>
              <div className="card-value">
                {number.format(user.activeSessions)}
              </div>
              <div className="card-detail">
                Неистёкшие и неотозванные сессии
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Завершённые тренировки</span>
                <span className="card-icon">W</span>
              </div>
              <div className="card-value">
                {number.format(user.completedWorkouts)}
              </div>
              <div className="card-detail">За всё время аккаунта</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Записи питания</span>
                <span className="card-icon">N</span>
              </div>
              <div className="card-value">
                {number.format(user.foodEntries)}
              </div>
              <div className="card-detail">За всё время аккаунта</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Запуски Coach</span>
                <span className="card-icon">AI</span>
              </div>
              <div className="card-value">{number.format(user.coachRuns)}</div>
              <div className="card-detail">За всё время аккаунта</div>
            </article>
          </section>

          <section className="metric-section">
            <div className="section-heading">
              <p className="eyebrow">Данные продукта аккаунта</p>
              <span className="muted small">
                Только счётчики · без содержимого
              </span>
            </div>
            <div
              className="grid"
              aria-label="Сводка состояния продукта аккаунта"
            >
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">Документы анализов</span>
                  <span className="card-icon">L</span>
                </div>
                <div className="card-value">
                  {number.format(user.labDocuments)}
                </div>
                <div className="card-detail">Только количество документов</div>
              </article>
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">Посты соцсети</span>
                  <span className="card-icon">S</span>
                </div>
                <div className="card-value">
                  {number.format(user.socialPosts)}
                </div>
                <div className="card-detail">
                  Неудалённые посты о тренировках
                </div>
              </article>
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">
                    Пользовательские упражнения
                  </span>
                  <span className="card-icon">E</span>
                </div>
                <div className="card-value">
                  {number.format(user.customExercises)}
                </div>
                <div className="card-detail">
                  Неудалённые сохранённые записи
                </div>
              </article>
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">Тренировочные программы</span>
                  <span className="card-icon">P</span>
                </div>
                <div className="card-value">
                  {number.format(user.trainingPrograms)}
                </div>
                <div className="card-detail">
                  Неудалённые сохранённые записи
                </div>
              </article>
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">Шаблоны приёмов пищи</span>
                  <span className="card-icon">M</span>
                </div>
                <div className="card-value">
                  {number.format(user.mealTemplates)}
                </div>
                <div className="card-detail">
                  Неудалённые сохранённые записи
                </div>
              </article>
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">Библиотека питания</span>
                  <span className="card-icon">NL</span>
                </div>
                <div className="card-value">
                  {number.format(user.nutritionLibraryItems)}
                </div>
                <div className="card-detail">
                  Неудалённые сохранённые записи
                </div>
              </article>
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">Прочитанные материалы</span>
                  <span className="card-icon">KR</span>
                </div>
                <div className="card-value">
                  {number.format(user.knowledgeReadVersions)}
                </div>
                <div className="card-detail">
                  Состояния обучения по точным версиям статей
                </div>
              </article>
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">Понятые материалы</span>
                  <span className="card-icon">KU</span>
                </div>
                <div className="card-value">
                  {number.format(user.knowledgeUnderstoodVersions)}
                </div>
                <div className="card-detail">
                  Только количество · без данных викторин
                </div>
              </article>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Идентичность</p>
                <h2>Метаданные аккаунта</h2>
              </div>
              <span className="status-badge">Только чтение</span>
            </div>
            <div className="system-list">
              <div className="system-row">
                <span className="system-row-label">Email</span>
                <span className="system-row-value">{user.email}</span>
              </div>
              <div className="system-row">
                <span className="system-row-label">Отображаемое имя</span>
                <span className="system-row-value">
                  {user.displayName || '—'}
                </span>
              </div>
              <div className="system-row">
                <span className="system-row-label">ID аккаунта</span>
                <span className="system-row-value mono-value">{user.id}</span>
              </div>
              <div className="system-row">
                <span className="system-row-label">Создан</span>
                <span className="system-row-value">
                  {new Date(user.createdAt).toLocaleString('ru-RU')}
                </span>
              </div>
              <div className="system-row">
                <span className="system-row-label">Обновлён</span>
                <span className="system-row-value">
                  {new Date(user.updatedAt).toLocaleString('ru-RU')}
                </span>
              </div>
            </div>
          </section>

          <section className="panel users-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Аутентификация</p>
                <h2>Последние сессии и устройства</h2>
              </div>
              <span className="muted small">
                Последние {user.sessions.length} неудалённых сессий
              </span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Статус</th>
                    <th scope="col">Устройство</th>
                    <th scope="col">Платформа</th>
                    <th scope="col">Версия приложения</th>
                    <th scope="col">Устройство было в сети</th>
                    <th scope="col">Сессия создана</th>
                    <th scope="col">Истекает</th>
                    <th scope="col">Отозвана</th>
                  </tr>
                </thead>
                <tbody>
                  {user.sessions.map((session) => (
                    <tr key={session.id}>
                      <td>
                        <span className={sessionBadgeClass(session.status)}>
                          {statusLabelRu(session.status)}
                        </span>
                      </td>
                      <td>{session.deviceName || session.deviceId}</td>
                      <td>{session.platform || '—'}</td>
                      <td>{session.appVersion || '—'}</td>
                      <td>{formatOptionalDate(session.deviceLastSeenAt)}</td>
                      <td>
                        {new Date(session.createdAt).toLocaleString('ru-RU')}
                      </td>
                      <td>
                        {new Date(session.expiresAt).toLocaleString('ru-RU')}
                      </td>
                      <td>{formatOptionalDate(session.revokedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {user.sessions.length === 0 ? (
              <div className="empty-state">
                Для этого аккаунта нет записей сессий.
              </div>
            ) : null}
          </section>

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Граница безопасности</p>
              <h2>Чувствительное содержимое аккаунта остаётся скрытым</h2>
            </div>
            <p className="muted">
              Этот экран не показывает хэши паролей и refresh-токенов, детали
              тренировок и питания, файлы и результаты анализов, контент
              соцсети, данные Coach, тексты статей и результаты викторин,
              секреты провайдеров и элементы изменения аккаунта. Состояние
              продукта представлено только ограниченными счётчиками.
            </p>
          </section>
        </>
      ) : null}
    </>
  );
}
