import { and, desc, eq, lt, or } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import { profileIsNotModerationRestricted } from './social-moderation-visibility.js';
import {
  socialBlocks,
  socialFollowRequests,
  socialFollows,
} from '../schema/social-graph.js';
import {
  socialProfiles,
  type SocialProfileRow,
} from '../schema/social-profiles.js';

export type SocialRelationshipState = {
  following: boolean;
  followedBy: boolean;
  outgoingRequest: boolean;
  incomingRequest: boolean;
  blockedByViewer: boolean;
  blocksViewer: boolean;
};

export type SocialGraphListCursor = {
  createdAt: Date;
  id: string;
};

export type SocialGraphListRow = {
  edgeId: string;
  edgeCreatedAt: Date;
  profile: SocialProfileRow;
};

type SocialGraphListProjection = {
  edgeId: string;
  edgeCreatedAt: Date;
  profileId: string;
  profileUserId: string;
  username: string;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  visibility: SocialProfileRow['visibility'];
  profileCreatedAt: Date;
  profileUpdatedAt: Date;
};

const profileSelection = {
  profileId: socialProfiles.id,
  profileUserId: socialProfiles.userId,
  username: socialProfiles.username,
  displayName: socialProfiles.displayName,
  bio: socialProfiles.bio,
  avatarUrl: socialProfiles.avatarUrl,
  visibility: socialProfiles.visibility,
  profileCreatedAt: socialProfiles.createdAt,
  profileUpdatedAt: socialProfiles.updatedAt,
};

const toListRow = (row: SocialGraphListProjection): SocialGraphListRow => ({
  edgeId: row.edgeId,
  edgeCreatedAt: row.edgeCreatedAt,
  profile: {
    id: row.profileId,
    userId: row.profileUserId,
    username: row.username,
    displayName: row.displayName,
    bio: row.bio,
    avatarUrl: row.avatarUrl,
    visibility: row.visibility,
    createdAt: row.profileCreatedAt,
    updatedAt: row.profileUpdatedAt,
  },
});

const pair = (
  leftColumn: typeof socialFollows.followerUserId,
  rightColumn: typeof socialFollows.followedUserId,
  leftUserId: string,
  rightUserId: string,
) => and(eq(leftColumn, leftUserId), eq(rightColumn, rightUserId));

export class SocialGraphRepository extends BaseRepository {
  async getRelationship(
    viewerUserId: string,
    targetUserId: string,
  ): Promise<SocialRelationshipState> {
    return this.execute(async () => {
      const [following, followedBy, outgoing, incoming, blocked, blockedBy] =
        await Promise.all([
          this.db
            .select({ id: socialFollows.id })
            .from(socialFollows)
            .where(
              and(
                eq(socialFollows.followerUserId, viewerUserId),
                eq(socialFollows.followedUserId, targetUserId),
              ),
            )
            .limit(1),
          this.db
            .select({ id: socialFollows.id })
            .from(socialFollows)
            .where(
              and(
                eq(socialFollows.followerUserId, targetUserId),
                eq(socialFollows.followedUserId, viewerUserId),
              ),
            )
            .limit(1),
          this.db
            .select({ id: socialFollowRequests.id })
            .from(socialFollowRequests)
            .where(
              and(
                eq(socialFollowRequests.requesterUserId, viewerUserId),
                eq(socialFollowRequests.targetUserId, targetUserId),
              ),
            )
            .limit(1),
          this.db
            .select({ id: socialFollowRequests.id })
            .from(socialFollowRequests)
            .where(
              and(
                eq(socialFollowRequests.requesterUserId, targetUserId),
                eq(socialFollowRequests.targetUserId, viewerUserId),
              ),
            )
            .limit(1),
          this.db
            .select({ id: socialBlocks.id })
            .from(socialBlocks)
            .where(
              and(
                eq(socialBlocks.blockerUserId, viewerUserId),
                eq(socialBlocks.blockedUserId, targetUserId),
              ),
            )
            .limit(1),
          this.db
            .select({ id: socialBlocks.id })
            .from(socialBlocks)
            .where(
              and(
                eq(socialBlocks.blockerUserId, targetUserId),
                eq(socialBlocks.blockedUserId, viewerUserId),
              ),
            )
            .limit(1),
        ]);

      return {
        following: following.length > 0,
        followedBy: followedBy.length > 0,
        outgoingRequest: outgoing.length > 0,
        incomingRequest: incoming.length > 0,
        blockedByViewer: blocked.length > 0,
        blocksViewer: blockedBy.length > 0,
      };
    }, 'Failed to load social relationship');
  }

  async listFollowers(
    userId: string,
    limit: number,
    cursor?: SocialGraphListCursor,
  ): Promise<SocialGraphListRow[]> {
    return this.execute(async () => {
      const conditions = [
        eq(socialFollows.followedUserId, userId),
        profileIsNotModerationRestricted(this.db, socialProfiles.userId),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialFollows.createdAt, cursor.createdAt),
            and(
              eq(socialFollows.createdAt, cursor.createdAt),
              lt(socialFollows.id, cursor.id),
            ),
          )!,
        );
      }
      const rows = await this.db
        .select({
          edgeId: socialFollows.id,
          edgeCreatedAt: socialFollows.createdAt,
          ...profileSelection,
        })
        .from(socialFollows)
        .innerJoin(
          socialProfiles,
          eq(socialFollows.followerUserId, socialProfiles.userId),
        )
        .where(and(...conditions))
        .orderBy(desc(socialFollows.createdAt), desc(socialFollows.id))
        .limit(limit);
      return rows.map(toListRow);
    }, 'Failed to list social followers');
  }

  async listFollowing(
    userId: string,
    limit: number,
    cursor?: SocialGraphListCursor,
  ): Promise<SocialGraphListRow[]> {
    return this.execute(async () => {
      const conditions = [
        eq(socialFollows.followerUserId, userId),
        profileIsNotModerationRestricted(this.db, socialProfiles.userId),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialFollows.createdAt, cursor.createdAt),
            and(
              eq(socialFollows.createdAt, cursor.createdAt),
              lt(socialFollows.id, cursor.id),
            ),
          )!,
        );
      }
      const rows = await this.db
        .select({
          edgeId: socialFollows.id,
          edgeCreatedAt: socialFollows.createdAt,
          ...profileSelection,
        })
        .from(socialFollows)
        .innerJoin(
          socialProfiles,
          eq(socialFollows.followedUserId, socialProfiles.userId),
        )
        .where(and(...conditions))
        .orderBy(desc(socialFollows.createdAt), desc(socialFollows.id))
        .limit(limit);
      return rows.map(toListRow);
    }, 'Failed to list followed social profiles');
  }

  async listIncomingFollowRequests(
    userId: string,
    limit: number,
    cursor?: SocialGraphListCursor,
  ): Promise<SocialGraphListRow[]> {
    return this.execute(async () => {
      const conditions = [
        eq(socialFollowRequests.targetUserId, userId),
        profileIsNotModerationRestricted(this.db, socialProfiles.userId),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialFollowRequests.createdAt, cursor.createdAt),
            and(
              eq(socialFollowRequests.createdAt, cursor.createdAt),
              lt(socialFollowRequests.id, cursor.id),
            ),
          )!,
        );
      }
      const rows = await this.db
        .select({
          edgeId: socialFollowRequests.id,
          edgeCreatedAt: socialFollowRequests.createdAt,
          ...profileSelection,
        })
        .from(socialFollowRequests)
        .innerJoin(
          socialProfiles,
          eq(socialFollowRequests.requesterUserId, socialProfiles.userId),
        )
        .where(and(...conditions))
        .orderBy(
          desc(socialFollowRequests.createdAt),
          desc(socialFollowRequests.id),
        )
        .limit(limit);
      return rows.map(toListRow);
    }, 'Failed to list incoming social follow requests');
  }

  async listOutgoingFollowRequests(
    userId: string,
    limit: number,
    cursor?: SocialGraphListCursor,
  ): Promise<SocialGraphListRow[]> {
    return this.execute(async () => {
      const conditions = [
        eq(socialFollowRequests.requesterUserId, userId),
        profileIsNotModerationRestricted(this.db, socialProfiles.userId),
      ];
      if (cursor) {
        conditions.push(
          or(
            lt(socialFollowRequests.createdAt, cursor.createdAt),
            and(
              eq(socialFollowRequests.createdAt, cursor.createdAt),
              lt(socialFollowRequests.id, cursor.id),
            ),
          )!,
        );
      }
      const rows = await this.db
        .select({
          edgeId: socialFollowRequests.id,
          edgeCreatedAt: socialFollowRequests.createdAt,
          ...profileSelection,
        })
        .from(socialFollowRequests)
        .innerJoin(
          socialProfiles,
          eq(socialFollowRequests.targetUserId, socialProfiles.userId),
        )
        .where(and(...conditions))
        .orderBy(
          desc(socialFollowRequests.createdAt),
          desc(socialFollowRequests.id),
        )
        .limit(limit);
      return rows.map(toListRow);
    }, 'Failed to list outgoing social follow requests');
  }

  async createFollow(
    followerUserId: string,
    followedUserId: string,
  ): Promise<void> {
    await this.execute(
      async () => {
        await this.db
          .insert(socialFollows)
          .values({ followerUserId, followedUserId })
          .onConflictDoNothing();
      },
      'Failed to create social follow',
    );
  }

  async deleteFollow(
    followerUserId: string,
    followedUserId: string,
  ): Promise<void> {
    await this.execute(
      async () => {
        await this.db
          .delete(socialFollows)
          .where(
            and(
              eq(socialFollows.followerUserId, followerUserId),
              eq(socialFollows.followedUserId, followedUserId),
            ),
          );
      },
      'Failed to delete social follow',
    );
  }

  async createFollowRequest(
    requesterUserId: string,
    targetUserId: string,
  ): Promise<void> {
    await this.execute(
      async () => {
        await this.db
          .insert(socialFollowRequests)
          .values({ requesterUserId, targetUserId })
          .onConflictDoNothing();
      },
      'Failed to create social follow request',
    );
  }

  async deleteFollowRequest(
    requesterUserId: string,
    targetUserId: string,
  ): Promise<number> {
    return this.execute(async () => {
      const rows = await this.db
        .delete(socialFollowRequests)
        .where(
          and(
            eq(socialFollowRequests.requesterUserId, requesterUserId),
            eq(socialFollowRequests.targetUserId, targetUserId),
          ),
        )
        .returning({ id: socialFollowRequests.id });
      return rows.length;
    }, 'Failed to delete social follow request');
  }

  async createBlock(
    blockerUserId: string,
    blockedUserId: string,
  ): Promise<void> {
    await this.execute(
      async () => {
        await this.db
          .insert(socialBlocks)
          .values({ blockerUserId, blockedUserId })
          .onConflictDoNothing();
      },
      'Failed to create social block',
    );
  }

  async deleteBlock(
    blockerUserId: string,
    blockedUserId: string,
  ): Promise<void> {
    await this.execute(
      async () => {
        await this.db
          .delete(socialBlocks)
          .where(
            and(
              eq(socialBlocks.blockerUserId, blockerUserId),
              eq(socialBlocks.blockedUserId, blockedUserId),
            ),
          );
      },
      'Failed to delete social block',
    );
  }

  async clearConnectionsBetween(
    firstUserId: string,
    secondUserId: string,
  ): Promise<void> {
    await this.execute(async () => {
      await Promise.all([
        this.db
          .delete(socialFollows)
          .where(
            or(
              pair(
                socialFollows.followerUserId,
                socialFollows.followedUserId,
                firstUserId,
                secondUserId,
              ),
              pair(
                socialFollows.followerUserId,
                socialFollows.followedUserId,
                secondUserId,
                firstUserId,
              ),
            ),
          ),
        this.db
          .delete(socialFollowRequests)
          .where(
            or(
              and(
                eq(socialFollowRequests.requesterUserId, firstUserId),
                eq(socialFollowRequests.targetUserId, secondUserId),
              ),
              and(
                eq(socialFollowRequests.requesterUserId, secondUserId),
                eq(socialFollowRequests.targetUserId, firstUserId),
              ),
            ),
          ),
      ]);
    }, 'Failed to clear social connections');
  }
}
