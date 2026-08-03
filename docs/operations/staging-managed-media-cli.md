# Staging Managed-Media Composition CLI

## Status

This source slice provides the redacted command boundary for the existing managed-media staging composition. It is not executed by CI and does not authorize a real staging run.

The command combines:

1. the strict staging plan and exact confirmation;
2. bounded external auth and media fixture inputs;
3. production-shaped staging provider configuration;
4. released public capability verification while all provider-backed capabilities remain disabled;
5. one callback-form synthetic auth/session lease;
6. one owner-bound private-quarantine managed-media scenario;
7. synthetic asset, account, and session cleanup;
8. one create-only privacy-safe evidence document.

It does not deploy code, run migrations, schedule workers, mutate capability flags, create provider accounts, change credentials, alter DNS, publish OTA/EAS updates, build native applications, or activate production behavior.

## Source files

- `src/operations/staging-managed-media-command.ts` — argument parsing, confirmation-first input ordering, bounded file access, composition invocation, runtime closure, and create-only evidence writing.
- `src/operations/staging-managed-media-runtime-binding.ts` — production-shaped staging configuration, provider readiness, database, image validator, public capability verifier, and owner-bound operational adapter composition.
- `src/operations/staging-auth-fetch-transport.ts` — bounded no-redirect auth transport used by the callback lease.
- `src/scripts/provider-staging-managed-media.ts` — fixed redacted process output and deterministic exit codes.
- `deploy/operations/staging-managed-media-plan.template.json` — non-executable placeholder plan.
- `deploy/operations/staging-managed-media-fixture.template.json` — non-executable fixture manifest.

## Confirmation-first ordering

The command performs only these actions before exact confirmation succeeds:

1. parse bounded command arguments;
2. read at most 64 KiB from the plan path;
3. parse the strict staging plan;
4. compare the exact confirmation:

```text
STAGING:<changeId>:<exactBackendSha>
```

A missing, malformed, unsafe, production-targeting, or mismatched plan stops before:

- reading the auth-secret file;
- reading the fixture manifest;
- reading media bytes;
- parsing provider environment variables;
- creating provider objects;
- opening the database pool;
- making a network request.

The plan template is intentionally invalid until an authorized operator replaces every placeholder outside the repository.

## External inputs

All operational inputs must live outside the repository or in an explicitly ignored private path.

### Auth file

The auth JSON must contain only the existing strict synthetic-auth fields:

- `email`;
- `password`;
- `deviceName`;
- `platform`;
- `appVersion`.

The email local part and device name must contain the plan's exact synthetic fixture namespace. The file is bounded to 16 KiB and is never copied to evidence or process output.

### Fixture manifest

The manifest must use schema version `smart-fitness.staging-managed-media-fixture.v1` and contain:

- synthetic `fixtureId`;
- synthetic `idempotencyKey`;
- `avatar` or `workout_post_image` asset type;
- `image/png` or `image/jpeg` media type;
- the exact approved signed-upload DNS hostname.

The fixture and idempotency identifiers must contain the confirmed plan namespace. The manifest is bounded to 16 KiB.

### Fixture bytes

The binary file is read through an opened file handle with exact regular-file and size checks. The maximum is derived from the existing asset-type upload limit. Empty, oversized, changing, or unreadable files fail before runtime composition.

The manifest media type is not trusted as proof of file content. The existing upload service and `SocialMediaImageValidator` retain authoritative signature, byte-size, dimension, pixel, decode, and checksum validation.

### Evidence path

The evidence path uses create-only `wx` semantics. Existing files are never overwritten.

## Runtime gate

The default runtime binding requires:

- `NODE_ENV=production` for production-shaped staging behavior;
- `PRIVATE_OBJECT_STORAGE_PROVIDER=s3_compatible`;
- configured and ready private object storage;
- `SOCIAL_MEDIA_UPLOADS_ENABLED=false`;
- `PASSWORD_RESET_DELIVERY_ENABLED=false`;
- every local provider-backed product capability disabled;
- the released staging `/v1/capabilities` response proving every provider-backed capability disabled.

Memory and unavailable private storage are rejected. The runtime does not require moderation, OCR, or immutable delivery readiness for this private-quarantine-only scenario. A configured delivery provider is passed only for the existing exact cleanup behavior.

The public capability verifier runs before synthetic authentication and remains attached to the operational adapter for the media scenario's before-and-after checks.

## Auth and ownership

The command creates the existing callback-form synthetic auth lease with a bounded released-route HTTP transport. The lease:

- registers or performs controlled interrupted-run login recovery;
- validates user, device, and session identity;
- refreshes and revalidates the session;
- exposes only the refreshed synthetic owner UUID inside the callback;
- runs the owner-bound media composition;
- deletes the synthetic account even when the callback fails;
- verifies the refreshed session is rejected after deletion.

The command never accepts an owner UUID from CLI input.

## Database lifecycle

The database pool opens only after local provider readiness and the initial released capability-disabled check pass.

The pool closes:

- after a passing composition;
- after a failed composition;
- when adapter or validator construction fails after database creation.

Evidence is written only after runtime closure succeeds.

## Command

Build first. A separately authorized operator may then run:

```bash
npm run provider:staging-managed-media -- \
  --plan /approved/private/staging-managed-media-plan.json \
  --auth-secrets /approved/private/staging-auth.json \
  --fixture-manifest /approved/private/staging-managed-media-fixture.json \
  --fixture-bytes /approved/private/staging-avatar.png \
  --evidence /new/private/staging-managed-media-evidence.json \
  --confirm STAGING:<changeId>:<exactBackendSha>
```

No path, secret, dynamic identifier, raw exception, provider response, request body, media byte, signed URL, signed header, object key, or database value is printed.

## Process output and exit codes

Successful process output contains only:

- command schema version;
- fixed scenario name;
- staging target;
- overall outcome;
- optional fixed failure stage;
- runtime-prepared boolean;
- fixed auth outcome;
- fixed media outcome.

Exit codes:

- `0` — composition passed;
- `1` — composition completed with fixed failed evidence;
- `64` — invalid or unsafe arguments/input;
- `70` — bounded execution, cleanup, closure, or evidence-write failure.

Failure output contains only the fixed command schema, scenario, outcome, and error category.

## Evidence boundary

The create-only evidence is the existing composition evidence. It includes fixed runtime, auth, media, cleanup, replay, and account/session-revocation outcomes.

It excludes:

- auth email and password;
- access and refresh tokens;
- owner, device, session, and asset identifiers;
- fixture and evidence paths;
- fixture bytes;
- signed URLs and headers;
- object keys and hashes;
- provider configuration and payloads;
- database values;
- raw exceptions.

## Remaining P6 work

This command stops at private quarantine and deletion. Subsequent independently validated slices still need:

- moderation processing and recovery evidence;
- derivative delivery processing and recovery evidence;
- immutable delivery observation;
- stale-upload expiry evidence;
- cleanup-worker evidence;
- authorized worker-order scenarios;
- password-reset staging composition;
- consolidated provider outage, key rotation, emergency disable, cleanup pause, legal hold, credential compromise, and re-enable runbooks.

A real provider-backed staging execution remains external and requires direct authorization.
