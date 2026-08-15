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

export const createPushDeliveryWorker = (
  db: RepositoryDb,
  transports: ReadonlyMap<PushProvider, PushDeliveryTransport>,
  options: PushDeliveryWorkerOptions = {},
): PushDeliveryWorker =>
  new PushDeliveryWorker(
    new PushDeliveryOutboxRepository(db),
    createPushDeviceRegistrationStore(db),
    transports,
    options,
  );
