// Disposable storage rehearsal. No mounts, published ports, .env, or live endpoints.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const tag = 'ad-qa-' + randomBytes(8).toString('hex');
const password = randomBytes(24).toString('hex');
const env = { ...process.env, POSTGRES_PASSWORD:password };
function docker(args, capture=false) {
  return execFileSync('docker',args,{cwd,env,encoding:'utf8',timeout:600000,
    stdio:['ignore',capture?'pipe':'inherit','inherit']})?.trim();
}
let pg, built=false;
try {
  docker(['build','--quiet','-t',tag,'.']);
  built=true;
  docker(['run','--rm','--network','none',tag,'node','server/release.check.mjs']);
  pg=docker(['run','-d','--network','none','--name',tag,'--tmpfs','/var/lib/postgresql/data',
    '-e','POSTGRES_PASSWORD','postgres:15','sh','-ec',`
      openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost -addext subjectAltName=IP:127.0.0.1 -keyout /tmp/test.key -out /tmp/test.crt 2>/dev/null
      chown postgres /tmp/test.key
      chmod 600 /tmp/test.key
      exec docker-entrypoint.sh postgres -c ssl=on -c ssl_key_file=/tmp/test.key -c ssl_cert_file=/tmp/test.crt -c listen_addresses=127.0.0.1
    `],true);
  if (!/^[a-f0-9]{64}$/.test(pg)) throw Error('Invalid disposable container ID');
  for(let attempt=0; ; attempt++){
    if(attempt>=60)throw Error('Disposable PostgreSQL failed to start');
    if(docker(['exec',pg,'sh','-c','pg_isready -q -h 127.0.0.1 -U postgres && echo ready || true'],true)==='ready')break;
    await pause(500);
  }
  for(const sql of ['CREATE ROLE anon','CREATE ROLE authenticated','CREATE DATABASE ad_restore_qa',
    'CREATE DATABASE ad_chunk_qa','CREATE DATABASE ad_api_qa']){
    docker(['exec',pg,'psql','-v','ON_ERROR_STOP=1','-U','postgres','-c',sql],true);
  }
  env.SUPABASE_DB_CA=docker(['exec',pg,'cat','/tmp/test.crt'],true).replaceAll('\n','\\n');
  for(const name of ['restore','chunk','api']){
    console.log('Running isolated storage profile',name);
    env.SUPABASE_DB_URL='postgresql://postgres:'+password+'@127.0.0.1:5432/ad_'+name+'_qa';
    docker(['run','--rm','--network','container:'+pg,'-e','SUPABASE_DB_URL','-e','SUPABASE_DB_CA',
      '-e','NODE_ENV=test','-e','CARE_CHUNKED_SNAPSHOTS='+(name==='chunk'?'1':'0'),
      tag,'node',name==='api'?'server/storageRehearsal.check.mjs':'server/backupRecovery.check.mjs']);
  }
  console.log('PASS lower environment only. Live storage and historical originals are separate checks.');
} finally {
  if (/^[a-f0-9]{64}$/.test(pg)) docker(['rm','-f','-v',pg],true);
  if (built) docker(['image','rm',tag],true);
}
