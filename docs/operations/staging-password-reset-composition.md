# Staging password-reset composition

## Purpose

This source-only composition verifies the complete password-reset security lifecycle for one synthetic account while the released password-reset capability remains disabled.

The composition is provider-neutral. A production-shaped staging runtime may bind the adapter to the existing Resend delivery implementation or to an authorized send-only capture boundary. CI uses deterministic injected adapters and performs no network or email-provider request.

## Required order

1. validate the strict staging plan and exact confirmation;
2. verify every public provider-backed capability remains disabled;
3. verify the send-only password-reset delivery runtime is configured and ready without enabling the product capability;
4. verify the account and device identity are scoped to the approved synthetic fixture namespace;
5. register the synthetic account and verify its current session;
6. request password reset and capture the one-time delivery lease in memory;
7. validate the trusted HTTPS reset route, exact path, single `token` query parameter, matching opaque token, and bounded future expiry;
8. reset the password;
9. prove both the old access token and old refresh token are rejected;
10. prove reset-token replay is rejected;
11. prove the old password is rejected;
12. log in with the new password;
13. delete the synthetic account and prove the new session is rejected;
14. recheck disabled capabilities;
15. close runtime resources.

## Secret and evidence boundary

The adapter retains email, old and new passwords, access/refresh tokens, reset token, reset URL, user/device/session identifiers, provider request/response data, and raw errors in memory only.

The evidence contains only:

- staging-plan identity;
- fixed scenario/version fields;
- timestamps;
- one failure-stage identifier;
- aggregate verification booleans;
- fixed step outcomes.

The composition never serializes the synthetic email, passwords, tokens, URL, provider name, sender, message ID, request body, idempotency key, user ID, device ID, session ID, or raw exception.

## Cleanup and failure behavior

The composition stops functional work after the first failure. If an account was registered but normal deletion was not verified, it invokes the adapter's bounded synthetic-account cleanup boundary. The initial failure stage is retained even if cleanup also fails.

Disabled capabilities are rechecked after a bounded failure when the initial capability check passed. Runtime close is attempted after success and failure. A capability-state change, cleanup failure, or resource-close failure prevents a passing outcome.

## Adapter obligations

A staging adapter must:

- bind all operations to one approved synthetic account;
- keep credentials and dynamic identifiers outside evidence and logs;
- use the released auth and password-reset routes or the existing service boundaries without creating a hidden route;
- bind delivery to the existing send-only password-reset contract;
- return only opaque in-memory session and delivery leases to the composition;
- treat accepted forgot-password responses as non-disclosing;
- verify old access and refresh rejection independently;
- verify invalid/replayed token responses without exposing response bodies;
- perform bounded account cleanup and close all owned resources.

## Non-goals and prohibited actions

This slice does not:

- send real email in CI;
- create or change a Resend account, API key, sender, domain, DNS, callback, webhook, or association file;
- deploy backend or mobile builds;
- enable password reset or any other public provider-backed capability;
- run migrations outside CI;
- perform native builds, device installation, OTA/EAS publication, store submission, or production activation;
- change password-reset token creation, hashing, cooldown, expiry, invalidation, replay, password replacement, or all-session revocation semantics;
- change routes, public DTOs, persistence schemas, capability contracts, or authentication policy.
