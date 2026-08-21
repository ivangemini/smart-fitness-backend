import { and, asc, desc, eq, inArray, isNotNull } from 'drizzle-orm';

import {
  knowledgePaths,
  knowledgePathSteps,
  knowledgePathVersions,
  type KnowledgePathRow,
  type KnowledgePathStepRow,
  type KnowledgePathVersionRow,
} from '../schema/knowledge/index.js';
import { BaseRepository } from './base.js';

type PathVersionPair = {
  path: KnowledgePathRow;
  version: KnowledgePathVersionRow;
};

export type KnowledgePathCandidate = PathVersionPair & {
  steps: KnowledgePathStepRow[];
};

const publishedPathWhere = (locale: 'en' | 'ru') =>
  and(
    eq(knowledgePathVersions.locale, locale),
    eq(knowledgePathVersions.reviewState, 'approved'),
    eq(knowledgePathVersions.humanReviewed, true),
    isNotNull(knowledgePathVersions.publishedAt),
  );

export class KnowledgePathRepository extends BaseRepository {
  async listPublishedCandidates(input: {
    locale: 'en' | 'ru';
    limit?: number;
  }): Promise<KnowledgePathCandidate[]> {
    const limit = Math.min(Math.max(input.limit ?? 100, 1), 100);
    const pathRows = await this.execute(
      () =>
        this.db
          .select({ pathId: knowledgePathVersions.pathId })
          .from(knowledgePathVersions)
          .where(publishedPathWhere(input.locale))
          .groupBy(knowledgePathVersions.pathId)
          .orderBy(asc(knowledgePathVersions.pathId))
          .limit(limit),
      'Failed to load current published Knowledge path identities',
    );
    if (pathRows.length === 0) return [];

    const pathIds = pathRows.map((row) => row.pathId);
    const rows = await this.execute(
      () =>
        this.db
          .select({ path: knowledgePaths, version: knowledgePathVersions })
          .from(knowledgePathVersions)
          .innerJoin(
            knowledgePaths,
            eq(knowledgePaths.id, knowledgePathVersions.pathId),
          )
          .where(
            and(
              inArray(knowledgePathVersions.pathId, pathIds),
              publishedPathWhere(input.locale),
            ),
          )
          .orderBy(
            asc(knowledgePathVersions.pathId),
            desc(knowledgePathVersions.version),
            desc(knowledgePathVersions.publishedAt),
            desc(knowledgePathVersions.id),
          ),
      'Failed to load current published Knowledge path versions',
    );

    const latestByPath = new Map<string, PathVersionPair>();
    for (const row of rows) {
      if (!latestByPath.has(row.path.id)) {
        latestByPath.set(row.path.id, row);
      }
    }
    return this.loadSteps([...latestByPath.values()]);
  }

  async getPublishedCandidateBySlug(input: {
    slug: string;
    locale: 'en' | 'ru';
  }): Promise<KnowledgePathCandidate | null> {
    const rows = await this.execute(
      () =>
        this.db
          .select({ path: knowledgePaths, version: knowledgePathVersions })
          .from(knowledgePathVersions)
          .innerJoin(
            knowledgePaths,
            eq(knowledgePaths.id, knowledgePathVersions.pathId),
          )
          .where(
            and(
              eq(knowledgePaths.slug, input.slug),
              publishedPathWhere(input.locale),
            ),
          )
          .orderBy(
            desc(knowledgePathVersions.version),
            desc(knowledgePathVersions.publishedAt),
            desc(knowledgePathVersions.id),
          )
          .limit(1),
      'Failed to load published Knowledge path',
    );
    const candidates = await this.loadSteps(rows);
    return candidates[0] ?? null;
  }

  private async loadSteps(
    pairs: readonly PathVersionPair[],
  ): Promise<KnowledgePathCandidate[]> {
    if (pairs.length === 0) return [];
    const versionIds = pairs.map((pair) => pair.version.id);
    const rows = await this.execute(
      () =>
        this.db
          .select()
          .from(knowledgePathSteps)
          .where(inArray(knowledgePathSteps.pathVersionId, versionIds))
          .orderBy(
            asc(knowledgePathSteps.pathVersionId),
            asc(knowledgePathSteps.position),
          ),
      'Failed to load Knowledge path steps',
    );

    const stepsByVersion = new Map<string, KnowledgePathStepRow[]>();
    for (const row of rows) {
      stepsByVersion.set(row.pathVersionId, [
        ...(stepsByVersion.get(row.pathVersionId) ?? []),
        row,
      ]);
    }
    return pairs.map((pair) => ({
      ...pair,
      steps: stepsByVersion.get(pair.version.id) ?? [],
    }));
  }
}
