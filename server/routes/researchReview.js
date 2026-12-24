import { createHash, randomUUID } from 'node:crypto';
import express from 'express';
import { requireAuth } from '../authMiddleware.js';
import { DatabaseSync } from 'node:sqlite';
import { db, DB_PATH } from '../db.js';
import { glossary } from '../../knowledge/retrieved/index.js';

const router = express.Router();
const termPath = '/research/term-reviews';
const terms = glossary.map(term => ({
  term,
  version: createHash('sha256').update(JSON.stringify(term)).digest('hex'),
}));

// The main SQLite database may be snapshotted remotely. Keep this file separate.
let reviewDb;
router.use(termPath, requireAuth, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (process.env.LOCAL_FINDINGS !== '1') return res.sendStatus(404);
  if (req.auth.userType !== 'employee' || req.auth.designation !== 'specialist') return res.sendStatus(403);
  reviewDb ??= new DatabaseSync(DB_PATH === ':memory:' ? ':memory:' : DB_PATH + '.term-reviews.db');
  reviewDb.exec(`CREATE TABLE IF NOT EXISTS research_term_reviews (
    reviewer TEXT NOT NULL, id TEXT NOT NULL, version TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('agree','flag')), reviewed TEXT NOT NULL,
    PRIMARY KEY(reviewer,id,version)
  )`);
  next();
});

router.get(termPath, (req, res) => {
  const reviews = reviewDb.prepare(`SELECT id,version,status,reviewed FROM research_term_reviews
    WHERE reviewer=? ORDER BY reviewed DESC`).all(req.auth.user.id);
  res.json({terms, reviews});
});

router.post(termPath, (req, res) => {
  const {id, version, status} = req.body || {};
  if (!['agree','flag'].includes(status) || typeof version !== 'string' ||
      Object.keys(req.body).some(key => !['id','version','status'].includes(key))) return res.sendStatus(400);
  const current = terms.find(entry => entry.term.id === id);
  if (!current) return res.sendStatus(400);
  if (current.version !== version) return res.sendStatus(409);
  const reviewed = new Date().toISOString();
  reviewDb.prepare(`INSERT INTO research_term_reviews (reviewer,id,version,status,reviewed)
    VALUES (?,?,?,?,?) ON CONFLICT(reviewer,id,version) DO UPDATE SET
    status=excluded.status, reviewed=excluded.reviewed`).run(req.auth.user.id,id,version,status,reviewed);
  res.json({id,version,status,reviewed});
});
db.exec(`CREATE TABLE IF NOT EXISTS research_reviews (
  id TEXT PRIMARY KEY, author TEXT NOT NULL, created TEXT NOT NULL,
  snapshot TEXT NOT NULL, decision TEXT, reviewer TEXT, reviewed TEXT
)`);

router.use('/research/reviews', requireAuth, (req, res, next) => {
  if (process.env.RESEARCH_REVIEW !== '1' || process.env.NODE_ENV === 'production') return res.sendStatus(404);
  if (req.auth.userType !== 'employee' || !['anm','phc_officer','specialist'].includes(req.auth.designation)) {
    return res.sendStatus(403);
  }
  res.set('Cache-Control','no-store');
  next();
});

router.post('/research/reviews', async (req, res) => {
  const { evaluateScreening } = await import('../../aarogya-drishti-ai/src/triageEngine.ts');
  const { intake, synthetic } = req.body || {};
  if (synthetic !== true || !intake) return res.sendStatus(400);
  const { site, lesion, habits, openingMm, ulcerDays, neckLump, swallowingDifficulty } = intake;
  const fields = { site, lesion, habits, openingMm, ulcerDays, neckLump, swallowingDifficulty };
  let result;
  try {
    result = evaluateScreening(fields);
  } catch (error) {
    if (error instanceof RangeError) return res.sendStatus(400);
    throw error;
  }
  const id = randomUUID();
  db.prepare('INSERT INTO research_reviews (id,author,created,snapshot) VALUES (?,?,?,?)')
    .run(id, req.auth.user.id, new Date().toISOString(), JSON.stringify({ fields, result }));
  res.status(201).json({ id, result });
});

router.get('/research/reviews', (req, res) => {
  const actor = req.auth.user.id;
  const rows = db.prepare(`SELECT * FROM research_reviews WHERE author = ? OR ? = 1
    ORDER BY (decision IS NULL) DESC, created DESC LIMIT 100`).all(actor, Number(req.auth.designation !== 'anm'));
  res.json({ reviews: rows.map(({ snapshot, author, ...row }) => ({
    ...row, ...JSON.parse(snapshot), canReview: !row.decision && actor !== author && req.auth.designation !== 'anm',
  })) });
});

router.post('/research/reviews/:id', (req, res) => {
  if (req.auth.designation === 'anm') return res.sendStatus(403);
  const decision = req.body?.decision;
  if (!['approved','rejected'].includes(decision)) return res.sendStatus(400);
  const actor = req.auth.user.id;
  const { changes } = db.prepare(`UPDATE research_reviews SET decision=?, reviewer=?, reviewed=?
    WHERE id=? AND decision IS NULL AND author<>?`)
    .run(decision, actor, new Date().toISOString(), req.params.id, actor);
  if (!changes) return res.sendStatus(409);
  res.json({ decision });
});

export default router;
