export type PushDeliveryProviderConfig =
  | {
      provider: 'apns';
      teamId: string;
      keyId: string;
      bundleId: string;
      privateKey: string;
      environment: 'development' | 'production';
    }
  | {
      provider: 'fcm';
      projectId: string;
      clientEmail: string;
      privateKey: string;
    };

export type PushDeliveryConfig = {
  enabled: boolean;
  providers: PushDeliveryProviderConfig[];
};

type Env = Record<string, string | undefined>;

const enabled = (value: string | undefined): boolean =>
  value?.trim().toLowerCase() === 'true';

const required = (env: Env, key: string): string => {
  const value = env[key]?.trim();
  if (!value) throw new Error(`missing_push_config_${key.toLowerCase()}`);
  return value.replace(/\\n/g, '\n');
};

export function readPushDeliveryConfig(env: Env): PushDeliveryConfig {
  if (!enabled(env.PUSH_DELIVERY_ENABLED)) {
    return { enabled: false, providers: [] };
  }

  const providers: PushDeliveryProviderConfig[] = [];
  if (enabled(env.PUSH_APNS_ENABLED)) {
    const environment = env.PUSH_APNS_ENVIRONMENT?.trim().toLowerCase();
    if (
      environment &&
      environment !== 'development' &&
      environment !== 'production'
    ) {
      throw new Error('invalid_push_apns_environment');
    }
    providers.push({
      provider: 'apns',
      teamId: required(env, 'PUSH_APNS_TEAM_ID'),
      keyId: required(env, 'PUSH_APNS_KEY_ID'),
      bundleId: required(env, 'PUSH_APNS_BUNDLE_ID'),
      privateKey: required(env, 'PUSH_APNS_PRIVATE_KEY'),
      environment: environment === 'development' ? 'development' : 'production',
    });
  }

  if (enabled(env.PUSH_FCM_ENABLED)) {
    providers.push({
      provider: 'fcm',
      projectId: required(env, 'PUSH_FCM_PROJECT_ID'),
      clientEmail: required(env, 'PUSH_FCM_CLIENT_EMAIL'),
      privateKey: required(env, 'PUSH_FCM_PRIVATE_KEY'),
    });
  }

  if (providers.length === 0) {
    throw new Error('push_delivery_enabled_without_provider');
  }

  return { enabled: true, providers };
}
