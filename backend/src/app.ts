import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { db } from './core/db.js';
import { logger } from './core/logger.js';
import { authenticate } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { authRouter } from './modules/auth/index.js';
import { modules } from './modules/index.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1); // behind Nginx / load balancer
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(','), credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  if (env.NODE_ENV !== 'test') app.use(pinoHttp({ logger }));

  // Health checks for the load balancer and deploy script (/ready gates scripts/deploy.sh)
  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/ready', async (_req, res) => {
    try {
      await db.raw('select 1');
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'db unavailable' });
    }
  });

  app.use('/api/auth', authRouter);

  // Every module route requires a valid token; each route then checks its own permission.
  const api = express.Router();
  api.use(authenticate);
  for (const m of modules) {
    api.use(m.basePath, m.router);
    m.registerEvents?.();
  }
  // Lets the frontend build its menu from the server's module list.
  api.get('/modules', (_req, res) => res.json({ data: modules.map((m) => m.name) }));
  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
