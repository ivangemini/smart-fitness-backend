import {
  BACKEND_DATA_INVENTORY as BASE_BACKEND_DATA_INVENTORY,
  type BackendDataInventoryGroup,
} from './backend-data-inventory.js';

export const ADMIN_CONTROL_PLANE_DATA_INVENTORY: BackendDataInventoryGroup = {
  id: 'admin_control_plane',
  tables: [
    'admin_role_assignments',
    'admin_audit_events',
    'admin_account_controls',
    'admin_feature_flags',
  ],
  category: 'restricted_operational_control_plane',
  contains:
    'Persisted administrator role assignments, bounded administrative audit metadata, account suspension state/reason codes and operational feature-flag state. Password hashes, refresh-token hashes, provider credentials, raw user-authored payloads and arbitrary operator notes are excluded.',
  purpose:
    'Authorize reviewed administrative operations, preserve durable accountability for control-plane mutations, enforce account suspension and store explicit operational feature switches.',
  ownership: 'mixed_policy_controlled',
  retention:
    'Role assignments and account controls follow the referenced account lifecycle; feature flags follow the service operational lifecycle. Audit events are retained under the administrative audit policy even when actor identity is later removed, with actor references set null on account deletion.',
  deletion:
    'Account deletion cascades that account’s role assignment and account-control row. Actor/updater references in audit events and feature flags are set null so shared operational history/state is not deleted merely because one operator account is removed.',
  transmission: ['authenticated_api', 'internal_only'],
  userControls:
    'Only authenticated administrators with the required persisted permission may read or mutate the reviewed control-plane surfaces. Ordinary user APIs cannot read role assignments, audit events, account controls or feature flags.',
};

export const KNOWLEDGE_CANONICAL_DATA_INVENTORY: BackendDataInventoryGroup = {
  id: 'knowledge_canonical_content',
  tables: [
    'knowledge_concepts',
    'knowledge_articles',
    'knowledge_article_versions',
    'knowledge_article_version_concepts',
    'knowledge_sources',
    'knowledge_claims',
    'knowledge_claim_sources',
    'knowledge_quiz_items',
    'knowledge_quiz_item_claims',
    'knowledge_quiz_item_concepts',
    'knowledge_paths',
    'knowledge_path_versions',
    'knowledge_path_steps',
  ],
  category: 'service_shared_educational_content',
  contains:
    'Stable Knowledge article and learning-path identities, immutable localized article/path versions, exact ordered path-to-article-version references, concepts, reviewed claims, evidence-source metadata, quiz items and bounded quiz options. Account learning history and Coach recommendation state are not stored in this group.',
  purpose:
    'Serve versioned evidence-linked educational content, reviewed curriculum navigation and prevalidated quiz material to authenticated clients without generating scientific factual content or canonical curriculum order on demand.',
  ownership: 'service_shared',
  retention:
    'Service editorial lifecycle. Published article and path versions remain immutable; superseded versions may be retained for version provenance while removal or archival follows a separately reviewed editorial policy rather than account lifetime.',
  deletion:
    'Service-level editorial removal or archival rather than account deletion. Deleting an individual account does not delete canonical Knowledge content or reviewed learning-path definitions.',
  transmission: ['authenticated_api'],
  userControls:
    'Authenticated users may read published Knowledge content and reviewed learning paths. They cannot mutate shared editorial records through reader APIs; account-owned learning evidence is isolated in the knowledge_learning_state inventory group.',
};

export const KNOWLEDGE_LEARNING_STATE_DATA_INVENTORY: BackendDataInventoryGroup =
  {
    id: 'knowledge_learning_state',
    tables: ['knowledge_learning_states'],
    category: 'private_account_learning_activity',
    contains:
      'Account-owned exact Knowledge article/version reading evidence, successful reviewed quiz-item identities, completion timestamps and internal revision metadata. Hidden answer keys, raw answer text, provider payloads and model reasoning are not stored.',
    purpose:
      'Remember informational read/understood state across devices, support bounded offline retry convergence, deterministic refresh guidance and account subject-access export.',
    ownership: 'account_owned',
    retention:
      'Account lifetime for the minimum structured learning evidence required by the reviewed product contract.',
    deletion:
      'Rows cascade with authenticated account deletion. Deleting one account never deletes shared canonical Knowledge content.',
    transmission: ['authenticated_api', 'internal_only'],
    userControls:
      'Authenticated users can explicitly mark the current exact article version read, submit reviewed quiz selections for server evaluation, read their private state and include the state in account export.',
  };

export const TRAINER_COLLABORATION_DATA_INVENTORY: BackendDataInventoryGroup = {
  id: 'trainer_collaboration_authority',
  tables: [
    'trainer_relationships',
    'trainer_relationship_events',
    'trainer_comments',
    'trainer_proposals',
  ],
  category: 'private_cross_account_authorization',
  contains:
    'Explicit client/trainer relationship state, allowlisted read scopes, bounded invitation/acceptance/revocation lifecycle events, bounded trainer-authored collaboration comments and C4 workout-template metadata proposals with exact target identity/revision and human provenance. Social follows, AI Coach authority, raw private fitness rows, fitness notes, sync internals, account emails and credentials are excluded.',
  purpose:
    'Persist explicit revocable human-trainer delegation, comments and deterministic client-review proposals while authorizing only purpose-specific minimized fitness projections for exact granted scopes. C4 proposal rows do not grant direct fitness mutation authority.',
  ownership: 'mixed_policy_controlled',
  retention:
    'Relationship, lifecycle-event, trainer-comment and trainer-proposal rows exist only while both participant accounts exist. Revoked relationship history remains bounded until either participant account is deleted. Final proposal export/audit outcome hardening belongs to the reviewed C5 package before production activation.',
  deletion:
    'Both client and trainer foreign keys cascade on account deletion, immediately removing the relationship, lifecycle events, trainer comments and trainer proposals so no authorization-capable orphan survives either participant.',
  transmission: ['authenticated_api', 'internal_only'],
  userControls:
    'An authenticated client creates a scoped invitation; the invited trainer accepts; either participant can revoke. C3 permits exact-scope minimized reads and trainer-authored comments. C4 permits trainer-authored, client-visible workout-template metadata proposals and trainer withdrawal only; Apply remains disabled until C5 explicit client authority is implemented and revalidated.',
};

export const BACKEND_DATA_INVENTORY: readonly BackendDataInventoryGroup[] = [
  ...BASE_BACKEND_DATA_INVENTORY,
  ADMIN_CONTROL_PLANE_DATA_INVENTORY,
  KNOWLEDGE_CANONICAL_DATA_INVENTORY,
  KNOWLEDGE_LEARNING_STATE_DATA_INVENTORY,
  TRAINER_COLLABORATION_DATA_INVENTORY,
];
