import { AppError } from '../../lib/errors.js';
import { createFatSecretProvider } from './fatsecret-provider.js';
import { FoodRepository } from './food-repository.js';
import { LocalFoodProvider } from './local-food-provider.js';
import type { FoodItem, FoodProvider } from './types.js';

export type FoodServiceConfig = {
  FATSECRET_CLIENT_ID?: string | undefined;
  FATSECRET_CLIENT_SECRET?: string | undefined;
  FATSECRET_SCOPE?: string | undefined;
  FATSECRET_TOKEN_URL?: string | undefined;
  FATSECRET_API_BASE_URL?: string | undefined;
};

export class FoodService {
  constructor(private readonly repository: FoodRepository) {}

  async search(query: string): Promise<FoodItem[]> {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) {
      return [];
    }

    return this.repository.search(trimmedQuery);
  }

  async getByBarcode(barcode: string): Promise<FoodItem> {
    const result = await this.repository.getByBarcode(barcode.trim());
    if (!result) {
      throw new AppError(404, 'FOOD_NOT_FOUND', 'Food not found for barcode');
    }

    return result;
  }

  async getById(id: string): Promise<FoodItem> {
    const result = await this.repository.getById(id.trim());
    if (!result) {
      throw new AppError(404, 'FOOD_NOT_FOUND', 'Food not found');
    }

    return result;
  }

  async autocomplete(query: string): Promise<string[]> {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) {
      return [];
    }

    return this.repository.autocomplete(trimmedQuery);
  }
}

export const createFoodService = (config: FoodServiceConfig): FoodService => {
  const providers: FoodProvider[] = [new LocalFoodProvider()];
  const fatSecretProvider = createFatSecretProvider(config);

  if (fatSecretProvider) {
    providers.push(fatSecretProvider);
  }

  return new FoodService(new FoodRepository(providers));
};
