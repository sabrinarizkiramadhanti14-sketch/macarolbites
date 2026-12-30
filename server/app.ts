import express, { type NextFunction, type Request, type Response } from 'express';
import { createApiRouter } from './routes.ts';

export function createExpressApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Mount API routes
  const apiRouter = createApiRouter();
  app.use('/api', apiRouter);

  // Global error handler for API requests (always return JSON, never HTML stack traces)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const isApi = req.path.startsWith('/api');
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Terjadi kesalahan internal pada server.';

    if (isApi) {
      console.error('[api-error]', req.method, req.path, err);
      const isDbError = message.includes('DATABASE_URL') || message.includes('PostgreSQL');
      res.status(isDbError ? 503 : 500).json({ error: message });
      return;
    }
    next(err);
  });

  return app;
}
