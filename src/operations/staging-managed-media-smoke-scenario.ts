import { z } from 'zod';

import {
  parseStagingSmokePlan,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';
import {
  stagingManagedMediaAssetResultSchema,
  stagingManagedMediaCreateResultSchema,
  stagingManagedMediaFixtureSchema,
  type StagingManagedMediaEvidenceStep,
  type StagingManagedMediaFixture,
  type StagingManagedMediaSmokeAdapter,
  type StagingManagedMediaSmokeEvidence,
  type StagingManagedMediaStepId,
} from './staging-managed-media-smoke-contracts.js';

class ManagedMediaCapabilityError extends Error {}
class ManagedMediaInvariantError extends Error {}

const normalizedHeaders = (
  headers: Record<string, string>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
  );

const validateFixture = (
  input: unknown,
  fixtureNamespace: string,
): StagingManagedMediaFixture => {
  const fixture = stagingManagedMediaFixtureSchema.parse(input);
  if (
    !fixture.fixtureId.includes(fixtureNamespace) ||
    !fixture.idempotencyKey.includes(fixtureNamespace)
  ) {
    throw new Error('Managed-media fixture is not synthetic-namespace scoped');
  }
  return fixture;
};

const validateSignedUpload = ({
  url: rawUrl,
  headers: rawHeaders,
  expiresAt,
  fixture,
  now,
}: {
  url: string;
  headers: Record<string, string>;
  expiresAt: string;
  fixture: StagingManagedMediaFixture;
  now: Date;
}): void => {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new ManagedMediaInvariantError('Signed upload URL is outside scope');
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hostname.toLowerCase() !==
      fixture.allowedUploadHostname.toLowerCase() ||
    url.hash
  ) {
    throw new ManagedMediaInvariantError('Signed upload URL is outside scope');
  }
  if (new Date(expiresAt).getTime() <= now.getTime()) {
    throw new ManagedMediaInvariantError('Signed upload has expired');
  }

  const headers = normalizedHeaders(rawHeaders);
  if (
    headers['content-type'] !== fixture.mediaType ||
    headers['content-length'] !== String(fixture.bytes.byteLength)
  ) {
    throw new ManagedMediaInvariantError(
      'Signed upload headers are out of scope',
    );
  }
};

const classifyFailure = (
  error: unknown,
): NonNullable<StagingManagedMediaEvidenceStep['failureCategory']> => {
  if (error instanceof ManagedMediaCapabilityError) return 'capability_enabled';
  if (error instanceof ManagedMediaInvariantError) return 'invariant_failed';
  if (error instanceof z.ZodError) return 'invalid_response';
  return 'transport';
};

export const runStagingManagedMediaSmokeScenario = async ({
  plan: planInput,
  confirmation,
  fixture: fixtureInput,
  adapter,
  now = () => new Date(),
  monotonicNow = () => performance.now(),
}: {
  plan: unknown;
  confirmation: string;
  fixture: unknown;
  adapter: StagingManagedMediaSmokeAdapter;
  now?: () => Date;
  monotonicNow?: () => number;
}): Promise<StagingManagedMediaSmokeEvidence> => {
  const plan: StagingSmokePlan = parseStagingSmokePlan(planInput);
  if (confirmation !== stagingSmokeConfirmation(plan)) {
    throw new Error('Managed-media staging confirmation is invalid');
  }
  const fixture = validateFixture(fixtureInput, plan.syntheticFixtureNamespace);
  const baseUrl = new URL(plan.apiBaseUrl);
  const startedAt = now().toISOString();
  const steps: StagingManagedMediaEvidenceStep[] = [];
  let stopped = false;
  let capabilitiesBefore = false;
  let capabilitiesAfter = false;
  let assetId: string | null = null;
  let latestStateVersion: number | null = null;
  let assetDeleted = false;
  let createReplayVerified = false;
  let completeReplayVerified = false;
  let deleteReplayVerified = false;
  let cleanupAttempted = false;
  let cleanupSucceeded = false;

  const execute = async <T>(
    id: StagingManagedMediaStepId,
    action: () => Promise<T>,
  ): Promise<T | null> => {
    if (stopped) return null;
    const started = monotonicNow();
    try {
      const value = await action();
      steps.push({
        id,
        outcome: 'passed',
        durationMs: Math.max(0, Math.round(monotonicNow() - started)),
      });
      return value;
    } catch (error) {
      steps.push({
        id,
        outcome: 'failed',
        failureCategory: classifyFailure(error),
        durationMs: Math.max(0, Math.round(monotonicNow() - started)),
      });
      stopped = true;
      return null;
    }
  };

  const before = await execute('capabilities_before', async () => {
    if (!(await adapter.verifyCapabilitiesDisabled())) {
      throw new ManagedMediaCapabilityError();
    }
    return true;
  });
  capabilitiesBefore = before === true;

  const createInput = {
    schemaVersion: 1 as const,
    assetType: fixture.assetType,
    mediaType: fixture.mediaType,
    byteSize: fixture.bytes.byteLength,
    idempotencyKey: fixture.idempotencyKey,
  };

  const created = await execute('create_upload', async () => {
    const result = stagingManagedMediaCreateResultSchema.parse(
      await adapter.createUpload(createInput),
    );
    const asset = result.asset;
    assetId = asset.assetId;
    latestStateVersion = asset.stateVersion;
    if (
      asset.state !== 'upload_pending' ||
      asset.assetType !== fixture.assetType ||
      asset.declaredMediaType !== fixture.mediaType ||
      asset.declaredByteSize !== fixture.bytes.byteLength ||
      asset.source !== null ||
      asset.publicDescriptor !== null
    ) {
      throw new ManagedMediaInvariantError('Created upload is outside scope');
    }
    validateSignedUpload({
      url: result.upload.url,
      headers: result.upload.headers,
      expiresAt: result.upload.expiresAt,
      fixture,
      now: now(),
    });
    return result;
  });

  await execute('replay_create_upload', async () => {
    if (!created || !assetId || latestStateVersion === null) {
      throw new ManagedMediaInvariantError('Created upload is unavailable');
    }
    const replay = stagingManagedMediaCreateResultSchema.parse(
      await adapter.createUpload(createInput),
    );
    if (
      replay.asset.assetId !== assetId ||
      replay.asset.state !== 'upload_pending' ||
      replay.asset.stateVersion !== latestStateVersion
    ) {
      throw new ManagedMediaInvariantError('Create replay changed identity');
    }
    validateSignedUpload({
      url: replay.upload.url,
      headers: replay.upload.headers,
      expiresAt: replay.upload.expiresAt,
      fixture,
      now: now(),
    });
    createReplayVerified = true;
  });

  await execute('signed_upload', async () => {
    if (!created) {
      throw new ManagedMediaInvariantError('Signed upload is unavailable');
    }
    await adapter.putSignedUpload({
      method: 'PUT',
      url: created.upload.url,
      headers: created.upload.headers,
      bytes: fixture.bytes,
      timeoutMs: plan.requestTimeoutMs,
    });
  });

  const pendingStateVersion = latestStateVersion;
  const completed = await execute('complete_upload', async () => {
    if (!assetId || pendingStateVersion === null) {
      throw new ManagedMediaInvariantError('Pending asset is unavailable');
    }
    const asset = stagingManagedMediaAssetResultSchema.parse(
      await adapter.completeUpload(assetId, {
        schemaVersion: 1,
        expectedStateVersion: pendingStateVersion,
      }),
    );
    if (
      asset.assetId !== assetId ||
      asset.state !== 'quarantined' ||
      asset.stateVersion <= pendingStateVersion ||
      asset.source?.mediaType !== fixture.mediaType ||
      asset.source.byteSize !== fixture.bytes.byteLength ||
      asset.publicDescriptor !== null
    ) {
      throw new ManagedMediaInvariantError('Completed asset is outside scope');
    }
    latestStateVersion = asset.stateVersion;
    return asset;
  });

  await execute('replay_complete_upload', async () => {
    if (!assetId || pendingStateVersion === null || !completed) {
      throw new ManagedMediaInvariantError('Completed asset is unavailable');
    }
    const replay = stagingManagedMediaAssetResultSchema.parse(
      await adapter.completeUpload(assetId, {
        schemaVersion: 1,
        expectedStateVersion: pendingStateVersion,
      }),
    );
    if (
      replay.assetId !== assetId ||
      replay.state !== 'quarantined' ||
      replay.stateVersion !== completed.stateVersion ||
      replay.source?.sha256 !== completed.source?.sha256
    ) {
      throw new ManagedMediaInvariantError(
        'Completion replay changed identity',
      );
    }
    completeReplayVerified = true;
  });

  await execute('get_quarantined_asset', async () => {
    if (!assetId || !completed) {
      throw new ManagedMediaInvariantError('Completed asset is unavailable');
    }
    const asset = stagingManagedMediaAssetResultSchema.parse(
      await adapter.getAsset(assetId),
    );
    if (
      asset.assetId !== assetId ||
      asset.state !== 'quarantined' ||
      asset.stateVersion !== completed.stateVersion ||
      asset.source?.sha256 !== completed.source?.sha256
    ) {
      throw new ManagedMediaInvariantError('Owner asset read is inconsistent');
    }
    latestStateVersion = asset.stateVersion;
  });

  const deleted = await execute('delete_asset', async () => {
    if (!assetId || latestStateVersion === null) {
      throw new ManagedMediaInvariantError(
        'Asset deletion state is unavailable',
      );
    }
    const asset = stagingManagedMediaAssetResultSchema.parse(
      await adapter.deleteAsset(assetId, {
        schemaVersion: 1,
        expectedStateVersion: latestStateVersion,
      }),
    );
    if (
      asset.assetId !== assetId ||
      asset.state !== 'deleted' ||
      asset.deletedAt === null
    ) {
      throw new ManagedMediaInvariantError('Deleted asset is inconsistent');
    }
    latestStateVersion = asset.stateVersion;
    assetDeleted = true;
    return asset;
  });

  await execute('replay_delete_asset', async () => {
    if (!assetId || !deleted || pendingStateVersion === null) {
      throw new ManagedMediaInvariantError('Deleted asset is unavailable');
    }
    const replay = stagingManagedMediaAssetResultSchema.parse(
      await adapter.deleteAsset(assetId, {
        schemaVersion: 1,
        expectedStateVersion: pendingStateVersion,
      }),
    );
    if (
      replay.assetId !== assetId ||
      replay.state !== 'deleted' ||
      replay.stateVersion !== deleted.stateVersion
    ) {
      throw new ManagedMediaInvariantError('Deletion replay changed identity');
    }
    deleteReplayVerified = true;
  });

  const after = await execute('capabilities_after', async () => {
    if (!(await adapter.verifyCapabilitiesDisabled())) {
      throw new ManagedMediaCapabilityError();
    }
    return true;
  });
  capabilitiesAfter = after === true;

  if (stopped && assetId && !assetDeleted) {
    cleanupAttempted = true;
    const started = monotonicNow();
    try {
      const current = stagingManagedMediaAssetResultSchema.parse(
        await adapter.getAsset(assetId),
      );
      const cleaned =
        current.state === 'deleted'
          ? current
          : stagingManagedMediaAssetResultSchema.parse(
              await adapter.deleteAsset(assetId, {
                schemaVersion: 1,
                expectedStateVersion: current.stateVersion,
              }),
            );
      cleanupSucceeded = cleaned.state === 'deleted';
      assetDeleted = cleanupSucceeded;
      steps.push({
        id: 'cleanup_after_failure',
        outcome: cleanupSucceeded ? 'passed' : 'failed',
        ...(cleanupSucceeded
          ? {}
          : { failureCategory: 'invariant_failed' as const }),
        durationMs: Math.max(0, Math.round(monotonicNow() - started)),
      });
    } catch (error) {
      steps.push({
        id: 'cleanup_after_failure',
        outcome: 'failed',
        failureCategory: classifyFailure(error),
        durationMs: Math.max(0, Math.round(monotonicNow() - started)),
      });
    }
  }

  const replayVerified =
    createReplayVerified && completeReplayVerified && deleteReplayVerified;
  const capabilitiesRemainedDisabled = capabilitiesBefore && capabilitiesAfter;
  const outcome =
    !stopped && capabilitiesRemainedDisabled && assetDeleted && replayVerified
      ? 'passed'
      : 'failed';

  return {
    schemaVersion: 'smart-fitness.staging-managed-media-smoke-evidence.v1',
    targetEnvironment: 'staging',
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: baseUrl.hostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'managed_media_pre_enablement',
    startedAt,
    completedAt: now().toISOString(),
    outcome,
    capabilitiesRemainedDisabled,
    assetDeleted,
    replayVerified,
    cleanupAttempted,
    cleanupSucceeded,
    steps,
  };
};
