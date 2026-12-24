import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { decodeSnapshot, persistChunks } from './snapshotChunks.js';
import { hydratePatient } from './patientBlocks.js';
import { databaseOptions, databaseUrl } from './supabaseConnection.js';
import { preparePhoto, insertPhotos, readPhoto } from './databasePhotos.js';

// The application continues to use its established synchronous SQLite API. This
// bridge stores a complete, transactionally consistent snapshot in Supabase
// Postgres after mutations and restores it before the HTTP server accepts traffic.
// It means a Render restart can safely recreate the working SQLite database.
let pool = null;
let enabled = false;
let syncTimer = null;
let syncInFlight = null;
let retryTimer = null;
let failures = 0;
let lastError = null;
let lastSyncedAt = null;
let useChunks = process.env.CARE_CHUNKED_SNAPSHOTS === '1';
let version = null;
let changed = 0;
let committed = 0;
const pendingPhotos = new Map();

export async function stageDatabasePhoto(db, input, batch) {
  if (!enabled || !pool) throw Object.assign(Error('Database unavailable'), {code:'PHOTO_UNAVAILABLE'});
  let photo;
  try { photo = await preparePhoto(input); }
  catch { throw Object.assign(Error('Invalid photo'), {code:'INVALID_PHOTO'}); }
  const entry = {photo,filename:input.filename,uploadedBy:input.uploadedBy};
  if (batch) batch.push(entry);
  else commitPhotoBatch(db,[entry],()=>{});
}

// No metadata or pending bytes escape an invalid, conflicting or replayed submission.
export function commitPhotoBatch(db, batch, saveRecord) {
  if (!batch.length) return saveRecord();
  db.exec('SAVEPOINT db_photo_batch');
  try {
    const add = db.prepare(`INSERT INTO media_files (id,filename,mime_type,file_path,patient_id,uploaded_by,created_at)
      VALUES(?,?,?,?,?,?,?)`);
    for (const {photo,filename,uploadedBy} of batch) {
      add.run(photo.id,filename,photo.mimeType,'database://' + photo.id + '/' + photo.sha,
        photo.patientId,uploadedBy,new Date().toISOString());
    }
    saveRecord();
    db.exec('RELEASE db_photo_batch');
  } catch (err) {
    db.exec('ROLLBACK TO db_photo_batch; RELEASE db_photo_batch');
    throw err;
  }
  for (const {photo} of batch) pendingPhotos.set(photo.id,photo);
}

export async function readDatabasePhoto(row) {
  if (!enabled || !pool || pendingPhotos.has(row.id)) throw Error('Photo not committed');
  return readPhoto(pool,row);
}

function configured() {
  return Boolean(databaseUrl());
}

function tableNames(sqlite) {
  return sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((row) => row.name)
    .filter((name) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name));
}

function snapshot(sqlite) {
  return Object.fromEntries(tableNames(sqlite).map((table) => [table, sqlite.prepare(`SELECT * FROM ${table}`).all()]));
}

// Retain the exact batch until a reconnect can distinguish a lost acknowledgement
// from a rollback. Never adopt another writer's version as our CAS baseline.
let uncertainWrite = null;
async function reconcileWrite() {
  const attempt = uncertainWrite;
  const { rows } = await pool.query(
    "SELECT updated_at::text AS version, state->>'_writeId' AS marker FROM public.app_state_snapshots WHERE snapshot_key='primary' FOR UPDATE");
  const root = rows[0];
  uncertainWrite = null;
  if (!root?.version || root.marker !== attempt.id) return false;
  version = root.version;
  for (const photo of attempt.photos) pendingPhotos.delete(photo.id);
  return true;
}

async function writeSnapshot(state, photos, initial, id) {
  if (useChunks) return persistChunks(pool, state, version, client => insertPhotos(client,photos), id);
  state._writeId = id;
  // A retiring instance must never replace a newer deployment's snapshot.
  const client = photos.length ? await pool.connect() : pool;
  try {
    if (photos.length) await client.query('BEGIN');
    const result = await client.query(initial
    ? "INSERT INTO public.app_state_snapshots (snapshot_key,state) VALUES ('primary',$1::jsonb) RETURNING updated_at::text AS version"
    : "UPDATE public.app_state_snapshots SET state=$1::jsonb,updated_at=clock_timestamp() WHERE snapshot_key='primary' AND updated_at=$2::timestamptz RETURNING updated_at::text AS version",
    initial ? [JSON.stringify(state)] : [JSON.stringify(state), version]);
    if (!result.rows[0]?.version) throw Error('Snapshot changed on another server');
    if (photos.length) {
      await insertPhotos(client,photos);
      await client.query('COMMIT');
    }
    return result.rows[0].version;
  } catch (error) {
    if (photos.length) await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { if (photos.length) client.release(); }
}

async function storeSnapshot(sqlite, initial = false) {
  if (!pool || !enabled) return;
  try {
    // A prior verification may itself have lost connectivity. Clear only its
    // confirmed photos and take a fresh snapshot including later edits.
    if (uncertainWrite) await reconcileWrite();
    const state = snapshot(sqlite);
    const photos = [...pendingPhotos.values()];
    const id = randomUUID();
    try {
      version = await writeSnapshot(state, photos, initial, id);
      for (const photo of photos) pendingPhotos.delete(photo.id);
    } catch (error) {
      uncertainWrite = { id, photos };
      if (!await reconcileWrite()) throw error;
    }
    lastSyncedAt = new Date().toISOString();
    lastError = null;
    failures = 0;
    clearTimeout(retryTimer);
    retryTimer = null;
  } catch (error) {
    lastError = 'Snapshot write failed';
    console.error('[Supabase] Snapshot sync failed:', error.code || 'database error');
    if (initial) throw error;
    // Retry a transient outage even when no further clinical edits arrive.
    if (!retryTimer && failures < 5 && /^(08|53|57P0|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN)/.test(error.code || '')) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        scheduleSync(sqlite);
      }, 2000 * 2 ** failures++);
      retryTimer.unref?.();
    }
    throw new Error('Persistent save not confirmed');
  }
}

function queueSync(sqlite) {
  if (!enabled) return;
  changed++;
  scheduleSync(sqlite);
}

function scheduleSync(sqlite) {
  if (!enabled || syncTimer) return;
  syncTimer = setTimeout(() => {
    syncTimer = null;
    flushSupabasePersistence(sqlite).catch(() => {
      // storeSnapshot already recorded the failure and scheduled bounded retries.
    });
  }, 350);
}

export function createPersistenceAwareDb(sqlite) {
  return new Proxy(sqlite, {
    get(target, property, receiver) {
      if (property === 'prepare') {
        return (sql) => {
          const statement = target.prepare(sql);
          return new Proxy(statement, {
            get(stmt, statementProperty, statementReceiver) {
              const value = Reflect.get(stmt, statementProperty, statementReceiver);
              if (statementProperty === 'run' && typeof value === 'function') {
                return (...args) => {
                  const result = value.apply(stmt, args);
                  queueSync(target);
                  return result;
                };
              }
              return typeof value === 'function' ? value.bind(stmt) : value;
            },
          });
        };
      }
      if (property === 'exec') {
        return (sql) => {
          const result = target.exec(sql);
          // SELECT-only exec calls are not used by this server. Scheduling after
          // all exec calls also covers SQLite transactions and schema migrations.
          queueSync(target);
          return result;
        };
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

export function restoreSnapshot(sqlite, state) {
  if (!Array.isArray(state?.employees) || !Array.isArray(state?.patients)) {
    throw Error('Incomplete primary snapshot. Local database preserved.');
  }
  const tables = tableNames(sqlite);
  sqlite.exec('PRAGMA foreign_keys = OFF; BEGIN;');
  try {
    for (const table of tables) {
      if (!Object.hasOwn(state, table)) continue;
      const rows = state[table];
      if (!Array.isArray(rows)) throw Error('Invalid snapshot table');
      sqlite.exec(`DELETE FROM ${table}`);
      if (!rows.length) continue;
      const columns = Object.keys(rows[0]);
      if (!columns.every((column) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(column))) throw Error('Invalid snapshot column');
      const insert = sqlite.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`);
      for (const row of rows) insert.run(...columns.map((column) => row[column] ?? null));
    }
    if (tables.includes('patient_blocks')) {
      for (const row of state.patients) {
        if (!row.data_json?.includes('"_careBlocks"')) continue;
        if (!state.patient_blocks || !hydratePatient(sqlite,row)) throw Error('Incomplete patient history');
      }
    }
    if (sqlite.prepare('PRAGMA foreign_key_check').get()) throw Error('Invalid snapshot relationships');
    sqlite.exec('COMMIT; PRAGMA foreign_keys = ON;');
    return true;
  } catch (error) {
    try { sqlite.exec('ROLLBACK; PRAGMA foreign_keys = ON;'); } catch { /* best effort */ }
    throw error;
  }
}

export async function initializeSupabasePersistence(sqlite) {
  if (!configured()) {
    console.warn('[Supabase] SUPABASE_DB_URL is not set; using local SQLite only.');
    return { enabled: false, restored: false };
  }
  pool = new Pool(databaseOptions());
  pool.on('error', () => { lastError = 'Database connection interrupted'; });
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS public.app_state_snapshots (
      snapshot_key TEXT PRIMARY KEY,
      state JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE public.app_state_snapshots ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.app_state_snapshots FROM PUBLIC, anon, authenticated;`);
    const { rows } = await pool.query("SELECT snapshot_key,state,updated_at,updated_at::text AS version FROM public.app_state_snapshots WHERE snapshot_key = 'primary' OR snapshot_key LIKE 'care:%'");
    const root = rows.find(row => row.snapshot_key === 'primary');
    if (!root && rows.length) throw Error('Snapshot manifest missing');
    version = root?.version ?? null;
    if (root?.state?.format === 'care-chunks-v1') useChunks = true;
    enabled = true;
    const restored = root ? restoreSnapshot(sqlite, decodeSnapshot(root.state, new Map(rows.map(r => [r.snapshot_key,r.state])))) : false;
    if (!restored) await storeSnapshot(sqlite, true);
    else lastSyncedAt = root.updated_at.toISOString();
    console.log(`[Supabase] Persistent state ${restored ? 'restored' : 'initialized'}.`);
    return { enabled: true, restored };
  } catch (error) {
    lastError = error.message;
    enabled = false;
    await pool.end().catch(() => {});
    pool = null;
    throw new Error(`Supabase persistence could not start: ${error.message}`);
  }
}

export async function flushSupabasePersistence(sqlite) {
  if (!enabled) return;
  const target = changed;
  while (committed < target) {
    if (!syncInFlight) {
      clearTimeout(syncTimer);
      syncTimer = null;
      const captured = changed;
      syncInFlight = storeSnapshot(sqlite)
        .then(() => { committed = captured; })
        .finally(() => { syncInFlight = null; });
    }
    await syncInFlight;
  }
}

// Only acknowledge a mutation after the snapshot containing it commits.
export function confirmPersistentWrites(sqlite) {
  return (req, res, next) => {
    if (!enabled || ['GET', 'OPTIONS', 'HEAD'].includes(req.method)) return next();
    const respond = res.json.bind(res);
    res.json = body => {
      // A retried submission may find the same row in SQLite even though the
      // previous commit failed. Do not acknowledge it until it is durable.
      if (res.statusCode >= 400 || committed === changed) return respond(body);
      return flushSupabasePersistence(sqlite).then(() => respond(body), () => {
        res.status(503);
        return respond({
          success: false, code: 'SAVE_UNCONFIRMED',
          message: 'The server could not confirm storage. Check sync status before submitting again.',
        });
      });
    };
    next();
  };
}

export function getSupabasePersistenceStatus() {
  return { enabled, lastSyncedAt, lastError, pending: changed !== committed, chunked: useChunks };
}

const baselineKey = 'archive:ASR/baseline-v1';

// Read only counts and the creation date. Never return an archived credential or file.
async function baselineStatus() {
  const {rows} = await pool.query(
    `SELECT updated_at AS "createdAt", jsonb_array_length(state->'patients') AS patients,
       jsonb_array_length(state->'media_files') AS media,
       jsonb_typeof(state->'employees')='array' AND state->'sessions'='[]'::jsonb
         AND state->'otp_challenges'='[]'::jsonb AS valid
     FROM public.app_state_snapshots WHERE snapshot_key=$1`, [baselineKey]);
  if (!rows.length) return null;
  const {createdAt,patients,media,valid} = rows[0];
  if (!valid || !Number.isInteger(patients) || !Number.isInteger(media)) throw Error('Invalid ASR baseline');
  return {createdAt,patients,media};
}

export async function getAsrStatus(sqlite) {
  if (!enabled || !pool || changed !== committed || lastError) return null;
  const start = committed;
  const baseline = await baselineStatus();
  const ids = sqlite.prepare("SELECT id FROM media_files WHERE file_path LIKE 'database://%'").all().map(r=>r.id);
  const legacyReferences = sqlite.prepare("SELECT count(*) n FROM media_files WHERE file_path NOT LIKE 'database://%'").get().n;
  // Count pairs by key only. Reads verify bytes separately with the original digest.
  const pairedPhotos = ids.length ? (await pool.query(
    `SELECT count(*)::int AS pairs FROM unnest($1::text[]) AS files(id)
     JOIN public.app_state_snapshots p ON p.snapshot_key='media:' || files.id
     JOIN public.app_state_snapshots a ON a.snapshot_key='archive:ASR/media/' || files.id`, [ids])).rows[0].pairs : 0;
  if (start !== changed || lastError) return null;
  return {baseline, databasePhotos:ids.length, legacyReferences, pairedPhotos};
}

// ASR is a logical folder inside the same project. Never replace its first recovery point.
export async function ensureAsrBaseline(sqlite) {
  await flushSupabasePersistence(sqlite);
  const existing = await baselineStatus();
  if (existing) {
    console.log('[ASR] Database photos enabled. Baseline preserved; patients=' + existing.patients + ', media references=' + existing.media);
    return;
  }
  const state = snapshot(sqlite);
  state.sessions = [];
  state.otp_challenges = [];
  const payload = JSON.stringify(state);
  const inserted = await pool.query(
    `INSERT INTO public.app_state_snapshots(snapshot_key,state)
     SELECT $1,$2::jsonb FROM public.app_state_snapshots WHERE snapshot_key='primary' AND updated_at=$3::timestamptz
     ON CONFLICT (snapshot_key) DO NOTHING`, [baselineKey,payload,version]);
  const check = await pool.query(
    `SELECT state=$2::jsonb AS identical, jsonb_array_length(state->'patients') AS patients,
      jsonb_array_length(state->'media_files') AS media
     FROM public.app_state_snapshots WHERE snapshot_key=$1 AND state->'sessions'='[]'::jsonb
       AND state->'otp_challenges'='[]'::jsonb`, [baselineKey,payload]);
  const saved = check.rows[0];
  if (!saved || (inserted.rowCount && !saved.identical) || !await baselineStatus()) throw Error('ASR verification failed');
  console.log('[ASR] Database photos enabled. Baseline ' + (inserted.rowCount ? 'created and verified' : 'preserved') +
    '; patients=' + saved.patients + ', media references=' + saved.media);
}

// Independent of the rolling primary and its chunks. External media are referenced.
export async function createRecoveryPoint(sqlite) {
  if (!enabled) throw Error('Persistent storage is not configured');
  await flushSupabasePersistence(sqlite);
  const state = snapshot(sqlite);
  state.sessions = [];
  state.otp_challenges = [];
  const fileName = 'archive:ASR/points/' + randomUUID();
  const payload = JSON.stringify(state);
  const { rows } = await pool.query(
    `INSERT INTO public.app_state_snapshots (snapshot_key, state)
     SELECT $1, $2::jsonb FROM public.app_state_snapshots
     WHERE snapshot_key='primary' AND updated_at=$3::timestamptz
     RETURNING updated_at`,
    [fileName, payload, version],
  );
  if (!rows.length) throw Error('Snapshot changed before archival');
  return {
    fileName, createdAt: rows[0].updated_at.toISOString(),
    sizeKb: Math.round(Buffer.byteLength(payload) / 102.4) / 10,
    counts: { patients: state.patients.length, employees: state.employees.length },
  };
}
