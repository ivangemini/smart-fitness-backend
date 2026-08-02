import { createApp } from './createApp.js';

export const startServer = async (): Promise<void> => {
  const app = createApp();

  try {
    const address = await app.listen({
      host: app.config.HOST,
      port: app.config.PORT,
    });

    app.log.info({ address }, 'server listening');
  } catch (error) {
    app.log.error(error, 'server startup failed');
    process.exitCode = 1;
    await app.close();
  }
};

const isDirectExecution =
  process.argv[1]?.endsWith('server.js') ||
  process.argv[1]?.endsWith('server.ts');

if (isDirectExecution) {
  void startServer();
}
