# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Backend `main` before the current package: `becbc037237fb6391decac806384420dc70d2239` (PR #200 — committed request → deterministic artifact builder).
- Current package: PR #201, `roadmap/p9d-export-storage-convergence`.
- Repository history, code, migrations and tests override stale prose.

No source completion in this package authorizes backend deployment, production migration execution, provider credentials, production object writes/deletion, worker scheduling, mobile OTA/EAS/native release actions or production activation.

## P9-D source chain

The data-access export source boundary now includes:

1. current-password re-verification inside the same bounded invocation;
2. durable account-scoped preparation-attempt limiting;
3. seven ownership-safe candidate projections;
4. deterministic canonical multi-surface assembly;
5. audit/idempotency identity and durable owner-bound export-request persistence;
6. `/prepare` audit create/replay/conflict while export generation remains blocked;
7. audited assembly execution with an **8 MiB** hard serialized JSON ceiling;
8. deterministic JSON artifact bytes with exact byte length and SHA-256;
9. private object-storage namespace and integrity-checked storage/read contracts;
10. durable artifact/grant/cleanup metadata, owner-integrity constraints and concurrency-safe cleanup claiming;
11. source-only authenticated status, short-lived grant and POST-download runtime from PR #199;
12. committed-request-only artifact construction from PR #200;
13. current PR #201: response-loss-safe convergence from the committed request through deterministic artifact generation, durable artifact identity, private storage verification and owner-scoped CAS transition to `available`.

No end-to-end export is product-available by default.

## Candidate export surfaces

Canonical order remains:

1. `profile_and_account_metadata`;
2. `workouts_programs_and_exercises`;
3. `nutrition_and_meal_data`;
4. `progress_measurements_and_weight`;
5. `limitations_recovery_and_safety_context`;
6. `coach_reviews_proposals_and_run_history`;
7. `social_relationships_and_account_activity`.

Received Social notifications remain excluded. Managed media, sync internals, export-control metadata and provider/operational metadata remain notice-only rather than recursively entering the export payload.

## PR #199 — authenticated delivery runtime

PR #199 is merged.

It provides source-only authenticated status, grant issuance and POST download for **already-existing durable artifacts**. Raw grant tokens are not persisted; durable grant rows contain only hashes. Public delivery DTOs do not expose private object keys, grant hashes, request fingerprints, owner IDs or provider internals.

`DATA_ACCESS_EXPORT_DELIVERY_ENABLED` remains `false` by default and production enablement is rejected by configuration, including direct `createApp` overrides.

## PR #200 — committed request as execution authority

PR #200 is merged as `becbc037237fb6391decac806384420dc70d2239`.

The durable `data_access_export_requests` row is now the sole execution authority after audit persistence. The artifact builder accepts authenticated owner ID + opaque request reference, revalidates the committed request, and only then executes the existing bounded assembly and deterministic JSON artifact generator.

It rejects owner/reference mismatch, schema/format mismatch, non-canonical/duplicate surfaces, malformed hashes, fingerprint mismatch and invalid re-verification timestamps before any projection loader executes.

PR #200 also repaired type/test regressions present in merged PR #199 without changing its product activation boundary.

## PR #201 — private-storage convergence

The current package adds a non-destructive convergence boundary:

```text
committed request
→ deterministic artifact bytes/hash
→ one durable artifact identity per request
→ private-storage preflight
→ write only when object is unambiguously missing
→ exact read-back integrity verification
→ owner-scoped state-version CAS to available
```

### Non-destructive preflight

`inspectDataAccessExportStoredArtifact()` classifies private storage as:

- `missing`;
- `matching`;
- `mismatch`;
- `unavailable`.

It checks exact object key, media type, content length, body length and SHA-256. It does not write or delete.

If an existing object is mismatched or storage state is ambiguous, convergence does **not** blindly PUT over it and does **not** delete it.

### Response-loss recovery

The convergence service explicitly handles committed-operation response loss:

- durable artifact insert committed, response lost → owner-scoped reread recovers the same artifact;
- private PUT committed, response lost → exact storage reread in the same invocation recognizes matching bytes and continues without a second PUT;
- private PUT failed before bytes existed → artifact stays `pending_storage`, result is retryable, no false `available` state;
- `pending_storage → available` CAS committed, response lost → owner-scoped reread recognizes the committed available state.

### Replay and terminal behavior

- already-available artifacts are verified from storage and returned without rebuilding or rewriting;
- `revoked`, `failed` and `deleted` artifacts are not implicitly regenerated;
- expired artifacts are not revived by the generation path;
- a pending durable artifact whose current deterministic bytes no longer match its persisted hash fails closed;
- generated bytes are SHA-256 rechecked before they are allowed to match durable lifecycle metadata.

### Concurrency guarantee

PostgreSQL evidence is designed around the guarantee the current provider abstraction can actually enforce:

- concurrent retries converge to **one durable artifact identity** and one cleanup row;
- the stored bytes/hash match that durable artifact;
- the code does not claim exactly-once external PUT semantics because `PrivateObjectStorageProvider` has no conditional-create primitive.

## Durable delivery metadata and cleanup

Migration `0039_data_access_export_delivery_persistence.sql` remains the source schema for:

- `data_access_export_artifacts`;
- `data_access_export_download_grants`;
- `data_access_export_cleanup_operations`.

Existing invariants remain:

- one artifact row per durable export request;
- private key `private/data-access-export/v1/<opaque-artifact-reference>.json`;
- application retention no later than 24 hours;
- grant lifetime hard-capped at 15 minutes, default 5 minutes;
- no raw download-token column;
- composite PostgreSQL owner foreign keys prevent cross-owner request/artifact/grant linkage;
- cleanup uses `FOR UPDATE SKIP LOCKED`, lease expiry, claim token and bounded attempts;
- durable `deleted` is committed only after external storage deletion succeeds;
- account deletion is blocked until required external export-byte cleanup evidence is complete.

PR #201 changes no schema and executes no production migration.

## Current fail-closed product state

Still true throughout PR #201:

- `/prepare` authenticates, rate-limits, re-verifies password and persists/replays audit state, but still returns `DATA_EXPORT_NOT_AVAILABLE`;
- `/prepare` does **not** invoke PR #201 convergence;
- production delivery-route enablement remains rejected by configuration;
- no production private-object-storage environment or credentials are selected/activated by this work;
- no cleanup worker/scheduler is deployed;
- no mobile export UI is enabled;
- no production migration or backend deployment has occurred.

Source-level convergence is therefore not evidence that user export is live in production.

## Validation boundary for PR #201

Require exact-head success for:

- Backend CI: lint, Prettier, TypeScript build, production configuration validation, full non-DB Vitest suite;
- Backend PostgreSQL CI: full migration apply/idempotency, migrated-schema block including real convergence/concurrency/response-loss evidence, existing Social PostgreSQL suite and existing Sync PostgreSQL suite;
- no unresolved PR review threads.

## Next safe P9-D boundary

After #201 is green and merged, review an **optional source-only `/prepare` → convergence composition** package.

That package must remain fail closed by default and should:

1. reuse the already committed request reference rather than reparsing a second surface selection;
2. invoke convergence only after successful password re-verification + audit create/replay;
3. return a sanitized typed artifact status/reference, never object key/provider data/hash/internal IDs;
4. map build/storage/persistence failures to stable generic API codes without leaking provider details;
5. preserve idempotent replay after committed DB/storage response loss;
6. leave production route enablement/config gate disabled;
7. not introduce provider credentials, production storage activity, worker scheduling, deployment or mobile UI.

Only after optional source composition is reviewed should staging/provider evidence and eventual product activation be considered as separate, directly authorized work.

## Other active release/privacy blockers

### P9-B3

Exact selected provider/environment retention evidence remains externally blocked. Generic provider documentation is not sufficient evidence for maximum lifetime, access, deletion/expiry, failure monitoring, account deletion or bounded exceptional retention.

### P9-C

Analytics, crash collection, performance telemetry, attribution, advertising tracking and generic measurement remain disabled. Activation still requires policy/legal decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility and separate approval.

### Release/runtime evidence

Standalone real-device, native production-scheme, OTA/EAS rollback/channel and other physical release evidence remain explicit authorization-gated work and must not be inferred from CI.
