# Staging Managed-Media Operational Adapter

## Status

This source slice binds the pre-enablement managed-media lifecycle core to the existing internal upload service, owner repository, and one bounded signed-upload transport. It does not provide a CLI or authorize real staging execution, provider calls, deployment, database migration outside CI, worker startup, capability enablement, DNS changes, credentials, native builds, or production activation.

The adapter exists because the released public upload route correctly returns `503` while `SOCIAL_MEDIA_UPLOADS_ENABLED=false`. Pre-enablement validation must not temporarily enable that public route or introduce a hidden bypass endpoint.

## Construction boundary

`createStagingManagedMediaOperationalAdapter` requires:

- literal execution mode `staging_pre_enablement`;
- a configured repository database;
- one synthetic owner UUID supplied by the secret-safe auth/session composition;
- private object storage;
- the existing image validator;
- optional immutable-delivery provider for exact cleanup behavior;
- a strict public-capability-disabled verifier;
- optionally an injected signed-upload transport.

The factory creates:

- `SocialMediaUploadService` with literal internal `executionEnabled: true`;
- `SocialMediaUploadRepository` for owner-scoped reads;
- the existing cleanup service through the normal upload-service factory.

The internal service permission is deliberately separate from the public product flag. The public capability verifier remains required before and after the lifecycle core. The adapter never mutates capability configuration and is not registered as an HTTP route.

## Owner isolation

Every service and repository call is bound to the same validated synthetic owner UUID:

- private upload creation;
- upload completion;
- owner asset read;
- deletion.

The adapter does not accept owner IDs from individual lifecycle steps. A missing owner asset fails closed with a generic error that contains no owner or asset identifier.

The future runtime composition must derive the owner UUID only from the exact synthetic auth/session response. It must not accept an arbitrary operator-supplied production user ID.

## Signed upload transport

`createBoundedStagingSignedUploadTransport` performs exactly one request:

- method `PUT`;
- exact signed URL from the validated lifecycle core;
- exact signed headers;
- exact synthetic fixture bytes;
- redirect mode `error`;
- one bounded `AbortController` timeout;
- no automatic retry;
- only a `2xx` response is accepted.

The transport does not read the response body. Non-`2xx` responses produce one generic failure without provider status text, response payload, signed URL, headers, or object details.

Signed URL host, expiry, content type, and content length are validated by the lifecycle core before the transport is called.

## Privacy boundary

The adapter keeps these values in memory only:

- synthetic owner UUID;
- asset UUID;
- state versions;
- signed URL and headers;
- fixture bytes;
- provider and repository rows;
- owner DTOs.

It does not create evidence itself. The lifecycle core emits only fixed privacy-safe evidence and discards all dynamic values.

## Deterministic validation

Tests inject service, repository, owner DTO, capability, upload, and fetch dependencies. They verify:

- literal internal execution enablement;
- exact one-owner binding for all operations;
- optional delivery wiring;
- exact owner DTO conversion;
- missing-asset fail-closed behavior;
- invalid owner rejection before service/repository construction;
- exact signed `PUT` request construction;
- redirect rejection configuration;
- no response-body read;
- generic non-`2xx` failure;
- bounded abort behavior.

CI does not connect to a provider, upload media, create a user, or invoke the default database-backed composition.

## Remaining composition work

A later bounded slice must compose:

1. strict generic staging plan and exact confirmation;
2. public disabled-capability verification;
3. synthetic auth/session creation or interrupted-run login recovery;
4. the synthetic owner UUID from that strict response;
5. configured staging database and provider runtime;
6. this operational adapter;
7. the pre-enablement managed-media lifecycle core;
8. synthetic account cleanup and post-delete session rejection;
9. one redacted, create-only evidence file.

That composition must load credentials and fixture bytes only from approved non-repository paths after confirmation. It must preserve cleanup on success and failure, never print secrets or dynamic identifiers, and keep real staging execution separately authorized.

Processing workers, moderation, immutable delivery observation, stale-upload expiry, and cleanup-worker evidence remain subsequent slices.
