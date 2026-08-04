# Staging Managed-Media Immutable Delivery Observation

## Scope

This source-only P6 boundary observes one already delivered, exact synthetic-owned managed-media asset while all public provider-backed capabilities remain disabled.

It does not create a second delivery lifecycle and does not select global ready, processing, recovery, expiry, or cleanup candidates.

## Required sequence

1. Parse the strict staging plan and exact confirmation.
2. Verify public capabilities are disabled.
3. Read only the known synthetic owner and asset.
4. Validate the approved owner DTO and strict public descriptor.
5. Require every variant URL to use HTTPS, the explicitly trusted delivery hostname, no credentials, query, fragment, signed scope, or private/quarantine path.
6. Observe every bounded variant and require JPEG identity, the descriptor content hash, and an immutable public cache contract of at least one year.
7. Repeat every observation and require stable replay.
8. Delete the exact owned asset through the existing owner/state-version boundary.
9. Verify the owner DTO is deleted, the descriptor is cleared, and every previously observed immutable URL is no longer available under the required deletion policy.
10. Verify public capabilities remain disabled.
11. Emit aggregate evidence only.

## Evidence exclusions

Evidence must not contain:

- owner, account, session, or asset identifiers;
- object keys or immutable variant paths;
- content hashes or source hashes;
- media bytes;
- signed URLs, credentials, query parameters, tokens, or provider payloads;
- raw database rows or raw exceptions.

The only delivery location recorded in evidence is the explicitly approved trusted hostname.

## Failure behavior

The flow fails closed on:

- confirmation or identity validation failure;
- enabled public capability state;
- missing, malformed, rejected, non-owner, or non-delivered asset state;
- unexpected variant count or descriptor drift;
- untrusted hostname, non-HTTPS URL, credentials, query, fragment, or private/signed-scope leakage;
- mutable/short-lived cache metadata;
- content identity mismatch;
- replay drift;
- deletion state/version failure;
- any variant remaining observable after required deletion;
- capability state changing during the scenario.

Later steps do not run after the first failure except for the final capability-disabled verification when the initial capability check passed.

## Authorization boundary

This implementation adds deterministic contracts and tests only. It performs no real provider or staging request, deployment, worker scheduling, capability activation, migration outside CI, native build, OTA/EAS publication, or production action.

A real observation adapter requires explicit authorization for the exact environment, backend SHA, trusted delivery hostname, provider/CDN account, synthetic fixture, deletion policy, evidence destination, and cleanup owner.
