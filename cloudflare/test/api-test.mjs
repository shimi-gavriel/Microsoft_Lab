/* API test of the Cloudflare Worker through the local harness.  Usage: node cloudflare/test/api-test.mjs */
import { startEdge } from './harness.mjs';
import net from 'node:net';

let checks = 0, fails = 0;
const ok = (c, m, x) => { checks++; if (!c) { fails++; console.log('FAIL ' + m + (x ? '\n     ' + x : '')); } };
const port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const E = await startEdge(port, { admins: 'Shimi@Example.com' });
const as = email => ({ headers: email ? { Cookie: 'test_email=' + encodeURIComponent(email) } : {} });
const req = async (method, p, email, body, extra = {}) => {
  const h = Object.assign({}, as(email).headers, extra.headers);
  if (body !== undefined && !h['Content-Type']) h['Content-Type'] = 'application/json';
  if (extra.csrf) h['X-CSRF-Token'] = extra.csrf;
  const r = await fetch(E.base + p, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), redirect: 'manual' });
  const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch (e) { /* html */ }
  return { status: r.status, headers: r.headers, text, data };
};
const csrfOf = async email => (await req('GET', '/api/me', email)).data.csrf;

try {
  let r = await req('GET', '/');
  ok(r.status === 403 && /נדרשת כניסה/.test(r.text), 'no Access token: 403');
  r = await req('GET', '/', null, undefined, { headers: { 'X-Test-Raw-JWT': 'abc.def.ghi' } }); ok(r.status === 403, 'garbage token refused');
  const otherKey = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign']);
  r = await req('GET', '/', null, undefined, { headers: { 'X-Test-Raw-JWT': await E.sign('shimi@example.com', {}, otherKey.privateKey) } }); ok(r.status === 403, 'token signed by another key refused');
  r = await req('GET', '/', null, undefined, { headers: { 'X-Test-Raw-JWT': await E.sign('shimi@example.com', { aud: ['other-app'] }) } }); ok(r.status === 403, 'token for another Access app (aud) refused');
  r = await req('GET', '/', null, undefined, { headers: { 'X-Test-Raw-JWT': await E.sign('shimi@example.com', { iss: 'https://evil.cloudflareaccess.com' }) } }); ok(r.status === 403, 'token from another team (iss) refused');
  r = await req('GET', '/', null, undefined, { headers: { 'X-Test-Raw-JWT': await E.sign('shimi@example.com', { exp: Math.floor(Date.now() / 1000) - 10 }) } }); ok(r.status === 403, 'expired token refused');
  r = await req('GET', '/', null, undefined, { headers: { 'X-Test-Raw-JWT': await E.sign('shimi@example.com') } }); ok(r.status === 200, 'valid token accepted');

  /* the pinned admin works on first visit */
  r = await req('GET', '/', 'shimi@example.com');
  const cspH = r.headers.get('content-security-policy') || '';
  ok(r.status === 200 && /'sha256-/.test(cspH) && /<script src="\/api\/boot\.js">/.test(r.text), 'admin gets the site with hash CSP');
  ok(/max-age=31536000/.test(r.headers.get('strict-transport-security') || '') && r.headers.get('x-frame-options') === 'DENY', 'security headers');
  r = await req('GET', '/api/boot.js', 'shimi@example.com');
  ok(/"u":"shimi@example.com"/.test(r.text) && /"role":"admin"/.test(r.text) && /"mode":"access"/.test(r.text), 'boot.js: admin from ADMIN_EMAILS (case-insensitive)');
  r = await req('GET', '/admin', 'shimi@example.com'); ok(r.status === 200 && /ניהול משתמשים/.test(r.text), 'admin page served');
  for (const bad of ['/app.html', '/admin.html', '/assets/../src/worker.js', '/%2e%2e/schema.sql']) { r = await req('GET', bad, 'nobody@example.com'); ok(r.status === 403 || r.status === 404, 'not served to a stranger: ' + bad, r.status); }

  /* a stranger with a valid Access login but not on the list */
  r = await req('GET', '/', 'stranger@example.com'); ok(r.status === 403 && /לא נמצאת ברשימת המשתמשים/.test(r.text) && /stranger@example\.com/.test(r.text), 'email not on the list: no-access page');
  r = await req('GET', '/api/progress', 'stranger@example.com'); ok(r.status === 403, 'stranger: no API');

  /* admin adds a learner */
  const ac = await csrfOf('shimi@example.com');
  r = await req('POST', '/api/admin/user', 'shimi@example.com', { action: 'create', email: 'dana@example.com', name: 'דנה' }); ok(r.status === 403 && r.data.error === 'csrf', 'admin action without CSRF refused');
  r = await req('POST', '/api/admin/user', 'shimi@example.com', { action: 'create', email: 'dana@example.com', name: 'דנה' }, { csrf: ac, headers: { 'Sec-Fetch-Site': 'cross-site' } }); ok(r.status === 403, 'cross-site admin action refused');
  r = await req('POST', '/api/admin/user', 'shimi@example.com', 'action=create', { csrf: ac, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }); ok(r.status === 415, 'form-encoded refused');
  r = await req('POST', '/api/admin/user', 'shimi@example.com', { action: 'create', email: 'Dana@Example.com', name: 'דנה לוי' }, { csrf: ac }); ok(r.status === 201, 'admin adds dana', r.text);
  r = await req('POST', '/api/admin/user', 'shimi@example.com', { action: 'create', email: 'dana@example.com' }, { csrf: ac }); ok(r.status === 409, 'duplicate refused');
  r = await req('POST', '/api/admin/user', 'shimi@example.com', { action: 'create', email: 'not-an-email' }, { csrf: ac }); ok(r.status === 400, 'bad email refused');

  /* dana learns */
  r = await req('GET', '/', 'dana@example.com'); ok(r.status === 200, 'dana gets the site');
  r = await req('GET', '/admin', 'dana@example.com'); ok(r.status === 302, 'learner /admin redirects');
  r = await req('GET', '/api/admin/users', 'dana@example.com'); ok(r.status === 403, 'learner cannot list users');
  const dc = await csrfOf('dana@example.com');
  ok(dc && dc !== ac, 'CSRF token differs per user');
  r = await req('POST', '/api/admin/user', 'dana@example.com', { action: 'create', email: 'x@example.com' }, { csrf: dc }); ok(r.status === 403, 'learner cannot add users');
  const big = 'x'.repeat(300000);
  const keys = { wsa3: JSON.stringify({ quiz: { dc: { 0: { ok: true } } }, pad: big }), 'wsa3-az': '{"v":1}' };
  const summary = { l: 3, m: 2, s: 1, b: 0, q: { dc: [1, 1] }, z: [2, 80, 20], tot: { l: 13, m: 19, s: 4, b: 8, topics: [['dc', 'DC', 15]] } };
  r = await req('PUT', '/api/progress', 'dana@example.com', { epoch: '0', keys, summary }); ok(r.status === 403, 'progress without CSRF refused');
  r = await req('PUT', '/api/progress', 'dana@example.com', { epoch: '0', keys: { evil: 'x' } }, { csrf: dc }); ok(r.status === 400, 'key outside wsa3* refused');
  r = await req('PUT', '/api/progress', 'dana@example.com', { epoch: '0', keys, summary }, { csrf: dc }); ok(r.status === 200 && r.data.rev === 1, 'progress saved', r.text);
  r = await req('GET', '/api/progress', 'dana@example.com'); ok(r.data.keys.wsa3 === keys.wsa3 && r.data.rev === 1, 'progress read back (gzip round trip)');
  const row = await E.env.DB.prepare('SELECT length(keys) AS n FROM progress WHERE email = ?').bind('dana@example.com').first();
  ok(row.n < 20000, `stored compressed (${row.n} bytes for ${keys.wsa3.length})`);
  r = await req('GET', '/api/boot.js', 'dana@example.com'); ok(/"rev":1/.test(r.text) && /"name":"דנה לוי"/.test(r.text), 'boot.js carries saved progress and name');
  r = await req('GET', '/api/progress', 'shimi@example.com'); ok(r.data.rev === 0, 'progress is per user');

  /* dashboard */
  r = await req('GET', '/api/admin/users', 'shimi@example.com');
  const d = r.data.users.find(u => u.email === 'dana@example.com'), s = r.data.users.find(u => u.email === 'shimi@example.com');
  ok(d && d.progress.summary.l === 3 && d.lastSeen && d.name === 'דנה לוי' && s.pinned && s.role === 'admin', 'dashboard shows progress, last visit and pinned admin');

  /* admin actions */
  r = await req('POST', '/api/admin/user', 'shimi@example.com', { action: 'update', email: 'shimi@example.com', role: 'learner' }, { csrf: ac }); ok(r.status === 400, 'pinned admin cannot be demoted');
  r = await req('POST', '/api/admin/user', 'shimi@example.com', { action: 'delete', email: 'shimi@example.com' }, { csrf: ac }); ok(r.status === 400, 'pinned admin cannot be deleted');
  r = await req('POST', '/api/admin/user', 'shimi@example.com', { action: 'reset-progress', email: 'dana@example.com' }, { csrf: ac }); ok(r.status === 200, 'admin resets progress');
  r = await req('PUT', '/api/progress', 'dana@example.com', { epoch: '0', keys, summary }, { csrf: dc }); ok(r.status === 409 && r.data.error === 'reset', 'stale page after reset gets 409');
  r = await req('GET', '/api/boot.js', 'dana@example.com'); const ep = (/"epoch":"([^"]+)"/.exec(r.text) || [])[1];
  ok(/"keys":\{\}/.test(r.text) && ep && ep !== '0', 'progress empty after reset, new epoch');
  r = await req('PUT', '/api/progress', 'dana@example.com', { epoch: ep, keys, summary }, { csrf: dc }); ok(r.status === 200, 'saving resumes with the new epoch');
  r = await req('POST', '/api/admin/user', 'shimi@example.com', { action: 'update', email: 'dana@example.com', role: 'admin', name: 'דנה' }, { csrf: ac }); ok(r.status === 200, 'make dana admin');
  r = await req('GET', '/api/admin/users', 'dana@example.com'); ok(r.status === 200, 'dana now sees the dashboard');
  r = await req('POST', '/api/admin/user', 'dana@example.com', { action: 'update', email: 'dana@example.com', role: 'learner' }, { csrf: dc }); ok(r.status === 400, 'admin cannot demote self');
  r = await req('POST', '/api/admin/user', 'shimi@example.com', { action: 'update', email: 'dana@example.com', role: 'learner', disabled: true }, { csrf: ac }); ok(r.status === 200, 'disable dana');
  r = await req('GET', '/', 'dana@example.com'); ok(r.status === 403 && /מושבתת/.test(r.text), 'disabled user gets the no-access page');
  r = await req('POST', '/api/admin/user', 'shimi@example.com', { action: 'delete', email: 'dana@example.com' }, { csrf: ac }); ok(r.status === 200, 'delete dana');
  const gone = await E.env.DB.prepare('SELECT COUNT(*) AS n FROM progress WHERE email = ?').bind('dana@example.com').first();
  ok(gone.n === 0, 'deleting a user removes their progress');

  r = await req('GET', '/api/admin/audit', 'shimi@example.com');
  const evs = r.data.events.map(e => e.ev);
  ok(['visit', 'denied', 'admin_create_user', 'admin_update_user', 'admin_reset_progress', 'admin_delete_user'].every(e => evs.includes(e)), 'audit log has the events', evs.join(','));
  ok(r.data.events.some(e => e.ip === '203.0.113.7'), 'audit records the visitor address (Cf-Connecting-IP)');
  r = await req('GET', '/login', 'shimi@example.com'); ok(r.status === 302 && r.headers.get('location') === '/cdn-cgi/access/logout', 'sign-out goes through Access logout');
  r = await req('GET', '/robots.txt'); ok(/Disallow: \//.test(r.text), 'robots.txt');
  /* unconfigured worker */
  const w = (await import('../src/worker.js')).default;
  r = await w.fetch(new Request('https://x.workers.dev/'), { DB: E.env.DB, ASSETS: E.env.ASSETS, TEAM_DOMAIN: 'FILL: https://<your-team>.cloudflareaccess.com', POLICY_AUD: 'FILL' });
  ok(r.status === 500 && /ההתקנה לא הושלמה/.test(await r.text()), 'placeholder settings show the setup page');
} finally { E.close(); }
console.log(`cloudflare: ${checks} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
