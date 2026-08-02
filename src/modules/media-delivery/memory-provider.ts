import {
  assertManagedMediaAssetPrefix,
  assertManagedMediaObjectKey,
  hashManagedMediaBody,
  MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
  type ManagedMediaDeliveryProvider,
  type ManagedMediaObjectMetadata,
  type PutImmutableMediaObjectInput,
} from './contracts.js';

type StoredDeliveryObject = {
  metadata: ManagedMediaObjectMetadata;
  body: Buffer;
};

export class DeterministicMemoryMediaDeliveryProvider implements ManagedMediaDeliveryProvider {
  private readonly objects = new Map<string, StoredDeliveryObject>();
  private putCalls = 0;
  private failPutCall: number | null = null;
  readonly deletedObjectKeys: string[] = [];

  constructor(private readonly publicBaseUrl = 'https://media.test.invalid/') {
    const parsed = new URL(publicBaseUrl);
    if (parsed.protocol !== 'https:') {
      throw new Error('Managed media public base URL must use HTTPS');
    }
  }

  failOnPutCall(callNumber: number | null): void {
    if (
      callNumber !== null &&
      (!Number.isInteger(callNumber) || callNumber < 1)
    ) {
      throw new Error('Delivery failure call number is invalid');
    }
    this.failPutCall = callNumber;
  }

  async putImmutableObject(
    input: PutImmutableMediaObjectInput,
  ): Promise<ManagedMediaObjectMetadata> {
    this.putCalls += 1;
    if (this.failPutCall === this.putCalls) {
      throw new Error('Deterministic delivery put failure');
    }
    assertManagedMediaObjectKey(input.objectKey);
    if (
      input.contentType !== 'image/jpeg' ||
      input.cacheControl !== MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL ||
      input.body.length < 1 ||
      hashManagedMediaBody(input.body) !== input.contentHash
    ) {
      throw new Error('Immutable delivery object metadata is invalid');
    }
    const metadata: ManagedMediaObjectMetadata = {
      objectKey: input.objectKey,
      contentType: input.contentType,
      contentLength: input.body.length,
      contentHash: input.contentHash,
      cacheControl: input.cacheControl,
      createdAt: input.createdAt ?? new Date(),
    };
    const existing = this.objects.get(input.objectKey);
    if (existing && existing.metadata.contentHash !== input.contentHash) {
      throw new Error('Immutable delivery key already contains other data');
    }
    if (!existing) {
      this.objects.set(input.objectKey, {
        metadata,
        body: Buffer.from(input.body),
      });
    }
    return { ...(existing?.metadata ?? metadata) };
  }

  async headImmutableObject(
    objectKey: string,
  ): Promise<ManagedMediaObjectMetadata | null> {
    assertManagedMediaObjectKey(objectKey);
    const existing = this.objects.get(objectKey);
    return existing ? { ...existing.metadata } : null;
  }

  async deleteImmutableObject(objectKey: string): Promise<void> {
    assertManagedMediaObjectKey(objectKey);
    this.objects.delete(objectKey);
    this.deletedObjectKeys.push(objectKey);
  }

  async deleteImmutableObjectsByPrefix(prefix: string): Promise<number> {
    assertManagedMediaAssetPrefix(prefix);
    let deleted = 0;
    for (const objectKey of [...this.objects.keys()]) {
      if (!objectKey.startsWith(prefix)) continue;
      this.objects.delete(objectKey);
      this.deletedObjectKeys.push(objectKey);
      deleted += 1;
    }
    return deleted;
  }

  buildPublicUrl(objectKey: string): string {
    assertManagedMediaObjectKey(objectKey);
    const base = this.publicBaseUrl.endsWith('/')
      ? this.publicBaseUrl
      : `${this.publicBaseUrl}/`;
    return new URL(objectKey, base).toString();
  }

  hasImmutableObject(objectKey: string): boolean {
    return this.objects.has(objectKey);
  }

  listImmutableObjectKeys(prefix?: string): string[] {
    if (prefix) assertManagedMediaAssetPrefix(prefix);
    return [...this.objects.keys()]
      .filter((key) => !prefix || key.startsWith(prefix))
      .sort();
  }

  readImmutableObject(objectKey: string): Buffer | null {
    assertManagedMediaObjectKey(objectKey);
    const existing = this.objects.get(objectKey);
    return existing ? Buffer.from(existing.body) : null;
  }

  get putCallCount(): number {
    return this.putCalls;
  }
}
