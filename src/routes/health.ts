import type { FastifyInstance } from 'fastify';

export type HealthResponse = {
  status: 'ok';
  uptime: number;
  version: string;
  timestamp: string;
};

export const registerHealthRoutes = (
  app: FastifyInstance,
  version: string,
): void => {
  app.get('/health', async (): Promise<HealthResponse> => ({
    status: 'ok',
    uptime: process.uptime(),
    version,
    timestamp: new Date().toISOString(),
  }));
};
