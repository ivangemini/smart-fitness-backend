import type { AppConfig } from '../config/env.js';
import { readResendPasswordResetRuntimeSettings } from '../config/provider-env.js';
import {
  FetchProviderHttpTransport,
  type ProviderHttpTransport,
} from '../modules/provider-http/index.js';
import { createResendPasswordResetDelivery } from '../modules/resend-password-reset/index.js';
import type { PasswordResetDelivery } from '../services/auth/index.js';

export type ResendProviderRuntimeOverrides = {
  providerHttpTransport?: ProviderHttpTransport;
};

export type ConfiguredResendPasswordResetDelivery = {
  configured: boolean;
  delivery?: PasswordResetDelivery;
};

export const createConfiguredResendPasswordResetDelivery = (
  config: Partial<AppConfig>,
  overrides: ResendProviderRuntimeOverrides = {},
): ConfiguredResendPasswordResetDelivery => {
  const settings = readResendPasswordResetRuntimeSettings(config);
  if (!settings) return { configured: false };

  return {
    configured: true,
    delivery: createResendPasswordResetDelivery({
      ...settings,
      transport:
        overrides.providerHttpTransport ?? new FetchProviderHttpTransport(),
    }),
  };
};
