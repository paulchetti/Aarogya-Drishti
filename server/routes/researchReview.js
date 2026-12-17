import { randomUUID } from 'node:crypto';
import express from 'express';
import { requireAuth } from '../authMiddleware.js';
import { db } from '../db.js';

const router = express.Router();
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
