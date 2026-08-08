import { describe, expect, it } from 'vitest';

import { SOCIAL_EXPORT_AUDIT_RULES } from '../src/privacy/data-access-export-social-audit.js';
import {
  SOCIAL_POST_DELETED_HISTORY_DECISION_ID,
  SOCIAL_POST_DISPOSITION,
} from '../src/privacy/data-access-export-social-post-disposition.js';

describe('Social workout-post export deletion policy', () => {
  it('permanently excludes soft-deleted post history', () => {
    expect(SOCIAL_POST_DELETED_HISTORY_DECISION_ID).toBe(
      'deleted_workout_posts_permanently_excluded',
    );
    expect(SOCIAL_POST_DISPOSITION).toMatchObject({
      schemaVersion: 1,
      rowSelection: 'own_row_only',
      activePostDisclosure: 'candidate_owner_authored_content',
      deletedPostDisclosure: 'permanently_excluded',
      lifecycleSemantics: 'current_non_deleted_rows_only',
      sourceImplementationAllowed: false,
    });
    expect(SOCIAL_POST_DISPOSITION.excludedDataClasses).toEqual(
      expect.arrayContaining([
        'deleted_row_internal_state',
        'deleted_post_snapshot',
        'deleted_post_caption',
      ]),
    );
  });

  it('removes deleted-post history from the post audit blockers', () => {
    const postRule = SOCIAL_EXPORT_AUDIT_RULES.find(
      (rule) => rule.table === 'social_workout_posts',
    );

    expect(postRule).toMatchObject({
      rowSelection: 'own_row_only',
      readiness: 'bounded_projection_ready',
      unresolvedDecisions: [],
    });
    expect(postRule?.excludedDataClasses).toEqual(
      expect.arrayContaining(['deleted_post_snapshot', 'deleted_post_caption']),
    );
  });
});
