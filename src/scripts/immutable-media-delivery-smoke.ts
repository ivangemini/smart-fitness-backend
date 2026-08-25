import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import { createProviderRuntime } from '../app/provider-runtime.js';
import { loadEnv, type AppConfig } from '../config/env.js';
import {
  buildManagedMediaVariantObjectKey,
  hashManagedMediaBody,
  MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
  type ManagedMediaDeliveryProvider,
} from '../modules/media-delivery/index.js';

const PUBLIC_READ_TIMEOUT_MS = 10_000;
const MAX_PUBLIC_RESPONSE_BYTES = 4 * 1024;
const SYNTHETIC_JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

export const IMMUTABLE_MEDIA_DELIVERY_SMOKE_SCHEMA_VERSION = 1 as const;

export type ImmutableMediaDeliverySmokeFailureStage =
  | 'configuration'
  | 'write'
  | 'metadata'
  | 'public_read'
  | 'cleanup';

export type ImmutableMediaDeliverySmokeEvidence = {
  schemaVersion: typeof IMMUTABLE_MEDIA_DELIVERY_SMOKE_SCHEMA_VERSION;
  feature: 'immutable_media_delivery';
  configured: boolean;
  write: boolean;
  metadata: boolean;
  publicRead: boolean;
  cleanup: boolean;
  ready: boolean;
  failureStage?: ImmutableMediaDeliverySmokeFailureStage;
};

type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export type ImmutableMediaDeliverySmokeDependencies = {
  config?: AppConfig;
  provider?: ManagedMediaDeliveryProvider;
  fetchImpl?: FetchLike;
  createAssetId?: () => string;
};

const readBoundedResponseBytes = async (response: Response): Promise<Buffer> => {
  const declaredLength = response.headers.get('content-length');
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (
      !Number.isSafeInteger(parsedLength) ||
      parsedLength < 0 ||
      parsedLength > MAX_PUBLIC_RESPONSE_BYTES
    ) {
      throw new Error('Public immutable media response exceeded bounds');
    }
  }
  if (!response.body) {
    throw new Error('Public immutable media response body is unavailable');
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_PUBLIC_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error('Public immutable media response exceeded bounds');
    }
    chunks.push(value);
  }

  const result = Buffer.alloc(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    Buffer.from(chunk).copy(result, offset);
    offset += chunk.byteLength;
  }
  return result;
};

const readPublicObject = async (
  url: string,
  fetchImpl: FetchLike,
): Promise<void> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PUBLIC_READ_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.status !== 200) {
      throw new Error('Public immutable media read failed');
    }
    const contentType = response.headers
      .get('content-type')
      ?.split(';')[0]
      ?.trim();
    if (contentType !== 'image/jpeg') {
      throw new Error('Public immutable media content type is invalid');
    }
    if (
      response.headers.get('cache-control') !==
      MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL
    ) {
      throw new Error('Public immutable media cache control is invalid');
    }
    const bytes = await readBoundedResponseBytes(response);
    if (!bytes.equals(SYNTHETIC_JPEG_BYTES)) {
      throw new Error('Public immutable media bytes are invalid');
    }
  } finally {
    clearTimeout(timeout);
  }
};

export const runImmutableMediaDeliverySmoke = async (
  dependencies: ImmutableMediaDeliverySmokeDependencies = {},
): Promise<ImmutableMediaDeliverySmokeEvidence> => {
  const evidence: ImmutableMediaDeliverySmokeEvidence = {
    schemaVersion: IMMUTABLE_MEDIA_DELIVERY_SMOKE_SCHEMA_VERSION,
    feature: 'immutable_media_delivery',
    configured: false,
    write: false,
    metadata: false,
    publicRead: false,
    cleanup: false,
    ready: false,
  };

  let provider = dependencies.provider;
  if (!provider) {
    try {
      const config = dependencies.config ?? loadEnv();
      provider = createProviderRuntime(config).mediaDeliveryProvider;
    } catch {
      evidence.failureStage = 'configuration';
      return evidence;
    }
  }
  if (!provider) {
    evidence.failureStage = 'configuration';
    return evidence;
  }
  evidence.configured = true;

  const contentHash = hashManagedMediaBody(SYNTHETIC_JPEG_BYTES);
  const objectKey = buildManagedMediaVariantObjectKey({
    assetId: (dependencies.createAssetId ?? randomUUID)(),
    variantName: 'smoke',
    contentHash,
  });
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  let wroteObject = false;

  try {
    try {
      await provider.putImmutableObject({
        objectKey,
        contentType: 'image/jpeg',
        body: SYNTHETIC_JPEG_BYTES,
        contentHash,
        cacheControl: MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
      });
      wroteObject = true;
      evidence.write = true;
    } catch {
      evidence.failureStage = 'write';
      return evidence;
    }

    try {
      const metadata = await provider.headImmutableObject(objectKey);
      if (
        !metadata ||
        metadata.contentHash !== contentHash ||
        metadata.contentLength !== SYNTHETIC_JPEG_BYTES.length
      ) {
        throw new Error('Immutable media metadata mismatch');
      }
      evidence.metadata = true;
    } catch {
      evidence.failureStage = 'metadata';
      return evidence;
    }

    try {
      await readPublicObject(provider.buildPublicUrl(objectKey), fetchImpl);
      evidence.publicRead = true;
    } catch {
      evidence.failureStage = 'public_read';
      return evidence;
    }
  } finally {
    if (wroteObject) {
      try {
        await provider.deleteImmutableObject(objectKey);
        evidence.cleanup =
          (await provider.headImmutableObject(objectKey)) === null;
      } catch {
        evidence.cleanup = false;
      }
    }
  }

  if (!evidence.cleanup) {
    evidence.failureStage = 'cleanup';
    return evidence;
  }
  evidence.ready = true;
  return evidence;
};

const main = async (): Promise<void> => {
  const evidence = await runImmutableMediaDeliverySmoke();
  process.stdout.write(`${JSON.stringify(evidence)}\n`);
  process.exitCode = evidence.ready ? 0 : 1;
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
