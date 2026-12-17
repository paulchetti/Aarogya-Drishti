import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// Local training artifacts are excluded from Git. Only bundle them in an explicit
// offline build. No training directory or dataset is published.
export function offlineAssets({ command, mode }) {
  const model = 'ml/artifacts/oral_screening.onnx';
  const include = mode === 'offline' || (command === 'serve' && fs.existsSync(model));
  if (!include) return null;
  const labels = JSON.parse(fs.readFileSync('ml/artifacts/labels.json', 'utf8'));
  const files = {};
  const add = (file) => {
    const data = fs.readFileSync(file);
    const hash = createHash('sha256').update(data).digest('hex').slice(0,16);
    const url = '/offline/' + hash + '-' + path.basename(file);
    files[url] = data;
    return url;
  };
  const assets = {
    model: add(model),
    wasm: command === 'serve' ? add('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm') : null,
    labels,
  };
  return {
    name: 'aarogya-offline-assets',
    config: () => ({
      define: { __ORAL_ASSETS__: JSON.stringify(assets) },
      build: { rollupOptions: { input:['index.html','offline-test.html'] } },
    }),
    configureServer(server) {
      server.middlewares.use((req,res,next) => {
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
      const urls = ['/index.html','/offline-test.html','/logo.png','/samples/sample_buccal.jpg','/samples/sample_tongue.jpg','/samples/sample_normal.jpg',
        ...Object.keys(bundle).filter(k=>/\.(js|css|onnx|wasm)$/.test(k)).map(k=>'/'+k)];
      const code = fs.readFileSync('offlineWorker.js','utf8');
      const key = createHash('sha256').update(JSON.stringify(urls)+code).digest('hex').slice(0,16);
      fs.writeFileSync(path.join(options.dir,'oral-sw.js'),
        'const assets = '+JSON.stringify(urls)+';\nconst cacheName = "aarogya-shell-'+key+'";\n'+code);
    },
  };
}
