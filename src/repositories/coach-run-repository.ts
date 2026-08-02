import { and, asc, desc, eq } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import {
  coachAgentRuns,
  coachRuns,
  type CoachAgentRunRow,
  type CoachDomain,
  type CoachRequestType,
  type CoachRunError,
  type CoachRunRow,
  type CoachRunStatus,
} from '../schema/coach/index.js';

export type CreateCoachRunInput = {
  userId: string;
  domain: CoachDomain;
  requestType: CoachRequestType;
  idempotencyKey?: string;
  requestData: Record<string, unknown>;
  policyVersions: Record<string, string>;
  requestedAt?: Date;
};

export type UpdateCoachRunInput = {
  id: string;
  userId: string;
  status: CoachRunStatus;
  contextSnapshot?: Record<string, unknown> | null;
  result?: Record<string, unknown> | null;
  error?: CoachRunError | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  updatedAt?: Date;
};

export type CreateCoachAgentRunInput = {
  coachRunId: string;
  userId: string;
  sequence: number;
  agentName: string;
  status: CoachRunStatus;
  policyVersion?: string;
  inputSnapshot: Record<string, unknown>;
  startedAt?: Date | null;
};

export type UpdateCoachAgentRunInput = {
  id: string;
  userId: string;
  status: CoachRunStatus;
  output?: Record<string, unknown> | null;
  error?: CoachRunError | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  updatedAt?: Date;
};

export type CoachRunWithAgents = {
  run: CoachRunRow;
  agentRuns: CoachAgentRunRow[];
};

export class CoachRunRepository extends BaseRepository {
  async findByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<CoachRunRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(coachRuns)
        .where(
          and(
            eq(coachRuns.userId, userId),
            eq(coachRuns.idempotencyKey, idempotencyKey),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load idempotent coach run');
  }

  async getByIdForUser(
    id: string,
    userId: string,
  ): Promise<CoachRunRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(coachRuns)
        .where(and(eq(coachRuns.id, id), eq(coachRuns.userId, userId)))
        .limit(1);
      return row ?? null;
    }, 'Failed to load coach run');
  }

  async getWithAgents(
    id: string,
    userId: string,
  ): Promise<CoachRunWithAgents | null> {
    return this.execute(async () => {
      const run = await this.getByIdForUser(id, userId);
      if (!run) return null;

      const agentRuns = await this.db
        .select()
        .from(coachAgentRuns)
        .where(
          and(
            eq(coachAgentRuns.coachRunId, id),
            eq(coachAgentRuns.userId, userId),
          ),
        )
        .orderBy(asc(coachAgentRuns.sequence));

      return { run, agentRuns };
    }, 'Failed to load coach run details');
  }

  async listRecentForUser(input: {
    userId: string;
    limit: number;
    domain?: CoachDomain;
    status?: CoachRunStatus;
  }): Promise<CoachRunRow[]> {
    return this.execute(async () => {
      const filters = [
        eq(coachRuns.userId, input.userId),
        ...(input.domain ? [eq(coachRuns.domain, input.domain)] : []),
        ...(input.status ? [eq(coachRuns.status, input.status)] : []),
      ];
      return this.db
        .select()
        .from(coachRuns)
        .where(and(...filters))
        .orderBy(desc(coachRuns.requestedAt), desc(coachRuns.createdAt))
        .limit(input.limit);
    }, 'Failed to load Coach run history');
  }

  async createRun(input: CreateCoachRunInput): Promise<CoachRunRow> {
    return this.execute(async () => {
      const now = input.requestedAt ?? new Date();
      const [row] = await this.db
        .insert(coachRuns)
        .values({
          userId: input.userId,
          domain: input.domain,
          requestType: input.requestType,
          status: 'queued',
          ...(input.idempotencyKey
            ? { idempotencyKey: input.idempotencyKey }
            : {}),
          requestData: input.requestData,
          policyVersions: input.policyVersions,
          requestedAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!row) throw new Error('Coach run insert returned no row');
      return row;
    }, 'Failed to create coach run');
  }

  async updateRun(input: UpdateCoachRunInput): Promise<CoachRunRow> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(coachRuns)
        .set({
          status: input.status,
          ...(input.contextSnapshot === undefined
            ? {}
            : { contextSnapshot: input.contextSnapshot }),
          ...(input.result === undefined ? {} : { result: input.result }),
          ...(input.error === undefined ? {} : { error: input.error }),
          ...(input.startedAt === undefined
            ? {}
            : { startedAt: input.startedAt }),
          ...(input.completedAt === undefined
            ? {}
            : { completedAt: input.completedAt }),
          updatedAt: input.updatedAt ?? new Date(),
        })
        .where(
          and(eq(coachRuns.id, input.id), eq(coachRuns.userId, input.userId)),
        )
        .returning();

      if (!row) throw new Error('Coach run update returned no row');
      return row;
    }, 'Failed to update coach run');
  }

  async createAgentRun(
    input: CreateCoachAgentRunInput,
  ): Promise<CoachAgentRunRow> {
    return this.execute(async () => {
      const now = input.startedAt ?? new Date();
      const [row] = await this.db
        .insert(coachAgentRuns)
        .values({
          coachRunId: input.coachRunId,
          userId: input.userId,
          sequence: input.sequence,
          agentName: input.agentName,
          status: input.status,
          ...(input.policyVersion
            ? { policyVersion: input.policyVersion }
            : {}),
          inputSnapshot: input.inputSnapshot,
          ...(input.startedAt === undefined
            ? {}
            : { startedAt: input.startedAt }),
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!row) throw new Error('Coach agent run insert returned no row');
      return row;
    }, 'Failed to create Coach agent run');
  }

  async updateAgentRun(
    input: UpdateCoachAgentRunInput,
  ): Promise<CoachAgentRunRow> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(coachAgentRuns)
        .set({
          status: input.status,
          ...(input.output === undefined ? {} : { output: input.output }),
          ...(input.error === undefined ? {} : { error: input.error }),
          ...(input.startedAt === undefined
            ? {}
            : { startedAt: input.startedAt }),
          ...(input.completedAt === undefined
            ? {}
            : { completedAt: input.completedAt }),
          updatedAt: input.updatedAt ?? new Date(),
        })
        .where(
          and(
            eq(coachAgentRuns.id, input.id),
            eq(coachAgentRuns.userId, input.userId),
          ),
        )
        .returning();

      if (!row) throw new Error('Coach agent run update returned no row');
      return row;
    }, 'Failed to update Coach agent run');
  }
}
