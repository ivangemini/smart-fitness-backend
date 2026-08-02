import { z } from 'zod';

import {
  AMAZON_REKOGNITION_REGIONS,
  isAmazonRekognitionRegion,
} from '../modules/amazon-rekognition/index.js';

const emptyStringToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && !value.trim() ? undefined : value;

const optionalAccessKeyId = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .trim()
    .min(1)
    .max(256)
    .regex(/^[A-Za-z0-9]+$/u, 'Rekognition access key identifier is invalid')
    .optional(),
);

const optionalSecret = (maximum: number, label: string) =>
  z.preprocess(
    emptyStringToUndefined,
    z
      .string()
      .min(1)
      .max(maximum)
      .refine((value) => !/[\r\n]/u.test(value), `${label} is invalid`)
      .optional(),
  );

export const amazonRekognitionEnvSchema = z.object({
  AMAZON_REKOGNITION_REGION: z.preprocess(
    emptyStringToUndefined,
    z.enum(AMAZON_REKOGNITION_REGIONS).optional(),
  ),
  AMAZON_REKOGNITION_ACCESS_KEY_ID: optionalAccessKeyId,
  AMAZON_REKOGNITION_SECRET_ACCESS_KEY: optionalSecret(
    256,
    'Rekognition secret access key',
  ),
  AMAZON_REKOGNITION_SESSION_TOKEN: optionalSecret(
    8_000,
    'Rekognition session token',
  ),
});

export type AmazonRekognitionEnv = z.infer<
  typeof amazonRekognitionEnvSchema
>;

export type AmazonRekognitionRuntimeSettings = {
  region: (typeof AMAZON_REKOGNITION_REGIONS)[number];
  credentials: {
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken?: string;
  };
};

type ValidationIssueContext = {
  addIssue(issue: { code: 'custom'; path: string[]; message: string }): void;
};

const hasText = (value: string | undefined): value is string =>
  Boolean(value?.trim());

export const readAmazonRekognitionRuntimeSettings = (
  value: Partial<AmazonRekognitionEnv>,
): AmazonRekognitionRuntimeSettings | null => {
  const parsed = amazonRekognitionEnvSchema.safeParse(value);
  if (!parsed.success) return null;
  const region = parsed.data.AMAZON_REKOGNITION_REGION;
  const accessKeyId = parsed.data.AMAZON_REKOGNITION_ACCESS_KEY_ID;
  const secretAccessKey = parsed.data.AMAZON_REKOGNITION_SECRET_ACCESS_KEY;
  if (
    !region ||
    !isAmazonRekognitionRegion(region) ||
    !hasText(accessKeyId) ||
    !hasText(secretAccessKey)
  ) {
    return null;
  }
  return {
    region,
    credentials: {
      accessKeyId,
      secretAccessKey,
      ...(parsed.data.AMAZON_REKOGNITION_SESSION_TOKEN
        ? { sessionToken: parsed.data.AMAZON_REKOGNITION_SESSION_TOKEN }
        : {}),
    },
  };
};

export const requireAmazonRekognitionRuntimeSettings = (
  value: Partial<AmazonRekognitionEnv>,
  context: ValidationIssueContext,
): void => {
  const required = [
    ['AMAZON_REKOGNITION_REGION', value.AMAZON_REKOGNITION_REGION],
    [
      'AMAZON_REKOGNITION_ACCESS_KEY_ID',
      value.AMAZON_REKOGNITION_ACCESS_KEY_ID,
    ],
    [
      'AMAZON_REKOGNITION_SECRET_ACCESS_KEY',
      value.AMAZON_REKOGNITION_SECRET_ACCESS_KEY,
    ],
  ] as const;
  for (const [field, fieldValue] of required) {
    if (!hasText(fieldValue)) {
      context.addIssue({
        code: 'custom',
        path: [field],
        message: `${field} is required for the enabled capability`,
      });
    }
  }
  if (
    value.AMAZON_REKOGNITION_REGION &&
    !isAmazonRekognitionRegion(value.AMAZON_REKOGNITION_REGION)
  ) {
    context.addIssue({
      code: 'custom',
      path: ['AMAZON_REKOGNITION_REGION'],
      message: 'Rekognition region is not supported by this source version',
    });
  }
};
