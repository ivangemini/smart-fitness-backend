import {
  createS3PresignedRequest,
  validateS3CompatibleClientConfig,
  type S3CompatibleClientConfig,
} from '../s3-compatible/index.js';
import {
  getPrivateSignedUploadScope,
  type CreateSignedPrivateUploadInput,
  type SignedPrivateUpload,
} from './contracts.js';
import {
  S3CompatiblePrivateObjectStorageProvider,
  type S3CompatiblePrivateObjectStorageOptions,
} from './s3-compatible-provider.js';

const PRIVATE_UPLOAD_SCOPE_HEADER =
  'x-amz-meta-smart-fitness-upload-scope' as const;

const assertHeaderValue = (value: string, label: string): void => {
  if (!value.trim() || /[\r\n]/u.test(value) || value.length > 512) {
    throw new Error(`${label} is invalid`);
  }
};

export class NamespacedS3CompatiblePrivateObjectStorageProvider extends S3CompatiblePrivateObjectStorageProvider {
  private readonly signedConfig: S3CompatibleClientConfig;
  private readonly signedNow: () => Date;

  constructor(options: S3CompatiblePrivateObjectStorageOptions) {
    super(options);
    this.signedConfig = {
      endpointUrl: options.endpointUrl,
      region: options.region,
      bucket: options.bucket,
      credentials: options.credentials,
      timeoutMs: options.timeoutMs,
    };
    validateS3CompatibleClientConfig(this.signedConfig);
    this.signedNow = options.now ?? (() => new Date());
  }

  override async createSignedPrivateUpload(
    input: CreateSignedPrivateUploadInput,
  ): Promise<SignedPrivateUpload> {
    const uploadScope = getPrivateSignedUploadScope(input.objectKey);
    assertHeaderValue(input.contentType, 'Signed upload content type');
    if (!Number.isSafeInteger(input.contentLength) || input.contentLength < 1) {
      throw new Error(
        'Signed upload content length must be a positive integer',
      );
    }

    const signed = createS3PresignedRequest({
      config: this.signedConfig,
      method: 'PUT',
      objectKey: input.objectKey,
      headers: {
        'content-length': String(input.contentLength),
        'content-type': input.contentType,
        [PRIVATE_UPLOAD_SCOPE_HEADER]: uploadScope,
      },
      expiresAt: input.expiresAt,
      now: this.signedNow(),
    });
    return {
      method: 'PUT',
      url: signed.url,
      headers: signed.headers,
      expiresAt: signed.expiresAt,
    };
  }
}
