import type {
  StagingAuthSmokeRequest,
  StagingAuthSmokeResponse,
  StagingAuthSmokeTransport,
} from './staging-auth-smoke-scenario.js';

const MAX_AUTH_RESPONSE_BYTES = 128 * 1024;

const readBoundedJson = async (response: Response): Promise<unknown> => {
  const declaredLength = response.headers.get('content-length');
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (
      !Number.isInteger(parsedLength) ||
      parsedLength < 0 ||
      parsedLength > MAX_AUTH_RESPONSE_BYTES
    ) {
      throw new Error('Staging auth response is invalid');
    }
  }
  if (!response.body) throw new Error('Staging auth response is invalid');

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_AUTH_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error('Staging auth response is invalid');
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(bytes),
  ) as unknown;
};

export const createStagingAuthFetchTransport =
  (fetchImpl: typeof fetch = fetch): StagingAuthSmokeTransport =>
  async (
    request: StagingAuthSmokeRequest,
  ): Promise<StagingAuthSmokeResponse> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), request.timeoutMs);
    try {
      const headers = { ...(request.headers ?? {}) };
      const init: RequestInit = {
        method: request.method,
        redirect: 'error',
        signal: controller.signal,
      };
      if (request.body !== undefined) {
        headers['content-type'] = 'application/json';
        init.body = JSON.stringify(request.body);
      }
      if (Object.keys(headers).length > 0) init.headers = headers;

      const response = await fetchImpl(request.url, init);
      if (
        request.captureJson &&
        response.status >= 200 &&
        response.status < 500
      ) {
        return {
          status: response.status,
          body: await readBoundedJson(response),
        };
      }
      return { status: response.status };
    } finally {
      clearTimeout(timeout);
    }
  };
