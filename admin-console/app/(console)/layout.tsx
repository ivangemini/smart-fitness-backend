import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { AdminShell } from '@/components/admin-shell';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_REFRESH_COOKIE,
} from '@/lib/session-cookies';

export default async function ConsoleLayout({
  children,
}: {
  children: ReactNode;
}) {
  const cookieStore = await cookies();
  if (
    !cookieStore.has(ADMIN_ACCESS_COOKIE) ||
    !cookieStore.has(ADMIN_REFRESH_COOKIE)
  ) {
    redirect('/login');
  }

  return <AdminShell>{children}</AdminShell>;
}
