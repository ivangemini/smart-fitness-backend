'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { AdminUserDetail } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

const formatOptionalDate = (value: string | null): string =>
  value ? new Date(value).toLocaleString() : '—';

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

    void fetch(`/api/admin/users/${encodeURIComponent(userId)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.replace('/login');
          return null;
        }
        if (response.status === 404) {
          if (active) setError('Account was not found.');
          return null;
        }
        if (!response.ok) throw new Error('account detail request failed');
        return (await response.json()) as AdminUserDetail;
      })
      .then((payload) => {
        if (active && payload) setUser(payload);
      })
      .catch(() => {
        if (active) setError('Account data could not be loaded.');
      });

    return () => {
      active = false;
    };
  }, [router, userId]);

  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">Accounts · Detail</p>
          <h1>{user?.displayName || user?.email || 'Account'}</h1>
          <p className="muted">
            Read-only account activity and authentication-session visibility.
          </p>
        </div>
        <Link className="secondary" href="/users">
          Back to users
        </Link>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!user && !error ? <p className="loading">Loading account…</p> : null}

      {user ? (
        <>
          <section className="metric-section">
            <div className="grid" aria-label="Account activity summary">
              <article className="card">
                <div className="card-label">Active sessions</div>
                <div className="card-value">{number.format(user.activeSessions)}</div>
              </article>
              <article className="card">
                <div className="card-label">Completed workouts</div>
                <div className="card-value">{number.format(user.completedWorkouts)}</div>
              </article>
              <article className="card">
                <div className="card-label">Food entries</div>
                <div className="card-value">{number.format(user.foodEntries)}</div>
              </article>
              <article className="card">
                <div className="card-label">Coach runs</div>
                <div className="card-value">{number.format(user.coachRuns)}</div>
              </article>
            </div>
          </section>

          <section className="panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Identity</p>
                <h2>Account metadata</h2>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <tbody>
                  <tr><th scope="row">Email</th><td>{user.email}</td></tr>
                  <tr><th scope="row">Display name</th><td>{user.displayName || '—'}</td></tr>
                  <tr><th scope="row">Account ID</th><td>{user.id}</td></tr>
                  <tr><th scope="row">Created</th><td>{new Date(user.createdAt).toLocaleString()}</td></tr>
                  <tr><th scope="row">Updated</th><td>{new Date(user.updatedAt).toLocaleString()}</td></tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel users-panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Authentication</p>
                <h2>Recent sessions</h2>
              </div>
              <span className="muted">Latest {user.sessions.length} non-deleted sessions</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Status</th>
                    <th scope="col">Device</th>
                    <th scope="col">Platform</th>
                    <th scope="col">App version</th>
                    <th scope="col">Device last seen</th>
                    <th scope="col">Session created</th>
                    <th scope="col">Expires</th>
                    <th scope="col">Revoked</th>
                  </tr>
                </thead>
                <tbody>
                  {user.sessions.map((session) => (
                    <tr key={session.id}>
                      <td className="strong-cell">{session.status}</td>
                      <td>{session.deviceName || session.deviceId}</td>
                      <td>{session.platform || '—'}</td>
                      <td>{session.appVersion || '—'}</td>
                      <td>{formatOptionalDate(session.deviceLastSeenAt)}</td>
                      <td>{new Date(session.createdAt).toLocaleString()}</td>
                      <td>{new Date(session.expiresAt).toLocaleString()}</td>
                      <td>{formatOptionalDate(session.revokedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {user.sessions.length === 0 ? (
              <div className="empty-state">No session records for this account.</div>
            ) : null}
          </section>

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Security boundary</p>
              <h2>Sensitive credentials remain hidden</h2>
            </div>
            <p className="muted">
              This view intentionally excludes password hashes, refresh-token hashes,
              raw Labs content, provider secrets and mutation controls.
            </p>
          </section>
        </>
      ) : null}
    </>
  );
}