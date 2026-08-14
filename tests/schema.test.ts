import { describe, expect, it } from 'vitest';

import { createSyncColumns } from '../src/schema/common.js';
import { schema } from '../src/schema/index.js';

describe('database schema foundation', () => {
  it('exports the canonical table map', () => {
    expect(Object.keys(schema).sort()).toEqual([
      'accountDeletionReceipts',
      'bodyMeasurements',
      'coachAgentRuns',
      'coachRuns',
      'conflicts',
      'customExercises',
      'dataAccessExportArtifacts',
      'dataAccessExportAttemptLimits',
      'dataAccessExportCleanupOperations',
      'dataAccessExportDownloadGrants',
      'dataAccessExportRequests',
      'devices',
      'exerciseCatalog',
      'fitnessProfiles',
      'foodCache',
      'foodCatalog',
      'foodEntries',
      'labDocuments',
      'labInterpretationRuns',
      'labProcessingJobs',
      'labResultDrafts',
      'labResults',
      'mealTemplates',
      'nutritionLibraryItems',
      'nutritionTargets',
      'passwordResetTokens',
      'pushDeliveryOutbox',
      'pushDeviceRegistrations',
      'recoveryCheckIns',
      'sessions',
      'socialBlocks',
      'socialContentModerationRuns',
      'socialFollowRequests',
      'socialFollows',
      'socialMediaAppeals',
      'socialMediaAssets',
      'socialMediaCleanupEvents',
      'socialMediaCleanupOperations',
      'socialMediaLegalHolds',
      'socialMediaReviewActions',
      'socialMediaReviewEvidenceExports',
      'socialModerationActions',
      'socialModerationRestrictionActions',
      'socialModerationRestrictions',
      'socialNotifications',
      'socialProfiles',
      'socialReports',
      'socialStories',
      'socialStoryCloseFriends',
      'socialStoryHighlightItems',
      'socialStoryHighlights',
      'socialStoryLikes',
      'socialStoryPushPreferences',
      'socialStoryReactions',
      'socialStoryReplies',
      'socialStoryViews',
      'socialWorkoutComments',
      'socialWorkoutPosts',
      'socialWorkoutReactions',
      'socialWriteRateLimits',
      'syncOperations',
      'trainingPrograms',
      'userLimitations',
      'users',
      'weightHistory',
      'workoutSessionExercises',
      'workoutSessions',
      'workoutSets',
      'workoutTemplates',
    ]);
  });

  it('reuses common sync columns', () => {
    const columns = createSyncColumns();

    expect(Object.keys(columns).sort()).toEqual([
      'createdAt',
      'deletedAt',
      'deviceId',
      'id',
      'revision',
      'updatedAt',
      'updatedBy',
    ]);
  });
});
