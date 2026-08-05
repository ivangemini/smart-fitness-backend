import type {
  DataAccessExportSocialOwnedContentRecords,
} from '../repositories/data-access-export-social-records.js';

export const DATA_ACCESS_EXPORT_SOCIAL_OWNED_CONTENT_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_SOCIAL_OWNED_CONTENT_SOURCE_ID =
  'social_profile_and_authored_posts' as const;

export type DataAccessExportSocialOwnedContentProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_SOCIAL_OWNED_CONTENT_SCHEMA_VERSION;
  sourceId: typeof DATA_ACCESS_EXPORT_SOCIAL_OWNED_CONTENT_SOURCE_ID;
  fullSurfaceProjectionAllowed: false;
  profile: {
    username: string;
    displayName: string;
    bio: string | null;
    visibility: 'public' | 'private';
    createdAt: string;
    updatedAt: string;
  } | null;
  authoredPosts: readonly {
    title: string | null;
    durationMinutes: number | null;
    exercises: readonly {
      name: string;
      sets: readonly {
        weight: number | null;
        reps: number | null;
        rpe: number | null;
      }[];
    }[];
    totalVolume: number | null;
    caption: string | null;
    createdAt: string;
  }[];
};

export const projectDataAccessExportSocialOwnedContent = (
  records: DataAccessExportSocialOwnedContentRecords,
): DataAccessExportSocialOwnedContentProjection => ({
  schemaVersion: DATA_ACCESS_EXPORT_SOCIAL_OWNED_CONTENT_SCHEMA_VERSION,
  sourceId: DATA_ACCESS_EXPORT_SOCIAL_OWNED_CONTENT_SOURCE_ID,
  fullSurfaceProjectionAllowed: false,
  profile: records.profile
    ? {
        username: records.profile.username,
        displayName: records.profile.displayName,
        bio: records.profile.bio,
        visibility: records.profile.visibility,
        createdAt: records.profile.createdAt.toISOString(),
        updatedAt: records.profile.updatedAt.toISOString(),
      }
    : null,
  authoredPosts: records.authoredPosts.map((post) => ({
    title: post.snapshot.title,
    durationMinutes: post.snapshot.durationMinutes,
    exercises: post.snapshot.exercises,
    totalVolume: post.snapshot.totalVolume,
    caption: post.caption,
    createdAt: post.createdAt.toISOString(),
  })),
});
