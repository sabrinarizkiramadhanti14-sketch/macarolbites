import type { IncomingMessage, ServerResponse } from 'http';
import { createExpressApp } from '../server/app.ts';

const app = createExpressApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  // Ensure Express always receives the /api prefix even if a Vercel rewrite trims it
  if (req.url && !req.url.startsWith('/api')) {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
