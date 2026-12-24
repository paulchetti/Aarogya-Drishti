import { Pool } from 'pg';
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
let lastError = null;
let lastSyncedAt = null;
let useChunks = process.env.CARE_CHUNKED_SNAPSHOTS === '1';
let version = null;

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
    else await pool.query(
      `INSERT INTO public.app_state_snapshots (snapshot_key, state, updated_at)
       VALUES ('primary', $1::jsonb, NOW())
       ${initial ? '' : 'ON CONFLICT (snapshot_key) DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()'}`,
      [JSON.stringify(state)],
    );
    lastSyncedAt = new Date().toISOString();
    lastError = null;
  } catch (error) {
    lastError = 'Snapshot write failed';
    console.error('[Supabase] Snapshot sync failed:', error.code || 'database error');
    if (initial) throw error;
  }
}

function queueSync(sqlite) {
  if (!enabled || syncTimer) return;
  syncTimer = setTimeout(() => {
    syncTimer = null;
    if (syncInFlight) {
      queueSync(sqlite);
      return;
    }
    syncInFlight = storeSnapshot(sqlite).finally(() => { syncInFlight = null; });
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
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (syncInFlight) await syncInFlight;
  await storeSnapshot(sqlite);
}

export function getSupabasePersistenceStatus() {
  return { enabled, lastSyncedAt, lastError, chunked: useChunks };
}
