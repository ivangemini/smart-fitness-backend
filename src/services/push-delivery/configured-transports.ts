import type {
  PushDeliveryTransport,
  PushProvider,
} from '../../modules/push-delivery/contracts.js';
import {
  readPushDeliveryConfig,
  type PushDeliveryConfig,
} from '../../config/push-delivery-env.js';
import { ApnsPushDeliveryTransport } from './apns-transport.js';
import {
  FcmPushDeliveryTransport,
  GoogleServiceAccountTokenProvider,
} from './fcm-transport.js';

export function createConfiguredPushTransports(
  config: PushDeliveryConfig,
): ReadonlyMap<PushProvider, PushDeliveryTransport> {
  const transports = new Map<PushProvider, PushDeliveryTransport>();
  if (!config.enabled) return transports;

  for (const provider of config.providers) {
    if (provider.provider === 'apns') {
      transports.set(
        'apns',
        new ApnsPushDeliveryTransport({
          teamId: provider.teamId,
          keyId: provider.keyId,
          bundleId: provider.bundleId,
          privateKey: provider.privateKey,
          environment: provider.environment,
        }),
      );
      continue;
    }

    transports.set(
      'fcm',
      new FcmPushDeliveryTransport({
        projectId: provider.projectId,
        accessTokenProvider: new GoogleServiceAccountTokenProvider({
          credentials: {
            clientEmail: provider.clientEmail,
            privateKey: provider.privateKey,
          },
        }),
      }),
    );
  }

  return transports;
}

export const createPushTransportsFromEnv = (
  env: Record<string, string | undefined> = process.env,
): ReadonlyMap<PushProvider, PushDeliveryTransport> =>
  createConfiguredPushTransports(readPushDeliveryConfig(env));
