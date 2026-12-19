import { createApp } from './app.js';
import { env } from './config/env.js';
import { db } from './core/db.js';
import { logger } from './core/logger.js';

const server = createApp().listen(env.PORT, () => logger.info(`API listening on :${env.PORT}`));

// Graceful shutdown: finish in-flight requests, then close DB pool.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await db.destroy();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
