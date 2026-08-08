import { describe, expect, it } from 'vitest';

import {
  ACCOUNT_DELETION_PLAN,
  ACCOUNT_DELETION_RETENTION_RELATIONSHIPS,
  createAccountDeletionStatusSnapshot,
  evaluateAccountDeletion,
  type AccountDeletionEvidence,
} from '../src/privacy/account-deletion-plan.js';
import { OPERATIONAL_RETENTION_REGISTRY } from '../src/privacy/operational-retention-registry.js';

const completeEvidence = (): AccountDeletionEvidence => ({
  authentication: 'completed',
  legalHold: 'clear',
  privateMediaOrigins: 'completed',
  deliveryDerivatives: 'completed',
  dataAccessExportArtifacts: 'completed',
  reviewEvidence: 'not_applicable',
  providerData: 'not_applicable',
  databaseAccount: 'completed',
  durableConfirmation: 'completed',
  mobileAccountData: 'completed',
  mobileAuthentication: 'completed',
});

const mappedRetentionSurfaces = new Set(
  ACCOUNT_DELETION_PLAN.flatMap((step) => step.retentionSurfaceIds),
);

describe('cross-surface account deletion plan', () => {
  it('covers every account-linked operational retention surface', () => {
    const required = OPERATIONAL_RETENTION_REGISTRY.filter((surface) =>
      ACCOUNT_DELETION_RETENTION_RELATIONSHIPS.includes(
        surface.accountDeletion,
      ),
    ).map((surface) => surface.id);

    for (const id of required) {
      expect(mappedRetentionSurfaces.has(id), id).toBe(true);
    }
  });

  it('uses unique ordered steps with explicit evidence and retry contracts', () => {
    const stepIds = ACCOUNT_DELETION_PLAN.map((step) => step.id);
    expect(new Set(stepIds).size).toBe(stepIds.length);

    const seen = new Set<string>();
    for (const step of ACCOUNT_DELETION_PLAN) {
      for (const dependency of step.dependsOn) {
        expect(seen.has(dependency), `${step.id} -> ${dependency}`).toBe(true);
      }
      expect(step.purpose.trim(), step.id).not.toBe('');
      expect(step.completionEvidence.trim(), step.id).not.toBe('');
      expect(step.retryContract.trim(), step.id).not.toBe('');
      expect(step.failureContract.trim(), step.id).not.toBe('');
      seen.add(step.id);
    }
  });

  it('blocks database deletion before authentication and legal-hold clearance', () => {
    expect(
      evaluateAccountDeletion({
        ...completeEvidence(),
        authentication: 'unknown',
        databaseAccount: 'pending',
      }),
    ).toMatchObject({
      stage: 'blocked',
      blockerCode: 'authentication_required',
      databaseDeletionAllowed: false,
    });

    expect(
      evaluateAccountDeletion({
        ...completeEvidence(),
        legalHold: 'active',
        databaseAccount: 'pending',
      }),
    ).toMatchObject({
      stage: 'blocked',
      blockerCode: 'legal_hold_active',
      databaseDeletionAllowed: false,
    });

    expect(
      evaluateAccountDeletion({
        ...completeEvidence(),
        legalHold: 'unknown',
        databaseAccount: 'pending',
      }),
    ).toMatchObject({
      stage: 'blocked',
      blockerCode: 'legal_hold_unknown',
      databaseDeletionAllowed: false,
    });
  });

  it('requires private bytes, delivery bytes and external dispositions first', () => {
    const cases: Array<{
      patch: Partial<AccountDeletionEvidence>;
      blockerCode: string;
    }> = [
      {
        patch: { privateMediaOrigins: 'pending' },
        blockerCode: 'private_media_cleanup_incomplete',
      },
      {
        patch: { deliveryDerivatives: 'unknown' },
        blockerCode: 'delivery_cleanup_incomplete',
      },
      {
        patch: { dataAccessExportArtifacts: 'pending' },
        blockerCode: 'data_access_export_cleanup_incomplete',
      },
      {
        patch: { reviewEvidence: 'unknown' },
        blockerCode: 'review_evidence_disposition_required',
      },
      {
        patch: { providerData: 'blocked' },
        blockerCode: 'provider_disposition_required',
      },
    ];

    for (const testCase of cases) {
      expect(
        evaluateAccountDeletion({
          ...completeEvidence(),
          databaseAccount: 'pending',
          ...testCase.patch,
        }),
      ).toMatchObject({
        stage: 'server_cleanup_required',
        blockerCode: testCase.blockerCode,
        databaseDeletionAllowed: false,
      });
    }
  });

  it('allows the database effect only after all server prerequisites complete', () => {
    expect(
      evaluateAccountDeletion({
        ...completeEvidence(),
        databaseAccount: 'pending',
        durableConfirmation: 'pending',
        mobileAccountData: 'pending',
        mobileAuthentication: 'pending',
      }),
    ).toEqual({
      version: 1,
      stage: 'database_deletion_ready',
      blockerCode: 'database_deletion_incomplete',
      databaseDeletionAllowed: true,
      serverDeletionComplete: false,
      localCleanupRequired: false,
    });
  });

  it('never treats a lost response as end-to-end completion', () => {
    expect(
      evaluateAccountDeletion({
        ...completeEvidence(),
        durableConfirmation: 'unknown',
        mobileAccountData: 'pending',
        mobileAuthentication: 'pending',
      }),
    ).toEqual({
      version: 1,
      stage: 'confirmation_required',
      blockerCode: 'durable_confirmation_missing',
      databaseDeletionAllowed: false,
      serverDeletionComplete: true,
      localCleanupRequired: true,
    });
  });

  it('requires both mobile account data and authentication cleanup', () => {
    expect(
      evaluateAccountDeletion({
        ...completeEvidence(),
        mobileAccountData: 'pending',
      }),
    ).toMatchObject({
      stage: 'local_cleanup_required',
      blockerCode: 'local_account_cleanup_incomplete',
      serverDeletionComplete: true,
      localCleanupRequired: true,
    });

    expect(
      evaluateAccountDeletion({
        ...completeEvidence(),
        mobileAuthentication: 'blocked',
      }),
    ).toMatchObject({
      stage: 'local_cleanup_required',
      blockerCode: 'local_auth_cleanup_incomplete',
      serverDeletionComplete: true,
      localCleanupRequired: true,
    });
  });

  it('reports completion only with authoritative confirmation and local cleanup', () => {
    expect(evaluateAccountDeletion(completeEvidence())).toEqual({
      version: 1,
      stage: 'completed',
      blockerCode: null,
      databaseDeletionAllowed: false,
      serverDeletionComplete: true,
      localCleanupRequired: false,
    });
  });

  it('builds a bounded status snapshot without arbitrary or sensitive input', () => {
    const evaluation = evaluateAccountDeletion({
      ...completeEvidence(),
      durableConfirmation: 'unknown',
    });
    const snapshot = createAccountDeletionStatusSnapshot({
      ...evaluation,
      userId: 'user-secret',
      objectKey: 'quarantine/private-secret',
      providerPayload: 'raw-provider-secret',
      password: 'password-secret',
    } as typeof evaluation & Record<string, unknown>);
    const serialized = JSON.stringify(snapshot);

    expect(snapshot).toEqual({
      version: 1,
      stage: 'confirmation_required',
      blockerCode: 'durable_confirmation_missing',
      databaseDeletionAllowed: false,
      serverDeletionComplete: true,
      localCleanupRequired: true,
    });
    expect(serialized).not.toMatch(
      /user-secret|private-secret|provider-secret|password-secret/iu,
    );
  });
});
