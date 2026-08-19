import { AppError } from '../../lib/errors.js';
import type { CoachQuestionRouterOutput } from './agents/question-router.contract.js';
import type { NutritionCoachContext } from './context/nutrition-context-builder.js';
import type { SafetyRecoveryContext } from './context/safety-recovery-context-builder.js';
import type { StrengthCoachContext } from './context/strength-context-builder.js';

export const COACH_QUESTION_EVIDENCE_SCHEMA_VERSION = 1 as const;
const MAX_SAFETY_CHECK_INS = 14;
const MAX_STRENGTH_SESSIONS = 20;
const MAX_EXERCISES_PER_SESSION = 30;
const E1RM_MAX_REPS = 12;

export type CoachQuestionStrengthExerciseEvidence = {
  exerciseName: string;
  completedSets: number;
  totalReps: number;
  maxWeight: number;
  maxEstimatedOneRepMax: number | null;
  averageActualRpe: number | null;
};

export type CoachQuestionStrengthEvidence = {
  period: {
    sessionCount: number;
    earliestStartedAt: string | null;
    latestFinishedAt: string | null;
  };
  exerciseResolution: {
    query: string | null;
    matched: boolean;
    canonicalNames: string[];
  };
  latestWeight: {
    value: number;
    unit: string;
    measuredAt: string;
  } | null;
  sessions: Array<{
    workoutTitle: string | null;
    finishedAt: string;
    durationMinutes: number;
    exercises: CoachQuestionStrengthExerciseEvidence[];
  }>;
};

export type CoachQuestionNutritionEvidence = {
  period: NutritionCoachContext['period'];
  target: null | {
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    fiber: number | null;
    waterMl: number | null;
  };
  profile: null | {
    goal: string | null;
    activityLevel: string | null;
    trainingExperience: string | null;
    trainingDaysPerWeek: number | null;
    targetWeightKg: number | null;
    targetWeeklyWeightChangeKg: number | null;
  };
  loggedDayCount: number;
  totalEntryCount: number;
  loggedDays: Array<{
    date: string;
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    entryCount: number;
  }>;
  weightTrend: {
    sampleCount: number;
    earliest: { value: number; unit: string; measuredAt: string } | null;
    latest: { value: number; unit: string; measuredAt: string } | null;
    delta: number | null;
  };
};

export type CoachQuestionSafetyEvidence = {
  period: SafetyRecoveryContext['period'];
  summary: SafetyRecoveryContext['summary'];
  limitations: Array<{
    kind: SafetyRecoveryContext['limitations'][number]['kind'];
    bodyRegion: string;
    side: SafetyRecoveryContext['limitations'][number]['side'];
    severity: SafetyRecoveryContext['limitations'][number]['severity'];
    trainingImpact: SafetyRecoveryContext['limitations'][number]['trainingImpact'];
    movementPatterns: string[];
    onsetDate: string | null;
  }>;
  recentCheckIns: Array<{
    recordedAt: string;
    sleepDurationHours: number | null;
    sleepQuality: number | null;
    fatigue: number | null;
    soreness: number | null;
    stress: number | null;
    painInterference: number | null;
    readiness: number | null;
  }>;
};

export type CoachQuestionEvidence = {
  schemaVersion: typeof COACH_QUESTION_EVIDENCE_SCHEMA_VERSION;
  scopes: CoachQuestionRouterOutput['scopes'];
  strength?: CoachQuestionStrengthEvidence;
  nutrition?: CoachQuestionNutritionEvidence;
  safetyRecovery?: CoachQuestionSafetyEvidence;
};

const round = (value: number, digits = 2) => {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const normalizeExerciseName = (value: string) =>
  value
    .trim()
    .toLocaleLowerCase()
    .replace(/[\s_-]+/g, ' ');

const estimatedOneRepMax = (weight: number, reps: number) => {
  if (
    !Number.isFinite(weight) ||
    !Number.isInteger(reps) ||
    weight <= 0 ||
    reps < 1 ||
    reps > E1RM_MAX_REPS
  ) {
    return null;
  }
  return round(weight * (1 + reps / 30));
};

const average = (values: number[]) =>
  values.length > 0
    ? round(values.reduce((sum, value) => sum + value, 0) / values.length)
    : null;

const buildStrengthEvidence = (
  context: StrengthCoachContext,
  exerciseQuery: string | null,
): CoachQuestionStrengthEvidence => {
  const query = exerciseQuery?.trim() || null;
  const normalizedQuery = query ? normalizeExerciseName(query) : null;
  const canonicalNames = Array.from(
    new Set(
      context.sessions.flatMap((session) =>
        session.sets
          .filter((set) => set.completed)
          .map((set) => set.exerciseName),
      ),
    ),
  ).sort((left, right) => left.localeCompare(right));
  const matchedCanonicalNames = normalizedQuery
    ? canonicalNames.filter(
        (name) => normalizeExerciseName(name) === normalizedQuery,
      )
    : canonicalNames;
  const allowedNames = new Set(
    matchedCanonicalNames.map(normalizeExerciseName),
  );

  const sessions = context.sessions
    .slice(0, MAX_STRENGTH_SESSIONS)
    .map((session) => {
      const grouped = new Map<
        string,
        {
          name: string;
          reps: number[];
          weights: number[];
          e1rm: number[];
          rpe: number[];
        }
      >();
      session.sets.forEach((set) => {
        if (!set.completed) return;
        const normalizedName = normalizeExerciseName(set.exerciseName);
        if (normalizedQuery && !allowedNames.has(normalizedName)) return;
        const current = grouped.get(normalizedName) ?? {
          name: set.exerciseName,
          reps: [],
          weights: [],
          e1rm: [],
          rpe: [],
        };
        current.reps.push(set.reps);
        current.weights.push(set.weight);
        const estimate = estimatedOneRepMax(set.weight, set.reps);
        if (estimate !== null) current.e1rm.push(estimate);
        if (set.actualRpe !== null) current.rpe.push(set.actualRpe);
        grouped.set(normalizedName, current);
      });
      const exercises = Array.from(grouped.values())
        .map((item): CoachQuestionStrengthExerciseEvidence => ({
          exerciseName: item.name,
          completedSets: item.reps.length,
          totalReps: item.reps.reduce((sum, value) => sum + value, 0),
          maxWeight: item.weights.length > 0 ? Math.max(...item.weights) : 0,
          maxEstimatedOneRepMax:
            item.e1rm.length > 0 ? Math.max(...item.e1rm) : null,
          averageActualRpe: average(item.rpe),
        }))
        .sort((left, right) =>
          left.exerciseName.localeCompare(right.exerciseName),
        )
        .slice(0, MAX_EXERCISES_PER_SESSION);
      return {
        workoutTitle: session.workoutTitle,
        finishedAt: session.finishedAt,
        durationMinutes: session.durationMinutes,
        exercises,
      };
    });

  return {
    period: {
      sessionCount: context.history.sessionCount,
      earliestStartedAt: context.history.earliestStartedAt,
      latestFinishedAt: context.history.latestFinishedAt,
    },
    exerciseResolution: {
      query,
      matched:
        query === null
          ? canonicalNames.length > 0
          : matchedCanonicalNames.length > 0,
      canonicalNames: query === null ? canonicalNames : matchedCanonicalNames,
    },
    latestWeight: context.latestWeight,
    sessions,
  };
};

const buildNutritionEvidence = (
  context: NutritionCoachContext,
): CoachQuestionNutritionEvidence => {
  const byDate = new Map<
    string,
    CoachQuestionNutritionEvidence['loggedDays'][number]
  >();
  context.entries.forEach((entry) => {
    const current = byDate.get(entry.date) ?? {
      date: entry.date,
      calories: 0,
      protein: 0,
      carbs: 0,
      fats: 0,
      entryCount: 0,
    };
    current.calories += entry.calories;
    current.protein += entry.protein;
    current.carbs += entry.carbs;
    current.fats += entry.fats;
    current.entryCount += 1;
    byDate.set(entry.date, current);
  });
  const loggedDays = Array.from(byDate.values())
    .map((day) => ({
      ...day,
      calories: round(day.calories),
      protein: round(day.protein),
      carbs: round(day.carbs),
      fats: round(day.fats),
    }))
    .sort((left, right) => right.date.localeCompare(left.date));
  const weights = [...(context.weightHistory ?? [])].sort((left, right) =>
    left.measuredAt.localeCompare(right.measuredAt),
  );
  const earliest = weights[0] ?? null;
  const latest = weights.at(-1) ?? context.latestWeight;
  const delta =
    earliest && latest && earliest.unit === latest.unit
      ? round(latest.value - earliest.value)
      : null;

  return {
    period: context.period,
    target: context.target
      ? {
          calories: context.target.calories,
          protein: context.target.protein,
          carbs: context.target.carbs,
          fats: context.target.fats,
          fiber: context.target.fiber,
          waterMl: context.target.waterMl,
        }
      : null,
    profile: context.fitnessProfile
      ? {
          goal: context.fitnessProfile.goal,
          activityLevel: context.fitnessProfile.activityLevel,
          trainingExperience: context.fitnessProfile.trainingExperience,
          trainingDaysPerWeek: context.fitnessProfile.trainingDaysPerWeek,
          targetWeightKg: context.fitnessProfile.targetWeightKg,
          targetWeeklyWeightChangeKg:
            context.fitnessProfile.targetWeeklyWeightChangeKg,
        }
      : null,
    loggedDayCount: loggedDays.length,
    totalEntryCount: context.entries.length,
    loggedDays,
    weightTrend: {
      sampleCount: weights.length,
      earliest,
      latest,
      delta,
    },
  };
};

const buildSafetyEvidence = (
  context: SafetyRecoveryContext,
): CoachQuestionSafetyEvidence => ({
  period: context.period,
  summary: context.summary,
  limitations: context.limitations.map((item) => ({
    kind: item.kind,
    bodyRegion: item.bodyRegion,
    side: item.side,
    severity: item.severity,
    trainingImpact: item.trainingImpact,
    movementPatterns: [...item.movementPatterns],
    onsetDate: item.onsetDate,
  })),
  recentCheckIns: context.recoveryCheckIns
    .slice(0, MAX_SAFETY_CHECK_INS)
    .map((item) => ({
      recordedAt: item.recordedAt,
      sleepDurationHours: item.sleepDurationHours,
      sleepQuality: item.sleepQuality,
      fatigue: item.fatigue,
      soreness: item.soreness,
      stress: item.stress,
      painInterference: item.painInterference,
      readiness: item.readiness,
    })),
});

export const buildCoachQuestionEvidence = (input: {
  route: CoachQuestionRouterOutput;
  strengthContext?: StrengthCoachContext;
  nutritionContext?: NutritionCoachContext;
  safetyContext?: SafetyRecoveryContext;
}): CoachQuestionEvidence => {
  if (input.route.intent === 'unsupported') {
    return {
      schemaVersion: COACH_QUESTION_EVIDENCE_SCHEMA_VERSION,
      scopes: [],
    };
  }

  const evidence: CoachQuestionEvidence = {
    schemaVersion: COACH_QUESTION_EVIDENCE_SCHEMA_VERSION,
    scopes: [...input.route.scopes],
  };
  for (const scope of input.route.scopes) {
    if (scope === 'strength') {
      if (!input.strengthContext) {
        throw new AppError(
          500,
          'COACH_QUESTION_CONTEXT_MISSING',
          'Strength question context is missing',
        );
      }
      evidence.strength = buildStrengthEvidence(
        input.strengthContext,
        input.route.exerciseQuery,
      );
    } else if (scope === 'nutrition') {
      if (!input.nutritionContext) {
        throw new AppError(
          500,
          'COACH_QUESTION_CONTEXT_MISSING',
          'Nutrition question context is missing',
        );
      }
      evidence.nutrition = buildNutritionEvidence(input.nutritionContext);
    } else if (scope === 'safety_recovery') {
      if (!input.safetyContext) {
        throw new AppError(
          500,
          'COACH_QUESTION_CONTEXT_MISSING',
          'Safety/recovery question context is missing',
        );
      }
      evidence.safetyRecovery = buildSafetyEvidence(input.safetyContext);
    }
  }
  return evidence;
};
