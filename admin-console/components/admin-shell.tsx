'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

const navItems = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/users', label: 'Users' },
] as const;

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    router.replace('/login');
    router.refresh();
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">P</div>
          <span>Peptonio Admin</span>
        </div>
        <nav className="nav" aria-label="Admin navigation">
          {navItems.map((item) => (
            <Link
              aria-current={pathname === item.href ? 'page' : undefined}
              href={item.href}
              key={item.href}
            >
              {item.label}
            </Link>
          ))}
          <div className="nav-spacer" />
          <button onClick={logout} type="button">
            Sign out
          </button>
        </nav>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}
