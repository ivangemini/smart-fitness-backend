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

const deploymentIdentity = () => ({
  deploymentEnvironment:
    process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'unknown',
  deploymentCommit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
  deploymentRef: process.env.VERCEL_GIT_COMMIT_REF ?? null,
});

const jsonError = (error: string, status: number) =>
  NextResponse.json(
    { error },
    { status, headers: { 'cache-control': 'no-store' } },
  );

const validateAdminAccess = (accessToken: string) =>
  backendFetch('/v1/admin/session', {
    headers: { authorization: `Bearer ${accessToken}` },
  }).catch(() => null);

const refreshAdminAccess = async (
  refreshToken: string,
): Promise<RefreshAttempt> => {
  const response = await backendFetch('/v1/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  }).catch(() => null);

  if (!response) return { status: 'unavailable' };
  if (response.status === 401 || response.status === 403) {
    return { status: 'unauthorized' };
  }
  if (!response.ok) return { status: 'unavailable' };

  const tokens = tokenResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  return tokens.success
    ? { status: 'success', tokens: tokens.data }
    : { status: 'unavailable' };
};

export async function GET() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ADMIN_ACCESS_COOKIE)?.value;
  const refreshToken = cookieStore.get(ADMIN_REFRESH_COOKIE)?.value;

  let adminResponse = accessToken
    ? await validateAdminAccess(accessToken)
    : null;

  if (accessToken && !adminResponse) {
    return jsonError('ADMIN_UPSTREAM_UNAVAILABLE', 502);
  }

  if (!accessToken || adminResponse?.status === 401) {
    if (!refreshToken) {
      cookieStore.delete(ADMIN_ACCESS_COOKIE);
      cookieStore.delete(ADMIN_REFRESH_COOKIE);
      return jsonError('AUTH_REQUIRED', 401);
    }

    const refreshAttempt = await refreshAdminAccess(refreshToken);
    if (refreshAttempt.status === 'unauthorized') {
      cookieStore.delete(ADMIN_ACCESS_COOKIE);
      cookieStore.delete(ADMIN_REFRESH_COOKIE);
      return jsonError('AUTH_REQUIRED', 401);
    }
    if (refreshAttempt.status === 'unavailable') {
      return jsonError('AUTH_UPSTREAM_UNAVAILABLE', 502);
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

    adminResponse = await validateAdminAccess(refreshAttempt.tokens.accessToken);
    if (!adminResponse) {
      return jsonError('ADMIN_UPSTREAM_UNAVAILABLE', 502);
    }
  }

  if (!adminResponse) {
    return jsonError('AUTH_REQUIRED', 401);
  }

  if (adminResponse.status === 401 || adminResponse.status === 403) {
    cookieStore.delete(ADMIN_ACCESS_COOKIE);
    cookieStore.delete(ADMIN_REFRESH_COOKIE);
    return jsonError(
      adminResponse.status === 403 ? 'ADMIN_FORBIDDEN' : 'AUTH_REQUIRED',
      adminResponse.status,
    );
  }

  if (!adminResponse.ok) {
    return jsonError('ADMIN_UPSTREAM_UNAVAILABLE', 502);
  }

  const checkedAt = new Date().toISOString();
  const startedAt = Date.now();

  try {
    const response = await backendFetch('/health');
    return NextResponse.json(
      {
        status: response.ok ? ('healthy' as const) : ('unavailable' as const),
        httpStatus: response.status,
        latencyMs: Date.now() - startedAt,
        checkedAt,
        ...deploymentIdentity(),
      },
      {
        status: 200,
        headers: { 'cache-control': 'no-store' },
      },
    );
  } catch {
    return NextResponse.json(
      {
        status: 'unavailable' as const,
        httpStatus: null,
        latencyMs: Date.now() - startedAt,
        checkedAt,
        ...deploymentIdentity(),
      },
      {
        status: 200,
        headers: { 'cache-control': 'no-store' },
      },
    );
  }
}
