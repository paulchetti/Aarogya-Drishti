import { createRequire } from 'node:module';
import { afterEach, expect, it, vi } from 'vitest';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

const pg = vi.hoisted(() => ({query:vi.fn()}));
vi.mock('pg', () => ({Pool:class {
  on() {}
  query = pg.query;
  async connect() { return {query:pg.query, release() {}}; }
}}));
vi.mock('../../server/supabaseConnection.js', () => ({
  databaseOptions:()=>({}), databaseUrl:()=>'synthetic',
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.resetModules();
  pg.query.mockReset();
});

for (const chunked of [false,true]) {
  for (const scenario of ['lost reply','unavailable probe','newer writer',...(chunked ? [] : ['lost autocommit'])]) {
    it(`${chunked ? 'chunked' : 'regular'} commit handles ${scenario}`, async () => {
      vi.useFakeTimers();
      vi.stubEnv('CARE_CHUNKED_SNAPSHOTS',chunked ? '1' : '0');
      vi.spyOn(console,'error').mockImplementation(()=>{});
      const api = await import('../../server/supabasePersistence.js');
      const sqlite = new DatabaseSync(':memory:');
      sqlite.exec(`CREATE TABLE patients(id TEXT PRIMARY KEY);
        CREATE TABLE employees(id TEXT PRIMARY KEY);
        CREATE TABLE media_files(id TEXT,filename TEXT,mime_type TEXT,file_path TEXT,
          patient_id TEXT,uploaded_by TEXT,created_at TEXT);`);
      let root = {version:'v0', state:{patients:[],employees:[]}};
      let pending, locked, commits=0, probes=0, inserts=0;
      const disconnect = () => { throw Object.assign(Error('reply lost'),{code:'ECONNRESET'}); };
      pg.query.mockImplementation(async (sql, args) => {
        if (sql.startsWith('CREATE TABLE')) return {};
        if (sql.startsWith('SELECT snapshot_key,state')) {
          return {rows:[{...root,snapshot_key:'primary',updated_at:new Date()}]};
        }
        if (sql.includes('AS marker')) {
          if (++probes === 1 && scenario === 'unavailable probe') disconnect();
          return {rows:[{version:root.version,marker:root.state._writeId}]};
        }
        if (sql.startsWith('SELECT updated_at')) {
          locked = root.version;
          return {rows:[{version:locked}]};
        }
        if (sql.startsWith('SELECT snapshot_key ')) return {rows:[]};
        if (sql.includes('to_jsonb($2::text)') || sql.startsWith('DELETE FROM')) return {};
        if (sql.includes('VALUES ($1,$3::jsonb)')) { inserts++; return {}; }
        if (sql.includes('AS verified')) return {rows:[{verified:2}]};
        if (sql.startsWith('UPDATE public.app_state_snapshots')) {
          if ((chunked ? locked : args[1]) !== root.version) return {rows:[]};
          pending = {version:'v'+(commits+1),state:JSON.parse(args[0])};
          if (scenario === 'lost autocommit') {
            root = pending;
            if (++commits === 1) disconnect();
          } else if (!chunked && commits > 0) root = pending;
          return {rows:[{version:pending.version}]};
        }
        if (sql === 'BEGIN' || sql === 'ROLLBACK') return {};
        if (sql === 'COMMIT') {
          root = pending;
          if (++commits === 1) {
            if (scenario === 'newer writer') root = {version:'newer',state:{_writeId:'other'}};
            disconnect();
          }
          return {};
        }
        throw Error('Unexpected SQL');
      });
      try {
        await api.initializeSupabasePersistence(sqlite);
        const db = api.createPersistenceAwareDb(sqlite);
        if (scenario === 'lost autocommit') db.exec("INSERT INTO patients VALUES('p')");
        else api.commitPhotoBatch(db,[{photo:{id:'test',mimeType:'image/png',patientId:'p',sha:'test'},
          filename:'test.png',uploadedBy:'synthetic'}],()=>db.exec("INSERT INTO patients VALUES('p')"));
        const flush = () => api.flushSupabasePersistence(sqlite);
        if (scenario.startsWith('lost')) await flush();
        else await expect(flush()).rejects.toThrow('not confirmed');
        db.exec("INSERT INTO patients VALUES('next')");
        if (scenario === 'newer writer') {
          await expect(flush()).rejects.toThrow('not confirmed');
          expect(root.version).toBe('newer');
          expect(api.getSupabasePersistenceStatus().pending).toBe(true);
        } else {
          await flush();
          expect(root.version).toBe('v2');
          expect(chunked ? root.state.tables.patients.count : root.state.patients.length).toBe(2);
          expect(api.getSupabasePersistenceStatus().pending).toBe(false);
        }
        expect(inserts).toBe(scenario === 'lost autocommit' ? 0 : 1);
        expect(probes).toBeGreaterThan(0);
      } finally { sqlite.close(); }
    });
  }
}
