import type { RepositoryDb } from '../../db/repository.js';
import type {
  PushDeliveryTransport,
  PushProvider,
} from '../../modules/push-delivery/contracts.js';
import { createPushDeviceRegistrationStore } from '../../modules/push-delivery/registration-store.js';
import { PushDeliveryOutboxRepository } from '../../repositories/push-delivery-outbox-repository.js';

import {
  PushDeliveryWorker,
  type PushDeliveryWorkerOptions,
} from './push-delivery-worker.js';

export * from './apns-transport.js';
export * from './configured-transports.js';
export * from './fcm-transport.js';
export * from './push-delivery-worker.js';

export type CreatePushDeliveryWorkerOptions = PushDeliveryWorkerOptions & {
  registrationLeaseMs?: number;
};

export const createPushDeliveryWorker = (
  db: RepositoryDb,
  transports: ReadonlyMap<PushProvider, PushDeliveryTransport>,
  options: CreatePushDeliveryWorkerOptions = {},
): PushDeliveryWorker => {
  const { registrationLeaseMs, ...workerOptions } = options;
  const registrationStoreOptions = {
    ...(registrationLeaseMs === undefined
      ? {}
      : { leaseMs: registrationLeaseMs }),
    ...(options.now === undefined ? {} : { now: options.now }),
  };

  return new PushDeliveryWorker(
    new PushDeliveryOutboxRepository(db),
    createPushDeviceRegistrationStore(db, registrationStoreOptions),
    transports,
    workerOptions,
  );
};
