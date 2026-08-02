import {
  PROVIDER_HTTP_MAX_RETRY_AFTER_MS,
  type ProviderHttpRateLimit,
} from './contracts.js';

const parseUnsignedInteger = (value: string | null): number | null => {
  if (!value || !/^\d+$/u.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
};

const clampDelay = (value: number): number =>
  Math.min(PROVIDER_HTTP_MAX_RETRY_AFTER_MS, Math.max(0, Math.trunc(value)));

const parseRetryAfter = (
  value: string | null,
  nowMs: number,
): number | null => {
  if (!value) return null;
  const normalized = value.trim();
  const seconds = parseUnsignedInteger(normalized);
  if (seconds !== null) return clampDelay(seconds * 1000);

  const timestamp = Date.parse(normalized);
  if (!Number.isFinite(timestamp)) return null;
  return clampDelay(timestamp - nowMs);
};

const parseStandardReset = (
  value: string | null,
  nowMs: number,
): Date | null => {
  const seconds = parseUnsignedInteger(value);
  if (seconds === null) return null;
  return new Date(nowMs + clampDelay(seconds * 1000));
};

const parseEpochReset = (
  value: string | null,
  nowMs: number,
): Date | null => {
  const seconds = parseUnsignedInteger(value);
  if (seconds === null) return null;
  const timestamp = seconds * 1000;
  if (!Number.isSafeInteger(timestamp) || timestamp < nowMs) return null;
  return new Date(nowMs + clampDelay(timestamp - nowMs));
};

const firstHeader = (headers: Headers, names: string[]): string | null => {
  for (const name of names) {
    const value = headers.get(name);
    if (value !== null) return value;
  }
  return null;
};

export const parseProviderHttpRateLimit = (
  headers: Headers,
  nowMs: number,
): ProviderHttpRateLimit => {
  const remaining = parseUnsignedInteger(
    firstHeader(headers, ['ratelimit-remaining', 'x-ratelimit-remaining']),
  );
  const standardReset = parseStandardReset(
    headers.get('ratelimit-reset'),
    nowMs,
  );
  const epochReset = parseEpochReset(headers.get('x-ratelimit-reset'), nowMs);
  const resetAt = standardReset ?? epochReset;
  const retryAfterMs =
    parseRetryAfter(headers.get('retry-after'), nowMs) ??
    (resetAt ? clampDelay(resetAt.getTime() - nowMs) : null);

  return { retryAfterMs, remaining, resetAt };
};
