import { createHash } from 'node:crypto';

const digest = data => createHash('sha256').update(data).digest('hex');
const format = 'care-chunks-v1';

// Split by table, then byte range. A large embedded document cannot inflate one database row.
export function encodeSnapshot(tables, size = 256 * 1024) {
  if (!Number.isSafeInteger(size) || size <= 0) throw Error('Invalid chunk size');
  const parts = new Map();
  const manifest = { format, tables: {} };
  for (const [name, rows] of Object.entries(tables)) {
    const bytes = Buffer.from(JSON.stringify(rows));
    const keys = [];
    for (let start = 0; start < bytes.length; start += size) {
      const block = bytes.subarray(start, start + size);
      const key = 'care:' + digest(block);
      parts.set(key, block.toString('base64'));
      keys.push(key);
    }
    manifest.tables[name] = { count: rows.length, keys };
  }
  return {manifest, parts};
}

export function decodeSnapshot(manifest, parts) {
  if (manifest?.format !== format) return manifest;
  const tables = Object.create(null);
  for (const [name, {keys, count}] of Object.entries(manifest.tables)) {
    const blocks = keys.map(key => {
      const data = parts.get(key);
      if (typeof data !== 'string') throw Error('Missing snapshot chunk');
      const bytes = Buffer.from(data,'base64');
      if ('care:' + digest(bytes) !== key) throw Error('Damaged snapshot chunk');
      return bytes;
    });
    const rows = JSON.parse(Buffer.concat(blocks).toString('utf8'));
    if (!Array.isArray(rows) || rows.length !== count) throw Error('Incomplete table');
    tables[name] = rows;
  }
  return tables;
}

export async function persistChunks(pool, state, expectedVersion, beforeCommit, writeId) {
  const {manifest, parts} = encodeSnapshot(state);
  if (writeId) manifest._writeId = writeId;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query("SELECT updated_at::text AS version FROM public.app_state_snapshots WHERE snapshot_key='primary' FOR UPDATE");
    if ((current.rows[0]?.version ?? null) !== expectedVersion) throw Error('Snapshot changed on another server');
    const existing = await client.query("SELECT snapshot_key FROM public.app_state_snapshots WHERE snapshot_key LIKE 'care:%'");
    const saved = new Set(existing.rows.map(r => r.snapshot_key));
    for (const [key,data] of parts) {
      if (!saved.has(key)) await client.query(
        'INSERT INTO public.app_state_snapshots(snapshot_key,state) VALUES ($1,to_jsonb($2::text))', [key,data]);
    }
    const result = await client.query(expectedVersion === null
      ? "INSERT INTO public.app_state_snapshots(snapshot_key,state) VALUES ('primary',$1::jsonb) RETURNING updated_at::text AS version"
      : "UPDATE public.app_state_snapshots SET state=$1::jsonb, updated_at=clock_timestamp() WHERE snapshot_key='primary' RETURNING updated_at::text AS version",
      [JSON.stringify(manifest)]);
    await client.query("DELETE FROM public.app_state_snapshots WHERE snapshot_key LIKE 'care:%' AND NOT (snapshot_key = ANY($1::text[]))", [[...parts.keys()]]);
    if (beforeCommit) await beforeCommit(client);
    await client.query('COMMIT');
    return result.rows[0].version;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}
