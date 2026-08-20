import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { AdminShell } from '@/components/admin-shell';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_REFRESH_COOKIE,
} from '@/lib/session-cookies';

const getEnvironment = (): 'Production' | 'Preview' | 'Local' => {
  if (process.env.VERCEL_ENV === 'production') return 'Production';
  if (process.env.VERCEL_ENV === 'preview') return 'Preview';
  return process.env.NODE_ENV === 'production' ? 'Production' : 'Local';
};

export default async function ConsoleLayout({
  children,
}: {
  children: ReactNode;
}) {
  const cookieStore = await cookies();
  if (
    !cookieStore.has(ADMIN_ACCESS_COOKIE) &&
    !cookieStore.has(ADMIN_REFRESH_COOKIE)
  ) {
    redirect('/login');
  }

  return <AdminShell environment={getEnvironment()}>{children}</AdminShell>;
}
