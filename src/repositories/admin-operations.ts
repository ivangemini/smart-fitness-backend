import {
  and,
  count,
  countDistinct,
  eq,
  gte,
  isNotNull,
  isNull,
  max,
  sql,
} from 'drizzle-orm';

import type { Database } from '../db/client.js';
import { coachAgentRuns } from '../schema/coach/coach-agent-runs.js';
import { coachRuns } from '../schema/coach/coach-runs.js';
import { customExercises } from '../schema/fitness/custom-exercises.js';
import { mealTemplates } from '../schema/fitness/meal-templates.js';
import { nutritionLibraryItems } from '../schema/fitness/nutrition-library-items.js';
import { trainingPrograms } from '../schema/fitness/training-programs.js';
import { labInterpretationRuns } from '../schema/lab-interpretation-runs.js';
import {
  labDocuments,
  labProcessingJobs,
  labResultDrafts,
  labResults,
} from '../schema/labs.js';

export type AdminCountByKey = {
  key: string;
  count: number;
};

export type AdminAiOperationsSnapshot = {
  totalRunsLast7Days: number;
  uniqueUsersLast7Days: number;
  latestRunAt: Date | null;
  averageCompletedDurationMs: number;
  statusCounts: AdminCountByKey[];
  domainCounts: AdminCountByKey[];
  requestTypeCounts: AdminCountByKey[];
  failureCodeCounts: AdminCountByKey[];
  agents: {
    totalRunsLast7Days: number;
    uniqueUsersLast7Days: number;
    latestRunAt: Date | null;
    withPolicyVersionLast7Days: number;
    statusCountsLast7Days: AdminCountByKey[];
    agentNameCountsLast7Days: AdminCountByKey[];
  };
};

export type AdminLabsOperationsSnapshot = {
  totalDocuments: number;
  documentsLast7Days: number;
  latestDocumentAt: Date | null;
  documentStatusCounts: AdminCountByKey[];
  processingJobStatusCounts: AdminCountByKey[];
  processingJobKindCounts: AdminCountByKey[];
  drafts: {
    total: number;
    reviewStateCounts: AdminCountByKey[];
  };
  confirmedResults: number;
  interpretation: {
    totalRunsLast7Days: number;
    latestRunAt: Date | null;
    averageSucceededLatencyMs: number;
    statusCountsLast7Days: AdminCountByKey[];
    failureCodeCountsLast7Days: AdminCountByKey[];
  };
};

export type AdminContentUsageSnapshot = {
  customExercises: {
    total: number;
    uniqueUsers: number;
  };
  trainingPrograms: {
    total: number;
    active: number;
    uniqueUsers: number;
  };
  mealTemplates: {
    total: number;
    uniqueUsers: number;
  };
  nutritionLibraryItems: {
    total: number;
    uniqueUsers: number;
    kindCounts: AdminCountByKey[];
  };
};

const countValue = (value: unknown): number => Number(value ?? 0);

const normalizeCounts = (
  rows: readonly { key: string; value: unknown }[],
): AdminCountByKey[] =>
  rows
    .map((row) => ({ key: row.key, count: countValue(row.value) }))
    .sort(
      (left, right) =>
        right.count - left.count || left.key.localeCompare(right.key),
    );

export const getAdminAiOperationsSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminAiOperationsSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const failureCode = sql<string>`case
    when (${coachRuns.error}->>'code') ~ '^[A-Za-z0-9_.:-]{1,64}$'
      then ${coachRuns.error}->>'code'
    else 'unknown'
  end`;
  const averageDurationMs = sql<number>`coalesce(avg(extract(epoch from (${coachRuns.completedAt} - ${coachRuns.startedAt})) * 1000), 0)::double precision`;

  const [
    totalRows,
    userRows,
    latestRows,
    durationRows,
    statusRows,
    domainRows,
    requestTypeRows,
    failureRows,
    agentTotalRows,
    agentUserRows,
    agentLatestRows,
    agentPolicyRows,
    agentStatusRows,
    agentNameRows,
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(coachRuns)
      .where(gte(coachRuns.requestedAt, sevenDaysAgo)),
    db
      .select({ value: countDistinct(coachRuns.userId) })
      .from(coachRuns)
      .where(gte(coachRuns.requestedAt, sevenDaysAgo)),
    db.select({ value: max(coachRuns.requestedAt) }).from(coachRuns),
    db
      .select({ value: averageDurationMs })
      .from(coachRuns)
      .where(
        and(
          gte(coachRuns.requestedAt, sevenDaysAgo),
          eq(coachRuns.status, 'completed'),
          isNotNull(coachRuns.startedAt),
          isNotNull(coachRuns.completedAt),
        ),
      ),
    db
      .select({ key: coachRuns.status, value: count() })
      .from(coachRuns)
      .where(gte(coachRuns.requestedAt, sevenDaysAgo))
      .groupBy(coachRuns.status),
    db
      .select({ key: coachRuns.domain, value: count() })
      .from(coachRuns)
      .where(gte(coachRuns.requestedAt, sevenDaysAgo))
      .groupBy(coachRuns.domain),
    db
      .select({ key: coachRuns.requestType, value: count() })
      .from(coachRuns)
      .where(gte(coachRuns.requestedAt, sevenDaysAgo))
      .groupBy(coachRuns.requestType),
    db
      .select({ key: failureCode, value: count() })
      .from(coachRuns)
      .where(
        and(
          gte(coachRuns.requestedAt, sevenDaysAgo),
          eq(coachRuns.status, 'failed'),
        ),
      )
      .groupBy(failureCode),
    db
      .select({ value: count() })
      .from(coachAgentRuns)
      .where(gte(coachAgentRuns.createdAt, sevenDaysAgo)),
    db
      .select({ value: countDistinct(coachAgentRuns.userId) })
      .from(coachAgentRuns)
      .where(gte(coachAgentRuns.createdAt, sevenDaysAgo)),
    db.select({ value: max(coachAgentRuns.createdAt) }).from(coachAgentRuns),
    db
      .select({ value: count() })
      .from(coachAgentRuns)
      .where(
        and(
          gte(coachAgentRuns.createdAt, sevenDaysAgo),
          isNotNull(coachAgentRuns.policyVersion),
        ),
      ),
    db
      .select({ key: coachAgentRuns.status, value: count() })
      .from(coachAgentRuns)
      .where(gte(coachAgentRuns.createdAt, sevenDaysAgo))
      .groupBy(coachAgentRuns.status),
    db
      .select({ key: coachAgentRuns.agentName, value: count() })
      .from(coachAgentRuns)
      .where(gte(coachAgentRuns.createdAt, sevenDaysAgo))
      .groupBy(coachAgentRuns.agentName),
  ]);

  return {
    totalRunsLast7Days: countValue(totalRows[0]?.value),
    uniqueUsersLast7Days: countValue(userRows[0]?.value),
    latestRunAt: latestRows[0]?.value ?? null,
    averageCompletedDurationMs: countValue(durationRows[0]?.value),
    statusCounts: normalizeCounts(statusRows),
    domainCounts: normalizeCounts(domainRows),
    requestTypeCounts: normalizeCounts(requestTypeRows),
    failureCodeCounts: normalizeCounts(failureRows),
    agents: {
      totalRunsLast7Days: countValue(agentTotalRows[0]?.value),
      uniqueUsersLast7Days: countValue(agentUserRows[0]?.value),
      latestRunAt: agentLatestRows[0]?.value ?? null,
      withPolicyVersionLast7Days: countValue(agentPolicyRows[0]?.value),
      statusCountsLast7Days: normalizeCounts(agentStatusRows),
      agentNameCountsLast7Days: normalizeCounts(agentNameRows),
    },
  };
};

export const getAdminLabsOperationsSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminLabsOperationsSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const interpretationFailureCode = sql<string>`case
    when ${labInterpretationRuns.errorCode} ~ '^[A-Za-z0-9_.:-]{1,64}$'
      then ${labInterpretationRuns.errorCode}
    else 'unknown'
  end`;
  const interpretationLatencyMs = sql<number>`coalesce(avg(${labInterpretationRuns.latencyMs}), 0)::double precision`;

  const [
    totalRows,
    recentRows,
    latestRows,
    documentStatusRows,
    jobStatusRows,
    jobKindRows,
    draftTotalRows,
    draftReviewRows,
    confirmedResultRows,
    interpretationTotalRows,
    interpretationLatestRows,
    interpretationLatencyRows,
    interpretationStatusRows,
    interpretationFailureRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(labDocuments),
    db
      .select({ value: count() })
      .from(labDocuments)
      .where(gte(labDocuments.createdAt, sevenDaysAgo)),
    db.select({ value: max(labDocuments.createdAt) }).from(labDocuments),
    db
      .select({ key: labDocuments.status, value: count() })
      .from(labDocuments)
      .groupBy(labDocuments.status),
    db
      .select({ key: labProcessingJobs.status, value: count() })
      .from(labProcessingJobs)
      .groupBy(labProcessingJobs.status),
    db
      .select({ key: labProcessingJobs.kind, value: count() })
      .from(labProcessingJobs)
      .groupBy(labProcessingJobs.kind),
    db.select({ value: count() }).from(labResultDrafts),
    db
      .select({ key: labResultDrafts.reviewState, value: count() })
      .from(labResultDrafts)
      .groupBy(labResultDrafts.reviewState),
    db.select({ value: count() }).from(labResults),
    db
      .select({ value: count() })
      .from(labInterpretationRuns)
      .where(gte(labInterpretationRuns.createdAt, sevenDaysAgo)),
    db
      .select({ value: max(labInterpretationRuns.createdAt) })
      .from(labInterpretationRuns),
    db
      .select({ value: interpretationLatencyMs })
      .from(labInterpretationRuns)
      .where(
        and(
          gte(labInterpretationRuns.createdAt, sevenDaysAgo),
          eq(labInterpretationRuns.status, 'succeeded'),
          isNotNull(labInterpretationRuns.latencyMs),
        ),
      ),
    db
      .select({ key: labInterpretationRuns.status, value: count() })
      .from(labInterpretationRuns)
      .where(gte(labInterpretationRuns.createdAt, sevenDaysAgo))
      .groupBy(labInterpretationRuns.status),
    db
      .select({ key: interpretationFailureCode, value: count() })
      .from(labInterpretationRuns)
      .where(
        and(
          gte(labInterpretationRuns.createdAt, sevenDaysAgo),
          eq(labInterpretationRuns.status, 'failed'),
        ),
      )
      .groupBy(interpretationFailureCode),
  ]);

  return {
    totalDocuments: countValue(totalRows[0]?.value),
    documentsLast7Days: countValue(recentRows[0]?.value),
    latestDocumentAt: latestRows[0]?.value ?? null,
    documentStatusCounts: normalizeCounts(documentStatusRows),
    processingJobStatusCounts: normalizeCounts(jobStatusRows),
    processingJobKindCounts: normalizeCounts(jobKindRows),
    drafts: {
      total: countValue(draftTotalRows[0]?.value),
      reviewStateCounts: normalizeCounts(draftReviewRows),
    },
    confirmedResults: countValue(confirmedResultRows[0]?.value),
    interpretation: {
      totalRunsLast7Days: countValue(interpretationTotalRows[0]?.value),
      latestRunAt: interpretationLatestRows[0]?.value ?? null,
      averageSucceededLatencyMs: countValue(
        interpretationLatencyRows[0]?.value,
      ),
      statusCountsLast7Days: normalizeCounts(interpretationStatusRows),
      failureCodeCountsLast7Days: normalizeCounts(interpretationFailureRows),
    },
  };
};

export const getAdminContentUsageSnapshot = async (
  db: Database,
): Promise<AdminContentUsageSnapshot> => {
  const [
    customExerciseRows,
    customExerciseUserRows,
    trainingProgramRows,
    activeTrainingProgramRows,
    trainingProgramUserRows,
    mealTemplateRows,
    mealTemplateUserRows,
    nutritionLibraryRows,
    nutritionLibraryUserRows,
    nutritionKindRows,
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(customExercises)
      .where(isNull(customExercises.deletedAt)),
    db
      .select({ value: countDistinct(customExercises.userId) })
      .from(customExercises)
      .where(isNull(customExercises.deletedAt)),
    db
      .select({ value: count() })
      .from(trainingPrograms)
      .where(isNull(trainingPrograms.deletedAt)),
    db
      .select({ value: count() })
      .from(trainingPrograms)
      .where(
        and(
          isNull(trainingPrograms.deletedAt),
          eq(trainingPrograms.isActive, true),
        ),
      ),
    db
      .select({ value: countDistinct(trainingPrograms.userId) })
      .from(trainingPrograms)
      .where(isNull(trainingPrograms.deletedAt)),
    db
      .select({ value: count() })
      .from(mealTemplates)
      .where(isNull(mealTemplates.deletedAt)),
    db
      .select({ value: countDistinct(mealTemplates.userId) })
      .from(mealTemplates)
      .where(isNull(mealTemplates.deletedAt)),
    db
      .select({ value: count() })
      .from(nutritionLibraryItems)
      .where(isNull(nutritionLibraryItems.deletedAt)),
    db
      .select({ value: countDistinct(nutritionLibraryItems.userId) })
      .from(nutritionLibraryItems)
      .where(isNull(nutritionLibraryItems.deletedAt)),
    db
      .select({ key: nutritionLibraryItems.kind, value: count() })
      .from(nutritionLibraryItems)
      .where(isNull(nutritionLibraryItems.deletedAt))
      .groupBy(nutritionLibraryItems.kind),
  ]);

  return {
    customExercises: {
      total: countValue(customExerciseRows[0]?.value),
      uniqueUsers: countValue(customExerciseUserRows[0]?.value),
    },
    trainingPrograms: {
      total: countValue(trainingProgramRows[0]?.value),
      active: countValue(activeTrainingProgramRows[0]?.value),
      uniqueUsers: countValue(trainingProgramUserRows[0]?.value),
    },
    mealTemplates: {
      total: countValue(mealTemplateRows[0]?.value),
      uniqueUsers: countValue(mealTemplateUserRows[0]?.value),
    },
    nutritionLibraryItems: {
      total: countValue(nutritionLibraryRows[0]?.value),
      uniqueUsers: countValue(nutritionLibraryUserRows[0]?.value),
      kindCounts: normalizeCounts(nutritionKindRows),
    },
  };
};
