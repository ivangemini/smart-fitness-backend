from pathlib import Path


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"{label}: expected one match, found {count}")
    return text.replace(old, new, 1)


def replace_section(text: str, start: str, end: str, replacement: str, label: str) -> str:
    start_index = text.find(start)
    if start_index < 0:
        raise SystemExit(f"{label}: start missing")
    end_index = text.find(end, start_index)
    if end_index < 0:
        raise SystemExit(f"{label}: end missing")
    return text[:start_index] + replacement + text[end_index:]


provider_env_path = Path('src/config/provider-env.ts')
provider_env = provider_env_path.read_text()
provider_env = replace_once(
    provider_env,
    "import { z } from 'zod';\n",
    """import { z } from 'zod';

import {
  amazonRekognitionEnvSchema,
  requireAmazonRekognitionRuntimeSettings,
} from './amazon-rekognition-env.js';
""",
    'provider env import',
)
provider_env = replace_once(
    provider_env,
    """  MEDIA_CLASSIFIER_PROVIDER: z
    .enum(['unavailable', 'memory', 'external_http'])
    .default('unavailable'),
  MEDIA_CLASSIFIER_ENDPOINT_URL: optionalUrl,
  MEDIA_CLASSIFIER_API_KEY: optionalTrimmedString,
  MEDIA_CLASSIFIER_MODEL: optionalTrimmedString,
""",
    """  MEDIA_CLASSIFIER_PROVIDER: z
    .enum(['unavailable', 'memory', 'amazon_rekognition'])
    .default('unavailable'),
""",
    'classifier schema',
)
provider_env = replace_once(
    provider_env,
    """  MEDIA_OCR_PROVIDER: z
    .enum(['unavailable', 'memory', 'external_http'])
    .default('unavailable'),
  MEDIA_OCR_ENDPOINT_URL: optionalUrl,
  MEDIA_OCR_API_KEY: optionalTrimmedString,
  MEDIA_OCR_MODEL: optionalTrimmedString,
""",
    """  MEDIA_OCR_PROVIDER: z
    .enum(['unavailable', 'memory', 'amazon_rekognition'])
    .default('unavailable'),
""",
    'ocr schema',
)
provider_env = replace_once(
    provider_env,
    """  PASSWORD_RESET_DELIVERY_MAX_ATTEMPTS: z.coerce
    .number()
    .int()
    .min(1)
    .max(3)
    .default(1),
});
""",
    """  PASSWORD_RESET_DELIVERY_MAX_ATTEMPTS: z.coerce
    .number()
    .int()
    .min(1)
    .max(3)
    .default(1),
}).merge(amazonRekognitionEnvSchema);
""",
    'schema merge',
)
provider_env = replace_once(
    provider_env,
    """  if (value.MEDIA_CLASSIFIER_PROVIDER === 'external_http') {
    requireFields(context, [
      ['MEDIA_CLASSIFIER_ENDPOINT_URL', value.MEDIA_CLASSIFIER_ENDPOINT_URL],
      ['MEDIA_CLASSIFIER_API_KEY', value.MEDIA_CLASSIFIER_API_KEY],
      ['MEDIA_CLASSIFIER_MODEL', value.MEDIA_CLASSIFIER_MODEL],
    ]);
  }
  if (value.MEDIA_OCR_PROVIDER === 'external_http') {
    requireFields(context, [
      ['MEDIA_OCR_ENDPOINT_URL', value.MEDIA_OCR_ENDPOINT_URL],
      ['MEDIA_OCR_API_KEY', value.MEDIA_OCR_API_KEY],
      ['MEDIA_OCR_MODEL', value.MEDIA_OCR_MODEL],
    ]);
  }

""",
    """  if (
    value.MEDIA_CLASSIFIER_PROVIDER === 'amazon_rekognition' ||
    value.MEDIA_OCR_PROVIDER === 'amazon_rekognition'
  ) {
    requireAmazonRekognitionRuntimeSettings(value, context);
  }

""",
    'provider requirements',
)
provider_env = replace_once(
    provider_env,
    """  requireHttps(
    context,
    'MEDIA_CLASSIFIER_ENDPOINT_URL',
    value.MEDIA_CLASSIFIER_ENDPOINT_URL,
  );
  requireHttps(context, 'MEDIA_OCR_ENDPOINT_URL', value.MEDIA_OCR_ENDPOINT_URL);

""",
    '',
    'remove arbitrary provider URLs',
)
provider_env = replace_once(
    provider_env,
    """  rejectUnavailableSourceAdapter(
    context,
    'MEDIA_CLASSIFIER_PROVIDER',
    value.MEDIA_CLASSIFIER_PROVIDER === 'external_http',
  );
  rejectUnavailableSourceAdapter(
    context,
    'MEDIA_OCR_PROVIDER',
    value.MEDIA_OCR_PROVIDER === 'external_http',
  );
""",
    '',
    'remove source rejection',
)
provider_env_path.write_text(provider_env)


runtime_path = Path('src/app/provider-runtime.ts')
runtime = runtime_path.read_text()
runtime = replace_once(
    runtime,
    """import {
  disabledPasswordResetDelivery,
  type PasswordResetDelivery,
} from '../services/auth/index.js';
""",
    """import {
  disabledPasswordResetDelivery,
  type PasswordResetDelivery,
} from '../services/auth/index.js';
import {
  createConfiguredRekognitionProviders,
  type RekognitionProviderRuntimeOverrides,
} from './rekognition-provider-runtime.js';
""",
    'runtime helper import',
)
runtime = replace_once(
    runtime,
    """  mediaOcrProvider?: MediaOcrProvider;
  passwordResetDelivery?: PasswordResetDelivery;
};
""",
    """  mediaOcrProvider?: MediaOcrProvider;
  passwordResetDelivery?: PasswordResetDelivery;
  providerHttpTransport?: RekognitionProviderRuntimeOverrides['providerHttpTransport'];
};
""",
    'runtime override',
)
runtime = replace_section(
    runtime,
    'const mediaClassifierConfigured =',
    'const passwordResetDeliveryConfigured =',
    '',
    'remove generic configured helpers',
)
runtime = replace_once(
    runtime,
    """  const mediaClassifierProvider =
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
""",
    """  const rekognitionProviders = createConfiguredRekognitionProviders(
    config,
    overrides.providerHttpTransport
      ? { providerHttpTransport: overrides.providerHttpTransport }
      : {},
  );
  const mediaClassifierProvider =
    overrides.mediaClassifierProvider ??
    rekognitionProviders.classifierProvider ??
    new UnavailableMediaClassifierProvider();
  const mediaClassifierState: ProviderState = {
    configured:
      overrides.mediaClassifierProvider !== undefined ||
      rekognitionProviders.classifierConfigured,
    ready:
      overrides.mediaClassifierProvider !== undefined ||
      rekognitionProviders.classifierProvider !== undefined,
  };

  const mediaOcrProvider =
    overrides.mediaOcrProvider ??
    rekognitionProviders.ocrProvider ??
    new UnavailableMediaOcrProvider();
  const mediaOcrState: ProviderState = {
    configured:
      overrides.mediaOcrProvider !== undefined ||
      rekognitionProviders.ocrConfigured,
    ready:
      overrides.mediaOcrProvider !== undefined ||
      rekognitionProviders.ocrProvider !== undefined,
  };
""",
    'runtime providers',
)
runtime_path.write_text(runtime)


provider_test_path = Path('src/config/provider-env.test.ts')
provider_test = provider_test_path.read_text()
provider_test = replace_once(
    provider_test,
    "import { ZodError } from 'zod';\n\n",
    '',
    'remove Zod import',
)
provider_test = replace_section(
    provider_test,
    'const completeManagedMediaEnv',
    "describe('provider environment validation'",
    """const completeManagedMediaEnv = (): NodeJS.ProcessEnv => ({
  PRIVATE_OBJECT_STORAGE_PROVIDER: 's3_compatible',
  PRIVATE_OBJECT_STORAGE_ENDPOINT_URL: 'https://storage.example.test',
  PRIVATE_OBJECT_STORAGE_REGION: 'test-region-1',
  PRIVATE_OBJECT_STORAGE_BUCKET: 'private-media-test',
  PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID: 'configured-access-key',
  PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'configured-secret-key',
  IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 's3_compatible',
  IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL: 'https://delivery-origin.example.test',
  IMMUTABLE_MEDIA_DELIVERY_REGION: 'test-region-1',
  IMMUTABLE_MEDIA_DELIVERY_BUCKET: 'public-media-test',
  IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL: 'https://media.example.test',
  IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID: 'configured-access-key',
  IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: 'configured-secret-key',
  MEDIA_CLASSIFIER_PROVIDER: 'amazon_rekognition',
  MEDIA_OCR_PROVIDER: 'amazon_rekognition',
  AMAZON_REKOGNITION_REGION: 'eu-west-1',
  AMAZON_REKOGNITION_ACCESS_KEY_ID: 'AKIDEXAMPLE',
  AMAZON_REKOGNITION_SECRET_ACCESS_KEY: 'configured-rekognition-secret',
});

""",
    'provider test fixture',
)
provider_test = replace_section(
    provider_test,
    "  it('recognizes storage and delivery support while rejecting remaining gaps'",
    '\n});',
    """  it('accepts complete selected provider configuration when explicitly enabled', () => {
    const env = loadEnv({
      ...baseProductionEnv(),
      ...completeManagedMediaEnv(),
      SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
    });

    expect(env.MEDIA_CLASSIFIER_PROVIDER).toBe('amazon_rekognition');
    expect(env.MEDIA_OCR_PROVIDER).toBe('amazon_rekognition');
    expect(env.SOCIAL_MEDIA_UPLOADS_ENABLED).toBe(true);
  });

  it('rejects incomplete enabled Rekognition configuration', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        ...completeManagedMediaEnv(),
        SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
        AMAZON_REKOGNITION_SECRET_ACCESS_KEY: '',
      }),
    ).toThrow(/required for the enabled capability/u);
  });

  it('rejects unsupported regions and reflective credential shapes', () => {
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        ...completeManagedMediaEnv(),
        SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
        AMAZON_REKOGNITION_REGION: 'not-a-real-region',
      }),
    ).toThrow();
    expect(() =>
      loadEnv({
        ...baseProductionEnv(),
        ...completeManagedMediaEnv(),
        SOCIAL_MEDIA_UPLOADS_ENABLED: 'true',
        AMAZON_REKOGNITION_SECRET_ACCESS_KEY: 'unsafe\\nsecret',
      }),
    ).toThrow(/invalid/u);
  });
""",
    'provider validation tests',
)
provider_test_path.write_text(provider_test)


runtime_test_path = Path('src/app/provider-runtime.test.ts')
runtime_test = runtime_test_path.read_text()
runtime_test = replace_section(
    runtime_test,
    'const configuredExternalSettings',
    "describe('provider composition runtime'",
    """const configuredProviderSettings: Partial<AppConfig> = {
  NODE_ENV: 'production',
  PRIVATE_OBJECT_STORAGE_PROVIDER: 's3_compatible',
  PRIVATE_OBJECT_STORAGE_ENDPOINT_URL: 'https://storage.example.test',
  PRIVATE_OBJECT_STORAGE_REGION: 'test-region-1',
  PRIVATE_OBJECT_STORAGE_BUCKET: 'private-media-test',
  PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID: 'private-access',
  PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'private-secret',
  IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 's3_compatible',
  IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL: 'https://origin.example.test',
  IMMUTABLE_MEDIA_DELIVERY_REGION: 'test-region-1',
  IMMUTABLE_MEDIA_DELIVERY_BUCKET: 'public-media-test',
  IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL: 'https://media.example.test',
  IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID: 'delivery-access',
  IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: 'delivery-secret',
  MEDIA_CLASSIFIER_PROVIDER: 'amazon_rekognition',
  MEDIA_OCR_PROVIDER: 'amazon_rekognition',
  AMAZON_REKOGNITION_REGION: 'eu-west-1',
  AMAZON_REKOGNITION_ACCESS_KEY_ID: 'AKIDEXAMPLE',
  AMAZON_REKOGNITION_SECRET_ACCESS_KEY: 'rekognition-secret',
  PASSWORD_RESET_DELIVERY_PROVIDER: 'external_http',
  PASSWORD_RESET_DELIVERY_ENDPOINT_URL: 'https://mail.example.test',
  PASSWORD_RESET_DELIVERY_API_KEY: 'mail-secret',
  PASSWORD_RESET_FROM_ADDRESS: 'no-reply@example.test',
  PASSWORD_RESET_APP_LINK_BASE_URL: 'https://app.example.test/reset',
};

""",
    'runtime test fixture',
)
runtime_test = runtime_test.replace(
    'createProviderRuntime(configuredExternalSettings)',
    'createProviderRuntime(configuredProviderSettings)',
)
runtime_test = replace_once(
    runtime_test,
    """    expect(runtime.capabilities.immutableMediaDelivery.ready).toBe(true);
    expect(runtime.capabilities.managedAvatars.ready).toBe(false);
""",
    """    expect(runtime.configurationSummary.mediaClassifier).toMatchObject({
      configured: true,
      ready: true,
      enabled: false,
      state: 'disabled',
    });
    expect(runtime.configurationSummary.ocr).toMatchObject({
      configured: true,
      ready: true,
      enabled: false,
      state: 'disabled',
    });
    expect(runtime.capabilities.immutableMediaDelivery.ready).toBe(true);
    expect(runtime.capabilities.managedAvatars.ready).toBe(true);
""",
    'runtime readiness expectation',
)
runtime_test = replace_once(
    runtime_test,
    """    expect(summary).not.toContain('delivery-secret');
    expect(summary).not.toContain('storage.example.test');
""",
    """    expect(summary).not.toContain('delivery-secret');
    expect(summary).not.toContain('rekognition-secret');
    expect(summary).not.toContain('AKIDEXAMPLE');
    expect(summary).not.toContain('eu-west-1');
    expect(summary).not.toContain('storage.example.test');
""",
    'runtime redaction expectation',
)
runtime_test = replace_once(
    runtime_test,
    """      IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: 'delivery-secret',
    });
""",
    """      IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: 'delivery-secret',
      MEDIA_CLASSIFIER_PROVIDER: 'amazon_rekognition',
      MEDIA_OCR_PROVIDER: 'amazon_rekognition',
      AMAZON_REKOGNITION_REGION: 'eu-west-1',
      AMAZON_REKOGNITION_ACCESS_KEY_ID: 'AKIDEXAMPLE',
    });
""",
    'runtime incomplete settings',
)
runtime_test = replace_once(
    runtime_test,
    """    expect(runtime.configurationSummary.immutableMediaDelivery).toMatchObject({
      configured: false,
      ready: false,
    });
""",
    """    expect(runtime.configurationSummary.immutableMediaDelivery).toMatchObject({
      configured: false,
      ready: false,
    });
    expect(runtime.configurationSummary.mediaClassifier).toMatchObject({
      configured: false,
      ready: false,
    });
    expect(runtime.configurationSummary.ocr).toMatchObject({
      configured: false,
      ready: false,
    });
""",
    'runtime incomplete expectations',
)
runtime_test_path.write_text(runtime_test)


readiness_test_path = Path('src/scripts/social-media-worker-readiness.test.ts')
readiness_test = readiness_test_path.read_text()
readiness_test = replace_once(
    readiness_test,
    """const validEnv = (): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'test-access-token-secret-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-at-least-32-characters',
});
""",
    """const validEnv = (): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'test-access-token-secret-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-at-least-32-characters',
});

const configuredEnv = (): NodeJS.ProcessEnv => ({
  ...validEnv(),
  PRIVATE_OBJECT_STORAGE_PROVIDER: 's3_compatible',
  PRIVATE_OBJECT_STORAGE_ENDPOINT_URL: 'https://storage.example.test',
  PRIVATE_OBJECT_STORAGE_REGION: 'test-region-1',
  PRIVATE_OBJECT_STORAGE_BUCKET: 'private-media-test',
  PRIVATE_OBJECT_STORAGE_ACCESS_KEY_ID: 'private-access',
  PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'private-secret',
  IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 's3_compatible',
  IMMUTABLE_MEDIA_DELIVERY_ENDPOINT_URL: 'https://origin.example.test',
  IMMUTABLE_MEDIA_DELIVERY_REGION: 'test-region-1',
  IMMUTABLE_MEDIA_DELIVERY_BUCKET: 'public-media-test',
  IMMUTABLE_MEDIA_DELIVERY_PUBLIC_BASE_URL: 'https://media.example.test',
  IMMUTABLE_MEDIA_DELIVERY_ACCESS_KEY_ID: 'delivery-access',
  IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: 'delivery-secret',
  MEDIA_CLASSIFIER_PROVIDER: 'amazon_rekognition',
  MEDIA_OCR_PROVIDER: 'amazon_rekognition',
  AMAZON_REKOGNITION_REGION: 'eu-west-1',
  AMAZON_REKOGNITION_ACCESS_KEY_ID: 'AKIDEXAMPLE',
  AMAZON_REKOGNITION_SECRET_ACCESS_KEY: 'rekognition-secret',
});
""",
    'readiness fixture',
)
readiness_test = replace_once(
    readiness_test,
    """  it('rejects all command-line arguments', () => {
""",
    """  it('marks every media worker operation ready from complete source configuration', () => {
    const manifest = runSocialMediaWorkerReadiness([], configuredEnv());

    expect(manifest.cleanup.state).toBe('ready');
    expect(manifest.deliveryProcess.state).toBe('ready');
    expect(manifest.deliveryRecovery.state).toBe('ready');
    expect(manifest.moderationProcess.state).toBe('ready');
    expect(manifest.moderationRecovery.state).toBe('ready');
    expect(manifest.uploadExpiry.state).toBe('ready');
    expect(JSON.stringify(manifest)).not.toMatch(
      /endpoint|bucket|region|secret|access|token/u,
    );
  });

  it('rejects all command-line arguments', () => {
""",
    'readiness complete test',
)
readiness_test_path.write_text(readiness_test)
