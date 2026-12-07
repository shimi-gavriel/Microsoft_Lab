/* Runs the Worker locally on Node in place of Cloudflare, for the tests:
     - D1      -> node:sqlite with the same prepare/bind/first/all/run/batch API
     - ASSETS  -> files from cloudflare/public
     - Access  -> a local key pair: /cdn-cgi/access/certs serves the public key, and every request
                  that carries the cookie test_email=<email> gets a signed Cf-Access-Jwt-Assertion,
                  as Cloudflare does after sign-in. /cdn-cgi/access/logout clears it.
   Usage: node harness.mjs --serve <port>   (or import { startEdge } from './harness.mjs') */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const HERE = path.dirname(fileURLToPath(import.meta.url)), CF = path.join(HERE, '..');
const worker = (await import(path.join(CF, 'src', 'worker.js'))).default;

class Stmt {
  constructor(db, sql, args) { this.db = db; this.sql = sql; this.args = args || []; }
  bind(...a) { return new Stmt(this.db, this.sql, a); }
  async first(col) { const r = this.db.prepare(this.sql).get(...this.args); if (!r) return null; return col ? r[col] : { ...r }; }
  async all() { return { results: this.db.prepare(this.sql).all(...this.args).map(r => ({ ...r })), success: true }; }
  async run() { const r = this.db.prepare(this.sql).run(...this.args); return { success: true, meta: { changes: Number(r.changes) } }; }
}
class D1 {
  constructor(file) { this.db = new DatabaseSync(file); } // the Worker creates its tables itself
  prepare(sql) { return new Stmt(this.db, sql); }
  async batch(stmts) { this.db.exec('BEGIN'); try { const out = []; for (const s of stmts) out.push(await s.run()); this.db.exec('COMMIT'); return out; } catch (e) { this.db.exec('ROLLBACK'); throw e; } }
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const ASSETS = { async fetch(req) {
  const p = path.join(CF, 'public', decodeURIComponent(new URL(req.url).pathname));
  if (!p.startsWith(path.join(CF, 'public')) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return new Response('Not found', { status: 404 });
  return new Response(fs.readFileSync(p), { headers: { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' } });
} };

const b64u = b => Buffer.from(b).toString('base64url');
export async function startEdge(port, opts = {}) {
  const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = Object.assign(await crypto.subtle.exportKey('jwk', kp.publicKey), { kid: 'k1', alg: 'RS256', use: 'sig' });
  const team = `http://127.0.0.1:${port}`, AUD = 'aud-test-123';
  const env = { DB: new D1(opts.db || ':memory:'), ASSETS, TEAM_DOMAIN: team, POLICY_AUD: AUD, ADMIN_EMAILS: opts.admins || 'shimi@example.com' };
  async function sign(email, over = {}, key = kp.privateKey) {
    const now = Math.floor(Date.now() / 1000);
    const head = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' }));
    const body = b64u(JSON.stringify(Object.assign({ aud: [AUD], email, exp: now + 3600, iat: now, iss: team, sub: 'x' }, over)));
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + body));
    return head + '.' + body + '.' + b64u(sig);
  }
  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url, team);
    if (url.pathname === '/cdn-cgi/access/certs') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ keys: [jwk] })); }
    if (url.pathname === '/cdn-cgi/access/logout') { res.writeHead(200, { 'Set-Cookie': 'test_email=; Path=/; Max-Age=0', 'Content-Type': 'text/plain' }); return res.end('logged out of Access'); }
    const chunks = []; for await (const c of req) chunks.push(c);
    const h = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (!/^cf-access-jwt-assertion$/i.test(k)) h.set(k, Array.isArray(v) ? v.join(', ') : v);
    const cookie = /(?:^|;\s*)test_email=([^;]+)/.exec(req.headers.cookie || '');
    if (cookie) h.set('Cf-Access-Jwt-Assertion', await sign(decodeURIComponent(cookie[1])));
    else if (req.headers['x-test-raw-jwt']) h.set('Cf-Access-Jwt-Assertion', req.headers['x-test-raw-jwt']);
    h.set('Cf-Connecting-IP', '203.0.113.7');
    const r = await worker.fetch(new Request(url, { method: req.method, headers: h, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }), env);
    const out = {}; r.headers.forEach((v, k) => { out[k] = v; });
    res.writeHead(r.status, out); res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise(ok => srv.listen(port, '127.0.0.1', ok));
  return { srv, env, sign, team, AUD, base: team, close: () => srv.close() };
}

if (process.argv.includes('--serve')) {
  const port = +process.argv[process.argv.indexOf('--serve') + 1];
  await startEdge(port, { admins: 'shimi@example.com' });
  console.log('edge listening on', port);
}
