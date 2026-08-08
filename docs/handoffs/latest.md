# Latest Handoff

Updated: 2026-08-08

## Checkpoint

- Backend `main` before the current package: `6b6fa2eaf07e2ce4a123901b41171aba7e1247ed` (PR #199).
- Current package: PR #200 — committed request → deterministic export artifact builder.
- Backend and mobile Git history are authoritative over stale handoff prose.
- No deployment, production migration, provider activation, cleanup scheduling, OTA/EAS/native release work or production activation is authorized by source completion.

## What is already merged

P9-D source now includes:

1. current-password re-verification and durable attempt throttling;
2. seven ownership-safe candidate projections;
3. deterministic canonical multi-surface assembly;
4. audit/idempotency identity and durable `data_access_export_requests` persistence;
5. optional `/prepare` audit create/replay/conflict while generation remains unavailable;
6. audited execution with an 8 MiB hard JSON ceiling;
7. deterministic JSON artifact bytes + exact SHA-256/byte length;
8. private-storage lifecycle/read/delete contracts;
9. durable artifact/grant/cleanup tables and owner-integrity constraints;
10. concurrency-safe cleanup claiming and account-deletion interlock;
11. PR #199 authenticated source-only status, grant and POST-download runtime for already-durable artifacts.

PR #199 keeps `DATA_ACCESS_EXPORT_DELIVERY_ENABLED=false` by default and rejects production enablement. It is not evidence of a production-enabled export feature.

## Current PR #200

The new builder deliberately does **not** accept a public surface list after audit commit.

Inputs are limited to:

- authenticated user ID;
- opaque committed request reference;
- owner-scoped committed-request reader;
- projection loaders;
- optional lower execution size ceiling.

The durable request row is revalidated before any projection loader executes:

- owner/reference match;
- audit/preparation schema versions;
- `json_v1` format;
- candidate-only unique surfaces in canonical order;
- SHA-256 request fingerprint and optional idempotency-key hash shape;
- recomputed fingerprint equality;
- valid creation and identity-reverification ordering.

After that validation, the builder reuses the existing audited execution and deterministic JSON artifact generator. Any validation/loader/contract/serialization/size failure returns no artifact.

No object storage call or durable artifact lifecycle write exists in PR #200.

## Current fail-closed product state

Still true:

- `/prepare` does not invoke PR #200;
- `/prepare` remains `DATA_EXPORT_NOT_AVAILABLE` after successful audit create/replay;
- no generation → storage → durable lifecycle convergence service is composed;
- production delivery enablement is rejected;
- no selected production private-storage environment/credentials;
- no deployed cleanup scheduler;
- no mobile export UI;
- migration `0039` has not been executed against production by this work;
- no backend deployment or production activation.

## Validation for PR #200

Require exact-head Backend CI success:

- lint;
- format check;
- TypeScript build;
- production configuration validation;
- full non-DB test suite including committed-request builder tests.

No schema or migration changes are part of PR #200.

Review PR threads before merge.

## Next safe source boundary

After #200 merges, implement response-loss-safe **generation → private storage → durable lifecycle convergence** from the same committed request.

Required properties:

1. deterministic one-artifact identity per request under replay/concurrency;
2. recognize already-written matching private bytes after response loss;
3. do not blindly overwrite when private-object read is ambiguous or mismatched;
4. verify exact key/media type/length/SHA-256 before durable `available`;
5. use owner-scoped CAS state transition;
6. retry storage-success/database-response-loss to the same artifact;
7. corrupt bytes never become downloadable;
8. storage failure never creates false availability;
9. revoked/failed/deleted terminal state is not silently regenerated.

Only after that package should optional `/prepare` → execution/storage source composition be reviewed. Provider selection, production routes, workers, migrations and deployment remain separate direct-authorization boundaries.

## Prohibited implicit actions

Do not deploy backend code, execute production migrations, activate storage/provider credentials or environment, schedule workers, access production data, perform real production export writes/deletes, publish OTA/EAS, run native release actions or activate production without a direct request.
