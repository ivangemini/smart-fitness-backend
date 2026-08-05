import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { projectDataAccessExportNutrition } from '../src/privacy/data-access-export-nutrition-projection.js';
import { DataAccessExportNutritionRepository } from '../src/repositories/data-access-export-nutrition-repository.js';
import { foodEntries } from '../src/schema/fitness/food-entries.js';
import { mealTemplates } from '../src/schema/fitness/meal-templates.js';
import { nutritionLibraryItems } from '../src/schema/fitness/nutrition-library-items.js';
import { nutritionTargets } from '../src/schema/fitness/nutrition-targets.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_nutrition_projection_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export nutrition projection', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = testDatabaseUrl
    ? new Pool({ connectionString: testDatabaseUrl.toString() })
    : null;
  const database = testDatabaseUrl
    ? createDatabase(testDatabaseUrl.toString())
    : null;

  beforeAll(async () => {
    if (!adminPool || !pool || !testDatabaseUrl) return;
    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [databaseName],
    );
    if (!rows[0]?.exists)
      await adminPool.query(`create database ${databaseName};`);
    await pool.query(
      'drop schema if exists public cascade; create schema public;',
    );
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: testDatabaseUrl.toString() },
      stdio: 'inherit',
    });
  }, 120_000);

  beforeEach(async () => {
    await pool?.query(
      'truncate nutrition_library_items, nutrition_targets, meal_templates, food_entries, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    await database?.pool.end();
    await pool?.end();
    await adminPool?.end();
  });

  const repository = () => {
    if (!database) throw new Error('Test database was not initialized');
    return new DataAccessExportNutritionRepository(database.db);
  };

  const insertUser = async (input: {
    email: string;
    deletedAt?: Date | null;
  }): Promise<{ id: string; passwordHash: string }> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    const passwordHash = `password-hash-${randomUUID()}`;
    await database.db.insert(users).values({
      id,
      email: input.email,
      passwordHash,
      displayName: input.email,
      deletedAt: input.deletedAt ?? null,
    });
    return { id, passwordHash };
  };

  const insertOwnerNutrition = async (userId: string) => {
    if (!database) throw new Error('Test database was not initialized');
    const foodId = randomUUID();
    const templateId = randomUUID();
    const targetId = randomUUID();
    const libraryRowId = randomUUID();
    const templateItemId = randomUUID();
    const libraryId = `fatsecret:${randomUUID()}`;

    await database.db.insert(foodEntries).values({
      id: foodId,
      userId,
      name: 'Greek yogurt',
      brandName: 'Example',
      source: 'fatsecret',
      externalId: 'provider-food-secret-id',
      consumedAt: new Date('2026-08-01T08:00:00.000Z'),
      mealType: 'breakfast',
      quantity: 1,
      unit: 'serving',
      calories: 120,
      proteinGrams: 18,
      carbsGrams: 8,
      fatGrams: 2,
      notes: 'Morning meal',
      entryData: {
        schemaVersion: 1,
        attribution: {
          provider: 'fatsecret',
          text: 'Food data',
          url: 'https://provider.example/private-path',
        },
        baseCalories: 120,
      },
      createdAt: new Date('2026-08-01T08:01:00.000Z'),
      updatedAt: new Date('2026-08-01T08:02:00.000Z'),
    });

    await database.db.insert(mealTemplates).values({
      id: templateId,
      userId,
      name: 'Breakfast template',
      itemCount: 1,
      templateData: {
        schemaVersion: 1,
        items: [
          {
            id: templateItemId,
            name: 'Oats',
            date: '2026-08-02',
            mealType: 'breakfast',
            brandName: 'Local',
            calories: 300,
            protein: 12,
            carbs: 50,
            fats: 6,
            baseCalories: 300,
            source: 'custom',
            externalId: 'template-provider-secret-id',
            attribution: {
              provider: 'private-provider',
              text: 'Private attribution',
              url: 'https://provider.example/template-secret',
            },
            servingSize: 80,
            servingUnit: 'g',
            quantity: 1,
            createdAt: '2026-08-02T06:00:00.000Z',
          },
        ],
      },
      createdAt: new Date('2026-08-02T06:01:00.000Z'),
      updatedAt: new Date('2026-08-02T06:02:00.000Z'),
    });

    await database.db.insert(nutritionTargets).values({
      id: targetId,
      userId,
      effectiveFrom: new Date('2026-08-01T00:00:00.000Z'),
      effectiveTo: null,
      calories: 2400,
      proteinGrams: 160,
      carbsGrams: 280,
      fatGrams: 70,
      fiberGrams: 30,
      waterMl: 2500,
      createdAt: new Date('2026-08-01T00:01:00.000Z'),
    });

    await database.db.insert(nutritionLibraryItems).values({
      id: libraryRowId,
      userId,
      libraryId,
      kind: 'provider-favorite',
      name: 'Saved yogurt',
      snapshot: {
        schemaVersion: 1,
        libraryId,
        kind: 'provider-favorite',
        name: 'Saved yogurt',
        brandName: 'Example',
        calories: 120,
        protein: 18,
        carbs: 8,
        fats: 2,
        servingSize: 100,
        servingUnit: 'g',
        quantity: '1',
        source: 'fatsecret',
        externalId: 'library-provider-secret-id',
        attribution: { providerSecret: 'must-not-export' },
        savedAt: '2026-08-03T10:00:00.000Z',
        updatedAt: '2026-08-03T11:00:00.000Z',
        revision: 9,
      },
      createdAt: new Date('2026-08-03T10:01:00.000Z'),
    });

    return {
      foodId,
      templateId,
      targetId,
      libraryRowId,
      templateItemId,
      libraryId,
    };
  };

  const waitForBlockedFoodRead = async (): Promise<void> => {
    if (!pool) throw new Error('Test pool was not initialized');
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await pool.query<{ blocked: boolean }>(
        `select exists (
           select 1 from pg_stat_activity
           where datname = $1
             and pid <> pg_backend_pid()
             and wait_event_type = 'Lock'
             and query ilike '%food_entries%'
         ) as blocked;`,
        [databaseName],
      );
      if (rows[0]?.blocked) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('Export repository did not reach the blocked food read');
  };

  const releaseLock = async (client: PoolClient | null): Promise<void> => {
    if (!client) return;
    try {
      await client.query('rollback;');
    } finally {
      client.release();
    }
  };

  it('returns only validated allowlisted owner data', async () => {
    const owner = await insertUser({ email: 'owner-nutrition@example.com' });
    const other = await insertUser({ email: 'other-nutrition@example.com' });
    const internalIds = await insertOwnerNutrition(owner.id);
    await insertOwnerNutrition(other.id);

    const records = await repository().loadForUser(owner.id);
    expect(records).not.toBeNull();
    if (!records) return;
    const projection = projectDataAccessExportNutrition(records);

    expect(projection).toMatchObject({
      schemaVersion: 1,
      surfaceId: 'nutrition_and_meal_data',
      foodEntries: [
        {
          name: 'Greek yogurt',
          source: 'fatsecret',
          consumedAt: '2026-08-01T08:00:00.000Z',
          calories: 120,
          notes: 'Morning meal',
        },
      ],
      mealTemplates: [
        {
          name: 'Breakfast template',
          items: [
            {
              name: 'Oats',
              date: '2026-08-02',
              source: 'custom',
              servingSize: 80,
            },
          ],
        },
      ],
      nutritionTargets: [
        {
          calories: 2400,
          proteinGrams: 160,
          fiberGrams: 30,
          waterMl: 2500,
        },
      ],
      libraryItems: [
        {
          kind: 'provider-favorite',
          name: 'Saved yogurt',
          source: 'fatsecret',
          savedAt: '2026-08-03T10:00:00.000Z',
        },
      ],
    });

    const serialized = JSON.stringify(projection);
    for (const forbidden of [
      owner.id,
      other.id,
      owner.passwordHash,
      other.passwordHash,
      ...Object.values(internalIds),
      'provider-food-secret-id',
      'template-provider-secret-id',
      'library-provider-secret-id',
      'providerSecret',
      'private-path',
      'template-secret',
      'revision',
      'userId',
      'deviceId',
      'updatedBy',
      'deletedAt',
      'entryData',
      'templateData',
      'snapshot',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('excludes deleted owners, tombstones and other users', async () => {
    expect(await repository().loadForUser(randomUUID())).toBeNull();
    const deleted = await insertUser({
      email: 'deleted-nutrition@example.com',
      deletedAt: new Date('2026-08-05T12:00:00.000Z'),
    });
    await insertOwnerNutrition(deleted.id);
    expect(await repository().loadForUser(deleted.id)).toBeNull();

    if (!database) throw new Error('Test database was not initialized');
    const owner = await insertUser({
      email: 'tombstone-nutrition@example.com',
    });
    await database.db.insert(foodEntries).values({
      userId: owner.id,
      name: 'Deleted entry',
      source: 'manual',
      consumedAt: new Date('2026-08-01T08:00:00.000Z'),
      mealType: 'snack',
      quantity: 1,
      unit: 'item',
      calories: 10,
      proteinGrams: 0,
      carbsGrams: 2,
      fatGrams: 0,
      entryData: { schemaVersion: 1 },
      deletedAt: new Date('2026-08-02T08:00:00.000Z'),
    });
    const projection = projectDataAccessExportNutrition(
      (await repository().loadForUser(owner.id))!,
    );
    expect(projection.foodEntries).toEqual([]);
  });

  it('fails closed on malformed or inconsistent JSON snapshots', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const owner = await insertUser({
      email: 'malformed-nutrition@example.com',
    });

    await database.db.insert(foodEntries).values({
      userId: owner.id,
      name: 'Bad entry',
      source: 'manual',
      consumedAt: new Date(),
      mealType: 'snack',
      quantity: 1,
      unit: 'item',
      calories: 10,
      proteinGrams: 0,
      carbsGrams: 2,
      fatGrams: 0,
      entryData: { schemaVersion: 1, unknown: 'blocked' } as never,
    });
    await expect(repository().loadForUser(owner.id)).rejects.toBeInstanceOf(
      ValidationRepositoryError,
    );

    await pool?.query('truncate food_entries;');
    await database.db.insert(mealTemplates).values({
      userId: owner.id,
      name: 'Bad template',
      itemCount: 2,
      templateData: { schemaVersion: 1, items: [] },
    });
    await expect(repository().loadForUser(owner.id)).rejects.toBeInstanceOf(
      ValidationRepositoryError,
    );

    await pool?.query('truncate meal_templates;');
    await database.db.insert(nutritionLibraryItems).values({
      userId: owner.id,
      libraryId: 'custom:bad',
      kind: 'custom',
      name: 'Row name',
      snapshot: {
        schemaVersion: 1,
        libraryId: 'custom:bad',
        kind: 'custom',
        name: 'Different snapshot name',
        calories: 1,
        protein: 1,
        carbs: 1,
        fats: 1,
        servingSize: 1,
        servingUnit: 'g',
        quantity: '1',
        source: 'custom',
        savedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        revision: 1,
      },
    });
    await expect(repository().loadForUser(owner.id)).rejects.toBeInstanceOf(
      ValidationRepositoryError,
    );
  });

  it('uses one repeatable-read snapshot across all nutrition tables', async () => {
    if (!pool || !database)
      throw new Error('Test database was not initialized');
    const owner = await insertUser({ email: 'snapshot-nutrition@example.com' });

    let blocker: PoolClient | null = await pool.connect();
    await blocker.query('begin;');
    await blocker.query('lock table food_entries in access exclusive mode;');

    try {
      const firstRead = repository().loadForUser(owner.id);
      await waitForBlockedFoodRead();
      await database.db.insert(nutritionTargets).values({
        userId: owner.id,
        effectiveFrom: new Date('2026-08-05T00:00:00.000Z'),
        calories: 2200,
        proteinGrams: 150,
        carbsGrams: 250,
        fatGrams: 70,
      });
      await blocker.query('commit;');
      blocker.release();
      blocker = null;

      const firstRecords = await firstRead;
      expect(firstRecords?.nutritionTargets).toHaveLength(0);
      const secondRecords = await repository().loadForUser(owner.id);
      expect(secondRecords?.nutritionTargets).toHaveLength(1);
    } finally {
      await releaseLock(blocker);
    }
  });
});
