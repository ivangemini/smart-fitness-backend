export const S3_COMPATIBLE_MAX_PRESIGN_SECONDS = 7 * 24 * 60 * 60;
export const S3_COMPATIBLE_MAX_ERROR_BODY_BYTES = 64 * 1024;
export const S3_COMPATIBLE_MAX_LIST_BODY_BYTES = 256 * 1024;

export type S3CompatibleHttpMethod = 'PUT' | 'HEAD' | 'GET' | 'DELETE';
export type S3CompatibleQueryEntry = readonly [string, string];

export type S3CompatibleCredentials = {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
};

export type S3CompatibleClientConfig = {
  endpointUrl: string;
  region: string;
  bucket: string;
  credentials: S3CompatibleCredentials;
  timeoutMs: number;
};

export type S3CompatibleHttpRequest = {
  method: S3CompatibleHttpMethod;
  url: string;
  headers: Readonly<Record<string, string>>;
  body?: Buffer;
  timeoutMs: number;
  maxResponseBytes: number;
};

export type S3CompatibleHttpResponse = {
  status: number;
  headers: Readonly<Record<string, string>>;
  body: Buffer;
};

export interface S3CompatibleHttpTransport {
  request(input: S3CompatibleHttpRequest): Promise<S3CompatibleHttpResponse>;
}

export type S3CompatibleTransportErrorCode =
  | 'timeout'
  | 'network_error'
  | 'response_too_large'
  | 'invalid_response';

export class S3CompatibleTransportError extends Error {
  constructor(readonly code: S3CompatibleTransportErrorCode) {
    super('S3-compatible storage transport failed');
    this.name = 'S3CompatibleTransportError';
  }
}
