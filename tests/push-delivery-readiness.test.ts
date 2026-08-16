import { describe, expect, it } from 'vitest';

import {
  readPushDeliveryConfig,
  readPushDeliveryEnvironmentReadiness,
} from '../src/config/push-delivery-env.js';
import { runPushDeliveryReadiness } from '../src/scripts/push-delivery-readiness.js';

const apnsEnv = {
  PUSH_APNS_ENABLED: 'true',
  PUSH_APNS_TEAM_ID: 'TEAM-SENTINEL',
  PUSH_APNS_KEY_ID: 'KEY-SENTINEL',
  PUSH_APNS_BUNDLE_ID: 'com.example.sentinel',
  PUSH_APNS_PRIVATE_KEY: 'PRIVATE-APNS-SENTINEL',
};

const fcmEnv = {
  PUSH_FCM_ENABLED: 'true',
  PUSH_FCM_PROJECT_ID: 'PROJECT-SENTINEL',
  PUSH_FCM_CLIENT_EMAIL: 'sentinel@example.invalid',
  PUSH_FCM_PRIVATE_KEY: 'PRIVATE-FCM-SENTINEL',
};

describe('push delivery rollout readiness', () => {
  it('keeps disabled placeholder configuration safe and not ready', () => {
    expect(
      readPushDeliveryEnvironmentReadiness({
        PUSH_DELIVERY_ENABLED: 'false',
        PUSH_APNS_ENABLED: 'false',
        PUSH_APNS_TEAM_ID: '',
        PUSH_APNS_KEY_ID: '',
        PUSH_APNS_BUNDLE_ID: '',
        PUSH_APNS_PRIVATE_KEY: '',
        PUSH_FCM_ENABLED: 'false',
        PUSH_FCM_PROJECT_ID: '',
        PUSH_FCM_CLIENT_EMAIL: '',
        PUSH_FCM_PRIVATE_KEY: '',
      }),
    ).toMatchObject({
      enabled: false,
      selectedProviderCount: 0,
      providerConfigurationReady: false,
      readyToDeliver: false,
    });
  });

  it('reports prepared APNs material before the master switch is enabled', () => {
    const readiness = readPushDeliveryEnvironmentReadiness({
      PUSH_DELIVERY_ENABLED: 'false',
      ...apnsEnv,
    });

    expect(readiness.providers.apns).toEqual({
      selected: true,
      credentialFieldsPresent: true,
      configurationValid: true,
    });
    expect(readiness.providerConfigurationReady).toBe(true);
    expect(readiness.readyToDeliver).toBe(false);
  });

  it('reports prepared FCM material before the master switch is enabled', () => {
    const readiness = readPushDeliveryEnvironmentReadiness({
      PUSH_DELIVERY_ENABLED: 'false',
      ...fcmEnv,
    });

    expect(readiness.providers.fcm.configurationValid).toBe(true);
    expect(readiness.providerConfigurationReady).toBe(true);
    expect(readiness.readyToDeliver).toBe(false);
  });

  it('requires every selected provider to be complete', () => {
    const readiness = readPushDeliveryEnvironmentReadiness({
      PUSH_DELIVERY_ENABLED: 'true',
      ...apnsEnv,
      PUSH_FCM_ENABLED: 'true',
      PUSH_FCM_PROJECT_ID: 'project',
    });

    expect(readiness.selectedProviderCount).toBe(2);
    expect(readiness.providers.fcm.credentialFieldsPresent).toBe(false);
    expect(readiness.providerConfigurationReady).toBe(false);
    expect(readiness.readyToDeliver).toBe(false);
  });

  it('rejects an invalid selected APNs environment in readiness and runtime config', () => {
    const env = {
      PUSH_DELIVERY_ENABLED: 'true',
      ...apnsEnv,
      PUSH_APNS_ENVIRONMENT: 'invalid',
    };

    expect(
      readPushDeliveryEnvironmentReadiness(env).providers.apns,
    ).toMatchObject({
      selected: true,
      credentialFieldsPresent: true,
      configurationValid: false,
    });
    expect(() => readPushDeliveryConfig(env)).toThrow(
      'invalid_push_apns_environment',
    );
  });

  it('becomes deliverable only when the master switch and provider material are ready', () => {
    const readiness = readPushDeliveryEnvironmentReadiness({
      PUSH_DELIVERY_ENABLED: 'true',
      PUSH_REGISTRATION_LEASE_MS: '3600000',
      ...apnsEnv,
      ...fcmEnv,
    });

    expect(readiness).toMatchObject({
      enabled: true,
      registrationLeaseMs: 3_600_000,
      selectedProviderCount: 2,
      providerConfigurationReady: true,
      readyToDeliver: true,
    });
  });

  it('never emits provider credential values in the readiness manifest', () => {
    const manifest = runPushDeliveryReadiness({
      PUSH_DELIVERY_ENABLED: 'false',
      ...apnsEnv,
      ...fcmEnv,
    });
    const serialized = JSON.stringify(manifest);

    for (const forbidden of [
      'TEAM-SENTINEL',
      'KEY-SENTINEL',
      'com.example.sentinel',
      'PRIVATE-APNS-SENTINEL',
      'PROJECT-SENTINEL',
      'sentinel@example.invalid',
      'PRIVATE-FCM-SENTINEL',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
    expect(manifest).toMatchObject({
      readinessSchemaVersion: 1,
      capability: 'push_delivery',
      providerConfigurationReady: true,
      readyToDeliver: false,
    });
  });

  it('preserves escaped multiline provider keys in the strict runtime config', () => {
    const config = readPushDeliveryConfig({
      PUSH_DELIVERY_ENABLED: 'true',
      ...apnsEnv,
      PUSH_APNS_PRIVATE_KEY: 'line1\\nline2',
    });

    expect(config.providers[0]).toMatchObject({
      provider: 'apns',
      privateKey: 'line1\nline2',
    });
  });
});
