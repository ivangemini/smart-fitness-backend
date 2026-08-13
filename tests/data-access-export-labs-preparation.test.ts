import { describe, expect, it } from 'vitest';

import {
  DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_TABLE_POLICIES,
  parseDataAccessExportPreparationRequest,
} from '../src/privacy/data-access-export-preparation.js';

const policyFor = (table: string) =>
  DATA_ACCESS_EXPORT_TABLE_POLICIES.find((policy) => policy.table === table);

describe('Labs data access export preparation policy', () => {
  it('accepts the Labs surface in a strict preparation request', () => {
    expect(
      parseDataAccessExportPreparationRequest({
        schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
        format: 'json_v1',
        surfaceIds: ['laboratory_results_and_documents'],
      }),
    ).toEqual({
      schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
      format: 'json_v1',
      surfaceIds: ['laboratory_results_and_documents'],
    });
  });

  it('exports account-scoped Lab facts while excluding processing internals', () => {
    for (const table of ['lab_documents', 'lab_result_drafts', 'lab_results']) {
      expect(policyFor(table)).toMatchObject({
        inventoryGroupId: 'private_laboratory_data',
        surfaceId: 'laboratory_results_and_documents',
        disposition: 'candidate_export',
        rowScope: 'authenticated_user',
      });
    }

    expect(policyFor('lab_documents')?.excludedDataClasses).toContain(
      'private_object_keys',
    );
    expect(policyFor('lab_result_drafts')?.excludedDataClasses).toContain(
      'provider_payloads',
    );
    expect(policyFor('lab_processing_jobs')).toMatchObject({
      inventoryGroupId: 'private_laboratory_data',
      surfaceId: 'provider_and_operational_copies',
      disposition: 'notice_only',
      rowScope: 'authenticated_user',
    });
  });
});
