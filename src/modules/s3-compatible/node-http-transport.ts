import type { IncomingHttpHeaders } from 'node:http';
import { request as httpsRequest } from 'node:https';

import {
  S3CompatibleTransportError,
  type S3CompatibleHttpRequest,
  type S3CompatibleHttpResponse,
  type S3CompatibleHttpTransport,
} from './contracts.js';

const normalizeResponseHeaders = (
  headers: IncomingHttpHeaders,
): Record<string, string> => {
  const normalized: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (typeof value === 'string') {
      normalized[name.toLowerCase()] = value;
    } else if (Array.isArray(value)) {
      normalized[name.toLowerCase()] = value.join(',');
    }
  }
  return normalized;
};

const parseContentLength = (value: string | undefined): number | null => {
  if (value === undefined) return null;
  if (!/^\d+$/u.test(value)) {
    throw new S3CompatibleTransportError('invalid_response');
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new S3CompatibleTransportError('invalid_response');
  }
  return parsed;
};

const validateRequestBounds = (input: S3CompatibleHttpRequest): void => {
  if (
    !Number.isInteger(input.timeoutMs) ||
    input.timeoutMs < 100 ||
    input.timeoutMs > 60_000
  ) {
    throw new S3CompatibleTransportError('invalid_response');
  }
  if (
    !Number.isSafeInteger(input.maxResponseBytes) ||
    input.maxResponseBytes < 0 ||
    input.maxResponseBytes > 64 * 1024 * 1024
  ) {
    throw new S3CompatibleTransportError('invalid_response');
  }
};

export class NodeS3CompatibleHttpTransport implements S3CompatibleHttpTransport {
  async request(
    input: S3CompatibleHttpRequest,
  ): Promise<S3CompatibleHttpResponse> {
    validateRequestBounds(input);
    const target = new URL(input.url);
    if (target.protocol !== 'https:') {
      throw new S3CompatibleTransportError('invalid_response');
    }

    return new Promise<S3CompatibleHttpResponse>((resolve, reject) => {
      let settled = false;
      const fail = (error: S3CompatibleTransportError): void => {
        if (settled) return;
        settled = true;
        reject(error);
      };
      const succeed = (response: S3CompatibleHttpResponse): void => {
        if (settled) return;
        settled = true;
        resolve(response);
      };

      const request = httpsRequest(
        target,
        {
          method: input.method,
          headers: input.headers,
        },
        (response) => {
          const status = response.statusCode;
          if (status === undefined) {
            response.destroy();
            fail(new S3CompatibleTransportError('invalid_response'));
            return;
          }
          const headers = normalizeResponseHeaders(response.headers);
          let declaredLength: number | null;
          try {
            declaredLength = parseContentLength(headers['content-length']);
          } catch {
            response.destroy();
            fail(new S3CompatibleTransportError('invalid_response'));
            return;
          }
          if (
            input.method !== 'HEAD' &&
            declaredLength !== null &&
            declaredLength > input.maxResponseBytes
          ) {
            response.destroy();
            fail(new S3CompatibleTransportError('response_too_large'));
            return;
          }

          const chunks: Buffer[] = [];
          let totalBytes = 0;
          response.on('data', (chunk: Buffer | string) => {
            if (settled) return;
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            totalBytes += buffer.length;
            if (totalBytes > input.maxResponseBytes) {
              response.destroy();
              fail(new S3CompatibleTransportError('response_too_large'));
              return;
            }
            chunks.push(buffer);
          });
          response.on('end', () => {
            if (settled) return;
            if (
              input.method !== 'HEAD' &&
              declaredLength !== null &&
              declaredLength !== totalBytes
            ) {
              fail(new S3CompatibleTransportError('invalid_response'));
              return;
            }
            succeed({
              status,
              headers,
              body: Buffer.concat(chunks, totalBytes),
            });
          });
          response.on('error', () => {
            fail(new S3CompatibleTransportError('network_error'));
          });
        },
      );

      request.setTimeout(input.timeoutMs, () => {
        const error = new S3CompatibleTransportError('timeout');
        request.destroy(error);
        fail(error);
      });
      request.on('error', (error) => {
        if (error instanceof S3CompatibleTransportError) {
          fail(error);
          return;
        }
        fail(new S3CompatibleTransportError('network_error'));
      });
      if (input.body) request.write(input.body);
      request.end();
    });
  }
}
