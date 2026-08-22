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
  if (activity === 'active_session') return 'Active session';
  if (activity === 'has_workouts') return 'Has workouts';
  if (activity === 'no_workouts') return 'Нет тренировок';
  if (activity === 'has_coach') return 'Has Coach';
  if (activity === 'has_labs') return 'Has Labs';
  if (activity === 'has_social') return 'Has Social';
  if (activity === 'has_learning') return 'Has learning';
  return 'All accounts';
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
        if (active) setError('User data could not be loaded.');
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
          <p className="eyebrow">Account operations</p>
          <h1>Пользователи</h1>
          <p className="muted">
            Search and filter production accounts using bounded operational
            metadata. Product activity filters are evaluated server-side before
            pagination and do not expose the underlying domain payloads.
          </p>
        </div>
        <div className="page-header-actions">
          {page ? (
            <span className="status-badge">
              {page.total} {filtered ? 'matching' : 'accounts'}
            </span>
          ) : null}
        </div>
      </header>

      <section className="panel users-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Directory</p>
            <h2>Account search</h2>
          </div>
          <span className="status-badge">
            {activityLabel(activity)} ·{' '}
            {sort === 'newest' ? 'Newest first' : 'Oldest first'}
          </span>
        </div>

        <form className="search-bar" onSubmit={applySearch}>
          <input
            aria-label="Search users"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search email or display name"
            value={search}
          />
          <button className="primary" type="submit">
            Search
          </button>
          {query ? (
            <button className="secondary" onClick={clearSearch} type="button">
              Clear
            </button>
          ) : null}
          <button
            aria-pressed={sort === 'newest'}
            className={sort === 'newest' ? 'primary' : 'secondary'}
            onClick={() => changeSort('newest')}
            type="button"
          >
            Newest
          </button>
          <button
            aria-pressed={sort === 'oldest'}
            className={sort === 'oldest' ? 'primary' : 'secondary'}
            onClick={() => changeSort('oldest')}
            type="button"
          >
            Oldest
          </button>
        </form>

        <div className="search-bar" aria-label="Account activity filter">
          {(
            [
              ['all', 'All'],
              ['active_session', 'Active session'],
              ['has_workouts', 'Has workouts'],
              ['no_workouts', 'No workouts'],
              ['has_coach', 'Coach'],
              ['has_labs', 'Labs'],
              ['has_social', 'Social'],
              ['has_learning', 'Learning'],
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
                    <th scope="col">Account</th>
                    <th scope="col">Status</th>
                    <th scope="col">Account ID</th>
                    <th scope="col">Active sessions</th>
                    <th scope="col">Workouts</th>
                    <th scope="col">Последняя активная сессия</th>
                    <th scope="col">Last workout</th>
                    <th scope="col">Created</th>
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
                            ? 'Active'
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
                Нет аккаунтов, соответствующих текущему поиску и фильтру активности.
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
                Previous
              </button>
              <span className="muted small">
                {page.total === 0 ? 0 : offset + 1}–{offset + page.users.length}{' '}
                of {page.total}
              </span>
              <button
                className="secondary"
                disabled={!hasNext}
                onClick={() => setOffset((value) => value + PAGE_SIZE)}
                type="button"
              >
                Next
              </button>
            </div>
          </>
        ) : null}
      </section>

      <section className="panel boundary-panel">
        <div>
          <p className="eyebrow">Приватность</p>
          <h2>Existence checks, not domain contents</h2>
        </div>
        <p className="muted">
          Directory filters use server-side existence checks for active
          sessions, completed workouts, Coach runs, Labs documents, non-deleted
          Social posts and Knowledge learning state. Filters execute before
          pagination. The response still excludes Coach questions/answers, Labs
          files/results, Social authored content, quiz evidence, authentication
          secrets and all account-level mutation controls.
        </p>
      </section>
    </>
  );
}
