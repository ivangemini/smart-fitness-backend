const DEFAULT_BACKEND_BASE_URL = 'https://api.peptonio.com';

export const getBackendBaseUrl = (): string => {
  const configuredBaseUrl = process.env.ADMIN_BACKEND_BASE_URL?.trim();
  const raw =
    configuredBaseUrl ||
    (process.env.VERCEL_ENV === 'production'
      ? DEFAULT_BACKEND_BASE_URL
      : undefined);

  if (!raw) {
    throw new Error(
      'ADMIN_BACKEND_BASE_URL is required outside Vercel production',
    );
  }

  const url = new URL(raw);
  if (url.protocol !== 'https:' && process.env.NODE_ENV === 'production') {
    throw new Error('ADMIN_BACKEND_BASE_URL must use HTTPS in production');
  }
  return url.toString().replace(/\/$/, '');
};

export const backendFetch = (
  path: string,
  init: RequestInit = {},
): Promise<Response> =>
  fetch(`${getBackendBaseUrl()}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
