import type { FastifyInstance } from 'fastify';

import type { AppConfig } from '../../config/env.js';
import { createFoodService } from '../../services/foods/index.js';
import {
  foodAutocompleteQuerySchema,
  foodAutocompleteResponseSchema,
  foodBarcodeParamsSchema,
  foodIdParamsSchema,
  foodItemSchema,
  foodSearchQuerySchema,
  foodSearchResponseSchema,
} from './schemas.js';

export const registerFoodRoutes = (app: FastifyInstance): void => {
  const config = (app as FastifyInstance & { config: AppConfig }).config;

  app.get('/foods/search', async (request) => {
    const query = foodSearchQuerySchema.parse(request.query);
    const service = createFoodService(config);
    return foodSearchResponseSchema.parse({ foods: await service.search(query.q) });
  });

  app.get('/foods/autocomplete', async (request) => {
    const query = foodAutocompleteQuerySchema.parse(request.query);
    const service = createFoodService(config);
    return foodAutocompleteResponseSchema.parse({ suggestions: await service.autocomplete(query.q) });
  });

  app.get('/foods/barcode/:barcode', async (request) => {
    const params = foodBarcodeParamsSchema.parse(request.params);
    const service = createFoodService(config);
    return foodItemSchema.parse(await service.getByBarcode(params.barcode));
  });

  app.get('/foods/:id', async (request) => {
    const params = foodIdParamsSchema.parse(request.params);
    const service = createFoodService(config);
    return foodItemSchema.parse(await service.getById(params.id));
  });
};
