import type { AppConfig } from '../config/env.js';
import {
  APP_CAPABILITIES_SCHEMA_VERSION,
  appCapabilitiesSchema,
  buildProviderCapability,
  type AppCapabilities,
  type ProviderCapability,
} from '../modules/capabilities/index.js';
import {
  DeterministicMemoryMediaDeliveryProvider,
  S3CompatibleMediaDeliveryProvider,
  type ManagedMediaDeliveryProvider,
} from '../modules/media-delivery/index.js';
import {
  type MediaClassifierProvider,
  type MediaOcrProvider,
  UnavailableMediaClassifierProvider,
  UnavailableMediaOcrProvider,
} from '../modules/media-moderation/index.js';
import {
  DeterministicMemoryObjectStorageProvider,
  S3CompatiblePrivateObjectStorageProvider,
  type PrivateObjectStorageProvider,
} from '../modules/object-storage/index.js';
import {
  disabledPasswordResetDelivery,
  type PasswordResetDelivery,
} from '../services/auth/index.js';

export const PROVIDER_CONFIGURATION_SUMMARY_SCHEMA_VERSION = 1 as const;

type ProviderState = {
  configured: boolean;
  ready: boolean;
};

export type ProviderConfigurationSummary = {
  schemaVersion: typeof PROVIDER_CONFIGURATION_SUMMARY_SCHEMA_VERSION;
  privateObjectStorage: ProviderCapability;
  immutableMediaDelivery: ProviderCapability;
  mediaClassifier: ProviderCapability;
  ocr: ProviderCapability;
  passwordResetDelivery: ProviderCapability;
};

export type ProviderRuntimeOverrides = {
  objectStorageProvider?: PrivateObjectStorageProvider;
  mediaDeliveryProvider?: ManagedMediaDeliveryProvider;
  mediaClassifierProvider?: MediaClassifierProvider;
  mediaOcrProvider?: MediaOcrProvider;
  passwordResetDelivery?: PasswordResetDelivery;
};

export type ProviderRuntime = {
  objectStorageProvider?: PrivateObjectStorageProvider;
  mediaDeliveryProvider?: ManagedMediaDeliveryProvider;
  mediaClassifierProvider: MediaClassifierProvider;
  mediaOcrProvider: MediaOcrProvider;
  passwordResetDelivery: PasswordResetDelivery;
  configurationSummary: ProviderConfigurationSummary;
  capabilities: AppCapabilities;
};

const hasText = (value: string | undefined): boolean => Boolean(value?.trim());

const privateObjectStorageConfigured = (
  config: Partial<AppConfig>,
): boolean => {
  switch (config.PRIVATE_OBJECT_STORAGE_PROVIDER ?? 'unavailable') {
    case 'memory':
      return true;
    case 's3_compatible':
      return (
        hasText(config.PRIVATE_OBJECT_STORAGE_ENDPOINT_URL) &&
        hasText(config.PRIVATE_OBJECT_STORAGE_REGION) &&
        hasText(config.PRIVATE_OBJECT_STORAGE_BUCKET) &&
        hasText(config.PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID) &&
        hasText(config.PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY)
      );
    case 'unavailable':
      return false;
  }
};

const immutableMediaDeliveryConfigured = (
  config: Partial<AppConfig>,
): boolean => {
  switch (config.IMMUTABLE_MEDIA_DELIVERY_PROVIDER ?? 'unavailable') {
    case 'memory':
      return true;
    case 's3_compatible':
      return (
        hasText(config.IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL) &&
        hasText(config.IMMUTABLE_MEDIA_DELIVERY_REGION) &&
        hasText(config.IMMUTABLE_MEDIA_DELIVERY_BUCKET) &&
        hasText(config.IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL) &&
        hasText(config.IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID) &&
        hasText(config.IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY)
      );
    case 'unavailable':
      return false;
  }
};

const mediaClassifierConfigured = (config: Partial<AppConfig>): boolean => {
  switch (config.MEDIA_CLASSIFIER_PROVIDER ?? 'unavailable') {
    case 'memory':
      return true;
    case 'external_http':
      return (
        hasText(config.MEDIA_CLASSIFIER_ENDPOINT_URL) &&
        hasText(config.MEDIA_CLASSIFIER_API_KEY) &&
        hasText(config.MEDIA_CLASSIFIER_MODEL)
      );
    case 'unavailable':
      return false;
  }
};

const mediaOcrConfigured = (config: Partial<AppConfig>): boolean => {
  switch (config.MEDIA_OCR_PROVIDER ?? 'unavailable') {
    case 'memory':
      return true;
    case 'external_http':
      return (
        hasText(config.MEDIA_OCR_ENDPOINT_URL) &&
        hasText(config.MEDIA_OCR_API_KEY) &&
        hasText(config.MEDIA_OCR_MODEL)
      );
    case 'unavailable':
      return false;
  }
};

const passwordResetDeliveryConfigured = (
  config: Partial<AppConfig>,
): boolean => {
  switch (config.PASSWORD_RESET_DELIVERY_PROVIDER ?? 'unavailable') {
    case 'memory':
      return true;
    case 'external_http':
      return (
        hasText(config.PASSWORD_RESET_DELIVERY_ENDPOINT_URL) &&
        hasText(config.PASSWORD_RESET_DELIVERY_API_KEY) &&
        hasText(config.PASSWORD_RESET_FROM_ADDRESS) &&
        hasText(config.PASSWORD_RESET_APP_LINK_BASE_URL)
      );
    case 'unavailable':
      return false;
  }
};

const createConfiguredObjectStorageProvider = (
  config: Partial<AppConfig>,
  nodeEnv: string,
): PrivateObjectStorageProvider | undefined => {
  if (
    config.PRIVATE_OBJECT_STORAGE_PROVIDER === 'memory' &&
    nodeEnv !== 'production'
  ) {
    return new DeterministicMemoryObjectStorageProvider();
  }
  if (config.PRIVATE_OBJECT_STORAGE_PROVIDER !== 's3_compatible') {
    return undefined;
  }
  const endpointUrl = config.PRIVATE_OBJECT_STORAGE_ENDPOINT_URL;
  const region = config.PRIVATE_OBJECT_STORAGE_REGION;
  const bucket = config.PRIVATE_OBJECT_STORAGE_BUCKET;
  const accessKeyId = config.PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID;
  const secretAccessKey = config.PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY;
  if (!endpointUrl || !region || !bucket || !accessKeyId || !secretAccessKey) {
    return undefined;
  }
  return new S3CompatiblePrivateObjectStorageProvider({
    endpointUrl,
    region,
    bucket,
    credentials: { accessKeyId, secretAccessKey },
    timeoutMs: config.PRIVATE_OBJECT_STORAGE_TIMEOUT_MS ?? 10_000,
  });
};

const createConfiguredMediaDeliveryProvider = (
  config: Partial<AppConfig>,
  nodeEnv: string,
): ManagedMediaDeliveryProvider | undefined => {
  if (
    config.IMMUTABLE_MEDIA_DELIVERY_PROVIDER === 'memory' &&
    nodeEnv !== 'production'
  ) {
    return new DeterministicMemoryMediaDeliveryProvider(
      config.IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL ??
        'https://media.test.invalid/',
    );
  }
  if (config.IMMUTABLE_MEDIA_DELIVERY_PROVIDER !== 's3_compatible') {
    return undefined;
  }
  const endpointUrl = config.IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL;
  const region = config.IMMUTABLE_MEDIA_DELIVERY_REGION;
  const bucket = config.IMMUTABLE_MEDIA_DELIVERY_BUCKET;
  const publicBaseUrl = config.IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL;
  const accessKeyId = config.IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID;
  const secretAccessKey = config.IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY;
  if (
    !endpointUrl ||
    !region ||
    !bucket ||
    !publicBaseUrl ||
    !accessKeyId ||
    !secretAccessKey
  ) {
    return undefined;
  }
  return new S3CompatibleMediaDeliveryProvider({
    endpointUrl,
    region,
    bucket,
    publicBaseUrl,
    credentials: { accessKeyId, secretAccessKey },
    timeoutMs: config.IMMUTABLE_MEDIA_DELIVERY_TIMEOUT_MS ?? 10_000,
  });
};

const createMemoryPasswordResetDelivery = (): PasswordResetDelivery => ({
  enabled: true,
  async send() {
    // Deterministic development/test sink. It intentionally retains no token or email.
  },
});

const buildProviderSummary = (
  state: ProviderState,
  enabled: boolean,
): ProviderCapability =>
  buildProviderCapability({
    sourceSupported: true,
    configured: state.configured,
    ready: state.ready,
    enabled,
  });

export const createProviderRuntime = (
  config: Partial<AppConfig>,
  overrides: ProviderRuntimeOverrides = {},
): ProviderRuntime => {
  const nodeEnv = config.NODE_ENV ?? 'development';
  const socialMediaEnabled = config.SOCIAL_MEDIA_UPLOADS_ENABLED === true;
  const passwordResetEnabled = config.PASSWORD_RESET_DELIVERY_ENABLED === true;

  const objectStorageProvider =
    overrides.objectStorageProvider ??
    createConfiguredObjectStorageProvider(config, nodeEnv);
  const objectStorageState: ProviderState = {
    configured:
      overrides.objectStorageProvider !== undefined ||
      privateObjectStorageConfigured(config),
    ready: objectStorageProvider !== undefined,
  };

  const mediaDeliveryProvider =
    overrides.mediaDeliveryProvider ??
    createConfiguredMediaDeliveryProvider(config, nodeEnv);
  const mediaDeliveryState: ProviderState = {
    configured:
      overrides.mediaDeliveryProvider !== undefined ||
      immutableMediaDeliveryConfigured(config),
    ready: mediaDeliveryProvider !== undefined,
  };

  const mediaClassifierProvider =
    overrides.mediaClassifierProvider ??
    new UnavailableMediaClassifierProvider();
  const mediaClassifierState: ProviderState = {
    configured:
      overrides.mediaClassifierProvider !== undefined ||
      mediaClassifierConfigured(config),
    ready: overrides.mediaClassifierProvider !== undefined,
  };

  const mediaOcrProvider =
    overrides.mediaOcrProvider ?? new UnavailableMediaOcrProvider();
  const mediaOcrState: ProviderState = {
    configured:
      overrides.mediaOcrProvider !== undefined || mediaOcrConfigured(config),
    ready: overrides.mediaOcrProvider !== undefined,
  };

  const passwordResetDelivery =
    overrides.passwordResetDelivery ??
    (nodeEnv !== 'production' &&
    config.PASSWORD_RESET_DELIVERY_PROVIDER === 'memory'
      ? createMemoryPasswordResetDelivery()
      : disabledPasswordResetDelivery);
  const passwordResetState: ProviderState = {
    configured:
      overrides.passwordResetDelivery !== undefined ||
      passwordResetDeliveryConfigured(config),
    ready: passwordResetDelivery.enabled,
  };

  const configurationSummary: ProviderConfigurationSummary = {
    schemaVersion: PROVIDER_CONFIGURATION_SUMMARY_SCHEMA_VERSION,
    privateObjectStorage: buildProviderSummary(
      objectStorageState,
      socialMediaEnabled,
    ),
    immutableMediaDelivery: buildProviderSummary(
      mediaDeliveryState,
      socialMediaEnabled,
    ),
    mediaClassifier: buildProviderSummary(
      mediaClassifierState,
      socialMediaEnabled,
    ),
    ocr: buildProviderSummary(mediaOcrState, socialMediaEnabled),
    passwordResetDelivery: buildProviderSummary(
      passwordResetState,
      passwordResetEnabled,
    ),
  };

  const managedMediaConfigured =
    objectStorageState.configured &&
    mediaDeliveryState.configured &&
    mediaClassifierState.configured &&
    mediaOcrState.configured;
  const managedMediaReady =
    objectStorageState.ready &&
    mediaDeliveryState.ready &&
    mediaClassifierState.ready &&
    mediaOcrState.ready;

  const capabilities = appCapabilitiesSchema.parse({
    schemaVersion: APP_CAPABILITIES_SCHEMA_VERSION,
    managedAvatars: buildProviderCapability({
      sourceSupported: true,
      configured: managedMediaConfigured,
      ready: managedMediaReady,
      enabled: socialMediaEnabled,
    }),
    workoutPostImages: buildProviderCapability({
      sourceSupported: true,
      configured: managedMediaConfigured,
      ready: managedMediaReady,
      enabled: socialMediaEnabled,
    }),
    mediaModeration: buildProviderCapability({
      sourceSupported: true,
      configured: mediaClassifierState.configured && mediaOcrState.configured,
      ready: mediaClassifierState.ready && mediaOcrState.ready,
      enabled: socialMediaEnabled,
    }),
    immutableMediaDelivery: buildProviderCapability({
      sourceSupported: true,
      configured: mediaDeliveryState.configured,
      ready: mediaDeliveryState.ready,
      enabled: socialMediaEnabled,
    }),
    passwordReset: buildProviderCapability({
      sourceSupported: true,
      configured: passwordResetState.configured,
      ready: passwordResetState.ready,
      enabled: passwordResetEnabled,
    }),
  });

  return {
    ...(objectStorageProvider ? { objectStorageProvider } : {}),
    ...(mediaDeliveryProvider ? { mediaDeliveryProvider } : {}),
    mediaClassifierProvider,
    mediaOcrProvider,
    passwordResetDelivery,
    configurationSummary,
    capabilities,
  };
};
