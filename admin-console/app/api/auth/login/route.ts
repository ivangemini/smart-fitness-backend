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

const loginSchema = z
  .object({
    email: z.string().trim().email().max(320),
    password: z.string().min(1).max(512),
  })
  .strict();

const tokenResponseSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
});

const adminSessionResponseSchema = z.object({
  schemaVersion: z.literal(2),
  admin: z.object({
    id: z.string().uuid(),
    email: z.string().email(),
    displayName: z.string().nullable(),
    role: z.enum(['owner', 'admin', 'moderator', 'support', 'editor']),
    permissions: z.array(
      z.enum([
        'admin.read',
        'admin.users.suspend',
        'admin.sessions.revoke',
        'admin.moderation.write',
        'admin.delivery.write',
        'admin.sync.write',
        'admin.privacy.write',
        'admin.knowledge.write',
        'admin.feature_flags.write',
        'admin.rbac.manage',
        'admin.audit.read',
      ]),
    ),
    source: z.enum(['bootstrap', 'persisted']),
  }),
});

const revokeIssuedSession = async (accessToken: string): Promise<void> => {
  await backendFetch('/v1/auth/logout', {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}` },
  }).catch(() => undefined);
};

export async function POST(request: Request) {
  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID_LOGIN_REQUEST' },
      { status: 400 },
    );
  }

  const loginResponse = await backendFetch('/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: parsed.data.email,
      password: parsed.data.password,
      deviceName: 'Peptonio Admin Console',
      platform: 'web-admin',
      appVersion: '0.1.0',
    }),
  }).catch(() => null);

  if (!loginResponse) {
    return NextResponse.json(
      { error: 'AUTH_UPSTREAM_UNAVAILABLE' },
      { status: 502 },
    );
  }

  if (loginResponse.status === 429) {
    const retryAfter = loginResponse.headers.get('retry-after');
    return NextResponse.json(
      { error: 'LOGIN_RATE_LIMITED' },
      {
        status: 429,
        ...(retryAfter ? { headers: { 'retry-after': retryAfter } } : {}),
      },
    );
  }

  if (loginResponse.status === 401 || loginResponse.status === 403) {
    return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401 });
  }

  if (!loginResponse.ok) {
    return NextResponse.json(
      { error: 'AUTH_UPSTREAM_UNAVAILABLE' },
      { status: 502 },
    );
  }

  const tokens = tokenResponseSchema.safeParse(
    await loginResponse.json().catch(() => null),
  );
  if (!tokens.success) {
    return NextResponse.json(
      { error: 'AUTH_RESPONSE_INVALID' },
      { status: 502 },
    );
  }

  const adminResponse = await backendFetch('/v1/admin/session', {
    headers: { authorization: `Bearer ${tokens.data.accessToken}` },
  }).catch(() => null);

  if (!adminResponse) {
    await revokeIssuedSession(tokens.data.accessToken);
    return NextResponse.json(
      { error: 'ADMIN_CHECK_UNAVAILABLE' },
      { status: 502 },
    );
  }

  if (adminResponse.status === 403) {
    await revokeIssuedSession(tokens.data.accessToken);
    return NextResponse.json({ error: 'ADMIN_FORBIDDEN' }, { status: 403 });
  }

  if (!adminResponse.ok) {
    await revokeIssuedSession(tokens.data.accessToken);
    return NextResponse.json(
      { error: 'ADMIN_CHECK_UNAVAILABLE' },
      { status: 502 },
    );
  }

  const adminSession = adminSessionResponseSchema.safeParse(
    await adminResponse.json().catch(() => null),
  );
  if (!adminSession.success) {
    await revokeIssuedSession(tokens.data.accessToken);
    return NextResponse.json(
      { error: 'ADMIN_RESPONSE_INVALID' },
      { status: 502 },
    );
  }

  const cookieStore = await cookies();
  cookieStore.set(
    ADMIN_ACCESS_COOKIE,
    tokens.data.accessToken,
    accessCookieOptions(),
  );
  cookieStore.set(
    ADMIN_REFRESH_COOKIE,
    tokens.data.refreshToken,
    refreshCookieOptions(),
  );

  return NextResponse.json(adminSession.data);
}
