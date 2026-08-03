# Staging Managed-Media Smoke Scenario Core

## Status

This source slice defines the bounded pre-enablement managed-media lifecycle core. It does not authorize real staging execution, provider calls, deployment, database migration outside CI, worker startup, capability enablement, DNS changes, credential changes, native builds, or production activation.

The public upload route cannot be used for a pre-enablement smoke run: `SocialMediaUploadService.createPrivateUpload` rejects public creation while `SOCIAL_MEDIA_UPLOADS_ENABLED=false`. Temporarily enabling the public capability would violate the rollout gate. The source contract therefore uses an injected operational adapter rather than inventing a hidden HTTP route or changing the public flag.

A later composition slice may bind the adapter to explicitly targeted staging services and providers. That composition must keep the public capability disabled before and after execution and must remain separately authorized.

## Inputs

The core requires:

- the strict generic staging plan;
- the exact `STAGING:<changeId>:<backendSha>` confirmation;
- an approved synthetic fixture ID and idempotency key containing the plan's exact synthetic namespace;
- one bounded PNG or JPEG byte fixture;
- asset type and media type;
- one explicitly approved signed-upload DNS hostname;
- an injected operational adapter.

The fixture byte length is checked against the existing avatar or workout-post upload limit. Localhost and IP upload targets are rejected.

## Operational adapter boundary

The adapter exposes only these operations:

- verify that every public provider-backed product capability remains disabled;
- create a private upload through the internal managed-media service boundary;
- perform the returned signed `PUT`;
- complete the upload;
- read the owner asset;
- delete the owner asset.

The core does not know database credentials, provider credentials, object keys, user IDs, access tokens, or service-construction details. Those remain inside a future staging runtime composition.

The adapter must not implement public capability enablement or create another remotely exposed route. It must bind to one synthetic owner and use isolated staging infrastructure.

## Lifecycle

The scenario executes sequentially and stops on the first failure:

1. verify all public capabilities disabled;
2. create one `upload_pending` asset;
3. replay creation with the exact same idempotency input and require the same asset identity and state version;
4. validate the signed upload scope;
5. upload the exact synthetic bytes through the signed `PUT`;
6. complete the upload from the captured pending state version;
7. require a validated `quarantined` owner asset with no public descriptor;
8. replay completion with the original pending state version and require the same validated result;
9. read the owner asset and require the same identity, version, and source hash;
10. delete from the current state version;
11. replay deletion and require the same deleted result;
12. verify all public capabilities still disabled.

Explicit create, completion, and deletion replays are validation steps, not automatic retry. The scenario has no retry loop and no unbounded polling.

This slice intentionally stops at private quarantine. Processing workers, moderation, recovery, immutable delivery, expiry workers, and cleanup workers remain subsequent contracts because public capability disablement and worker startup have separate rollout gates.

## Signed-upload validation

Before sending fixture bytes, the core requires:

- method `PUT`;
- HTTPS;
- no embedded username or password;
- exact approved upload hostname;
- no URL fragment;
- unexpired signed scope;
- `content-type` matching the fixture;
- `content-length` matching the exact byte length.

Query parameters and provider-specific headers may exist in memory but are never copied to evidence.

## Failure cleanup

Once a strict create response yields an asset identity, the core retains that identity and state version only in memory. On any later failure before successful deletion, it performs one bounded best-effort cleanup:

1. read the current owner asset;
2. if already deleted, accept it;
3. otherwise delete with the exact current state version.

Cleanup has no retry loop. Its outcome is recorded only as booleans and a fixed step result. Raw cleanup exceptions and asset metadata are discarded.

## Evidence

Evidence contains only:

- schema version;
- explicit staging target;
- change ID;
- exact backend SHA;
- approved API hostname;
- synthetic fixture namespace;
- fixed scenario name;
- timestamps;
- overall outcome;
- public-capability-disabled boolean;
- asset-deleted boolean;
- replay-verified boolean;
- cleanup attempted/succeeded booleans;
- fixed step ID, duration, outcome, and bounded failure category.

Failure categories are limited to:

- `capability_enabled`;
- `transport`;
- `invalid_response`;
- `invariant_failed`.

Evidence excludes fixture bytes, asset ID, state version, source hash, idempotency key, signed URL, signed headers, object key, provider payload, public descriptor, user ID, token, email, password, response body, and raw exception text.

## CI boundary

Deterministic tests use injected adapters and no network. They cover:

- the complete private-quarantine lifecycle;
- create, completion, and deletion replay invariants;
- disabled-capability checks before and after execution;
- malformed provider response rejection;
- signed-upload host rejection;
- asset identity mismatch rejection;
- cleanup after a post-create failure;
- redacted upload and cleanup failures;
- non-synthetic fixture rejection before adapter access;
- absence of dynamic and sensitive fields from evidence.

CI does not create a real account, upload media, contact object storage, invoke a classifier or OCR provider, start a worker, or enable a capability.

## Remaining composition work

The next managed-media slices must:

- bind the core to the secret-safe synthetic auth/session lifecycle from backend PR #119;
- create an internal staging operational adapter from the configured database, repositories, storage provider, validators, cleanup service, and capability contract;
- add a redacted CLI that requires exact staging confirmation and authorized secret loading;
- add bounded processing/recovery observation after authorized worker startup;
- validate immutable delivery descriptors after processing;
- validate stale-upload expiry and cleanup worker behavior;
- keep real staging execution external and separately authorized.

No source-complete scenario may be described as successful staging evidence until the authorized run is performed against approved non-production infrastructure.
