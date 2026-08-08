export const SOCIAL_ACTIVITY_TARGET_DISPOSITION_SCHEMA_VERSION = 1 as const;
export const SOCIAL_ACTIVITY_TARGET_REFERENCE_DECISION_ID =
  'workout_activity_target_reference_omitted' as const;

export const SOCIAL_ACTIVITY_TARGET_TABLES = [
  'social_workout_reactions',
  'social_workout_comments',
] as const;

export type SocialActivityTargetTable =
  (typeof SOCIAL_ACTIVITY_TARGET_TABLES)[number];

export type SocialActivityTargetDispositionRule = {
  table: SocialActivityTargetTable;
  rowSelection: 'owner_is_actor_only';
  targetPostRepresentation: 'omit';
  targetAuthorRepresentation: 'omit';
  targetLifecycleSemantics: 'unresolved';
  sourceImplementationAllowed: false;
};

export const SOCIAL_ACTIVITY_TARGET_DISPOSITION_RULES: readonly SocialActivityTargetDispositionRule[] =
  [
    {
      table: 'social_workout_reactions',
      rowSelection: 'owner_is_actor_only',
      targetPostRepresentation: 'omit',
      targetAuthorRepresentation: 'omit',
      targetLifecycleSemantics: 'unresolved',
      sourceImplementationAllowed: false,
    },
    {
      table: 'social_workout_comments',
      rowSelection: 'owner_is_actor_only',
      targetPostRepresentation: 'omit',
      targetAuthorRepresentation: 'omit',
      targetLifecycleSemantics: 'unresolved',
      sourceImplementationAllowed: false,
    },
  ];

export const SOCIAL_ACTIVITY_TARGET_REMAINING_BLOCKERS = [
  'deleted_or_inaccessible_target_semantics',
  'deterministic_bounds_and_snapshot_semantics',
] as const;
