import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createExpressApp } from './server/app.ts';
import { getStorageMode, loadDatabase } from './server/store.ts';

async function startServer() {
  const app = createExpressApp();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  // Ensure initial seed exists only in local preview mode (never eager-probe PostgreSQL)
  if (getStorageMode() === 'local') {
    await loadDatabase();
  }

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build tidak ditemukan.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`MacarolbitesKU berjalan pada port ${port} (mode: ${getStorageMode()})`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
