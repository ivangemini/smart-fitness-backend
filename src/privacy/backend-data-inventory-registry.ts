import {
  BACKEND_DATA_INVENTORY as BASE_BACKEND_DATA_INVENTORY,
  type BackendDataInventoryGroup,
} from './backend-data-inventory.js';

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

export const BACKEND_DATA_INVENTORY: readonly BackendDataInventoryGroup[] = [
  ...BASE_BACKEND_DATA_INVENTORY,
  KNOWLEDGE_CANONICAL_DATA_INVENTORY,
  KNOWLEDGE_LEARNING_STATE_DATA_INVENTORY,
];
