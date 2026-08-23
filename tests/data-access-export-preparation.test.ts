import { describe, expect, it, vi } from 'vitest';

import { BACKEND_DATA_INVENTORY as BASE_BACKEND_DATA_INVENTORY } from '../src/privacy/backend-data-inventory.js';
import {
  KNOWLEDGE_CANONICAL_DATA_INVENTORY,
  KNOWLEDGE_LEARNING_STATE_DATA_INVENTORY,
  TRAINER_COLLABORATION_DATA_INVENTORY,
} from '../src/privacy/backend-data-inventory-registry.js';
import {
  DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_SURFACE_IDS,
  DATA_ACCESS_EXPORT_TABLE_POLICIES,
  parseDataAccessExportPreparationRequest,
  prepareDataAccessExport,
} from '../src/privacy/data-access-export-preparation.js';

const DATA_ACCESS_EXPORT_DATA_INVENTORY = [
  ...BASE_BACKEND_DATA_INVENTORY,
  KNOWLEDGE_LEARNING_STATE_DATA_INVENTORY,
  TRAINER_COLLABORATION_DATA_INVENTORY,
] as const;

const validRequest = {
  schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  format: 'json_v1' as const,
  surfaceIds: [
    'profile_and_account_metadata',
    'progress_measurements_and_weight',
  ] as const,
};

const sorted = (values: readonly string[]) => [...values].sort();

describe('data access export preparation boundary', () => {
  it('maps every export-governed PostgreSQL table exactly once', () => {
    const inventoryTables = DATA_ACCESS_EXPORT_DATA_INVENTORY.flatMap(
      (group) => group.tables,
    );
    const policyTables = DATA_ACCESS_EXPORT_TABLE_POLICIES.map(
      (policy) => policy.table,
    );
    const inventoryById = new Map(
      DATA_ACCESS_EXPORT_DATA_INVENTORY.map(
        (group) => [group.id, group] as const,
      ),
    );

    expect(new Set(policyTables).size).toBe(policyTables.length);
    expect(sorted(policyTables)).toEqual(sorted(inventoryTables));

    for (const policy of DATA_ACCESS_EXPORT_TABLE_POLICIES) {
      const inventoryGroup = inventoryById.get(policy.inventoryGroupId);
      expect(inventoryGroup, policy.table).toBeDefined();
      expect(inventoryGroup?.tables, policy.table).toContain(policy.table);
      expect(policy.excludedDataClasses.length, policy.table).toBeGreaterThan(
        0,
      );
    }
  });

  it('keeps security secrets and shared catalogs out of candidate exports', () => {
    const byTable = new Map(
      DATA_ACCESS_EXPORT_TABLE_POLICIES.map((policy) => [policy.table, policy]),
    );

    for (const table of [
      'sessions',
      'password_reset_tokens',
      'account_deletion_receipts',
    ]) {
      expect(byTable.get(table)?.disposition, table).toBe('excluded_secret');
      expect(byTable.get(table)?.surfaceId, table).toBeNull();
      expect(byTable.get(table)?.rowScope, table).toBe('none');
    }

    for (const table of ['exercise_catalog', 'food_catalog', 'food_cache']) {
      expect(byTable.get(table)?.disposition, table).toBe('not_account_scoped');
      expect(byTable.get(table)?.surfaceId, table).toBeNull();
    }

    for (const table of KNOWLEDGE_CANONICAL_DATA_INVENTORY.tables) {
      expect(byTable.has(table), table).toBe(false);
    }
    expect(byTable.get('knowledge_learning_states')?.disposition).toBe(
      'candidate_export',
    );
    expect(byTable.get('knowledge_learning_states')?.rowScope).toBe(
      'authenticated_user',
    );

    expect(byTable.get('users')?.excludedDataClasses).toContain(
      'password_hash',
    );
    expect(byTable.get('coach_runs')?.excludedDataClasses).toContain(
      'hidden_model_reasoning',
    );
    expect(byTable.get('social_media_assets')?.excludedDataClasses).toContain(
      'private_object_keys',
    );
  });

  it('gives every selectable surface at least one explicit table policy', () => {
    const selectableSurfaceIds = new Set(
      DATA_ACCESS_EXPORT_TABLE_POLICIES.flatMap((policy) =>
        policy.surfaceId === null ? [] : [policy.surfaceId],
      ),
    );

    expect(sorted([...selectableSurfaceIds])).toEqual(
      sorted(DATA_ACCESS_EXPORT_SURFACE_IDS),
    );
  });

  it('strictly parses only versioned, unique, registered requests', () => {
    expect(parseDataAccessExportPreparationRequest(validRequest)).toEqual(
      validRequest,
    );
    expect(
      parseDataAccessExportPreparationRequest({
        ...validRequest,
        unexpected: true,
      }),
    ).toBeNull();
    expect(
      parseDataAccessExportPreparationRequest({
        ...validRequest,
        schemaVersion: 2,
      }),
    ).toBeNull();
    expect(
      parseDataAccessExportPreparationRequest({
        ...validRequest,
        format: 'csv',
      }),
    ).toBeNull();
    expect(
      parseDataAccessExportPreparationRequest({
        ...validRequest,
        surfaceIds: [],
      }),
    ).toBeNull();
    expect(
      parseDataAccessExportPreparationRequest({
        ...validRequest,
        surfaceIds: [
          'profile_and_account_metadata',
          'profile_and_account_metadata',
        ],
      }),
    ).toBeNull();
    expect(
      parseDataAccessExportPreparationRequest({
        ...validRequest,
        surfaceIds: ['unknown_surface'],
      }),
    ).toBeNull();
  });

  it('re-verifies the current password in the same invocation and emits no reusable proof', async () => {
    const verifyCurrentPassword = vi.fn(async () => true);
    const result = await prepareDataAccessExport({
      userId: ' user-123 ',
      password: 'correct horse battery staple',
      request: validRequest,
      verifyCurrentPassword,
    });

    expect(verifyCurrentPassword).toHaveBeenCalledTimes(1);
    expect(verifyCurrentPassword).toHaveBeenCalledWith({
      userId: 'user-123',
      password: 'correct horse battery staple',
    });
    expect(result.status).toBe('blocked');

    if (result.status !== 'blocked') return;
    expect(result.identityReverified).toBe(true);
    expect(result.reusableAuthorization).toBe(false);
    expect(result.selectedSurfaceIds).toEqual(validRequest.surfaceIds);
    expect(
      result.tablePolicies.every((policy) =>
        validRequest.surfaceIds.includes(
          policy.surfaceId as (typeof validRequest.surfaceIds)[number],
        ),
      ),
    ).toBe(true);
    expect(result.issueCodes).toEqual(
      expect.arrayContaining([
        'assembly_not_integrated',
        'mobile_companion_export_not_implemented',
        'rate_limit_not_integrated',
        'secure_delivery_not_implemented',
      ]),
    );
    expect(result.issueCodes).not.toContain('audit_record_not_implemented');

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('user-123');
    expect(serialized).not.toContain('correct horse battery staple');
  });

  it('rejects malformed input before invoking the password verifier', async () => {
    const verifyCurrentPassword = vi.fn(async () => true);
    const result = await prepareDataAccessExport({
      userId: 'user-123',
      password: 'password',
      request: { ...validRequest, surfaceIds: [] },
      verifyCurrentPassword,
    });

    expect(result).toEqual({ status: 'rejected', code: 'request_invalid' });
    expect(verifyCurrentPassword).not.toHaveBeenCalled();
  });

  it('maps failed and unavailable re-verification to bounded rejection codes', async () => {
    await expect(
      prepareDataAccessExport({
        userId: 'user-123',
        password: 'wrong',
        request: validRequest,
        verifyCurrentPassword: async () => false,
      }),
    ).resolves.toEqual({
      status: 'rejected',
      code: 'identity_reverification_failed',
    });

    await expect(
      prepareDataAccessExport({
        userId: 'user-123',
        password: 'password',
        request: validRequest,
        verifyCurrentPassword: async () => {
          throw new Error('database details must not escape');
        },
      }),
    ).resolves.toEqual({
      status: 'rejected',
      code: 'identity_reverification_unavailable',
    });
  });

  it('adds policy and provider blockers only when the selected surfaces require them', async () => {
    const result = await prepareDataAccessExport({
      userId: 'user-123',
      password: 'password',
      request: {
        schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
        format: 'json_v1',
        surfaceIds: [
          'managed_media_metadata',
          'provider_and_operational_copies',
        ],
      },
      verifyCurrentPassword: async () => true,
    });

    expect(result.status).toBe('blocked');
    if (result.status !== 'blocked') return;
    expect(result.issueCodes).toContain('mixed_policy_projection_unreviewed');
    expect(result.issueCodes).toContain('provider_disposition_unresolved');
    expect(
      result.tablePolicies.some((policy) =>
        policy.excludedDataClasses.includes('private_object_keys'),
      ),
    ).toBe(true);
  });
});
