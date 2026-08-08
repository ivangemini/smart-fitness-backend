# Operational retention contracts

Status: P9-B1 source contract.

This document covers data that can exist outside the primary PostgreSQL tables inventoried in `docs/privacy/backend-data-inventory.md`. The executable registry is `src/privacy/operational-retention-registry.ts`.

The registry does not invent infrastructure guarantees. A surface with no selected provider, maximum lifetime, access model, expiry mechanism or deletion evidence remains `unset_blocker` and blocks activation.

## Contract fields

Every operational surface records:

- responsible owner;
- purpose;
- allowed and forbidden data classes;
- access boundary;
- maximum retention rule or explicit blocker;
- deletion/expiry mechanism;
- failure evidence;
- relationship to account deletion;
- source evidence;
- activation state.

Retention rules are limited to:

- `zero`: no persistence or background transmission;
- `days`: source-enforced bounded artifact retention;
- `record_expiry`: each record carries an expiry/lifecycle boundary, but provider execution may remain deployment-gated;
- `unset_blocker`: no acceptable production retention guarantee exists yet.

## Current source-enforced boundaries

### Application logging

Fastify/Pino now redacts:

- authorization and cookie headers;
- request and response bodies;
- passwords and password hashes;
- access, refresh and generic tokens/token hashes;
- API/provider keys.

The censor remains visible as `[REDACTED]` so operators can distinguish a deliberately removed field from an absent field. Request IDs, route/status metadata and bounded operational error information remain available.

This is data minimization, not a retention guarantee. Production log destination, maximum lifetime, operator roles and expiry evidence are still blockers.

### CI and release evidence

Current source-enforced artifact lifetimes are:

- backend pull-request/main failure artifacts: 3 days;
- exact-source release and adversarial evidence: 30 days;
- focused scheduled-validation logs may use shorter retention as documented by their workflow.

CI evidence must remain synthetic and source-focused. Production data, real user tokens, provider credentials and provider payloads are forbidden.

### Support diagnostics

Support diagnostics retain nothing by default and have no backend ingestion or background upload. They contain exact release provenance and aggregate sync metadata only. Email, tokens, ownership IDs, payloads, health values and nutrition text remain excluded.

## Media lifecycle surfaces

Quarantine origins, normalized private masters and approved delivery derivatives use record/lifecycle expiry and explicit cleanup operations. Cleanup state includes bounded attempts/error codes and event history.

These surfaces remain activation-blocked because source contracts do not prove that a selected object-storage/CDN provider has lifecycle rules, deployed cleanup workers, invalidation behavior and deletion evidence. A database cascade does not delete external bytes.

Legal holds may delay destructive cleanup only through the bounded source contract. They are not permission for indefinite retention.

## Data-access export artifacts

`data_access_export_artifacts` is now a separate account-scoped operational surface.

The source contract requires:

- private object storage only;
- a non-identifying opaque artifact reference in the object key;
- no public ACL or public object URL;
- application-level expiry no later than 24 hours after artifact creation;
- cleanup on expiry, revocation, failed storage integrity, or account deletion;
- exact content-length and SHA-256 verification after storage write and before delivery;
- a short-lived download grant whose raw token is returned once and whose persistent form contains only a hash;
- a matching authenticated owner session in addition to the grant token.

The surface remains `activationBlocked: true`. The source-level 24-hour expiry is not proof that an external provider deleted bytes. Production activation still requires a selected private object-storage environment, durable artifact/grant state, cleanup selection/worker semantics, access evidence and provider-specific lifecycle/deletion proof.

## Provider-bound surfaces

The following remain blocked until a provider-specific contract is reviewed and verified:

- password-reset email delivery metadata;
- Coach model requests;
- text moderation requests;
- media classifier requests;
- media OCR requests;
- food provider cache;
- managed object storage and CDN delivery;
- data-access export object storage.

A provider contract must define at minimum:

- region and subprocessors where relevant;
- training/reuse policy;
- request/response retention and zero-retention options;
- deletion/expiry API or provider lifecycle;
- access controls and support access;
- incident handling;
- bounded error/usage evidence retained by Smart Fitness;
- account-deletion relationship;
- attribution/cache terms for food data where relevant.

Credentials and raw provider responses are never approved retention fields in the Smart Fitness registry.

## Logs and backups

Application-log, reverse-proxy-log and database-backup retention remain blocked. Before production use, the operator must provide:

- named platform/provider;
- exact maximum retention;
- encryption and key ownership;
- access roles and access review;
- deletion/expiry mechanism;
- failure/expiry monitoring;
- restoration scope for backups;
- account-deletion and environment-retirement handling;
- incident/legal-hold exception process.

Backups cannot satisfy immediate row-level deletion by themselves. The policy must define the bounded period during which deleted account data may remain only inside protected recovery generations and how it disappears through generation expiry.

## Review evidence and incident copies

Review-evidence metadata currently records asset ID, operator ID, state version, hash and size. The external export destination and byte lifecycle are not defined, so review exports remain blocked.

Incident copies are permitted only under a declared case, named responders, minimum scope, integrity evidence and explicit expiry or authorized bounded hold. An unrestricted database dump or indefinite copy is forbidden.

## Account-deletion relationships

Operational surfaces use four relationships:

- `account_scoped_cleanup_required`: external bytes/metadata must participate in deletion;
- `aggregate_not_account_scoped`: minimized operational aggregates are not direct account records, but still require bounded retention;
- `exceptional_retention_review_required`: backups, provider/audit evidence or incident data need a reviewed bounded exception;
- `not_account_scoped`: shared source/CI/reference evidence is not deleted per account.

These labels do not override legal requirements. They ensure the source does not silently treat every external surface as deleted when the PostgreSQL user row is removed.

## Activation rule

A production capability is not retention-ready while any required surface is `activationBlocked: true`.

Removing a blocker requires source evidence for the exact provider/environment and does not authorize deployment, migration, provider calls, worker scheduling, object deletion, legal-hold changes or production activation.
