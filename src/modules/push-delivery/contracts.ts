export type PushPlatform = 'ios' | 'android';
export type PushProvider = 'apns' | 'fcm';

export type PushDeviceRegistration = {
  userId: string;
  deviceId: string;
  platform: PushPlatform;
  provider: PushProvider;
  token: string;
};

export type PushDeliveryMessage = {
  idempotencyKey: string;
  userId: string;
  title: string;
  body: string;
  destination?: string;
};

export type PushDeliveryResult =
  | { status: 'delivered'; providerMessageId?: string }
  | { status: 'retryable_failure'; code: string }
  | { status: 'invalid_token'; code: string }
  | { status: 'permanent_failure'; code: string };

export interface PushDeliveryTransport {
  readonly provider: PushProvider;
  send(
    token: string,
    message: PushDeliveryMessage,
  ): Promise<PushDeliveryResult>;
}

export function validatePushDeviceRegistration(
  input: PushDeviceRegistration,
): PushDeviceRegistration {
  const token = input.token.trim();
  if (token.length < 16 || token.length > 4096) {
    throw new Error('invalid_push_token');
  }

  if (input.platform === 'ios' && input.provider !== 'apns') {
    throw new Error('invalid_push_provider');
  }
  if (input.platform === 'android' && input.provider !== 'fcm') {
    throw new Error('invalid_push_provider');
  }

  return { ...input, token };
}

export function redactPushToken(token: string): string {
  const normalized = token.trim();
  if (normalized.length <= 8) return '[redacted]';
  return `${normalized.slice(0, 4)}…${normalized.slice(-4)}`;
}
