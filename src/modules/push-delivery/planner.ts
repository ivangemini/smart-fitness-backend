import type {
  PushDeliveryMessage,
  PushDeliveryResult,
  PushDeliveryTransport,
  PushDeviceRegistration,
} from './contracts.js';

export type PushDeliveryAttempt = {
  deviceId: string;
  provider: PushDeviceRegistration['provider'];
  result: PushDeliveryResult;
};

export type PushDeliveryPlanResult = {
  attempts: PushDeliveryAttempt[];
  delivered: number;
  invalidTokens: string[];
  retryableFailures: number;
  permanentFailures: number;
};

export async function deliverPushMessage(
  registrations: readonly PushDeviceRegistration[],
  transports: ReadonlyMap<
    PushDeviceRegistration['provider'],
    PushDeliveryTransport
  >,
  message: PushDeliveryMessage,
): Promise<PushDeliveryPlanResult> {
  const attempts: PushDeliveryAttempt[] = [];
  const invalidTokens: string[] = [];
  let delivered = 0;
  let retryableFailures = 0;
  let permanentFailures = 0;

  for (const registration of registrations) {
    if (registration.userId !== message.userId) continue;
    const transport = transports.get(registration.provider);
    if (!transport || transport.provider !== registration.provider) {
      permanentFailures += 1;
      attempts.push({
        deviceId: registration.deviceId,
        provider: registration.provider,
        result: { status: 'permanent_failure', code: 'provider_unavailable' },
      });
      continue;
    }

    const result = await transport.send(registration.token, message);
    attempts.push({
      deviceId: registration.deviceId,
      provider: registration.provider,
      result,
    });

    if (result.status === 'delivered') delivered += 1;
    if (result.status === 'retryable_failure') retryableFailures += 1;
    if (result.status === 'permanent_failure') permanentFailures += 1;
    if (result.status === 'invalid_token') {
      invalidTokens.push(registration.deviceId);
    }
  }

  return {
    attempts,
    delivered,
    invalidTokens,
    retryableFailures,
    permanentFailures,
  };
}
