import type {
  SafetyRecoveryContext,
  SafetyRecoveryLimitationContext,
} from '../context/safety-recovery-context-builder.js';

export const SAFETY_RECOVERY_READINESS_POLICY_VERSION =
  'safety-recovery-readiness-v1';

export const SAFETY_RECOVERY_FRESH_CHECK_IN_HOURS = 72;
export const SAFETY_RECOVERY_LOAD_MULTIPLIERS = [1, 0.85, 0.7, 0.5] as const;

export type SafetyRecoveryStatus =
  'ready' | 'needs_input' | 'modify' | 'blocked';

export type SafetyRecoveryIssueSeverity =
  'input_required' | 'warning' | 'modify' | 'hard_block';

export type SafetyRecoveryIssue = {
  code:
    | 'RECOVERY_CHECK_IN_REQUIRED'
    | 'RECOVERY_CHECK_IN_STALE'
    | 'RECOVERY_SIGNAL_COVERAGE_LOW'
    | 'RECOVERY_SLEEP_CRITICAL'
    | 'RECOVERY_SLEEP_LOW'
    | 'RECOVERY_FATIGUE_HIGH'
    | 'RECOVERY_SORENESS_HIGH'
    | 'RECOVERY_STRESS_HIGH'
    | 'RECOVERY_PAIN_INTERFERENCE_HIGH'
    | 'RECOVERY_READINESS_LOW'
    | 'LIMITATION_MONITOR_REQUIRED'
    | 'LIMITATION_LOAD_REDUCTION_REQUIRED'
    | 'LIMITATION_MOVEMENT_AVOIDANCE_REQUIRED'
    | 'LIMITATION_TRAINING_PAUSED';
  severity: SafetyRecoveryIssueSeverity;
  path: string;
  message: string;
  actual?: number | string | null;
  limit?: number | string;
};

export type SafetyRecoveryRestriction = {
  limitationId: string;
  bodyRegion: string;
  side: SafetyRecoveryLimitationContext['side'];
  severity: SafetyRecoveryLimitationContext['severity'];
  action: SafetyRecoveryLimitationContext['trainingImpact'];
  movementPatterns: string[];
  maximumLoadMultiplier: number;
};

export type SafetyRecoveryReadiness = {
  policyVersion: typeof SAFETY_RECOVERY_READINESS_POLICY_VERSION;
  status: SafetyRecoveryStatus;
  latestCheckInAt: string | null;
  latestCheckInAgeHours: number | null;
  signalCount: number;
  recommendedLoadMultiplier: number;
  restrictions: SafetyRecoveryRestriction[];
  issues: SafetyRecoveryIssue[];
  requiresExplicitConfirmation: boolean;
  approvedForAutomaticApply: false;
};

const round = (value: number, decimals = 2): number => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const countSignals = (
  checkIn: SafetyRecoveryContext['recoveryCheckIns'][number],
): number =>
  [
    checkIn.sleepDurationHours,
    checkIn.sleepQuality,
    checkIn.fatigue,
    checkIn.soreness,
    checkIn.stress,
    checkIn.painInterference,
    checkIn.readiness,
  ].filter((value) => value !== null).length;

const limitationMultiplier = (
  impact: SafetyRecoveryLimitationContext['trainingImpact'],
): number => {
  if (impact === 'pause_training') return 0;
  if (impact === 'avoid_movement') return 0;
  if (impact === 'reduce_load') return 0.8;
  return 1;
};

export const evaluateSafetyRecoveryReadiness = (
  context: SafetyRecoveryContext,
): SafetyRecoveryReadiness => {
  const issues: SafetyRecoveryIssue[] = [];
  const restrictions: SafetyRecoveryRestriction[] = context.limitations.map(
    (limitation) => ({
      limitationId: limitation.id,
      bodyRegion: limitation.bodyRegion,
      side: limitation.side,
      severity: limitation.severity,
      action: limitation.trainingImpact,
      movementPatterns: limitation.movementPatterns,
      maximumLoadMultiplier: limitationMultiplier(limitation.trainingImpact),
    }),
  );

  for (const limitation of context.limitations) {
    const common = {
      path: `limitations.${limitation.id}`,
      actual: limitation.trainingImpact,
    } as const;
    if (limitation.trainingImpact === 'pause_training') {
      issues.push({
        code: 'LIMITATION_TRAINING_PAUSED',
        severity: 'hard_block',
        ...common,
        message:
          'Training is paused because the user explicitly marked an active limitation as pause training.',
      });
    } else if (limitation.trainingImpact === 'avoid_movement') {
      issues.push({
        code: 'LIMITATION_MOVEMENT_AVOIDANCE_REQUIRED',
        severity: 'modify',
        ...common,
        message:
          'The listed movement patterns must be excluded from any generated training proposal.',
      });
    } else if (limitation.trainingImpact === 'reduce_load') {
      issues.push({
        code: 'LIMITATION_LOAD_REDUCTION_REQUIRED',
        severity: 'modify',
        ...common,
        message:
          'Loads for the affected region must be reduced and require explicit confirmation.',
        limit: 0.8,
      });
    } else {
      issues.push({
        code: 'LIMITATION_MONITOR_REQUIRED',
        severity: 'warning',
        ...common,
        message:
          'The active self-reported limitation must be shown to the user before accepting a proposal.',
      });
    }
  }

  const latest = context.recoveryCheckIns[0] ?? null;
  if (!latest) {
    issues.push({
      code: 'RECOVERY_CHECK_IN_REQUIRED',
      severity: 'input_required',
      path: 'recoveryCheckIns',
      message:
        'A recent recovery check-in is required before combined training recommendations.',
    });
  }

  const generatedAt = new Date(context.generatedAt).getTime();
  const latestAt = latest ? new Date(latest.recordedAt).getTime() : null;
  const latestCheckInAgeHours =
    latestAt === null
      ? null
      : round(Math.max(0, generatedAt - latestAt) / 3_600_000);
  const signalCount = latest ? countSignals(latest) : 0;

  if (
    latestCheckInAgeHours !== null &&
    latestCheckInAgeHours > SAFETY_RECOVERY_FRESH_CHECK_IN_HOURS
  ) {
    issues.push({
      code: 'RECOVERY_CHECK_IN_STALE',
      severity: 'input_required',
      path: 'recoveryCheckIns.0.recordedAt',
      message:
        'The latest recovery check-in is too old for a current recommendation.',
      actual: latestCheckInAgeHours,
      limit: SAFETY_RECOVERY_FRESH_CHECK_IN_HOURS,
    });
  }

  if (latest && signalCount < 2) {
    issues.push({
      code: 'RECOVERY_SIGNAL_COVERAGE_LOW',
      severity: 'input_required',
      path: 'recoveryCheckIns.0',
      message:
        'At least two recovery signals are required for deterministic readiness.',
      actual: signalCount,
      limit: 2,
    });
  }

  let recoveryMultiplier = 1;
  let criticalSignalCount = 0;
  let highSignalCount = 0;

  if (latest) {
    if (latest.sleepDurationHours !== null && latest.sleepDurationHours < 4) {
      criticalSignalCount += 1;
      issues.push({
        code: 'RECOVERY_SLEEP_CRITICAL',
        severity: 'modify',
        path: 'recoveryCheckIns.0.sleepDurationHours',
        message:
          'Very short self-reported sleep requires a substantial load reduction.',
        actual: latest.sleepDurationHours,
        limit: 4,
      });
    } else if (
      latest.sleepDurationHours !== null &&
      latest.sleepDurationHours < 6
    ) {
      highSignalCount += 1;
      issues.push({
        code: 'RECOVERY_SLEEP_LOW',
        severity: 'modify',
        path: 'recoveryCheckIns.0.sleepDurationHours',
        message: 'Short self-reported sleep requires a load reduction.',
        actual: latest.sleepDurationHours,
        limit: 6,
      });
    }

    if (latest.fatigue === 5) {
      criticalSignalCount += 1;
      issues.push({
        code: 'RECOVERY_FATIGUE_HIGH',
        severity: 'modify',
        path: 'recoveryCheckIns.0.fatigue',
        message:
          'Maximum self-reported fatigue requires a substantial load reduction.',
        actual: latest.fatigue,
        limit: 4,
      });
    } else if (latest.fatigue !== null && latest.fatigue >= 4) {
      highSignalCount += 1;
      issues.push({
        code: 'RECOVERY_FATIGUE_HIGH',
        severity: 'modify',
        path: 'recoveryCheckIns.0.fatigue',
        message: 'High self-reported fatigue requires a load reduction.',
        actual: latest.fatigue,
        limit: 4,
      });
    }

    if (latest.soreness !== null && latest.soreness >= 4) {
      highSignalCount += 1;
      issues.push({
        code: 'RECOVERY_SORENESS_HIGH',
        severity: 'modify',
        path: 'recoveryCheckIns.0.soreness',
        message: 'High self-reported soreness requires a load reduction.',
        actual: latest.soreness,
        limit: 4,
      });
    }

    if (latest.stress !== null && latest.stress >= 4) {
      highSignalCount += 1;
      issues.push({
        code: 'RECOVERY_STRESS_HIGH',
        severity: 'modify',
        path: 'recoveryCheckIns.0.stress',
        message: 'High self-reported stress requires a load reduction.',
        actual: latest.stress,
        limit: 4,
      });
    }

    if (latest.painInterference === 5) {
      criticalSignalCount += 1;
      issues.push({
        code: 'RECOVERY_PAIN_INTERFERENCE_HIGH',
        severity: 'modify',
        path: 'recoveryCheckIns.0.painInterference',
        message:
          'Maximum self-reported pain interference requires a substantial load reduction and explicit confirmation.',
        actual: latest.painInterference,
        limit: 3,
      });
    } else if (
      latest.painInterference !== null &&
      latest.painInterference >= 3
    ) {
      highSignalCount += 1;
      issues.push({
        code: 'RECOVERY_PAIN_INTERFERENCE_HIGH',
        severity: 'modify',
        path: 'recoveryCheckIns.0.painInterference',
        message:
          'Self-reported pain interference requires a load reduction and explicit confirmation.',
        actual: latest.painInterference,
        limit: 3,
      });
    }

    if (latest.readiness === 1) {
      criticalSignalCount += 1;
      issues.push({
        code: 'RECOVERY_READINESS_LOW',
        severity: 'modify',
        path: 'recoveryCheckIns.0.readiness',
        message:
          'Minimum self-reported readiness requires a substantial load reduction.',
        actual: latest.readiness,
        limit: 2,
      });
    } else if (latest.readiness !== null && latest.readiness <= 2) {
      highSignalCount += 1;
      issues.push({
        code: 'RECOVERY_READINESS_LOW',
        severity: 'modify',
        path: 'recoveryCheckIns.0.readiness',
        message: 'Low self-reported readiness requires a load reduction.',
        actual: latest.readiness,
        limit: 2,
      });
    }
  }

  if (criticalSignalCount > 0 || highSignalCount >= 3) {
    recoveryMultiplier = 0.5;
  } else if (highSignalCount > 0) {
    recoveryMultiplier = 0.7;
  } else if (
    latest &&
    ((latest.sleepDurationHours !== null && latest.sleepDurationHours < 7) ||
      latest.sleepQuality === 2 ||
      latest.fatigue === 3 ||
      latest.soreness === 3 ||
      latest.stress === 3 ||
      latest.readiness === 3)
  ) {
    recoveryMultiplier = 0.85;
  }

  const limitationLoadMultiplier = restrictions
    .filter((restriction) => restriction.action === 'reduce_load')
    .reduce(
      (minimum, restriction) =>
        Math.min(minimum, restriction.maximumLoadMultiplier),
      1,
    );
  const recommendedLoadMultiplier = Math.min(
    recoveryMultiplier,
    limitationLoadMultiplier,
  );

  const hasHardBlock = issues.some((issue) => issue.severity === 'hard_block');
  const needsInput = issues.some(
    (issue) => issue.severity === 'input_required',
  );
  const needsModification =
    recommendedLoadMultiplier < 1 ||
    issues.some((issue) => issue.severity === 'modify');
  const status: SafetyRecoveryStatus = hasHardBlock
    ? 'blocked'
    : needsInput
      ? 'needs_input'
      : needsModification
        ? 'modify'
        : 'ready';

  return {
    policyVersion: SAFETY_RECOVERY_READINESS_POLICY_VERSION,
    status,
    latestCheckInAt: latest?.recordedAt ?? null,
    latestCheckInAgeHours,
    signalCount,
    recommendedLoadMultiplier,
    restrictions,
    issues,
    requiresExplicitConfirmation:
      status !== 'ready' || context.limitations.length > 0,
    approvedForAutomaticApply: false,
  };
};
