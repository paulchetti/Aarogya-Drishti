import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { db, sqlite, DB_PATH, mirrorCitizenAvatarsToPatientRecords } from './db.js';
import { getSupabasePersistenceStatus, initializeSupabasePersistence, flushSupabasePersistence } from './supabasePersistence.js';
import authRoutes from './routes/authRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import clinicalRoutes from './routes/clinicalRoutes.js';
import mediaAndAiRoutes from './routes/mediaAndAiRoutes.js';
import experimentalModelRoutes from './routes/experimentalModelRoutes.js';
import researchReview from './routes/researchReview.js';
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

const RATE_BUCKETS = new Map();

function createRateLimiter({ windowMs = 60_000, max = 60, keyPrefix = 'api' } = {}) {
  return (req, res, next) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    let entry = RATE_BUCKETS.get(key);
    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
    }
    entry.count += 1;
    RATE_BUCKETS.set(key, entry);
    if (RATE_BUCKETS.size > 2000) {
      for (const [k, v] of RATE_BUCKETS.entries()) {
        if (now > v.resetAt) RATE_BUCKETS.delete(k);
      }
    }
    if (entry.count > max) {
      return res.status(429).json({
        success: false,
        message: 'Too many requests. Please wait a minute and retry.',
      });
    }
    return next();
  };
}

function isOriginAllowed(origin) {
  if (!origin) return true;
  const configured = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (configured.includes(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return true;
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname.endsWith('.netlify.app') ||
        parsed.hostname.endsWith('.onrender.com') ||
        parsed.hostname.endsWith('.vercel.app'))
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function createApp() {
  const app = express();

  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // Tightened CORS allowlist & security headers
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isOriginAllowed(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-demo-mode');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    if (req.method === 'OPTIONS') {
      if (origin && !isOriginAllowed(origin)) {
        return res.status(403).end();
      }
      return res.sendStatus(204);
    }
    return next();
  });

  const authRateLimit = createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: 'auth' });
  const aiRateLimit = createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: 'ai' });
  app.use('/api/auth/login', authRateLimit);
  app.use('/api/auth/forgot-password', authRateLimit);
  app.use('/api/auth/citizen', authRateLimit);
  app.use('/api/ai', aiRateLimit);
  app.use('/api/research/oral-model', createRateLimiter({ windowMs: 60_000, max: 20, keyPrefix: 'research-model' }));

  app.get('/api/health', (req, res) => {
    try {
      const empCnt = db.prepare('SELECT COUNT(*) AS cnt FROM employees').get().cnt;
      const ptCnt = db.prepare('SELECT COUNT(*) AS cnt FROM patients').get().cnt;
      return res.json({
        ok: true,
        service: 'aarogya-drishti-api',
        revision: process.env.RENDER_GIT_COMMIT?.slice(0, 8) || null,
        dbEngine: getSupabasePersistenceStatus().enabled ? 'SQLite + Supabase persistent backup' : 'node:sqlite',
        persistence: getSupabasePersistenceStatus(),
        employeesCount: empCnt,
        patientsCount: ptCnt,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: 'Database health check failed' });
    }
  });

  app.use('/api', authRoutes);
  app.use('/api', adminRoutes);
  app.use('/api', clinicalRoutes);
  app.use('/api', mediaAndAiRoutes);
  app.use('/api', experimentalModelRoutes);
  app.use('/api', researchReview);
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
    if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      return res.status(400).json({ success: false, message: 'Malformed JSON request payload.' });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ success: false, message: 'Uploaded payload exceeds 25MB size limit.' });
    }
    console.error('[Server Error]', err);
    return res.status(500).json({
      success: false,
      message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err?.message || 'Internal server error',
    });
  });

  return app;
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectExecution) {
  const PORT = parseInt(process.env.PORT || '4000', 10);
  try {
    await initializeSupabasePersistence(sqlite);
    if (mirrorCitizenAvatarsToPatientRecords() > 0) {
      await flushSupabasePersistence(sqlite);
    }
    const app = createApp();
    const host = process.env.API_LOOPBACK_ONLY === '1' ? '127.0.0.1' : '0.0.0.0';
    const server = app.listen(PORT, host, () => {
      console.log(`[Aarogya Drishti API] Listening on http://${host}:${PORT} (DB: ${DB_PATH})`);
    });
    const shutdown = async () => {
      await flushSupabasePersistence(sqlite);
      server.close(() => process.exit(0));
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
  } catch (error) {
    console.error('[Server] Refusing to start without configured Supabase persistence:', error.message);
    process.exit(1);
  }
}

