export const DATA_ACCESS_EXPORT_COACH_PROJECTION_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_COACH_SURFACE_ID =
  'coach_reviews_proposals_and_run_history' as const;

export type CoachExportSummaryStatus =
  | 'ready'
  | 'modify'
  | 'needs_input'
  | 'blocked'
  | 'valid'
  | 'completed'
  | 'rejected'
  | 'failed'
  | null;

export type CoachExportStrengthMetrics = {
  completedSets: number;
  totalReps: number;
  totalTonnage: number;
  averageActualRpe: number | null;
};

export type CoachExportStrengthProposalSet = {
  exerciseName: string;
  weight: number;
  reps: number;
  targetRpe: number;
  adjustment: 'decrease' | 'maintain' | 'increase';
  adjustmentPercent: number | null;
};

export type CoachExportStrengthProposal = {
  proposalType: 'next_workout' | 'strategy';
  strategy: 'deload' | 'maintain' | 'progress' | null;
  summary: string | null;
  dataQuality: 'sufficient' | 'limited' | null;
  confidence: number | null;
  sets: readonly CoachExportStrengthProposalSet[];
  guardrailStatus: 'valid' | 'modify' | 'blocked';
  proposedTonnage: number;
  volumeChangePercent: number | null;
};

export type CoachExportNutritionTotals = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

export type CoachExportNutritionMetrics = {
  trackedDays: number;
  missingDays: number;
  coveragePercent: number;
  completenessStatus: 'insufficient' | 'partial' | 'complete';
  averagePerCalendarDay: CoachExportNutritionTotals;
  averagePerTrackedDay: CoachExportNutritionTotals | null;
  targetAvailable: boolean;
  latestWeightAvailable: boolean;
  agentReadiness: 'ready' | 'needs_input' | 'blocked' | null;
};

export type CoachExportNutritionEnergy = {
  bmrCalories: number;
  tdeeCalories: number;
  goalAdjustedCalories: number;
  appliedDailyEnergyDeltaKcal: number;
  deltaWasClamped: boolean;
  permissibleCalories: { min: number; max: number };
  proteinGrams: { min: number; max: number };
  fatGrams: { min: number; max: number };
};

export type CoachExportNutritionProposal = {
  proposalType: 'target_reconciliation' | 'strategy';
  strategy: 'maintain' | 'reduce' | 'increase' | 'recompose' | null;
  currentTargets: CoachExportNutritionTotals | null;
  proposedTargets: CoachExportNutritionTotals;
  changes: CoachExportNutritionTotals | null;
  changed: boolean | null;
  reasonCode: string | null;
  adjustmentCadenceDays: number | null;
  dataQuality: 'partial' | 'sufficient' | 'strong' | null;
  confidence: number | null;
  userSummary: string | null;
  guardrailStatus: 'valid' | 'modify' | 'blocked';
};

export type CoachExportSafetyRestriction = {
  bodyRegion: string;
  side: string;
  severity: string;
  action: 'monitor' | 'reduce_load' | 'avoid_movement' | 'pause_training';
  movementPatterns: readonly string[];
  maximumLoadMultiplier: number;
};

export type CoachExportIssue = {
  code: string;
  severity: 'input_required' | 'warning' | 'modify' | 'hard_block';
  domain: 'strength' | 'nutrition' | 'safety_recovery' | null;
  message: string;
};

export type CoachExportSafetySummary = {
  status: 'ready' | 'modify' | 'needs_input' | 'blocked';
  latestCheckInAt: string | null;
  latestCheckInAgeHours: number | null;
  signalCount: number;
  recommendedLoadMultiplier: number;
  restrictions: readonly CoachExportSafetyRestriction[];
  issues: readonly CoachExportIssue[];
  requiresExplicitConfirmation: boolean;
};

export type CoachExportCombinedSummary = {
  reviewType: 'review' | 'proposal';
  status: 'ready' | 'modify' | 'needs_input' | 'blocked';
  strengthStatus: 'ready' | 'modify' | 'needs_input' | 'blocked';
  nutritionStatus: 'ready' | 'modify' | 'needs_input' | 'blocked';
  safetyStatus: 'ready' | 'modify' | 'needs_input' | 'blocked';
  maximumStrengthLoadMultiplier: number;
  strengthRequiresSafetyAdjustment: boolean;
  effectiveStrengthSetCount: number | null;
  effectiveStrengthTonnage: number | null;
  nutritionChanged: boolean | null;
  pendingActions: readonly string[];
  issues: readonly CoachExportIssue[];
  requiresExplicitConfirmation: boolean;
};

export type CoachExportOutcome = {
  resultKind: string | null;
  summaryStatus: CoachExportSummaryStatus;
  reasonCode: string | null;
  errorCode: string | null;
  strengthMetrics: CoachExportStrengthMetrics | null;
  strengthProposal: CoachExportStrengthProposal | null;
  nutritionMetrics: CoachExportNutritionMetrics | null;
  nutritionEnergy: CoachExportNutritionEnergy | null;
  nutritionProposal: CoachExportNutritionProposal | null;
  safety: CoachExportSafetySummary | null;
  combined: CoachExportCombinedSummary | null;
  requiresConfirmation: boolean;
  applied: boolean | null;
  automaticApplication: false;
};

export type CoachExportStage = {
  sequence: number;
  name: string;
  status: 'queued' | 'running' | 'completed' | 'rejected' | 'failed';
  startedAt: string | null;
  completedAt: string | null;
};

export type CoachExportRun = {
  domain: 'strength' | 'nutrition' | 'safety_recovery' | 'combined';
  requestType:
    | 'session_review'
    | 'next_workout_proposal'
    | 'strength_strategy_proposal'
    | 'nutrition_review'
    | 'nutrition_target_proposal'
    | 'nutrition_strategy_proposal'
    | 'safety_recovery_review'
    | 'combined_review'
    | 'combined_proposal_review';
  status: 'queued' | 'running' | 'completed' | 'rejected' | 'failed';
  requestedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  outcome: CoachExportOutcome;
  stages: readonly CoachExportStage[];
};

export type DataAccessExportCoachProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_COACH_PROJECTION_SCHEMA_VERSION;
  surfaceId: typeof DATA_ACCESS_EXPORT_COACH_SURFACE_ID;
  runs: readonly CoachExportRun[];
};
