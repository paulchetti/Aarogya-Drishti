import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { decodeSnapshot, persistChunks } from './snapshotChunks.js';
import { hydratePatient } from './patientBlocks.js';
import { databaseOptions, databaseUrl } from './supabaseConnection.js';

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

async function storeSnapshot(sqlite, initial = false) {
  if (!pool || !enabled) return;
  try {
    const state = snapshot(sqlite);
    if (useChunks) version = await persistChunks(pool, state, version);
    else {
      // A retiring instance must never replace a newer deployment's snapshot.
      const result = await pool.query(initial
        ? "INSERT INTO public.app_state_snapshots (snapshot_key,state) VALUES ('primary',$1::jsonb) RETURNING updated_at::text AS version"
        : "UPDATE public.app_state_snapshots SET state=$1::jsonb,updated_at=clock_timestamp() WHERE snapshot_key='primary' AND updated_at=$2::timestamptz RETURNING updated_at::text AS version",
        initial ? [JSON.stringify(state)] : [JSON.stringify(state), version]);
      if (!result.rows[0]?.version) throw Error('Snapshot changed on another server');
      version = result.rows[0].version;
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

// Independent of the rolling primary and its chunks. External media are referenced.
export async function createRecoveryPoint(sqlite) {
  if (!enabled) throw Error('Persistent storage is not configured');
  await flushSupabasePersistence(sqlite);
  const state = snapshot(sqlite);
  state.sessions = [];
  state.otp_challenges = [];
  const fileName = 'archive:' + randomUUID();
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
