import { defineConfig } from 'vite';
import { admin, track } from './server/core.js';
import { memory } from './server/memory.js';

/** Runs the real API handlers against in-memory storage during `npm run dev`. */
const localApi = () => ({
  name: 'local-api',
  configureServer(server) {
    const store = memory();
    server.middlewares.use(async (req, res, next) => {
      const h = req.url.startsWith('/api/admin') ? admin : req.url.startsWith('/api/t') ? track : null;
      if (!h) { if (req.url === '/admin') req.url = '/admin.html'; return next(); }
      const chunks = []; for await (const c of req) chunks.push(c);
      const r = await h(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), store, {});
      res.statusCode = r.status; r.headers.forEach((v, k) => res.setHeader(k, v)); res.end(Buffer.from(await r.arrayBuffer()));
    });
  },
});
export default defineConfig({ plugins: [localApi()], build: { rollupOptions: { input: ['index.html', 'admin.html'] } } });
