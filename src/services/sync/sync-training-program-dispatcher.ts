import { z } from 'zod';

import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import type { RepositoryLayer } from '../../repositories/index.js';

const weekdaySchema = z.enum([
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
]);

const trainingProgramDaySchema = z
  .object({
    id: z.string().trim().min(1).max(160),
    weekday: weekdaySchema,
    workoutTemplateId: z.string().uuid().optional(),
    workoutTemplateName: z.string().trim().min(1).max(160).optional(),
    notes: z.string().trim().max(2_000).optional(),
    restDay: z.boolean().optional(),
  })
  .strict();

const trainingProgramProgressionSchema = z
  .object({
    targetReps: z.coerce.number().int().min(1).max(100).optional(),
    targetWeight: z.coerce
      .number()
      .finite()
      .nonnegative()
      .max(2_000)
      .optional(),
    rir: z.coerce.number().finite().min(0).max(10).optional(),
    strategy: z.string().trim().min(1).max(160).optional(),
  })
  .strict();

const trainingProgramPayloadSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(160),
    description: z.string().trim().max(5_000).optional(),
    goal: z.string().trim().min(1).max(160),
    difficulty: z.enum(['beginner', 'intermediate', 'advanced']),
    durationWeeks: z.coerce.number().int().min(1).max(260),
    days: z.array(trainingProgramDaySchema).min(1).max(7),
    progression: trainingProgramProgressionSchema.optional(),
    isCustom: z.boolean().default(true),
    metadata: z.record(z.string(), z.unknown()).optional(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1).optional(),
  })
  .strict();

export const isTrainingProgramEntity = (entityType: string): boolean =>
  entityType === 'trainingPrograms' || entityType === 'training_programs';

const parseDateTime = (value: string, field: string): Date => {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new AppError(400, 'SYNC_INVALID_ENTITY_PAYLOAD', `Invalid ${field}`);
  }
  return parsed;
};

const parseTrainingProgramPayload = (operation: SyncOperationInput) => {
  const payload = trainingProgramPayloadSchema.parse(operation.payload ?? {});
  if (payload.id && payload.id !== operation.entityId) {
    throw new AppError(
      400,
      'SYNC_ENTITY_ID_MISMATCH',
      'Payload id does not match entityId',
    );
  }

  const dayIds = new Set<string>();
  const weekdays = new Set<string>();
  for (const day of payload.days) {
    if (dayIds.has(day.id) || weekdays.has(day.weekday)) {
      throw new AppError(
        400,
        'SYNC_INVALID_ENTITY_PAYLOAD',
        'Training program day ids and weekdays must be unique',
      );
    }
    if (!day.restDay && !day.workoutTemplateId) {
      throw new AppError(
        400,
        'SYNC_INVALID_ENTITY_PAYLOAD',
        'Training days require a workout template id',
      );
    }
    dayIds.add(day.id);
    weekdays.add(day.weekday);
  }

  const createdAt = parseDateTime(payload.createdAt, 'createdAt');
  const updatedAt = payload.updatedAt
    ? parseDateTime(payload.updatedAt, 'updatedAt')
    : createdAt;
  return { payload, createdAt, updatedAt };
};

export const validateTrainingProgramOperation = (
  operation: SyncOperationInput,
): void => {
  if (operation.operationType === 'delete') return;
  parseTrainingProgramPayload(operation);
};

export const applyTrainingProgramOperation = async (
  repositories: RepositoryLayer,
  userId: string,
  deviceId: string,
  revision: number,
  operation: SyncOperationInput,
  appliedAt: Date,
): Promise<void> => {
  validateTrainingProgramOperation(operation);
  const existing = await repositories.trainingPrograms.getById(
    operation.entityId,
  );
  if (existing && existing.userId !== userId) {
    throw new AppError(
      403,
      'SYNC_OWNERSHIP_VIOLATION',
      'Entity does not belong to the authenticated user',
    );
  }

  if (operation.operationType === 'delete') {
    await repositories.trainingPrograms.softDelete({
      id: operation.entityId,
      userId,
      deviceId,
      revision,
      deletedAt: appliedAt,
    });
    return;
  }

  const { payload, createdAt, updatedAt } =
    parseTrainingProgramPayload(operation);
  await repositories.trainingPrograms.upsert({
    id: operation.entityId,
    userId,
    name: payload.name,
    description: payload.description ?? null,
    goal: payload.goal,
    difficulty: payload.difficulty,
    durationWeeks: payload.durationWeeks,
    cadencePerWeek: payload.days.filter((day) => !day.restDay).length,
    snapshot: {
      schemaVersion: 1,
      days: payload.days,
      ...(payload.progression ? { progression: payload.progression } : {}),
      isCustom: payload.isCustom,
      ...(payload.metadata ? { metadata: payload.metadata } : {}),
    },
    deviceId,
    revision,
    createdAt,
    updatedAt,
  });
};
