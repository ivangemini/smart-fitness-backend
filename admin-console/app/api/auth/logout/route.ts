import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { backendFetch } from '@/lib/backend';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_REFRESH_COOKIE,
} from '@/lib/session-cookies';

const tokenResponseSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
});

const revokeWithAccessToken = async (accessToken: string): Promise<boolean> => {
  const response = await backendFetch('/v1/auth/logout', {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}` },
  }).catch(() => null);
  return response?.ok ?? false;
};

const refreshForLogout = async (
  refreshToken: string,
): Promise<string | null> => {
  const response = await backendFetch('/v1/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  }).catch(() => null);
  if (!response?.ok) return null;

  const tokens = tokenResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  return tokens.success ? tokens.data.accessToken : null;
};

export async function POST() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ADMIN_ACCESS_COOKIE)?.value;
  const refreshToken = cookieStore.get(ADMIN_REFRESH_COOKIE)?.value;

  let serverSessionRevoked = false;

  if (accessToken) {
    serverSessionRevoked = await revokeWithAccessToken(accessToken);
  }

  if (!serverSessionRevoked && refreshToken) {
    const refreshedAccessToken = await refreshForLogout(refreshToken);
    if (refreshedAccessToken) {
      serverSessionRevoked = await revokeWithAccessToken(refreshedAccessToken);
    }
  }

  cookieStore.delete(ADMIN_ACCESS_COOKIE);
  cookieStore.delete(ADMIN_REFRESH_COOKIE);
  return NextResponse.json({ success: true, serverSessionRevoked });
}
