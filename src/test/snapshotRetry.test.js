import { expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
vi.mock('pg', () => ({
  Pool: class {
    query = query;
    on() {}
  },
}));
vi.mock('../../server/supabaseConnection.js', () => ({
  databaseOptions: () => ({}),
  databaseUrl: () => 'test',
}));

it('retries a disconnected backup without waiting for another edit', async () => {
  vi.useFakeTimers();
  vi.stubEnv('CARE_CHUNKED_SNAPSHOTS', '0');
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const { initializeSupabasePersistence, createPersistenceAwareDb, getSupabasePersistenceStatus } =
      await import('../../server/supabasePersistence.js');
    const sqlite = { prepare: () => ({ all: () => [], run: () => {} }) };
    query.mockResolvedValue({ rows: [{version:'v1'}] })
      .mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
    await initializeSupabasePersistence(sqlite);
    query.mockClear();
    query.mockRejectedValueOnce(Object.assign(new Error(), { code: 'ECONNRESET' }));
    createPersistenceAwareDb(sqlite).prepare('INSERT INTO example VALUES (1)').run();
    await vi.advanceTimersByTimeAsync(350);
    expect(getSupabasePersistenceStatus().lastError).toBe('Snapshot write failed');
    await vi.advanceTimersByTimeAsync(3000);
    expect(query).toHaveBeenCalledTimes(3); // Failed write, acknowledgement probe, retry.
    expect(getSupabasePersistenceStatus().lastError).toBeNull();
    const { confirmPersistentWrites } = await import('../../server/supabasePersistence.js');
    const request = () => {
      const res = { statusCode: 200, status(n) { this.statusCode = n; }, json: data => data };
      confirmPersistentWrites(sqlite)({method:'POST'}, res, () => {});
      return res.json({ success:true });
    };
    createPersistenceAwareDb(sqlite).prepare('INSERT INTO example VALUES (2)').run();
    query.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce({rows:[]})
      .mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce({rows:[]});
    await expect(request()).resolves.toMatchObject({code:'SAVE_UNCONFIRMED'});
    await expect(request()).resolves.toMatchObject({code:'SAVE_UNCONFIRMED'});
    await expect(request()).resolves.toEqual({success:true});
    expect(getSupabasePersistenceStatus().pending).toBe(false);
  } finally {
    log.mockRestore();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  }
});
