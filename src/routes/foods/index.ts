import type { FastifyInstance } from 'fastify';

import { createFoodService } from '../../services/foods/index.js';
import {
  foodBarcodeParamsSchema,
  foodIdParamsSchema,
  foodItemSchema,
  foodSearchQuerySchema,
  foodSearchResponseSchema,
} from './schemas.js';

export const registerFoodRoutes = (app: FastifyInstance): void => {
  app.get('/foods/search', async (request) => {
    const query = foodSearchQuerySchema.parse(request.query);
    const service = createFoodService(request.server.config);
    return foodSearchResponseSchema.parse({ foods: await service.search(query.q) });
  });

  app.get('/foods/barcode/:barcode', async (request) => {
    const params = foodBarcodeParamsSchema.parse(request.params);
    const service = createFoodService(request.server.config);
    return foodItemSchema.parse(await service.getByBarcode(params.barcode));
  });

  app.get('/foods/:id', async (request) => {
    const params = foodIdParamsSchema.parse(request.params);
    const service = createFoodService(request.server.config);
    return foodItemSchema.parse(await service.getById(params.id));
  });
};
