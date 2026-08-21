'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import styles from './admin-shell.module.css';

const navItems = [
  { href: '/dashboard', label: 'Overview', icon: 'overview' },
  { href: '/operations', label: 'Operations', icon: 'operations' },
  { href: '/reliability', label: 'Reliability', icon: 'system' },
  { href: '/users', label: 'Users', icon: 'users' },
  { href: '/content', label: 'Content', icon: 'content' },
  { href: '/catalog', label: 'Catalog', icon: 'catalog' },
  { href: '/product', label: 'Product', icon: 'product' },
  { href: '/knowledge', label: 'Knowledge', icon: 'knowledge' },
  { href: '/ai', label: 'AI', icon: 'ai' },
  { href: '/labs', label: 'Labs', icon: 'labs' },
  { href: '/social', label: 'Social', icon: 'social' },
  { href: '/delivery-sync', label: 'Delivery', icon: 'delivery' },
  { href: '/privacy', label: 'Privacy', icon: 'privacy' },
  { href: '/security', label: 'Security', icon: 'security' },
  { href: '/system', label: 'System', icon: 'system' },
] as const;

type IconName = (typeof navItems)[number]['icon'] | 'logout';

const NavIcon = ({ name }: { name: IconName }) => {
  if (name === 'operations') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M4 5h16v14H4z" />
        <path d="M7 9h4M7 13h7M7 17h5" />
        <path d="m16 9 1.5 1.5L20 8" />
      </svg>
    );
  }

  if (name === 'users') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M16 20v-1.4a4.6 4.6 0 0 0-4.6-4.6H6.6A4.6 4.6 0 0 0 2 18.6V20" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 20v-1.4a4.6 4.6 0 0 0-3.4-4.44M16.2 3.15a4 4 0 0 1 0 7.7" />
      </svg>
    );
  }

  if (name === 'content') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z" />
        <path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20M8 7h8M8 11h6" />
      </svg>
    );
  }

  if (name === 'catalog') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <rect height="7" rx="1.5" width="7" x="3" y="3" />
        <rect height="7" rx="1.5" width="7" x="14" y="3" />
        <rect height="7" rx="1.5" width="7" x="3" y="14" />
        <rect height="7" rx="1.5" width="7" x="14" y="14" />
      </svg>
    );
  }

  if (name === 'product') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M4 19V9M10 19V5M16 19v-7M22 19H2" />
        <path d="m4 7 6-4 6 5 5-4" />
      </svg>
    );
  }

  if (name === 'knowledge') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M4 5a3 3 0 0 1 3-3h5v18H7a3 3 0 0 0-3 2V5Z" />
        <path d="M20 5a3 3 0 0 0-3-3h-5v18h5a3 3 0 0 1 3 2V5Z" />
      </svg>
    );
  }

  if (name === 'ai') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M12 3l1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2L12 3Z" />
        <path d="M18.5 13l.7 2.3 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7.7-2.3Z" />
        <path d="M6 14l.8 2.5 2.5.8-2.5.8L6 20.5l-.8-2.4-2.5-.8 2.5-.8L6 14Z" />
      </svg>
    );
  }

  if (name === 'labs') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M9 3h6M10 3v6l-5.5 9.2A1.8 1.8 0 0 0 6 21h12a1.8 1.8 0 0 0 1.5-2.8L14 9V3" />
        <path d="M7.2 15h9.6" />
      </svg>
    );
  }

  if (name === 'social') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <circle cx="8" cy="8" r="3" />
        <circle cx="17" cy="7" r="2.5" />
        <path d="M2.5 20a5.5 5.5 0 0 1 11 0M13 15.5a4.5 4.5 0 0 1 8.5 2" />
      </svg>
    );
  }

  if (name === 'delivery') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M4 5h16v11H4zM8 20h8" />
        <path d="m8 10 3 3 5-6" />
      </svg>
    );
  }

  if (name === 'privacy') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M12 3 4.5 6v5.2c0 4.8 3 8.1 7.5 9.8 4.5-1.7 7.5-5 7.5-9.8V6L12 3Z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }

  if (name === 'security') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M12 3 5 6v5c0 4.5 2.7 7.7 7 9.5 4.3-1.8 7-5 7-9.5V6l-7-3Z" />
        <rect height="6" rx="1.5" width="8" x="8" y="10" />
        <path d="M10 10V8.8a2 2 0 0 1 4 0V10" />
      </svg>
    );
  }

  if (name === 'system') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <rect height="8" rx="2" width="18" x="3" y="3" />
        <rect height="8" rx="2" width="18" x="3" y="13" />
        <path d="M7 7h.01M7 17h.01M11 7h6M11 17h6" />
      </svg>
    );
  }

  if (name === 'logout') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M10 17l5-5-5-5M15 12H3" />
        <path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" />
      </svg>
    );
  }

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <rect height="8" rx="2" width="8" x="3" y="3" />
      <rect height="8" rx="2" width="8" x="13" y="3" />
      <rect height="8" rx="2" width="8" x="3" y="13" />
      <rect height="8" rx="2" width="8" x="13" y="13" />
    </svg>
  );
};

const isActive = (pathname: string, href: string): boolean =>
  pathname === href || pathname.startsWith(`${href}/`);

export function AdminShell({
  children,
  environment,
}: {
  children: ReactNode;
  environment: 'Production' | 'Preview' | 'Local';
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  const logout = async () => {
    if (logoutPending) return;

    setLogoutPending(true);
    setLogoutError(false);
    const response = await fetch('/api/auth/logout', { method: 'POST' }).catch(
      () => null,
    );

    if (!response?.ok) {
      setLogoutPending(false);
      setLogoutError(true);
      return;
    }

    router.replace('/login');
    router.refresh();
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-main">
          <Link className="brand brand-link" href="/dashboard">
            <div className="brand-mark" aria-hidden="true">
              P
            </div>
            <div className="brand-copy">
              <strong>Peptonio</strong>
              <span>Operations</span>
            </div>
          </Link>

          <div
            className="environment-pill"
            title={`${environment} admin console`}
          >
            <span className="status-dot status-dot-live" />
            {environment}
          </div>

          <nav className="nav" aria-label="Admin navigation">
            <p className="nav-label">Workspace</p>
            {navItems.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  aria-current={active ? 'page' : undefined}
                  className={active ? 'nav-link nav-link-active' : 'nav-link'}
                  href={item.href}
                  key={item.href}
                >
                  <span className="nav-icon">
                    <NavIcon name={item.icon} />
                  </span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-security">
            <span className="security-dot" />
            Server-authorized access
          </div>
          {logoutError ? (
            <p className="error small" role="alert">
              Sign out failed. Retry.
            </p>
          ) : null}
          <button
            aria-busy={logoutPending ? 'true' : undefined}
            className="nav-link nav-button"
            disabled={logoutPending}
            onClick={logout}
            type="button"
          >
            <span className="nav-icon">
              <NavIcon name="logout" />
            </span>
            <span>{logoutPending ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      <div className="mobile-header">
        <Link className="mobile-brand" href="/dashboard">
          <span className="brand-mark brand-mark-small">P</span>
          <span>Peptonio Admin</span>
        </Link>
        <div className={styles.mobileHeaderActions}>
          <span className="mobile-environment">
            <span className="status-dot status-dot-live" />
            {environment === 'Production' ? 'Prod' : environment}
          </span>
          <button
            aria-busy={logoutPending ? 'true' : undefined}
            aria-label={logoutError ? 'Retry sign out' : 'Sign out'}
            className={styles.mobileLogoutButton}
            disabled={logoutPending}
            onClick={logout}
            title={logoutError ? 'Retry sign out' : 'Sign out'}
            type="button"
          >
            <span className="nav-icon">
              <NavIcon name="logout" />
            </span>
          </button>
        </div>
      </div>

      <main className="content">
        {logoutError ? (
          <p className={`${styles.mobileLogoutError} error`} role="alert">
            Sign out failed. Retry from the header.
          </p>
        ) : null}
        {children}
      </main>

      <nav
        className={`mobile-nav ${styles.mobileNav}`}
        aria-label="Mobile admin navigation"
      >
        {navItems.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              aria-current={active ? 'page' : undefined}
              className={
                active
                  ? 'mobile-nav-link mobile-nav-link-active'
                  : 'mobile-nav-link'
              }
              href={item.href}
              key={item.href}
            >
              <span className="nav-icon">
                <NavIcon name={item.icon} />
              </span>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
