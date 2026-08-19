'use client';

import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';

const loginErrorMessage = (code: string | undefined): string => {
  if (code === 'ADMIN_FORBIDDEN') {
    return 'This account does not have admin access.';
  }
  if (code === 'LOGIN_RATE_LIMITED') {
    return 'Too many sign-in attempts. Try again shortly.';
  }
  if (
    code === 'AUTH_UPSTREAM_UNAVAILABLE' ||
    code === 'AUTH_RESPONSE_INVALID' ||
    code === 'ADMIN_CHECK_UNAVAILABLE' ||
    code === 'ADMIN_RESPONSE_INVALID'
  ) {
    return 'The admin authentication service is temporarily unavailable.';
  }
  return 'Unable to sign in with these credentials.';
};

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setError(loginErrorMessage(payload?.error));
        return;
      }

      router.replace('/dashboard');
      router.refresh();
    } catch {
      setError('The admin service is currently unreachable.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-shell" aria-label="Peptonio admin sign in">
        <div className="login-context">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              P
            </div>
            <div className="brand-copy">
              <strong>Peptonio</strong>
              <span>Operations</span>
            </div>
          </div>

          <div className="login-context-copy">
            <p className="eyebrow">Private operations console</p>
            <h1>Control room for Peptonio.</h1>
            <p className="muted">
              Production visibility for accounts and platform health behind a
              server-authorized admin boundary.
            </p>
          </div>

          <div className="login-security-list">
            <div className="login-security-item">
              <span className="security-dot" />
              HttpOnly session cookies
            </div>
            <div className="login-security-item">
              <span className="security-dot" />
              Server-side admin allowlist
            </div>
            <div className="login-security-item">
              <span className="security-dot" />
              No credentials stored in browser storage
            </div>
          </div>
        </div>

        <div className="login-card">
          <div>
            <p className="eyebrow">admin.peptonio.com</p>
            <h2>Sign in</h2>
            <p className="muted small">
              Use an existing Peptonio account authorized for administration.
            </p>
          </div>

          <form className="form" onSubmit={submit}>
            <label className="field">
              Email
              <input
                autoComplete="username"
                inputMode="email"
                name="email"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="admin@example.com"
                required
                type="email"
                value={email}
              />
            </label>
            <label className="field">
              Password
              <input
                autoComplete="current-password"
                name="password"
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••••••"
                required
                type="password"
                value={password}
              />
            </label>
            {error ? <p className="error">{error}</p> : null}
            <button className="primary" disabled={submitting} type="submit">
              {submitting ? 'Signing in…' : 'Continue to console'}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
