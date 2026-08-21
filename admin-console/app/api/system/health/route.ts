import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import { backendFetch } from '@/lib/backend';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_REFRESH_COOKIE,
} from '@/lib/session-cookies';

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

export async function GET() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ADMIN_ACCESS_COOKIE)?.value;

  if (!accessToken) {
    return jsonError('AUTH_REQUIRED', 401);
  }

  const adminResponse = await backendFetch('/v1/admin/session', {
    headers: { authorization: `Bearer ${accessToken}` },
  }).catch(() => null);

  if (!adminResponse) {
    return jsonError('ADMIN_UPSTREAM_UNAVAILABLE', 502);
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
