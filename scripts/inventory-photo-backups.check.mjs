import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cli = fileURLToPath(new URL('./inventory-photo-backups.mjs',import.meta.url));
const run = (...args) => spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});

test('read-only inventory counts exact names once and prints aggregate counts only', t => {
  const dir = mkdtempSync(join(tmpdir(),'synthetic-inventory-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const manifest = join(dir,'manifest.json');
  const backup = join(dir,'synthetic-only');
  const nested = join(backup,'nested');
  mkdirSync(nested,{recursive:true});
  const first = 'MED-1234567890000-1234abcd.jpg';
  const second = 'MED-1234567890001-abcdef01.png';
  const missing = 'MED-1234567890002-abcdef02.webp';
  writeFileSync(manifest,JSON.stringify([first,{filename:first},second,missing]));
  writeFileSync(join(backup,first),'synthetic');
  writeFileSync(join(nested,first),'copy');
  writeFileSync(join(nested,second),'');
  writeFileSync(join(backup,'unmatched.jpg'),'ignored');
  writeFileSync(join(dir,missing),'outside');
  const result = run(manifest,backup,nested);
  assert.equal(result.status,0);
  assert.equal(result.stderr,'');
  assert.deepEqual(JSON.parse(result.stdout),{
    requested:3,matched:1,missing:2,candidates:2,extraCopies:1,empty:1,linksSkipped:0,unreadable:0,
  });
  assert.equal(readFileSync(join(backup,first),'utf8'),'synthetic');
  for (const folder of [undefined,'https://example.invalid','//example.invalid/share']) {
    assert.equal(run(manifest,...(folder ? [folder] : [])).status,1);
  }
  writeFileSync(manifest,JSON.stringify(['../synthetic-only/'+first]));
  const rejected = run(manifest,backup);
  assert.equal(rejected.status,1);
  assert.equal(rejected.stdout,'');
  assert.doesNotMatch(rejected.stderr,/synthetic|MED-|\.jpg/);
});

test('does not follow directory symlinks or Windows junctions', t => {
  const dir = mkdtempSync(join(tmpdir(),'synthetic-links-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const manifest = join(dir,'manifest.json');
  const folder = join(dir,'backup');
  const link = join(folder,'outside');
  mkdirSync(folder);
  const name = 'MED-1234567890000-12345678.png';
  writeFileSync(manifest,JSON.stringify([name]));
  writeFileSync(join(dir,name),'outside');
  symlinkSync(dir,link,process.platform === 'win32' ? 'junction' : 'dir');
  const counts = JSON.parse(run(manifest,folder).stdout);
  assert.equal(counts.linksSkipped,1);
  assert.equal(counts.matched,0);
  assert.equal(run(manifest,link).status,1);
});
