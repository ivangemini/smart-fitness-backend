# Staging Smoke Runner

## Status

The repository now contains a bounded staging-only smoke runner. It is source-prepared but does not authorize provider calls, infrastructure changes, deployment, migration execution, worker scheduling, capability enablement, DNS changes, credential changes, or production activation.

The runner is intentionally fail-closed. It refuses production and local hostnames, direct IP targets, HTTP, embedded credentials, mismatched host allowlists, unsafe paths, missing synthetic fixture references, excessive steps, and confirmation values that do not bind the exact target, change ID, and backend SHA.

## Files

- `deploy/operations/staging-smoke-plan.template.json` — placeholder-only plan.
- `src/operations/staging-smoke-runner.ts` — validation, bounded execution, and privacy-safe evidence.
- `src/scripts/provider-staging-smoke.ts` — CLI wrapper.

The plan template contains placeholder routes. An authorized operator must replace them with the exact approved staging smoke routes after verifying the deployed contract. The template is not directly executable as committed.

## Required preparation

Before any network execution:

1. Copy the template outside the repository or to an ignored local path.
2. Set `targetEnvironment` to exactly `staging`; no other value is accepted.
3. Record the exact green backend SHA and approved change ID.
4. Use an HTTPS staging hostname that is not `api.peptonio.com`, localhost, a private/local hostname, or an IP literal.
5. Set `allowedHostname` to exactly the hostname in `apiBaseUrl`.
6. Use a fixture namespace beginning with `synthetic-`.
7. Replace every placeholder route with an approved staging route.
8. Keep `capabilitiesMustRemainDisabled` equal to `true`.
9. Keep the plan at or below 20 steps and the request timeout at or below 15 seconds.
10. Verify the plan contains no credential, signed URL, provider payload, real user identifier, user content, OCR text, or production endpoint.

Mutating step bodies must include the exact synthetic fixture namespace. This prevents accidental use of real user fixtures but does not replace staging database and provider isolation.

## Confirmation

The runner requires an exact confirmation string:

```text
STAGING:<changeId>:<exactBackendSha>
```

The value binds execution to the plan target, change record, and exact source revision. A confirmation from another plan is rejected before any request.

## Command

Build first, then run:

```bash
npm run provider:staging-smoke -- \
  --plan /approved/path/staging-smoke-plan.json \
  --evidence /new/path/staging-smoke-evidence.json \
  --confirm STAGING:<changeId>:<exactBackendSha>
```

The evidence path is opened with create-only semantics. Existing evidence is not overwritten.

## Execution properties

- Steps run sequentially.
- The runner stops after the first transport failure or unexpected status.
- Redirects are rejected.
- Every request has a bounded timeout.
- No automatic retry is performed; replay and idempotency must be explicit plan steps.
- The committed plan cannot target production.
- The runner does not start workers, change flags, run migrations, or deploy code.

## Evidence policy

Evidence contains only:

- schema version;
- staging target;
- change ID;
- exact backend SHA;
- approved hostname;
- synthetic fixture namespace;
- start and completion timestamps;
- overall outcome;
- step ID, method, path, status, bounded duration, and failure category.

The runner never records response bodies, thrown error messages, request bodies, credentials, signed URLs, object keys, provider payloads, OCR text, media, or raw user identifiers.

A passing runner result is only one input to the provider rollout gate. It does not prove provider readiness, device deep links, worker readiness, migration safety, capability enablement, production readiness, or rollback completion.

## Required scenario coverage

An authorized final staging plan should cover, using only approved synthetic fixtures:

- health and capability state while product flags remain disabled;
- managed-media upload, processing, immutable delivery, deletion, stale-upload expiry, cleanup, failure, replay, and idempotency paths;
- password-reset accepted response, real approved test-mailbox delivery, expiry, invalid token, replay, password replacement, and session revocation paths;
- disabled-capability behavior before and after each flow;
- bounded failure evidence without provider or user payload leakage.

Routes that do not yet exist must not be invented or replaced by ad hoc production commands. Add a dedicated staging-only route or use the released public contract only after reviewing authentication, ownership, fixture isolation, and cleanup semantics.
