// Local smoke test. Run from the project root with Chrome installed, optionally set CHROME_PATH.
// Chat exchange stays in the in-memory test database. Only synthetic identities and devices.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, basename } from 'node:path';
import { build } from 'esbuild';
import { WebSocketServer } from 'ws';
import express from 'express';

Object.assign(process.env, { NODE_ENV: 'test', SYNTHETIC_TRIAL: '1', DB_PATH: ':memory:', UPLOADS_DIR: tmpdir(), AUTH_SECRET: randomUUID() });
for (const key of Object.keys(process.env)) if (key.startsWith('SUPABASE_')) delete process.env[key];
const { createApp } = await import('../server/index.js');
const { issueServerSession } = await import('../server/authMiddleware.js');
const { db, sqlite, DB_PATH } = await import('../server/db.js');
assert.equal(DB_PATH, ':memory:');
const executable = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const audioFirst = process.argv.includes('--audio-first');
assert.ok(existsSync(executable), 'Set CHROME_PATH to the installed Chrome executable.');
const app = express();
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const port = server.address().port;
const origin = 'http://127.0.0.1:' + port;
const channel = '/' + randomUUID();
const ws = new WebSocketServer({ server, path: '/peerjs' });
const clients = new Map();
const browsers = [];
const profiles = [];
let timeout;
try {
  // PeerJS wire-format relay for two local peers. No external PeerServer or STUN/TURN.
  const pending = new Map();
  ws.on('connection', (socket, req) => {
    const id = new URL(req.url, origin).searchParams.get('id');
    if (!id || req.headers.origin !== origin || clients.has(id)) return socket.close();
    clients.set(id, socket);
    socket.send(JSON.stringify({ type: 'OPEN' }));
    for (const message of pending.get(id) || []) socket.send(message);
    pending.delete(id);
    socket.on('message', raw => {
      const packet = JSON.parse(raw);
      if (['OFFER', 'ANSWER', 'CANDIDATE'].includes(packet.type)) {
        const message = JSON.stringify({ ...packet, src: id });
        const recipient = clients.get(packet.dst);
        if (recipient) recipient.send(message);
        else pending.set(packet.dst, [...(pending.get(packet.dst) || []), message]);
      }
    });
    socket.on('close', () => clients.delete(id));
  });
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: 'jsx', contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import Suite from './src/components/clinical/TeleconsultationSuite.jsx';
      import { LanguageProvider } from './src/context/LanguageContext.jsx';
      import { setSessionVerificationStatus, setAuthToken } from './src/services/apiClient.js';
      const { user, token, session } = window.fixture;
      setAuthToken(token);
      setSessionVerificationStatus('verified', user.id);
      const root = createRoot(document.querySelector('main'));
      root.render(<LanguageProvider><Suite prejoinedCall={session} currentUser={user}
        onEndCall={() => { root.unmount(); report({ended:true, stopped:tracks.every(t=>t.readyState==='ended')}); }}
      /></LanguageProvider>);
    ` },
    plugins: [{ name: 'loopback-only', setup(builder) {
      builder.onLoad({ filter: /TeleconsultationSuite\.jsx$/ }, ({ path }) => {
        const source = readFileSync(path, 'utf8');
        const contents = source.replace('new Peer(assignedPeerId, { debug: 1 })',
          "new Peer(assignedPeerId, {host:'127.0.0.1',port:" + port + ",secure:false,config:{iceServers:[]}})");
        assert.notEqual(source, contents, 'Ensure the test always replaces the public PeerJS endpoint');
        return { contents, loader: 'jsx' };
      });
    }}],
    bundle: true, write: false, loader: { '.css': 'empty' }, format: 'esm',
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
  });
  const fixtures = [];
  const results = [];
  const completed = new Promise((resolve, reject) => {
    timeout = setTimeout(() => reject(new Error('Timed out. Local peer count ' + clients.size + ' ' + JSON.stringify(results))), 45000);
    app.post(channel + '/report/:index', express.json(), (req, res) => {
      const i = Number(req.params.index);
      results[i] = { ...results[i], ...req.body };
      res.sendStatus(204);
      if (req.body.error) reject(new Error(req.body.error));
      if ([0, 1].every(index => results[index]?.media && results[index]?.chat)) fixtures[0].end = true;
      if (results[0]?.ended && results[1]?.ended) resolve();
    });
  });
  app.get(channel + '/status', (req, res) => res.json({
    end: !!fixtures[0].end, startVideo: [0, 1].every(index => results[index]?.audioOnly),
  }));
  app.get(channel + '/phone/:index', (req, res) => {
    res.send(`<!doctype html><iframe width="390" height="844" src="${channel}/client/${Number(req.params.index)}"></iframe>`);
  });
  app.get(channel + '/styles', (req, res) => res.type('text/css').send(
    ['src/components/clinical/teleconsultationSuite.css', 'src/styles/mobile.css']
      .map(path => readFileSync(path, 'utf8')).join('\n')
  ));
  app.get(channel + '/bundle', (req, res) => res.type('text/javascript').send(bundle.outputFiles[0].text));
  app.get(channel + '/client/:index', (req, res) => {
    const i = Number(req.params.index);
    if (!fixtures[i]) return res.sendStatus(404);
    res.set('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://127.0.0.1:" + port + "; img-src 'self' data: blob:; media-src 'self' blob:");
    res.send(`<!doctype html><link rel="stylesheet" href="${channel}/styles"><main></main><script>
      window.fixture=${JSON.stringify(fixtures[i])};
      const report = data => fetch('${channel}/report/${i}', {method:'POST', headers:{'content-type':'application/json'},body:JSON.stringify(data)});
      onerror = message => report({error:String(message)});
      onunhandledrejection = e => report({error:String(e.reason)});
      const peers=[], tracks=[];
      const capture=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia=async options=>{
        const stream=await capture(options);
        tracks.push(...stream.getTracks());
        return stream;
      };
      window.RTCPeerConnection=class extends RTCPeerConnection {
        constructor(options){super({...options,iceServers:[]});peers.push(this)}
      };
      let ready=false, sent=false, received=false, micOnly=false, started=false;
      const audioFirst=${audioFirst};
      report({viewport:[innerWidth,innerHeight]});
      const timer=setInterval(async()=>{
        const input=document.querySelector('[aria-label="Call message"]');
        if(!sent && input && !input.disabled) {
          sent=true;
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Synthetic local check ${i}');
          input.dispatchEvent(new Event('input',{bubbles:true}));
          setTimeout(()=>document.querySelector('[aria-label="Send call message"]').click(),50);
        }
        if(!received && document.querySelector('[aria-label="Call messages"]')?.textContent.includes('Synthetic local check ${1-i}')){
          received=true;
          await report({chat:true});
        }
        if(!ready) {
          let audio=0, video=0, width=0;
          for(const pc of peers.filter(p=>p.connectionState==='connected')){
            (await pc.getStats()).forEach(s=>{
              if(s.type!=='inbound-rtp') return;
              if(s.kind==='audio') audio+=s.packetsReceived||0;
              if(s.kind==='video') {video+=s.framesDecoded||0; width=Math.max(width,s.frameWidth||0);}
            });
          }
          if(audioFirst && !micOnly && audio>=3) {
            if(tracks.some(t=>t.kind==='video')) return report({error:'Camera opened before explicit start'});
            micOnly=true;
            await report({audioOnly:true});
          }
          if(audioFirst && micOnly && !started && (await (await fetch('${channel}/status')).json()).startVideo) {
            const button=[...document.querySelectorAll('button')].find(el=>el.textContent.includes('Start Video'));
            if(button && !button.disabled) { started=true; button.click(); }
          }
          if(audio>=3 && video>=3 && width>=640 && tracks.some(t=>t.kind==='video' && t.readyState==='live')) {
            ready=true;
            await report({media:true,audioPackets:audio,decodedFrames:video,frameWidth:width});
          }
        }
        if(ready && ${i}===0 && (await (await fetch('${channel}/status')).json()).end) {
          const button=[...document.querySelectorAll('button')].find(el=>el.textContent.includes('End Call'));
          if(button){ clearInterval(timer); button.click(); }
        }
      },500);
    </script><script type="module" src="${channel}/bundle"></script>`);
  });
  app.use(createApp());
  for (const designation of ['phc_officer', 'specialist']) {
    const user = db.prepare("SELECT id,name,designation FROM employees WHERE designation=? AND status='Active' AND must_change_password=0 LIMIT 1").get(designation);
    const { token } = issueServerSession({ userType: 'employee', userId: user.id, designation, viewMode: 'test' });
    fixtures.push({ user, token });
  }
  async function api(i, path, body) {
    const res = await fetch(origin + '/api/calls/' + path, {
      method: body ? 'POST' : 'GET', redirect: 'error',
      headers: { authorization: 'Bearer ' + fixtures[i].token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.ok(res.ok, path + ' ' + res.status);
    return res.json();
  }
  const { call } = await api(0, 'host', {});
  await api(0, call.id + '/invite', { userId: fixtures[1].user.id });
  assert.equal((await api(1, 'invites/incoming')).ringingCount, 1);
  fixtures[1].session = await api(1, call.id + '/respond', { action: 'accept' });
  fixtures[0].session = await api(0, 'join', { callId: call.id });
  if (audioFirst) fixtures.forEach(fixture => { fixture.session.audioOnly = true; });
  for (let i = 0; i < 2; i++) {
    const profile = mkdtempSync(join(tmpdir(), 'aarogya-call-smoke-'));
    profiles.push(profile);
    const browser = spawn(executable, [
      '--headless=new', '--no-first-run', '--disable-background-networking', '--disable-sync',
      '--disable-component-update', '--disable-extensions', '--disable-default-apps', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--mute-audio',
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required', '--user-data-dir=' + profile,
      '--window-size=1280,1000', origin + channel + (audioFirst ? '/phone/' : '/client/') + i,
    ], { windowsHide: true, stdio: 'ignore' });
    browsers.push(browser);
  }
  await completed;
  assert.equal((await api(0, call.id)).call.status, 'ended');
  assert.ok(results.every(r => r.stopped));
  if (audioFirst) for (const r of results) {
    assert.ok(r.audioOnly);
    assert.deepEqual(r.viewport, [390, 844]);
  }
  console.log('Both local clients received synthetic media and chat and released capture after hangup.', results);
} finally {
  clearTimeout(timeout);
  await Promise.all(browsers.map(async browser => {
    if (browser.exitCode !== null || browser.signalCode) return;
    const exit = once(browser, 'exit');
    if (browser.kill()) await exit;
  }));
  for (const socket of ws.clients) socket.terminate();
  ws.close();
  server.closeAllConnections();
  server.close();
  sqlite.close();
  // Windows Chrome renderer processes can retain handles briefly after the parent exits.
  await delay(1500);
  for (const profile of profiles) {
    const target = resolve(profile);
    if (dirname(target) === resolve(tmpdir()) && /^aarogya-call-smoke-[a-zA-Z0-9]{6}$/.test(basename(target))) {
      await rm(target, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
    }
  }
}
