/* ps-core.js: a practical subset of Windows PowerShell 5.1 for the training console.
   Values, parser, interpreter and the Out-Default style renderer. */
(function (G) {
'use strict';
const PSX = G.PSX = G.PSX || {};
const lc = s => String(s).toLowerCase();
PSX.lc = lc;
PSX.CONSOLE_W = 120;

/* ================= values ================= */
const T = Symbol('t'), SRC = Symbol('src'), STR = Symbol('str'), VIEW = Symbol('view'), MTH = Symbol('mth'), MT = Symbol('mt');
/* EVT: the event-log record an object came from. It survives Select-Object and Format-*, so the
   investigation room can tell which events reached the screen. */
const EVT = Symbol('evt');
PSX.S = { T, SRC, STR, VIEW, MTH, MT, EVT };
/* "now" for an environment: a simulated clock when the environment has one */
PSX.nowOf = env => new Date(env && typeof env.now === 'function' ? env.now() : Date.now());

function mk(type, props, meta) {
  const o = Object.assign({}, props);
  Object.defineProperty(o, T, { value: type, writable: true, configurable: true });
  if (meta) {
    if (meta.src !== undefined) Object.defineProperty(o, SRC, { value: meta.src, writable: true, configurable: true });
    if (meta.str) Object.defineProperty(o, STR, { value: meta.str, writable: true, configurable: true });
    if (meta.view) Object.defineProperty(o, VIEW, { value: meta.view, writable: true, configurable: true });
    if (meta.methods) Object.defineProperty(o, MTH, { value: meta.methods, writable: true, configurable: true });
    if (meta.mt) Object.defineProperty(o, MT, { value: meta.mt, writable: true, configurable: true });
    if (meta.evt) Object.defineProperty(o, EVT, { value: meta.evt, writable: true, configurable: true });
  }
  return o;
}
const isObj = v => v !== null && typeof v === 'object' && v[T] !== undefined;

class TimeSpan { constructor(ms) { this.ms = ms; } }
class ScriptBlock { constructor(ast, text) { this.ast = ast; this.text = text; } }
class SecureString { constructor(n) { this.length = n || 0; } }
class TypeLit { constructor(name) { this.name = name; } }
class Hashtable {
  constructor(ordered) { this.m = new Map(); this.ordered = !!ordered; }
  get(k) { const e = this.m.get(lc(k)); return e ? e.v : null; }
  has(k) { return this.m.has(lc(k)); }
  set(k, v) { const key = lc(k); const e = this.m.get(key); if (e) e.v = v; else this.m.set(key, { k: String(k), v }); }
  del(k) { this.m.delete(lc(k)); }
  keys() { return [...this.m.values()].map(e => e.k); }
  values() { return [...this.m.values()].map(e => e.v); }
  entries() { return [...this.m.values()]; }
  get size() { return this.m.size; }
}
Object.assign(PSX, { mk, isObj, TimeSpan, ScriptBlock, SecureString, TypeLit, Hashtable });

class PSError extends Error {
  constructor(msg, o) {
    super(msg); o = o || {};
    this.cmd = o.cmd || null; this.category = o.category || 'NotSpecified'; this.errorId = o.errorId || '';
    this.exType = o.exType || ''; this.target = o.target === undefined ? null : o.target; this.ttype = o.ttype || '';
    this.terminating = !!o.terminating; this.scriptTerminating = !!o.scriptTerminating; this.parse = !!o.parse;
    this.pos = o.pos == null ? null : o.pos; this.len = o.len || 0; this.node = o.node || null; this.note = o.note || null;
    this.cmdName = o.cmdName || null; this.src = o.src || null; this.file = o.file || null; this.thrown = !!o.thrown;
  }
}
class BreakSig {} class ContinueSig {} class ReturnSig {}
PSX.PSError = PSError;

/* ================= conversions ================= */
const p2 = n => String(n).padStart(2, '0');
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function fmtNum(n) {
  if (typeof n !== 'number') return String(n);
  if (Number.isNaN(n)) return 'NaN';
  if (!Number.isFinite(n)) return n > 0 ? 'Infinity' : '-Infinity';
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toPrecision(15)));
}
function h12(d) { return d.getHours() % 12 || 12; }
function ampm(d) { return d.getHours() < 12 ? 'AM' : 'PM'; }
function fmtDateG(d) { return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${h12(d)}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${ampm(d)}`; }
function fmtDateLong(d) { return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} ${h12(d)}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${ampm(d)}`; }
function fmtDateInv(d) { return `${p2(d.getMonth() + 1)}/${p2(d.getDate())}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; }
function fmtDateShort(d) { return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`; }
function fmtDateCustom(d, f) {
  if (f === 'd') return fmtDateShort(d);
  if (f === 'D') return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  if (f === 'g') return `${fmtDateShort(d)} ${h12(d)}:${p2(d.getMinutes())} ${ampm(d)}`;
  if (f === 'G') return fmtDateG(d);
  if (f === 's') return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  if (f === 'o' || f === 'O') return d.toISOString();
  const tok = { yyyy: d.getFullYear(), yy: p2(d.getFullYear() % 100), MMMM: MONTHS[d.getMonth()], MMM: MONTHS[d.getMonth()].slice(0, 3), MM: p2(d.getMonth() + 1), M: d.getMonth() + 1, dddd: DAYS[d.getDay()], ddd: DAYS[d.getDay()].slice(0, 3), dd: p2(d.getDate()), d: d.getDate(), HH: p2(d.getHours()), H: d.getHours(), hh: p2(h12(d)), h: h12(d), mm: p2(d.getMinutes()), m: d.getMinutes(), ss: p2(d.getSeconds()), s: d.getSeconds(), tt: ampm(d) };
  return f.replace(/yyyy|yy|MMMM|MMM|MM|M|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|tt|'[^']*'|\\./g, t => t[0] === "'" ? t.slice(1, -1) : t[0] === '\\' ? t[1] : String(tok[t]));
}
function tsStr(ts) {
  let ms = Math.round(ts.ms); const neg = ms < 0; if (neg) ms = -ms;
  const d = Math.floor(ms / 864e5); ms -= d * 864e5; const h = Math.floor(ms / 36e5); ms -= h * 36e5;
  const m = Math.floor(ms / 6e4); ms -= m * 6e4; const s = Math.floor(ms / 1e3); ms -= s * 1e3;
  let out = (neg ? '-' : '') + (d ? d + '.' : '') + p2(h) + ':' + p2(m) + ':' + p2(s);
  if (ms) out += '.' + String(ms * 10000).padStart(7, '0');
  return out;
}
function parseTs(s) {
  s = String(s).trim();
  let m = /^(-)?(?:(\d+)\.)?(\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,7}))?)?$/.exec(s);
  if (m) { const ms = ((+(m[2] || 0)) * 864e5) + (+m[3]) * 36e5 + (+m[4]) * 6e4 + (+(m[5] || 0)) * 1e3 + (m[6] ? +(m[6].padEnd(7, '0')) / 1e4 : 0); return new TimeSpan(m[1] ? -ms : ms); }
  m = /^(-)?(\d+)$/.exec(s);
  if (m) return new TimeSpan((m[1] ? -1 : 1) * (+m[2]) * 864e5);
  return null;
}
const NUMRE = /^[+-]?(?:0x[0-9a-f]+|(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)(?:kb|mb|gb|tb|pb)?$/i;
function numLit(s) {
  s = String(s).trim();
  if (!NUMRE.test(s)) return null;
  let mult = 1; const mm = /(kb|mb|gb|tb|pb)$/i.exec(s);
  if (mm) { mult = Math.pow(1024, ['kb', 'mb', 'gb', 'tb', 'pb'].indexOf(lc(mm[1])) + 1); s = s.slice(0, -2); }
  let neg = false; if (s[0] === '-') { neg = true; s = s.slice(1); } else if (s[0] === '+') s = s.slice(1);
  const v = /^0x/i.test(s) ? parseInt(s, 16) : parseFloat(s);
  return (neg ? -v : v) * mult;
}
function toDate(v) {
  if (v instanceof Date) return v;
  if (v == null) return null;
  if (Array.isArray(v) && v.length === 1) return toDate(v[0]);
  if (typeof v === 'string') {
    const s = v.trim();
    let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i.exec(s);
    if (m) { let h = +(m[4] || 0); if (m[7]) { if (/pm/i.test(m[7]) && h < 12) h += 12; if (/am/i.test(m[7]) && h === 12) h = 0; } return new Date(+m[3], +m[1] - 1, +m[2], h, +(m[5] || 0), +(m[6] || 0)); }
    m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    const t = Date.parse(s); if (!Number.isNaN(t)) return new Date(t);
    return null;
  }
  return null;
}
function toStr(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (typeof v === 'number') return fmtNum(v);
  if (v instanceof Date) return fmtDateInv(v);
  if (Array.isArray(v)) return v.map(toStr).join(' ');
  if (v instanceof TimeSpan) return tsStr(v);
  if (v instanceof ScriptBlock) return v.text;
  if (v instanceof Hashtable) return 'System.Collections.Hashtable';
  if (v instanceof SecureString) return 'System.Security.SecureString';
  if (v instanceof TypeLit) return v.name;
  if (isObj(v)) {
    if (v[STR]) return v[STR](v);
    const t = v[T];
    if (t === 'System.Management.Automation.PSCustomObject' || t.startsWith('Selected.')) return '@{' + Object.keys(v).map(k => k + '=' + toStr(v[k])).join('; ') + '}';
    return t.replace(/^Deserialized\./, '');
  }
  return String(v);
}
function toNum(v, strict) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v == null) return 0;
  if (typeof v === 'string') { if (v.trim() === '') return 0; const n = numLit(v); if (n !== null) return n; }
  if (Array.isArray(v) && v.length === 1) return toNum(v[0], strict);
  if (v instanceof TimeSpan) return v.ms * 1e4;
  if (strict) throw new PSError(`Cannot convert value "${toStr(v)}" to type "System.Int32". Error: "Input string was not in a correct format."`, { category: 'InvalidArgument', errorId: 'InvalidCastFromStringToInteger', terminating: true });
  return NaN;
}
function truthy(v) {
  if (v == null) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v.length > 0;
  if (Array.isArray(v)) return v.length === 0 ? false : v.length === 1 ? truthy(v[0]) : true;
  return true;
}
const toArr = v => v == null ? [] : Array.isArray(v) ? v : [v];
const collapse = a => !a || a.length === 0 ? null : a.length === 1 ? a[0] : a;
const unroll = v => v == null ? [] : Array.isArray(v) ? v.slice() : [v];
function roundEven(x, d) {
  const f = Math.pow(10, d || 0), y = x * f, r = Math.round(y);
  const diff = Math.abs(y - Math.trunc(y));
  if (Math.abs(diff - 0.5) < 1e-9) { const fl = Math.floor(y); return (fl % 2 === 0 ? fl : fl + 1) / f; }
  return r / f;
}
Object.assign(PSX, { fmtNum, fmtDateG, fmtDateLong, fmtDateInv, fmtDateShort, fmtDateCustom, tsStr, parseTs, numLit, toDate, toStr, toNum, truthy, toArr, collapse, unroll, roundEven, NUMRE });

function typeName(v) {
  if (v == null) return 'null';
  if (typeof v === 'string') return 'System.String';
  if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) < 2147483648 ? 'System.Int32' : 'System.Double';
  if (typeof v === 'boolean') return 'System.Boolean';
  if (v instanceof Date) return 'System.DateTime';
  if (Array.isArray(v)) return 'System.Object[]';
  if (v instanceof TimeSpan) return 'System.TimeSpan';
  if (v instanceof ScriptBlock) return 'System.Management.Automation.ScriptBlock';
  if (v instanceof Hashtable) return v.ordered ? 'System.Collections.Specialized.OrderedDictionary' : 'System.Collections.Hashtable';
  if (v instanceof SecureString) return 'System.Security.SecureString';
  if (v instanceof TypeLit) return 'System.RuntimeType';
  if (isObj(v)) return v[T];
  return 'System.Object';
}
PSX.typeName = typeName;
const BASETYPES = { 'System.String': 'System.Object', 'System.Int32': 'System.ValueType', 'System.Double': 'System.ValueType', 'System.Boolean': 'System.ValueType', 'System.DateTime': 'System.ValueType', 'System.TimeSpan': 'System.ValueType', 'System.Object[]': 'System.Array', 'System.Collections.Hashtable': 'System.Object' };
function typeInfo(v) {
  const full = typeName(v), name = full.split('.').pop().replace(/^Object\[\]$/, 'Object[]');
  return mk('System.RuntimeType', { IsPublic: true, IsSerial: !isObj(v) || /PSCustomObject/.test(full), Name: name, BaseType: BASETYPES[full] || 'System.Object', FullName: full }, { str: () => full });
}

/* ================= comparison & operators ================= */
function strCmp(a, b) { const x = lc(a), y = lc(b); return x < y ? -1 : x > y ? 1 : 0; }
function cmp(a, b) {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (typeof a === 'number') { const nb = typeof b === 'number' ? b : (typeof b === 'boolean' ? +b : numLit(toStr(b))); if (nb === null || Number.isNaN(nb)) return strCmp(fmtNum(a), toStr(b)); return a < nb ? -1 : a > nb ? 1 : 0; }
  if (typeof a === 'boolean') { const bb = truthy(b); return a === bb ? 0 : (a ? 1 : -1); }
  if (a instanceof Date) { const db = toDate(b); if (!db) return strCmp(toStr(a), toStr(b)); const d = a - db; return d < 0 ? -1 : d > 0 ? 1 : 0; }
  if (a instanceof TimeSpan) { const tb = b instanceof TimeSpan ? b : parseTs(toStr(b)); if (!tb) return NaN; return a.ms < tb.ms ? -1 : a.ms > tb.ms ? 1 : 0; }
  if (typeof a === 'string') return strCmp(a, toStr(b));
  if (a === b) return 0;
  if (isObj(a) && isObj(b) && a[SRC] && a[SRC] === b[SRC]) return 0;
  return strCmp(toStr(a), toStr(b));
}
function eq(a, b) {
  if (isObj(a) && isObj(b)) return a === b || (a[SRC] !== undefined && a[SRC] === b[SRC]);
  if (isObj(a) && !a[STR]) return false;
  return cmp(a, b) === 0;
}
function wild(p) {
  let r = '^';
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '*') r += '.*'; else if (c === '?') r += '.';
    else if (c === '[') { const j = p.indexOf(']', i); if (j > i) { r += p.slice(i, j + 1); i = j; } else r += '\\['; }
    else if (c === '`' && i + 1 < p.length) { r += p[i + 1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); i++; }
    else r += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(r + '$', 'is');
}
const isWild = s => /[*?[]/.test(String(s));
PSX.wild = wild; PSX.isWild = isWild; PSX.cmp = cmp; PSX.eq = eq;
function regex(p, flags) { try { return new RegExp(toStr(p), flags || 'i'); } catch (e) { throw new PSError(`The regular expression pattern ${toStr(p)} is not valid.`, { category: 'InvalidOperation', errorId: 'InvalidRegularExpression', terminating: true }); } }

function scalarOp(op, l, r, I) {
  switch (op) {
    case '-eq': case '-ieq': return eq(l, r);
    case '-ne': case '-ine': return !eq(l, r);
    case '-ceq': return toStr(l) === toStr(r);
    case '-cne': return toStr(l) !== toStr(r);
    case '-gt': return cmp(l, r) > 0;
    case '-ge': return cmp(l, r) >= 0;
    case '-lt': return cmp(l, r) < 0;
    case '-le': return cmp(l, r) <= 0;
    case '-like': case '-ilike': return wild(toStr(r)).test(toStr(l));
    case '-notlike': return !wild(toStr(r)).test(toStr(l));
    case '-clike': return new RegExp(wild(toStr(r)).source, 's').test(toStr(l));
    case '-match': case '-imatch': case '-cmatch': {
      const m = regex(r, op === '-cmatch' ? '' : 'i').exec(toStr(l));
      if (m && I) { const h = new Hashtable(); m.forEach((x, i) => { if (x !== undefined) h.set(String(i), x); }); if (m.groups) for (const k in m.groups) if (m.groups[k] !== undefined) h.set(k, m.groups[k]); I.matches = h; }
      return !!m;
    }
    case '-notmatch': return !regex(r).test(toStr(l));
  }
  return false;
}
function binop(op, l, r, I) {
  switch (op) {
    case '-eq': case '-ne': case '-gt': case '-ge': case '-lt': case '-le': case '-like': case '-notlike': case '-match': case '-notmatch':
    case '-ieq': case '-ine': case '-ceq': case '-cne': case '-ilike': case '-clike': case '-imatch': case '-cmatch':
      if (Array.isArray(l)) return l.filter(x => scalarOp(op, x, r, null));
      return scalarOp(op, l, r, I);
    case '-contains': case '-icontains': return toArr(l).some(x => eq(x, r));
    case '-notcontains': return !toArr(l).some(x => eq(x, r));
    case '-in': return toArr(r).some(x => eq(x, l));
    case '-notin': return !toArr(r).some(x => eq(x, l));
    case '-replace': case '-ireplace': {
      const rr = toArr(r); const re = regex(rr[0], 'gi'); const rep = rr.length > 1 ? toStr(rr[1]) : '';
      const f = s => toStr(s).replace(re, rep);
      return Array.isArray(l) ? l.map(f) : f(l);
    }
    case '-split': { const parts = toArr(l).flatMap(s => toStr(s).split(regex(r, 'i'))); return parts; }
    case '-join': return toArr(l).map(toStr).join(toStr(r));
    case '-f': return psFormat(toStr(l), toArr(r));
    case '-is': case '-isnot': { const res = isType(l, r instanceof TypeLit ? r.name : toStr(r)); return op === '-is' ? res : !res; }
    case '-as': try { return cast(l, r instanceof TypeLit ? r.name : toStr(r)); } catch (e) { return null; }
    case '+': return add(l, r);
    case '-': return sub(l, r);
    case '*': return mul(l, r);
    case '/': { const a = toNum(l, true), b = toNum(r, true); if (b === 0) throw new PSError('Attempted to divide by zero.', { category: 'NotSpecified', errorId: 'RuntimeException', exType: 'RuntimeException', terminating: true }); return a / b; }
    case '%': { const a = toNum(l, true), b = toNum(r, true); return a % b; }
  }
  throw new PSError(`Unexpected operator '${op}'.`, { terminating: true });
}
function opFail(name, l) { return new PSError(`Method invocation failed because [${typeName(l)}] does not contain a method named '${name}'.`, { category: 'InvalidOperation', errorId: 'MethodNotFound', exType: 'RuntimeException', terminating: true }); }
function add(l, r) {
  if (Array.isArray(l)) return l.concat(Array.isArray(r) ? r : [r]);
  if (l == null) return Array.isArray(r) ? r.slice() : r;
  if (typeof l === 'string') return l + toStr(r);
  if (typeof l === 'number' || typeof l === 'boolean') { if (r instanceof Date) throw opFail('op_Addition', l); const n = toNum(r, true); return toNum(l) + n; }
  if (l instanceof Date) { if (r instanceof TimeSpan) return new Date(l.getTime() + r.ms); throw opFail('op_Addition', l); }
  if (l instanceof TimeSpan && r instanceof TimeSpan) return new TimeSpan(l.ms + r.ms);
  if (l instanceof Hashtable && r instanceof Hashtable) { const h = new Hashtable(l.ordered); l.entries().forEach(e => h.set(e.k, e.v)); for (const e of r.entries()) { if (h.has(e.k)) throw new PSError(`Item has already been added. Key in dictionary: '${e.k}'`, { terminating: true }); h.set(e.k, e.v); } return h; }
  throw opFail('op_Addition', l);
}
function sub(l, r) {
  if (l instanceof Date) { if (r instanceof Date) return new TimeSpan(l - r); if (r instanceof TimeSpan) return new Date(l.getTime() - r.ms); throw opFail('op_Subtraction', l); }
  if (l instanceof TimeSpan && r instanceof TimeSpan) return new TimeSpan(l.ms - r.ms);
  if (l == null) return -toNum(r, true);
  if (typeof l === 'number' || typeof l === 'boolean' || typeof l === 'string') return toNum(l, true) - toNum(r, true);
  throw opFail('op_Subtraction', l);
}
function mul(l, r) {
  if (typeof l === 'string') return l.repeat(Math.max(0, toNum(r, true)));
  if (Array.isArray(l)) { let out = []; for (let i = 0; i < toNum(r, true); i++) out = out.concat(l); return out; }
  return toNum(l, true) * toNum(r, true);
}
function isType(v, name) {
  const n = normType(name);
  switch (n) {
    case 'string': return typeof v === 'string';
    case 'int': return typeof v === 'number' && Number.isInteger(v);
    case 'double': return typeof v === 'number';
    case 'bool': return typeof v === 'boolean';
    case 'datetime': return v instanceof Date;
    case 'array': return Array.isArray(v);
    case 'hashtable': return v instanceof Hashtable;
    case 'scriptblock': return v instanceof ScriptBlock;
    case 'timespan': return v instanceof TimeSpan;
    case 'pscustomobject': return isObj(v);
  }
  return isObj(v) && lc(v[T]).endsWith(lc(name));
}
function fmtSpec(v, spec) {
  if (v instanceof Date) return fmtDateCustom(v, spec);
  const m = /^([NnFfPpDdXxCc])(\d*)$/.exec(spec);
  if (m && (typeof v === 'number' || numLit(toStr(v)) !== null)) {
    const n = typeof v === 'number' ? v : numLit(toStr(v)); const k = m[2] === '' ? null : +m[2];
    switch (m[1].toUpperCase()) {
      case 'N': return roundEven(n, k == null ? 2 : k).toLocaleString('en-US', { minimumFractionDigits: k == null ? 2 : k, maximumFractionDigits: k == null ? 2 : k });
      case 'F': return roundEven(n, k == null ? 2 : k).toFixed(k == null ? 2 : k);
      case 'P': return roundEven(n * 100, k == null ? 2 : k).toFixed(k == null ? 2 : k) + ' %';
      case 'D': return String(Math.trunc(n)).padStart(k || 0, '0');
      case 'X': return Math.trunc(n).toString(16)[m[1] === 'X' ? 'toUpperCase' : 'toLowerCase']().padStart(k || 0, '0');
      case 'C': return '$' + roundEven(n, k == null ? 2 : k).toLocaleString('en-US', { minimumFractionDigits: k == null ? 2 : k });
    }
  }
  if (/^[0#.,]+$/.test(spec) && typeof v === 'number') { const dec = (spec.split('.')[1] || '').length; return roundEven(v, dec).toLocaleString('en-US', { minimumFractionDigits: (spec.split('.')[1] || '').replace(/#/g, '').length, maximumFractionDigits: dec, useGrouping: spec.includes(',') }); }
  return toStr(v);
}
function psFormat(fmt, args) {
  return fmt.replace(/\{\{|\}\}|\{(\d+)(?:,(-?\d+))?(?::([^}]*))?\}/g, (m, idx, align, spec) => {
    if (m === '{{') return '{'; if (m === '}}') return '}';
    if (+idx >= args.length) throw new PSError(`Error formatting a string: Index (zero based) must be greater than or equal to zero and less than the size of the argument list..`, { category: 'InvalidOperation', errorId: 'FormatError', terminating: true });
    const v = args[+idx]; let s = spec ? fmtSpec(v, spec) : toStr(v);
    if (align) { const w = +align; s = w < 0 ? s.padEnd(-w) : s.padStart(w); }
    return s;
  });
}
PSX.binop = binop; PSX.psFormat = psFormat;

function normType(n) {
  n = lc(String(n).trim()).replace(/^system\./, '');
  const map = { int: 'int', int32: 'int', long: 'int', int64: 'int', uint32: 'int', byte: 'int', double: 'double', decimal: 'double', single: 'double', float: 'double', string: 'string', bool: 'bool', boolean: 'bool', switch: 'bool', datetime: 'datetime', timespan: 'timespan', array: 'array', 'object[]': 'array', 'string[]': 'string[]', 'int[]': 'int[]', hashtable: 'hashtable', 'collections.hashtable': 'hashtable', ordered: 'ordered', pscustomobject: 'pscustomobject', psobject: 'pscustomobject', 'management.automation.pscustomobject': 'pscustomobject', math: 'math', char: 'char', regex: 'regex', 'text.regularexpressions.regex': 'regex', scriptblock: 'scriptblock', securestring: 'securestring', 'security.securestring': 'securestring', ipaddress: 'ipaddress', 'net.ipaddress': 'ipaddress', void: 'void', environment: 'environment', guid: 'guid', object: 'object', 'io.path': 'path', datetimeoffset: 'datetime', 'collections.arraylist': 'array', 'collections.generic.list[string]': 'array', 'collections.generic.list[object]': 'array', xml: 'xml' };
  return map[n] || n;
}
function cast(v, typeNameRaw) {
  const t = normType(typeNameRaw);
  const fail = (target) => new PSError(`Cannot convert value "${toStr(v)}" to type "${target}". Error: "${t === 'datetime' ? 'String was not recognized as a valid DateTime.' : 'Input string was not in a correct format.'}"`, { category: 'InvalidArgument', errorId: 'InvalidCastParseTargetInvocation', exType: 'RuntimeException', terminating: true });
  switch (t) {
    case 'int': { if (v instanceof Date) throw fail('System.Int32'); const n = typeof v === 'string' ? numLit(v.trim() || '0') : toNum(v); if (n === null || Number.isNaN(n)) throw fail('System.Int32'); return roundEven(n, 0); }
    case 'double': { const n = typeof v === 'string' ? numLit(v.trim() || '0') : toNum(v); if (n === null || Number.isNaN(n)) throw fail('System.Double'); return n; }
    case 'string': return v == null ? '' : toStr(v);
    case 'bool': return truthy(v);
    case 'datetime': { const d = toDate(v); if (!d) throw fail('System.DateTime'); return d; }
    case 'timespan': { if (v instanceof TimeSpan) return v; if (typeof v === 'number') return new TimeSpan(v / 1e4); const ts = parseTs(toStr(v)); if (!ts) throw fail('System.TimeSpan'); return ts; }
    case 'array': return toArr(v).slice();
    case 'string[]': return toArr(v).map(toStr);
    case 'int[]': return toArr(v).map(x => cast(x, 'int'));
    case 'hashtable': if (v instanceof Hashtable) return v; throw fail('System.Collections.Hashtable');
    case 'ordered': if (v instanceof Hashtable) { v.ordered = true; return v; } throw fail('System.Collections.Specialized.OrderedDictionary');
    case 'pscustomobject': if (v instanceof Hashtable) { const p = {}; v.entries().forEach(e => { p[e.k] = e.v; }); return mk('System.Management.Automation.PSCustomObject', p); } return v;
    case 'char': return toStr(v).charAt(0);
    case 'regex': return toStr(v);
    case 'scriptblock': if (v instanceof ScriptBlock) return v; throw fail('System.Management.Automation.ScriptBlock');
    case 'securestring': if (v instanceof SecureString) return v; throw fail('System.Security.SecureString');
    case 'ipaddress': { const s = toStr(v); if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(s) || s.split('.').some(x => +x > 255)) throw fail('System.Net.IPAddress'); return mk('System.Net.IPAddress', { Address: s.split('.').reduce((a, x, i) => a + (+x) * Math.pow(256, i), 0), AddressFamily: 'InterNetwork', IPAddressToString: s }, { str: () => s }); }
    case 'void': return null;
    case 'object': return v;
    case 'guid': return toStr(v);
    case 'xml': throw new PSError('המרה ל-[xml] לא נתמכת במסוף האימון.', { terminating: true });
  }
  throw new PSError(`Unable to find type [${typeNameRaw}].`, { category: 'InvalidOperation', errorId: 'TypeNotFound', exType: 'RuntimeException', terminating: true, target: typeNameRaw });
}
PSX.cast = cast; PSX.normType = normType;

/* ================= members ================= */
function findKey(o, name) {
  if (Object.prototype.hasOwnProperty.call(o, name)) return name;
  const n = lc(name);
  for (const k of Object.keys(o)) if (lc(k) === n) return k;
  return undefined;
}
PSX.findKey = findKey;
function dateProp(d, n) {
  switch (n) {
    case 'year': return d.getFullYear(); case 'month': return d.getMonth() + 1; case 'day': return d.getDate();
    case 'hour': return d.getHours(); case 'minute': return d.getMinutes(); case 'second': return d.getSeconds(); case 'millisecond': return d.getMilliseconds();
    case 'dayofweek': return DAYS[d.getDay()]; case 'dayofyear': return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
    case 'date': { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
    case 'ticks': return d.getTime() * 1e4 + 621355968000000000;
    case 'timeofday': return new TimeSpan(d.getHours() * 36e5 + d.getMinutes() * 6e4 + d.getSeconds() * 1e3);
    case 'kind': return 'Local'; case 'count': case 'length': return 1;
  }
  return null;
}
function tsProp(t, n) {
  const ms = t.ms, sg = ms < 0 ? -1 : 1, a = Math.abs(ms);
  switch (n) {
    case 'days': return sg * Math.floor(a / 864e5); case 'hours': return sg * Math.floor(a % 864e5 / 36e5);
    case 'minutes': return sg * Math.floor(a % 36e5 / 6e4); case 'seconds': return sg * Math.floor(a % 6e4 / 1e3);
    case 'milliseconds': return sg * Math.floor(a % 1e3); case 'ticks': return ms * 1e4;
    case 'totaldays': return ms / 864e5; case 'totalhours': return ms / 36e5; case 'totalminutes': return ms / 6e4; case 'totalseconds': return ms / 1e3; case 'totalmilliseconds': return ms;
    case 'count': case 'length': return 1;
  }
  return null;
}
function getProp(v, name) {
  if (v == null) return null;
  const n = lc(name);
  if (Array.isArray(v)) {
    if (n === 'count' || n === 'length' || n === 'longlength') return v.length;
    const out = [];
    for (const x of v) { const pv = getProp(x, name); if (Array.isArray(pv)) out.push(...pv); else if (pv != null) out.push(pv); }
    return out.length === 0 ? null : out.length === 1 ? out[0] : out;
  }
  if (typeof v === 'string') return n === 'length' ? v.length : n === 'count' ? 1 : null;
  if (v instanceof Date) return dateProp(v, n);
  if (v instanceof TimeSpan) return tsProp(v, n);
  if (v instanceof Hashtable) { if (v.has(name)) return v.get(name); if (n === 'count') return v.size; if (n === 'keys') return v.keys(); if (n === 'values') return v.values(); return null; }
  if (v instanceof ScriptBlock) return n === 'ast' || n === 'text' ? v.text : null;
  if (v instanceof TypeLit) { if (n === 'name') return v.name.split('.').pop(); if (n === 'fullname') return v.name; return null; }
  if (v instanceof SecureString) return n === 'length' ? v.length : null;
  if (isObj(v)) {
    const k = findKey(v, name); if (k !== undefined) return v[k];
    if (n === 'psobject') return psobjectInfo(v);
    if (n === 'count' || n === 'length') return 1;
    return null;
  }
  if (n === 'count' || n === 'length') return 1;
  return null;
}
function psobjectInfo(o) {
  const props = Object.keys(o).map(k => mk('System.Management.Automation.PSNoteProperty', { Name: k, Value: o[k], MemberType: 'NoteProperty', TypeNameOfValue: typeName(o[k]) }));
  return mk('System.Management.Automation.PSObject', { Properties: props, TypeNames: [o[T], 'System.Object'] });
}
function setProp(o, name, val) {
  if (o instanceof Hashtable) { o.set(name, val); return; }
  if (isObj(o)) { const k = findKey(o, name); o[k === undefined ? name : k] = val; return; }
  if (o == null) throw new PSError(`The property '${name}' cannot be found on this object. Verify that the property exists and can be set.`, { category: 'InvalidOperation', errorId: 'PropertyAssignmentException', exType: 'RuntimeException', terminating: true });
  throw new PSError(`'${name}' is a ReadOnly property.`, { category: 'InvalidOperation', errorId: 'PropertyAssignmentException', terminating: true });
}
PSX.getProp = getProp; PSX.setProp = setProp;

function callMethod(v, name, args, I) {
  const n = lc(name);
  if (n === 'gettype') return typeInfo(v);
  if (n === 'tostring') {
    if (v instanceof Date && args.length) return fmtDateCustom(v, toStr(args[0]));
    if (typeof v === 'number' && args.length) return fmtSpec(v, toStr(args[0]));
    if (v instanceof Date) return fmtDateG(v);
    return toStr(v);
  }
  if (n === 'equals') return eq(v, args[0]);
  if (n === 'gethashcode') return 46104728;
  if (typeof v === 'string') {
    const s = v;
    switch (n) {
      case 'toupper': case 'toupperinvariant': return s.toUpperCase();
      case 'tolower': case 'tolowerinvariant': return s.toLowerCase();
      case 'trim': case 'trimstart': case 'trimend': {
        const chars = args.length ? toArr(args[0]).map(toStr).join('') : ' \t\r\n';
        const set = new Set(chars.split('')); let a = 0, b = s.length;
        if (n !== 'trimend') while (a < b && set.has(s[a])) a++;
        if (n !== 'trimstart') while (b > a && set.has(s[b - 1])) b--;
        return s.slice(a, b);
      }
      case 'split': { const seps = args.length ? toArr(args[0]).map(toStr).join('') : ' '; const out = []; let cur = ''; for (const c of s) { if (seps.includes(c)) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }
      case 'replace': return s.split(toStr(args[0])).join(toStr(args[1]));
      case 'contains': return s.includes(toStr(args[0]));
      case 'startswith': return s.startsWith(toStr(args[0]));
      case 'endswith': return s.endsWith(toStr(args[0]));
      case 'indexof': return s.indexOf(toStr(args[0]));
      case 'lastindexof': return s.lastIndexOf(toStr(args[0]));
      case 'substring': { const a = toNum(args[0]); if (a > s.length) throw new PSError(`Exception calling "Substring" with "${args.length}" argument(s): "startIndex cannot be larger than length of string."`, { terminating: true, category: 'NotSpecified', errorId: 'ArgumentOutOfRangeException' }); return args.length > 1 ? s.substr(a, toNum(args[1])) : s.slice(a); }
      case 'padleft': return s.padStart(toNum(args[0]), args[1] != null ? toStr(args[1]) : ' ');
      case 'padright': return s.padEnd(toNum(args[0]), args[1] != null ? toStr(args[1]) : ' ');
      case 'tochararray': return s.split('');
      case 'insert': return s.slice(0, toNum(args[0])) + toStr(args[1]) + s.slice(toNum(args[0]));
      case 'remove': return s.slice(0, toNum(args[0])) + (args.length > 1 ? s.slice(toNum(args[0]) + toNum(args[1])) : '');
    }
  }
  if (v instanceof Date) {
    const t = v.getTime(), x = toNum(args[0]);
    switch (n) {
      case 'adddays': return new Date(t + x * 864e5);
      case 'addhours': return new Date(t + x * 36e5);
      case 'addminutes': return new Date(t + x * 6e4);
      case 'addseconds': return new Date(t + x * 1e3);
      case 'addmilliseconds': return new Date(t + x);
      case 'addmonths': { const d = new Date(v); d.setMonth(d.getMonth() + x); return d; }
      case 'addyears': { const d = new Date(v); d.setFullYear(d.getFullYear() + x); return d; }
      case 'add': return args[0] instanceof TimeSpan ? new Date(t + args[0].ms) : v;
      case 'subtract': return args[0] instanceof Date ? new TimeSpan(t - args[0]) : args[0] instanceof TimeSpan ? new Date(t - args[0].ms) : v;
      case 'toshortdatestring': return fmtDateShort(v);
      case 'tolongdatestring': return `${DAYS[v.getDay()]}, ${MONTHS[v.getMonth()]} ${v.getDate()}, ${v.getFullYear()}`;
      case 'toshorttimestring': return `${h12(v)}:${p2(v.getMinutes())} ${ampm(v)}`;
      case 'tolongtimestring': return `${h12(v)}:${p2(v.getMinutes())}:${p2(v.getSeconds())} ${ampm(v)}`;
      case 'touniversaltime': case 'tolocaltime': return new Date(v);
      case 'tofiletime': case 'tofiletimeutc': return t * 1e4 + 116444736000000000;
    }
  }
  if (v instanceof TimeSpan) {
    switch (n) { case 'add': return new TimeSpan(v.ms + (args[0] instanceof TimeSpan ? args[0].ms : 0)); case 'subtract': return new TimeSpan(v.ms - (args[0] instanceof TimeSpan ? args[0].ms : 0)); case 'negate': return new TimeSpan(-v.ms); case 'duration': return new TimeSpan(Math.abs(v.ms)); }
  }
  if (Array.isArray(v)) {
    switch (n) {
      case 'contains': return v.some(x => x === args[0] || (typeof x !== 'object' && toStr(x) === toStr(args[0]) && typeof x === typeof args[0]));
      case 'indexof': return v.findIndex(x => eq(x, args[0]));
      case 'where': { if (!(args[0] instanceof ScriptBlock)) break; return v.filter(x => truthy(collapse(I.invokeSB(args[0], I.curScope, x)))); }
      case 'foreach': { if (args[0] instanceof ScriptBlock) return v.flatMap(x => I.invokeSB(args[0], I.curScope, x)); return v.map(x => getProp(x, toStr(args[0]))); }
      case 'add': throw new PSError('Exception calling "Add" with "1" argument(s): "Collection was of a fixed size."', { terminating: true, category: 'NotSpecified', errorId: 'NotSupportedException', note: 'מערך ב-PowerShell בגודל קבוע. משתמשים ב- $list += $item' });
    }
  }
  if (v instanceof Hashtable) {
    switch (n) {
      case 'containskey': return v.has(toStr(args[0]));
      case 'containsvalue': return v.values().some(x => eq(x, args[0]));
      case 'add': if (v.has(toStr(args[0]))) throw new PSError(`Exception calling "Add" with "2" argument(s): "Item has already been added. Key in dictionary: '${toStr(args[0])}'  Key being added: '${toStr(args[0])}'"`, { terminating: true, category: 'NotSpecified', errorId: 'ArgumentException' }); v.set(toStr(args[0]), args[1]); return null;
      case 'remove': v.del(toStr(args[0])); return null;
      case 'clear': v.m.clear(); return null;
    }
  }
  if (v instanceof ScriptBlock && n === 'invoke') return collapse(I.invokeSB(v, I.curScope, undefined, { args }));
  if (isObj(v) && v[MTH] && v[MTH][n]) return v[MTH][n](args, I, v);
  throw new PSError(`Method invocation failed because [${typeName(v)}] does not contain a method named '${name}'.`, { category: 'InvalidOperation', errorId: 'MethodNotFound', exType: 'RuntimeException', terminating: true, target: name, note: isObj(v) && /^Deserialized\./.test(v[T]) ? 'אובייקט שחזר ממחשב מרוחק הוא עותק בלבד, בלי מתודות. מריצים את הפעולה בתוך ה-ScriptBlock.' : null });
}
function staticMember(tname, member, args, I) {
  const t = normType(tname), m = lc(member);
  if (t === 'datetime') { if (m === 'now') return new Date(); if (m === 'today') { const d = new Date(); d.setHours(0, 0, 0, 0); return d; } if (m === 'parse' && args) { const d = toDate(args[0]); if (!d) throw new PSError(`Exception calling "Parse" with "1" argument(s): "String was not recognized as a valid DateTime."`, { terminating: true, errorId: 'FormatException' }); return d; } if (m === 'utcnow') return new Date(); if (m === 'daysinmonth' && args) return new Date(toNum(args[0]), toNum(args[1]), 0).getDate(); }
  if (t === 'math' && args) {
    const a = args.map(x => toNum(x));
    switch (m) { case 'round': return roundEven(a[0], a[1] || 0); case 'floor': return Math.floor(a[0]); case 'ceiling': return Math.ceil(a[0]); case 'abs': return Math.abs(a[0]); case 'max': return Math.max(a[0], a[1]); case 'min': return Math.min(a[0], a[1]); case 'pow': return Math.pow(a[0], a[1]); case 'sqrt': return Math.sqrt(a[0]); case 'truncate': return Math.trunc(a[0]); }
  }
  if (t === 'math' && m === 'pi') return Math.PI;
  if (t === 'string') { if (m === 'empty') return ''; if (args) { if (m === 'isnullorempty') return args[0] == null || toStr(args[0]) === ''; if (m === 'isnullorwhitespace') return args[0] == null || toStr(args[0]).trim() === ''; if (m === 'join') return toArr(args.length > 2 ? args.slice(1) : args[1]).map(toStr).join(toStr(args[0])); if (m === 'concat') return args.map(toStr).join(''); } }
  if (t === 'int') { if (m === 'maxvalue') return 2147483647; if (m === 'minvalue') return -2147483648; if (m === 'parse' && args) return cast(args[0], 'int'); }
  if (t === 'environment') { if (m === 'machinename') return I ? I.ctxMachine() : 'DC01'; if (m === 'username') return 'Administrator'; if (m === 'userdomainname') return 'CORP'; if (m === 'newline') return '\n'; if (m === 'osversion') return 'Microsoft Windows NT 10.0.20348.0'; }
  if (t === 'guid' && m === 'newguid') { const h = () => Math.floor(Math.random() * 65536).toString(16).padStart(4, '0'); return `${h()}${h()}-${h()}-4${h().slice(1)}-a${h().slice(1)}-${h()}${h()}${h()}`; }
  if (t === 'timespan' && args) { if (m === 'fromdays') return new TimeSpan(toNum(args[0]) * 864e5); if (m === 'fromhours') return new TimeSpan(toNum(args[0]) * 36e5); if (m === 'fromminutes') return new TimeSpan(toNum(args[0]) * 6e4); }
  if (t === 'path' && args) { const s = toStr(args[0]); if (m === 'getfilename') return s.split('\\').pop(); if (m === 'getextension') { const f = s.split('\\').pop(); const i = f.lastIndexOf('.'); return i >= 0 ? f.slice(i) : ''; } if (m === 'getdirectoryname') return s.split('\\').slice(0, -1).join('\\'); if (m === 'combine') return args.map(toStr).join('\\').replace(/\\\\+/g, '\\'); }
  if (['int', 'double', 'string', 'bool', 'datetime', 'math', 'environment', 'guid', 'timespan', 'path', 'array', 'hashtable', 'char', 'regex'].includes(t)) throw new PSError(`Method invocation failed because [${tname}] does not contain a method named '${member}'.`, { category: 'InvalidOperation', errorId: 'MethodNotFound', exType: 'RuntimeException', terminating: true });
  throw new PSError(`Unable to find type [${tname}].`, { category: 'InvalidOperation', errorId: 'TypeNotFound', exType: 'RuntimeException', terminating: true, target: tname });
}
function indexValue(o, ix) {
  if (o == null) throw new PSError('Cannot index into a null array.', { category: 'InvalidOperation', errorId: 'NullArray', exType: 'RuntimeException', terminating: true });
  if (Array.isArray(ix)) return ix.map(i => indexValue(o, i));
  if (o instanceof Hashtable) return o.get(toStr(ix));
  if (Array.isArray(o)) { let i = toNum(ix); if (i < 0) i += o.length; const v = o[i]; return v === undefined ? null : v; }
  if (typeof o === 'string') { let i = toNum(ix); if (i < 0) i += o.length; return o[i] === undefined ? null : o[i]; }
  if (isObj(o)) { if (typeof ix === 'string') return getProp(o, ix); const i = toNum(ix); return i === 0 || i === -1 ? o : null; }
  const i = toNum(ix); return i === 0 || i === -1 ? o : null;
}
PSX.callMethod = callMethod; PSX.typeInfo = typeInfo;

/* ================= parser ================= */
const isDQ = c => c === '"' || c === '\u201C' || c === '\u201D' || c === '\u201E';
const isSQ = c => c === "'" || c === '\u2018' || c === '\u2019' || c === '\u201A' || c === '\u201B';
const isQ = c => isDQ(c) || isSQ(c);
const isDash = c => c === '-' || c === '\u2013' || c === '\u2014';
const CMPOPS = new Set(['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'like', 'notlike', 'match', 'notmatch', 'contains', 'notcontains', 'in', 'notin', 'replace', 'split', 'join', 'is', 'isnot', 'as', 'ieq', 'ine', 'ceq', 'cne', 'ilike', 'clike', 'imatch', 'cmatch', 'icontains', 'ireplace']);
function escChar(c) { return { n: '\n', t: '\t', r: '\r', '0': '\0', a: '\x07', b: '\b', e: '\x1b', f: '\f', v: '\v' }[c] ?? c; }

class Parser {
  constructor(src) { this.s = src.replace(/\r\n?/g, '\n'); this.i = 0; }
  get c() { return this.s[this.i] || ''; }
  at(k) { return this.s[this.i + k] || ''; }
  eof() { return this.i >= this.s.length; }
  fail(msg, id, pos) { throw new PSError(msg, { parse: true, errorId: id || 'UnexpectedToken', pos: pos == null ? this.i : pos, category: 'ParserError' }); }
  expect(ch, msg) { if (this.c !== ch) this.fail(msg || `Missing '${ch}'.`, ch === ')' ? 'MissingEndParenthesisInExpression' : ch === '}' ? 'MissingEndCurlyBrace' : 'MissingToken'); this.i++; }
  preview() { const m = /^[^\s]+/.exec(this.s.slice(this.i)); return (m ? m[0] : this.c).slice(0, 30); }
  ws(nl) {
    for (;;) {
      const c = this.c;
      if (c === ' ' || c === '\t' || c === '\u00a0' || c === '\ufeff') { this.i++; continue; }
      if (c === '`' && this.at(1) === '\n') { this.i += 2; continue; }
      if (c === '#') { while (!this.eof() && this.c !== '\n') this.i++; continue; }
      if (c === '<' && this.at(1) === '#') { const j = this.s.indexOf('#>', this.i + 2); this.i = j < 0 ? this.s.length : j + 2; continue; }
      if (nl && c === '\n') { this.i++; continue; }
      break;
    }
  }
  kw() { const m = /^([A-Za-z]+)(?![A-Za-z0-9_\-:.\\])/.exec(this.s.slice(this.i, this.i + 24)); return m ? m[1].toLowerCase() : ''; }
  parseProgram() { const stmts = this.statements(null); return { t: 'Block', stmts }; }
  statements(close) {
    const out = [];
    for (;;) {
      this.ws(true);
      if (this.c === ';') { this.i++; continue; }
      if (this.eof()) { if (close) this.fail(close === ')' ? "Missing closing ')' in expression." : "Missing closing '}' in statement block or type definition.", close === ')' ? 'MissingEndParenthesisInExpression' : 'MissingEndCurlyBrace'); break; }
      if (close && this.c === close) break;
      if (this.c === '}' || this.c === ')') this.fail(`Unexpected token '${this.c}' in expression or statement.`, 'UnexpectedToken');
      out.push(this.statement());
      this.ws(false);
      if (this.c === ';' || this.c === '\n') { this.i++; continue; }
      if (this.eof() || (close && this.c === close)) continue;
      this.fail(`Unexpected token '${this.preview()}' in expression or statement.`, 'UnexpectedToken');
    }
    return out;
  }
  endStmt() { const c = this.c; return this.eof() || c === ';' || c === '\n' || c === '}' || c === ')'; }
  statement() {
    const start = this.i, k = this.kw();
    if (k === 'if') return this.ifStmt();
    if (k === 'foreach' && /^foreach\s*\(/i.test(this.s.slice(this.i, this.i + 20))) return this.foreachStmt();
    if (k === 'while') return this.whileStmt();
    if (k === 'try') return this.tryStmt();
    if ((k === 'function' || k === 'filter') && /^\w+\s+[\w-]+/.test(this.s.slice(this.i, this.i + 80))) return this.funcDef();
    if (k === 'param' && /^param\s*\(/i.test(this.s.slice(this.i, this.i + 12))) { this.i += 5; this.ws(true); return { t: 'Param', params: this.paramList(), start, end: this.i }; }
    if (k === 'return' || k === 'throw') { this.i += k.length; this.ws(false); let e = null; if (!this.endStmt()) e = this.pipeline(); return { t: k === 'return' ? 'Return' : 'Throw', e, start, end: this.i }; }
    if (k === 'break' || k === 'continue') { this.i += k.length; return { t: k === 'break' ? 'Break' : 'Continue', start, end: this.i }; }
    if (k === 'exit') { this.i += 4; this.ws(false); if (!this.endStmt()) this.pipeline(); return { t: 'Exit', start, end: this.i }; }
    if (this.c === '$' || this.c === '[') {
      const save = this.i;
      try {
        const lhs = this.unary();
        this.ws(false);
        const m = /^(=(?!=)|\+=|-=|\*=|\/=)/.exec(this.s.slice(this.i, this.i + 2));
        if (m && ['Var', 'Member', 'Index'].includes(lhs.t) || (m && lhs.t === 'Cast' && lhs.e.t === 'Var')) {
          this.i += m[1].length; this.ws(true);
          const rk = this.kw();
          const rhs = (rk === 'if' || rk === 'foreach' || rk === 'try' || rk === 'while') ? this.statement() : this.pipeline();
          return { t: 'Assign', lhs, op: m[1], rhs, start, end: this.i };
        }
      } catch (e) { if (!(e instanceof PSError)) throw e; }
      this.i = save;
    }
    return this.pipeline();
  }
  blockAfter(msg) { this.ws(true); if (this.c !== '{') this.fail(msg, 'MissingStatementBlock'); this.i++; const stmts = this.statements('}'); this.expect('}'); return stmts; }
  ifStmt() {
    const st = this.i; this.i += 2; const clauses = []; let els = null;
    const cond = (kw) => { this.ws(true); this.expect('(', `Missing '(' after '${kw}' in if statement.`); this.ws(true); const c = this.statement(); this.ws(true); this.expect(')', `Missing closing ')' after expression in '${kw}' statement.`); return c; };
    clauses.push({ c: cond('if'), b: this.blockAfter('Missing statement block after if ( condition ).') });
    for (;;) {
      const save = this.i; this.ws(true); const k = this.kw();
      if (k === 'elseif') { this.i += 6; clauses.push({ c: cond('elseif'), b: this.blockAfter('Missing statement block after elseif ( condition ).') }); }
      else if (k === 'else') { this.i += 4; els = this.blockAfter("Missing statement block after 'else' keyword."); break; }
      else { this.i = save; break; }
    }
    return { t: 'If', clauses, els, start: st, end: this.i };
  }
  foreachStmt() {
    const st = this.i; this.i += 7; this.ws(false); this.expect('(', "Missing opening '(' after keyword 'foreach'."); this.ws(true);
    if (this.c !== '$') this.fail("Missing variable name after foreach.", 'MissingVariableNameAfterForeach');
    const v = this.primary(); this.ws(true);
    if (this.kw() !== 'in') this.fail("Missing 'in' after variable in foreach loop.", 'MissingInInForeach');
    this.i += 2; this.ws(true); const coll = this.pipeline(); this.ws(true);
    this.expect(')', "Missing closing ')' after expression in 'foreach' statement.");
    const body = this.blockAfter('Missing statement body in foreach loop.');
    return { t: 'Foreach', v: v.name, coll, body, start: st, end: this.i };
  }
  whileStmt() {
    const st = this.i; this.i += 5; this.ws(true); this.expect('(', "Missing '(' after 'while' in while loop."); this.ws(true);
    const cond = this.statement(); this.ws(true); this.expect(')', "Missing closing ')' after expression in 'while' statement.");
    const body = this.blockAfter('Missing statement body in while loop.');
    return { t: 'While', cond, body, start: st, end: this.i };
  }
  tryStmt() {
    const st = this.i; this.i += 3; const body = this.blockAfter('Missing statement block after try.'); const catches = []; let fin = null;
    for (;;) {
      const save = this.i; this.ws(true); const k = this.kw();
      if (k === 'catch') { this.i += 5; this.ws(false); const types = []; while (this.c === '[') { types.push(this.typeLit().name); this.ws(false); if (this.c === ',') { this.i++; this.ws(false); } } catches.push({ types, b: this.blockAfter('Missing statement block in catch block.') }); }
      else if (k === 'finally') { this.i += 7; fin = this.blockAfter('Missing statement block in finally block.'); break; }
      else { this.i = save; break; }
    }
    if (!catches.length && !fin) this.fail('The Try statement is missing its Catch or Finally block.', 'MissingCatchOrFinally');
    return { t: 'Try', body, catches, fin, start: st, end: this.i };
  }
  funcDef() {
    const st = this.i; const k = this.kw(); this.i += k.length; this.ws(false);
    const name = this.bareword(false); this.ws(true); let params = [];
    if (this.c === '(') { params = this.paramList(); this.ws(true); }
    if (this.c !== '{') this.fail('Missing function body in function declaration.', 'MissingFunctionBody');
    this.i++; this.ws(true);
    while (this.c === '[' && /^\[\s*CmdletBinding/i.test(this.s.slice(this.i, this.i + 20))) { this.typeLit(); this.ws(true); }
    if (this.kw() === 'param') { this.i += 5; this.ws(true); params = this.paramList(); }
    const stmts = this.statements('}'); this.expect('}');
    return { t: 'Func', name, params, stmts, start: st, end: this.i };
  }
  paramList() {
    this.expect('(', "Missing '(' in param block."); const ps = [];
    for (;;) {
      this.ws(true); if (this.c === ')') { this.i++; break; }
      let type = null, mandatory = false;
      while (this.c === '[') { const ty = this.typeLit(); if (/^\s*Parameter/i.test(ty.name)) { if (/Mandatory/i.test(ty.name)) mandatory = true; } else if (!/^\s*(Validate|Alias|CmdletBinding|AllowNull)/i.test(ty.name)) type = ty.name; this.ws(true); }
      if (this.c !== '$') this.fail('Missing variable name in parameter list.', 'MissingVariableName');
      const v = this.primary(); this.ws(true); let def = null;
      if (this.c === '=') { this.i++; this.ws(true); def = this.expr(true); this.ws(true); }
      ps.push({ name: v.name, type, def, mandatory });
      if (this.c === ',') { this.i++; continue; }
      this.ws(true); if (this.c === ')') { this.i++; break; }
      this.fail("Missing ')' in function parameter list.", 'MissingEndParenthesisInFunctionParameterList');
    }
    return ps;
  }
  pipeline() {
    const start = this.i, els = [this.element(true)];
    for (;;) {
      const save = this.i; this.ws(false);
      if (this.c === '|' && this.at(1) !== '|') {
        this.i++; this.ws(true);
        if (this.eof() || '|;)}'.includes(this.c)) this.fail('An empty pipe element is not allowed.', 'EmptyPipeElement');
        els.push(this.element(false));
      } else { this.i = save; break; }
    }
    return { t: 'Pipeline', els, start, end: this.i };
  }
  element(first) {
    this.ws(false);
    const c = this.c, c1 = this.at(1);
    const exprStart = c === '$' || c === '(' || c === '@' || isQ(c) || c === '[' || c === '!' || c === '{' ||
      /[0-9]/.test(c) || (c === '.' && /[0-9]/.test(c1)) || (isDash(c) && (/[0-9.]/.test(c1) || /^[-\u2013\u2014](not|join|split)(?![\w-])/i.test(this.s.slice(this.i, this.i + 8))));
    if (exprStart) {
      if (!first) this.fail('Expressions are only allowed as the first element of a pipeline.', 'ExpressionsMustBeFirstInPipeline');
      const st = this.i; const e = this.expr(false); if (e.start == null) e.start = st; if (e.end == null) e.end = this.i; return e;
    }
    if (!c || c === '|' || c === ';' || c === ')' || c === '}' || c === '\n') this.fail(c ? `Unexpected token '${c}' in expression or statement.` : 'An empty pipe element is not allowed.', 'UnexpectedToken');
    return this.command();
  }
  command() {
    const start = this.i; let name = null, nameExpr = null, dot = false;
    if (this.c === '&') { this.i++; this.ws(false); nameExpr = this.argSingle(); }
    else if (this.c === '.' && /[ \t]/.test(this.at(1))) { this.i++; this.ws(false); dot = true; nameExpr = this.argSingle(); }
    else { name = this.bareword(false); if (!name) this.fail(`Unexpected token '${this.preview()}' in expression or statement.`, 'UnexpectedToken'); }
    const nameEnd = this.i, args = []; let redirect = null;
    for (;;) {
      this.ws(false);
      const c = this.c;
      if (this.eof() || c === '|' || c === ';' || c === '\n' || c === ')' || c === '}') break;
      const ps = this.i;
      if ((c === '>' ) || (/[1-6*]/.test(c) && this.at(1) === '>')) {
        let stream = '1'; if (c !== '>') { stream = c; this.i++; }
        let append = false; this.i++; if (this.c === '>') { append = true; this.i++; }
        if (this.c === '&') { this.i += 2; continue; }
        this.ws(false); const target = this.argSingle();
        if (stream === '1') redirect = { target, append }; else if (!redirect) redirect = { stream, target, discard: true };
        continue;
      }
      if (isDash(c) && /[A-Za-z_]/.test(this.at(1))) {
        this.i++; let n = '';
        while (/[A-Za-z0-9_]/.test(this.c)) { n += this.c; this.i++; }
        if (this.c === ':' && this.at(1) !== '\\') { this.i++; this.ws(false); const v = this.argValue(); args.push({ k: 'p', name: n, val: v, colon: true, start: ps, end: this.i }); continue; }
        if (!this.c || /[\s|;)}]/.test(this.c)) { args.push({ k: 'p', name: n, start: ps, end: this.i }); continue; }
        this.i = ps;
      }
      const v = this.argValue();
      args.push({ k: 'v', e: v, start: ps, end: this.i });
    }
    return { t: 'Command', name, nameExpr, dot, args, redirect, start, nameEnd, end: this.i };
  }
  bareword(argMode) {
    let out = '';
    while (!this.eof()) {
      const c = this.c;
      if (/\s/.test(c) || '|;(){}'.includes(c)) break;
      if (argMode && c === ',') break;
      if (argMode && c === '>' ) break;
      if (c === '`' && this.at(1)) { out += this.at(1); this.i += 2; continue; }
      out += c; this.i++;
    }
    return out;
  }
  argValue() {
    const items = [this.argSingle()];
    for (;;) { const save = this.i; this.ws(false); if (this.c === ',') { this.i++; this.ws(true); items.push(this.argSingle()); } else { this.i = save; break; } }
    return items.length === 1 ? items[0] : { t: 'ArrayLit', items };
  }
  argSingle() {
    const c = this.c, st = this.i;
    if (c === '$' || c === '(' || c === '@' || c === '{' || isQ(c)) return this.postfix(this.primary(), true);
    const w = this.bareword(true);
    if (w === '') this.fail(`Missing argument in parameter list.`, 'MissingArgument');
    if (NUMRE.test(w)) return { t: 'Num', v: numLit(w), start: st, end: this.i };
    if (/\$[A-Za-z_{(]/.test(w)) return { t: 'XStr', parts: expandParts(w), start: st, end: this.i };
    return { t: 'Str', v: w, bare: true, start: st, end: this.i };
  }
  opWord() { const m = /^[-\u2013\u2014]([A-Za-z]+)(?![A-Za-z0-9_])/.exec(this.s.slice(this.i, this.i + 16)); return m ? m[1].toLowerCase() : ''; }
  expr(nc) { return this.logical(nc); }
  logical(nc) {
    let l = this.comparison(nc);
    for (;;) {
      const save = this.i; this.ws(false); const w = this.opWord();
      if (w === 'and' || w === 'or' || w === 'xor') { this.i += w.length + 1; this.ws(true); const r = this.comparison(nc); l = { t: 'Logic', op: w, l, r }; }
      else { this.i = save; return l; }
    }
  }
  comparison(nc) {
    let l = this.additive(nc);
    for (;;) {
      const save = this.i; this.ws(false); const w = this.opWord();
      if (CMPOPS.has(w)) { this.i += w.length + 1; this.ws(true); const r = this.additive(nc); l = { t: 'Bin', op: '-' + w, l, r }; }
      else { this.i = save; return l; }
    }
  }
  additive(nc) {
    let l = this.multiplicative(nc);
    for (;;) {
      const save = this.i; this.ws(false); const c = this.c, c1 = this.at(1);
      if ((c === '+' && c1 !== '=' && c1 !== '+') || (isDash(c) && !/[A-Za-z=\-\u2013\u2014]/.test(c1))) { this.i++; this.ws(true); const r = this.multiplicative(nc); l = { t: 'Bin', op: c === '+' ? '+' : '-', l, r }; }
      else { this.i = save; return l; }
    }
  }
  multiplicative(nc) {
    let l = this.format(nc);
    for (;;) {
      const save = this.i; this.ws(false); const c = this.c;
      if ((c === '*' || c === '/' || c === '%') && this.at(1) !== '=') { this.i++; this.ws(true); const r = this.format(nc); l = { t: 'Bin', op: c, l, r }; }
      else { this.i = save; return l; }
    }
  }
  format(nc) {
    let l = this.range(nc);
    for (;;) {
      const save = this.i; this.ws(false);
      if (this.opWord() === 'f') { this.i += 2; this.ws(true); const r = this.range(nc); l = { t: 'Bin', op: '-f', l, r }; }
      else { this.i = save; return l; }
    }
  }
  range(nc) {
    const l = this.comma(nc);
    const save = this.i; this.ws(false);
    if (this.c === '.' && this.at(1) === '.') { this.i += 2; this.ws(true); const r = this.comma(nc); return { t: 'Range', l, r }; }
    this.i = save; return l;
  }
  comma(nc) {
    const first = this.unary(); if (nc) return first;
    const items = [first];
    for (;;) { const save = this.i; this.ws(false); if (this.c === ',') { this.i++; this.ws(true); items.push(this.unary()); } else { this.i = save; break; } }
    return items.length === 1 ? first : { t: 'ArrayLit', items };
  }
  operandStart() { const c = this.c, c1 = this.at(1); return c === '$' || c === '(' || c === '@' || isQ(c) || c === '[' || /[0-9]/.test(c) || (isDash(c) && /[0-9]/.test(c1)) || c === '{'; }
  unary() {
    this.ws(false);
    const c = this.c, st = this.i;
    if (c === '!') { this.i++; this.ws(false); return { t: 'Not', e: this.unary(), start: st }; }
    const w = this.opWord();
    if (w === 'not') { this.i += 4; this.ws(true); return { t: 'Not', e: this.unary(), start: st }; }
    if (w === 'join') { this.i += 5; this.ws(true); return { t: 'UJoin', e: this.unary(), start: st }; }
    if (w === 'split') { this.i += 6; this.ws(true); return { t: 'USplit', e: this.unary(), start: st }; }
    if (isDash(c) && !/[A-Za-z]/.test(this.at(1))) { this.i++; const e = this.unary(); if (e.t === 'Num') return { t: 'Num', v: -e.v, start: st, end: this.i }; return { t: 'Neg', e, start: st }; }
    if (c === '+' && /[0-9.]/.test(this.at(1))) { this.i++; return this.unary(); }
    if (c === '[') {
      const ty = this.typeLit();
      if (this.c === ':' && this.at(1) === ':') return this.postfix(ty, false);
      const save = this.i; this.ws(false);
      if (this.operandStart()) { const e = this.unary(); return { t: 'Cast', type: ty.name, e, start: st, end: this.i }; }
      this.i = save; return this.postfix(ty, false);
    }
    return this.postfix(this.primary(), false);
  }
  typeLit() {
    const st = this.i; this.i++; let depth = 1, name = '';
    while (!this.eof()) { const c = this.c; if (c === '[') depth++; else if (c === ']') { depth--; if (depth === 0) { this.i++; break; } } name += c; this.i++; }
    if (depth) this.fail('Missing ] at end of type token.', 'EndSquareBracketExpectedAtEndOfType', st);
    return { t: 'Type', name: name.trim(), start: st, end: this.i };
  }
  primary() {
    const st = this.i, c = this.c, c1 = this.at(1);
    if (c === '$') {
      if (c1 === '(') { this.i += 2; const stmts = this.statements(')'); this.expect(')'); return { t: 'Sub', stmts, start: st, end: this.i }; }
      if (c1 === '{') { const j = this.s.indexOf('}', this.i + 2); if (j < 0) this.fail('Missing } in variable name.', 'MissingEndCurlyBrace'); const name = this.s.slice(this.i + 2, j); this.i = j + 1; return { t: 'Var', name, start: st, end: this.i }; }
      const m = /^\$((?:[A-Za-z]+:(?!\\))?[A-Za-z0-9_]+|\?|\^|\$)/.exec(this.s.slice(this.i, this.i + 80));
      if (!m) { this.i++; return { t: 'Str', v: '$', start: st, end: this.i }; }
      this.i += m[0].length; return { t: 'Var', name: m[1], start: st, end: this.i };
    }
    if (c === '@') {
      if (c1 === '(') { this.i += 2; const stmts = this.statements(')'); this.expect(')'); return { t: 'ArrSub', stmts, start: st, end: this.i }; }
      if (c1 === '{') { this.i += 2; return this.hashLit(st); }
      if (isQ(c1)) return this.hereString(st);
      this.fail(`Unrecognized token in source text.`, 'UnrecognizedToken');
    }
    if (c === '(') { this.i++; this.ws(true); const inner = this.statement(); this.ws(true); this.expect(')', "Missing closing ')' in expression."); return { t: 'Paren', e: inner, start: st, end: this.i }; }
    if (c === '{') { this.i++; const bs = this.i; const stmts = this.statements('}'); const text = this.s.slice(bs, this.i); this.expect('}'); return { t: 'SB', stmts, text, start: st, end: this.i }; }
    if (isDQ(c)) return this.dqString();
    if (isSQ(c)) return this.sqString();
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(c1))) {
      const m = /^(?:0x[0-9a-fA-F]+|(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)(?:[kKmMgGtTpP][bB])?/.exec(this.s.slice(this.i));
      this.i += m[0].length; return { t: 'Num', v: numLit(m[0]), start: st, end: this.i };
    }
    if (c === '[') return this.typeLit();
    if (/[A-Za-z]/.test(c)) this.fail(`Unexpected token '${this.preview()}' in expression or statement.`, 'UnexpectedToken');
    this.fail(c && c !== '\n' ? `Unexpected token '${this.preview()}' in expression or statement.` : 'You must provide a value expression following this operator.', c ? 'UnexpectedToken' : 'ExpectedValueExpression');
  }
  postfix(n, argMode) {
    for (;;) {
      const c = this.c, c1 = this.at(1);
      if (c === '.' && /[A-Za-z_]/.test(c1)) {
        this.i++; const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(this.s.slice(this.i)); const name = m[0]; this.i += name.length;
        if (this.c === '(') { const args = this.callArgs(); n = { t: 'Call', o: n, name, args, start: n.start, end: this.i }; }
        else n = { t: 'Member', o: n, name, start: n.start, end: this.i };
        continue;
      }
      if (c === '.' && isQ(c1)) { this.i++; const sn = this.primary(); n = { t: 'Member', o: n, nameExpr: sn, start: n.start, end: this.i }; continue; }
      if (c === ':' && c1 === ':' && n.t === 'Type') {
        this.i += 2; const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(this.s.slice(this.i)); if (!m) this.fail('Missing property name after operator.', 'MissingPropertyName');
        this.i += m[0].length;
        if (this.c === '(') { const args = this.callArgs(); n = { t: 'Static', type: n.name, name: m[0], args, start: n.start, end: this.i }; }
        else n = { t: 'Static', type: n.name, name: m[0], start: n.start, end: this.i };
        continue;
      }
      if (c === '[' && n.t !== 'Type') { this.i++; this.ws(true); const ix = this.expr(false); this.ws(true); this.expect(']', "Array index expression is missing or not valid."); n = { t: 'Index', o: n, ix, start: n.start, end: this.i }; continue; }
      break;
    }
    return n;
  }
  callArgs() {
    this.expect('('); const args = []; this.ws(true);
    if (this.c === ')') { this.i++; return args; }
    for (;;) {
      args.push(this.expr(true)); this.ws(true);
      if (this.c === ',') { this.i++; this.ws(true); continue; }
      this.expect(')', "Missing ')' in method call."); return args;
    }
  }
  sqString() {
    const st = this.i; this.i++; let out = '';
    for (;;) {
      if (this.eof()) this.fail("The string is missing the terminator: '.", 'TerminatorExpectedAtEndOfString', st);
      const c = this.c;
      if (isSQ(c)) { if (isSQ(this.at(1))) { out += "'"; this.i += 2; continue; } this.i++; break; }
      out += c; this.i++;
    }
    return { t: 'Str', v: out, start: st, end: this.i };
  }
  dqString() {
    const st = this.i; this.i++;
    const parts = this.expandableUntil(true, st);
    if (parts.every(p => typeof p === 'string')) return { t: 'Str', v: parts.join(''), start: st, end: this.i };
    return { t: 'XStr', parts, start: st, end: this.i };
  }
  expandableUntil(stopAtQuote, st) {
    const parts = []; let buf = '';
    const flush = () => { if (buf) { parts.push(buf); buf = ''; } };
    for (;;) {
      if (this.eof()) { if (stopAtQuote) this.fail('The string is missing the terminator: ".', 'TerminatorExpectedAtEndOfString', st); break; }
      const c = this.c;
      if (stopAtQuote && isDQ(c)) { if (isDQ(this.at(1))) { buf += '"'; this.i += 2; continue; } this.i++; break; }
      if (c === '`' && this.at(1)) { buf += escChar(this.at(1)); this.i += 2; continue; }
      if (c === '$') {
        const c1 = this.at(1);
        if (c1 === '(') { flush(); this.i += 2; const stmts = this.statements(')'); this.expect(')'); parts.push({ t: 'Sub', stmts }); continue; }
        if (c1 === '{') { const j = this.s.indexOf('}', this.i); if (j > 0) { flush(); parts.push({ t: 'Var', name: this.s.slice(this.i + 2, j) }); this.i = j + 1; continue; } }
        const m = /^\$((?:env|global|script|local):[A-Za-z_][A-Za-z0-9_]*|[A-Za-z_][A-Za-z0-9_]*)/i.exec(this.s.slice(this.i, this.i + 80));
        if (m) { flush(); parts.push({ t: 'Var', name: m[1] }); this.i += m[0].length; continue; }
      }
      buf += c; this.i++;
    }
    flush();
    return parts;
  }
  hereString(st) {
    const dq = isDQ(this.at(1)); this.i += 2;
    const nl = this.s.indexOf('\n', this.i); if (nl < 0) this.fail('No characters are allowed after a here-string header but before the end of the line.', 'UnexpectedCharactersAfterHereStringHeader');
    const end = this.s.indexOf(dq ? '\n"@' : "\n'@", nl - 1 < 0 ? 0 : nl - 1);
    if (end < 0) this.fail('The string is missing the terminator: ' + (dq ? '"@' : "'@") + '.', 'TerminatorExpectedAtEndOfString', st);
    const content = this.s.slice(nl + 1, end); this.i = end + 3;
    if (!dq) return { t: 'Str', v: content, start: st, end: this.i };
    return { t: 'XStr', parts: expandParts(content), start: st, end: this.i };
  }
  hashLit(st) {
    const entries = [];
    for (;;) {
      this.ws(true); while (this.c === ';') { this.i++; this.ws(true); }
      if (this.c === '}') { this.i++; break; }
      if (this.eof()) this.fail("Missing closing '}' in hash literal.", 'MissingEndCurlyBrace');
      let key;
      if (isQ(this.c)) key = this.primary();
      else if (this.c === '$' || this.c === '(') key = this.postfix(this.primary(), false);
      else { const m = /^[^\s=;}]+/.exec(this.s.slice(this.i)); if (!m) this.fail('Missing key before \'=\' in hash literal.', 'MissingKeyInHashLiteral'); key = { t: 'Str', v: m[0] }; this.i += m[0].length; }
      this.ws(false); this.expect('=', "Missing '=' operator after key in hash literal."); this.ws(true);
      const val = this.statement();
      entries.push([key, val]);
      this.ws(false);
      if (this.c === ';' || this.c === '\n') { this.i++; continue; }
      if (this.c === '}') { this.i++; break; }
      this.fail("Missing '=' operator after key in hash literal.", 'MissingEqualsInHashLiteral');
    }
    return { t: 'Hash', entries, start: st, end: this.i };
  }
}
function expandParts(str) { const p = new Parser(str); return p.expandableUntil(false, 0); }
PSX.Parser = Parser;

/* ================= interpreter ================= */
class Scope {
  constructor(parent) { this.p = parent; this.v = new Map(); }
  lookup(n) { const k = lc(n); for (let s = this; s; s = s.p) if (s.v.has(k)) return s.v.get(k); return null; }
  set(n, val) { const k = lc(n); const e = this.v.get(k); if (e) e.val = val; else this.v.set(k, { name: n, val }); }
  names() { const out = new Map(); for (let s = this; s; s = s.p) for (const [k, e] of s.v) if (!out.has(k)) out.set(k, e.name); return [...out.values()]; }
}
PSX.Scope = Scope;
const COMMON = {
  ErrorAction: { type: 'enum', values: ['Continue', 'Ignore', 'Inquire', 'SilentlyContinue', 'Stop', 'Suspend'], alias: ['ea'] },
  WarningAction: { type: 'enum', values: ['Continue', 'Ignore', 'Inquire', 'SilentlyContinue', 'Stop'], alias: ['wa'] },
  Verbose: { type: 'switch', alias: ['vb'] }, Debug: { type: 'switch', alias: ['db'] },
  ErrorVariable: { type: 'string', alias: ['ev'] }, OutVariable: { type: 'string', alias: ['ov'] }, WarningVariable: { type: 'string', alias: ['wv'] },
  WhatIf: { type: 'switch', alias: ['wi'], whatif: true }, Confirm: { type: 'switch', alias: ['cf'], whatif: true },
};
PSX.COMMON = COMMON;
const TYPELABEL = { string: 'String', 'string[]': 'String[]', int: 'Int32', bool: 'Boolean', object: 'Object', 'object[]': 'Object[]', scriptblock: 'ScriptBlock', hashtable: 'Hashtable', datetime: 'DateTime', timespan: 'TimeSpan', securestring: 'SecureString', enum: 'String', switch: 'SwitchParameter' };

class Interp {
  constructor(env) {
    this.env = env; this.global = new Scope(null); this.funcs = new Map();
    this.under = []; this.errorsVar = []; this.matches = null; this.tryDepth = 0; this.steps = 0;
    this.remote = []; this.session = null; this.history = []; this.lastOk = true; this.srcStack = [];
    this.curScope = this.global;
    const g = this.global;
    g.set('ErrorActionPreference', 'Continue'); g.set('WarningPreference', 'Continue'); g.set('VerbosePreference', 'SilentlyContinue');
    g.set('HOME', 'C:\\Users\\Administrator'); g.set('PSHOME', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0'); g.set('OFS', ' ');
    g.set('FormatEnumerationLimit', 4); g.set('MaximumHistoryCount', 4096); g.set('PID', 4812); g.set('ConfirmPreference', 'High');
    const pv = new Hashtable(); [['PSVersion', '5.1.20348.2849'], ['PSEdition', 'Desktop'], ['PSCompatibleVersions', ['1.0', '2.0', '3.0', '4.0', '5.0', '5.1.20348.2849']], ['BuildVersion', '10.0.20348.2849'], ['CLRVersion', '4.0.30319.42000'], ['WSManStackVersion', '3.0'], ['PSRemotingProtocolVersion', '2.3'], ['SerializationVersion', '1.1.0.1']].forEach(([k, v]) => pv.set(k, v));
    g.set('PSVersionTable', pv);
    this.cwd = env && env.home ? env.home : 'C:\\Users\\Administrator';
  }
  ctxMachine() { return this.remote.length ? this.remote[this.remote.length - 1] : (this.session || (this.env && this.env.host) || 'DC01'); }
  prompt() { return (this.session ? `[${this.session}]: ` : '') + 'PS ' + this.cwd + '> '; }
  /* ---- variables ---- */
  getVar(name, scope) {
    const n = lc(name);
    switch (n) {
      case 'true': return true; case 'false': return false; case 'null': return null;
      case '_': case 'psitem': return this.under.length ? this.under[this.under.length - 1] : null;
      case 'error': return this.errorsVar; case 'matches': return this.matches; case '?': return this.lastOk;
      case 'pwd': return mk('System.Management.Automation.PathInfo', { Path: this.cwd }, { str: o => o.Path });
      case 'host': return mk('System.Management.Automation.Internal.Host.InternalHost', { Name: 'ConsoleHost', Version: '5.1.20348.2849', CurrentCulture: 'en-US', CurrentUICulture: 'en-US' });
      case 'input': { const e = (scope || this.global).lookup('input'); return e ? e.val : []; }
      case 'args': { const e = (scope || this.global).lookup('args'); return e ? e.val : []; }
    }
    if (n.startsWith('env:')) return this.envVar(name.slice(4));
    let sc = scope || this.global, nm = name;
    if (/^(global|script|local):/i.test(name)) { nm = name.slice(name.indexOf(':') + 1); if (/^global:/i.test(name)) sc = this.global; }
    const e = sc.lookup(nm); return e ? e.val : null;
  }
  envVar(n) {
    const m = this.ctxMachine();
    const E = { computername: m, username: 'Administrator', userdomain: 'CORP', userdnsdomain: 'CORP.LOCAL', logonserver: '\\\\' + m, userprofile: 'C:\\Users\\Administrator', systemroot: 'C:\\Windows', windir: 'C:\\Windows', temp: 'C:\\Users\\ADMINI~1\\AppData\\Local\\Temp', tmp: 'C:\\Users\\ADMINI~1\\AppData\\Local\\Temp', path: 'C:\\Windows\\system32;C:\\Windows;C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\', os: 'Windows_NT', processor_architecture: 'AMD64', number_of_processors: '4', programfiles: 'C:\\Program Files', psmodulepath: 'C:\\Users\\Administrator\\Documents\\WindowsPowerShell\\Modules;C:\\Program Files\\WindowsPowerShell\\Modules;C:\\Windows\\system32\\WindowsPowerShell\\v1.0\\Modules', appdata: 'C:\\Users\\Administrator\\AppData\\Roaming', homepath: '\\Users\\Administrator', homedrive: 'C:' };
    const k = lc(n); if (this.envOverrides && k in this.envOverrides) return this.envOverrides[k];
    return k in E ? E[k] : null;
  }
  setVar(name, val, scope) {
    const n = lc(name);
    if (n === 'true' || n === 'false' || n === 'null' || n === 'error' || n === 'host' || n === 'pwd') throw new PSError(`Cannot overwrite variable ${name} because it is read-only or constant.`, { category: 'WriteError', errorId: 'VariableNotWritable', exType: 'SessionStateUnauthorizedAccessException', terminating: true, target: name });
    if (n === '_' || n === 'psitem') { if (this.under.length) this.under[this.under.length - 1] = val; return; }
    if (n.startsWith('env:')) { (this.envOverrides = this.envOverrides || {})[lc(name.slice(4))] = toStr(val); return; }
    if (n.startsWith('global:')) { this.global.set(name.slice(7), val); return; }
    if (/^(script|local):/i.test(name)) name = name.slice(name.indexOf(':') + 1);
    (scope || this.global).set(name, val);
  }
  /* ---- run ---- */
  run(src) {
    this.display = []; this.outVals = []; this.cmdLog = []; this.steps = 0; this.tryDepth = 0; this.under = []; this.remote = []; this.lateNotes = [];
    this.srcStack = [{ text: src.replace(/\r\n?/g, '\n'), file: null }];
    let ast;
    try { ast = new Parser(src).parseProgram(); }
    catch (e) { if (e instanceof PSError) { e.src = this.srcStack[0]; this.lastOk = false; this.pushError(e, true); return this.result(); } throw e; }
    const sink = v => { this.outVals.push(v); this.display.push({ k: 'obj', v }); };
    this.lastOk = true;
    try { this.execStatements(ast.stmts, this.global, sink); }
    catch (e) {
      if (e instanceof PSError) { this.lastOk = false; this.pushError(e, true); }
      else if (e instanceof ExitSig) { /* exit */ }
      else if (e instanceof BreakSig || e instanceof ContinueSig || e instanceof ReturnSig) { /* ignore at top */ }
      else { this.display.push({ k: 'err', lines: ['שגיאה פנימית במסוף האימון: ' + (e && e.message)] }); console.error(e); }
    }
    for (const t of this.lateNotes) this.display.push({ k: 'note', text: t });
    return this.result();
  }
  result() { return { display: this.display, outputs: this.outVals, cmds: this.cmdLog, ok: this.lastOk }; }
  pushError(e, record) {
    if (record) this.errorsVar.unshift(errRecord(e));
    if (this.errorsVar.length > 256) this.errorsVar.length = 256;
    this.display.push({ k: 'err', e });
  }
  nonTerminating(e, named) {
    if (!e.src) e.src = this.srcStack[this.srcStack.length - 1];
    const ea = lc(named && named.ErrorAction != null ? named.ErrorAction : toStr(this.getVar('ErrorActionPreference', this.curScope)) || 'continue');
    this.lastOk = false;
    if (ea === 'stop') { e.terminating = true; throw e; }
    if (ea !== 'ignore') this.errorsVar.unshift(errRecord(e));
    if (ea === 'silentlycontinue' || ea === 'ignore') return;
    this.display.push({ k: 'err', e });
  }
  warn(t, named) {
    const wa = lc(named && named.WarningAction != null ? named.WarningAction : toStr(this.getVar('WarningPreference', this.curScope)) || 'continue');
    if (wa === 'silentlycontinue' || wa === 'ignore') return;
    this.display.push({ k: 'warn', text: t });
  }
  host(text, color, bg) { this.display.push({ k: 'host', text, color, bg }); }
  note(text) { this.display.push({ k: 'note', text }); }
  /* a note shown after the command's output instead of before it */
  noteAfter(text) { if (this.lateNotes) { if (!this.lateNotes.includes(text)) this.lateNotes.push(text); } else this.note(text); }
  execStatements(stmts, scope, out) {
    const prev = this.curScope; this.curScope = scope;
    try {
      for (const st of stmts) {
        if (++this.steps > 250000) throw new PSError('הסקריפט רץ זמן רב מדי ונעצר. בדקו לולאות שלא מסתיימות.', { scriptTerminating: true, terminating: true, category: 'OperationStopped' });
        try { this.execStatement(st, scope, out); }
        catch (e) {
          if (e instanceof PSError && !e.scriptTerminating && !e.parse && this.tryDepth === 0) { if (!e.src) e.src = this.srcStack[this.srcStack.length - 1]; if (!e.node && !e.pos) e.node = st; this.lastOk = false; this.pushError(e, true); continue; }
          throw e;
        }
      }
    } finally { this.curScope = prev; }
  }
  execStatement(st, scope, out) {
    switch (st.t) {
      case 'Pipeline': { const r = this.runPipeline(st, scope); for (const v of r) out(v); return; }
      case 'Assign': this.assign(st, scope); return;
      case 'If': {
        for (const cl of st.clauses) if (truthy(this.stmtValue(cl.c, scope))) { this.execStatements(cl.b, scope, out); return; }
        if (st.els) this.execStatements(st.els, scope, out); return;
      }
      case 'Foreach': {
        const coll = toArr(this.stmtValue(st.coll, scope));
        for (const item of coll) {
          this.setVar(st.v, item, scope);
          try { this.execStatements(st.body, scope, out); }
          catch (e) { if (e instanceof BreakSig) break; if (e instanceof ContinueSig) continue; throw e; }
        }
        return;
      }
      case 'While': {
        let n = 0;
        while (truthy(this.stmtValue(st.cond, scope))) {
          if (++n > 10000) throw new PSError('לולאת while רצה יותר מ-10,000 פעמים ונעצרה.', { scriptTerminating: true, terminating: true });
          try { this.execStatements(st.body, scope, out); }
          catch (e) { if (e instanceof BreakSig) break; if (e instanceof ContinueSig) continue; throw e; }
        }
        return;
      }
      case 'Try': {
        this.tryDepth++;
        let caught = null;
        try { this.execStatements(st.body, scope, out); }
        catch (e) { if (e instanceof PSError) caught = e; else { this.tryDepth--; if (st.fin) this.execStatements(st.fin, scope, out); throw e; } }
        this.tryDepth--;
        if (caught) {
          const er = errRecord(caught); this.errorsVar.unshift(er);
          const handler = st.catches[0];
          if (handler) {
            this.under.push(er);
            try { this.execStatements(handler.b, scope, out); }
            finally { this.under.pop(); if (st.fin) this.execStatements(st.fin, scope, out); }
            return;
          }
          if (st.fin) this.execStatements(st.fin, scope, out);
          throw caught;
        }
        if (st.fin) this.execStatements(st.fin, scope, out);
        return;
      }
      case 'Func': this.funcs.set(lc(st.name), st); return;
      case 'Param': { for (const p of st.params) if (scope.lookup(p.name) == null || scope === this.global) { if (!scope.v.has(lc(p.name))) this.setVar(p.name, p.def ? this.eval(p.def, scope) : null, scope); } return; }
      case 'Return': { if (st.e) for (const v of this.runPipelineValues(st.e, scope)) out(v); throw new ReturnSig(); }
      case 'Break': throw new BreakSig();
      case 'Continue': throw new ContinueSig();
      case 'Exit': throw new ExitSig();
      case 'Throw': {
        const v = st.e ? this.stmtValue(st.e, scope) : null;
        if (isObj(v) && v[T] === 'System.Management.Automation.ErrorRecord') { const e = v[SRC] instanceof PSError ? v[SRC] : new PSError(toStr(v)); e.scriptTerminating = true; throw e; }
        const msg = v == null ? 'ScriptHalted' : toStr(v);
        throw new PSError(msg, { scriptTerminating: true, terminating: true, category: 'OperationStopped', errorId: msg, exType: 'RuntimeException', thrown: true, target: msg, ttype: 'String', node: st, src: this.srcStack[this.srcStack.length - 1] });
      }
      default: { const v = this.eval(st, scope); for (const x of unroll(v)) out(x); }
    }
  }
  runPipelineValues(node, scope) { return node.t === 'Pipeline' ? this.runPipeline(node, scope) : unroll(this.eval(node, scope)); }
  stmtValue(node, scope) {
    if (node.t === 'Pipeline') {
      if (node.els.length === 1 && node.els[0].t !== 'Command') return this.eval(node.els[0], scope);
      return collapse(this.runPipeline(node, scope));
    }
    if (node.t === 'Assign') return this.assign(node, scope);
    if (['If', 'Foreach', 'While', 'Try'].includes(node.t)) { const out = []; this.execStatement(node, scope, v => out.push(v)); return collapse(out); }
    return this.eval(node, scope);
  }
  runPipeline(p, scope) {
    let data = null;
    for (let k = 0; k < p.els.length; k++) {
      const el = p.els[k];
      if (el.t === 'Command') data = this.invoke(el, k === 0 ? null : data, scope);
      else data = unroll(this.eval(el, scope));
    }
    return data || [];
  }
  assign(st, scope) {
    let val = this.stmtValue(st.rhs, scope);
    const lhs = st.lhs;
    if (st.op !== '=') { const cur = this.eval(lhs.t === 'Cast' ? lhs.e : lhs, scope); val = binop(st.op[0], cur, val, this); }
    if (lhs.t === 'Var') this.setVar(lhs.name, val, scope);
    else if (lhs.t === 'Cast') { val = cast(val, lhs.type); this.setVar(lhs.e.name, val, scope); }
    else if (lhs.t === 'Member') { const o = this.eval(lhs.o, scope); setProp(o, lhs.name || toStr(this.eval(lhs.nameExpr, scope)), val); }
    else if (lhs.t === 'Index') {
      const o = this.eval(lhs.o, scope), ix = this.eval(lhs.ix, scope);
      if (o instanceof Hashtable) o.set(toStr(ix), val);
      else if (Array.isArray(o)) { let i = toNum(ix); if (i < 0) i += o.length; if (i >= o.length) throw new PSError('Index was outside the bounds of the array.', { category: 'OperationStopped', errorId: 'System.IndexOutOfRangeException', terminating: true }); o[i] = val; }
      else throw new PSError('Cannot index into a null array.', { category: 'InvalidOperation', errorId: 'NullArray', terminating: true });
    }
    return val;
  }
  eval(n, scope) {
    switch (n.t) {
      case 'Num': case 'Str': return n.v;
      case 'XStr': return n.parts.map(p => typeof p === 'string' ? p : toStr(this.evalPart(p, scope))).join('');
      case 'Var': return this.getVar(n.name, scope);
      case 'ArrayLit': return n.items.map(x => this.eval(x, scope));
      case 'Paren': return n.e.t === 'Assign' ? this.assign(n.e, scope) : this.stmtValue(n.e, scope);
      case 'Sub': { const out = []; this.execStatements(n.stmts, scope, v => out.push(v)); return collapse(out); }
      case 'ArrSub': { const out = []; this.execStatements(n.stmts, scope, v => out.push(v)); return out; }
      case 'Hash': {
        const h = new Hashtable();
        for (const [k, v] of n.entries) { const key = this.eval(k, scope); h.set(toStr(key), this.stmtValue(v, scope)); }
        return h;
      }
      case 'SB': return new ScriptBlock(n, n.text);
      case 'Type': return new TypeLit(n.name);
      case 'Cast': {
        if (/^ordered$/i.test(n.type.trim()) && n.e.t === 'Hash') { const h = this.eval(n.e, scope); h.ordered = true; return h; }
        return cast(this.eval(n.e, scope), n.type);
      }
      case 'Member': {
        const o = this.eval(n.o, scope); const name = n.name || toStr(this.eval(n.nameExpr, scope));
        if (o instanceof TypeLit) return staticMember(o.name, name, null, this);
        return getProp(o, name);
      }
      case 'Call': {
        const o = this.eval(n.o, scope);
        const args = n.args.map(a => this.eval(a, scope));
        if (o == null) throw new PSError('You cannot call a method on a null-valued expression.', { category: 'InvalidOperation', errorId: 'InvokeMethodOnNull', exType: 'RuntimeException', terminating: true, node: n });
        return callMethod(o, n.name, args, this);
      }
      case 'Static': return staticMember(n.type, n.name, n.args ? n.args.map(a => this.eval(a, scope)) : null, this);
      case 'Index': return indexValue(this.eval(n.o, scope), this.eval(n.ix, scope));
      case 'Not': return !truthy(this.eval(n.e, scope));
      case 'Neg': { const v = this.eval(n.e, scope); return -toNum(v, true); }
      case 'UJoin': return toArr(this.eval(n.e, scope)).map(toStr).join('');
      case 'USplit': return toArr(this.eval(n.e, scope)).flatMap(s => toStr(s).trim().split(/\s+/));
      case 'Logic': {
        const l = truthy(this.eval(n.l, scope));
        if (n.op === 'and') return l ? truthy(this.eval(n.r, scope)) : false;
        if (n.op === 'or') return l ? true : truthy(this.eval(n.r, scope));
        return l !== truthy(this.eval(n.r, scope));
      }
      case 'Bin': return binop(n.op, this.eval(n.l, scope), this.eval(n.r, scope), this);
      case 'Range': {
        const a = cast(this.eval(n.l, scope), 'int'), b = cast(this.eval(n.r, scope), 'int');
        if (Math.abs(b - a) > 50000) throw new PSError('The range is too large.', { terminating: true });
        const out = []; if (a <= b) for (let i = a; i <= b; i++) out.push(i); else for (let i = a; i >= b; i--) out.push(i); return out;
      }
      case 'Pipeline': return this.stmtValue(n, scope);
      case 'Assign': return this.assign(n, scope);
      case 'If': case 'Foreach': case 'While': case 'Try': return this.stmtValue(n, scope);
    }
    throw new PSError('Unsupported expression: ' + n.t, { terminating: true });
  }
  evalPart(p, scope) {
    if (p.t === 'Var') return this.getVar(p.name, scope);
    const out = []; this.execStatements(p.stmts, scope, v => out.push(v)); return collapse(out);
  }
  /* ---- commands ---- */
  resolve(name) {
    const n = lc(name);
    if (this.funcs.has(n)) return { kind: 'func', fn: this.funcs.get(n) };
    const env = this.env || {};
    const al = PSX.ALIASES[n]; if (al && !(env.noAlias && env.noAlias.includes(n))) { const r = this.resolve(al); if (r) r.alias = name; return r; }
    /* an environment can limit which cmdlets and native commands exist (Cloud Shell has no AD module, no dcdiag) */
    let def = PSX.CMDS_LC[n]; if (def && env.cmdFilter && !env.cmdFilter(def)) def = null;
    if (def) return { kind: 'cmdlet', def };
    const nn = n.replace(/\.exe$/, '');
    if (env.natives && env.natives[nn]) return { kind: 'native', def: env.natives[nn], name: nn };
    if (PSX.NATIVE[nn] && !(env.nativeAllow && !env.nativeAllow.includes(nn))) return { kind: 'native', def: PSX.NATIVE[nn], name: nn };
    if (/\.ps1$/i.test(name) && PSX.fs) {
      const explicit = /^(\.{1,2}[\\/]|[a-z]:\\|\\)/i.test(name);
      const p = PSX.fs.resolve(this, name);
      if (p && PSX.fs.isFile(this.env, p)) return explicit ? { kind: 'script', path: p } : { kind: 'scriptNotExplicit', path: p };
    }
    return null;
  }
  notFound(name, cn) {
    const r = /\.ps1$/i.test(name) ? this.resolve(name) : null;
    const e = new PSError(`The term '${name}' is not recognized as the name of a cmdlet, function, script file, or operable program. Check the spelling of the name, or if a path was included, verify that the path is correct and try again.`, { category: 'ObjectNotFound', errorId: 'CommandNotFoundException', exType: 'CommandNotFoundException', target: name, ttype: 'String', cmdName: name, node: cn, terminating: true });
    if (r && r.kind === 'scriptNotExplicit') { e.suggestion = `Suggestion [3,General]: The command ${name} was not found, but does exist in the current location. Windows PowerShell does not load commands from the current location by default. If you trust this command, instead type: ".\\${name}". See "get-help about_Command_Precedence" for more details.`; e.note = `כדי להריץ סקריפט מהתיקייה הנוכחית כותבים ‎.\\${name}‎. זה מכוון: כך לא מריצים בטעות קובץ שמישהו שתל בתיקייה.`; }
    else if (PSX.CMDS_LC[lc(name)] && this.env && this.env.cmdFilter) e.note = `הפקודה ${name} קיימת בשרת Windows שמותקן בו המודול שלה, אבל לא כאן. Cloud Shell רץ על Linux עם PowerShell 7 ומודולי Az בלבד.`;
    else e.note = PSX.suggestCommand ? PSX.suggestCommand(name) : null;
    return e;
  }
  invoke(cn, input, scope) {
    let name = cn.name;
    if (cn.nameExpr) {
      const v = this.eval(cn.nameExpr, scope);
      if (v instanceof ScriptBlock) {
        const args = cn.args.filter(a => a.k === 'v').map(a => this.eval(a.e, scope));
        this.cmdLog.push({ name: '&', node: cn });
        return this.invokeSB(v, scope, input && input.length ? input[input.length - 1] : undefined, { newScope: !cn.dot, args, input });
      }
      name = toStr(v);
    }
    const res = this.resolve(name);
    if (!res || res.kind === 'scriptNotExplicit') throw this.notFound(name, cn);
    if (res.kind === 'func') return this.invokeFunc(res.fn, cn, input, scope);
    if (res.kind === 'script') return this.invokeScript(res.path, cn, input, scope, cn.dot);
    if (res.kind === 'native') {
      const args = [];
      for (const a of cn.args) { if (a.k === 'p') { args.push('-' + a.name); if (a.colon) args.push(toStr(this.eval(a.val, scope))); } else args.push(...toArr(this.eval(a.e, scope)).map(toStr)); }
      this.cmdLog.push({ name: res.name, native: true, args, node: cn });
      const out = res.def.run({ I: this, env: this.env, args, input: input || [], machine: this.ctxMachine(), note: t => this.note(t), node: cn });
      return this.redirect(cn, unroll(out), scope);
    }
    const def = res.def;
    const b = this.bind(def, cn, scope);
    const entry = { name: def.name, alias: res.alias || null, params: b.named, node: cn };
    this.cmdLog.push(entry);
    const ctx = this.makeCtx(def, b, input, scope, cn);
    let out;
    try { out = def.run(ctx); }
    catch (e) { if (e instanceof PSError) { if (!e.cmd && !e.parse && !e.thrown && e.errorId !== 'CommandNotFoundException' && !e.noCmd) e.cmd = def.name; if (!e.node) e.node = cn; if (!e.src) e.src = this.srcStack[this.srcStack.length - 1]; } throw e; }
    return this.redirect(cn, unroll(out), scope);
  }
  redirect(cn, arr, scope) {
    if (!cn.redirect) return arr;
    const r = cn.redirect;
    if (r.discard) return arr;
    const target = toStr(this.eval(r.target, scope));
    if (lc(target) === '$null' || r.target.t === 'Var' && lc(r.target.name) === 'null') return [];
    PSX.fs.writeText(this, target, PSX.renderText(arr), r.append);
    return [];
  }
  bind(def, cn, scope) {
    const named = {}, pos = [], specs = def.params || {};
    const args = cn.args;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a.k === 'p') {
        const pname = this.matchParam(def, a.name, cn, a);
        const spec = specs[pname] || COMMON[pname];
        if (spec.type === 'switch') { named[pname] = a.colon ? truthy(this.eval(a.val, scope)) : true; continue; }
        let valNode;
        if (a.colon) valNode = a.val;
        else {
          const nx = args[i + 1];
          if (!nx || nx.k === 'p') throw new PSError(`Missing an argument for parameter '${pname}'. Specify a parameter of type '${spec.label || 'System.' + (TYPELABEL[spec.type] || 'Object')}' and try again.`, { category: 'InvalidArgument', errorId: 'MissingArgument', exType: 'ParameterBindingException', cmd: def.name, node: cn, pos: a.start, len: a.end - a.start, terminating: true, target: null, note: spec.type === 'bool' ? `לפרמטר ${pname} צריך ערך: $true או $false.` : null });
          valNode = nx.e; i++;
        }
        named[pname] = this.conv(this.eval(valNode, scope), spec, pname, def, cn, valNode);
      } else pos.push({ v: this.eval(a.e, scope), node: a.e, a });
    }
    if (!def.rawPositional) {
      const posSpecs = Object.entries(specs).filter(([n, s]) => s.pos != null && !(n in named)).sort((x, y) => x[1].pos - y[1].pos);
      for (let k = 0; k < pos.length; k++) {
        const ps = posSpecs[k];
        if (!ps) throw new PSError(`A positional parameter cannot be found that accepts argument '${toStr(pos[k].v)}'.`, { category: 'InvalidArgument', errorId: 'PositionalParameterNotFound', exType: 'ParameterBindingException', cmd: def.name, node: cn, pos: pos[k].a.start, len: pos[k].a.end - pos[k].a.start, terminating: true, note: PSX.positionalHint ? PSX.positionalHint(def, pos, k) : null });
        if (ps[1].rest) { named[ps[0]] = this.conv(pos.slice(k).map(x => x.v), ps[1], ps[0], def, cn); break; }
        named[ps[0]] = this.conv(pos[k].v, ps[1], ps[0], def, cn, pos[k].node);
      }
    }
    return { named, pos: pos.map(x => x.v), posNodes: pos };
  }
  matchParam(def, given, cn, a) {
    const g = lc(given), specs = def.params || {}, cands = [];
    for (const [n, s] of Object.entries(specs)) { const names = [n].concat(s.alias || []); if (names.some(x => lc(x) === g)) return n; if (names.some(x => lc(x).startsWith(g))) cands.push(n); }
    for (const [n, s] of Object.entries(COMMON)) { if (s.whatif && !def.whatif) continue; const names = [n].concat(s.alias || []); if (names.some(x => lc(x) === g)) return n; if (names.some(x => lc(x).startsWith(g))) cands.push(n); }
    const uniq = [...new Set(cands)];
    if (uniq.length === 1) return uniq[0];
    if (uniq.length > 1) throw new PSError(`Parameter cannot be processed because the parameter name '${given}' is ambiguous. Possible matches include: ${uniq.map(x => '-' + x).join(' ')}.`, { category: 'InvalidArgument', errorId: 'AmbiguousParameter', exType: 'ParameterBindingException', cmd: def.name, node: cn, pos: a.start, len: a.end - a.start, terminating: true });
    throw new PSError(`A parameter cannot be found that matches parameter name '${given}'.`, { category: 'InvalidArgument', errorId: 'NamedParameterNotFound', exType: 'ParameterBindingException', cmd: def.name, node: cn, pos: a.start, len: a.end - a.start, terminating: true, target: null, note: PSX.suggestParam ? PSX.suggestParam(def, given) : null });
  }
  conv(v, spec, name, def, cn, node) {
    const bad = (target, extra) => new PSError(`Cannot process argument transformation on parameter '${name}'. ${extra || `Cannot convert value "${toStr(v)}" to type "${target}".`}`, { category: 'InvalidData', errorId: 'ParameterArgumentTransformationError', exType: 'ParameterBindingArgumentTransformationException', cmd: def.name, node: cn, terminating: true, pos: node && node.start, len: node && node.end ? node.end - node.start : 0 });
    switch (spec.type) {
      case 'string': return v == null ? null : Array.isArray(v) ? v.map(toStr).join(' ') : toStr(v);
      case 'string[]': return v == null ? null : toArr(v).flat(2).map(toStr);
      case 'int': { if (typeof v === 'number') return Math.round(v); const n = numLit(toStr(v)); if (n === null) throw bad('System.Int32', `Cannot convert value "${toStr(v)}" to type "System.Int32". Error: "Input string was not in a correct format."`); return Math.round(n); }
      case 'bool': { if (typeof v === 'boolean') return v; if (typeof v === 'number') return v !== 0; throw new PSError(`Cannot process argument transformation on parameter '${name}'. Cannot convert value "System.String" to type "System.Boolean". Boolean parameters accept only Boolean values and numbers, such as $True, $False, 1 or 0.`, { category: 'InvalidData', errorId: 'ParameterArgumentTransformationError', exType: 'ParameterBindingArgumentTransformationException', cmd: def.name, node: cn, terminating: true, note: `ב-PowerShell ערך בוליאני נכתב ‎$true‎ או ‎$false‎, לא true.` }); }
      case 'datetime': { const d = toDate(v); if (!d) throw bad('System.DateTime'); return d; }
      case 'timespan': {
        if (v instanceof TimeSpan) return v;
        if (typeof v === 'number') { this.note(`המספר ${fmtNum(v)} הומר ל-TimeSpan של ${fmtNum(v)} Ticks (מאיות של מיקרו-שנייה), לא ימים. לימים כותבים ‎${fmtNum(v)}.00:00:00‎ או ‎(New-TimeSpan -Days ${fmtNum(v)})‎.`); return new TimeSpan(v / 1e4); }
        const ts = parseTs(toStr(v)); if (!ts) throw bad('System.TimeSpan'); return ts;
      }
      case 'scriptblock': if (v instanceof ScriptBlock) return v; throw bad('System.Management.Automation.ScriptBlock', `Cannot convert the "${toStr(v)}" value of type "${typeName(v)}" to type "System.Management.Automation.ScriptBlock".`);
      case 'hashtable': if (v instanceof Hashtable) return v; throw bad('System.Collections.Hashtable');
      case 'securestring': if (v instanceof SecureString) return v; throw Object.assign(bad('System.Security.SecureString', `Cannot convert the "${toStr(v)}" value of type "${typeName(v)}" to type "System.Security.SecureString".`), { note: 'סיסמה מועברת כ-SecureString: ‎(ConvertTo-SecureString \'P@ssw0rd!\' -AsPlainText -Force)‎' });
      case 'enum': {
        const s = toStr(v); const hit = spec.values.find(x => lc(x) === lc(s));
        if (!hit) throw new PSError(`Cannot bind parameter '${name}'. Cannot convert value "${s}" to type "${spec.enumType || 'System.Management.Automation.ActionPreference'}". Error: "Unable to match the identifier name ${s} to a valid enumerator name. Specify one of the following enumerator names and try again:\n${spec.values.join(', ')}"`, { category: 'InvalidArgument', errorId: 'CannotConvertArgumentNoMessage', exType: 'ParameterBindingException', cmd: def.name, node: cn, terminating: true });
        return hit;
      }
      case 'object[]': return toArr(v);
      default: return v;
    }
  }
  makeCtx(def, b, input, scope, cn) {
    const I = this;
    return {
      I, env: this.env, p: b.named, pos: b.pos, input: input || [], piped: input != null, scope, node: cn, def,
      has: n => n in b.named,
      get: (n, d) => (n in b.named && b.named[n] != null ? b.named[n] : d),
      machine: this.ctxMachine(),
      err(msg, o) { I.nonTerminating(new PSError(msg, Object.assign({ cmd: def.name, node: cn }, o || {})), b.named); },
      fail(msg, o) { return new PSError(msg, Object.assign({ cmd: def.name, node: cn, terminating: true }, o || {})); },
      warn(t) { I.warn(t, b.named); },
      host(t, c, bg) { I.host(t, c, bg); },
      note(t) { I.note(t); },
      noteAfter(t) { I.noteAfter(t); },
      whatIf(op, target) { if (b.named.WhatIf) { I.host(`What if: Performing the operation "${op}" on target "${target}".`); return true; } return false; },
      sb(block, item, extra) { return I.invokeSB(block, scope, item, extra); },
    };
  }
  invokeSB(sb, scope, item, opts) {
    opts = opts || {};
    const out = [];
    this.under.push(item);
    const sc = opts.newScope ? new Scope(scope) : scope;
    if (opts.newScope) { sc.set('args', opts.args || []); if (opts.input) sc.set('input', opts.input); }
    const stmts = sb.ast.stmts;
    let params = null;
    if (stmts[0] && stmts[0].t === 'Param') params = stmts[0].params;
    if (params && opts.args) params.forEach((p, i) => sc.set(p.name, i < opts.args.length ? opts.args[i] : (p.def ? this.eval(p.def, sc) : null)));
    try { this.execStatements(stmts, sc, v => out.push(v)); }
    catch (e) { if (!(e instanceof ReturnSig)) throw e; }
    finally { this.under.pop(); }
    return out;
  }
  invokeFunc(fn, cn, input, scope) {
    const sc = new Scope(this.global);
    const named = {}, posv = [];
    const args = cn.args;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a.k === 'p') {
        const p = fn.params.find(x => lc(x.name) === lc(a.name)) || fn.params.find(x => lc(x.name).startsWith(lc(a.name)));
        if (!p) throw new PSError(`A parameter cannot be found that matches parameter name '${a.name}'.`, { category: 'InvalidArgument', errorId: 'NamedParameterNotFound', exType: 'ParameterBindingException', cmd: fn.name, node: cn, terminating: true });
        if (a.colon) named[lc(p.name)] = this.eval(a.val, scope);
        else if (p.type && /switch/i.test(p.type)) named[lc(p.name)] = true;
        else { const nx = args[i + 1]; if (!nx || nx.k === 'p') throw new PSError(`Missing an argument for parameter '${p.name}'. Specify a parameter of type 'System.Object' and try again.`, { category: 'InvalidArgument', errorId: 'MissingArgument', cmd: fn.name, node: cn, terminating: true }); named[lc(p.name)] = this.eval(nx.e, scope); i++; }
      } else posv.push(this.eval(a.e, scope));
    }
    let k = 0; const rest = [];
    for (const p of fn.params) {
      let val;
      if (lc(p.name) in named) val = named[lc(p.name)];
      else if (k < posv.length) val = posv[k++];
      else if (p.def) val = this.eval(p.def, sc);
      else if (p.type && /switch/i.test(p.type)) val = false;
      else { if (p.mandatory) throw new PSError(`Cannot process command because of one or more missing mandatory parameters: ${p.name}.`, { category: 'InvalidArgument', errorId: 'MissingMandatoryParameter', cmd: fn.name, node: cn, terminating: true }); val = null; }
      if (p.type && val != null && !/switch/i.test(p.type)) { try { val = cast(val, p.type); } catch (e) { /* keep */ } }
      sc.set(p.name, val);
    }
    while (k < posv.length) rest.push(posv[k++]);
    sc.set('args', rest); sc.set('input', input || []);
    this.cmdLog.push({ name: fn.name, func: true, node: cn });
    const out = [];
    this.under.push(input && input.length ? input[input.length - 1] : undefined);
    try { this.execStatements(fn.stmts, sc, v => out.push(v)); }
    catch (e) { if (!(e instanceof ReturnSig)) throw e; }
    finally { this.under.pop(); }
    return this.redirect(cn, out, scope);
  }
  invokeScript(path, cn, input, scope, dot) {
    const text = PSX.fs.readText(this.env, path);
    this.cmdLog.push({ name: path, script: true, node: cn });
    let ast;
    const info = { text: text.replace(/\r\n?/g, '\n'), file: path };
    try { ast = new Parser(text).parseProgram(); }
    catch (e) { if (e instanceof PSError) { e.src = info; e.scriptTerminating = true; throw e; } throw e; }
    const sc = dot ? scope : new Scope(this.global);
    const posv = cn.args.filter(a => a.k === 'v').map(a => this.eval(a.e, scope));
    sc.set('args', posv); sc.set('PSScriptRoot', path.split('\\').slice(0, -1).join('\\')); sc.set('PSCommandPath', path);
    const out = [];
    this.srcStack.push(info);
    try { this.execStatements(ast.stmts, sc, v => out.push(v)); }
    catch (e) { if (!(e instanceof ReturnSig) && !(e instanceof ExitSig)) throw e; }
    finally { this.srcStack.pop(); }
    return this.redirect(cn, out, scope);
  }
}
class ExitSig {}
PSX.Interp = Interp;

function errRecord(e) {
  const ex = mk(e.exType ? (e.exType.includes('.') ? e.exType : 'System.Management.Automation.' + e.exType) : 'System.Management.Automation.RuntimeException', { Message: e.message, InnerException: null, Source: e.cmd || 'System.Management.Automation' }, { str: o => o.Message });
  return mk('System.Management.Automation.ErrorRecord', {
    Exception: ex, TargetObject: e.target, CategoryInfo: catInfo(e), FullyQualifiedErrorId: fqid(e),
    ErrorDetails: null, InvocationInfo: mk('System.Management.Automation.InvocationInfo', { MyCommand: e.cmd, Line: '' }), ScriptStackTrace: 'at <ScriptBlock>, <No file>: line 1', PipelineIterationInfo: [],
  }, { src: e, str: () => e.message });
}
function catInfo(e) {
  const tgt = e.target == null ? '' : toStr(e.target);
  const tt = e.target == null ? '' : (e.ttype || typeName(e.target).split('.').pop());
  return `${e.category}: (${tgt}:${tt}) [${e.cmd || ''}], ${(e.exType || (e.thrown ? 'RuntimeException' : 'RuntimeException')).split('.').pop()}`;
}
function fqid(e) {
  if (e.parse) return e.errorId;
  if (e.thrown) return e.errorId;
  if (e.fqid) return e.fqid;
  if (!e.cmd) return e.errorId || 'RuntimeException';
  const mod = PSX.CMDS_LC && PSX.CMDS_LC[lc(e.cmd)] ? PSX.CMDS_LC[lc(e.cmd)].ns : 'Microsoft.PowerShell.Commands';
  return `${e.errorId || 'RuntimeException'},${mod || 'Microsoft.PowerShell.Commands'}.${(e.cmd || '').replace(/-/g, '')}Command`;
}
PSX.errRecord = errRecord;

/* ================= renderer ================= */
const W = () => PSX.CONSOLE_W;
function cellStr(v, inList) {
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (typeof v === 'number') return fmtNum(v);
  if (v instanceof Date) return fmtDateG(v);
  if (v instanceof TimeSpan) return tsStr(v);
  if (Array.isArray(v)) {
    const lim = 4; const items = v.slice(0, lim).map(x => cellStr(x, true));
    return '{' + items.join(', ') + (v.length > lim ? '...' : '') + '}';
  }
  if (typeof v === 'string') return v;
  if (v instanceof ScriptBlock) return inList ? v.text.trim() : v.text.trim().replace(/\s*\n\s*/g, ' ');
  if (v instanceof Hashtable) return '{' + v.keys().slice(0, 4).join(', ') + (v.size > 4 ? '...' : '') + '}';
  return toStr(v);
}
function firstLine(s) { const i = s.indexOf('\n'); return i < 0 ? s : s.slice(0, i); }
function viewOf(v) {
  if (v[VIEW]) return v[VIEW];
  const t = v[T], V = PSX.VIEWS || {};
  if (V[t] && V[t].dynamic) return { kind: 'list', props: Object.keys(v).sort((a, b) => lc(a) < lc(b) ? -1 : lc(a) > lc(b) ? 1 : 0) };
  if (V[t]) return V[t];
  if (t.startsWith('Deserialized.') && V[t.slice(13)]) {
    const base = V[t.slice(13)];
    if (base.kind === 'table') return Object.assign({}, base, { cols: base.cols.concat([{ h: 'PSComputerName', p: 'PSComputerName' }]) });
    return base;
  }
  return null;
}
function defaultView(v) {
  const keys = Object.keys(v);
  return keys.length <= 4 ? { kind: 'table', cols: keys.map(k => ({ h: k, p: k })) } : { kind: 'list', props: keys };
}
function colVal(col, o) { return col.get ? col.get(o) : getProp(o, col.p); }
function renderTable(objs, view) {
  const lines = [];
  const cols = view.cols;
  const cells = objs.map(o => cols.map(c => { const v = colVal(c, o); const s = c.fmt ? c.fmt(v, o) : cellStr(v); return firstLine(s); }));
  const right = cols.map((c, i) => c.align ? c.align === 'right' : objs.some(o => { const v = colVal(c, o); return typeof v === 'number' || typeof v === 'boolean'; }));
  const widths = cols.map((c, i) => c.w || Math.max(c.h.length, ...cells.map(r => r[i].length)));
  let total = widths.reduce((a, b) => a + b + 1, -1);
  if (total > W() && !view.wrap) { const last = widths.length - 1; widths[last] = Math.max(cols[last].h.length, widths[last] - (total - W())); total = W(); }
  const fit = (s, w, r) => { if (s.length > w) s = w > 3 ? s.slice(0, w - 3) + '...' : s.slice(0, w); return r ? s.padStart(w) : s.padEnd(w); };
  lines.push('');
  lines.push(cols.map((c, i) => fit(c.h, widths[i], right[i])).join(' ').replace(/\s+$/, ''));
  lines.push(cols.map((c, i) => fit('-'.repeat(c.h.length), widths[i], right[i])).join(' ').replace(/\s+$/, ''));
  for (const r of cells) lines.push(r.map((s, i) => fit(s, widths[i], right[i])).join(' ').replace(/\s+$/, ''));
  return lines;
}
function renderList(objs, props) {
  const lines = [];
  for (const o of objs) {
    const ps = typeof props === 'function' ? props(o) : props || Object.keys(o);
    const labels = ps.map(p => typeof p === 'string' ? p : p.h);
    const w = Math.max(0, ...labels.map(l => l.length));
    lines.push('');
    ps.forEach((p, i) => {
      const v = typeof p === 'string' ? getProp(o, p) : (p.get ? p.get(o) : getProp(o, p.p));
      const s = typeof p === 'object' && p.fmt ? p.fmt(v, o) : cellStr(v, true);
      const parts = s.split('\n');
      lines.push((labels[i].padEnd(w) + ' : ' + parts[0]).replace(/\s+$/, ''));
      for (const extra of parts.slice(1)) lines.push((' '.repeat(w + 3) + extra).replace(/\s+$/, ''));
    });
  }
  lines.push('');
  return lines;
}
function shapeKey(v) {
  if (v == null || typeof v !== 'object' || v instanceof ScriptBlock || v instanceof SecureString || v instanceof TypeLit) return 'scalar';
  if (Array.isArray(v)) return 'array';
  if (v instanceof Date) return 'date';
  if (v instanceof TimeSpan) return 'timespan';
  if (v instanceof Hashtable) return 'hash';
  if (isObj(v)) { if (v[T] === 'System.Management.Automation.ErrorRecord') return 'error'; return 'obj:' + v[T]; }
  return 'scalar';
}
function scalarLines(v) {
  if (v == null) return [];
  if (typeof v === 'string') return v.split('\n');
  if (v instanceof ScriptBlock) return v.text.split('\n');
  if (Array.isArray(v)) return v.flatMap(x => scalarLines(x));
  return [toStr(v)];
}
function renderObjects(objs) {
  const first = objs[0];
  if (first instanceof Date) return [''].concat(objs.map(fmtDateLong), ['']);
  if (first instanceof TimeSpan) return renderList(objs.map(t => mk('System.TimeSpan', { Days: tsProp(t, 'days'), Hours: tsProp(t, 'hours'), Minutes: tsProp(t, 'minutes'), Seconds: tsProp(t, 'seconds'), Milliseconds: tsProp(t, 'milliseconds'), Ticks: t.ms * 1e4, TotalDays: t.ms / 864e5, TotalHours: t.ms / 36e5, TotalMinutes: t.ms / 6e4, TotalSeconds: t.ms / 1e3, TotalMilliseconds: t.ms })));
  if (first instanceof Hashtable) {
    const rows = objs.flatMap(h => h.entries().map(e => mk('Entry', { Name: e.k, Value: e.v })));
    return renderTable(rows, { cols: [{ h: 'Name', p: 'Name', w: Math.max(30, ...rows.map(r => r.Name.length)) }, { h: 'Value', p: 'Value' }] });
  }
  const view = viewOf(first) || defaultView(first);
  if (view.kind === 'custom') return view.render(objs);
  if (view.group) {
    const lines = []; let cur = null, chunk = [];
    const flush = () => { if (!chunk.length) return; lines.push('', view.group(chunk[0])); lines.push(...(view.kind === 'list' ? renderList(chunk, view.props) : renderTable(chunk, view))); chunk = []; };
    for (const o of objs) { const g = view.group(o); if (g !== cur) { flush(); cur = g; } chunk.push(o); }
    flush(); lines.push(''); return lines;
  }
  if (view.kind === 'list') return renderList(objs, view.props);
  const t = renderTable(objs, view); t.push(''); return t;
}
function errorLines(e, opts) {
  const out = [];
  /* PowerShell 7 (Cloud Shell) prints errors in ConciseView: "Cmdlet: message" */
  if (opts && opts.concise && !e.parse) {
    const who = e.cmdName || e.cmd;
    out.push(...((who ? who + ': ' : '') + e.message).split('\n'));
    if (e.suggestion) out.push(e.suggestion);
    return out;
  }
  const src = e.src || null;
  let L = null, C = null, lineText = '', len = 1;
  const pos = e.pos != null ? e.pos : (e.node ? e.node.start : null);
  if (src && pos != null && src.text != null) {
    const before = src.text.slice(0, pos); L = before.split('\n').length; C = pos - before.lastIndexOf('\n');
    lineText = src.text.split('\n')[L - 1] || '';
    const endPos = e.len ? pos + e.len : (e.node && e.node.end != null ? e.node.end : pos + 1);
    len = Math.max(1, Math.min(endPos, before.length + (lineText.length - C + 1) + 0) - pos);
    len = Math.max(1, Math.min(len, lineText.length - (C - 1)));
  }
  const at = L != null ? (src.file ? `At ${src.file}:${L} char:${C}` : `At line:${L} char:${C}`) : null;
  if (e.parse) {
    if (at) out.push(at, '+ ' + lineText, '+ ' + ' '.repeat(Math.max(0, C - 1)) + '~');
    out.push(e.message);
    out.push('    + CategoryInfo          : ParserError: (:) [], ParentContainsErrorRecordException');
    out.push('    + FullyQualifiedErrorId : ' + e.errorId);
    return out;
  }
  const head = e.cmdName ? `${e.cmdName} : ${e.message}` : e.cmd ? `${e.cmd} : ${e.message}` : e.message;
  out.push(...head.split('\n'));
  if (e.suggestion) out.push(e.suggestion);
  if (at) out.push(at, '+ ' + lineText, '+ ' + ' '.repeat(Math.max(0, C - 1)) + '~'.repeat(len));
  out.push('    + CategoryInfo          : ' + catInfo(e));
  out.push('    + FullyQualifiedErrorId : ' + fqid(e));
  out.push('');
  return out;
}
/* display entries -> [{cls, text}] */
function render(display, opts) {
  const out = [];
  const push = (cls, lines) => lines.forEach(t => out.push({ cls, text: t }));
  let i = 0;
  while (i < display.length) {
    const d = display[i];
    if (d.k !== 'obj') {
      if (d.k === 'err') { if (d.lines) push('err', d.lines); else { push('err', errorLines(d.e, opts)); if (d.e.note) out.push({ cls: 'note', text: d.e.note }); } }
      else if (d.k === 'warn') push('warn', ('WARNING: ' + d.text).split('\n'));
      else if (d.k === 'host') out.push({ cls: 'host', text: d.text, color: d.color, bg: d.bg });
      else if (d.k === 'note') out.push({ cls: 'note', text: d.text });
      else if (d.k === 'verbose') push('verbose', ('VERBOSE: ' + d.text).split('\n'));
      i++; continue;
    }
    const key = shapeKey(d.v);
    const objs = [];
    let j = i;
    while (j < display.length && display[j].k === 'obj' && shapeKey(display[j].v) === key) { objs.push(display[j].v); j++; }
    if (key === 'scalar' || key === 'array') push('out', objs.flatMap(scalarLines));
    else if (key === 'error') objs.forEach(er => { push('err', errorLines(er[SRC] instanceof PSError ? er[SRC] : new PSError(toStr(er)), opts)); });
    else push('out', renderObjects(objs));
    i = j;
  }
  // collapse runs of blank lines
  const res = [];
  for (const l of out) { if (l.text === '' && res.length && res[res.length - 1].text === '' && res[res.length - 1].cls === l.cls) continue; res.push(l); }
  while (res.length && res[0].text === '' && res[0].cls === 'out') res.shift();
  while (res.length && res[res.length - 1].text === '' && res[res.length - 1].cls !== 'note') res.pop();
  return res;
}
function renderText(values) { return render(values.map(v => ({ k: 'obj', v }))).map(l => l.text).join('\n'); }
Object.assign(PSX, { render, renderText, renderTable, renderList, cellStr, errorLines, viewOf, defaultView });
})(typeof window !== 'undefined' ? window : globalThis);
