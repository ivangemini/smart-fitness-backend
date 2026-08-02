import { z } from 'zod';

export const APP_CAPABILITIES_SCHEMA_VERSION = 1 as const;
export const PROVIDER_CAPABILITY_SCHEMA_VERSION = 1 as const;

export const PROVIDER_CAPABILITY_STATES = [
  'available',
  'disabled',
  'configuration_required',
  'temporarily_unavailable',
  'unsupported',
] as const;
export type ProviderCapabilityState =
  (typeof PROVIDER_CAPABILITY_STATES)[number];

export const providerCapabilitySchema = z
  .object({
    schemaVersion: z.literal(PROVIDER_CAPABILITY_SCHEMA_VERSION),
    sourceSupported: z.boolean(),
    configured: z.boolean(),
    ready: z.boolean(),
    enabled: z.boolean(),
    state: z.enum(PROVIDER_CAPABILITY_STATES),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.ready && !value.configured) {
      context.addIssue({
        code: 'custom',
        path: ['ready'],
        message: 'Ready capability must be configured',
      });
    }

    const expectedState = deriveProviderCapabilityState(value);
    if (value.state !== expectedState) {
      context.addIssue({
        code: 'custom',
        path: ['state'],
        message: 'Capability state is inconsistent',
      });
    }
  });
export type ProviderCapability = z.infer<typeof providerCapabilitySchema>;

export const appCapabilitiesSchema = z
  .object({
    schemaVersion: z.literal(APP_CAPABILITIES_SCHEMA_VERSION),
    managedAvatars: providerCapabilitySchema,
    workoutPostImages: providerCapabilitySchema,
    mediaModeration: providerCapabilitySchema,
    immutableMediaDelivery: providerCapabilitySchema,
    passwordReset: providerCapabilitySchema,
  })
  .strict();
export type AppCapabilities = z.infer<typeof appCapabilitiesSchema>;

export const appCapabilitiesResponseSchema = z
  .object({ capabilities: appCapabilitiesSchema })
  .strict();
export type AppCapabilitiesResponse = z.infer<
  typeof appCapabilitiesResponseSchema
>;

type ProviderCapabilityInput = Pick<
  ProviderCapability,
  'sourceSupported' | 'configured' | 'ready' | 'enabled'
>;

export const deriveProviderCapabilityState = (
  input: ProviderCapabilityInput,
): ProviderCapabilityState => {
  if (!input.sourceSupported) return 'unsupported';
  if (!input.enabled) return 'disabled';
  if (!input.configured) return 'configuration_required';
  if (!input.ready) return 'temporarily_unavailable';
  return 'available';
};

export const buildProviderCapability = (
  input: ProviderCapabilityInput,
): ProviderCapability =>
  providerCapabilitySchema.parse({
    schemaVersion: PROVIDER_CAPABILITY_SCHEMA_VERSION,
    ...input,
    state: deriveProviderCapabilityState(input),
  });
