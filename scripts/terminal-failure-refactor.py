from pathlib import Path
import json


def replace_once(path_str: str, old: str, new: str) -> None:
    path = Path(path_str)
    text = path.read_text()
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"{path_str}: expected one replacement, found {count}")
    path.write_text(text.replace(old, new, 1))


replace_once(
    "src/privacy/data-access-export-delivery-contract.ts",
    "export type DataAccessExportArtifactFailureCode =\n  'storage_unavailable' | 'storage_integrity_mismatch' | 'cleanup_failed';",
    "export type DataAccessExportArtifactFailureCode =\n  | 'storage_unavailable'\n  | 'storage_integrity_mismatch'\n  | 'generation_drift'\n  | 'cleanup_failed';",
)

replace_once(
    "src/schema/data-access-export-delivery.ts",
    "  'storage_integrity_mismatch',\n  'cleanup_failed',",
    "  'storage_integrity_mismatch',\n  'generation_drift',\n  'cleanup_failed',",
)
replace_once(
    "src/schema/data-access-export-delivery.ts",
    "sql`${table.failureCode} is null or ${table.failureCode} in ('storage_unavailable', 'storage_integrity_mismatch', 'cleanup_failed')`,",
    "sql`${table.failureCode} is null or ${table.failureCode} in ('storage_unavailable', 'storage_integrity_mismatch', 'generation_drift', 'cleanup_failed')`,",
)

convergence = Path("src/privacy/data-access-export-storage-convergence.ts")
text = convergence.read_text()
old = "  createDataAccessExportArtifactLifecycle,\n  type DataAccessExportArtifactLifecycle,\n} from './data-access-export-delivery-contract.js';"
new = "  createDataAccessExportArtifactLifecycle,\n  type DataAccessExportArtifactFailureCode,\n  type DataAccessExportArtifactLifecycle,\n} from './data-access-export-delivery-contract.js';"
if text.count(old) != 1:
    raise SystemExit("convergence import mismatch")
text = text.replace(old, new, 1)

old = "  | 'createOrReplayArtifact'\n  | 'markArtifactAvailable'\n>;"
new = "  | 'createOrReplayArtifact'\n  | 'markArtifactAvailable'\n  | 'failPendingArtifact'\n>;"
if text.count(old) != 1:
    raise SystemExit("convergence store Pick mismatch")
text = text.replace(old, new, 1)

marker = "const finalizeAvailable = async (input: {"
if text.count(marker) != 1:
    raise SystemExit("finalize marker mismatch")
helper = """type DurablePendingFailure =
  | {
      resultCode: 'artifact_generation_drift';
      failureCode: Extract<DataAccessExportArtifactFailureCode, 'generation_drift'>;
    }
  | {
      resultCode: 'storage_integrity_mismatch';
      failureCode: Extract<
        DataAccessExportArtifactFailureCode,
        'storage_integrity_mismatch'
      >;
    };

const persistPendingTerminalFailure = async (input: {
  store: DataAccessExportConvergenceStore;
  storage: PrivateObjectStorageProvider;
  lifecycle: DataAccessExportArtifactLifecycle;
  row: DataAccessExportArtifactRow;
  now: Date;
  failure: DurablePendingFailure;
}): Promise<DataAccessExportStorageConvergenceResult> => {
  const terminalFailure = (): DataAccessExportStorageConvergenceResult => ({
    status: 'blocked',
    code: input.failure.resultCode,
    retryable: false,
  });

  let updated: DataAccessExportArtifactRow | null = null;
  try {
    updated = await input.store.failPendingArtifact(
      input.lifecycle.userId,
      input.lifecycle.artifactReference,
      input.row.stateVersion,
      input.failure.failureCode,
      input.now,
    );
  } catch {
    // A committed failure transition may have lost its response. Re-read below.
  }

  let candidate = updated;
  if (!candidate) {
    try {
      candidate = await input.store.getOwnedArtifact(
        input.lifecycle.userId,
        input.lifecycle.artifactReference,
      );
    } catch {
      return {
        status: 'blocked',
        code: 'persistence_unavailable',
        retryable: true,
      };
    }
  }
  if (!candidate) {
    return {
      status: 'blocked',
      code: 'persistence_unavailable',
      retryable: true,
    };
  }

  const lifecycle = rowToLifecycle(candidate, input.lifecycle.requestReference);
  if (!lifecycle || !lifecycleContractMatches(input.lifecycle, lifecycle)) {
    return {
      status: 'blocked',
      code: 'artifact_contract_mismatch',
      retryable: false,
    };
  }
  if (lifecycle.state === 'failed') {
    return lifecycle.failureCode === input.failure.failureCode
      ? terminalFailure()
      : terminalResult();
  }
  if (lifecycle.state === 'available') {
    return inspectAvailableArtifact({
      storage: input.storage,
      lifecycle,
      now: input.now,
    });
  }
  if (lifecycle.state === 'revoked' || lifecycle.state === 'deleted') {
    return terminalResult();
  }
  return {
    status: 'blocked',
    code: 'persistence_unavailable',
    retryable: true,
  };
};

"""
text = text.replace(marker, helper + marker, 1)

old = """      if (inspection.status === 'mismatch') {
        return {
          status: 'blocked',
          code: 'storage_integrity_mismatch',
          retryable: false,
        };
      }
      if (inspection.status === 'matching') {"""
new = """      if (inspection.status === 'mismatch') {
        return persistPendingTerminalFailure({
          store: input.store,
          storage: input.storage,
          lifecycle,
          row: existing,
          now,
          failure: {
            resultCode: 'storage_integrity_mismatch',
            failureCode: 'storage_integrity_mismatch',
          },
        });
      }
      if (inspection.status === 'matching') {"""
if text.count(old) != 1:
    raise SystemExit(f"prebuild mismatch replacement count {text.count(old)}")
text = text.replace(old, new, 1)

old = """  if (before.status === 'mismatch') {
    return {
      status: 'blocked',
      code: 'storage_integrity_mismatch',
      retryable: false,
    };
  }
"""
new = """  if (before.status === 'mismatch') {
    return persistPendingTerminalFailure({
      store: input.store,
      storage: input.storage,
      lifecycle: input.lifecycle,
      row: input.row,
      now: input.now,
      failure: {
        resultCode: 'storage_integrity_mismatch',
        failureCode: 'storage_integrity_mismatch',
      },
    });
  }
"""
if text.count(old) != 1:
    raise SystemExit("before mismatch replacement mismatch")
text = text.replace(old, new, 1)

old = """    if (after.status === 'mismatch') {
      return {
        status: 'blocked',
        code: 'storage_integrity_mismatch',
        retryable: false,
      };
    }
"""
new = """    if (after.status === 'mismatch') {
      return persistPendingTerminalFailure({
        store: input.store,
        storage: input.storage,
        lifecycle: input.lifecycle,
        row: input.row,
        now: input.now,
        failure: {
          resultCode: 'storage_integrity_mismatch',
          failureCode: 'storage_integrity_mismatch',
        },
      });
    }
"""
if text.count(old) != 1:
    raise SystemExit("after mismatch replacement mismatch")
text = text.replace(old, new, 1)

old = """  if (!artifactMatchesLifecycle(built.artifact, lifecycle)) {
    return {
      status: 'blocked',
      code: replay ? 'artifact_generation_drift' : 'artifact_contract_mismatch',
      retryable: false,
    };
  }
  if (lifecycle.state === 'available') {
    return inspectAvailableArtifact({ storage: input.storage, lifecycle, now });
  }
  if (
    lifecycle.state === 'revoked' ||
    lifecycle.state === 'failed' ||
    lifecycle.state === 'deleted'
  ) {
    return terminalResult();
  }

  return convergePendingArtifact({"""
new = """  if (lifecycle.state === 'available') {
    return inspectAvailableArtifact({ storage: input.storage, lifecycle, now });
  }
  if (
    lifecycle.state === 'revoked' ||
    lifecycle.state === 'failed' ||
    lifecycle.state === 'deleted'
  ) {
    return terminalResult();
  }
  if (!artifactMatchesLifecycle(built.artifact, lifecycle)) {
    if (replay) {
      return persistPendingTerminalFailure({
        store: input.store,
        storage: input.storage,
        lifecycle,
        row,
        now,
        failure: {
          resultCode: 'artifact_generation_drift',
          failureCode: 'generation_drift',
        },
      });
    }
    return {
      status: 'blocked',
      code: 'artifact_contract_mismatch',
      retryable: false,
    };
  }

  return convergePendingArtifact({"""
if text.count(old) != 1:
    raise SystemExit("drift block replacement mismatch")
text = text.replace(old, new, 1)
convergence.write_text(text)

tests = Path("tests/data-access-export-storage-convergence.test.ts")
text = tests.read_text()
old = """  markStoresThenThrowsOnce?: boolean;
};"""
new = """  markStoresThenThrowsOnce?: boolean;
  failStoresThenThrowsOnce?: boolean;
  failThrowsBeforeStoreOnce?: boolean;
};"""
if text.count(old) != 1:
    raise SystemExit("HarnessOptions mismatch")
text = text.replace(old, new, 1)

old = """  let markThrows = options.markStoresThenThrowsOnce ?? false;

  const requests = {"""
new = """  let markThrows = options.markStoresThenThrowsOnce ?? false;
  let failThrowsAfterStore = options.failStoresThenThrowsOnce ?? false;
  let failThrowsBeforeStore = options.failThrowsBeforeStoreOnce ?? false;

  const requests = {"""
if text.count(old) != 1:
    raise SystemExit("harness fail flags insertion mismatch")
text = text.replace(old, new, 1)

old = """    markArtifactAvailable: vi.fn(
      async (_userId, artifactReference, stateVersion) => {
        if (
          !row ||
          row.artifactReference !== artifactReference ||
          row.state !== 'pending_storage' ||
          row.stateVersion !== stateVersion
        ) {
          return null;
        }
        row = availableRow(row);
        if (markThrows) {
          markThrows = false;
          throw new Error('availability response lost');
        }
        return row;
      },
    ),
  };"""
new = """    markArtifactAvailable: vi.fn(
      async (_userId, artifactReference, stateVersion) => {
        if (
          !row ||
          row.artifactReference !== artifactReference ||
          row.state !== 'pending_storage' ||
          row.stateVersion !== stateVersion
        ) {
          return null;
        }
        row = availableRow(row);
        if (markThrows) {
          markThrows = false;
          throw new Error('availability response lost');
        }
        return row;
      },
    ),
    failPendingArtifact: vi.fn(
      async (_userId, artifactReference, stateVersion, failureCode, at) => {
        if (failThrowsBeforeStore) {
          failThrowsBeforeStore = false;
          throw new Error('failure persistence unavailable');
        }
        if (
          !row ||
          row.artifactReference !== artifactReference ||
          row.state !== 'pending_storage' ||
          row.stateVersion !== stateVersion
        ) {
          return null;
        }
        row = {
          ...row,
          state: 'failed',
          failureCode,
          failedAt: at,
          stateVersion: row.stateVersion + 1,
          updatedAt: at,
        };
        if (failThrowsAfterStore) {
          failThrowsAfterStore = false;
          throw new Error('failure response lost');
        }
        return row;
      },
    ),
  };"""
if text.count(old) != 1:
    raise SystemExit("store failure method insertion mismatch")
text = text.replace(old, new, 1)

old = """    expect(result).toEqual({
      status: 'blocked',
      code: 'storage_integrity_mismatch',
      retryable: false,
    });
    expect(harness.storage.putPrivateObject).not.toHaveBeenCalled();
    expect(harness.storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('does not write when the storage preflight is unavailable'"""
new = """    expect(result).toEqual({
      status: 'blocked',
      code: 'storage_integrity_mismatch',
      retryable: false,
    });
    expect(harness.getRow()).toMatchObject({
      state: 'failed',
      failureCode: 'storage_integrity_mismatch',
      failedAt: NOW,
    });
    expect(harness.store.failPendingArtifact).toHaveBeenCalledTimes(1);
    expect(harness.storage.putPrivateObject).not.toHaveBeenCalled();
    expect(harness.storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('does not write when the storage preflight is unavailable'"""
if text.count(old) != 1:
    raise SystemExit("mismatch test update mismatch")
text = text.replace(old, new, 1)

old = """    expect(result).toEqual({
      status: 'blocked',
      code: 'artifact_generation_drift',
      retryable: false,
    });
    expect(harness.storage.putPrivateObject).not.toHaveBeenCalled();
    expect(harness.storage.deletePrivateObject).not.toHaveBeenCalled();
  });
});"""
new = """    expect(result).toEqual({
      status: 'blocked',
      code: 'artifact_generation_drift',
      retryable: false,
    });
    expect(harness.getRow()).toMatchObject({
      state: 'failed',
      failureCode: 'generation_drift',
      failedAt: NOW,
    });
    expect(harness.store.failPendingArtifact).toHaveBeenCalledTimes(1);
    expect(harness.storage.putPrivateObject).not.toHaveBeenCalled();
    expect(harness.storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('recovers a committed terminal failure when its CAS response is lost', async () => {
    const seed = createHarness();
    await run(seed);
    const base = seed.getRow()!;
    const harness = createHarness({
      existingRow: {
        ...base,
        state: 'pending_storage',
        availableAt: null,
        stateVersion: 1,
      },
      failStoresThenThrowsOnce: true,
    });

    await expect(
      run(harness, createLoaders('Changed After Frozen Commit')),
    ).resolves.toEqual({
      status: 'blocked',
      code: 'artifact_generation_drift',
      retryable: false,
    });
    expect(harness.getRow()).toMatchObject({
      state: 'failed',
      failureCode: 'generation_drift',
      failedAt: NOW,
    });
    expect(harness.store.getOwnedArtifact).toHaveBeenCalledTimes(1);
  });

  it('keeps terminal failure persistence unresolved when the failure CAS is unavailable', async () => {
    const seed = createHarness();
    await run(seed);
    const base = seed.getRow()!;
    const harness = createHarness({
      existingRow: {
        ...base,
        state: 'pending_storage',
        availableAt: null,
        stateVersion: 1,
      },
      failThrowsBeforeStoreOnce: true,
    });

    await expect(
      run(harness, createLoaders('Changed Without Durable Failure')),
    ).resolves.toEqual({
      status: 'blocked',
      code: 'persistence_unavailable',
      retryable: true,
    });
    expect(harness.getRow()?.state).toBe('pending_storage');
  });
});"""
if text.count(old) != 1:
    raise SystemExit("drift test extension mismatch")
text = text.replace(old, new, 1)
tests.write_text(text)

pg = Path("tests/data-access-export-delivery-persistence-postgres.test.ts")
text = pg.read_text()
marker = "  it('keeps artifact and grant reads owner-scoped and persists hash only', async () => {"
if text.count(marker) != 1:
    raise SystemExit("postgres insertion marker mismatch")
test_block = """  it('persists generation drift as terminal failure and advances cleanup immediately', async () => {
    const userId = await createUser('generation-drift');
    const lifecycle = await createLifecycle({
      userId,
      label: 'generation-drift',
    });
    const created = await delivery.createOrReplayArtifact(lifecycle);

    const failed = await delivery.failPendingArtifact(
      userId,
      lifecycle.artifactReference,
      created.row.stateVersion,
      'generation_drift',
      NOW,
    );

    expect(failed).toMatchObject({
      state: 'failed',
      failureCode: 'generation_drift',
      failedAt: NOW,
    });
    const cleanupRow = await pool.query<{ due_at: Date }>(
      `select due_at
       from data_access_export_cleanup_operations
       where artifact_id = $1;`,
      [created.row.id],
    );
    expect(cleanupRow.rows[0]?.due_at).toEqual(NOW);
  });

"""
text = text.replace(marker, test_block + marker, 1)
pg.write_text(text)

migration = Path("src/db/migrations/0040_data_access_export_terminal_failure_codes.sql")
if migration.exists():
    raise SystemExit("0040 migration already exists")
migration.write_text(
    "ALTER TABLE \"data_access_export_artifacts\"\n"
    "  DROP CONSTRAINT \"data_access_export_artifacts_failure_code_check\";\n"
    "--> statement-breakpoint\n"
    "ALTER TABLE \"data_access_export_artifacts\"\n"
    "  ADD CONSTRAINT \"data_access_export_artifacts_failure_code_check\"\n"
    "  CHECK (\"failure_code\" IS NULL OR \"failure_code\" in ('storage_unavailable', 'storage_integrity_mismatch', 'generation_drift', 'cleanup_failed'));\n"
)

journal = Path("src/db/migrations/meta/_journal.json")
data = json.loads(journal.read_text())
entries = data["entries"]
if entries[-1]["idx"] != 39 or entries[-1]["tag"] != "0039_data_access_export_delivery_persistence":
    raise SystemExit("unexpected migration journal tail")
entries.append(
    {
        "idx": 40,
        "version": "7",
        "when": 1786227000000,
        "tag": "0040_data_access_export_terminal_failure_codes",
        "breakpoints": True,
    }
)
journal.write_text(json.dumps(data, indent=2) + "\n")
