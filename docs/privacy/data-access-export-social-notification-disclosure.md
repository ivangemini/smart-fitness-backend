# Social notification disclosure decision

Updated: 2026-08-07

## Decision

Decision ID: `received_notification_metadata_permanently_excluded`.

Received Social notification metadata is permanently excluded from account data-access exports.

The exclusion applies even to the minimized actor/target-free shape previously bounded to:

- notification type;
- read timestamp;
- creation timestamp.

Received notification rows describe activity initiated by another account and delivered to the owner. They are not treated as owner-authored export data. Omitting actor and target representation reduces exposure but does not convert received third-party activity into owner-authored content.

## Preserved technical constraints

The previously reviewed notification source plan remains recorded only as a non-implementable specification:

- active authenticated owner verification;
- recipient-only row selection;
- one read-only `REPEATABLE READ` transaction;
- deterministic `created_at ASC`, then internal notification ID ASC ordering;
- internal tie-breaker never exported;
- fail-closed 5,000-row bound;
- no silent truncation, continuation token, or independently committed page;
- closed notification-type and target-shape validation;
- self-actor rejection;
- missing or deleted owner fails closed.

These constraints do not authorize a query or source implementation.

## Resulting state

- `receivedActivityDisclosure: permanently_excluded`;
- `sourceImplementationAllowed: false`;
- `social_notifications` audit readiness: `permanently_excluded`;
- no unresolved notification-specific export decision remains;
- the complete Social projection remains globally blocked by unrelated graph/action-table decisions.

## Explicit non-scope

This decision adds no:

- query or repository;
- DTO or projection;
- route or schema;
- migration;
- archive or delivery path;
- mobile UI;
- deployment or production activation.

Incoming block disclosure remains permanently prohibited. Managed media remains a separate notice-only mixed-policy surface. The bounded `social_profile_and_authored_posts` source remains a partial source and does not become a seventh complete projection.
