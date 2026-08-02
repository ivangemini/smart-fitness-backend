import type { SocialWorkoutPostRow } from '../../schema/social-workout-posts.js';

export type SocialWorkoutPostCursor = {
  createdAt: Date;
  id: string;
};

export const encodeSocialWorkoutPostCursor = (
  row: SocialWorkoutPostRow,
): string =>
  Buffer.from(
    JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id }),
    'utf8',
  ).toString('base64url');

export const decodeSocialWorkoutPostCursor = (
  value: string | undefined,
): SocialWorkoutPostCursor | undefined | null => {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    ) as { createdAt?: unknown; id?: unknown };
    if (typeof parsed.createdAt !== 'string' || typeof parsed.id !== 'string') {
      return null;
    }
    const createdAt = new Date(parsed.createdAt);
    return Number.isNaN(createdAt.getTime())
      ? null
      : { createdAt, id: parsed.id };
  } catch {
    return null;
  }
};
