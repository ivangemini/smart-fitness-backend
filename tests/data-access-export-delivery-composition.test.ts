import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { Database } from '../src/db/client.js';
import type { DataAccessExportDeliveryRuntimeApi } from '../src/routes/privacy/data-access-export-delivery-routes.js';

const ARTIFACT_REFERENCE = randomUUID();
const apps: FastifyInstance[] = [];
const fakeDb = {} as Database;

const runtime: DataAccessExportDeliveryRuntimeApi = {
  getStatus: vi.fn(),
  issueGrant: vi.fn(),
  download: vi.fn(),
};

const baseConfig = {
  NODE_ENV: 'test' as const,
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: 'test',
};

const track = (app: FastifyInstance): FastifyInstance => {
  apps.push(app);
  return app;
};

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('data-access export delivery createApp composition', () => {
  it('keeps status grant and download routes absent by default', () => {
    const app = track(
      createApp({
        db: fakeDb,
        config: {
          ...baseConfig,
          DATA_ACCESS_EXPORT_DELIVERY_ENABLED: false,
        },
        dataAccessExportDeliveryRuntime: runtime,
      }),
    );

    expect(
      app.hasRoute({
        method: 'GET',
        url: `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/status`,
      }),
    ).toBe(false);
    expect(
      app.hasRoute({
        method: 'POST',
        url: `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/grants`,
      }),
    ).toBe(false);
    expect(
      app.hasRoute({
        method: 'POST',
        url: `/v1/privacy/data-access/export/${ARTIFACT_REFERENCE}/download`,
      }),
    ).toBe(false);
  });

  it('fails startup when the non-production flag lacks the runtime dependency', () => {
    expect(() =>
      createApp({
        db: fakeDb,
        config: {
          ...baseConfig,
          DATA_ACCESS_EXPORT_DELIVERY_ENABLED: true,
        },
      }),
    ).toThrow(/requires dataAccessExportDeliveryRuntime/u);
  });

  it('registers all three routes only for an explicit non-production composition', () => {
    const app = track(
      createApp({
        db: fakeDb,
        config: {
          ...baseConfig,
          DATA_ACCESS_EXPORT_DELIVERY_ENABLED: true,
        },
        dataAccessExportDeliveryRuntime: runtime,
      }),
    );

    expect(
      app.hasRoute({
        method: 'GET',
        url: '/v1/privacy/data-access/export/:artifactReference/status',
      }),
    ).toBe(true);
    expect(
      app.hasRoute({
        method: 'POST',
        url: '/v1/privacy/data-access/export/:artifactReference/grants',
      }),
    ).toBe(true);
    expect(
      app.hasRoute({
        method: 'POST',
        url: '/v1/privacy/data-access/export/:artifactReference/download',
      }),
    ).toBe(true);
  });

  it('blocks direct production config overrides even when a runtime is injected', () => {
    expect(() =>
      createApp({
        db: fakeDb,
        config: {
          ...baseConfig,
          NODE_ENV: 'production',
          DATA_ACCESS_EXPORT_DELIVERY_ENABLED: true,
        },
        dataAccessExportDeliveryRuntime: runtime,
      }),
    ).toThrow(/blocked in production/u);
  });
});
