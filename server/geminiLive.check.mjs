// Only a generated checkerboard can be sent. No file or user image input.
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { once } from 'node:events';
import assert from 'node:assert/strict';
function uint(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type, bytes) {
  const body = Buffer.concat([Buffer.from(type), bytes]);
  return Buffer.concat([uint(bytes.length), body, uint(crc32(body))]);
}
const pixels = Buffer.alloc(257 * 256);
for (let y=0;y<256;y++) for (let x=0;x<256;x++)
  pixels[y*257+x+1] = ((x>>5) ^ (y>>5)) & 1 ? 255 : 0;
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
  chunk('IHDR', Buffer.concat([uint(256),uint(256),Buffer.from([8,0,0,0,0])])),
  chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
Object.assign(process.env, { NODE_ENV:'test', DB_PATH:':memory:', UPLOADS_DIR:'/tmp/live-check',
  AUTH_SECRET: randomBytes(32).toString('hex'), AI_PROVIDER:'gemini', GEMINI_API_KEY:readFileSync(0,'utf8').trim() });
assert.ok(process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY_FILE);
const {createApp} = await import('./index.js');
const {issueServerSession} = await import('./authMiddleware.js');
const {db} = await import('./db.js');
const {id} = db.prepare("SELECT id FROM employees WHERE designation='specialist' LIMIT 1").get();
const {token} = issueServerSession({userType:'employee',userId:id,designation:'specialist',viewMode:'specialist'});
const server = createApp().listen(0,'127.0.0.1');
await once(server,'listening');
try {
  const res = await fetch('http://127.0.0.1:'+server.address().port+'/api/ai/analyze',{
    method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({imageBase64:'data:image/png;base64,'+png.toString('base64')})
  });
  const data = await res.json();
  console.log('Gemini checkerboard response',res.status,data.code);
  assert.ok(res.status===422 && data.code==='UNSUITABLE_ORAL_IMAGE');
} finally { server.close(); }
