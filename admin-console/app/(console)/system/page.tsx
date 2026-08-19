'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

type SystemHealth = {
  status: 'healthy' | 'unavailable';
  httpStatus: number | null;
  latencyMs: number;
  checkedAt: string;
  deploymentEnvironment: string;
  deploymentCommit: string | null;
  deploymentRef: string | null;
};

type AdminSession = {
  schemaVersion: 1;
  admin: {
    id: string;
    email: string;
    displayName: string | null;
    role: 'admin';
  };
};

type AdminCapabilities = {
  schemaVersion: 1;
  generatedAt: string;
  capabilities: {
    adminConsoleEnabled: boolean;
    foodCacheEnabled: boolean;
    coachModelEnabled: boolean;
    labInterpretationEnabled: boolean;
    socialModerationEnforced: boolean;
    dataExportDeliveryEnabled: boolean;
  };
};

const shortCommit = (value: string | null | undefined): string =>
  value ? value.slice(0, 10) : '—';

function CapabilityStatus({ enabled }: { enabled: boolean | undefined }) {
  if (enabled === undefined) {
    return (
      <span className="status-badge status-badge-warning">
        <span className="status-dot" />
        Unavailable
      </span>
    );
  }

  return (
    <span
      className={enabled ? 'status-badge status-badge-live' : 'status-badge'}
    >
      <span className={enabled ? 'status-dot status-dot-live' : 'status-dot'} />
      {enabled ? 'Enabled' : 'Disabled'}
    </span>
  );
}

export default function SystemPage() {
  const router = useRouter();
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [session, setSession] = useState<AdminSession | null>(null);
  const [capabilities, setCapabilities] = useState<AdminCapabilities | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const [healthResult, sessionResult] = await Promise.allSettled([
        fetch('/api/system/health', { cache: 'no-store' }),
        fetch('/api/admin/session', { cache: 'no-store' }),
      ]);

      if (
        sessionResult.status === 'fulfilled' &&
        (sessionResult.value.status === 401 ||
          sessionResult.value.status === 403)
      ) {
        router.replace('/login');
        return;
      }

      let nextHealth: SystemHealth | null = null;
      let nextSession: AdminSession | null = null;
      let nextCapabilities: AdminCapabilities | null = null;

      if (healthResult.status === 'fulfilled' && healthResult.value.ok) {
        try {
          nextHealth = (await healthResult.value.json()) as SystemHealth;
        } catch {
          nextHealth = null;
        }
      }

      if (sessionResult.status === 'fulfilled' && sessionResult.value.ok) {
        try {
          nextSession = (await sessionResult.value.json()) as AdminSession;
        } catch {
          nextSession = null;
        }
      }

      const capabilitiesResult = await fetch('/api/admin/capabilities', {
        cache: 'no-store',
      }).catch(() => null);

      if (
        capabilitiesResult &&
        (capabilitiesResult.status === 401 || capabilitiesResult.status === 403)
      ) {
        router.replace('/login');
        return;
      }

      if (capabilitiesResult?.ok) {
        try {
          nextCapabilities =
            (await capabilitiesResult.json()) as AdminCapabilities;
        } catch {
          nextCapabilities = null;
        }
      }

      setHealth(nextHealth);
      setSession(nextSession);
      setCapabilities(nextCapabilities);

      const unavailable: string[] = [];
      if (!nextHealth) unavailable.push('backend/deployment probe');
      if (!nextSession) unavailable.push('admin session');
      if (!nextCapabilities) unavailable.push('runtime capabilities');
      if (unavailable.length > 0) {
        setError(
          `Partial system status: ${unavailable.join(' and ')} unavailable. Independent checks remain visible.`,
        );
      }
    } catch {
      setHealth(null);
      setSession(null);
      setCapabilities(null);
      setError('System status could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const backendStatus = health
    ? health.status === 'healthy'
      ? 'Healthy'
      : 'Unavailable'
    : loading
      ? 'Checking'
      : 'Unavailable';
  const adminStatus = session
    ? 'Authorized'
    : loading
      ? 'Checking'
      : 'Unavailable';

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Platform</p>
          <h1>System status</h1>
          <p className="muted">
            Read-only connectivity, deployment identity, runtime capability and
            authorization checks for the Peptonio operations console.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
            type="button"
          >
            {loading ? 'Checking…' : 'Refresh status'}
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}

      <section className="system-grid" aria-label="System status summary">
        <article className="card system-card">
          <div className="system-card-header">
            <span className="card-label">Backend API</span>
            <span
              className={
                health?.status === 'healthy'
                  ? 'status-badge status-badge-live'
                  : 'status-badge status-badge-warning'
              }
            >
              <span
                className={
                  health?.status === 'healthy'
                    ? 'status-dot status-dot-live'
                    : 'status-dot'
                }
              />
              {backendStatus}
            </span>
          </div>
          <div className="system-value">
            {health?.httpStatus ? `HTTP ${health.httpStatus}` : '—'}
          </div>
          <p className="system-detail">
            {health
              ? `${health.latencyMs} ms server-side probe`
              : loading
                ? 'Awaiting probe'
                : 'Probe unavailable'}
          </p>
        </article>

        <article className="card system-card">
          <div className="system-card-header">
            <span className="card-label">Admin boundary</span>
            <span
              className={
                session
                  ? 'status-badge status-badge-live'
                  : 'status-badge status-badge-warning'
              }
            >
              <span
                className={
                  session ? 'status-dot status-dot-live' : 'status-dot'
                }
              />
              {adminStatus}
            </span>
          </div>
          <div className="system-value">{session?.admin.role ?? '—'}</div>
          <p className="system-detail">
            Server validates the current account on every admin API request.
          </p>
        </article>

        <article className="card system-card">
          <div className="system-card-header">
            <span className="card-label">Deployment</span>
            <span className="status-badge">Vercel</span>
          </div>
          <div className="system-value">
            {health?.deploymentEnvironment ??
              (loading ? 'Checking' : 'Unavailable')}
          </div>
          <p className="system-detail">
            {health?.deploymentRef ||
              (loading ? 'Awaiting ref' : 'Unknown ref')}{' '}
            · {shortCommit(health?.deploymentCommit)}
          </p>
        </article>
      </section>

      <section className="operations-split">
        <article className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Connection details</p>
              <h2>Current admin session</h2>
            </div>
          </div>
          <div className="system-list">
            <div className="system-row">
              <span className="system-row-label">Administrator</span>
              <span className="system-row-value">
                {session?.admin.displayName || session?.admin.email || '—'}
              </span>
            </div>
            <div className="system-row">
              <span className="system-row-label">Admin email</span>
              <span className="system-row-value">
                {session?.admin.email ?? '—'}
              </span>
            </div>
            <div className="system-row">
              <span className="system-row-label">Authorization role</span>
              <span className="system-row-value">
                {session?.admin.role ?? '—'}
              </span>
            </div>
          </div>
        </article>

        <article className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Deployment identity</p>
              <h2>Current web build</h2>
            </div>
          </div>
          <div className="system-list">
            <div className="system-row">
              <span className="system-row-label">Environment</span>
              <span className="system-row-value">
                {health?.deploymentEnvironment ?? '—'}
              </span>
            </div>
            <div className="system-row">
              <span className="system-row-label">Git ref</span>
              <span className="system-row-value">
                {health?.deploymentRef ?? '—'}
              </span>
            </div>
            <div className="system-row">
              <span className="system-row-label">Git commit</span>
              <span className="system-row-value mono-value">
                {health?.deploymentCommit ?? '—'}
              </span>
            </div>
          </div>
        </article>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Runtime</p>
            <h2>Runtime capabilities</h2>
          </div>
          <span className="status-badge">
            {capabilities
              ? `Checked ${new Date(capabilities.generatedAt).toLocaleTimeString()}`
              : loading
                ? 'Checking'
                : 'Unavailable'}
          </span>
        </div>
        <div className="system-list">
          <div className="system-row">
            <span className="system-row-label">Admin console</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.adminConsoleEnabled}
            />
          </div>
          <div className="system-row">
            <span className="system-row-label">Food cache</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.foodCacheEnabled}
            />
          </div>
          <div className="system-row">
            <span className="system-row-label">Coach model</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.coachModelEnabled}
            />
          </div>
          <div className="system-row">
            <span className="system-row-label">Labs interpretation</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.labInterpretationEnabled}
            />
          </div>
          <div className="system-row">
            <span className="system-row-label">Social moderation</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.socialModerationEnforced}
            />
          </div>
          <div className="system-row">
            <span className="system-row-label">Data export delivery</span>
            <CapabilityStatus
              enabled={capabilities?.capabilities.dataExportDeliveryEnabled}
            />
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">API probe</p>
            <h2>Latest backend check</h2>
          </div>
        </div>
        <div className="system-list">
          <div className="system-row">
            <span className="system-row-label">Last API check</span>
            <span className="system-row-value">
              {health ? new Date(health.checkedAt).toLocaleString() : '—'}
            </span>
          </div>
          <div className="system-row">
            <span className="system-row-label">Backend response</span>
            <span className="system-row-value">
              {health?.httpStatus ? `HTTP ${health.httpStatus}` : 'No response'}
            </span>
          </div>
          <div className="system-row">
            <span className="system-row-label">Server-side latency</span>
            <span className="system-row-value">
              {health ? `${health.latencyMs} ms` : '—'}
            </span>
          </div>
        </div>
      </section>

      <section className="panel boundary-panel">
        <div>
          <p className="eyebrow">Security</p>
          <h2>Operational identity and boolean gates only</h2>
        </div>
        <p className="muted">
          This page exposes health, deployment mode, public Git build identity,
          current authorized admin identity and selected runtime capability
          booleans. It does not return raw environment values, allowlists, model
          identifiers, provider URLs, tokens, credentials, database connection
          strings or provider secrets.
        </p>
      </section>
    </>
  );
}
