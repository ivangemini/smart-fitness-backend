# Social moderation operations

This is an internal database-backed workflow for reviewing Social reports. It is not an HTTP API and must not be exposed to mobile clients or public networks.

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

## Allowed transitions

| From | To | Action | Allowed reason codes |
| --- | --- | --- | --- |
| `received` | `reviewing` | claim | `triage` |
| `reviewing` | `actioned` | resolve | `policy_violation` |
| `reviewing` | `dismissed` | resolve | `no_violation`, `duplicate`, `insufficient_evidence`, `other` |
| `actioned` or `dismissed` | `reviewing` | reopen | `reopened` |

Any other transition fails closed.

## Audit behavior

Status update and audit insertion occur in one database transaction. A concurrent stale transition cannot append an audit entry.

Audit rows contain only:

- report ID;
- operator identifier;
- action;
- previous and next status;
- bounded reason code;
- timestamp.

Audit rows reject direct updates and deletes. Deleting the parent report through an approved account-deletion cascade removes its audit rows.

## Deliberate exclusions

This workflow does not:

- delete, hide, or edit user content;
- suspend or restrict accounts;
- expose a staff/admin HTTP API;
- notify reporters or reported users;
- provide legal retention policy;
- replace production access controls, incident procedures, or legal review.
