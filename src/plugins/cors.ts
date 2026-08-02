import type { FastifyInstance } from 'fastify';

type CorsOptions = {
  allowlist?: string[];
};

const defaultHeaders = {
  allowMethods: 'GET,POST,PATCH,DELETE,OPTIONS',
  allowHeaders: 'Content-Type, Authorization, X-Requested-With, Accept',
};

const isAllowedOrigin = (origin: string, allowlist: string[]): boolean =>
  allowlist.includes('*') || allowlist.includes(origin);

export const registerCors = (
  app: FastifyInstance,
  options: CorsOptions = {},
): void => {
  const allowlist = options.allowlist ?? [];

  if (allowlist.length === 0) {
    return;
  }

  app.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin;
    if (!origin || !isAllowedOrigin(origin, allowlist)) {
      return;
    }

    reply.header('Access-Control-Allow-Origin', origin);
    reply.header('Access-Control-Allow-Credentials', 'true');
    reply.header('Access-Control-Allow-Methods', defaultHeaders.allowMethods);
    reply.header('Access-Control-Allow-Headers', defaultHeaders.allowHeaders);
    reply.header('Vary', 'Origin');

    if (request.method === 'OPTIONS') {
      reply.code(204).send();
    }
  });
};
