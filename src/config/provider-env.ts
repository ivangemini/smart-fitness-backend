import { z } from 'zod';

import {
  amazonRekognitionEnvSchema,
  requireAmazonRekognitionRuntimeSettings,
} from './amazon-rekognition-env.js';

const emptyStringToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && !value.trim() ? undefined : value;

const optionalTrimmedString = z.preprocess(
  emptyStringToUndefined,
  z.string().trim().min(1).optional(),
);
const optionalUrl = z.preprocess(
  emptyStringToUndefined,
  z.string().url().optional(),
);
const boundedEmail = z.string().trim().email().max(320);
const optionalEmail = z.preprocess(
  emptyStringToUndefined,
  boundedEmail.optional(),
);
const optionalResendApiKey = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .min(8)
    .max(512)
    .refine((value) => !/[\r\n\s]/u.test(value), 'Resend API key is invalid')
    .optional(),
);

const parseBoolean = (value: unknown): boolean => {
  if (value === true || value === 'true' || value === '1' || value === 1) {
    return true;
  }
  if (
    value === false ||
    value === 'false' ||
    value === '0' ||
    value === 0 ||
    value === '' ||
    value === undefined ||
    value === null
  ) {
    return false;
  }
  if (typeof value === 'string') {
    return ['yes', 'y', 'on'].includes(value.trim().toLowerCase());
  }
  return Boolean(value);
};

export const providerEnvSchema = z
  .object({
    SOCIAL_MEDIA_UPLOADS_ENABLED: z.preprocess(
      (value: unknown) => parseBoolean(value),
      z.boolean().default(false),
    ),
    SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED: z.preprocess(
      (value: unknown) => parseBoolean(value),
      z.boolean().default(false),
    ),
    PRIVATE_OBJECT_STORAGE_PROVIDER: z
      .enum(['unavailable', 'memory', 's3_compatible'])
      .default('unavailable'),
    PRIVATE_OBJECT_STORAGE_ENDPOINT_URL: optionalUrl,
    PRIVATE_OBJECT_STORAGE_REGION: optionalTrimmedString,
    PRIVATE_OBJECT_STORAGE_BUCKET: optionalTrimmedString,
    PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID: optionalTrimmedString,
    PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: optionalTrimmedString,
    PRIVATE_OBJECT_STORAGE_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(60_000)
      .default(10_000),
    IMMUTABLE_MEDIA_DELIVERY_PROVIDER: z
      .enum(['unavailable', 'memory', 's3_compatible'])
      .default('unavailable'),
    IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL: optionalUrl,
    IMMUTABLE_MEDIA_DELIVERY_REGION: optionalTrimmedString,
    IMMUTABLE_MEDIA_DELIVERY_BUCKET: optionalTrimmedString,
    IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL: optionalUrl,
    IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID: optionalTrimmedString,
    IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: optionalTrimmedString,
    IMMUTABLE_MEDIA_DELIVERY_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(60_000)
      .default(10_000),
    MEDIA_CLASSIFIER_PROVIDER: z
      .enum([
        'unavailable',
        'memory',
        'amazon_rekognition',
        'openai_compatible',
      ])
      .default('unavailable'),
    MEDIA_CLASSIFIER_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(30_000)
      .default(8_000),
    MEDIA_CLASSIFIER_MAX_ATTEMPTS: z.coerce
      .number()
      .int()
      .min(1)
      .max(3)
      .default(2),
    MEDIA_OCR_PROVIDER: z
      .enum([
        'unavailable',
        'memory',
        'amazon_rekognition',
        'openai_compatible',
      ])
      .default('unavailable'),
    MEDIA_OCR_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(30_000)
      .default(8_000),
    MEDIA_OCR_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(3).default(2),
    SOCIAL_MEDIA_WORKER_CONCURRENCY: z.coerce
      .number()
      .int()
      .min(1)
      .max(16)
      .default(2),
    PASSWORD_RESET_DELIVERY_ENABLED: z.preprocess(
      (value: unknown) => parseBoolean(value),
      z.boolean().default(false),
    ),
    PASSWORD_RESET_DELIVERY_PROVIDER: z
      .enum(['unavailable', 'memory', 'resend'])
      .default('unavailable'),
    PASSWORD_RESET_DELIVERY_API_KEY: optionalResendApiKey,
    PASSWORD_RESET_FROM_ADDRESS: optionalEmail,
    PASSWORD_RESET_APP_LINK_BASE_URL: optionalUrl,
    PASSWORD_RESET_DELIVERY_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(30_000)
      .default(8_000),
    PASSWORD_RESET_DELIVERY_MAX_ATTEMPTS: z.coerce
      .number()
      .int()
      .min(1)
      .max(3)
      .default(1),
  })
  .merge(amazonRekognitionEnvSchema);

export type ProviderEnv = z.infer<typeof providerEnvSchema>;

export type ResendPasswordResetRuntimeSettings = {
  apiKey: string;
  fromAddress: string;
  appLinkBaseUrl: string;
  timeoutMs: number;
  maxAttempts: number;
};

type ProductionProviderEnv = ProviderEnv & {
  NODE_ENV: 'development' | 'test' | 'production';
  SOCIAL_CONTENT_MODERATION_BASE_URL?: string | undefined;
  SOCIAL_CONTENT_MODERATION_API_KEY?: string | undefined;
  SOCIAL_CONTENT_MODERATION_MODEL?: string | undefined;
};

type ValidationIssueContext = {
  addIssue(issue: { code: 'custom'; path: string[]; message: string }): void;
};

const isHttpsUrl = (value: string | undefined): boolean => {
  if (!value) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const isTrustedResetRouteUrl = (value: string | undefined): value is string => {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname !== '/'
    );
  } catch {
    return false;
  }
};

const isValidRegion = (value: string | undefined): boolean =>
  Boolean(value && /^[a-z0-9][a-z0-9-]{1,31}$/u.test(value));

const isValidBucket = (value: string | undefined): boolean =>
  Boolean(
    value &&
    value.length >= 3 &&
    value.length <= 63 &&
    /^[a-z0-9][a-z0-9.-]*[a-z0-9]$/u.test(value) &&
    !value.includes('..'),
  );

const addIssue = (
  context: ValidationIssueContext,
  field: string,
  message: string,
): void => {
  context.addIssue({ code: 'custom', path: [field], message });
};

const requireFields = (
  context: ValidationIssueContext,
  fields: ReadonlyArray<readonly [string, string | undefined]>,
): void => {
  for (const [field, value] of fields) {
    if (!value?.trim()) {
      addIssue(
        context,
        field,
        `${field} is required for the enabled capability`,
      );
    }
  }
};

const rejectFallbackProvider = (
  context: ValidationIssueContext,
  field: string,
  provider: string,
): void => {
  if (provider === 'unavailable' || provider === 'memory') {
    addIssue(
      context,
      field,
      'Enabled production capability requires a production provider',
    );
  }
};

const rejectMemoryProvider = (
  context: ValidationIssueContext,
  field: string,
  provider: string,
): void => {
  if (provider === 'memory') {
    addIssue(
      context,
      field,
      'Enabled production capability cannot use an in-memory provider',
    );
  }
};

const requireHttps = (
  context: ValidationIssueContext,
  field: string,
  value: string | undefined,
): void => {
  if (value && !isHttpsUrl(value)) {
    addIssue(context, field, 'Enabled production provider URL must use HTTPS');
  }
};

const validateManagedMedia = (
  value: ProductionProviderEnv,
  context: ValidationIssueContext,
): void => {
  rejectFallbackProvider(
    context,
    'PRIVATE_OBJECT_STORAGE_PROVIDER',
    value.PRIVATE_OBJECT_STORAGE_PROVIDER,
  );
  rejectFallbackProvider(
    context,
    'IMMUTABLE_MEDIA_DELIVERY_PROVIDER',
    value.IMMUTABLE_MEDIA_DELIVERY_PROVIDER,
  );

  if (value.SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED) {
    rejectMemoryProvider(
      context,
      'MEDIA_CLASSIFIER_PROVIDER',
      value.MEDIA_CLASSIFIER_PROVIDER,
    );
    rejectMemoryProvider(
      context,
      'MEDIA_OCR_PROVIDER',
      value.MEDIA_OCR_PROVIDER,
    );
  } else {
    rejectFallbackProvider(
      context,
      'MEDIA_CLASSIFIER_PROVIDER',
      value.MEDIA_CLASSIFIER_PROVIDER,
    );
    rejectFallbackProvider(
      context,
      'MEDIA_OCR_PROVIDER',
      value.MEDIA_OCR_PROVIDER,
    );
  }

  if (value.PRIVATE_OBJECT_STORAGE_PROVIDER === 's3_compatible') {
    requireFields(context, [
      [
        'PRIVATE_OBJECT_STORAGE_ENDPOINT_URL',
        value.PRIVATE_OBJECT_STORAGE_ENDPOINT_URL,
      ],
      ['PRIVATE_OBJECT_STORAGE_REGION', value.PRIVATE_OBJECT_STORAGE_REGION],
      ['PRIVATE_OBJECT_STORAGE_BUCKET', value.PRIVATE_OBJECT_STORAGE_BUCKET],
      [
        'PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID',
        value.PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID,
      ],
      [
        'PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY',
        value.PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY,
      ],
    ]);
  }
  if (value.IMMUTABLE_MEDIA_DELIVERY_PROVIDER === 's3_compatible') {
    requireFields(context, [
      [
        'IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL',
        value.IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL,
      ],
      [
        'IMMUTABLE_MEDIA_DELIVERY_REGION',
        value.IMMUTABLE_MEDIA_DELIVERY_REGION,
      ],
      [
        'IMMUTABLE_MEDIA_DELIVERY_BUCKET',
        value.IMMUTABLE_MEDIA_DELIVERY_BUCKET,
      ],
      [
        'IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL',
        value.IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL,
      ],
      [
        'IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID',
        value.IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID,
      ],
      [
        'IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY',
        value.IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY,
      ],
    ]);
  }
  if (
    value.MEDIA_CLASSIFIER_PROVIDER === 'amazon_rekognition' ||
    value.MEDIA_OCR_PROVIDER === 'amazon_rekognition'
  ) {
    requireAmazonRekognitionRuntimeSettings(value, context);
  }
  if (
    value.MEDIA_CLASSIFIER_PROVIDER === 'openai_compatible' ||
    value.MEDIA_OCR_PROVIDER === 'openai_compatible'
  ) {
    requireFields(context, [
      [
        'SOCIAL_CONTENT_MODERATION_BASE_URL',
        value.SOCIAL_CONTENT_MODERATION_BASE_URL,
      ],
      [
        'SOCIAL_CONTENT_MODERATION_API_KEY',
        value.SOCIAL_CONTENT_MODERATION_API_KEY,
      ],
      [
        'SOCIAL_CONTENT_MODERATION_MODEL',
        value.SOCIAL_CONTENT_MODERATION_MODEL,
      ],
    ]);
    requireHttps(
      context,
      'SOCIAL_CONTENT_MODERATION_BASE_URL',
      value.SOCIAL_CONTENT_MODERATION_BASE_URL,
    );
  }

  requireHttps(
    context,
    'PRIVATE_OBJECT_STORAGE_ENDPOINT_URL',
    value.PRIVATE_OBJECT_STORAGE_ENDPOINT_URL,
  );
  requireHttps(
    context,
    'IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL',
    value.IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL,
  );
  requireHttps(
    context,
    'IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL',
    value.IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL,
  );
  if (
    value.PRIVATE_OBJECT_STORAGE_REGION &&
    !isValidRegion(value.PRIVATE_OBJECT_STORAGE_REGION)
  ) {
    addIssue(
      context,
      'PRIVATE_OBJECT_STORAGE_REGION',
      'Private object storage region is invalid',
    );
  }
  if (
    value.IMMUTABLE_MEDIA_DELIVERY_REGION &&
    !isValidRegion(value.IMMUTABLE_MEDIA_DELIVERY_REGION)
  ) {
    addIssue(
      context,
      'IMMUTABLE_MEDIA_DELIVERY_REGION',
      'Immutable media delivery region is invalid',
    );
  }
  if (
    value.PRIVATE_OBJECT_STORAGE_BUCKET &&
    !isValidBucket(value.PRIVATE_OBJECT_STORAGE_BUCKET)
  ) {
    addIssue(
      context,
      'PRIVATE_OBJECT_STORAGE_BUCKET',
      'Private object storage bucket is invalid',
    );
  }
  if (
    value.IMMUTABLE_MEDIA_DELIVERY_BUCKET &&
    !isValidBucket(value.IMMUTABLE_MEDIA_DELIVERY_BUCKET)
  ) {
    addIssue(
      context,
      'IMMUTABLE_MEDIA_DELIVERY_BUCKET',
      'Immutable media delivery bucket is invalid',
    );
  }
};

const validatePasswordReset = (
  value: ProductionProviderEnv,
  context: ValidationIssueContext,
): void => {
  rejectFallbackProvider(
    context,
    'PASSWORD_RESET_DELIVERY_PROVIDER',
    value.PASSWORD_RESET_DELIVERY_PROVIDER,
  );
  if (value.PASSWORD_RESET_DELIVERY_PROVIDER === 'resend') {
    requireFields(context, [
      [
        'PASSWORD_RESET_DELIVERY_API_KEY',
        value.PASSWORD_RESET_DELIVERY_API_KEY,
      ],
      ['PASSWORD_RESET_FROM_ADDRESS', value.PASSWORD_RESET_FROM_ADDRESS],
      [
        'PASSWORD_RESET_APP_LINK_BASE_URL',
        value.PASSWORD_RESET_APP_LINK_BASE_URL,
      ],
    ]);
  }
  if (
    value.PASSWORD_RESET_APP_LINK_BASE_URL &&
    !isTrustedResetRouteUrl(value.PASSWORD_RESET_APP_LINK_BASE_URL)
  ) {
    addIssue(
      context,
      'PASSWORD_RESET_APP_LINK_BASE_URL',
      'Password reset application link must be an exact trusted HTTPS route',
    );
  }
};

export const readResendPasswordResetRuntimeSettings = (
  value: Partial<ProviderEnv>,
): ResendPasswordResetRuntimeSettings | null => {
  if (value.PASSWORD_RESET_DELIVERY_PROVIDER !== 'resend') return null;
  const apiKey = value.PASSWORD_RESET_DELIVERY_API_KEY;
  const fromAddress = value.PASSWORD_RESET_FROM_ADDRESS;
  const appLinkBaseUrl = value.PASSWORD_RESET_APP_LINK_BASE_URL;
  const timeoutMs = value.PASSWORD_RESET_DELIVERY_TIMEOUT_MS ?? 8_000;
  const maxAttempts = value.PASSWORD_RESET_DELIVERY_MAX_ATTEMPTS ?? 1;
  if (
    !apiKey ||
    apiKey.length < 8 ||
    apiKey.length > 512 ||
    /[\r\n\s]/u.test(apiKey) ||
    !fromAddress ||
    !boundedEmail.safeParse(fromAddress).success ||
    !isTrustedResetRouteUrl(appLinkBaseUrl) ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 100 ||
    timeoutMs > 30_000 ||
    !Number.isSafeInteger(maxAttempts) ||
    maxAttempts < 1 ||
    maxAttempts > 3
  ) {
    return null;
  }
  return { apiKey, fromAddress, appLinkBaseUrl, timeoutMs, maxAttempts };
};

export const validateProductionProviderEnv = (
  value: ProductionProviderEnv,
  context: ValidationIssueContext,
): void => {
  if (value.NODE_ENV !== 'production') return;
  if (value.SOCIAL_MEDIA_UPLOADS_ENABLED) {
    validateManagedMedia(value, context);
  }
  if (value.PASSWORD_RESET_DELIVERY_ENABLED) {
    validatePasswordReset(value, context);
  }
};
