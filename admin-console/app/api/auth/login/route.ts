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
  });

  if (!loginResponse.ok) {
    return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401 });
  }

  const tokens = tokenResponseSchema.safeParse(await loginResponse.json());
  if (!tokens.success) {
    return NextResponse.json(
      { error: 'AUTH_RESPONSE_INVALID' },
      { status: 502 },
    );
  }

  const adminResponse = await backendFetch('/v1/admin/session', {
    headers: { authorization: `Bearer ${tokens.data.accessToken}` },
  });

  if (!adminResponse.ok) {
    await backendFetch('/v1/auth/logout', {
      method: 'POST',
      headers: { authorization: `Bearer ${tokens.data.accessToken}` },
    }).catch(() => undefined);
    return NextResponse.json({ error: 'ADMIN_FORBIDDEN' }, { status: 403 });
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

  return NextResponse.json(await adminResponse.json());
}
