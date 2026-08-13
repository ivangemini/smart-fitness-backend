export const PRIVATE_QUARANTINE_KEY_PREFIX = 'private/quarantine/v1/' as const;
export const PRIVATE_MODERATION_MASTER_KEY_PREFIX =
  'private/moderation/v1/' as const;
export const PRIVATE_DATA_ACCESS_EXPORT_KEY_PREFIX =
  'private/data-access-export/v1/' as const;
export const PRIVATE_LAB_DOCUMENT_KEY_PREFIX = 'private/labs/v1/' as const;

export type PrivateSignedUploadScope =
  | 'private-quarantine-v1'
  | 'private-labs-v1';

export type PrivateObjectMetadata = {
  objectKey: string;
  contentType: string;
  contentLength: number;
  etag: string;
  createdAt: Date;
};

export type PrivateStoredObject = {
  metadata: PrivateObjectMetadata;
  body: Buffer;
};

export type CreateSignedPrivateUploadInput = {
  objectKey: string;
  contentType: string;
  contentLength: number;
  expiresAt: Date;
};

export type PutPrivateObjectInput = {
  objectKey: string;
  contentType: string;
  body: Buffer;
  createdAt?: Date;
};

export type SignedPrivateUpload = {
  method: 'PUT';
  url: string;
  headers: Readonly<Record<string, string>>;
  expiresAt: Date;
};

export interface PrivateObjectStorageProvider {
  createSignedPrivateUpload(
    input: CreateSignedPrivateUploadInput,
  ): Promise<SignedPrivateUpload>;
  putPrivateObject(
    input: PutPrivateObjectInput,
  ): Promise<PrivateObjectMetadata>;
  headPrivateObject(objectKey: string): Promise<PrivateObjectMetadata | null>;
  getPrivateObject(
    objectKey: string,
    maxBytes: number,
  ): Promise<PrivateStoredObject | null>;
  deletePrivateObject(objectKey: string): Promise<void>;
}

const assertSafePrivateObjectKey = (objectKey: string): void => {
  if (
    objectKey.includes('..') ||
    objectKey.includes('\\') ||
    objectKey.length > 512
  ) {
    throw new Error('Private object key is invalid');
  }
};

export const assertPrivateQuarantineObjectKey = (objectKey: string): void => {
  assertSafePrivateObjectKey(objectKey);
  if (!objectKey.startsWith(PRIVATE_QUARANTINE_KEY_PREFIX)) {
    throw new Error('Object key is outside the private quarantine namespace');
  }
};

export const assertPrivateModerationMasterObjectKey = (
  objectKey: string,
): void => {
  assertSafePrivateObjectKey(objectKey);
  if (!objectKey.startsWith(PRIVATE_MODERATION_MASTER_KEY_PREFIX)) {
    throw new Error(
      'Object key is outside the private moderation master namespace',
    );
  }
};

export const assertPrivateDataAccessExportObjectKey = (
  objectKey: string,
): void => {
  assertSafePrivateObjectKey(objectKey);
  if (!objectKey.startsWith(PRIVATE_DATA_ACCESS_EXPORT_KEY_PREFIX)) {
    throw new Error('Object key is outside the private data export namespace');
  }
};

export const assertPrivateLabDocumentObjectKey = (objectKey: string): void => {
  assertSafePrivateObjectKey(objectKey);
  if (!objectKey.startsWith(PRIVATE_LAB_DOCUMENT_KEY_PREFIX)) {
    throw new Error('Object key is outside the private Labs namespace');
  }
};

export const getPrivateSignedUploadScope = (
  objectKey: string,
): PrivateSignedUploadScope => {
  assertSafePrivateObjectKey(objectKey);
  if (objectKey.startsWith(PRIVATE_QUARANTINE_KEY_PREFIX)) {
    return 'private-quarantine-v1';
  }
  if (objectKey.startsWith(PRIVATE_LAB_DOCUMENT_KEY_PREFIX)) {
    return 'private-labs-v1';
  }
  throw new Error('Object key is outside signed private upload namespaces');
};

export const assertPrivateObjectKey = (objectKey: string): void => {
  assertSafePrivateObjectKey(objectKey);
  if (
    !objectKey.startsWith(PRIVATE_QUARANTINE_KEY_PREFIX) &&
    !objectKey.startsWith(PRIVATE_MODERATION_MASTER_KEY_PREFIX) &&
    !objectKey.startsWith(PRIVATE_DATA_ACCESS_EXPORT_KEY_PREFIX) &&
    !objectKey.startsWith(PRIVATE_LAB_DOCUMENT_KEY_PREFIX)
  ) {
    throw new Error('Object key is outside managed private namespaces');
  }
};
