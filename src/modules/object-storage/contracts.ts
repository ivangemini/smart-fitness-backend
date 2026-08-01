export const PRIVATE_QUARANTINE_KEY_PREFIX = 'private/quarantine/v1/' as const;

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
  headPrivateObject(objectKey: string): Promise<PrivateObjectMetadata | null>;
  getPrivateObject(
    objectKey: string,
    maxBytes: number,
  ): Promise<PrivateStoredObject | null>;
  deletePrivateObject(objectKey: string): Promise<void>;
}

export const assertPrivateQuarantineObjectKey = (objectKey: string): void => {
  if (
    !objectKey.startsWith(PRIVATE_QUARANTINE_KEY_PREFIX) ||
    objectKey.includes('..') ||
    objectKey.includes('\\') ||
    objectKey.length > 512
  ) {
    throw new Error('Object key is outside the private quarantine namespace');
  }
};
