import { randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

export type SocialModerationRestrictionFixture = {
  reporterId: string;
  targetId: string;
  viewerId: string;
  targetPostId: string;
  viewerPostId: string;
  targetCommentId: string;
  profileReportId: string;
  postReportId: string;
  commentReportId: string;
};

const insertReport = async (
  pool: Pool,
  reporterId: string,
  targetId: string,
  targetType: 'profile' | 'workout_post' | 'workout_comment',
  postId: string | null,
  commentId: string | null,
): Promise<string> => {
  const { rows } = await pool.query<{ id: string }>(
    `insert into social_reports
     (reporter_user_id, target_type, target_user_id, post_id, comment_id,
      reason, status, dedupe_key, snapshot_version, target_snapshot)
     values ($1, $2, $3, $4, $5, 'harassment', 'actioned', $6, 1,
      '{"schemaVersion":1,"targetType":"unavailable"}'::jsonb)
     returning id;`,
    [
      reporterId,
      targetType,
      targetId,
      postId,
      commentId,
      `${targetType}:${postId ?? targetId}:${commentId ?? ''}`,
    ],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error('Report was not created');
  return id;
};

export const createSocialModerationRestrictionFixture = async (
  pool: Pool,
): Promise<SocialModerationRestrictionFixture> => {
  const reporterId = randomUUID();
  const targetId = randomUUID();
  const viewerId = randomUUID();
  await pool.query(
    `insert into users (id, email, password_hash, display_name)
     values
      ($1, $2, 'x', 'Reporter'),
      ($3, $4, 'x', 'Target'),
      ($5, $6, 'x', 'Viewer');`,
    [
      reporterId,
      `${reporterId}@example.com`,
      targetId,
      `${targetId}@example.com`,
      viewerId,
      `${viewerId}@example.com`,
    ],
  );
  await pool.query(
    `insert into social_profiles (user_id, username, display_name)
     values
      ($1, 'reporter_fit', 'Reporter'),
      ($2, 'target_fit', 'Target'),
      ($3, 'viewer_fit', 'Viewer');`,
    [reporterId, targetId, viewerId],
  );
  await pool.query(
    `insert into social_follows (follower_user_id, followed_user_id)
     values ($1, $2);`,
    [viewerId, targetId],
  );

  const targetSessionId = randomUUID();
  const viewerSessionId = randomUUID();
  await pool.query(
    `insert into workout_sessions
     (id, user_id, started_at, ended_at, duration_minutes, status, revision)
     values
      ($1, $2, now() - interval '30 minutes', now(), 30, 'completed', 1),
      ($3, $4, now() - interval '20 minutes', now(), 20, 'completed', 1);`,
    [targetSessionId, targetId, viewerSessionId, viewerId],
  );
  const postRows = await pool.query<{ id: string; user_id: string }>(
    `insert into social_workout_posts
     (user_id, source_workout_session_id, source_workout_revision,
      snapshot_version, snapshot, caption, idempotency_key)
     values
      ($1, $2, 1, 1, '{"schemaVersion":1,"title":"Target workout"}'::jsonb,
       'Target caption', $3),
      ($4, $5, 1, 1, '{"schemaVersion":1,"title":"Viewer workout"}'::jsonb,
       'Viewer caption', $6)
     returning id, user_id;`,
    [
      targetId,
      targetSessionId,
      `target-post-${randomUUID()}`,
      viewerId,
      viewerSessionId,
      `viewer-post-${randomUUID()}`,
    ],
  );
  const targetPostId = postRows.rows.find(
    (row) => row.user_id === targetId,
  )?.id;
  const viewerPostId = postRows.rows.find(
    (row) => row.user_id === viewerId,
  )?.id;
  if (!targetPostId || !viewerPostId) throw new Error('Posts were not created');

  const commentRows = await pool.query<{ id: string }>(
    `insert into social_workout_comments
     (post_id, user_id, body, idempotency_key)
     values ($1, $2, 'Target comment', $3)
     returning id;`,
    [viewerPostId, targetId, `target-comment-${randomUUID()}`],
  );
  const targetCommentId = commentRows.rows[0]?.id;
  if (!targetCommentId) throw new Error('Comment was not created');

  await pool.query(
    `insert into social_workout_reactions (post_id, user_id)
     values ($1, $2);`,
    [viewerPostId, targetId],
  );
  await pool.query(
    `insert into social_notifications
     (user_id, actor_user_id, type, dedupe_key)
     values ($1, $2, 'follow_request', $3);`,
    [viewerId, targetId, `follow-${randomUUID()}`],
  );
  await pool.query(
    `insert into social_notifications
     (user_id, actor_user_id, type, post_id, dedupe_key)
     values ($1, $2, 'workout_reaction', $3, $4);`,
    [viewerId, targetId, viewerPostId, `reaction-${randomUUID()}`],
  );
  await pool.query(
    `insert into social_notifications
     (user_id, actor_user_id, type, post_id, comment_id, dedupe_key)
     values ($1, $2, 'workout_comment', $3, $4, $5);`,
    [
      viewerId,
      targetId,
      viewerPostId,
      targetCommentId,
      `comment-${randomUUID()}`,
    ],
  );
  await pool.query(
    `insert into social_notifications
     (user_id, actor_user_id, type, post_id, dedupe_key)
     values ($1, $2, 'workout_reaction', $3, $4);`,
    [viewerId, targetId, targetPostId, `target-post-${randomUUID()}`],
  );

  return {
    reporterId,
    targetId,
    viewerId,
    targetPostId,
    viewerPostId,
    targetCommentId,
    profileReportId: await insertReport(
      pool,
      reporterId,
      targetId,
      'profile',
      null,
      null,
    ),
    postReportId: await insertReport(
      pool,
      reporterId,
      targetId,
      'workout_post',
      targetPostId,
      null,
    ),
    commentReportId: await insertReport(
      pool,
      reporterId,
      targetId,
      'workout_comment',
      viewerPostId,
      targetCommentId,
    ),
  };
};

export const countSocialModerationRestrictionActions = async (
  pool: Pool,
  reportId: string,
): Promise<number> => {
  const { rows } = await pool.query<{ count: string }>(
    `select count(*)::text as count
     from social_moderation_restriction_actions
     where source_report_id = $1;`,
    [reportId],
  );
  return Number(rows[0]?.count ?? 0);
};
