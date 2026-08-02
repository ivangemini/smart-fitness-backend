import {
  type PaginationInput,
  type PaginationResult,
  type RepositoryDb,
} from '../db/repository.js';
import {
  assertNonNegativeInteger,
  assertPositiveInteger,
  mapRepositoryError,
  ValidationRepositoryError,
  RepositoryError,
} from '../lib/repository-errors.js';

export abstract class BaseRepository {
  constructor(protected readonly db: RepositoryDb) {}

  protected async execute<T>(
    operation: () => Promise<T>,
    fallbackMessage?: string,
  ): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      throw mapRepositoryError(error, fallbackMessage);
    }
  }

  protected async inTransaction<T>(
    operation: (db: RepositoryDb) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction(async (tx: unknown) =>
      operation(tx as RepositoryDb),
    );
  }

  protected normalizePagination(
    input: PaginationInput = {},
    defaultLimit = 20,
    maxLimit = 100,
  ) {
    const limit = input.limit ?? defaultLimit;
    const offset = input.offset ?? 0;

    assertPositiveInteger(limit, 'limit');
    assertNonNegativeInteger(offset, 'offset');

    if (limit > maxLimit) {
      throw new ValidationRepositoryError('limit is too large', {
        field: 'limit',
        value: limit,
        maxLimit,
      });
    }

    return { limit, offset };
  }

  protected paginate<T>(
    items: T[],
    total: number,
    input: PaginationInput = {},
    defaultLimit = 20,
  ): PaginationResult<T> {
    const { limit, offset } = this.normalizePagination(input, defaultLimit);
    return {
      items,
      total,
      limit,
      offset,
      page: Math.floor(offset / limit) + 1,
      pageSize: limit,
    };
  }

  protected requireRow<T>(
    row: T | null | undefined,
    error: RepositoryError,
  ): T {
    if (!row) {
      throw error;
    }

    return row;
  }

  protected asBigInt(value?: number | bigint): bigint | undefined {
    if (value === undefined) {
      return undefined;
    }

    return typeof value === 'bigint' ? value : BigInt(value);
  }
}
