import { getTableName } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { BACKEND_DATA_INVENTORY } from '../src/privacy/backend-data-inventory-registry.js';
import { schema } from '../src/schema/index.js';
import { EXPECTED_PUBLIC_TABLES } from './helpers/expected-public-tables.js';

const inventoryTables = BACKEND_DATA_INVENTORY.flatMap((group) => group.tables);
const schemaTables = Object.values(schema).map((table) => getTableName(table));

const sorted = (values: readonly string[]) => [...values].sort();

describe('backend technical data inventory', () => {
  it('covers every Drizzle table exactly once', () => {
    expect(new Set(inventoryTables).size).toBe(inventoryTables.length);
    expect(sorted(inventoryTables)).toEqual(sorted(EXPECTED_PUBLIC_TABLES));
    expect(sorted(schemaTables)).toEqual(sorted(EXPECTED_PUBLIC_TABLES));
  });

  it('requires explicit purpose, ownership, retention, deletion and controls', () => {
    const ids = new Set<string>();

    for (const group of BACKEND_DATA_INVENTORY) {
      expect(ids.has(group.id), group.id).toBe(false);
      ids.add(group.id);
      expect(group.tables.length, group.id).toBeGreaterThan(0);
      expect(group.category.trim(), group.id).not.toBe('');
      expect(group.contains.trim(), group.id).not.toBe('');
      expect(group.purpose.trim(), group.id).not.toBe('');
      expect(group.retention.trim(), group.id).not.toBe('');
      expect(group.deletion.trim(), group.id).not.toBe('');
      expect(group.transmission.length, group.id).toBeGreaterThan(0);
      expect(group.userControls.trim(), group.id).not.toBe('');
    }
  });

  it('keeps exceptional retention and service-shared domains explicit', () => {
    const media = BACKEND_DATA_INVENTORY.find(
      (group) => group.id === 'social_media_governance',
    );
    const moderation = BACKEND_DATA_INVENTORY.find(
      (group) => group.id === 'social_safety_and_moderation',
    );
    const catalogs = BACKEND_DATA_INVENTORY.find(
      (group) => group.id === 'shared_catalogs_and_provider_cache',
    );
    const knowledge = BACKEND_DATA_INVENTORY.find(
      (group) => group.id === 'knowledge_canonical_content',
    );

    expect(media?.tables).toContain('social_media_legal_holds');
    expect(media?.exceptionalRetention).toContain('expiry');
    expect(moderation?.ownership).toBe('mixed_policy_controlled');
    expect(catalogs?.ownership).toBe('service_shared');
    expect(catalogs?.deletion).toContain('rather than account deletion');
    expect(knowledge?.ownership).toBe('service_shared');
    expect(knowledge?.deletion).toContain('rather than account deletion');
    expect(knowledge?.tables).toContain('knowledge_article_versions');
  });

  it('documents raw-data minimization in high-risk processing groups', () => {
    const coach = BACKEND_DATA_INVENTORY.find(
      (group) => group.id === 'coach_runs',
    );
    const moderation = BACKEND_DATA_INVENTORY.find(
      (group) => group.id === 'social_safety_and_moderation',
    );
    const media = BACKEND_DATA_INVENTORY.find(
      (group) => group.id === 'social_media_governance',
    );

    expect(coach?.contains).toContain('Hidden chain-of-thought is excluded');
    expect(moderation?.contains).toContain('Raw provider payloads');
    expect(media?.contains).toContain('Raw OCR text');
  });
});
