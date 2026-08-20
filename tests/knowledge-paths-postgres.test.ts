import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { KnowledgePathRepository } from '../src/repositories/knowledge-path-repository.js';

const databaseUrl = process.env.DATABASE_URL;
const runDbTests = databaseUrl ? describe : describe.skip;

runDbTests('Knowledge paths PostgreSQL contract', () => {
  const { db, pool } = createDatabase(databaseUrl!);

  afterAll(async () => {
    await pool.end();
  });

  it('persists immutable reviewed path versions with bounded ordered exact steps', async () => {
    const pathId = randomUUID();
    const pathVersion1 = randomUUID();
    const pathVersion2 = randomUUID();
    const articleA = randomUUID();
    const articleB = randomUUID();
    const articleVersionA = randomUUID();
    const articleVersionB = randomUUID();
    const conceptId = `path_${randomUUID().replaceAll('-', '')}`;
    const slug = `path-${randomUUID()}`;
    const repository = new KnowledgePathRepository(db);

    try {
      await pool.query(
        `insert into knowledge_concepts (id, category, editorial_label)
         values ($1, 'training', 'Path test');`,
        [conceptId],
      );
      await pool.query(
        `insert into knowledge_articles
           (id, slug, primary_concept_id, category, format, risk_tier)
         values
           ($1, $2, $3, 'training', 'standard', 'tier_1'),
           ($4, $5, $3, 'training', 'standard', 'tier_1');`,
        [
          articleA,
          `path-a-${randomUUID()}`,
          conceptId,
          articleB,
          `path-b-${randomUUID()}`,
        ],
      );
      await pool.query(
        `insert into knowledge_article_versions
           (id, article_id, locale, version, title, summary, body_markdown,
            review_state, human_reviewed, published_at)
         values
           ($1, $2, 'en', 1, 'A', 'A', 'A', 'approved', true, now()),
           ($3, $4, 'en', 1, 'B', 'B', 'B', 'approved', true, now());`,
        [articleVersionA, articleA, articleVersionB, articleB],
      );
      await pool.query(
        `insert into knowledge_paths (id, slug) values ($1, $2);`,
        [pathId, slug],
      );
      await pool.query(
        `insert into knowledge_path_versions
           (id, path_id, locale, version, title, summary, review_state,
            human_reviewed, published_at)
         values
           ($1, $3, 'en', 1, 'V1', 'V1', 'approved', true, now() - interval '1 day'),
           ($2, $3, 'en', 2, 'V2', 'V2', 'approved', true, now());`,
        [pathVersion1, pathVersion2, pathId],
      );
      await pool.query(
        `insert into knowledge_path_steps
           (path_version_id, position, article_id, article_version_id)
         values
           ($1, 1, $2, $3),
           ($1, 2, $4, $5);`,
        [pathVersion2, articleA, articleVersionA, articleB, articleVersionB],
      );

      const current = await repository.getPublishedCandidateBySlug({
        slug,
        locale: 'en',
      });
      expect(current?.version.id).toBe(pathVersion2);
      expect(current?.steps.map((step) => step.position)).toEqual([1, 2]);
      expect(current?.steps.map((step) => step.articleVersionId)).toEqual([
        articleVersionA,
        articleVersionB,
      ]);

      await expect(
        pool.query(
          `insert into knowledge_path_steps
             (path_version_id, position, article_id, article_version_id)
           values ($1, 65, $2, $3);`,
          [pathVersion1, articleA, articleVersionA],
        ),
      ).rejects.toThrow();
      await expect(
        pool.query(
          `insert into knowledge_path_versions
             (id, path_id, locale, version, title, summary, review_state,
              human_reviewed, published_at)
           values ($1, $2, 'en', 3, 'Bad', 'Bad', 'approved', false, now());`,
          [randomUUID(), pathId],
        ),
      ).rejects.toThrow();

      await pool.query('delete from knowledge_paths where id = $1;', [pathId]);
      const pathRows = await pool.query<{ count: string }>(
        `select count(*)::text as count from knowledge_path_steps
         where path_version_id = any($1::uuid[]);`,
        [[pathVersion1, pathVersion2]],
      );
      expect(pathRows.rows[0]?.count).toBe('0');
      const articlesRemain = await pool.query<{ count: string }>(
        `select count(*)::text as count from knowledge_articles
         where id = any($1::uuid[]);`,
        [[articleA, articleB]],
      );
      expect(articlesRemain.rows[0]?.count).toBe('2');
    } finally {
      await pool.query('delete from knowledge_paths where id = $1;', [pathId]);
      await pool.query(
        'delete from knowledge_article_versions where id = any($1::uuid[]);',
        [[articleVersionA, articleVersionB]],
      );
      await pool.query(
        'delete from knowledge_articles where id = any($1::uuid[]);',
        [[articleA, articleB]],
      );
      await pool.query('delete from knowledge_concepts where id = $1;', [
        conceptId,
      ]);
    }
  });

  it('selects stable path identities before resolving latest versions', async () => {
    const pathA = '00000000-0000-4000-8000-000000000001';
    const pathB = 'ffffffff-ffff-4fff-bfff-fffffffffff1';
    const slugSuffix = randomUUID();
    const repository = new KnowledgePathRepository(db);

    try {
      await pool.query(
        `insert into knowledge_paths (id, slug)
         values ($1, $2), ($3, $4);`,
        [
          pathA,
          `path-many-${slugSuffix}`,
          pathB,
          `path-single-${slugSuffix}`,
        ],
      );
      await pool.query(
        `insert into knowledge_path_versions
           (id, path_id, locale, version, title, summary, review_state,
            human_reviewed, published_at)
         select
           md5($2 || '-' || series)::uuid,
           $1::uuid,
           'en',
           series,
           'Many ' || series,
           'Many historical versions',
           'approved',
           true,
           now() - ((502 - series) * interval '1 minute')
         from generate_series(1, 501) as series;`,
        [pathA, slugSuffix],
      );
      await pool.query(
        `insert into knowledge_path_versions
           (id, path_id, locale, version, title, summary, review_state,
            human_reviewed, published_at)
         values ($1, $2, 'en', 1, 'Single', 'Single version', 'approved', true, now());`,
        [randomUUID(), pathB],
      );

      const candidates = await repository.listPublishedCandidates({
        locale: 'en',
        limit: 2,
      });
      expect(candidates.map((candidate) => candidate.path.id)).toEqual([
        pathA,
        pathB,
      ]);
      expect(candidates[0]?.version.version).toBe(501);
      expect(candidates[1]?.version.version).toBe(1);
    } finally {
      await pool.query(
        'delete from knowledge_paths where id = any($1::uuid[]);',
        [[pathA, pathB]],
      );
    }
  });
});
