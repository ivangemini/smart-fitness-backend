import type { FoodItem, FoodProvider } from './types.js';

export class FoodRepository {
  constructor(private readonly providers: FoodProvider[]) {}

  async search(query: string): Promise<FoodItem[]> {
    const providerResults = await Promise.allSettled(this.providers.map((provider) => provider.search(query)));
    return providerResults.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
  }

  async getByBarcode(barcode: string): Promise<FoodItem | null> {
    for (const provider of this.providers) {
      const result = await provider.getByBarcode(barcode);
      if (result) {
        return result;
      }
    }

    return null;
  }

  async getById(id: string): Promise<FoodItem | null> {
    for (const provider of this.providers) {
      const result = await provider.getById(id);
      if (result) {
        return result;
      }
    }

    return null;
  }
}
