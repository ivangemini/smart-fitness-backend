export type SocialStoryExpansionCursor = {
  createdAt: Date;
  id: string;
};

type EncodedCursor = {
  t: string;
  id: string;
};

export const encodeSocialStoryExpansionCursor = (
  cursor: SocialStoryExpansionCursor,
): string =>
  Buffer.from(
    JSON.stringify({
      t: cursor.createdAt.toISOString(),
      id: cursor.id,
    } satisfies EncodedCursor),
    'utf8',
  ).toString('base64url');

export const decodeSocialStoryExpansionCursor = (
  value: string | undefined,
): SocialStoryExpansionCursor | undefined | null => {
  if (value === undefined) return undefined;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    ) as Partial<EncodedCursor>;
    if (typeof parsed.t !== 'string' || typeof parsed.id !== 'string')
      return null;
    const createdAt = new Date(parsed.t);
    if (Number.isNaN(createdAt.getTime()) || parsed.id.length === 0)
      return null;
    return { createdAt, id: parsed.id };
  } catch {
    return null;
  }
};
