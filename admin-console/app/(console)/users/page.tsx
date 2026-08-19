'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { AdminUsersPage } from '@/lib/admin-types';

const PAGE_SIZE = 25;

const shortId = (id: string): string => `${id.slice(0, 8)}…${id.slice(-4)}`;

export default function UsersPage() {
  const router = useRouter();
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<AdminUsersPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setPage(null);
    setError(null);

    void fetch(`/api/admin/users?limit=${PAGE_SIZE}&offset=${offset}`, {
      cache: 'no-store',
    })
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
  }, [offset, router]);

  const hasPrevious = offset > 0;
  const hasNext = page ? offset + page.users.length < page.total : false;

  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">Accounts</p>
          <h1>Users</h1>
          <p className="muted">
            Read-only account directory. Sensitive authentication data is
            excluded.
          </p>
        </div>
        {page ? <span className="muted">{page.total} total</span> : null}
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!page && !error ? <p className="loading">Loading users…</p> : null}

      {page ? (
        <section className="panel">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col">Email</th>
                  <th scope="col">Account ID</th>
                  <th scope="col">Created</th>
                </tr>
              </thead>
              <tbody>
                {page.users.map((user) => (
                  <tr key={user.id}>
                    <td>{user.displayName || '—'}</td>
                    <td>{user.email}</td>
                    <td title={user.id}>{shortId(user.id)}</td>
                    <td>{new Date(user.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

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
        </section>
      ) : null}
    </>
  );
}
