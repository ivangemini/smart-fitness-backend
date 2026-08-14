import type { RepositoryDb } from '../db/repository.js';

import { BodyMeasurementRepository } from './body-measurement-repository.js';
import { CoachRunRepository } from './coach-run-repository.js';
import { CustomExerciseRepository } from './custom-exercise-repository.js';
import { DeviceRepository } from './device-repository.js';
import { FitnessProfileRepository } from './fitness-profile-repository.js';
import { FoodEntryRepository } from './food-entry-repository.js';
import { LabInterpretationRunRepository } from './lab-interpretation-run-repository.js';
import { LabLifecycleRepository } from './lab-lifecycle-repository.js';
import { LabReadRepository } from './lab-read-repository.js';
import { LabRepository } from './lab-repository.js';
import { MealTemplateRepository } from './meal-template-repository.js';
import { NutritionContextRepository } from './nutrition-context-repository.js';
import { NutritionLibraryItemRepository } from './nutrition-library-item-repository.js';
import { NutritionTargetRepository } from './nutrition-target-repository.js';
import { PushDeliveryOutboxRepository } from './push-delivery-outbox-repository.js';
import { RecoveryCheckInRepository } from './recovery-check-in-repository.js';
import { SessionRepository } from './session-repository.js';
import { SocialContentModerationRunRepository } from './social-content-moderation-run-repository.js';
import { SocialGraphRepository } from './social-graph-repository.js';
import { SocialMediaAppealRepository } from './social-media-appeal-repository.js';
import { SocialMediaAssetRepository } from './social-media-asset-repository.js';
import { SocialMediaReviewRepository } from './social-media-review-repository.js';
import { SocialModerationRepository } from './social-moderation-repository.js';
import { SocialModerationRestrictionRepository } from './social-moderation-restriction-repository.js';
import { SocialNotificationRepository } from './social-notification-repository.js';
import { SocialProfileRepository } from './social-profile-repository.js';
import { SocialReportRepository } from './social-report-repository.js';
import { SocialStoryArchiveRepository } from './social-story-archive-repository.js';
import { SocialStoryExpansionFacadeRepository } from './social-story-expansion-facade-repository.js';
import { SocialStoryLikeRepository } from './social-story-like-repository.js';
import { SocialStoryReactionRepository } from './social-story-reaction-repository.js';
import { SocialStoryRepository } from './social-story-repository.js';
import { SocialWorkoutCommentRepository } from './social-workout-comment-repository.js';
import { SocialWorkoutPostRepository } from './social-workout-post-repository.js';
import { SocialWorkoutReactionRepository } from './social-workout-reaction-repository.js';
import { SocialWriteRateLimitRepository } from './social-write-rate-limit-repository.js';
import { StrengthContextRepository } from './strength-context-repository.js';
import { SyncRepository } from './sync-repository.js';
import { TrainingProgramRepository } from './training-program-repository.js';
import { UserLimitationRepository } from './user-limitation-repository.js';
import { UserRepository } from './user-repository.js';
import { WeightHistoryRepository } from './weight-history-repository.js';
import { WorkoutSessionRepository } from './workout-session-repository.js';
import { WorkoutTemplateRepository } from './workout-template-repository.js';

export class RepositoryLayer {
  readonly users: UserRepository;
  readonly devices: DeviceRepository;
  readonly sessions: SessionRepository;
  readonly pushDeliveryOutbox: PushDeliveryOutboxRepository;
  readonly socialProfiles: SocialProfileRepository;
  readonly socialGraph: SocialGraphRepository;
  readonly socialContentModerationRuns: SocialContentModerationRunRepository;
  readonly socialMediaAppeals: SocialMediaAppealRepository;
  readonly socialMediaAssets: SocialMediaAssetRepository;
  readonly socialMediaReviews: SocialMediaReviewRepository;
  readonly socialModeration: SocialModerationRepository;
  readonly socialModerationRestrictions: SocialModerationRestrictionRepository;
  readonly socialNotifications: SocialNotificationRepository;
  readonly socialReports: SocialReportRepository;
  readonly socialStories: SocialStoryRepository;
  readonly socialStoryArchive: SocialStoryArchiveRepository;
  readonly socialStoryExpansion: SocialStoryExpansionFacadeRepository;
  readonly socialStoryLikes: SocialStoryLikeRepository;
  readonly socialStoryReactions: SocialStoryReactionRepository;
  readonly socialWorkoutPosts: SocialWorkoutPostRepository;
  readonly socialWorkoutReactions: SocialWorkoutReactionRepository;
  readonly socialWorkoutComments: SocialWorkoutCommentRepository;
  readonly socialWriteRateLimits: SocialWriteRateLimitRepository;
  readonly sync: SyncRepository;
  readonly weightHistory: WeightHistoryRepository;
  readonly bodyMeasurements: BodyMeasurementRepository;
  readonly workoutSessions: WorkoutSessionRepository;
  readonly workoutTemplates: WorkoutTemplateRepository;
  readonly trainingPrograms: TrainingProgramRepository;
  readonly customExercises: CustomExerciseRepository;
  readonly foodEntries: FoodEntryRepository;
  readonly mealTemplates: MealTemplateRepository;
  readonly nutritionTargets: NutritionTargetRepository;
  readonly nutritionLibraryItems: NutritionLibraryItemRepository;
  readonly fitnessProfiles: FitnessProfileRepository;
  readonly userLimitations: UserLimitationRepository;
  readonly recoveryCheckIns: RecoveryCheckInRepository;
  readonly labs: LabRepository;
  readonly labReads: LabReadRepository;
  readonly labLifecycle: LabLifecycleRepository;
  readonly labInterpretationRuns: LabInterpretationRunRepository;
  readonly coachRuns: CoachRunRepository;
  readonly strengthContext: StrengthContextRepository;
  readonly nutritionContext: NutritionContextRepository;

  constructor(readonly db: RepositoryDb) {
    this.users = new UserRepository(db);
    this.devices = new DeviceRepository(db);
    this.sessions = new SessionRepository(db);
    this.pushDeliveryOutbox = new PushDeliveryOutboxRepository(db);
    this.socialProfiles = new SocialProfileRepository(db);
    this.socialGraph = new SocialGraphRepository(db);
    this.socialContentModerationRuns = new SocialContentModerationRunRepository(
      db,
    );
    this.socialMediaAppeals = new SocialMediaAppealRepository(db);
    this.socialMediaAssets = new SocialMediaAssetRepository(db);
    this.socialMediaReviews = new SocialMediaReviewRepository(db);
    this.socialModeration = new SocialModerationRepository(db);
    this.socialModerationRestrictions =
      new SocialModerationRestrictionRepository(db);
    this.socialNotifications = new SocialNotificationRepository(db);
    this.socialReports = new SocialReportRepository(db);
    this.socialStories = new SocialStoryRepository(db);
    this.socialStoryArchive = new SocialStoryArchiveRepository(db);
    this.socialStoryExpansion = new SocialStoryExpansionFacadeRepository(db);
    this.socialStoryLikes = new SocialStoryLikeRepository(db);
    this.socialStoryReactions = new SocialStoryReactionRepository(db);
    this.socialWorkoutPosts = new SocialWorkoutPostRepository(db);
    this.socialWorkoutReactions = new SocialWorkoutReactionRepository(db);
    this.socialWorkoutComments = new SocialWorkoutCommentRepository(db);
    this.socialWriteRateLimits = new SocialWriteRateLimitRepository(db);
    this.sync = new SyncRepository(db);
    this.weightHistory = new WeightHistoryRepository(db);
    this.bodyMeasurements = new BodyMeasurementRepository(db);
    this.workoutSessions = new WorkoutSessionRepository(db);
    this.workoutTemplates = new WorkoutTemplateRepository(db);
    this.trainingPrograms = new TrainingProgramRepository(db);
    this.customExercises = new CustomExerciseRepository(db);
    this.foodEntries = new FoodEntryRepository(db);
    this.mealTemplates = new MealTemplateRepository(db);
    this.nutritionTargets = new NutritionTargetRepository(db);
    this.nutritionLibraryItems = new NutritionLibraryItemRepository(db);
    this.fitnessProfiles = new FitnessProfileRepository(db);
    this.userLimitations = new UserLimitationRepository(db);
    this.recoveryCheckIns = new RecoveryCheckInRepository(db);
    this.labs = new LabRepository(db);
    this.labReads = new LabReadRepository(db);
    this.labLifecycle = new LabLifecycleRepository(db);
    this.labInterpretationRuns = new LabInterpretationRunRepository(db);
    this.coachRuns = new CoachRunRepository(db);
    this.strengthContext = new StrengthContextRepository(db);
    this.nutritionContext = new NutritionContextRepository(db);
  }

  async runInTransaction<T>(
    operation: (repositories: RepositoryLayer) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction(async (tx: RepositoryDb) =>
      operation(new RepositoryLayer(tx)),
    );
  }
}

export const createRepositoryLayer = (db: RepositoryDb): RepositoryLayer =>
  new RepositoryLayer(db);
