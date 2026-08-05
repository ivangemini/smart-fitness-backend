from pathlib import Path


def replace_once(path: str, old: str, new: str) -> None:
    file_path = Path(path)
    text = file_path.read_text()
    count = text.count(old)
    if count != 1:
        raise SystemExit(f'{path}: expected one match, found {count}: {old[:160]!r}')
    file_path.write_text(text.replace(old, new, 1))


replace_once(
    'docs/privacy/data-access-export-social-audit.md',
    """Reviewed for this decision against:

- backend `main` before this slice: `9a19bff2bf8ce327b7cbeda77fc3097c5994b40e`;
- mobile `main`: `4cf8494c8a960874747ff8b3cc32109f3c91aadc`;
- backend PR #171 bounded the owned-profile/owned-post source without registering a complete Social projection;
- backend PR #172 resolved managed-media disposition as separate notice-only mixed-policy data;
- no open mobile or backend pull requests before this branch.
""",
    """Reviewed for this decision against:

- backend `main` before this slice: `f35a8c0b9a343ac759e1d617c7d088d599b0ed7a`;
- mobile `main`: `ff65bc46459922c81531f2070789c0980fc55294`;
- backend PR #171 bounded the owned-profile/owned-post source without registering a complete Social projection;
- backend PR #172 resolved managed-media disposition as separate notice-only mixed-policy data;
- backend PR #173 resolved notification actor/target representation while preserving disclosure and source blocking;
- no open mobile or backend pull requests before this branch.
""",
)
replace_once(
    'docs/privacy/data-access-export-social-audit.md',
    '- managed-media and notification disposition contracts;',
    '- managed-media and notification disposition contracts plus the bounded notification source plan;',
)
replace_once(
    'docs/privacy/data-access-export-social-audit.md',
    'Managed media is assigned to a separate notice-only surface. Notification actor and target representation are resolved by permanent omission. Remaining third-party disclosure, counterpart, action-target, inaccessible-record, and deterministic-bound decisions continue to block the complete Social projection.',
    'Managed media is assigned to a separate notice-only surface. Notification actor and target representation are resolved by permanent omission, and notification-specific bounds/order/snapshot semantics are resolved through a fail-closed source plan. Remaining third-party disclosure, counterpart, action-target, inaccessible-record, and other-table deterministic-bound decisions continue to block the complete Social projection.',
)
replace_once(
    'docs/privacy/data-access-export-social-audit.md',
    """The decision does not approve disclosure of received notifications. Notification rows still reveal third-party activity, so source implementation remains blocked on received-activity disclosure and deterministic bounds/snapshot semantics.

Evidence: `docs/privacy/data-access-export-social-notification-disposition.md`.
""",
    """The decision does not approve disclosure of received notifications. Notification rows still reveal third-party activity, so source implementation remains blocked on received-activity disclosure.

Evidence: `docs/privacy/data-access-export-social-notification-disposition.md`.

## Resolved notification source-plan semantics

Decision ID: `notification_bounded_repeatable_read_source_plan`.

A future notification source must:

- verify an active authenticated owner;
- select only rows where the owner is the recipient;
- read owner and notifications in one read-only repeatable-read PostgreSQL transaction;
- order by `created_at` ascending and internal notification ID ascending;
- omit the internal tie-breaker from output;
- fail closed above 5,000 eligible rows;
- prohibit silent truncation, continuation tokens, or independently committed pages;
- validate the closed notification type and type-specific target shape;
- reject malformed self-actor rows.

These are technical source semantics, not approval to query or disclose notifications. Deleted-owner, cross-user isolation, real overflow, and snapshot consistency remain future PostgreSQL evidence requirements.

Evidence: `docs/privacy/data-access-export-social-notification-source-plan.md`.
""",
)
replace_once(
    'docs/privacy/data-access-export-social-audit.md',
    'The representation is independent of actor/target lifecycle because neither is exposed. However, received-activity disclosure and deterministic bounds/snapshot semantics remain unresolved, so notification source implementation is not approved.',
    'The representation is independent of actor/target lifecycle because neither is exposed. The bounded source plan defines owner selection, ordering, repeatable-read semantics, validation, and a 5,000-row fail-closed maximum. Received-activity disclosure remains unresolved, so notification source implementation is not approved.',
)
replace_once(
    'docs/privacy/data-access-export-social-audit.md',
    """`src/privacy/data-access-export-social-notification-disposition.ts` records:

- exact agreement with the closed notification type set;
- the three-field metadata allowlist;
- actor/target omission and lifecycle independence;
- continued received-activity disclosure blocking;
- continued source-implementation blocking.

Focused tests preserve exact candidate-table coverage, incoming-block exclusion, managed-media registry alignment, notification actor/target omission, and all global implementation blockers.
""",
    """`src/privacy/data-access-export-social-notification-disposition.ts` records:

- exact agreement with the closed notification type set;
- the three-field metadata allowlist;
- actor/target omission and lifecycle independence;
- continued received-activity disclosure blocking;
- continued source-implementation blocking.

`src/privacy/data-access-export-social-notification-source-plan.ts` records:

- active-owner and owner-as-recipient selection;
- one read-only repeatable-read transaction;
- deterministic timestamp/internal-ID ordering;
- internal tie-breaker exclusion;
- 5,000-row fail-closed overflow behavior;
- no silent truncation or paging;
- closed type/target validation and self-actor rejection.

Focused tests preserve exact candidate-table coverage, incoming-block exclusion, managed-media registry alignment, notification actor/target omission, notification source-plan semantics, and all global implementation blockers.
""",
)
replace_once(
    'docs/privacy/data-access-export-social-audit.md',
    '4. deterministic row bounds, ordering and repeatable-read snapshot behavior for every remaining table;',
    '4. deterministic row bounds, ordering and repeatable-read snapshot behavior for the remaining graph/action tables;',
)
replace_once(
    'docs/privacy/data-access-export-social-audit.md',
    'Strict own-post parsing, bounded own-profile/own-post snapshot semantics, managed-media disposition, and notification actor/target omission are resolved. They do not authorize graph, action, received-activity, notification, or media projection expansion.',
    'Strict own-post parsing, bounded own-profile/own-post snapshot semantics, managed-media disposition, notification actor/target omission, and notification-specific source-plan semantics are resolved. They do not authorize graph, action, received-activity, notification, or media projection expansion.',
)
replace_once(
    'docs/privacy/data-access-export-social-audit.md',
    '- notification actor/target absence and closed type parsing;',
    '- notification actor/target absence, closed type/target parsing, 5,000-row overflow, deterministic ordering, deleted-owner behavior, and repeatable-read consistency;',
)

replace_once(
    'docs/privacy/data-access-export-social-projection.md',
    """Received-notification disclosure and notification source implementation remain blocked. Bounds, ordering, repeatable-read semantics, deleted-owner behavior, and PostgreSQL isolation evidence are not yet defined.

Evidence: `docs/privacy/data-access-export-social-notification-disposition.md`.
""",
    """Received-notification disclosure and notification source implementation remain blocked.

The separate source plan now defines active-owner/recipient selection, one read-only repeatable-read transaction, deterministic `created_at`/internal-ID ordering, internal tie-breaker exclusion, a 5,000-row fail-closed maximum, no silent truncation, closed type/target validation, and self-actor rejection. Deleted-owner, cross-user isolation, real overflow, and snapshot consistency remain future PostgreSQL evidence rather than implemented behavior.

Evidence:

- `docs/privacy/data-access-export-social-notification-disposition.md`;
- `docs/privacy/data-access-export-social-notification-source-plan.md`.
""",
)
replace_once(
    'docs/privacy/data-access-export-social-projection.md',
    '- `src/privacy/data-access-export-social-notification-disposition.ts`;',
    '- `src/privacy/data-access-export-social-notification-disposition.ts`;\n- `src/privacy/data-access-export-social-notification-source-plan.ts`;',
)
replace_once(
    'docs/privacy/data-access-export-social-projection.md',
    '- deterministic bounds and snapshot semantics for every remaining table, including notifications.',
    '- deterministic bounds and snapshot semantics for the remaining graph/action tables.',
)
replace_once(
    'docs/privacy/data-access-export-social-projection.md',
    'Managed media is conservatively assigned to a separate notice-only mixed-policy surface. Notification actor and target representation are resolved by omission. Neither decision authorizes a new source.',
    'Managed media is conservatively assigned to a separate notice-only mixed-policy surface. Notification actor/target representation and notification-specific source-plan semantics are resolved. These decisions do not authorize notification disclosure or a new source.',
)
