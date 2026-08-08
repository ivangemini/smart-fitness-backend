import { randomUUID } from 'node:crypto';

import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppError } from '../src/lib/errors.js';
import {
  registerDataAccessExportDeliveryRoutes,
  type DataAccessExportDeliveryAuthGuard,
  type DataAccessExportDeliveryRuntimeApi,
} from '../src/routes/privacy/data-access-export-delivery-routes.js';

const USER_ID = randomUUID();
const ARTIFACT_REFERENCE = randomUUID();
const GRANT_TOKEN = 'A'.repeat(43);
const EXPIRES_AT = '2026-08-08T15:05:00.000Z';
const BODY = Buffer.from('{"schemaVersion":1,"route":true}', 'utf8');

const createRuntime = (): DataAccessExportDeliveryRuntimeApi => ({
  getStatus: vi.fn().mockResolvedValue({
    status: 'ready',
    value: {
      schemaVersion: 1,
      artifactReference: ARTIFACT_REFERENCE,
      state: 'available',
      createdAt: '2026-08-08T14:00:00.000Z',
      expiresAt: '2026-08-08T16:00:00.000Z',
      availableAt: '2026-08-08T14:01:00.000Z',
      revokedAt: null,
      failedAt: null,
      deletedAt: null,
      downloadAvailable: true,
    },
  }),
  issueGrant: vi.fn().mockResolvedValue({
    status: 'issued',
    artifactReference: ARTIFACT_REFERENCE,
    token: GRANT_TOKEN,
    expiresAt: EXPIRES_AT,
  }),
  download: vi.fn().mockResolvedValue({
    status: 'ready',
    artifactReference: ARTIFACT_REFERENCE,
    filename: 'smart-fitness-data-export.json',
    mediaType: 'application/json',
    byteLength: BODY.byteLength,
    body: BODY,
  }),
});

const apps: FastifyInstance[] = [];

const createRouteApp = (
  runtime: DataAccessExportDeliveryRuntimeApi,
  authenticated = true,
): FastifyInstance => {
  const app = Fastify({ logger: false });
  const authenticate: DataAccessExportDeliveryAuthGuard = async (request) => {
    if (!authenticated) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }
    Object.assign(request, {
      auth: {
        user: { id: USER_ID },
        device: {},
        session: {},
        accessToken: 'test-access-token',
      } as never,
    });
  };
  registerDataAccessExportDeliveryRoutes(app, runtime, authenticate);
  apps.push(app);
  return app;
};

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('data-access export delivery routes', () => {
  it('requires authentication before calling runtime APIs', async () => {
    const runtime = createRuntime();
    const app = createRouteApp(runtime, false);

    for (const request of [
      app.inject({
        method: 'GET',
        url: `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/status`,
      }),
      app.inject({
        method: 'POST',
        url: `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/grants`,
      }),
      app.inject({
        method: 'POST',
        url: `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/download`,
        payload: { grantToken: GRANT_TOKEN },
      }),
    ]) {
      const response = await request;
      expect(response.statusCode).toBe(401);
    }

    expect(runtime.getStatus).not.toHaveBeenCalled();
    expect(runtime.issueGrant).not.toHaveBeenCalled();
    expect(runtime.download).not.toHaveBeenCalled();
  });

  it('returns sanitized no-store status for the authenticated owner', async () => {
    const runtime = createRuntime();
    const app = createRouteApp(runtime);

    const response = await app.inject({
      method: 'GET',
      url: `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/status`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers.pragma).toBe('no-cache');
    expect(runtime.getStatus).toHaveBeenCalledWith(USER_ID, ARTIFACT_REFERENCE);
    const body = response.json();
    expect(body).toMatchObject({
      schemaVersion: 1,
      artifactReference: ARTIFACT_REFERENCE,
      state: 'available',
      downloadAvailable: true,
    });
    expect(JSON.stringify(body)).not.toMatch(
      /objectKey|sha256|tokenHash|requestReference|userId/iu,
    );
  });

  it('issues a no-store short-lived grant without putting the token in the URL', async () => {
    const runtime = createRuntime();
    const app = createRouteApp(runtime);
    const url = `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/grants`;

    const response = await app.inject({ method: 'POST', url });

    expect(response.statusCode).toBe(201);
    expect(url).not.toContain(GRANT_TOKEN);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toEqual({
      artifactReference: ARTIFACT_REFERENCE,
      grantToken: GRANT_TOKEN,
      expiresAt: EXPIRES_AT,
    });
    expect(runtime.issueGrant).toHaveBeenCalledWith(
      USER_ID,
      ARTIFACT_REFERENCE,
    );
  });

  it('accepts the grant only in the strict POST body and returns exact bytes', async () => {
    const runtime = createRuntime();
    const app = createRouteApp(runtime);
    const url = `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/download`;

    const response = await app.inject({
      method: 'POST',
      url,
      payload: { grantToken: GRANT_TOKEN },
    });

    expect(response.statusCode).toBe(200);
    expect(url).not.toContain(GRANT_TOKEN);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename="smart-fitness-data-export.json"',
    );
    expect(Number(response.headers['content-length'])).toBe(BODY.byteLength);
    expect(response.rawPayload).toEqual(BODY);
    expect(runtime.download).toHaveBeenCalledWith(
      USER_ID,
      ARTIFACT_REFERENCE,
      GRANT_TOKEN,
    );
  });

  it('rejects malformed artifact references and grant bodies before runtime', async () => {
    const runtime = createRuntime();
    const app = createRouteApp(runtime);

    const invalidReference = await app.inject({
      method: 'GET',
      url: '/v1/privacy/data-access/export/not-a-uuid/status',
    });
    expect(invalidReference.statusCode).toBe(400);

    const invalidGrant = await app.inject({
      method: 'POST',
      url: `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/download`,
      payload: { grantToken: 'too-short', extra: true },
    });
    expect(invalidGrant.statusCode).toBe(400);

    expect(runtime.getStatus).not.toHaveBeenCalled();
    expect(runtime.download).not.toHaveBeenCalled();
  });

  it('uses generic owner-safe errors for missing and unauthorized artifacts', async () => {
    const runtime = createRuntime();
    vi.mocked(runtime.getStatus).mockResolvedValueOnce({ status: 'not_found' });
    vi.mocked(runtime.download).mockResolvedValueOnce({
      status: 'not_authorized',
    });
    const app = createRouteApp(runtime);

    const missing = await app.inject({
      method: 'GET',
      url: `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/status`,
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: 'DATA_EXPORT_ARTIFACT_NOT_FOUND' });

    const denied = await app.inject({
      method: 'POST',
      url: `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/download`,
      payload: { grantToken: GRANT_TOKEN },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toEqual({
      error: 'DATA_EXPORT_DOWNLOAD_NOT_AUTHORIZED',
    });
  });
});
