import { randomUUID } from 'node:crypto';

import { eq, sql } from 'drizzle-orm';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { foodCache } from '../../schema/index.js';
import { toSafeJson } from './food-normalization.js';
import type { FoodItem } from './types.js';

export type FoodCacheRepositoryConfig = {
  enabled: boolean;
  db: Database;
};

export type FoodCacheWriteOptions = {
  rawPayload?: unknown;
  confidence?: 'high' | 'medium' | 'low';
  imageUrl?: string;
};

const asRecordArray = (
  value: unknown,
): Record<string, unknown>[] | undefined => {
  if (!Array.isArray(value)) {
    return undefined;
  }

  return value.filter(
    (entry): entry is Record<string, unknown> =>
      typeof entry === 'object' && entry !== null && !Array.isArray(entry),
  );
};

type FoodCacheRow = typeof foodCache.$inferSelect;

const mapRowToFoodItem = (row: FoodCacheRow): FoodItem => {
  const source = {
    provider: 'cache',
    sourceId: row.barcode,
    ...(row.sourceProvider
      ? {
          originalProvider:
            row.sourceProvider as FoodItem['source']['originalProvider'],
        }
      : {}),
    ...(row.sourceId ? { originalSourceId: row.sourceId } : {}),
  } as FoodItem['source'];

  return {
    id: `cache:${row.barcode}`,
    source,
    barcode: row.barcode,
    name: row.name,
    ...(row.brand ? { brand: row.brand } : {}),
    servingBase: row.servingBase as FoodItem['servingBase'],
    ...(row.nutrientsPer100g
      ? {
          nutrientsPer100g: row.nutrientsPer100g as NonNullable<
            FoodItem['nutrientsPer100g']
          >,
        }
      : {}),
    ...(row.nutrientsPer100ml
      ? {
          nutrientsPer100ml: row.nutrientsPer100ml as NonNullable<
            FoodItem['nutrientsPer100ml']
          >,
        }
      : {}),
    servings: asRecordArray(row.servings) ?? [],
    verified: row.verified,
    ...(row.attribution
      ? { attribution: row.attribution as NonNullable<FoodItem['attribution']> }
      : {}),
  } as FoodItem;
};

export class FoodCacheRepository {
  constructor(private readonly config: FoodCacheRepositoryConfig) {}

  async findByBarcode(barcode: string): Promise<FoodItem | null> {
    if (!this.config.enabled) {
      return null;
    }

    try {
      const [row] = await this.config.db
        .select()
        .from(foodCache)
        .where(eq(foodCache.barcode, barcode))
        .limit(1);
      if (!row) {
        return null;
      }

      const source = {
        provider: 'cache',
        sourceId: row.barcode,
        ...(row.sourceProvider
          ? {
              originalProvider:
                row.sourceProvider as FoodItem['source']['originalProvider'],
            }
          : {}),
        ...(row.sourceId ? { originalSourceId: row.sourceId } : {}),
      } as FoodItem['source'];

      return {
        id: `cache:${row.barcode}`,
        source,
        barcode: row.barcode,
        name: row.name,
        ...(row.brand ? { brand: row.brand } : {}),
        servingBase: row.servingBase as FoodItem['servingBase'],
        ...(row.nutrientsPer100g
          ? {
              nutrientsPer100g: row.nutrientsPer100g as NonNullable<
                FoodItem['nutrientsPer100g']
              >,
            }
          : {}),
        ...(row.nutrientsPer100ml
          ? {
              nutrientsPer100ml: row.nutrientsPer100ml as NonNullable<
                FoodItem['nutrientsPer100ml']
              >,
            }
          : {}),
        servings: asRecordArray(row.servings) ?? [],
        verified: row.verified,
        ...(row.attribution
          ? {
              attribution: row.attribution as NonNullable<
                FoodItem['attribution']
              >,
            }
          : {}),
      } as FoodItem;
    } catch (error) {
      throw new AppError(
        500,
        'FOOD_CACHE_READ_FAILED',
        'Food cache read failed',
        {
          cause: error instanceof Error ? error.name : 'unknown',
        },
      );
    }
  }

  async search(query: string): Promise<FoodItem[]> {
    if (!this.config.enabled) {
      return [];
    }

    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
      return [];
    }

    const pattern = `%${normalizedQuery}%`;

    try {
      const rows = await this.config.db
        .select()
        .from(foodCache)
        .where(
          sql`lower(${foodCache.name}) like ${pattern} or lower(coalesce(${foodCache.brand}, '')) like ${pattern} or lower(${foodCache.barcode}) like ${pattern} or lower(coalesce(${foodCache.sourceId}, '')) like ${pattern}`,
        )
        .limit(20);

      return rows.map(mapRowToFoodItem);
    } catch (error) {
      throw new AppError(
        500,
        'FOOD_CACHE_READ_FAILED',
        'Food cache read failed',
        {
          cause: error instanceof Error ? error.name : 'unknown',
        },
      );
    }
  }

  async upsert(
    food: FoodItem,
    options: FoodCacheWriteOptions = {},
  ): Promise<void> {
    if (!this.config.enabled || !food.barcode) {
      return;
    }

    const attribution = toSafeJson(food.attribution) as
      Record<string, unknown> | undefined;
    const nutrientsPer100g = toSafeJson(food.nutrientsPer100g) as
      Record<string, unknown> | undefined;
    const nutrientsPer100ml = toSafeJson(food.nutrientsPer100ml) as
      Record<string, unknown> | undefined;
    const servings = asRecordArray(toSafeJson(food.servings));
    const rawPayload = toSafeJson(options.rawPayload) as
      Record<string, unknown> | undefined;

    if (!servings) {
      return;
    }

    const sourceProvider =
      food.source.originalProvider ??
      (food.source.provider === 'cache' ? 'local' : food.source.provider);
    const sourceId = food.source.originalSourceId ?? food.source.sourceId;
    const id = randomUUID();

    const values = {
      id,
      barcode: food.barcode,
      barcodeType: food.barcode.length === 12 ? 'upc12' : 'ean13',
      sourceProvider,
      sourceId,
      name: food.name,
      ...(food.brand ? { brand: food.brand } : {}),
      servingBase: food.servingBase,
      ...(nutrientsPer100g ? { nutrientsPer100g } : {}),
      ...(nutrientsPer100ml ? { nutrientsPer100ml } : {}),
      servings,
      verified: food.verified,
      ...(attribution ? { attribution } : {}),
      ...(rawPayload ? { rawPayload } : {}),
      ...(options.imageUrl ? { imageUrl: options.imageUrl } : {}),
      confidence: options.confidence ?? 'high',
      updatedAt: new Date(),
    } as unknown as typeof foodCache.$inferInsert;

    const set = {
      barcodeType: food.barcode.length === 12 ? 'upc12' : 'ean13',
      sourceProvider,
      sourceId,
      name: food.name,
      brand: food.brand ?? null,
      servingBase: food.servingBase,
      nutrientsPer100g: nutrientsPer100g ?? null,
      nutrientsPer100ml: nutrientsPer100ml ?? null,
      servings,
      verified: food.verified,
      attribution: attribution ?? null,
      rawPayload: rawPayload ?? null,
      imageUrl: options.imageUrl ?? null,
      confidence: options.confidence ?? 'high',
      updatedAt: new Date(),
    } as unknown as Partial<typeof foodCache.$inferInsert>;

    try {
      await this.config.db.insert(foodCache).values(values).onConflictDoUpdate({
        target: foodCache.barcode,
        set,
      });
    } catch (error) {
      throw new AppError(
        500,
        'FOOD_CACHE_WRITE_FAILED',
        'Food cache write failed',
        {
          cause: error instanceof Error ? error.name : 'unknown',
        },
      );
    }
  }
}
