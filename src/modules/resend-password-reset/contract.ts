import { createHash } from 'node:crypto';

import { z } from 'zod';

import type { PasswordResetDeliveryRequest } from '../../services/auth/password-reset-delivery.js';
import { buildBilingualPasswordResetTemplate } from './templates.js';

export const RESEND_PASSWORD_RESET_PROVIDER = 'resend' as const;
export const RESEND_PASSWORD_RESET_ENDPOINT =
  'https://api.resend.com/emails' as const;
export const RESEND_PASSWORD_RESET_USER_AGENT =
  'smart-fitness-backend/password-reset' as const;
export const RESEND_PASSWORD_RESET_MAX_REQUEST_BYTES = 32 * 1024;
export const RESEND_PASSWORD_RESET_MAX_RESPONSE_BYTES = 16 * 1024;

export const RESEND_PASSWORD_RESET_CONTRACT_ERROR_CODES = [
  'invalid_request',
  'invalid_response',
  'response_too_large',
] as const;
export type ResendPasswordResetContractErrorCode =
  (typeof RESEND_PASSWORD_RESET_CONTRACT_ERROR_CODES)[number];

export class ResendPasswordResetContractError extends Error {
  constructor(readonly code: ResendPasswordResetContractErrorCode) {
    super('Resend password reset contract failed');
    this.name = 'ResendPasswordResetContractError';
  }
}

export type ResendPasswordResetContractInput = PasswordResetDeliveryRequest & {
  apiKey: string;
  fromAddress: string;
  appLinkBaseUrl: string;
};

export type ResendPasswordResetRequest = {
  method: 'POST';
  url: typeof RESEND_PASSWORD_RESET_ENDPOINT;
  headers: Readonly<{
    authorization: string;
    'content-type': 'application/json';
    'idempotency-key': string;
    'user-agent': typeof RESEND_PASSWORD_RESET_USER_AGENT;
  }>;
  body: Buffer;
  maxResponseBytes: typeof RESEND_PASSWORD_RESET_MAX_RESPONSE_BYTES;
};

export type ParsedResendPasswordResetResponse = {
  id: string;
};

const boundedEmail = z.string().trim().email().max(320);
const successSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[A-Za-z0-9_-]+$/u),
  })
  .strict();

const invalidRequest = (): never => {
  throw new ResendPasswordResetContractError('invalid_request');
};

const parseBoundedEmail = (value: string): string => {
  const parsed = boundedEmail.safeParse(value);
  if (!parsed.success) return invalidRequest();
  return parsed.data;
};

const validateSecret = (value: string): void => {
  if (
    !value ||
    value.length < 8 ||
    value.length > 512 ||
    /[\r\n\s]/u.test(value)
  ) {
    invalidRequest();
  }
};

const validateToken = (value: string): void => {
  if (
    !value ||
    value.length < 32 ||
    value.length > 512 ||
    !/^[A-Za-z0-9_-]+$/u.test(value)
  ) {
    invalidRequest();
  }
};

const buildResetUrl = (baseUrl: string, token: string): URL => {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return invalidRequest();
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    url.pathname === '/'
  ) {
    invalidRequest();
  }
  url.searchParams.set('token', token);
  return url;
};

const buildIdempotencyKey = (email: string, token: string): string =>
  `password-reset-${createHash('sha256')
    .update(email)
    .update('\0')
    .update(token)
    .digest('hex')}`;

export const buildResendPasswordResetRequest = (
  input: ResendPasswordResetContractInput,
): ResendPasswordResetRequest => {
  validateSecret(input.apiKey);
  validateToken(input.token);
  const email = parseBoundedEmail(input.email);
  const fromAddress = parseBoundedEmail(input.fromAddress);
  if (
    !(input.expiresAt instanceof Date) ||
    Number.isNaN(input.expiresAt.getTime())
  ) {
    invalidRequest();
  }

  const resetUrl = buildResetUrl(input.appLinkBaseUrl, input.token);
  const template = buildBilingualPasswordResetTemplate({
    resetUrl: resetUrl.href,
    expiresAt: input.expiresAt,
  });
  const body = Buffer.from(
    JSON.stringify({
      from: fromAddress,
      to: [email],
      subject: template.subject,
      html: template.html,
      text: template.text,
    }),
    'utf8',
  );
  if (!body.length || body.length > RESEND_PASSWORD_RESET_MAX_REQUEST_BYTES) {
    invalidRequest();
  }

  return {
    method: 'POST',
    url: RESEND_PASSWORD_RESET_ENDPOINT,
    headers: {
      authorization: `Bearer ${input.apiKey}`,
      'content-type': 'application/json',
      'idempotency-key': buildIdempotencyKey(email, input.token),
      'user-agent': RESEND_PASSWORD_RESET_USER_AGENT,
    },
    body,
    maxResponseBytes: RESEND_PASSWORD_RESET_MAX_RESPONSE_BYTES,
  };
};

export const parseResendPasswordResetResponse = (
  body: Buffer,
): ParsedResendPasswordResetResponse => {
  if (
    !Buffer.isBuffer(body) ||
    !body.length ||
    body.length > RESEND_PASSWORD_RESET_MAX_RESPONSE_BYTES
  ) {
    throw new ResendPasswordResetContractError(
      body.length > RESEND_PASSWORD_RESET_MAX_RESPONSE_BYTES
        ? 'response_too_large'
        : 'invalid_response',
    );
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(body.toString('utf8'));
  } catch {
    throw new ResendPasswordResetContractError('invalid_response');
  }
  const parsed = successSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new ResendPasswordResetContractError('invalid_response');
  }
  return parsed.data;
};
