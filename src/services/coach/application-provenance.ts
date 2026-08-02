import { createHash } from 'node:crypto';

export const COACH_APPLICATION_PROVENANCE_SCHEMA_VERSION = 1 as const;

export type CoachSourceRevision = {
  entityType: 'nutrition_target' | 'workout_session';
  entityId: string;
  revision: number;
};

export type CoachAppliedEntityRevision = {
  entityType: 'nutrition_target' | 'workout_template';
  entityId: string;
  revision: number;
};

export type CoachApplicationProvenance = {
  schemaVersion: typeof COACH_APPLICATION_PROVENANCE_SCHEMA_VERSION;
  sourceFingerprint: string;
  sources: CoachSourceRevision[];
  appliedEntity: CoachAppliedEntityRevision;
};

const assertBoundedText = (value: string, field: string): string => {
  const normalized = value.trim();
  if (!normalized || normalized.length > 200) {
    throw new Error(`${field} must be a non-empty bounded string`);
  }
  return normalized;
};

const assertRevision = (value: number, field: string): number => {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative safe integer`);
  }
  return value;
};

const normalizeSources = (
  sources: CoachSourceRevision[],
): CoachSourceRevision[] => {
  if (sources.length < 1 || sources.length > 20) {
    throw new Error(
      'Coach provenance requires between 1 and 20 source revisions',
    );
  }

  const normalized = sources
    .map((source) => ({
      entityType: source.entityType,
      entityId: assertBoundedText(source.entityId, 'source entityId'),
      revision: assertRevision(source.revision, 'source revision'),
    }))
    .sort(
      (left, right) =>
        left.entityType.localeCompare(right.entityType) ||
        left.entityId.localeCompare(right.entityId) ||
        left.revision - right.revision,
    );

  const identities = new Set<string>();
  for (const source of normalized) {
    const identity = `${source.entityType}:${source.entityId}`;
    if (identities.has(identity)) {
      throw new Error(
        'Coach provenance cannot contain duplicate source entities',
      );
    }
    identities.add(identity);
  }

  return normalized;
};

export const createCoachSourceRevisionFingerprint = (
  sources: CoachSourceRevision[],
): string => {
  const canonicalSources = normalizeSources(sources);
  const canonicalPayload = canonicalSources
    .map(
      (source) => `${source.entityType}:${source.entityId}:${source.revision}`,
    )
    .join('\n');
  return `sha256:${createHash('sha256').update(canonicalPayload).digest('hex')}`;
};

export const buildCoachApplicationProvenance = (input: {
  sources: CoachSourceRevision[];
  appliedEntity: CoachAppliedEntityRevision;
}): CoachApplicationProvenance => {
  const sources = normalizeSources(input.sources);
  return {
    schemaVersion: COACH_APPLICATION_PROVENANCE_SCHEMA_VERSION,
    sourceFingerprint: createCoachSourceRevisionFingerprint(sources),
    sources,
    appliedEntity: {
      entityType: input.appliedEntity.entityType,
      entityId: assertBoundedText(
        input.appliedEntity.entityId,
        'applied entityId',
      ),
      revision: assertRevision(
        input.appliedEntity.revision,
        'applied revision',
      ),
    },
  };
};
