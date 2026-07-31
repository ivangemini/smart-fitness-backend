# Social moderation operations

This is an internal database-backed workflow for reviewing Social reports and explicitly restricting reported Social targets. It is not an HTTP API and must not be exposed to mobile clients or public networks.

## Trust boundary

The operator must already have approved access to the backend environment and `DATABASE_URL`. The CLI does not create a separate staff identity system and does not bypass database access controls.

The queue output contains:

- report ID;
- target type;
- bounded report reason;
- report status;
- bounded public evidence snapshot;
- created and updated timestamps.

It does not return reporter IDs, target user IDs, email addresses, authentication/session/device data, or private fitness data.

## Build

```bash
npm ci
npm run build
```

## List reports

The default queue is the oldest 25 reports with status `received`.

```bash
DATABASE_URL='postgresql://...' npm run social:moderation -- list
```

An explicit bounded filter can be used:

```bash
DATABASE_URL='postgresql://...' npm run social:moderation -- \
  list --status reviewing --limit 50
```

Supported statuses:

- `received`
- `reviewing`
- `actioned`
- `dismissed`

The list limit must be between 1 and 100.

## Transition a report

Every mutation requires the report ID, destination status, stable operator identifier, and a bounded reason code.

Claim a received report:

```bash
DATABASE_URL='postgresql://...' npm run social:moderation -- \
  transition \
  --report-id '11111111-1111-4111-8111-111111111111' \
  --to-status reviewing \
  --operator-id moderator.one \
  --reason triage
```

Resolve a reviewed report as a recorded policy violation:

```bash
DATABASE_URL='postgresql://...' npm run social:moderation -- \
  transition \
  --report-id '11111111-1111-4111-8111-111111111111' \
  --to-status actioned \
  --operator-id moderator.one \
  --reason policy_violation
```

Dismiss a reviewed report:

```bash
DATABASE_URL='postgresql://...' npm run social:moderation -- \
  transition \
  --report-id '11111111-1111-4111-8111-111111111111' \
  --to-status dismissed \
  --operator-id moderator.one \
  --reason no_violation
```

Reopen a resolved report:

```bash
DATABASE_URL='postgresql://...' npm run social:moderation -- \
  transition \
  --report-id '11111111-1111-4111-8111-111111111111' \
  --to-status reviewing \
  --operator-id moderator.two \
  --reason reopened
```

## Allowed report transitions

| From | To | Action | Allowed reason codes |
| --- | --- | --- | --- |
| `received` | `reviewing` | claim | `triage` |
| `reviewing` | `actioned` | resolve | `policy_violation` |
| `reviewing` | `dismissed` | resolve | `no_violation`, `duplicate`, `insufficient_evidence`, `other` |
| `actioned` or `dismissed` | `reviewing` | reopen | `reopened` |

Any other transition fails closed.

## Hide an actioned target

A restriction is an explicit operator action. Resolving a report as `actioned` does not automatically hide anything.

```bash
DATABASE_URL='postgresql://...' npm run social:moderation -- \
  restrict \
  --action hide \
  --report-id '11111111-1111-4111-8111-111111111111' \
  --operator-id moderator.one \
  --reason policy_violation
```

Allowed hide reasons:

- `policy_violation`
- `urgent_safety`
- `other`

The source report must currently be `actioned`. The target is derived only from that report; the CLI does not accept a username, user ID, post ID, or comment ID from the operator.

Supported targets:

- Social profile;
- workout post;
- workout comment.

An active restriction is server-authoritative. Public Social reads treat the restricted target as unavailable without exposing moderation status. Profile restrictions also block new Social writes that require an active Social profile. Existing private fitness, authentication, and sync data are not changed.

Repeating the same hide command is idempotent and does not append another audit event.

## Restore a restricted target

Reopen or dismiss the source report before restoring the target. Restoration is also explicit and never follows automatically from a status transition.

```bash
DATABASE_URL='postgresql://...' npm run social:moderation -- \
  restrict \
  --action restore \
  --report-id '11111111-1111-4111-8111-111111111111' \
  --operator-id moderator.two \
  --reason appeal_accepted
```

Allowed restore reasons:

- `manual_restore`
- `appeal_accepted`
- `other`

The source report must currently be `reviewing` or `dismissed`. Repeating a restore after the target is already restored is idempotent and does not append another audit event.

## Restriction visibility semantics

While active:

- a profile is absent from profile lookup, relationship lists, feeds, notifications, reaction counts, and report target resolution;
- posts from a restricted profile are absent even when the individual post has no separate restriction;
- a restricted post is absent from detail, profile post lists, the following feed, comments, reactions, notifications, and reporting;
- a restricted comment is absent from comment lists, related notifications, and reporting while its parent post remains available;
- restricted profiles cannot update their Social profile, follow or approve requests, publish workouts, comment, or react;
- usernames remain reserved and the underlying user/private application data remain intact;
- owner/account deletion cascades remain available.

Public DTOs and stable error contracts are unchanged. Restrictions are represented through the existing bounded not-found or profile-required behavior.

## Audit behavior

Report status update and audit insertion occur in one database transaction. A concurrent stale transition cannot append an audit entry.

Restriction state changes and restriction-audit insertion also occur in one database transaction. Current restriction state is mutable only through the service workflow; restriction action rows are append-only.

Audit rows contain only:

- report or restriction reference;
- operator identifier;
- action;
- previous and next report status where applicable;
- bounded reason code;
- timestamp.

Audit rows reject direct updates and deletes. Deleting the parent user/report/restriction through an approved account-deletion cascade removes dependent audit rows.

## Deliberate exclusions

This workflow does not:

- edit user-authored profile, post, or comment content;
- delete private workouts or other private application data;
- suspend authentication or restrict the whole account;
- expose a staff/admin HTTP API;
- perform automated enforcement from report volume or reason;
- notify reporters or reported users;
- implement a legal appeal or retention policy;
- replace production access controls, incident procedures, or legal review.
