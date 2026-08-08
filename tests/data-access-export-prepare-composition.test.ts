import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { Database } from '../src/db/client.js';
import type { DataAccessExportRouteOptions } from '../src/routes/privacy/data-access-export-routes.js';

const apps: FastifyInstance[] = [];
const fakeDb = {} as Database;
const baseConfig = {
  NODE_ENV: 'test' as const,
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: 'test',
};

const consumeAttempt = vi.fn(async () => 'allowed' as const);

const track = (app: FastifyInstance): FastifyInstance => {
  apps.push(app);
  return app;
};

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  vi.clearAllMocks();
});

const auditOnlyRoutes = (): DataAccessExportRouteOptions => ({
  consumeAttempt,
});

const convergedRoutes = (): DataAccessExportRouteOptions => ({
  consumeAttempt,
  convergePreparedExport: vi.fn(async () => ({
    status: 'available' as const,
    artifactReference: '11111111-1111-4111-8111-111111111111',
    expiresAt: '2026-08-09T10:00:00.000Z',
    replay: false,
  })),
});

describe('data-access export prepare createApp composition', () => {
  it('allows the historical audit-only prepare route in production', () => {
    const app = track(
      createApp({
        db: fakeDb,
        config: { ...baseConfig, NODE_ENV: 'production' },
        dataAccessExportRoutes: auditOnlyRoutes(),
      }),
    );

    expect(
      app.hasRoute({
        method: 'POST',
        url: '/v1/privacy/data-access/export/prepare',
      }),
    ).toBe(true);
  });

  it('blocks direct production convergence composition before app startup', () => {
    expect(() =>
      createApp({
        db: fakeDb,
        config: { ...baseConfig, NODE_ENV: 'production' },
        dataAccessExportRoutes: convergedRoutes(),
      }),
    ).toThrow(/convergePreparedExport is blocked in production/u);
  });

  it('allows explicit convergence composition only outside production', () => {
    const app = track(
      createApp({
        db: fakeDb,
        config: baseConfig,
        dataAccessExportRoutes: convergedRoutes(),
      }),
    );

    expect(
      app.hasRoute({
        method: 'POST',
        url: '/v1/privacy/data-access/export/prepare',
      }),
    ).toBe(true);
  });
});
