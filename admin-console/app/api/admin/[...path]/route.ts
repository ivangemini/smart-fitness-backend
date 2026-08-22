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

const backendErrorSchema = z.object({
  error: z.object({
    code: z.string(),
  }),
});

type RefreshAttempt =
  | {
      status: 'success';
      tokens: z.infer<typeof tokenResponseSchema>;
    }
  | { status: 'unauthorized' }
  | { status: 'unavailable' };

type AdminRequestMethod = 'GET' | 'POST' | 'PUT';
type AdminRouteContext = { params: Promise<{ path: string[] }> };

const SAFE_ADMIN_SEGMENT = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/u;

const safeAdminPath = (segments: string[]): string | null => {
  if (
    segments.length === 0 ||
    segments.some((segment) => !SAFE_ADMIN_SEGMENT.test(segment))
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

const fetchAdmin = (
  target: string,
  accessToken: string,
  method: AdminRequestMethod,
  body?: string,
) =>
  backendFetch(target, {
    method,
    headers: { authorization: `Bearer ${accessToken}` },
    ...(body === undefined ? {} : { body }),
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

const shouldClearAdminSession = async (
  response: Response,
): Promise<boolean> => {
  if (response.status === 401) return true;
  if (response.status !== 403) return false;

  const parsed = backendErrorSchema.safeParse(
    await response
      .clone()
      .json()
      .catch(() => null),
  );
  if (!parsed.success) return false;

  return (
    parsed.data.error.code === 'ADMIN_FORBIDDEN' ||
    parsed.data.error.code === 'AUTH_ACCOUNT_SUSPENDED'
  );
};

const proxyAdminRequest = async (
  request: Request,
  context: AdminRouteContext,
  method: AdminRequestMethod,
) => {
  const { path: segments } = await context.params;
  const backendPath = safeAdminPath(segments);
  if (!backendPath) {
    return NextResponse.json({ error: 'INVALID_ADMIN_PATH' }, { status: 400 });
  }

  const incomingUrl = new URL(request.url);
  const query = incomingUrl.searchParams.toString();
  const target = `${backendPath}${query ? `?${query}` : ''}`;
  const requestBody = method === 'GET' ? undefined : await request.text();
  const body = requestBody ? requestBody : undefined;
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ADMIN_ACCESS_COOKIE)?.value;
  const refreshToken = cookieStore.get(ADMIN_REFRESH_COOKIE)?.value;

  let response = accessToken
    ? await fetchAdmin(target, accessToken, method, body)
    : null;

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

    response = await fetchAdmin(
      target,
      refreshAttempt.tokens.accessToken,
      method,
      body,
    );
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

  if (await shouldClearAdminSession(response)) {
    cookieStore.delete(ADMIN_ACCESS_COOKIE);
    cookieStore.delete(ADMIN_REFRESH_COOKIE);
  }

  return copyResponse(response);
};

export async function GET(request: Request, context: AdminRouteContext) {
  return proxyAdminRequest(request, context, 'GET');
}

export async function POST(request: Request, context: AdminRouteContext) {
  return proxyAdminRequest(request, context, 'POST');
}

export async function PUT(request: Request, context: AdminRouteContext) {
  return proxyAdminRequest(request, context, 'PUT');
}
