export * from './common.js';
export * from './account-deletion-receipts.js';
export * from './admin-control-plane.js';
export * from './data-access-export-attempt-limits.js';
export * from './data-access-export-requests.js';
export * from './data-access-export-delivery.js';
export * from './users.js';
export * from './devices.js';
export * from './push-device-registrations.js';
export * from './push-delivery-outbox.js';
export * from './sessions.js';
export * from './password-reset-tokens.js';
export * from './labs.js';
export * from './lab-interpretation-runs.js';
export * from './social-profiles.js';
export * from './social-graph.js';
export * from './social-stories.js';
export * from './social-story-expansion.js';
export * from './social-story-likes.js';
export * from './social-story-reactions.js';
export * from './social-workout-posts.js';
export * from './social-workout-reactions.js';
export * from './social-workout-comments.js';
export * from './social-notifications.js';
export * from './social-write-rate-limits.js';
export * from './social-reports.js';
export * from './social-moderation-actions.js';
export * from './social-moderation-restrictions.js';
export * from './social-content-moderation-runs.js';
export * from './social-media-appeals.js';
export * from './social-media-assets.js';
export * from './social-media-cleanup-operations.js';
export * from './social-media-review-actions.js';
export * from './social-media-review-evidence-exports.js';
export * from './trainer-collaboration.js';
export * from './trainer-comments.js';
export * from './trainer-proposals.js';
export * from './fitness/index.js';
export * from './catalog/index.js';
export * from './sync/index.js';
export * from './coach/index.js';
export * from './knowledge/index.js';

import { accountDeletionReceipts } from './account-deletion-receipts.js';
import {
  adminAccountControls,
  adminAuditEvents,
  adminFeatureFlags,
  adminRoleAssignments,
} from './admin-control-plane.js';
import { dataAccessExportAttemptLimits } from './data-access-export-attempt-limits.js';
import {
  dataAccessExportArtifacts,
  dataAccessExportCleanupOperations,
  dataAccessExportDownloadGrants,
} from './data-access-export-delivery.js';
import { dataAccessExportRequests } from './data-access-export-requests.js';
import { bodyMeasurements } from './fitness/body-measurements.js';
import { customExercises } from './fitness/custom-exercises.js';
import { fitnessProfiles } from './fitness/fitness-profiles.js';
import { foodEntries } from './fitness/food-entries.js';
import { mealTemplates } from './fitness/meal-templates.js';
import { nutritionLibraryItems } from './fitness/nutrition-library-items.js';
import { nutritionTargets } from './fitness/nutrition-targets.js';
import { recoveryCheckIns } from './fitness/recovery-check-ins.js';
import { trainingPrograms } from './fitness/training-programs.js';
import { userLimitations } from './fitness/user-limitations.js';
import { workoutSessionExercises } from './fitness/workout-session-exercises.js';
import { workoutSessions } from './fitness/workout-sessions.js';
import { workoutSets } from './fitness/workout-sets.js';
import { workoutTemplates } from './fitness/workout-templates.js';
import { devices } from './devices.js';
import { exerciseCatalog } from './catalog/exercise-catalog.js';
import { foodCatalog } from './catalog/food-catalog.js';
import { foodCache } from './catalog/food-cache.js';
import { labInterpretationRuns } from './lab-interpretation-runs.js';
import {
  labDocuments,
  labProcessingJobs,
  labResultDrafts,
  labResults,
} from './labs.js';
import {
  knowledgeArticles,
  knowledgeArticleVersionConcepts,
  knowledgeArticleVersions,
  knowledgeClaims,
  knowledgeClaimSources,
  knowledgeConcepts,
  knowledgeLearningStates,
  knowledgePaths,
  knowledgePathSteps,
  knowledgePathVersions,
  knowledgeQuizItemClaims,
  knowledgeQuizItemConcepts,
  knowledgeQuizItems,
  knowledgeSources,
} from './knowledge/index.js';
import { pushDeliveryOutbox } from './push-delivery-outbox.js';
import { pushDeviceRegistrations } from './push-device-registrations.js';
import { sessions } from './sessions.js';
import { passwordResetTokens } from './password-reset-tokens.js';
import { socialContentModerationRuns } from './social-content-moderation-runs.js';
import {
  socialBlocks,
  socialFollowRequests,
  socialFollows,
} from './social-graph.js';
import { socialMediaAppeals } from './social-media-appeals.js';
import { socialMediaAssets } from './social-media-assets.js';
import {
  socialMediaCleanupEvents,
  socialMediaCleanupOperations,
  socialMediaLegalHolds,
} from './social-media-cleanup-operations.js';
import { socialMediaReviewActions } from './social-media-review-actions.js';
import { socialMediaReviewEvidenceExports } from './social-media-review-evidence-exports.js';
import { socialModerationActions } from './social-moderation-actions.js';
import {
  socialModerationRestrictionActions,
  socialModerationRestrictions,
} from './social-moderation-restrictions.js';
import { socialNotifications } from './social-notifications.js';
import { socialProfiles } from './social-profiles.js';
import { socialReports } from './social-reports.js';
import {
  socialStoryCloseFriends,
  socialStoryHighlightItems,
  socialStoryHighlights,
  socialStoryPushPreferences,
  socialStoryReplies,
} from './social-story-expansion.js';
import { socialStoryLikes } from './social-story-likes.js';
import { socialStoryReactions } from './social-story-reactions.js';
import { socialStories, socialStoryViews } from './social-stories.js';
import { socialWorkoutComments } from './social-workout-comments.js';
import { socialWorkoutPosts } from './social-workout-posts.js';
import { socialWorkoutReactions } from './social-workout-reactions.js';
import { socialWriteRateLimits } from './social-write-rate-limits.js';
import { conflicts } from './sync/conflicts.js';
import { syncOperations } from './sync/sync-operations.js';
import {
  trainerRelationshipEvents,
  trainerRelationships,
} from './trainer-collaboration.js';
import { trainerComments } from './trainer-comments.js';
import { trainerProposals } from './trainer-proposals.js';
import { users } from './users.js';
import { weightHistory } from './fitness/weight-history.js';
import { coachRuns } from './coach/coach-runs.js';
import { coachAgentRuns } from './coach/coach-agent-runs.js';

export const schema = {
  accountDeletionReceipts,
  adminRoleAssignments,
  adminAuditEvents,
  adminAccountControls,
  adminFeatureFlags,
  dataAccessExportAttemptLimits,
  dataAccessExportRequests,
  dataAccessExportArtifacts,
  dataAccessExportDownloadGrants,
  dataAccessExportCleanupOperations,
  users,
  devices,
  pushDeviceRegistrations,
  pushDeliveryOutbox,
  sessions,
  passwordResetTokens,
  labDocuments,
  labResultDrafts,
  labResults,
  labProcessingJobs,
  labInterpretationRuns,
  socialProfiles,
  socialFollows,
  socialFollowRequests,
  socialBlocks,
  socialStories,
  socialStoryViews,
  socialStoryCloseFriends,
  socialStoryReplies,
  socialStoryHighlights,
  socialStoryHighlightItems,
  socialStoryPushPreferences,
  socialStoryLikes,
  socialStoryReactions,
  socialWorkoutPosts,
  socialWorkoutReactions,
  socialWorkoutComments,
  socialNotifications,
  socialWriteRateLimits,
  socialReports,
  socialModerationActions,
  socialModerationRestrictions,
  socialModerationRestrictionActions,
  socialContentModerationRuns,
  socialMediaAppeals,
  socialMediaAssets,
  socialMediaCleanupEvents,
  socialMediaCleanupOperations,
  socialMediaLegalHolds,
  socialMediaReviewActions,
  socialMediaReviewEvidenceExports,
  trainerRelationships,
  trainerRelationshipEvents,
  trainerComments,
  trainerProposals,
  workoutTemplates,
  workoutSessions,
  workoutSessionExercises,
  workoutSets,
  foodEntries,
  mealTemplates,
  nutritionTargets,
  nutritionLibraryItems,
  fitnessProfiles,
  userLimitations,
  recoveryCheckIns,
  weightHistory,
  bodyMeasurements,
  trainingPrograms,
  customExercises,
  exerciseCatalog,
  foodCatalog,
  foodCache,
  syncOperations,
  conflicts,
  coachRuns,
  coachAgentRuns,
  knowledgeConcepts,
  knowledgeArticles,
  knowledgeArticleVersions,
  knowledgeArticleVersionConcepts,
  knowledgeSources,
  knowledgeClaims,
  knowledgeClaimSources,
  knowledgeQuizItems,
  knowledgeQuizItemClaims,
  knowledgeQuizItemConcepts,
  knowledgeLearningStates,
  knowledgePaths,
  knowledgePathVersions,
  knowledgePathSteps,
} as const;
