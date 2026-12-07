/* מעבדת Windows Server on Cloudflare: Worker + D1 + Cloudflare Access.

   Who may sign in: Cloudflare Access sits in front of the Worker and handles sign-in (a one-time
   code by email, or Microsoft Entra ID). The Worker never sees or stores a password. On every
   request it verifies the JWT that Access attaches (Cf-Access-Jwt-Assertion: RS256, signed by
   the team's keys, checked against POLICY_AUD and TEAM_DOMAIN), then looks the email up in its
   own list of users in D1. That list is what the admin page manages: an email Access lets
   through but the admin has not added (or has disabled) gets a "no access" page.

   What it stores (D1): users, each user's site progress (gzip, base64), and a security log.

   Settings (wrangler.jsonc "vars"):
     TEAM_DOMAIN   https://<team>.cloudflareaccess.com   (shown when you enable Access)
     POLICY_AUD    the Access application's AUD tag        (shown when you enable Access)
     ADMIN_EMAILS  comma-separated emails that are always admins (at least yours)
   No external libraries: Web Crypto, CompressionStream and fetch only. */

import { APP_HASH } from './generated.js';

const LIMIT = { json: 16 * 1024, progress: 10 * 1024 * 1024, stored: 1900000 };
const EMAIL_RE = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,}$/i;
const enc = new TextEncoder(), dec = new TextDecoder();
const iso = () => new Date().toISOString();

/* ---------- responses ---------- */
function headers(extra) {
  return Object.assign({
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'X-Robots-Tag': 'noindex, nofollow', 'Strict-Transport-Security': 'max-age=31536000', 'Cache-Control': 'no-store',
  }, extra || {});
}
const csp = hash => `default-src 'none'; script-src 'self'${hash ? ` 'sha256-${hash}'` : ''}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`;
const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: headers({ 'Content-Type': 'application/json; charset=utf-8' }) });
const text = (status, body, type) => new Response(body, { status, headers: headers({ 'Content-Type': type || 'text/plain; charset=utf-8' }) });
const redirect = to => new Response(null, { status: 302, headers: headers({ Location: to }) });
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029);
const safeJson = o => JSON.stringify(o).replace(/</g, '\\u003c').split(LS).join('\\u2028').split(PS).join('\\u2029');
class HttpError extends Error { constructor(status, code, message) { super(message || code); this.status = status; this.code = code; this.msg = message; } }

function page(title, bodyHtml) {
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(title)} · מעבדת Windows Server</title><link rel="stylesheet" href="/assets/auth.css"></head><body><div class="auth-wrap"><main class="auth-card"><div class="brand"><span class="prompt">PS C:\\&gt;</span> מעבדת Windows Server</div>${bodyHtml}</main></div></body></html>`;
}
const htmlPage = (status, title, body) => new Response(page(title, body), { status, headers: headers({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp() }) });

async function readJson(req, limit) {
  if (!/^application\/json\b/i.test(req.headers.get('content-type') || '')) throw new HttpError(415, 'json_required');
  if (+(req.headers.get('content-length') || 0) > limit) throw new HttpError(413, 'too_large');
  const buf = await req.arrayBuffer();
  if (buf.byteLength > limit) throw new HttpError(413, 'too_large');
  let v; try { v = JSON.parse(dec.decode(buf) || '{}'); } catch (e) { throw new HttpError(400, 'bad_json'); }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

/* ---------- base64 / gzip ---------- */
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
function b64(bytes) { let out = ''; for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(out); }
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
const gzip = async str => b64(await pipe(enc.encode(str), new CompressionStream('gzip')));
const gunzip = async s => dec.decode(await pipe(unb64(s), new DecompressionStream('gzip')));

/* ---------- Cloudflare Access ---------- */
let JWKS = null; // { at, keys: Map(kid -> CryptoKey) }
async function accessKeys(team, refresh) {
  if (JWKS && !refresh && Date.now() - JWKS.at < 3600e3) return JWKS.keys;
  const r = await fetch(`${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error('Access certs fetch failed: ' + r.status);
  const keys = new Map();
  for (const k of (await r.json()).keys || []) {
    if (k.kty !== 'RSA') continue;
    keys.set(k.kid, await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
  }
  JWKS = { at: Date.now(), keys };
  return keys;
}
/* Returns the signed-in email, or null. */
async function accessEmail(req, env) {
  const tok = req.headers.get('cf-access-jwt-assertion');
  if (!tok) return null;
  const parts = tok.split('.');
  if (parts.length !== 3) return null;
  let head, claims;
  try { head = JSON.parse(dec.decode(unb64u(parts[0]))); claims = JSON.parse(dec.decode(unb64u(parts[1]))); } catch (e) { return null; }
  if (head.alg !== 'RS256') return null;
  const team = String(env.TEAM_DOMAIN).replace(/\/+$/, '');
  let keys = await accessKeys(team), key = keys.get(head.kid);
  if (!key) { keys = await accessKeys(team, true); key = keys.get(head.kid); } // Access rotates its keys
  if (!key) return null;
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
  if (!ok) return null;
  const now = Date.now() / 1000, aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.iss !== team || !aud.includes(env.POLICY_AUD) || !(claims.exp > now) || (claims.nbf && claims.nbf > now + 60)) return null;
  const email = String(claims.email || '').trim().toLowerCase();
  return EMAIL_RE.test(email) ? email : null;
}

/* ---------- data ---------- */
const adminList = env => String(env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
async function secret(db) {
  let row = await db.prepare("SELECT v FROM meta WHERE k = 'secret'").first();
  if (!row) {
    await db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('secret', ?)").bind(b64u(crypto.getRandomValues(new Uint8Array(32)))).run();
    row = await db.prepare("SELECT v FROM meta WHERE k = 'secret'").first();
  }
  return row.v;
}
async function hmac(keyStr, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(keyStr), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
function sameString(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const audit = (db, ev, user, extra) => db.prepare('INSERT INTO audit (t, ev, user, target, ip, detail) VALUES (?, ?, ?, ?, ?, ?)')
  .bind(iso(), ev, user || null, (extra && extra.target) || null, (extra && extra.ip) || null, (extra && extra.detail) || null).run();

/* The signed-in user: Access email + our own users table. Emails in ADMIN_EMAILS are added on
   their first visit, as admins, so the first sign-in works without any setup. */
async function currentUser(db, env, email) {
  let u = await db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (adminList(env).includes(email)) {
    if (!u) {
      await db.prepare("INSERT OR IGNORE INTO users (email, name, role, disabled, created) VALUES (?, '', 'admin', 0, ?)").bind(email, iso()).run();
      u = await db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
    }
    u = Object.assign({}, u, { role: 'admin', disabled: 0, pinned: true });
  }
  return u;
}
async function progressOf(db, email) {
  const r = await db.prepare('SELECT rev, epoch, updated, keys, summary FROM progress WHERE email = ?').bind(email).first();
  if (!r) return { rev: 0, epoch: '0', updated: null, keys: {}, summary: null };
  return { rev: r.rev, epoch: r.epoch, updated: r.updated, keys: r.keys ? JSON.parse(await gunzip(r.keys)) : {}, summary: r.summary ? JSON.parse(r.summary) : null };
}

/* ---------- handlers ---------- */
async function bootJs(db, u, csrf, ip) {
  const p = await progressOf(db, u.email);
  /* "last seen" and a visit line in the log, at most once every 30 minutes */
  if (!u.last_seen || Date.now() - Date.parse(u.last_seen) > 30 * 60e3) {
    await db.prepare('UPDATE users SET last_seen = ? WHERE email = ?').bind(iso(), u.email).run();
    await audit(db, 'visit', u.email, { ip });
    await db.prepare('DELETE FROM audit WHERE id < (SELECT MAX(id) - 5000 FROM audit)').run(); // keep the last 5000 events
  }
  const body = 'window.__WSA=' + safeJson({ user: { u: u.email, name: u.name || u.email.split('@')[0], role: u.role, mfa: false, mfaOptional: false, mode: 'access' }, csrf, rev: p.rev, epoch: p.epoch, keys: p.keys || {} }) + ';';
  return text(200, body, 'text/javascript; charset=utf-8');
}

async function putProgress(req, db, u) {
  const b = await readJson(req, LIMIT.progress);
  const cur = await db.prepare('SELECT rev, epoch FROM progress WHERE email = ?').bind(u.email).first() || { rev: 0, epoch: '0' };
  if (String(b.epoch == null ? '' : b.epoch) !== String(cur.epoch)) return json(409, { error: 'reset', rev: cur.rev });
  if (!b.keys || typeof b.keys !== 'object' || Array.isArray(b.keys)) return json(400, { error: 'bad_keys' });
  const keys = {}; let n = 0;
  for (const [k, v] of Object.entries(b.keys)) {
    if (!/^wsa3[\w-]{0,40}$/.test(k) || typeof v !== 'string' || ++n > 30) return json(400, { error: 'bad_keys' });
    keys[k] = v;
  }
  let summary = null;
  if (b.summary && typeof b.summary === 'object' && !Array.isArray(b.summary)) { const s = JSON.stringify(b.summary); if (s.length <= 32768) summary = s; }
  const packed = await gzip(JSON.stringify(keys));
  if (packed.length > LIMIT.stored) return json(413, { error: 'too_large' });
  const rev = cur.rev + 1;
  await db.prepare(`INSERT INTO progress (email, rev, epoch, updated, keys, summary) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(email) DO UPDATE SET rev = excluded.rev, updated = excluded.updated, keys = excluded.keys, summary = excluded.summary`)
    .bind(u.email, rev, cur.epoch, iso(), packed, summary).run();
  return json(200, { ok: true, rev });
}

async function adminUsers(db, env) {
  const { results } = await db.prepare(`SELECT u.email, u.name, u.role, u.disabled, u.created, u.last_seen, p.rev, p.updated, p.summary
    FROM users u LEFT JOIN progress p ON p.email = u.email ORDER BY u.role = 'admin' DESC, u.email`).all();
  const pinned = adminList(env);
  return json(200, { users: results.map(r => ({ email: r.email, name: r.name || '', role: pinned.includes(r.email) ? 'admin' : r.role, disabled: !!r.disabled && !pinned.includes(r.email), pinned: pinned.includes(r.email), created: r.created, lastSeen: r.last_seen, progress: r.rev ? { rev: r.rev, updated: r.updated, summary: r.summary ? JSON.parse(r.summary) : null } : null })) });
}

async function adminAction(req, db, env, me, ip) {
  const b = await readJson(req, LIMIT.json);
  const email = String(b.email || '').trim().toLowerCase(), act = String(b.action || '');
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'bad_email', 'כתובת מייל לא תקינה.');
  const log = (ev, detail) => audit(db, ev, me.email, { target: email, ip, detail });
  if (act === 'create') {
    const name = String(b.name || '').trim().slice(0, 40), role = b.role === 'admin' ? 'admin' : 'learner';
    const r = await db.prepare('INSERT OR IGNORE INTO users (email, name, role, disabled, created) VALUES (?, ?, ?, 0, ?)').bind(email, name, role, iso()).run();
    if (!r.meta.changes) throw new HttpError(409, 'exists', 'המייל הזה כבר ברשימה.');
    await log('admin_create_user', 'role=' + role);
    return json(201, { ok: true });
  }
  const t = await db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!t) throw new HttpError(404, 'not_found', 'המשתמש לא נמצא.');
  const pinned = adminList(env).includes(email), self = email === me.email;
  if (act === 'update') {
    const name = typeof b.name === 'string' ? b.name.trim().slice(0, 40) : t.name;
    const role = b.role === 'admin' || b.role === 'learner' ? b.role : t.role;
    const disabled = typeof b.disabled === 'boolean' ? (b.disabled ? 1 : 0) : t.disabled;
    if ((pinned || self) && (role !== t.role || disabled)) throw new HttpError(400, pinned ? 'pinned' : 'self', pinned ? 'המשתמש מוגדר כמנהל ב-ADMIN_EMAILS, ולכן אי אפשר להוריד לו הרשאות או להשבית אותו מכאן.' : 'אי אפשר לשנות את התפקיד של עצמכם או להשבית את עצמכם.');
    await db.prepare('UPDATE users SET name = ?, role = ?, disabled = ? WHERE email = ?').bind(name, role, disabled, email).run();
    await log('admin_update_user', [name !== t.name && 'name', role !== t.role && 'role=' + role, disabled !== t.disabled && 'disabled=' + !!disabled].filter(Boolean).join(', '));
    return json(200, { ok: true });
  }
  if (act === 'reset-progress') {
    const epoch = b64u(crypto.getRandomValues(new Uint8Array(6)));
    await db.prepare(`INSERT INTO progress (email, rev, epoch, updated, keys, summary) VALUES (?, 1, ?, ?, NULL, NULL)
      ON CONFLICT(email) DO UPDATE SET rev = rev + 1, epoch = excluded.epoch, updated = excluded.updated, keys = NULL, summary = NULL`).bind(email, epoch, iso()).run();
    await log('admin_reset_progress');
    return json(200, { ok: true });
  }
  if (act === 'delete') {
    if (pinned || self) throw new HttpError(400, 'self', 'אי אפשר למחוק את עצמכם או מנהל שמוגדר ב-ADMIN_EMAILS.');
    await db.batch([db.prepare('DELETE FROM users WHERE email = ?').bind(email), db.prepare('DELETE FROM progress WHERE email = ?').bind(email)]);
    await log('admin_delete_user');
    return json(200, { ok: true });
  }
  throw new HttpError(404, 'not_found');
}

/* Tables are created on first use, so no separate setup step is needed (schema.sql has the same SQL). */
const SCHEMA = ["CREATE TABLE IF NOT EXISTS users ( email TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'learner', disabled INTEGER NOT NULL DEFAULT 0, created TEXT, last_seen TEXT )", "CREATE TABLE IF NOT EXISTS progress ( email TEXT PRIMARY KEY, rev INTEGER NOT NULL, epoch TEXT NOT NULL, updated TEXT, keys TEXT, summary TEXT )", "CREATE TABLE IF NOT EXISTS audit ( id INTEGER PRIMARY KEY AUTOINCREMENT, t TEXT NOT NULL, ev TEXT NOT NULL, user TEXT, target TEXT, ip TEXT, detail TEXT )", "CREATE TABLE IF NOT EXISTS meta ( k TEXT PRIMARY KEY, v TEXT NOT NULL )"];
let schemaReady = false;
async function ensureSchema(db) { if (schemaReady) return; await db.batch(SCHEMA.map(q => db.prepare(q))); schemaReady = true; }

/* ---------- routing ---------- */
async function route(req, env) {
  const url = new URL(req.url), p = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : '/', m = req.method;
  if (/\.\.|\\|\0/.test(decodeURIComponent(url.pathname))) return text(404, 'Not found');
  if (p === '/robots.txt') return text(200, 'User-agent: *\nDisallow: /\n');
  const unset = v => !v || /FILL/.test(String(v)); // wrangler.jsonc ships with FILL placeholders
  if (unset(env.TEAM_DOMAIN) || unset(env.POLICY_AUD) || !env.DB) {
    return htmlPage(500, 'הגדרה חסרה', '<h1>ההתקנה לא הושלמה</h1><p>חסרים <code>TEAM_DOMAIN</code>, <code>POLICY_AUD</code> או מסד הנתונים <code>DB</code> בהגדרות ה-Worker. ראו README, שלב 3.</p>');
  }
  /* style sheet for the "no access" page is safe to serve before the user check */
  if (p === '/assets/auth.css') return env.ASSETS.fetch(new Request(new URL('/assets/auth.css', url)));

  const email = await accessEmail(req, env);
  if (!email) return htmlPage(403, 'נדרשת כניסה', '<h1>נדרשת כניסה</h1><p>הבקשה הגיעה בלי אישור תקין של Cloudflare Access. ודאו ש-Access מופעל על כתובת האתר (README, שלב 3).</p>');
  const db = env.DB, ip = req.headers.get('cf-connecting-ip') || '';
  await ensureSchema(db);
  const u = await currentUser(db, env, email);
  if (p === '/login' || p === '/logout') return redirect('/cdn-cgi/access/logout');
  if (!u || u.disabled) {
    if (p === '/') await audit(db, 'denied', email, { ip }); // once per page load, not per file
    return htmlPage(403, 'אין הרשאה', `<h1>אין לכם הרשאה לאתר</h1><p>נכנסתם בתור <b dir="ltr">${esc(email)}</b>, אבל הכתובת הזו ${u ? 'מושבתת' : 'לא נמצאת ברשימת המשתמשים'}. בקשו ממנהל המערכת להוסיף אתכם.</p><p class="row-links"><a href="/cdn-cgi/access/logout">כניסה עם כתובת אחרת</a></p>`);
  }
  const csrf = await hmac(await secret(db), 'csrf:' + email);

  if (m === 'GET' || m === 'HEAD') {
    if (p === '/' || p === '/index.html') {
      const r = await env.ASSETS.fetch(new Request(new URL('/app.html', url)));
      return new Response(r.body, { status: r.status, headers: headers({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp(APP_HASH) }) });
    }
    if (p === '/admin') {
      if (u.role !== 'admin') return redirect('/');
      const r = await env.ASSETS.fetch(new Request(new URL('/admin.html', url)));
      return new Response(r.body, { status: r.status, headers: headers({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp() }) });
    }
    if (p.startsWith('/assets/')) {
      const r = await env.ASSETS.fetch(req);
      const h = new Headers(r.headers); for (const [k, v] of Object.entries(headers({ 'Cache-Control': 'no-cache' }))) h.set(k, v);
      return new Response(r.body, { status: r.status, headers: h });
    }
    if (p === '/api/boot.js') return bootJs(db, u, csrf, ip);
    if (p === '/api/me') return json(200, { user: { email: u.email, username: u.email, display: u.name || '', role: u.role }, csrf });
    if (p === '/api/progress') return json(200, await progressOf(db, u.email));
    if (p.startsWith('/api/admin/')) {
      if (u.role !== 'admin') return json(403, { error: 'forbidden' });
      if (p === '/api/admin/users') return adminUsers(db, env);
      if (p === '/api/admin/audit') { const { results } = await db.prepare('SELECT t, ev, user, target, ip, detail FROM audit ORDER BY id DESC LIMIT 300').all(); return json(200, { events: results }); }
    }
    return text(404, 'Not found');
  }
  if (m === 'POST' || m === 'PUT') {
    if (req.headers.get('sec-fetch-site') === 'cross-site') return json(403, { error: 'cross_site' });
    if (!sameString(req.headers.get('x-csrf-token') || '', csrf)) return json(403, { error: 'csrf' });
    if (p === '/api/logout') { await audit(db, 'logout', u.email, { ip }); return json(200, { ok: true }); }
    if (p === '/api/progress' && m === 'PUT') return putProgress(req, db, u);
    if (p === '/api/admin/user' && m === 'POST') { if (u.role !== 'admin') return json(403, { error: 'forbidden' }); return adminAction(req, db, env, u, ip); }
    return text(404, 'Not found');
  }
  return new Response(null, { status: 405, headers: headers({ Allow: 'GET, HEAD, POST, PUT' }) });
}

export default {
  async fetch(req, env) {
    try { return await route(req, env); } catch (e) {
      if (e instanceof HttpError) return json(e.status, { error: e.code, message: e.msg });
      console.error(e && e.stack || e);
      return json(500, { error: 'server' });
    }
  },
};
