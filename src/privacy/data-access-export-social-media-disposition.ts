import type {
  DataAccessExportDisposition,
  DataAccessExportRowScope,
  DataAccessExportSurfaceId,
} from './data-access-export-preparation.js';

export const SOCIAL_MANAGED_MEDIA_DISPOSITION_SCHEMA_VERSION = 1 as const;
export const SOCIAL_MANAGED_MEDIA_DECISION_ID =
  'managed_media_notice_only' as const;
export const SOCIAL_MANAGED_MEDIA_SURFACE_ID =
  'managed_media_metadata' satisfies DataAccessExportSurfaceId;
export const SOCIAL_MANAGED_MEDIA_DISPOSITION =
  'notice_only' satisfies DataAccessExportDisposition;
export const SOCIAL_MANAGED_MEDIA_ROW_SCOPE =
  'mixed_policy_review' satisfies DataAccessExportRowScope;

export const SOCIAL_MANAGED_MEDIA_GOVERNANCE_TABLES = [
  'social_media_appeals',
  'social_media_assets',
  'social_media_cleanup_events',
  'social_media_cleanup_operations',
  'social_media_legal_holds',
  'social_media_review_actions',
  'social_media_review_evidence_exports',
] as const;

export type SocialManagedMediaBinding =
  | 'profile_avatar'
  | 'workout_post_media';

export type SocialManagedMediaDispositionRule = {
  binding: SocialManagedMediaBinding;
  sourceTable: 'social_profiles' | 'social_workout_posts';
  referenceFields: readonly string[];
  sourceProjectionAction: 'exclude';
  noticeSurfaceId: typeof SOCIAL_MANAGED_MEDIA_SURFACE_ID;
  disposition: typeof SOCIAL_MANAGED_MEDIA_DISPOSITION;
  unavailableReferenceSemantics: 'export_owned_content_without_media';
  excludedDataClasses: readonly string[];
};

const dispositionRule = (
  value: SocialManagedMediaDispositionRule,
): SocialManagedMediaDispositionRule => value;

const MANAGED_MEDIA_EXCLUDED_DATA_CLASSES = [
  'raw_media_url',
  'managed_media_asset_id',
  'public_media_descriptor',
  'private_object_keys',
  'content_hashes',
  'provider_and_model_identifiers',
  'moderation_and_ocr_signals',
  'manual_review_metadata',
  'appeal_and_legal_hold_metadata',
  'cleanup_delivery_and_retention_internals',
] as const;

export const SOCIAL_MANAGED_MEDIA_DISPOSITION_RULES: readonly SocialManagedMediaDispositionRule[] =
  [
    dispositionRule({
      binding: 'profile_avatar',
      sourceTable: 'social_profiles',
      referenceFields: ['avatar_url', 'avatar_media_asset_id'],
      sourceProjectionAction: 'exclude',
      noticeSurfaceId: SOCIAL_MANAGED_MEDIA_SURFACE_ID,
      disposition: SOCIAL_MANAGED_MEDIA_DISPOSITION,
      unavailableReferenceSemantics: 'export_owned_content_without_media',
      excludedDataClasses: MANAGED_MEDIA_EXCLUDED_DATA_CLASSES,
    }),
    dispositionRule({
      binding: 'workout_post_media',
      sourceTable: 'social_workout_posts',
      referenceFields: ['media_asset_id'],
      sourceProjectionAction: 'exclude',
      noticeSurfaceId: SOCIAL_MANAGED_MEDIA_SURFACE_ID,
      disposition: SOCIAL_MANAGED_MEDIA_DISPOSITION,
      unavailableReferenceSemantics: 'export_owned_content_without_media',
      excludedDataClasses: MANAGED_MEDIA_EXCLUDED_DATA_CLASSES,
    }),
  ];

export const SOCIAL_MANAGED_MEDIA_NOTICE_PROJECTION_IMPLEMENTATION_ALLOWED =
  false as const;
