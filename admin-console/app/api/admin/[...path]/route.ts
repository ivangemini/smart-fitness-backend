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

type RefreshAttempt =
  | {
      status: 'success';
      tokens: z.infer<typeof tokenResponseSchema>;
    }
  | { status: 'unauthorized' }
  | { status: 'unavailable' };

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

const fetchAdmin = (target: string, accessToken: string) =>
  backendFetch(target, {
    headers: { authorization: `Bearer ${accessToken}` },
  }).catch(() => null);

const refreshAdminSession = async (
  refreshToken: string,
): Promise<RefreshAttempt> => {
  const refreshResponse = await backendFetch('/v1/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  }).catch(() => null);

  if (!refreshResponse) {
    return { status: 'unavailable' };
  }

  if (refreshResponse.status === 401 || refreshResponse.status === 403) {
    return { status: 'unauthorized' };
  }

  if (!refreshResponse.ok) {
    return { status: 'unavailable' };
  }

  const refreshed = tokenResponseSchema.safeParse(
    await refreshResponse.json().catch(() => null),
  );
  return refreshed.success
    ? { status: 'success', tokens: refreshed.data }
    : { status: 'unavailable' };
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

  let response = accessToken ? await fetchAdmin(target, accessToken) : null;

  if (accessToken && !response) {
    return NextResponse.json(
      { error: 'ADMIN_UPSTREAM_UNAVAILABLE' },
      { status: 502 },
    );
  }

  if (!accessToken || response?.status === 401) {
    if (!refreshToken) {
      cookieStore.delete(ADMIN_ACCESS_COOKIE);
      cookieStore.delete(ADMIN_REFRESH_COOKIE);
      return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 });
    }

    const refreshAttempt = await refreshAdminSession(refreshToken);
    if (refreshAttempt.status === 'unauthorized') {
      cookieStore.delete(ADMIN_ACCESS_COOKIE);
      cookieStore.delete(ADMIN_REFRESH_COOKIE);
      return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 });
    }

    if (refreshAttempt.status === 'unavailable') {
      return NextResponse.json(
        { error: 'AUTH_UPSTREAM_UNAVAILABLE' },
        { status: 502 },
      );
    }

    cookieStore.set(
      ADMIN_ACCESS_COOKIE,
      refreshAttempt.tokens.accessToken,
      accessCookieOptions(),
    );
    cookieStore.set(
      ADMIN_REFRESH_COOKIE,
      refreshAttempt.tokens.refreshToken,
      refreshCookieOptions(),
    );

    response = await fetchAdmin(target, refreshAttempt.tokens.accessToken);
    if (!response) {
      return NextResponse.json(
        { error: 'ADMIN_UPSTREAM_UNAVAILABLE' },
        { status: 502 },
      );
    }
  }

  if (!response) {
    return NextResponse.json(
      { error: 'ADMIN_UPSTREAM_UNAVAILABLE' },
      { status: 502 },
    );
  }

  if (response.status === 401 || response.status === 403) {
    cookieStore.delete(ADMIN_ACCESS_COOKIE);
    cookieStore.delete(ADMIN_REFRESH_COOKIE);
  }

  return copyResponse(response);
}
