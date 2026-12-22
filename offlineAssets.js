import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// Local training artifacts are excluded from Git. Only bundle them in an explicit
// offline build. No training directory or dataset is published.
export function offlineAssets({ command, mode }) {
  const model = 'ml/artifacts/oral_screening.onnx';
  const include = mode === 'offline' || (command === 'serve' && fs.existsSync(model));
  const runtimeDir = 'node_modules/@litert-lm/core/wasm';
  const version = JSON.parse(fs.readFileSync('node_modules/@litert-lm/core/package.json','utf8')).version;
  const prefix = '/litert-' + version + '/';
  const runtime = fs.readdirSync(runtimeDir).filter(name => /\.(js|wasm)$/.test(name));
  const runtimeUrls = runtime.map(name => prefix + name);
  const files = {};
  const add = (file) => {
    const data = fs.readFileSync(file);
    const hash = createHash('sha256').update(data).digest('hex').slice(0,16);
    const url = '/offline/' + hash + '-' + path.basename(file);
    files[url] = data;
    return url;
  };
  const assets = include && {
    model: add(model),
    ...(process.env.FIELD_RESEARCH === '1' ? {
      field:add('ml/artifacts/field-multi/field-research.onnx'),
      segment:add('ml/artifacts/tri-transfer/segment.onnx'),
    } : {}),
    gate: fs.existsSync('ml/artifacts/gate.onnx') ? add('ml/artifacts/gate.onnx') : null,
    mapper: fs.existsSync('ml/artifacts/mapper.onnx') ? add('ml/artifacts/mapper.onnx') : null,
    wasm: command === 'serve' ? add('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm') : null,
    labels: JSON.parse(fs.readFileSync('ml/artifacts/labels.json', 'utf8')),
  };
  return {
    name: 'aarogya-offline-assets',
    transformIndexHtml() {
      if (command === 'build') return [{tag:'link',attrs:{rel:'manifest',href:'/field.webmanifest'},injectTo:'head'}];
    },
    config: () => ({
      define: {
        ...(include ? { __ORAL_ASSETS__: JSON.stringify(assets) } : {}),
        __LITERT_URLS__: JSON.stringify(runtimeUrls),
      },
      build: { rollupOptions: { input:['index.html','medgemma.html',...(include ? ['offline-test.html'] : [])] } },
    }),
    configureServer(server) {
      server.middlewares.use((req,res,next) => {
        if (runtimeUrls.includes(req.url)) {
          res.setHeader('Content-Type', req.url.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
          fs.createReadStream(path.join(runtimeDir,path.basename(req.url))).pipe(res);
          return;
        }
        if (!Object.hasOwn(files,req.url)) return next();
        if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
          res.writeHead(403).end();
          return;
        }
        res.setHeader('Content-Type',req.url.endsWith('.wasm')?'application/wasm':'application/octet-stream');
        res.setHeader('Cache-Control','private, max-age=31536000, immutable');
        res.end(files[req.url]);
      });
    },
    generateBundle() {
      for (const [url,source] of Object.entries(files)) this.emitFile({type:'asset',fileName:url.slice(1),source});
    },
    writeBundle(options,bundle) {
      // Large runtime variants are cached only by an explicit device setup.
      const target = path.join(options.dir, prefix);
      fs.mkdirSync(target, {recursive:true});
      for (const name of runtime) fs.copyFileSync(path.join(runtimeDir,name),path.join(target,name));
      const manifest = {
        name:include ? 'Aarogya Drishti Offline Research' : 'Aarogya Drishti', short_name:'Aarogya',
        start_url:include ? '/offline-test.html' : '/', scope:'/', display:'standalone',
        background_color:'#eff6f6', theme_color:'#075d56',
        icons:[{src:'/logo.png',sizes:'600x600',type:'image/png'}],
      };
      fs.writeFileSync(path.join(options.dir,'field.webmanifest'),JSON.stringify(manifest));
      const urls = ['/medgemma.html','/samples/sample_buccal.jpg','/field.webmanifest','/index.html','/logo.png',
        '/samples/sample_tongue.jpg','/samples/sample_normal.jpg',
        ...(include ? ['/offline-test.html'] : []),
        ...Object.keys(bundle).filter(k=>/\.(js|css|svg|woff2?|png|webp|jpg)$/.test(k) ||
          /ort-wasm-simd-threaded[-.].*wasm$/.test(k) ||
          (include && /\.(onnx|wasm)$/.test(k))).map(k=>'/'+k)];
      // A separate navigation path bypasses older workers' cached / and /index.html.
      if (!include) fs.copyFileSync(path.join(options.dir,'index.html'), path.join(options.dir,'latest.html'));
      const code = 'const activateOnInstall = '+JSON.stringify(!include)+';\n'+fs.readFileSync('offlineWorker.js','utf8');
      const hash = createHash('sha256').update(JSON.stringify(urls)+code);
      for (const url of urls) hash.update(fs.readFileSync(path.join(options.dir,url)));
      const key = hash.digest('hex').slice(0,16);
      fs.writeFileSync(path.join(options.dir,'oral-sw.js'),
        'const runtimeUrls = '+JSON.stringify(runtimeUrls)+';\nconst assets = '+JSON.stringify(urls)+';\nconst cacheName = "aarogya-shell-'+key+'";\n'+code);
    },
  };
}
