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
  registrationLeaseMs?: number;
};

export type PushProviderReadiness = {
  selected: boolean;
  credentialFieldsPresent: boolean;
  configurationValid: boolean;
};

export type PushDeliveryEnvironmentReadiness = {
  enabled: boolean;
  registrationLeaseMs?: number;
  providers: {
    apns: PushProviderReadiness;
    fcm: PushProviderReadiness;
  };
  selectedProviderCount: number;
  providerConfigurationReady: boolean;
  readyToDeliver: boolean;
};

type Env = Record<string, string | undefined>;

const enabled = (value: string | undefined): boolean =>
  value?.trim().toLowerCase() === 'true';

const required = (env: Env, key: string): string => {
  const value = env[key]?.trim();
  if (!value) throw new Error(`missing_push_config_${key.toLowerCase()}`);
  return value.replace(/\\n/g, '\n');
};

const optionalPositiveInteger = (env: Env, key: string): number | undefined => {
  const raw = env[key]?.trim();
  if (!raw) return undefined;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`invalid_push_config_${key.toLowerCase()}`);
  }
  return value;
};

const present = (value: string | undefined): boolean =>
  Boolean(value?.trim());

const providerReadiness = (
  selected: boolean,
  requiredValues: (string | undefined)[],
  extraValid = true,
): PushProviderReadiness => {
  const credentialFieldsPresent = requiredValues.every(present);
  return {
    selected,
    credentialFieldsPresent,
    configurationValid: !selected || (credentialFieldsPresent && extraValid),
  };
};

export function readPushDeliveryEnvironmentReadiness(
  env: Env,
): PushDeliveryEnvironmentReadiness {
  const deliveryEnabled = enabled(env.PUSH_DELIVERY_ENABLED);
  const apnsSelected = enabled(env.PUSH_APNS_ENABLED);
  const fcmSelected = enabled(env.PUSH_FCM_ENABLED);
  const registrationLeaseMs = optionalPositiveInteger(
    env,
    'PUSH_REGISTRATION_LEASE_MS',
  );
  const apnsEnvironment = env.PUSH_APNS_ENVIRONMENT?.trim().toLowerCase();
  const apnsEnvironmentValid =
    !apnsEnvironment ||
    apnsEnvironment === 'development' ||
    apnsEnvironment === 'production';

  const apns = providerReadiness(
    apnsSelected,
    [
      env.PUSH_APNS_TEAM_ID,
      env.PUSH_APNS_KEY_ID,
      env.PUSH_APNS_BUNDLE_ID,
      env.PUSH_APNS_PRIVATE_KEY,
    ],
    apnsEnvironmentValid,
  );
  const fcm = providerReadiness(fcmSelected, [
    env.PUSH_FCM_PROJECT_ID,
    env.PUSH_FCM_CLIENT_EMAIL,
    env.PUSH_FCM_PRIVATE_KEY,
  ]);
  const selectedProviderCount = Number(apnsSelected) + Number(fcmSelected);
  const providerConfigurationReady =
    selectedProviderCount > 0 &&
    (!apnsSelected || apns.configurationValid) &&
    (!fcmSelected || fcm.configurationValid);

  return {
    enabled: deliveryEnabled,
    ...(registrationLeaseMs === undefined ? {} : { registrationLeaseMs }),
    providers: { apns, fcm },
    selectedProviderCount,
    providerConfigurationReady,
    readyToDeliver: deliveryEnabled && providerConfigurationReady,
  };
}

export function readPushDeliveryConfig(env: Env): PushDeliveryConfig {
  if (!enabled(env.PUSH_DELIVERY_ENABLED)) {
    return { enabled: false, providers: [] };
  }

  const registrationLeaseMs = optionalPositiveInteger(
    env,
    'PUSH_REGISTRATION_LEASE_MS',
  );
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

  return {
    enabled: true,
    providers,
    ...(registrationLeaseMs === undefined ? {} : { registrationLeaseMs }),
  };
}
