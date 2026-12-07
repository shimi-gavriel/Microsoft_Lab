/* Prepares public/ for the Worker from the site build and the shared page assets, and writes
   src/generated.js (the CSP hash of the site's one inline script).
   Usage, from the repo root:  node build.js && node cloudflare/build.js */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const HERE = __dirname, ROOT = path.join(HERE, '..'), PUB = path.join(HERE, 'public');
const site = path.join(ROOT, 'dist', 'winserver-lab-offline.html');
if (!fs.existsSync(site)) { console.error('Run node build.js in the repo root first.'); process.exit(1); }
fs.rmSync(PUB, { recursive: true, force: true }); fs.mkdirSync(path.join(PUB, 'assets'), { recursive: true });
let html = fs.readFileSync(site, 'utf8');
const at = html.indexOf('</title>');
html = html.slice(0, at + 8) + '\n<link rel="stylesheet" href="/assets/sync.css">\n<script src="/api/boot.js"></script>\n<script src="/assets/sync.js"></script>' + html.slice(at + 8);
const inline = html.match(/<script>([\s\S]*?)<\/script>/g) || [];
if (inline.length !== 1) throw new Error('expected one inline script, found ' + inline.length);
const hash = crypto.createHash('sha256').update(inline[0].slice(8, -9), 'utf8').digest('base64');
fs.writeFileSync(path.join(PUB, 'app.html'), html);
fs.writeFileSync(path.join(HERE, 'src', 'generated.js'), `// written by build.js: CSP hash of the site's inline script\nexport const APP_HASH = '${hash}';\n`);
const SA = path.join(ROOT, 'server', 'public', 'assets');
for (const f of ['auth.css', 'common.js', 'sync.js', 'sync.css']) fs.copyFileSync(path.join(SA, f), path.join(PUB, 'assets', f));
fs.copyFileSync(path.join(HERE, 'web', 'admin-cf.js'), path.join(PUB, 'assets', 'admin-cf.js'));
fs.copyFileSync(path.join(HERE, 'web', 'admin.html'), path.join(PUB, 'admin.html'));
console.log('cloudflare/public ready, APP_HASH', hash);
