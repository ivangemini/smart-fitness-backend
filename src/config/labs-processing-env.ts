import { z } from 'zod';

const parseBoolean = (value: unknown): boolean => {
  if (
    value === true ||
    value === 'true' ||
    value === '1' ||
    value === 1
  ) {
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
  return typeof value === 'string'
    ? ['yes', 'y', 'on'].includes(value.trim().toLowerCase())
    : Boolean(value);
};

const emptyStringToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && !value.trim() ? undefined : value;

const schema = z
  .object({
    LAB_PROCESSING_ENABLED: z.preprocess(
      parseBoolean,
      z.boolean().default(false),
    ),
    LAB_EXTRACTION_PROVIDER: z
      .enum(['unavailable', 'gemini'])
      .default('unavailable'),
    LAB_GEMINI_API_KEY: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().min(1).optional(),
    ),
    LAB_GEMINI_MODEL: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().min(1).optional(),
    ),
    LAB_GEMINI_BASE_URL: z
      .string()
      .url()
      .default('https://generativelanguage.googleapis.com/v1beta'),
    LAB_GEMINI_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .positive()
      .max(120_000)
      .default(45_000),
  })
  .superRefine((value, context) => {
    if (!value.LAB_PROCESSING_ENABLED) return;
    if (value.LAB_EXTRACTION_PROVIDER !== 'gemini') {
      context.addIssue({
        code: 'custom',
        path: ['LAB_EXTRACTION_PROVIDER'],
        message:
          'LAB_PROCESSING_ENABLED requires LAB_EXTRACTION_PROVIDER=gemini',
      });
    }
    if (!value.LAB_GEMINI_API_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['LAB_GEMINI_API_KEY'],
        message:
          'LAB_GEMINI_API_KEY is required when Labs processing is enabled',
      });
    }
    if (!value.LAB_GEMINI_MODEL) {
      context.addIssue({
        code: 'custom',
        path: ['LAB_GEMINI_MODEL'],
        message:
          'LAB_GEMINI_MODEL is required when Labs processing is enabled',
      });
    }
  });

export type LabProcessingConfig = z.infer<typeof schema>;

export const readLabProcessingConfig = (
  source: NodeJS.ProcessEnv = process.env,
): LabProcessingConfig => schema.parse(source);
