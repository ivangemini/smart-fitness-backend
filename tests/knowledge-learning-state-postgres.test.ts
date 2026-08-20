import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { KnowledgeLearningStateRepository } from '../src/repositories/knowledge-learning-state-repository.js';

const databaseUrl = process.env.DATABASE_URL;
const runDbTests = databaseUrl ? describe : describe.skip;

runDbTests('Knowledge learning-state PostgreSQL contract', () => {
  const { db, pool } = createDatabase(databaseUrl!);

  afterAll(async () => {
    await pool.end();
  });

  it('converges replayed writes and cascades account evidence without deleting canonical Knowledge', async () => {
    const userId = randomUUID();
    const secondUserId = randomUUID();
    const articleId = randomUUID();
    const articleVersionId = randomUUID();
    const conceptId = `learning_${randomUUID().replaceAll('-', '')}`;
    const slug = `learning-${randomUUID()}`;
    const firstReadAt = new Date('2026-08-20T08:00:00.000Z');
    const replayReadAt = new Date('2026-08-20T08:05:00.000Z');
    const understoodAt = new Date('2026-08-20T08:10:00.000Z');
    const replayUnderstoodAt = new Date('2026-08-20T08:15:00.000Z');
    const quizItemIds = [randomUUID(), randomUUID()].sort();
    const repository = new KnowledgeLearningStateRepository(db);

    try {
      await pool.query(
        `insert into users (id, email, password_hash, display_name)
         values ($1, $2, 'hash', 'Learner'), ($3, $4, 'hash', 'Learner 2');`,
        [
          userId,
          `learning-${randomUUID()}@example.com`,
          secondUserId,
          `learning-${randomUUID()}@example.com`,
        ],
      );
      await pool.query(
        `insert into knowledge_concepts (id, category, editorial_label)
         values ($1, 'training', 'Learning state test');`,
        [conceptId],
      );
      await pool.query(
        `insert into knowledge_articles
           (id, slug, primary_concept_id, category, format, risk_tier)
         values ($1, $2, $3, 'training', 'standard', 'tier_1');`,
        [articleId, slug, conceptId],
      );
      await pool.query(
        `insert into knowledge_article_versions
           (id, article_id, locale, version, title, summary, body_markdown,
            review_state, human_reviewed, published_at)
         values ($1, $2, 'en', 1, 'Learning', 'Summary', 'Body',
                 'approved', true, now());`,
        [articleVersionId, articleId],
      );

      const firstRead = await repository.markRead({
        userId,
        articleId,
        articleVersionId,
        now: firstReadAt,
      });
      const replayRead = await repository.markRead({
        userId,
        articleId,
        articleVersionId,
        now: replayReadAt,
      });
      expect(firstRead.revision).toBe(1);
      expect(replayRead.revision).toBe(1);
      expect(replayRead.readAt.toISOString()).toBe(firstReadAt.toISOString());

      const understood = await repository.markUnderstood({
        userId,
        articleId,
        articleVersionId,
        quizItemIds,
        now: understoodAt,
      });
      const replayUnderstood = await repository.markUnderstood({
        userId,
        articleId,
        articleVersionId,
        quizItemIds: [randomUUID()],
        now: replayUnderstoodAt,
      });
      expect(understood?.revision).toBe(2);
      expect(replayUnderstood?.revision).toBe(2);
      expect(replayUnderstood?.understoodAt?.toISOString()).toBe(
        understoodAt.toISOString(),
      );
      expect(replayUnderstood?.understoodQuizItemIds).toEqual(quizItemIds);

      const otherDeviceAccount = await repository.markRead({
        userId: secondUserId,
        articleId,
        articleVersionId,
        now: replayReadAt,
      });
      expect(otherDeviceAccount.revision).toBe(1);

      await pool.query('delete from users where id = $1;', [userId]);
      const deletedEvidence = await pool.query<{ count: string }>(
        `select count(*)::text as count
         from knowledge_learning_states where user_id = $1;`,
        [userId],
      );
      expect(deletedEvidence.rows[0]?.count).toBe('0');

      const canonical = await pool.query<{ count: string }>(
        `select count(*)::text as count
         from knowledge_article_versions where id = $1;`,
        [articleVersionId],
      );
      expect(canonical.rows[0]?.count).toBe('1');
    } finally {
      await pool.query('delete from users where id = any($1::uuid[]);', [
        [userId, secondUserId],
      ]);
      await pool.query(
        'delete from knowledge_article_versions where id = $1;',
        [articleVersionId],
      );
      await pool.query('delete from knowledge_articles where id = $1;', [
        articleId,
      ]);
      await pool.query('delete from knowledge_concepts where id = $1;', [
        conceptId,
      ]);
    }
  });
});
