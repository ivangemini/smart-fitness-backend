import { describe, expect, it } from 'vitest';

import { readPushDeliveryConfig } from './push-delivery-env.js';

describe('readPushDeliveryConfig', () => {
  it('is fail-closed by default even when credentials are present', () => {
    expect(
      readPushDeliveryConfig({
        PUSH_APNS_ENABLED: 'true',
        PUSH_APNS_TEAM_ID: 'team',
        PUSH_APNS_KEY_ID: 'key',
        PUSH_APNS_BUNDLE_ID: 'bundle',
        PUSH_APNS_PRIVATE_KEY: 'secret',
      }),
    ).toEqual({ enabled: false, providers: [] });
  });

  it('requires at least one explicitly enabled provider', () => {
    expect(() =>
      readPushDeliveryConfig({ PUSH_DELIVERY_ENABLED: 'true' }),
    ).toThrow('push_delivery_enabled_without_provider');
  });

  it('parses APNs configuration and restores escaped newlines', () => {
    expect(
      readPushDeliveryConfig({
        PUSH_DELIVERY_ENABLED: 'true',
        PUSH_APNS_ENABLED: 'true',
        PUSH_APNS_TEAM_ID: 'team',
        PUSH_APNS_KEY_ID: 'key',
        PUSH_APNS_BUNDLE_ID: 'com.example.app',
        PUSH_APNS_PRIVATE_KEY: 'line-1\\nline-2',
        PUSH_APNS_ENVIRONMENT: 'development',
      }),
    ).toEqual({
      enabled: true,
      providers: [
        {
          provider: 'apns',
          teamId: 'team',
          keyId: 'key',
          bundleId: 'com.example.app',
          privateKey: 'line-1\nline-2',
          environment: 'development',
        },
      ],
    });
  });

  it('requires all enabled FCM credentials', () => {
    expect(() =>
      readPushDeliveryConfig({
        PUSH_DELIVERY_ENABLED: 'true',
        PUSH_FCM_ENABLED: 'true',
        PUSH_FCM_PROJECT_ID: 'project',
      }),
    ).toThrow('missing_push_config_push_fcm_client_email');
  });
});
