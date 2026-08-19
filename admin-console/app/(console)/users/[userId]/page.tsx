'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { AdminUserDetail } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

const formatOptionalDate = (value: string | null): string =>
  value ? new Date(value).toLocaleString() : '—';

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
        <div className="page-header-copy">
          <p className="eyebrow">Accounts · Detail</p>
          <h1>{user?.displayName || user?.email || 'Account'}</h1>
          <p className="muted">
            Read-only account activity and authentication-session visibility.
          </p>
        </div>
        <div className="page-header-actions">
          <Link className="secondary" href="/users">
            Back to users
          </Link>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!user && !error ? (
        <div className="loading-stack" aria-label="Loading account">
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
            aria-label="Account activity summary"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Active sessions</span>
                <span
                  className={
                    user.activeSessions > 0
                      ? 'status-badge status-badge-live'
                      : 'status-badge'
                  }
                >
                  {user.activeSessions > 0 ? 'Online capable' : 'None'}
                </span>
              </div>
              <div className="card-value">
                {number.format(user.activeSessions)}
              </div>
              <div className="card-detail">Unexpired, non-revoked sessions</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Completed workouts</span>
                <span className="card-icon">W</span>
              </div>
              <div className="card-value">
                {number.format(user.completedWorkouts)}
              </div>
              <div className="card-detail">Account lifetime total</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Food entries</span>
                <span className="card-icon">N</span>
              </div>
              <div className="card-value">
                {number.format(user.foodEntries)}
              </div>
              <div className="card-detail">Account lifetime total</div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Coach runs</span>
                <span className="card-icon">AI</span>
              </div>
              <div className="card-value">{number.format(user.coachRuns)}</div>
              <div className="card-detail">Account lifetime total</div>
            </article>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Identity</p>
                <h2>Account metadata</h2>
              </div>
              <span className="status-badge">Read only</span>
            </div>
            <div className="system-list">
              <div className="system-row">
                <span className="system-row-label">Email</span>
                <span className="system-row-value">{user.email}</span>
              </div>
              <div className="system-row">
                <span className="system-row-label">Display name</span>
                <span className="system-row-value">
                  {user.displayName || '—'}
                </span>
              </div>
              <div className="system-row">
                <span className="system-row-label">Account ID</span>
                <span className="system-row-value mono-value">{user.id}</span>
              </div>
              <div className="system-row">
                <span className="system-row-label">Created</span>
                <span className="system-row-value">
                  {new Date(user.createdAt).toLocaleString()}
                </span>
              </div>
              <div className="system-row">
                <span className="system-row-label">Updated</span>
                <span className="system-row-value">
                  {new Date(user.updatedAt).toLocaleString()}
                </span>
              </div>
            </div>
          </section>

          <section className="panel users-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Authentication</p>
                <h2>Recent sessions & devices</h2>
              </div>
              <span className="muted small">
                Latest {user.sessions.length} non-deleted sessions
              </span>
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
                      <td>
                        <span className={sessionBadgeClass(session.status)}>
                          {session.status}
                        </span>
                      </td>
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
              <div className="empty-state">
                No session records for this account.
              </div>
            ) : null}
          </section>

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Security boundary</p>
              <h2>Sensitive credentials remain hidden</h2>
            </div>
            <p className="muted">
              This view excludes password hashes, refresh-token hashes, raw Labs
              content, Coach request/result payloads, provider secrets and
              mutation controls. Device visibility is limited to operational
              metadata already linked to account sessions.
            </p>
          </section>
        </>
      ) : null}
    </>
  );
}
