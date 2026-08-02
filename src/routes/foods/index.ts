import type { FastifyInstance } from 'fastify';

import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { createFoodService } from '../../services/foods/index.js';
import {
  foodAutocompleteQuerySchema,
  foodAutocompleteResponseSchema,
  foodBarcodeParamsSchema,
  foodCustomBarcodeParamsSchema,
  foodCustomBarcodeRequestSchema,
  foodIdParamsSchema,
  foodItemSchema,
  foodSearchQuerySchema,
  foodSearchResponseSchema,
} from './schemas.js';

export const registerFoodRoutes = (app: FastifyInstance): void => {
  const config = (app as FastifyInstance & { config: AppConfig }).config;
  const db = (app as FastifyInstance & { db: Database }).db;
  const foodService = createFoodService(config, db, app.log);

  app.get('/foods/search', async (request) => {
    const query = foodSearchQuerySchema.parse(request.query);
    return foodSearchResponseSchema.parse({
      foods: await foodService.search(query.q),
    });
  });

  app.get('/foods/autocomplete', async (request) => {
    const query = foodAutocompleteQuerySchema.parse(request.query);
    return foodAutocompleteResponseSchema.parse({
      suggestions: await foodService.autocomplete(query.q),
    });
  });

  app.post('/foods/barcode/:barcode/custom', async (request) => {
    const params = foodCustomBarcodeParamsSchema.parse(request.params);
    const body = foodCustomBarcodeRequestSchema.parse(request.body);
    const food = await foodService.saveCustomBarcodeProduct(
      params.barcode,
      body,
    );
    return foodItemSchema.parse(food);
  });

  app.get('/foods/barcode/:barcode', async (request) => {
    const params = foodBarcodeParamsSchema.parse(request.params);
    const food = await foodService.getByBarcode(params.barcode);
    if (!food) {
      throw new AppError(404, 'FOOD_NOT_FOUND', 'Food not found');
    }

    return foodItemSchema.parse(food);
  });

  app.get('/foods/:id', async (request) => {
    const params = foodIdParamsSchema.parse(request.params);
    const food = await foodService.getById(params.id);
    if (!food) {
      throw new AppError(404, 'FOOD_NOT_FOUND', 'Food not found');
    }

    return foodItemSchema.parse(food);
  });
};
