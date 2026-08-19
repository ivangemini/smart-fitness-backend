export const ADMIN_ACCESS_COOKIE = 'peptonio_admin_access';
export const ADMIN_REFRESH_COOKIE = 'peptonio_admin_refresh';

const baseCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
});

export const accessCookieOptions = () => ({
  ...baseCookieOptions(),
  maxAge: 15 * 60,
});

export const refreshCookieOptions = () => ({
  ...baseCookieOptions(),
  maxAge: 30 * 24 * 60 * 60,
});
