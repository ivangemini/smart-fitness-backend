import { z } from 'zod';

import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';

export const LIMITATION_ENTITY_TYPES = [
  'userLimitations',
  'user_limitations',
  'limitations',
] as const;

export const RECOVERY_CHECK_IN_ENTITY_TYPES = [
  'recoveryCheckIns',
  'recovery_check_ins',
] as const;

const bodyRegionSchema = z.enum([
  'neck',
  'shoulder',
  'elbow',
  'wrist_hand',
  'upper_back',
  'lower_back',
  'hip',
  'knee',
  'ankle_foot',
  'chest',
  'abdomen',
  'systemic',
  'other',
]);

const movementPatternSchema = z.enum([
  'squat',
  'hinge',
  'lunge',
  'horizontal_push',
  'vertical_push',
  'horizontal_pull',
  'vertical_pull',
  'carry',
  'rotation',
  'locomotion',
  'impact',
  'overhead',
  'spinal_flexion',
  'spinal_extension',
  'other',
]);

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable();

export const userLimitationPayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().uuid().optional(),
    kind: z.enum([
      'injury',
      'pain',
      'mobility',
      'medical_restriction',
      'other',
    ]),
    bodyRegion: bodyRegionSchema,
    side: z.enum(['left', 'right', 'bilateral', 'midline', 'not_applicable']),
    severity: z.enum(['mild', 'moderate', 'severe']),
    status: z.enum(['active', 'resolved']),
    trainingImpact: z.enum([
      'monitor',
      'reduce_load',
      'avoid_movement',
      'pause_training',
    ]),
    movementPatterns: z
      .array(movementPatternSchema)
      .max(20)
      .default([])
      .transform((values) => [...new Set(values)].sort()),
    onsetDate: dateOnlySchema,
    resolvedDate: dateOnlySchema,
    notes: z.string().trim().min(1).max(2_000).optional(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status === 'active' && value.resolvedDate !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['resolvedDate'],
        message: 'Active limitations cannot have a resolved date',
      });
    }
    if (value.status === 'resolved' && value.resolvedDate === null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['resolvedDate'],
        message: 'Resolved limitations require a resolved date',
      });
    }
    if (
      value.onsetDate !== null &&
      value.resolvedDate !== null &&
      value.resolvedDate < value.onsetDate
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['resolvedDate'],
        message: 'Resolved date cannot precede onset date',
      });
    }
    if (
      value.trainingImpact === 'avoid_movement' &&
      value.movementPatterns.length === 0
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['movementPatterns'],
        message:
          'Avoid-movement limitations require at least one movement pattern',
      });
    }
  });

export const recoveryCheckInPayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().uuid().optional(),
    recordedAt: z.string().min(1),
    sleepDurationHours: z.number().finite().min(0).max(24).nullable(),
    sleepQuality: z.number().int().min(1).max(5).nullable(),
    fatigue: z.number().int().min(1).max(5).nullable(),
    soreness: z.number().int().min(0).max(5).nullable(),
    stress: z.number().int().min(1).max(5).nullable(),
    painInterference: z.number().int().min(0).max(5).nullable(),
    readiness: z.number().int().min(1).max(5).nullable(),
    notes: z.string().trim().min(1).max(2_000).optional(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.sleepDurationHours === null &&
      value.sleepQuality === null &&
      value.fatigue === null &&
      value.soreness === null &&
      value.stress === null &&
      value.painInterference === null &&
      value.readiness === null
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: [],
        message: 'Recovery check-in requires at least one recovery signal',
      });
    }
  });

export const isUserLimitationEntity = (entityType: string): boolean =>
  LIMITATION_ENTITY_TYPES.includes(
    entityType as (typeof LIMITATION_ENTITY_TYPES)[number],
  );

export const isRecoveryCheckInEntity = (entityType: string): boolean =>
  RECOVERY_CHECK_IN_ENTITY_TYPES.includes(
    entityType as (typeof RECOVERY_CHECK_IN_ENTITY_TYPES)[number],
  );

export const isSafetyRecoveryEntity = (entityType: string): boolean =>
  isUserLimitationEntity(entityType) || isRecoveryCheckInEntity(entityType);

const parseDateTime = (value: string, field: string): Date => {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
  return parsed;
};

const parseDateOnly = (value: string | null, field: string): Date | null => {
  if (value === null) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
  return parsed;
};

const assertPayloadId = (
  operation: SyncOperationInput,
  payloadId: string | undefined,
): void => {
  if (payloadId && payloadId !== operation.entityId) {
    throw new AppError(
      400,
      'SYNC_ENTITY_ID_MISMATCH',
      'Payload id does not match entityId',
    );
  }
};

const assertOwnership = (
  existingUserId: string | null,
  userId: string,
): void => {
  if (existingUserId !== null && existingUserId !== userId) {
    throw new AppError(
      403,
      'SYNC_OWNERSHIP_VIOLATION',
      'Entity does not belong to the authenticated user',
    );
  }
};

export const parseUserLimitationPayload = (operation: SyncOperationInput) => {
  const payload = userLimitationPayloadSchema.parse(operation.payload ?? {});
  assertPayloadId(operation, payload.id);
  const onsetDate = parseDateOnly(payload.onsetDate, 'onsetDate');
  const resolvedDate = parseDateOnly(payload.resolvedDate, 'resolvedDate');
  const createdAt = parseDateTime(payload.createdAt, 'createdAt');
  const updatedAt = payload.updatedAt
    ? parseDateTime(payload.updatedAt, 'updatedAt')
    : createdAt;
  return { payload, onsetDate, resolvedDate, createdAt, updatedAt };
};

export const parseRecoveryCheckInPayload = (operation: SyncOperationInput) => {
  const payload = recoveryCheckInPayloadSchema.parse(operation.payload ?? {});
  assertPayloadId(operation, payload.id);
  const recordedAt = parseDateTime(payload.recordedAt, 'recordedAt');
  const createdAt = parseDateTime(payload.createdAt, 'createdAt');
  const updatedAt = payload.updatedAt
    ? parseDateTime(payload.updatedAt, 'updatedAt')
    : createdAt;
  return { payload, recordedAt, createdAt, updatedAt };
};

export const validateSafetyRecoveryOperation = (
  operation: SyncOperationInput,
): void => {
  if (operation.operationType === 'delete') return;
  if (isUserLimitationEntity(operation.entityType)) {
    parseUserLimitationPayload(operation);
    return;
  }
  if (isRecoveryCheckInEntity(operation.entityType)) {
    parseRecoveryCheckInPayload(operation);
    return;
  }
  throw new AppError(
    400,
    'SYNC_UNSUPPORTED_ENTITY',
    `Unsupported safety/recovery entity ${operation.entityType}`,
  );
};

export const applySafetyRecoveryOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  validateSafetyRecoveryOperation(operation);

  if (isUserLimitationEntity(operation.entityType)) {
    const existing = await repositories.userLimitations.getById(
      operation.entityId,
    );
    assertOwnership(existing?.userId ?? null, userId);
    if (operation.operationType === 'delete') {
      await repositories.userLimitations.softDelete({
        id: operation.entityId,
        userId,
        deviceId,
        revision,
        deletedAt: appliedAt,
      });
      return;
    }
    const { payload, onsetDate, resolvedDate, createdAt, updatedAt } =
      parseUserLimitationPayload(operation);
    await repositories.userLimitations.upsert({
      id: operation.entityId,
      userId,
      kind: payload.kind,
      bodyRegion: payload.bodyRegion,
      side: payload.side,
      severity: payload.severity,
      status: payload.status,
      trainingImpact: payload.trainingImpact,
      movementPatterns: payload.movementPatterns,
      onsetDate,
      resolvedDate,
      notes: payload.notes ?? null,
      deviceId,
      revision,
      createdAt,
      updatedAt,
    });
    return;
  }

  const existing = await repositories.recoveryCheckIns.getById(
    operation.entityId,
  );
  assertOwnership(existing?.userId ?? null, userId);
  if (operation.operationType === 'delete') {
    await repositories.recoveryCheckIns.softDelete({
      id: operation.entityId,
      userId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }
  const { payload, recordedAt, createdAt, updatedAt } =
    parseRecoveryCheckInPayload(operation);
  await repositories.recoveryCheckIns.upsert({
    id: operation.entityId,
    userId,
    recordedAt,
    sleepDurationHours: payload.sleepDurationHours,
    sleepQuality: payload.sleepQuality,
    fatigue: payload.fatigue,
    soreness: payload.soreness,
    stress: payload.stress,
    painInterference: payload.painInterference,
    readiness: payload.readiness,
    notes: payload.notes ?? null,
    deviceId,
    revision,
    createdAt,
    updatedAt,
  });
};
