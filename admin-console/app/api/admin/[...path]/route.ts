import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { backendFetch } from '@/lib/backend';
import {
  accessCookieOptions,
  ADMIN_ACCESS_COOKIE,
  ADMIN_REFRESH_COOKIE,
  refreshCookieOptions,
} from '@/lib/session-cookies';

const tokenResponseSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
});

const safeAdminPath = (segments: string[]): string | null => {
  if (
    segments.length === 0 ||
    segments.some((segment) => !/^[a-z0-9-]+$/u.test(segment))
  ) {
    return null;
  }
  return `/v1/admin/${segments.join('/')}`;
};

const copyResponse = async (response: Response) => {
  const contentType =
    response.headers.get('content-type') ?? 'application/json';
  return new NextResponse(await response.text(), {
    status: response.status,
    headers: {
      'content-type': contentType,
      'cache-control': 'no-store',
    },
  });
};

export async function GET(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await context.params;
  const backendPath = safeAdminPath(segments);
  if (!backendPath) {
    return NextResponse.json({ error: 'INVALID_ADMIN_PATH' }, { status: 400 });
  }

  const incomingUrl = new URL(request.url);
  const query = incomingUrl.searchParams.toString();
  const target = `${backendPath}${query ? `?${query}` : ''}`;
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ADMIN_ACCESS_COOKIE)?.value;
  const refreshToken = cookieStore.get(ADMIN_REFRESH_COOKIE)?.value;

  if (!accessToken || !refreshToken) {
    return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 });
  }

  let response = await backendFetch(target, {
    headers: { authorization: `Bearer ${accessToken}` },
  });

  if (response.status === 401) {
    const refreshResponse = await backendFetch('/v1/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });
    const refreshed = refreshResponse.ok
      ? tokenResponseSchema.safeParse(await refreshResponse.json())
      : null;

    if (!refreshed?.success) {
      cookieStore.delete(ADMIN_ACCESS_COOKIE);
      cookieStore.delete(ADMIN_REFRESH_COOKIE);
      return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 });
    }

    cookieStore.set(
      ADMIN_ACCESS_COOKIE,
      refreshed.data.accessToken,
      accessCookieOptions(),
    );
    cookieStore.set(
      ADMIN_REFRESH_COOKIE,
      refreshed.data.refreshToken,
      refreshCookieOptions(),
    );
    response = await backendFetch(target, {
      headers: { authorization: `Bearer ${refreshed.data.accessToken}` },
    });
  }

  if (response.status === 403) {
    cookieStore.delete(ADMIN_ACCESS_COOKIE);
    cookieStore.delete(ADMIN_REFRESH_COOKIE);
  }

  return copyResponse(response);
}
