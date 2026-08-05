import {
  SOCIAL_NOTIFICATION_TYPES,
  type SocialNotificationType,
} from '../schema/social-notifications.js';

export const SOCIAL_NOTIFICATION_DISPOSITION_SCHEMA_VERSION = 1 as const;
export const SOCIAL_NOTIFICATION_DECISION_ID =
  'notification_metadata_without_actor_or_target' as const;

export const SOCIAL_NOTIFICATION_ALLOWED_DATA_CLASSES = [
  'notification_type',
  'read_at',
  'created_at',
] as const;

export const SOCIAL_NOTIFICATION_REMAINING_BLOCKERS = [
  'third_party_received_activity_disclosure',
  'notification_bounds_and_snapshot_semantics',
] as const;

export type SocialNotificationDisposition = {
  schemaVersion: typeof SOCIAL_NOTIFICATION_DISPOSITION_SCHEMA_VERSION;
  decisionId: typeof SOCIAL_NOTIFICATION_DECISION_ID;
  table: 'social_notifications';
  rowSelection: 'owner_is_subject_only';
  allowedNotificationTypes: readonly SocialNotificationType[];
  allowedDataClasses: typeof SOCIAL_NOTIFICATION_ALLOWED_DATA_CLASSES;
  actorRepresentation: 'omit';
  targetRepresentation: 'omit';
  actorLifecycleSemantics: 'no_export_effect';
  targetLifecycleSemantics: 'no_export_effect';
  receivedActivityDisclosure: 'blocked';
  remainingBlockers: typeof SOCIAL_NOTIFICATION_REMAINING_BLOCKERS;
  sourceImplementationAllowed: false;
};

export const SOCIAL_NOTIFICATION_DISPOSITION: SocialNotificationDisposition = {
  schemaVersion: SOCIAL_NOTIFICATION_DISPOSITION_SCHEMA_VERSION,
  decisionId: SOCIAL_NOTIFICATION_DECISION_ID,
  table: 'social_notifications',
  rowSelection: 'owner_is_subject_only',
  allowedNotificationTypes: SOCIAL_NOTIFICATION_TYPES,
  allowedDataClasses: SOCIAL_NOTIFICATION_ALLOWED_DATA_CLASSES,
  actorRepresentation: 'omit',
  targetRepresentation: 'omit',
  actorLifecycleSemantics: 'no_export_effect',
  targetLifecycleSemantics: 'no_export_effect',
  receivedActivityDisclosure: 'blocked',
  remainingBlockers: SOCIAL_NOTIFICATION_REMAINING_BLOCKERS,
  sourceImplementationAllowed: false,
};
