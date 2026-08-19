'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';

import type { AdminUsersPage } from '@/lib/admin-types';

const PAGE_SIZE = 25;

const shortId = (id: string): string => `${id.slice(0, 8)}…${id.slice(-4)}`;

const formatOptionalDate = (value: string | null): string =>
  value ? new Date(value).toLocaleString() : '—';

export default function UsersPage() {
  const router = useRouter();
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<AdminUsersPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setPage(null);
    setError(null);

    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(offset),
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
  }, [offset, query, router]);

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

  const hasPrevious = offset > 0;
  const hasNext = page ? offset + page.users.length < page.total : false;

  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">Accounts</p>
          <h1>Users</h1>
          <p className="muted">
            Searchable read-only account directory with bounded activity metadata.
          </p>
        </div>
        {page ? <span className="muted">{page.total} matching</span> : null}
      </header>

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
      </form>

      {error ? <p className="error">{error}</p> : null}
      {!page && !error ? <p className="loading">Loading users…</p> : null}

      {page ? (
        <section className="panel users-panel">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col">Email</th>
                  <th scope="col">Account ID</th>
                  <th scope="col">Active sessions</th>
                  <th scope="col">Workouts</th>
                  <th scope="col">Latest active session</th>
                  <th scope="col">Last workout</th>
                  <th scope="col">Created</th>
                </tr>
              </thead>
              <tbody>
                {page.users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <Link href={`/users/${user.id}`}>{user.displayName || 'View account'}</Link>
                    </td>
                    <td className="strong-cell">
                      <Link href={`/users/${user.id}`}>{user.email}</Link>
                    </td>
                    <td title={user.id}>{shortId(user.id)}</td>
                    <td>{user.activeSessions}</td>
                    <td>{user.completedWorkouts}</td>
                    <td>{formatOptionalDate(user.lastSessionAt)}</td>
                    <td>{formatOptionalDate(user.lastWorkoutAt)}</td>
                    <td>{new Date(user.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {page.users.length === 0 ? (
            <div className="empty-state">
              No accounts matched {page.query ? `“${page.query}”` : 'this page'}.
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
            <span className="muted">
              {page.total === 0 ? 0 : offset + 1}–{offset + page.users.length} of{' '}
              {page.total}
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
        </section>
      ) : null}
    </>
  );
}