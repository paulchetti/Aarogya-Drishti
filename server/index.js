import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { db, DB_PATH } from './db.js';
import authRoutes from './routes/authRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import clinicalRoutes from './routes/clinicalRoutes.js';
import mediaAndAiRoutes from './routes/mediaAndAiRoutes.js';
import callRoutes from './routes/callRoutes.js';
import workflowRoutes from './routes/workflowRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

// Load .env locally when present (Node 22.5+ built-in)
try {
  const envPath = path.join(ROOT_DIR, '.env');
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
} catch (err) {
  console.warn('[Server] Optional .env load skipped:', err.message);
}

export function createApp() {
  const app = express();

  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // Clean CORS & security headers for cross-origin dev and reverse-proxied deployment
  app.use((req, res, next) => {
    const origin = req.headers.origin || '*';
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-demo-mode, x-gemini-key');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    return next();
  });

  app.get('/api/health', (req, res) => {
    try {
      const empCnt = db.prepare('SELECT COUNT(*) AS cnt FROM employees').get().cnt;
      const ptCnt = db.prepare('SELECT COUNT(*) AS cnt FROM patients').get().cnt;
      return res.json({
        ok: true,
        service: 'aarogya-drishti-api',
        dbEngine: 'node:sqlite',
        dbPath: path.basename(DB_PATH),
        employeesCount: empCnt,
        patientsCount: ptCnt,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY),
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.use('/api', authRoutes);
  app.use('/api', adminRoutes);
  app.use('/api', clinicalRoutes);
  app.use('/api', mediaAndAiRoutes);
  app.use('/api', callRoutes);
  app.use('/api', workflowRoutes);

  // Explicit 404 JSON for unmatched API endpoints
  app.use('/api', (req, res) => {
    res.status(404).json({ success: false, message: `API endpoint not found: ${req.method} ${req.originalUrl}` });
  });

  // Serve built Vite SPA in production or whenever dist/ is built
  if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    app.use(express.static(DIST_DIR));
    app.use((req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    app.get('/', (req, res) => {
      res.json({
        service: 'Aarogya Drishti Backend API',
        status: 'Running (build frontend with `npm run build` to serve UI from this server)',
        health: '/api/health',
      });
    });
  }

  // Global error safety middleware
  app.use((err, req, res, next) => {
    console.error('[Server Error]', err);
    res.status(500).json({ success: false, message: err.message || 'Internal server error' });
  });

  return app;
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectExecution) {
  const PORT = parseInt(process.env.PORT || '4000', 10);
  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Aarogya Drishti API] Listening on http://0.0.0.0:${PORT} (DB: ${DB_PATH})`);
  });
}

