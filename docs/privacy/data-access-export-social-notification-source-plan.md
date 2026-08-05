# Social notification bounded source plan

Status: P9-D executable technical decision; notification disclosure and source implementation remain blocked.

Decision ID: `notification_bounded_repeatable_read_source_plan`.

## Scope

This plan defines deterministic source semantics for `social_notifications` without adding a query, repository, DTO, projection, route, or public response.

It complements the representation decision `notification_metadata_without_actor_or_target`, which permits at most notification type, read timestamp, and creation timestamp while omitting all actor and target data.

## Owner and row selection

A future source must:

- require an active authenticated owner;
- select only rows where `recipient_user_id` equals that owner;
- never infer ownership from actor, post, comment, dedupe, or delivery fields;
- reject self-actor data if malformed storage bypasses the database constraint.

Deleted or missing owners produce no source result. Exact deleted-owner repository behavior remains part of eventual PostgreSQL evidence rather than an authorization to implement the query now.

## Transaction and snapshot

All owner verification and notification reads must occur in one PostgreSQL transaction with:

- access mode: read only;
- isolation level: repeatable read.

This prevents one response from mixing notification states observed at different committed snapshots.

The internal notification ID may be used only as a deterministic tie-breaker. It must never be serialized or transformed into a public identifier.

## Ordering

Required order:

1. `created_at` ascending;
2. internal notification ID ascending.

The tie-breaker is required because multiple notifications may share the same timestamp.

## Source bound

Maximum eligible rows: **5,000**.

A future implementation must query at most 5,001 rows and fail closed if the result exceeds 5,000. It must not:

- silently truncate;
- return a partial page as though complete;
- invent continuation tokens;
- split one legal-response snapshot across independently committed reads.

The bound is a source-safety limit, not a legal-response maximum, product pagination policy, or retention claim.

## Validation

A future source must fail closed when:

- notification type is outside the closed registered set;
- actor equals recipient;
- required timestamps are malformed;
- notification target shape conflicts with its closed type-specific schema;
- more than 5,000 eligible rows exist;
- owner verification or source reads cannot complete in one read-only repeatable-read snapshot.

Actor and target values remain omitted from output even when they are validated internally.

## Remaining blocker

The only notification-specific unresolved decision is whether received third-party notification metadata is disclosed at all.

The executable plan therefore keeps:

- `receivedActivityDisclosure: blocked`;
- `sourceImplementationAllowed: false`;
- `social_notifications` readiness at `blocked_policy_decision`.

The global Social deterministic-bounds blocker remains active because follows, requests, blocks, comments, and reactions still lack complete table-specific source plans.

## Executable contract

Source:

- `src/privacy/data-access-export-social-notification-source-plan.ts`;
- `src/privacy/data-access-export-social-notification-disposition.ts`;
- `src/privacy/data-access-export-social-audit.ts`.

Evidence:

- `tests/data-access-export-social-audit.test.ts`.

The guards require:

- exact 5,000-row fail-closed bound;
- no silent truncation;
- deterministic `created_at` then internal-ID ordering;
- internal tie-breaker exclusion from output;
- active-owner and owner-as-recipient selection;
- one read-only repeatable-read transaction;
- closed notification-type and type-specific target-shape validation;
- self-actor rejection;
- continued disclosure and source-implementation blocking;
- continued complete Social projection blocking.

## Authorization boundary

This plan adds no query, repository, DTO, projection, migration, route, audit record, archive, delivery path, mobile UI, deployment, or production activation. It does not approve notification disclosure or public policy wording.
