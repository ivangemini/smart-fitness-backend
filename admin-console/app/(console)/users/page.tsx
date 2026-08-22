'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';

import type { AdminUsersActivity, AdminUsersPage } from '@/lib/admin-types';

const PAGE_SIZE = 25;
type UserSort = 'newest' | 'oldest';

const shortId = (id: string): string => `${id.slice(0, 8)}…${id.slice(-4)}`;

const formatOptionalDate = (value: string | null): string =>
  value ? new Date(value).toLocaleString('ru-RU') : '—';

const activityLabel = (activity: AdminUsersActivity): string => {
  if (activity === 'active_session') return 'Активная сессия';
  if (activity === 'has_workouts') return 'Есть тренировки';
  if (activity === 'no_workouts') return 'Нет тренировок';
  if (activity === 'has_coach') return 'Есть Coach';
  if (activity === 'has_labs') return 'Есть анализы';
  if (activity === 'has_social') return 'Есть соцсеть';
  if (activity === 'has_learning') return 'Есть обучение';
  return 'Все аккаунты';
};

export default function UsersPage() {
  const router = useRouter();
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<UserSort>('newest');
  const [activity, setActivity] = useState<AdminUsersActivity>('all');
  const [page, setPage] = useState<AdminUsersPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setPage(null);
    setError(null);

    const params = new URLSearchParams({
      activity,
      limit: String(PAGE_SIZE),
      offset: String(offset),
      sort,
    });
    if (query) params.set('query', query);

    void fetch(`/api/admin/users?${params.toString()}`, { cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.replace('/login');
          return null;
        }
        if (!response.ok) throw new Error('users request failed');
        return (await response.json()) as AdminUsersPage;
      })
      .then((payload) => {
        if (active && payload) setPage(payload);
      })
      .catch(() => {
        if (active) setError('Не удалось загрузить данные пользователей.');
      });

    return () => {
      active = false;
    };
  }, [activity, offset, query, router, sort]);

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

  const changeSort = (nextSort: UserSort) => {
    setOffset(0);
    setSort(nextSort);
  };

  const changeActivity = (nextActivity: AdminUsersActivity) => {
    setOffset(0);
    setActivity(nextActivity);
  };

  const hasPrevious = offset > 0;
  const hasNext = page ? offset + page.users.length < page.total : false;
  const filtered = query.length > 0 || activity !== 'all';

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Операции с аккаунтами</p>
          <h1>Пользователи</h1>
          <p className="muted">
            Поиск и фильтрация рабочих аккаунтов по ограниченному набору
            операционных метаданных. Фильтры активности применяются на сервере
            до пагинации и не раскрывают содержимое пользовательских данных.
          </p>
        </div>
        <div className="page-header-actions">
          {page ? (
            <span className="status-badge">
              {page.total} {filtered ? 'совпадений' : 'аккаунтов'}
            </span>
          ) : null}
        </div>
      </header>

      <section className="panel users-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Каталог аккаунтов</p>
            <h2>Поиск пользователей</h2>
          </div>
          <span className="status-badge">
            {activityLabel(activity)} ·{' '}
            {sort === 'newest' ? 'сначала новые' : 'сначала старые'}
          </span>
        </div>

        <form className="search-bar" onSubmit={applySearch}>
          <input
            aria-label="Поиск пользователей"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Поиск по почте или отображаемому имени"
            value={search}
          />
          <button className="primary" type="submit">
            Найти
          </button>
          {query ? (
            <button className="secondary" onClick={clearSearch} type="button">
              Очистить
            </button>
          ) : null}
          <button
            aria-pressed={sort === 'newest'}
            className={sort === 'newest' ? 'primary' : 'secondary'}
            onClick={() => changeSort('newest')}
            type="button"
          >
            Новые
          </button>
          <button
            aria-pressed={sort === 'oldest'}
            className={sort === 'oldest' ? 'primary' : 'secondary'}
            onClick={() => changeSort('oldest')}
            type="button"
          >
            Старые
          </button>
        </form>

        <div className="search-bar" aria-label="Фильтр активности аккаунтов">
          {(
            [
              ['all', 'Все'],
              ['active_session', 'Активная сессия'],
              ['has_workouts', 'Тренировки'],
              ['no_workouts', 'Без тренировок'],
              ['has_coach', 'Coach'],
              ['has_labs', 'Анализы'],
              ['has_social', 'Соцсеть'],
              ['has_learning', 'Обучение'],
            ] as const
          ).map(([value, label]) => (
            <button
              aria-pressed={activity === value}
              className={activity === value ? 'primary' : 'secondary'}
              key={value}
              onClick={() => changeActivity(value)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>

        {error ? <p className="error">{error}</p> : null}
        {!page && !error ? (
          <div className="loading-stack" aria-label="Загрузка пользователей">
            <div className="skeleton" />
          </div>
        ) : null}

        {page ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Аккаунт</th>
                    <th scope="col">Статус</th>
                    <th scope="col">ID аккаунта</th>
                    <th scope="col">Активные сессии</th>
                    <th scope="col">Тренировки</th>
                    <th scope="col">Последняя сессия</th>
                    <th scope="col">Последняя тренировка</th>
                    <th scope="col">Создан</th>
                  </tr>
                </thead>
                <tbody>
                  {page.users.map((user) => (
                    <tr key={user.id}>
                      <td className="table-link-cell">
                        <Link
                          className="account-primary account-link"
                          href={`/users/${user.id}`}
                        >
                          <strong>{user.displayName || user.email}</strong>
                          <span>{user.email}</span>
                        </Link>
                      </td>
                      <td>
                        <span
                          className={
                            user.activeSessions > 0
                              ? 'status-badge status-badge-live'
                              : 'status-badge'
                          }
                        >
                          <span
                            className={
                              user.activeSessions > 0
                                ? 'status-dot status-dot-live'
                                : 'status-dot'
                            }
                          />
                          {user.activeSessions > 0
                            ? 'Активен'
                            : 'Нет активной сессии'}
                        </span>
                      </td>
                      <td title={user.id}>{shortId(user.id)}</td>
                      <td>{user.activeSessions}</td>
                      <td>{user.completedWorkouts}</td>
                      <td>{formatOptionalDate(user.lastSessionAt)}</td>
                      <td>{formatOptionalDate(user.lastWorkoutAt)}</td>
                      <td>
                        {new Date(user.createdAt).toLocaleString('ru-RU')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {page.users.length === 0 ? (
              <div className="empty-state">
                Нет аккаунтов, соответствующих текущему поиску и фильтру
                активности.
              </div>
            ) : null}

            <div className="pagination">
              <button
                className="secondary"
                disabled={!hasPrevious}
                onClick={() =>
                  setOffset((value) => Math.max(0, value - PAGE_SIZE))
                }
                type="button"
              >
                Назад
              </button>
              <span className="muted small">
                {page.total === 0 ? 0 : offset + 1}–{offset + page.users.length}{' '}
                из {page.total}
              </span>
              <button
                className="secondary"
                disabled={!hasNext}
                onClick={() => setOffset((value) => value + PAGE_SIZE)}
                type="button"
              >
                Далее
              </button>
            </div>
          </>
        ) : null}
      </section>

      <section className="panel boundary-panel">
        <div>
          <p className="eyebrow">Конфиденциальность</p>
          <h2>Проверка наличия данных без раскрытия содержимого</h2>
        </div>
        <p className="muted">
          Фильтры каталога используют серверные проверки наличия активных
          сессий, завершённых тренировок, запусков Coach, документов анализов,
          неудалённых публикаций соцсети и состояния обучения. Фильтрация
          выполняется до пагинации. Ответ по-прежнему не содержит вопросы и
          ответы Coach, файлы и результаты анализов, пользовательский контент
          соцсети, данные викторин, секреты аутентификации и элементы управления
          аккаунтом.
        </p>
      </section>
    </>
  );
}
