// Usage: node scripts/inventory-photo-backups.mjs manifest.json backup-folder [another-folder ...]
// JSON: ["MED-1700000000000-1234abcd.jpg"] or [{"filename":"MED-1700000000000-1234abcd.jpg"}].
// Use ordinary, locally available folders only. No image bytes are opened.
// Exact-name nonempty files are candidates, not proof of integrity or ownership.
import { lstatSync, opendirSync, readFileSync } from 'node:fs';
import { join, parse, relative, resolve, sep } from 'node:path';

function requireValid(ok) {
  if (!ok) throw new Error('Invalid inventory input');
}

function localPath(input, directory) {
  // Never accept URLs, network shares, device paths, drive roots or symbolic links.
  requireValid(typeof input === 'string' && input.trim() &&
    !/^[\\/]{2}|^[a-z][\w+.-]*:\/\//i.test(input));
  const path = resolve(input);
  const root = parse(path).root;
  requireValid(path !== root && !/^[\\/]{2}/.test(path));
  let current = root;
  let info;
  for (const component of relative(root, path).split(sep)) {
    current = join(current, component);
    info = lstatSync(current);
    requireValid(!info.isSymbolicLink());
  }
  requireValid(directory ? info.isDirectory() : info.isFile() && info.size <= 4 * 1024 * 1024);
  return path;
}

function inventory(manifest, folders) {
  requireValid(folders.length > 0);
  const entries = JSON.parse(readFileSync(localPath(manifest,false),'utf8').replace(/^\uFEFF/,''));
  requireValid(Array.isArray(entries) && entries.length > 0);
  const wanted = new Set();
  for (const row of entries) {
    const filename = typeof row === 'string' ? row : row?.filename;
    requireValid(typeof filename === 'string' && /^MED-\d+-[a-f0-9]{8}\.(?:jpe?g|png|gif|webp)$/i.test(filename));
    wanted.add(filename.toLowerCase());
  }

  const pending = folders.map(folder => localPath(folder,true));
  const visited = new Set();
  const matched = new Set();
  let candidates = 0, empty = 0, linksSkipped = 0, unreadable = 0;
  while (pending.length) {
    const folder = pending.pop();
    try {
      const info = lstatSync(folder, {bigint:true});
      if (!info.isDirectory()) { linksSkipped++; continue; }
      const key = info.dev + ':' + info.ino;
      if (visited.has(key)) continue;
      visited.add(key);
      const dir = opendirSync(folder);
      try {
        for (let item; (item = dir.readSync());) {
          if (item.isSymbolicLink()) { linksSkipped++; continue; }
          const path = join(folder,item.name);
          if (item.isDirectory()) { pending.push(path); continue; }
          const name = item.name.toLowerCase();
          if (!item.isFile() || !wanted.has(name)) continue;
          try {
            const stat = lstatSync(path);
            if (!stat.isFile()) { linksSkipped++; continue; }
            if (stat.size === 0) { empty++; continue; }
            matched.add(name);
            candidates++;
          } catch { unreadable++; }
        }
      } finally { dir.closeSync(); }
    } catch { unreadable++; }
  }
  return {requested:wanted.size, matched:matched.size, missing:wanted.size-matched.size,
    candidates, extraCopies:candidates-matched.size, empty, linksSkipped, unreadable};
}

try {
  const counts = inventory(process.argv[2], process.argv.slice(3));
  console.log(JSON.stringify(counts));
  if (counts.unreadable) process.exitCode = 2;
} catch {
  console.error('Inventory failed. Supply a local JSON manifest and readable local backup folders.');
  process.exitCode = 1;
}
