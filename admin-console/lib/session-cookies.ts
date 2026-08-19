import type { ResponseCookie } from 'next/dist/compiled/@edge-runtime/cookies';

export const ADMIN_ACCESS_COOKIE = 'peptonio_admin_access';
export const ADMIN_REFRESH_COOKIE = 'peptonio_admin_refresh';

const baseCookieOptions = (): Partial<ResponseCookie> => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/',
});

export const accessCookieOptions = (): Partial<ResponseCookie> => ({
  ...baseCookieOptions(),
  maxAge: 15 * 60,
});

export const refreshCookieOptions = (): Partial<ResponseCookie> => ({
  ...baseCookieOptions(),
  maxAge: 30 * 24 * 60 * 60,
});
