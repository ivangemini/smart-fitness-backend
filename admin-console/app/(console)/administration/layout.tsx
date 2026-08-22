import Link from 'next/link';
import type { ReactNode } from 'react';

const administrationLinks = [
  { href: '/administration', label: 'Управление' },
  { href: '/administration/users', label: 'Пользователи' },
  { href: '/administration/moderation', label: 'Модерация' },
  { href: '/administration/delivery-sync', label: 'Доставка и синхронизация' },
  { href: '/administration/privacy', label: 'Приватность' },
  { href: '/administration/knowledge', label: 'Знания' },
  { href: '/administration/audit', label: 'Аудит' },
] as const;

export default function AdministrationLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <>
      <nav className="filter-bar" aria-label="Разделы администрирования">
        {administrationLinks.map((item) => (
          <Link className="secondary" href={item.href} key={item.href}>
            {item.label}
          </Link>
        ))}
      </nav>
      {children}
    </>
  );
}
