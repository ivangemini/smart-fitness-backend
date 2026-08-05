# Social data-access export projection

Status: P9-D provider-neutral source projection.

Surface ID: `social_relationships_and_account_activity`.

This source boundary prepares an ownership-safe Social projection. It does not activate an export route, assemble multiple surfaces, generate an archive, select a delivery provider, or expose a mobile control.

## Included owner data

The projection includes only reviewed user-facing values from the authenticated owner's Social state:

- the owner's Social profile: username, display name, avatar URL, bio, visibility, and timestamps;
- accounts the owner follows and accounts following the owner;
- follow requests sent and received by the owner;
- blocks initiated by the owner;
- active workout posts authored by the owner, rebuilt from a strict version-1 snapshot parser;
- aggregate reaction and comment counts from other users on active posts authored by the owner;
- reactions and comments authored by the owner, with only the target post author's current Social handle and target post timestamp;
- notifications received by the owner, with only type, current actor handle, target post timestamp, read timestamp, and creation timestamp.

Other accounts are represented only by the current `username` and `displayName` from `social_profiles`. Missing Social profiles are represented as `null`; account UUIDs are never substituted as public identifiers.

## Explicit exclusions

The projection does not expose:

- user, profile, follow, request, block, post, reaction, comment, notification, media, session, or revision IDs;
- password, session, token, device, sync, ownership, or idempotency material;
- source workout session IDs or source workout revisions;
- post media-asset IDs or managed-media metadata;
- notification dedupe keys or comment target IDs;
- incoming block records or the identity of accounts that blocked the owner;
- bodies or actor lists for comments received on the owner's posts;
- lists of users who reacted to the owner's posts;
- other users' bio, avatar URL, visibility, account metadata, email, or private fields;
- deleted workout posts;
- raw JSON containers or unknown snapshot fields;
- publish attempts, reports, moderation runs, action restrictions, anti-abuse state, media moderation, appeals, provider payloads, or operational lifecycle data.

Social moderation, restriction, managed-media, and anti-abuse tables remain notice-only or mixed-policy surfaces under the preparation registry.

## Snapshot and integrity rules

All Social source reads occur in one read-only `REPEATABLE READ` PostgreSQL transaction after verifying that the authenticated owner exists and is not deleted.

The source applies deterministic ordering and fails closed when:

- a workout snapshot is malformed, extended with unknown fields, or uses an unsupported version;
- a relationship or notification illegally points back to the owner where self-reference is forbidden;
- an authored reaction, comment, or notification references a missing post;
- an authored comment body is empty;
- a notification type is outside the registered closed set;
- a source-specific bound is exceeded.

The projection deliberately allows a relationship counterparty to be `null` when the related account has no current Social profile. It does not fall back to an internal user ID.

## Source bounds

The repository fails closed above:

- 2,000 records for each follow/request direction;
- 1,000 blocks initiated by the owner;
- 1,000 active authored posts;
- 5,000 authored reactions;
- 5,000 authored comments;
- 5,000 received notifications;
- 20,000 aggregate incoming reactions and comments on the owner's active posts;
- 15,000 referenced posts or counterparty profiles.

These are source safety bounds, not product pagination or legal-response policy.

## Evidence

Implementation:

- `src/repositories/data-access-export-social-snapshot-parser.ts`;
- `src/repositories/data-access-export-social-records.ts`;
- `src/repositories/data-access-export-social-repository.ts`;
- `src/privacy/data-access-export-social-projection.ts`.

Tests:

- `tests/data-access-export-social-projection.test.ts`;
- `tests/data-access-export-social-repository.test.ts`;
- `tests/data-access-export-projection-registry-alignment.test.ts`.

The PostgreSQL evidence covers owner isolation, deleted owners, incoming-block exclusion, other-user field minimization, received-engagement aggregation, internal identifier exclusion, and one repeatable-read snapshot across Social tables.

## Remaining boundary

This projection remains disconnected from data-access preparation and optional route composition. Completion of all candidate source projections does not authorize:

- multi-surface assembly;
- audit or idempotency persistence;
- pagination or export-size policy;
- archive generation;
- secure delivery, expiry, or revocation;
- mobile integration;
- deployment or production activation.
