import { NextResponse } from 'next/server';

import { backendFetch } from '@/lib/backend';

const deploymentIdentity = () => ({
  deploymentEnvironment:
    process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'unknown',
  deploymentCommit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
  deploymentRef: process.env.VERCEL_GIT_COMMIT_REF ?? null,
});

export async function GET() {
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
