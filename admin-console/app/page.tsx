import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { ADMIN_ACCESS_COOKIE } from '@/lib/session-cookies';

export default async function HomePage() {
  const cookieStore = await cookies();
  redirect(cookieStore.has(ADMIN_ACCESS_COOKIE) ? '/dashboard' : '/login');
}
