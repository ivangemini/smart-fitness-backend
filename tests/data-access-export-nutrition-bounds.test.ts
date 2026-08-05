import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import {
  DATA_ACCESS_EXPORT_MAX_FOOD_ENTRIES,
  DATA_ACCESS_EXPORT_MAX_MEAL_TEMPLATES,
  DATA_ACCESS_EXPORT_MAX_NUTRITION_LIBRARY_ITEMS,
  DATA_ACCESS_EXPORT_MAX_NUTRITION_TARGETS,
  DataAccessExportNutritionRepository,
} from '../src/repositories/data-access-export-nutrition-repository.js';
import { foodEntries } from '../src/schema/fitness/food-entries.js';
import { mealTemplates } from '../src/schema/fitness/meal-templates.js';
import { nutritionLibraryItems } from '../src/schema/fitness/nutrition-library-items.js';
import { nutritionTargets } from '../src/schema/fitness/nutrition-targets.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_nutrition_bounds_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export nutrition bounds', () => {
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

  const createOwner = async (): Promise<string> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    await database.db.insert(users).values({
      id,
      email: `${id}@example.com`,
      passwordHash: 'hash',
    });
    return id;
  };

  const repository = () => {
    if (!database) throw new Error('Test database was not initialized');
    return new DataAccessExportNutritionRepository(database.db);
  };

  it('fails closed above the food-entry bound', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const userId = await createOwner();
    await database.db.insert(foodEntries).values(
      Array.from(
        { length: DATA_ACCESS_EXPORT_MAX_FOOD_ENTRIES + 1 },
        (_, index) => ({
          userId,
          name: `Food ${index}`,
          source: 'manual' as const,
          consumedAt: new Date(1_780_000_000_000 + index * 1_000),
          mealType: 'snack',
          quantity: 1,
          unit: 'item',
          calories: 1,
          proteinGrams: 0,
          carbsGrams: 0,
          fatGrams: 0,
          entryData: { schemaVersion: 1 as const },
        }),
      ),
    );
    await expect(repository().loadForUser(userId)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: { maxFoodEntries: DATA_ACCESS_EXPORT_MAX_FOOD_ENTRIES },
    });
  });

  it('fails closed above the meal-template bound', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const userId = await createOwner();
    await database.db.insert(mealTemplates).values(
      Array.from(
        { length: DATA_ACCESS_EXPORT_MAX_MEAL_TEMPLATES + 1 },
        (_, index) => ({
          userId,
          name: `Template ${index}`,
          itemCount: 1,
          templateData: {
            schemaVersion: 1,
            items: [
              {
                id: randomUUID(),
                name: 'Item',
                date: '2026-08-01',
                mealType: 'breakfast',
                calories: 1,
                protein: 0,
                carbs: 0,
                fats: 0,
                source: 'manual',
                createdAt: '2026-08-01T00:00:00.000Z',
              },
            ],
          },
        }),
      ),
    );
    await expect(repository().loadForUser(userId)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: { maxMealTemplates: DATA_ACCESS_EXPORT_MAX_MEAL_TEMPLATES },
    });
  });

  it('fails closed above the nutrition-target bound', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const userId = await createOwner();
    await database.db.insert(nutritionTargets).values(
      Array.from(
        { length: DATA_ACCESS_EXPORT_MAX_NUTRITION_TARGETS + 1 },
        (_, index) => ({
          userId,
          effectiveFrom: new Date(1_780_000_000_000 + index * 1_000),
          calories: 2_000,
          proteinGrams: 150,
          carbsGrams: 200,
          fatGrams: 70,
        }),
      ),
    );
    await expect(repository().loadForUser(userId)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: {
        maxNutritionTargets: DATA_ACCESS_EXPORT_MAX_NUTRITION_TARGETS,
      },
    });
  });

  it('fails closed above the nutrition-library bound', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const userId = await createOwner();
    await database.db.insert(nutritionLibraryItems).values(
      Array.from(
        { length: DATA_ACCESS_EXPORT_MAX_NUTRITION_LIBRARY_ITEMS + 1 },
        (_, index) => {
          const libraryId = `custom:${index}`;
          const timestamp = new Date(
            1_780_000_000_000 + index * 1_000,
          ).toISOString();
          return {
            userId,
            libraryId,
            kind: 'custom',
            name: `Library ${index}`,
            snapshot: {
              schemaVersion: 1,
              libraryId,
              kind: 'custom',
              name: `Library ${index}`,
              calories: 1,
              protein: 0,
              carbs: 0,
              fats: 0,
              servingSize: 1,
              servingUnit: 'g',
              quantity: '1',
              source: 'custom',
              savedAt: timestamp,
              updatedAt: timestamp,
              revision: 1,
            },
          };
        },
      ),
    );
    await expect(repository().loadForUser(userId)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: {
        maxNutritionLibraryItems:
          DATA_ACCESS_EXPORT_MAX_NUTRITION_LIBRARY_ITEMS,
      },
    });
  });
});
