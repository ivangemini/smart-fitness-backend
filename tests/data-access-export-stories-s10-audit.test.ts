import { describe, expect, it } from 'vitest';

import {
  SOCIAL_EXPORT_AUDIT_RULES,
} from '../src/privacy/data-access-export-social-audit.js';

const ruleFor = (table: string) =>
  SOCIAL_EXPORT_AUDIT_RULES.find((rule) => rule.table === table);

describe('Stories S10 data access export audit', () => {
  it(
    'exports owner-managed S10 state without counterpart or target identities',
    () => {
      expect(ruleFor('social_story_close_friends')).toMatchObject({
        rowSelection: 'owner_is_actor_only',
        readiness: 'bounded_projection_ready',
        allowedDataClasses: ['created_at'],
        unresolvedDecisions: [],
      });
      expect(
        ruleFor('social_story_close_friends')?.excludedDataClasses,
      ).toEqual(
        expect.arrayContaining([
          'member_account_id',
          'member_identity',
          'member_private_profile_fields',
          'close_friend_memberships_owned_by_other_users',
        ]),
      );

      expect(ruleFor('social_story_replies')).toMatchObject({
        rowSelection: 'owner_is_actor_only',
        readiness: 'bounded_projection_ready',
        allowedDataClasses: ['reply_body', 'created_at'],
        unresolvedDecisions: [],
      });
      expect(
        ruleFor('social_story_replies')?.excludedDataClasses,
      ).toEqual(
        expect.arrayContaining([
          'idempotency_key',
          'target_story_internal_id',
          'target_story_representation',
          'target_author_representation',
          'target_author_private_profile_fields',
          'replies_authored_by_other_users',
        ]),
      );

      expect(ruleFor('social_story_highlights')).toMatchObject({
        rowSelection: 'own_row_only',
        readiness: 'bounded_projection_ready',
        allowedDataClasses: ['highlight_title', 'created_at', 'updated_at'],
        unresolvedDecisions: [],
      });
      expect(ruleFor('social_story_highlight_items')).toMatchObject({
        rowSelection: 'own_row_only',
        readiness: 'bounded_projection_ready',
        allowedDataClasses: ['position', 'added_at'],
        unresolvedDecisions: [],
      });
      expect(
        ruleFor('social_story_highlight_items')?.excludedDataClasses,
      ).toEqual(
        expect.arrayContaining([
          'highlight_internal_id',
          'story_internal_id',
          'highlight_representation',
          'story_representation',
        ]),
      );

      expect(ruleFor('social_story_push_preferences')).toMatchObject({
        rowSelection: 'own_row_only',
        readiness: 'bounded_projection_ready',
        allowedDataClasses: [
          'interaction_push_enabled',
          'effective_enabled_constant_false',
          'updated_at',
        ],
        unresolvedDecisions: [],
      });
      expect(
        ruleFor('social_story_push_preferences')?.excludedDataClasses,
      ).toEqual(
        expect.arrayContaining([
          'push_token',
          'provider_identity',
          'delivery_metadata',
        ]),
      );
    },
  );

  it(
    'audits the expanded authored Story projection without managed media IDs',
    () => {
      expect(ruleFor('social_stories')).toMatchObject({
        rowSelection: 'own_row_only',
        readiness: 'bounded_projection_ready',
        allowedDataClasses: [
          'caption',
          'overlay_text',
          'overlay_placement',
          'audience',
          'created_at',
          'expires_at',
          'archived_at',
        ],
        unresolvedDecisions: [],
      });
      expect(ruleFor('social_stories')?.excludedDataClasses).toEqual(
        expect.arrayContaining([
          'managed_media_asset_id',
          'idempotency_key',
          'deleted_row_internal_state',
          'deleted_story_metadata',
        ]),
      );
    },
  );
});
