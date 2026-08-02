import { createHash } from 'node:crypto';

import type { Database } from '../../db/client.js';
import type {
  CreateSocialMediaAppealInput,
  SocialMediaAppealDto,
} from '../../modules/social-media/appeal-contracts.js';
import { socialMediaAppealDtoSchema } from '../../modules/social-media/appeal-contracts.js';
import {
  createRepositoryLayer,
  type SocialMediaAppealRepository,
} from '../../repositories/index.js';
import type { SocialMediaAppealRow } from '../../schema/social-media-appeals.js';

export type SocialMediaAppealServiceErrorCode =
  | 'SOCIAL_MEDIA_APPEAL_ALREADY_EXISTS'
  | 'SOCIAL_MEDIA_APPEAL_CONFLICT'
  | 'SOCIAL_MEDIA_APPEAL_EXPIRED'
  | 'SOCIAL_MEDIA_APPEAL_IDEMPOTENCY_KEY_REUSE'
  | 'SOCIAL_MEDIA_APPEAL_NOT_ELIGIBLE'
  | 'SOCIAL_MEDIA_ASSET_NOT_FOUND';

export class SocialMediaAppealServiceError extends Error {
  constructor(readonly code: SocialMediaAppealServiceErrorCode) {
    super(code);
    this.name = 'SocialMediaAppealServiceError';
  }
}

export type SocialMediaAppealStore = Pick<
  SocialMediaAppealRepository,
  | 'getOwnedAsset'
  | 'getByOwnerIdempotency'
  | 'getOwnedByAssetId'
  | 'reopenRejectedIfCurrent'
  | 'create'
>;

const toDto = (row: SocialMediaAppealRow): SocialMediaAppealDto =>
  socialMediaAppealDtoSchema.parse({
    schemaVersion: 1,
    appealId: row.id,
    assetId: row.assetId,
    status: row.status,
    reasonCode: row.reasonCode,
    statement: row.statement,
    submittedStateVersion: row.submittedStateVersion,
    reopenedStateVersion: row.reopenedStateVersion,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  });

const normalizeInput = (
  input: CreateSocialMediaAppealInput,
): CreateSocialMediaAppealInput => ({
  ...input,
  idempotencyKey: input.idempotencyKey.trim(),
  statement: input.statement?.trim() || null,
});

const requestHash = (
  assetId: string,
  input: CreateSocialMediaAppealInput,
): string =>
  createHash('sha256')
    .update(
      JSON.stringify({
        schemaVersion: input.schemaVersion,
        assetId,
        expectedStateVersion: input.expectedStateVersion,
        reasonCode: input.reasonCode,
        statement: input.statement ?? null,
      }),
    )
    .digest('hex');

export class SocialMediaAppealService {
  constructor(
    private readonly store: SocialMediaAppealStore,
    private readonly runInTransaction: <T>(
      operation: (store: SocialMediaAppealStore) => Promise<T>,
    ) => Promise<T>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getOwned(
    ownerId: string,
    assetId: string,
  ): Promise<SocialMediaAppealDto | null> {
    const asset = await this.store.getOwnedAsset(ownerId, assetId);
    if (!asset) {
      throw new SocialMediaAppealServiceError('SOCIAL_MEDIA_ASSET_NOT_FOUND');
    }
    const appeal = await this.store.getOwnedByAssetId(ownerId, assetId);
    return appeal ? toDto(appeal) : null;
  }

  async createOwned(
    ownerId: string,
    assetId: string,
    rawInput: CreateSocialMediaAppealInput,
  ): Promise<SocialMediaAppealDto> {
    const input = normalizeInput(rawInput);
    const hash = requestHash(assetId, input);

    return this.runInTransaction(async (store) => {
      const idempotent = await store.getByOwnerIdempotency(
        ownerId,
        input.idempotencyKey,
      );
      if (idempotent) {
        if (idempotent.requestHash !== hash) {
          throw new SocialMediaAppealServiceError(
            'SOCIAL_MEDIA_APPEAL_IDEMPOTENCY_KEY_REUSE',
          );
        }
        return toDto(idempotent);
      }

      const asset = await store.getOwnedAsset(ownerId, assetId);
      if (!asset) {
        throw new SocialMediaAppealServiceError('SOCIAL_MEDIA_ASSET_NOT_FOUND');
      }
      if (await store.getOwnedByAssetId(ownerId, assetId)) {
        throw new SocialMediaAppealServiceError(
          'SOCIAL_MEDIA_APPEAL_ALREADY_EXISTS',
        );
      }
      const now = this.now();
      if (
        asset.state !== 'rejected' ||
        asset.publicDescriptor !== null ||
        asset.normalizedMasterObjectKey === null ||
        asset.originCleanupAt !== null ||
        asset.appealPendingAt !== null
      ) {
        throw new SocialMediaAppealServiceError(
          'SOCIAL_MEDIA_APPEAL_NOT_ELIGIBLE',
        );
      }
      if (
        !asset.retentionUntil ||
        asset.retentionUntil.getTime() <= now.getTime()
      ) {
        throw new SocialMediaAppealServiceError('SOCIAL_MEDIA_APPEAL_EXPIRED');
      }
      if (asset.stateVersion !== input.expectedStateVersion) {
        throw new SocialMediaAppealServiceError('SOCIAL_MEDIA_APPEAL_CONFLICT');
      }

      const reopened = await store.reopenRejectedIfCurrent(
        ownerId,
        assetId,
        input.expectedStateVersion,
        now,
      );
      if (!reopened) {
        const raced = await store.getByOwnerIdempotency(
          ownerId,
          input.idempotencyKey,
        );
        if (raced?.requestHash === hash) return toDto(raced);
        throw new SocialMediaAppealServiceError('SOCIAL_MEDIA_APPEAL_CONFLICT');
      }
      const appeal = await store.create({
        assetId,
        ownerId,
        idempotencyKey: input.idempotencyKey,
        requestHash: hash,
        reasonCode: input.reasonCode,
        statement: input.statement ?? null,
        submittedStateVersion: input.expectedStateVersion,
        reopenedStateVersion: reopened.stateVersion,
        now,
      });
      return toDto(appeal);
    });
  }
}

export const createSocialMediaAppealService = (
  db: Database,
): SocialMediaAppealService => {
  const repositories = createRepositoryLayer(db);
  return new SocialMediaAppealService(
    repositories.socialMediaAppeals,
    (operation) =>
      repositories.runInTransaction((transaction) =>
        operation(transaction.socialMediaAppeals),
      ),
  );
};
