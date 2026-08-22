'use client';

import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';

const loginErrorMessage = (code: string | undefined): string => {
  if (code === 'ADMIN_FORBIDDEN') {
    return 'У этой учётной записи нет доступа администратора.';
  }
  if (code === 'LOGIN_RATE_LIMITED') {
    return 'Слишком много попыток входа. Попробуйте чуть позже.';
  }
  if (
    code === 'AUTH_UPSTREAM_UNAVAILABLE' ||
    code === 'AUTH_RESPONSE_INVALID' ||
    code === 'ADMIN_CHECK_UNAVAILABLE' ||
    code === 'ADMIN_RESPONSE_INVALID'
  ) {
    return 'Служба администрирования временно недоступна.';
  }
  return 'Не удалось войти с указанными учётными данными.';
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
      setError('Служба администрирования сейчас недоступна.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-shell" aria-label="Вход в Peptonio Admin">
        <div className="login-context">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              P
            </div>
            <div className="brand-copy">
              <strong>Peptonio</strong>
              <span>Админ-панель</span>
            </div>
          </div>

          <div className="login-context-copy">
            <p className="eyebrow">Закрытая операционная панель</p>
            <h1>Управление Peptonio.</h1>
            <p className="muted">
              Доступ к рабочим аккаунтам и состоянию платформы через защищённый
              серверный контур администрирования.
            </p>
          </div>

          <div className="login-security-list">
            <div className="login-security-item">
              <span className="security-dot" />
              Сессионные cookie с флагом HttpOnly
            </div>
            <div className="login-security-item">
              <span className="security-dot" />
              Серверный список разрешённых администраторов
            </div>
            <div className="login-security-item">
              <span className="security-dot" />
              Учётные данные не хранятся в браузере
            </div>
          </div>
        </div>

        <div className="login-card">
          <div>
            <p className="eyebrow">admin.peptonio.com</p>
            <h2>Вход</h2>
            <p className="muted small">
              Используйте существующую учётную запись Peptonio с правами
              администратора.
            </p>
          </div>

          <form className="form" onSubmit={submit}>
            <label className="field">
              Электронная почта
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
              Пароль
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
              {submitting ? 'Входим…' : 'Открыть консоль'}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
