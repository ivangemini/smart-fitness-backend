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
  ],
  category: 'service_shared_educational_content',
  contains:
    'Stable Knowledge article identities, immutable localized article versions, concepts, reviewed claims, evidence-source metadata, quiz items and bounded quiz options. Account learning history and Coach recommendation state are not stored in this group.',
  purpose:
    'Serve versioned evidence-linked educational content and prevalidated quiz material to authenticated clients without generating scientific factual content on demand.',
  ownership: 'service_shared',
  retention:
    'Service editorial lifecycle. Published versions remain immutable; superseded versions may be retained for version provenance while removal or archival follows a separately reviewed editorial policy rather than account lifetime.',
  deletion:
    'Service-level editorial removal or archival rather than account deletion. Deleting an individual account does not delete canonical Knowledge content.',
  transmission: ['authenticated_api'],
  userControls:
    'Authenticated users may read published Knowledge content. They cannot mutate shared editorial records through the reader API; future account-owned learning state requires a separate privacy/export/deletion contract.',
};

export const BACKEND_DATA_INVENTORY: readonly BackendDataInventoryGroup[] = [
  ...BASE_BACKEND_DATA_INVENTORY,
  KNOWLEDGE_CANONICAL_DATA_INVENTORY,
];
