/* az-cli.js: the Azure CLI shell layer.
   - a JMESPath implementation for --query
   - argument parsing (--name value, --x=value, short aliases, multi-value options)
   - output formats (json sorted like the real CLI, table, tsv, yaml, none)
   - the command registry, help, tab completion, and the `az` native command inside the console.
   Command handlers live in az-cmds.js. No eval anywhere: commands are matched against the registry. */
(function (G) {
'use strict';
const AZ = G.AZ, PSX = G.PSX;
const lc = AZ.lc;

/* ================= JMESPath ================= */
const JP = (function () {
  const TOK = { EOF: 'EOF', ID: 'ID', QID: 'QID', RAW: 'RAW', LIT: 'LIT', NUM: 'NUM', DOT: '.', STAR: '*', FLAT: '[]', FILTER: '[?', LB: '[', RB: ']', LC: '{', RC: '}', COMMA: ',', COLON: ':', PIPE: '|', OR: '||', AND: '&&', NOT: '!', EQ: '==', NE: '!=', LT: '<', LTE: '<=', GT: '>', GTE: '>=', LP: '(', RP: ')', AT: '@', EXPREF: '&' };
  const BP = { EOF: 0, ID: 0, QID: 0, RB: 0, RP: 0, COMMA: 0, RC: 0, NUM: 0, AT: 0, EXPREF: 0, RAW: 0, LIT: 0, '|': 1, '||': 2, '&&': 3, '==': 5, '!=': 5, '<': 5, '<=': 5, '>': 5, '>=': 5, '[]': 9, '*': 20, '[?': 21, '.': 40, '!': 45, '{': 50, '[': 55, '(': 60 };
  function lex(s) {
    const out = []; let i = 0;
    const isId0 = c => /[A-Za-z_]/.test(c), isId = c => /[A-Za-z0-9_]/.test(c);
    while (i < s.length) {
      const c = s[i];
      if (c === ' ' || c === '\t' || c === '\n') { i++; continue; }
      if (isId0(c)) { let j = i; while (j < s.length && isId(s[j])) j++; out.push({ t: TOK.ID, v: s.slice(i, j) }); i = j; continue; }
      if (c === '"') { let j = i + 1, v = ''; while (j < s.length && s[j] !== '"') { if (s[j] === '\\') { v += s[j + 1]; j += 2; } else v += s[j++]; } out.push({ t: TOK.QID, v }); i = j + 1; continue; }
      if (c === "'") { let j = i + 1, v = ''; while (j < s.length && s[j] !== "'") { if (s[j] === '\\' && s[j + 1] === "'") { v += "'"; j += 2; } else v += s[j++]; } out.push({ t: TOK.RAW, v }); i = j + 1; continue; }
      if (c === '`') { let j = i + 1, v = ''; while (j < s.length && s[j] !== '`') { if (s[j] === '\\' && s[j + 1] === '`') { v += '`'; j += 2; } else v += s[j++]; } let val; try { val = JSON.parse(v); } catch (e) { try { val = JSON.parse('"' + v + '"'); } catch (e2) { throw new Error('Invalid literal: ' + v); } } out.push({ t: TOK.LIT, v: val }); i = j + 1; continue; }
      if (/[0-9-]/.test(c) && (c !== '-' || /[0-9]/.test(s[i + 1] || ''))) { let j = i + 1; while (j < s.length && /[0-9]/.test(s[j])) j++; out.push({ t: TOK.NUM, v: +s.slice(i, j) }); i = j; continue; }
      const two = s.slice(i, i + 2);
      if (two === '[]') { out.push({ t: TOK.FLAT }); i += 2; continue; }
      if (two === '[?') { out.push({ t: TOK.FILTER }); i += 2; continue; }
      if (two === '||') { out.push({ t: TOK.OR }); i += 2; continue; }
      if (two === '&&') { out.push({ t: TOK.AND }); i += 2; continue; }
      if (two === '==' || two === '!=' || two === '<=' || two === '>=') { out.push({ t: two }); i += 2; continue; }
      if ('.*[]{},:|!<>()@&'.includes(c)) { out.push({ t: c === '[' ? TOK.LB : c === ']' ? TOK.RB : c === '{' ? TOK.LC : c === '}' ? TOK.RC : c === '(' ? TOK.LP : c === ')' ? TOK.RP : c === '@' ? TOK.AT : c === '&' ? TOK.EXPREF : c === '|' ? TOK.PIPE : c === '!' ? TOK.NOT : c }); i++; continue; }
      throw new Error(`Unknown character '${c}' at position ${i}`);
    }
    out.push({ t: TOK.EOF }); return out;
  }
  function parse(expr) {
    const toks = lex(expr); let p = 0;
    const peek = (k) => toks[p + (k || 0)].t, adv = () => toks[p++];
    const bp = t => BP[t] != null ? BP[t] : 0;
    function expression(rbp) { let t = adv(); let left = nud(t); while (rbp < bp(peek())) { t = adv(); left = led(t, left); } return left; }
    function nud(t) {
      switch (t.t) {
        case TOK.LIT: return { type: 'Literal', value: t.v };
        case TOK.RAW: return { type: 'Literal', value: t.v };
        case TOK.ID: if (peek() === TOK.LP) { adv(); const args = []; while (peek() !== TOK.RP) { args.push(peek() === TOK.EXPREF ? (adv(), { type: 'ExpRef', child: expression(0) }) : expression(0)); if (peek() === TOK.COMMA) adv(); } adv(); return { type: 'Function', name: t.v, args }; } return { type: 'Field', name: t.v };
        case TOK.QID: return { type: 'Field', name: t.v };
        case TOK.STAR: { const right = peek() === TOK.RB ? { type: 'Identity' } : projectionRhs(BP['*']); return { type: 'ValueProjection', left: { type: 'Identity' }, right }; }
        case TOK.FILTER: return led(t, { type: 'Identity' });
        case TOK.LC: return multiHash();
        case TOK.FLAT: return { type: 'Projection', left: { type: 'Flatten', child: { type: 'Identity' } }, right: projectionRhs(BP['[]']) };
        case TOK.LB: {
          if (peek() === TOK.NUM || peek() === TOK.COLON) { const r = indexOrSlice(); return projectIfSlice({ type: 'Identity' }, r); }
          if (peek() === TOK.STAR && peek(1) === TOK.RB) { adv(); adv(); return { type: 'Projection', left: { type: 'Identity' }, right: projectionRhs(BP['*']) }; }
          return multiList();
        }
        case TOK.AT: return { type: 'Identity' };
        case TOK.NOT: return { type: 'Not', child: expression(BP['!']) };
        case TOK.LP: { const e = expression(0); expect(TOK.RP); return e; }
        case TOK.EXPREF: return { type: 'ExpRef', child: expression(BP['&'] || 0) };
        default: throw new Error(`Unexpected token: ${t.t}`);
      }
    }
    function led(t, left) {
      switch (t.t) {
        case TOK.DOT: { if (peek() === TOK.STAR) { adv(); return { type: 'ValueProjection', left, right: projectionRhs(BP['*']) }; } return { type: 'Sub', left, right: dotRhs(BP['.']) }; }
        case TOK.PIPE: return { type: 'Pipe', left, right: expression(BP['|']) };
        case TOK.OR: return { type: 'Or', left, right: expression(BP['||']) };
        case TOK.AND: return { type: 'And', left, right: expression(BP['&&']) };
        case TOK.LP: throw new Error('Unexpected (');
        case TOK.FILTER: { const cond = expression(0); expect(TOK.RB); return { type: 'FilterProjection', left, cond, right: peek() === TOK.FLAT ? { type: 'Identity' } : projectionRhs(BP['[?']) }; }
        case TOK.FLAT: return { type: 'Projection', left: { type: 'Flatten', child: left }, right: projectionRhs(BP['[]']) };
        case TOK.EQ: case TOK.NE: case TOK.LT: case TOK.LTE: case TOK.GT: case TOK.GTE: return { type: 'Cmp', op: t.t, left, right: expression(BP[t.t]) };
        case TOK.LB: {
          if (peek() === TOK.NUM || peek() === TOK.COLON) { const r = indexOrSlice(); return projectIfSlice(left, r); }
          expect(TOK.STAR); expect(TOK.RB); return { type: 'Projection', left, right: projectionRhs(BP['*']) };
        }
        default: throw new Error(`Unexpected token: ${t.t}`);
      }
    }
    function expect(tt) { const t = adv(); if (t.t !== tt) throw new Error(`Expected ${tt}, got ${t.t}`); return t; }
    function indexOrSlice() {
      const parts = [null, null, null]; let i = 0;
      while (peek() !== TOK.RB) { if (peek() === TOK.COLON) { i++; adv(); } else if (peek() === TOK.NUM) { parts[i] = adv().v; } else throw new Error('Bad slice'); }
      adv();
      return i === 0 ? { type: 'Index', value: parts[0] } : { type: 'Slice', parts };
    }
    function projectIfSlice(left, r) { const ie = { type: 'IndexExpr', left, right: r }; return r.type === 'Slice' ? { type: 'Projection', left: ie, right: projectionRhs(BP['*']) } : ie; }
    function projectionRhs(rbp) {
      const t = peek();
      if (bp(t) < 10) return { type: 'Identity' };
      if (t === TOK.LB) return expression(rbp);
      if (t === TOK.FILTER) return expression(rbp);
      if (t === TOK.DOT) { adv(); return dotRhs(rbp); }
      throw new Error('Syntax error after projection');
    }
    function dotRhs(rbp) {
      const t = peek();
      if (t === TOK.ID || t === TOK.QID || t === TOK.STAR) return expression(rbp);
      if (t === TOK.LB) { adv(); return multiList(); }
      if (t === TOK.LC) { adv(); return multiHash(); }
      throw new Error('Syntax error after "."');
    }
    function multiList() { const items = []; while (peek() !== TOK.RB) { items.push(expression(0)); if (peek() === TOK.COMMA) adv(); } adv(); return { type: 'MultiList', items }; }
    function multiHash() { const pairs = []; while (peek() !== TOK.RC) { const k = adv(); if (k.t !== TOK.ID && k.t !== TOK.QID) throw new Error('Expected key in multiselect hash'); expect(TOK.COLON); pairs.push([k.v, expression(0)]); if (peek() === TOK.COMMA) adv(); } adv(); return { type: 'MultiHash', pairs }; }
    const ast = expression(0);
    if (peek() !== TOK.EOF) throw new Error(`Unexpected token after expression: ${peek()}`);
    return ast;
  }
  const isFalse = v => v === null || v === false || v === '' || (Array.isArray(v) && !v.length) || (v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
  const typeOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'object' ? 'object' : typeof v;
  const eqv = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function ev(n, d) {
    switch (n.type) {
      case 'Identity': return d;
      case 'Literal': return n.value;
      case 'Field': if (d && typeof d === 'object' && !Array.isArray(d)) { if (n.name in d) return d[n.name]; return null; } return null;
      case 'Sub': return ev(n.right, ev(n.left, d));
      case 'IndexExpr': { const base = ev(n.left, d); if (n.right.type === 'Index') { if (!Array.isArray(base)) return null; const i = n.right.value < 0 ? base.length + n.right.value : n.right.value; return base[i] === undefined ? null : base[i]; } return slice(base, n.right.parts); }
      case 'Projection': { const base = ev(n.left, d); if (!Array.isArray(base)) return null; const out = []; for (const x of base) { const v = ev(n.right, x); if (v !== null) out.push(v); } return out; }
      case 'ValueProjection': { const base = ev(n.left, d); if (!base || typeof base !== 'object' || Array.isArray(base)) return null; const out = []; for (const x of Object.values(base)) { const v = ev(n.right, x); if (v !== null) out.push(v); } return out; }
      case 'FilterProjection': { const base = ev(n.left, d); if (!Array.isArray(base)) return null; const out = []; for (const x of base) if (!isFalse(ev(n.cond, x))) { const v = ev(n.right, x); if (v !== null) out.push(v); } return out; }
      case 'Flatten': { const base = ev(n.child, d); if (!Array.isArray(base)) return null; const out = []; for (const x of base) if (Array.isArray(x)) out.push(...x); else out.push(x); return out; }
      case 'Pipe': return ev(n.right, ev(n.left, d));
      case 'Or': { const l = ev(n.left, d); return isFalse(l) ? ev(n.right, d) : l; }
      case 'And': { const l = ev(n.left, d); return isFalse(l) ? l : ev(n.right, d); }
      case 'Not': return isFalse(ev(n.child, d));
      case 'Cmp': { const a = ev(n.left, d), b = ev(n.right, d); switch (n.op) { case '==': return eqv(a, b); case '!=': return !eqv(a, b); default: if (typeof a !== 'number' || typeof b !== 'number') return null; return n.op === '<' ? a < b : n.op === '<=' ? a <= b : n.op === '>' ? a > b : a >= b; } }
      case 'MultiList': return d === null ? null : n.items.map(x => ev(x, d));
      case 'MultiHash': { if (d === null) return null; const o = {}; for (const [k, e] of n.pairs) o[k] = ev(e, d); Object.defineProperty(o, '__ordered', { value: true, enumerable: false }); return o; }
      case 'ExpRef': return { __expref: n.child };
      case 'Function': return fn(n.name, n.args.map(a => a.type === 'ExpRef' ? { __expref: a.child } : ev(a, d)));
    }
    throw new Error('Unknown node ' + n.type);
  }
  function slice(arr, parts) {
    if (!Array.isArray(arr) && typeof arr !== 'string') return null;
    let [start, stop, step] = parts; step = step == null ? 1 : step; const len = arr.length;
    const norm = (v, d) => v == null ? d : v < 0 ? Math.max(len + v, step < 0 ? -1 : 0) : Math.min(v, step < 0 ? len - 1 : len);
    start = norm(start, step < 0 ? len - 1 : 0); stop = norm(stop, step < 0 ? -1 : len);
    const out = []; if (step > 0) for (let i = start; i < stop; i += step) out.push(arr[i]); else for (let i = start; i > stop; i += step) out.push(arr[i]);
    return typeof arr === 'string' ? out.join('') : out;
  }
  function fn(name, a) {
    const need = (n, t) => { if (a.length !== n) throw new Error(`invalid-arity: ${name}() takes ${n} arguments`); };
    switch (name) {
      case 'length': need(1); if (typeof a[0] === 'string' || Array.isArray(a[0])) return a[0].length; if (a[0] && typeof a[0] === 'object') return Object.keys(a[0]).length; throw new Error('invalid-type: length()');
      case 'contains': need(2); if (typeof a[0] === 'string') return a[0].includes(a[1]); if (Array.isArray(a[0])) return a[0].some(x => eqv(x, a[1])); return false;
      case 'starts_with': need(2); return typeof a[0] === 'string' && a[0].startsWith(a[1]);
      case 'ends_with': need(2); return typeof a[0] === 'string' && a[0].endsWith(a[1]);
      case 'keys': need(1); return a[0] && typeof a[0] === 'object' ? Object.keys(a[0]) : null;
      case 'values': need(1); return a[0] && typeof a[0] === 'object' ? Object.values(a[0]) : null;
      case 'join': need(2); return Array.isArray(a[1]) ? a[1].join(a[0]) : null;
      case 'to_string': need(1); return typeof a[0] === 'string' ? a[0] : JSON.stringify(a[0]);
      case 'to_number': need(1); { const v = Number(a[0]); return isNaN(v) ? null : v; }
      case 'type': need(1); return typeOf(a[0]);
      case 'reverse': need(1); return Array.isArray(a[0]) ? a[0].slice().reverse() : typeof a[0] === 'string' ? a[0].split('').reverse().join('') : null;
      case 'not_null': for (const x of a) if (x !== null) return x; return null;
      case 'sum': need(1); return (a[0] || []).reduce((s, x) => s + x, 0);
      case 'avg': need(1); return a[0] && a[0].length ? a[0].reduce((s, x) => s + x, 0) / a[0].length : null;
      case 'max': need(1); return a[0] && a[0].length ? a[0].reduce((m, x) => x > m ? x : m) : null;
      case 'min': need(1); return a[0] && a[0].length ? a[0].reduce((m, x) => x < m ? x : m) : null;
      case 'abs': return Math.abs(a[0]); case 'floor': return Math.floor(a[0]); case 'ceil': return Math.ceil(a[0]);
      case 'sort': need(1); return (a[0] || []).slice().sort((x, y) => x < y ? -1 : x > y ? 1 : 0);
      case 'sort_by': need(2); return (a[0] || []).slice().sort((x, y) => { const vx = ev(a[1].__expref, x), vy = ev(a[1].__expref, y); return vx < vy ? -1 : vx > vy ? 1 : 0; });
      case 'max_by': need(2); { const arr = a[0] || []; if (!arr.length) return null; return arr.reduce((m, x) => ev(a[1].__expref, x) > ev(a[1].__expref, m) ? x : m); }
      case 'min_by': need(2); { const arr = a[0] || []; if (!arr.length) return null; return arr.reduce((m, x) => ev(a[1].__expref, x) < ev(a[1].__expref, m) ? x : m); }
      case 'map': need(2); return (a[1] || []).map(x => ev(a[0].__expref, x));
    }
    throw new Error(`unknown-function: Unknown function: ${name}()`);
  }
  return { search(data, expr) { return ev(parse(expr), data); }, parse };
})();
AZ.jmespath = JP;

/* ================= output formats ================= */
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') { if (v.__ordered) { const o = {}; for (const k of Object.keys(v)) o[k] = sortKeys(v[k]); return o; } const o = {}; for (const k of Object.keys(v).sort((a, b) => a < b ? -1 : a > b ? 1 : 0)) o[k] = sortKeys(v[k]); return o; }
  return v;
}
function toJson(v) { return JSON.stringify(sortKeys(v), null, 2); }
const isScalar = v => v === null || v === undefined || typeof v !== 'object';
function scalarStr(v) { if (v === null || v === undefined) return ''; if (typeof v === 'boolean') return v ? 'True' : 'False'; return String(v); }
function pascal(k) { return k.charAt(0).toUpperCase() + k.slice(1); }
function genericRows(data, ordered) {
  const items = Array.isArray(data) ? data : [data];
  if (items.every(isScalar)) return { cols: ['Result'], rows: items.map(x => [scalarStr(x)]) };
  const cols = [];
  for (const it of items) { if (!it || typeof it !== 'object') continue; const keys = it.__ordered || ordered ? Object.keys(it) : Object.keys(it).sort((a, b) => a < b ? -1 : a > b ? 1 : 0); for (const k of keys) if (isScalar(it[k]) && !cols.includes(k)) cols.push(k); }
  return { cols: cols.map(c => (items[0] && items[0].__ordered) ? c : pascal(c)), keys: cols, rows: items.map(it => cols.map(k => scalarStr(it && it[k]))) };
}
function renderTable(cols, rows) {
  const w = cols.map((c, i) => Math.max(c.length, ...rows.map(r => String(r[i] == null ? '' : r[i]).length)));
  const line = r => r.map((x, i) => String(x == null ? '' : x).padEnd(w[i])).join('  ').replace(/\s+$/, '');
  return [line(cols), w.map(n => '-'.repeat(n)).join('  ')].concat(rows.map(line));
}
function toTable(data, spec, queried) {
  if (data === null || data === undefined) return [];
  if (!queried && spec && spec.table) {
    const t = spec.table;
    const items = Array.isArray(data) ? data : [data];
    if (typeof t === 'function') { const rows = t(data); if (!rows.length) return []; const cols = Object.keys(rows[0]); return renderTable(cols, rows.map(r => cols.map(c => scalarStr(r[c])))); }
    const cols = t.map(x => x[0]);
    return renderTable(cols, items.map(it => t.map(([, path]) => { const v = typeof path === 'function' ? path(it) : JP.search(it, path); return Array.isArray(v) ? v.join(', ') : scalarStr(v); })));
  }
  const g = genericRows(data, queried);
  if (!g.rows.length) return [];
  return renderTable(g.cols, g.rows);
}
function toTsv(data) {
  const items = Array.isArray(data) ? data : [data];
  const out = [];
  for (const it of items) {
    if (isScalar(it)) { out.push(scalarStr(it)); continue; }
    if (Array.isArray(it)) { out.push(it.filter(isScalar).map(scalarStr).join('\t')); continue; }
    const keys = it.__ordered ? Object.keys(it) : Object.keys(it).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
    out.push(keys.filter(k => isScalar(it[k])).map(k => scalarStr(it[k])).join('\t'));
  }
  return out.join('\n').split('\n');
}
function toYaml(v, ind) {
  ind = ind || ''; v = sortKeys(v);
  if (isScalar(v)) return [ind + (v === null ? 'null' : typeof v === 'string' ? (/^[\w./:@-]*$/.test(v) && v !== '' ? v : JSON.stringify(v)) : String(v))];
  const out = [];
  if (Array.isArray(v)) { if (!v.length) return [ind + '[]']; for (const x of v) { const sub = toYaml(x, ind + '  '); out.push(ind + '- ' + sub[0].trimStart()); out.push(...sub.slice(1)); } return out; }
  const keys = Object.keys(v); if (!keys.length) return [ind + '{}'];
  for (const k of keys) { const x = v[k]; if (isScalar(x)) out.push(ind + k + ': ' + toYaml(x)[0].trim()); else if (Array.isArray(x) && !x.length) out.push(ind + k + ': []'); else { out.push(ind + k + ':'); out.push(...toYaml(x, ind + '  ')); } }
  return out;
}
AZ.fmt = { toJson, toTable, toTsv, toYaml, renderTable, sortKeys };

/* ================= registry ================= */
const CMDS = AZ.CMDS = {};
const GROUPS = AZ.GROUPS = {};
const GLOBAL = 'o|output query subscription only-show-errors? verbose? debug? h|help?';
function parseSpec(s) {
  const out = {};
  for (const tok of String(s || '').split(/\s+/).filter(Boolean)) {
    const m = /^(?:([a-z])\|)?([a-z0-9-]+)([!?+*]*)$/i.exec(tok); if (!m) throw new Error('bad arg spec ' + tok);
    out[m[2]] = { short: m[1] || null, long: m[2], required: m[3].includes('!'), flag: m[3].includes('?'), multi: m[3].includes('+') || m[3].includes('*') };
  }
  return out;
}
const GLOBAL_ARGS = parseSpec(GLOBAL);
/* register('vm list', { args, help, tag, write, table, run(a, ctx) }) */
AZ.reg = function (path, spec) {
  spec.path = path; spec.argSpec = Object.assign({}, GLOBAL_ARGS, parseSpec(spec.args));
  CMDS[path] = spec;
  const parts = path.split(' ');
  for (let i = 1; i <= parts.length - 1; i++) { const g = parts.slice(0, i).join(' '); GROUPS[g] = GROUPS[g] || { help: '' }; }
};
AZ.group = function (path, help) { GROUPS[path] = Object.assign(GROUPS[path] || {}, { help }); };

function parseArgs(spec, toks) {
  const a = {}, extra = [];
  const findLong = n => spec.argSpec[n] || null;
  const findShort = c => Object.values(spec.argSpec).find(x => x.short === c) || null;
  for (let i = 0; i < toks.length; i++) {
    let t = toks[i]; let def = null, val;
    if (/^--[a-z0-9-]+(=.*)?$/i.test(t)) { const eq = t.indexOf('='); const name = lc(eq < 0 ? t.slice(2) : t.slice(2, eq)); def = findLong(name); if (eq >= 0) val = t.slice(eq + 1); if (!def) { extra.push(t); if (eq < 0 && toks[i + 1] != null && !/^-/.test(toks[i + 1])) extra.push(toks[++i]); continue; } }
    else if (/^-[a-z]$/i.test(t)) { def = findShort(t[1]); if (!def) { extra.push(t); continue; } }
    else { extra.push(t); continue; }
    const key = def.long;
    if (def.flag) { if (val === undefined && toks[i + 1] != null && /^(true|false|yes|no|0|1|t|f|y|n)$/i.test(toks[i + 1])) val = toks[++i]; a[key] = val === undefined ? true : !/^(false|0|no|f|n)$/i.test(val); continue; }
    if (val === undefined) {
      if (def.multi) { const vals = []; while (toks[i + 1] != null && !isOpt(spec, toks[i + 1])) vals.push(toks[++i]); a[key] = (a[key] || []).concat(vals); if (!vals.length) return { error: `argument --${key}: expected at least one argument` }; continue; }
      if (toks[i + 1] == null) return { error: `argument --${key}${def.short ? '/-' + def.short : ''}: expected one argument` };
      val = toks[++i];
    }
    a[key] = def.multi ? (a[key] || []).concat([val]) : val;
  }
  const missing = Object.values(spec.argSpec).filter(d => d.required && !(d.long in a));
  return { a, extra, missing };
}
function isOpt(spec, t) { if (/^--[a-z]/i.test(t)) return true; if (/^-[a-z]$/i.test(t)) return true; return false; }

/* ================= execution ================= */
const CLI_VERSION = '2.67.0';
function emitErr(I, lines) { I.display.push({ k: 'err', lines: [].concat(lines) }); I.lastOk = false; }
function emitWarn(I, text) { I.display.push({ k: 'warn', text }); }
function armError(e) {
  const code = e.code || 'Error', msg = e.message || String(e);
  const lines = [`ERROR: (${code}) ${msg.split('\n')[0]}`, `Code: ${code}`, `Message: ${msg}`];
  if (e.details) lines.push(...e.details.map(d => `Exception Details:\t(${d.code}) ${d.message}`));
  return lines;
}
AZ.cliError = armError;
function resolveCmd(toks) {
  let best = null;
  for (let n = Math.min(toks.length, 5); n >= 1; n--) { const p = toks.slice(0, n).map(lc).join(' '); if (CMDS[p]) { best = { path: p, rest: toks.slice(n) }; break; } }
  return best;
}
function groupOf(toks) { let g = ''; for (let n = Math.min(toks.length, 4); n >= 1; n--) { const p = toks.slice(0, n).map(lc).join(' '); if (GROUPS[p]) { g = p; break; } } return g; }
function childrenOf(g) {
  const prefix = g ? g + ' ' : '';
  const groups = new Set(), cmds = new Set();
  for (const p of Object.keys(GROUPS)) if (p.startsWith(prefix) && p !== g && !p.slice(prefix.length).includes(' ')) groups.add(p.slice(prefix.length));
  for (const p of Object.keys(CMDS)) if (p.startsWith(prefix) && !p.slice(prefix.length).includes(' ')) cmds.add(p.slice(prefix.length));
  return { groups: [...groups].sort(), cmds: [...cmds].sort() };
}
AZ.childrenOf = childrenOf;
function helpGroup(g) {
  const ch = childrenOf(g); const out = ['', 'Group', `    az ${g}${GROUPS[g] && GROUPS[g].help ? ' : ' + GROUPS[g].help : ''}`, ''];
  if (ch.groups.length) { out.push('Subgroups:'); const w = Math.max(...ch.groups.map(x => x.length)); ch.groups.forEach(x => out.push(`    ${x.padEnd(w)} : ${(GROUPS[(g ? g + ' ' : '') + x] || {}).help || ''}`)); out.push(''); }
  if (ch.cmds.length) { out.push('Commands:'); const w = Math.max(...ch.cmds.map(x => x.length)); ch.cmds.forEach(x => out.push(`    ${x.padEnd(w)} : ${(CMDS[(g ? g + ' ' : '') + x] || {}).help || ''}`)); out.push(''); }
  out.push(`To search AI knowledge base for examples, use: az find "az ${g}"`, '');
  return out;
}
function helpCmd(spec) {
  const out = ['', 'Command', `    az ${spec.path} : ${spec.help || ''}`, ''];
  const own = Object.values(parseSpec(spec.args));
  if (own.length) {
    out.push('Arguments');
    for (const d of own) out.push(`    --${d.long}${d.short ? ' -' + d.short : ''}${d.required ? ' [Required]' : ''}${d.flag ? '' : d.multi ? ' <values...>' : ''}${spec.argHelp && spec.argHelp[d.long] ? ' : ' + spec.argHelp[d.long] : ''}`);
    out.push('');
  }
  out.push('Global Arguments', '    --debug             : Increase logging verbosity to show all debug logs.', '    --help -h           : Show this help message and exit.', '    --only-show-errors  : Only show errors, suppressing warnings.', '    --output -o         : Output format.  Allowed values: json, jsonc, none, table, tsv, yaml, yamlc.  Default: json.', '    --query             : JMESPath query string. See http://jmespath.org/ for more information and examples.', '    --subscription      : Name or ID of subscription.', '    --verbose           : Increase logging verbosity. Use --debug for full debug logs.', '');
  if (spec.examples && spec.examples.length) { out.push('Examples'); spec.examples.forEach(([d, c]) => out.push(`    ${d}`, `        ${c}`, '')); }
  return out;
}
AZ.supportedIn = function (g) { const ch = childrenOf(g); return ch.groups.concat(ch.cmds); };

function azMain({ I, env, args }) {
  const st = env.az;
  const toks = args.slice();
  if (!toks.length) return ['', '     /\\', '    /  \\    _____   _ _  ___ _', '   / /\\ \\  |_  / | | | \'__/ _ \\', '  / ____ \\  / /| |_| | | |  __/', ' /_/    \\_\\/___|\\__,_|_|  \\___|', '', '', 'Welcome to the cool new Azure CLI!', '', `Use \`az --version\` to display the current version.`, 'Here are the base commands:', ''].concat(childrenOf('').groups.map(g => `    ${g.padEnd(18)} : ${(GROUPS[g] || {}).help || ''}`));
  if (toks.length === 1 && /^(--version|version)$/i.test(toks[0])) return [`azure-cli                         ${CLI_VERSION}`, '', 'core                              ' + CLI_VERSION, 'telemetry                          1.1.0', '', 'Extensions:', 'monitor-control-service            1.2.0', 'serial-console                    1.0.0b1', '', 'Dependencies:', 'msal                              1.31.0', 'azure-mgmt-resource               23.1.1', '', 'Python location \'/usr/bin/python3.12\'', '', 'Legal docs and information: aka.ms/AzureCliLegal', '', '', 'Your CLI is up-to-date.'];
  const wantsHelp = toks.some(t => t === '-h' || t === '--help');
  const hit = resolveCmd(toks.filter(t => t !== '-h' && t !== '--help'));
  if (wantsHelp) { if (hit && !hit.rest.filter(t => !/^-/.test(t)).length) return helpCmd(CMDS[hit.path]); const g = groupOf(toks.filter(t => !/^-/.test(t))); return helpGroup(g); }
  if (!hit) {
    const g = groupOf(toks);
    const bad = toks[g ? g.split(' ').length : 0];
    if (g && !bad) return helpGroup(g);
    const known = AZ.supportedIn(g);
    const lines = g ? [`ERROR: '${bad}' is misspelled or not recognized by the system.`, `az ${g}: '${bad}' is not in the 'az ${g}' command group. See 'az ${g} --help'.`] : [`ERROR: '${bad}' is misspelled or not recognized by the system.`, `az: '${bad}' is not in the 'az' command group. See 'az --help'. If the command is from an extension, please make sure the corresponding extension is installed. To learn more about extensions, please visit https://docs.microsoft.com/cli/azure/azure-cli-extensions-overview`];
    emitErr(I, lines);
    I.note(`במעבדה נתמכות תחת az${g ? ' ' + g : ''}: ${known.join(', ')}. פקודות נוספות קיימות ב-Azure CLI האמיתי אבל לא מדומות כאן.`);
    if (st) AZ.emit(st, { kind: 'unknown', cmd: 'az ' + toks.join(' ') });
    return [];
  }
  const spec = CMDS[hit.path];
  const pa = parseArgs(spec, hit.rest);
  if (pa.error) { emitErr(I, [`ERROR: ${pa.error}`, '', `Examples from AI knowledge base:`, `az ${spec.path} ${spec.example || ''}`.trim(), '', `Read more about the command in reference docs: az ${spec.path} --help`]); return []; }
  if (pa.extra.length) { emitErr(I, [`ERROR: unrecognized arguments: ${pa.extra.join(' ')}`, '', `Examples from AI knowledge base:`, `az ${spec.path} ${spec.example || ''}`.trim(), '', `https://docs.microsoft.com/en-US/cli/azure/${spec.path.split(' ')[0]}#az-${spec.path.replace(/ /g, '-')}`, 'Read more about the command in reference docs']); I.note(`הארגומנט ${pa.extra[0]} לא מוכר לפקודה az ${spec.path}. הריצו az ${spec.path} --help לרשימת הארגומנטים.`); return []; }
  if (pa.missing.length) { emitErr(I, [`ERROR: the following arguments are required: ${pa.missing.map(d => '--' + d.long + (d.short ? '/-' + d.short : '')).join(', ')}`, '', `Examples from AI knowledge base:`, `az ${spec.path} ${spec.example || ''}`.trim(), '', `Read more about the command in reference docs: az ${spec.path} --help`]); return []; }
  if (!st && !spec.noLogin) { emitErr(I, ["ERROR: Please run 'az login' to setup account."]); I.note('המסוף הזה מחובר לדומיין corp.local, לא ל-Azure. פקודות Azure רצות ב-Cloud Shell של מסלול AZ-104.'); return []; }
  const out = { warn: t => emitWarn(I, t), note: t => (I.noteAfter ? I.noteAfter(t) : I.note(t)) };
  let data;
  try {
    data = spec.run(pa.a, { st, I, env, out, path: spec.path });
  } catch (e) {
    if (e && e.plain) { emitErr(I, String(e.message).split('\n').map((l, i) => i === 0 ? 'ERROR: ' + l : l)); if (st) AZ.emit(st, { kind: 'cmd', cli: 'az', path: spec.path, tag: spec.tag, ok: false, error: e.code || 'error' }); if (e.noteHe) I.note(e.noteHe); return []; }
    if (e && e.code) { emitErr(I, armError(e)); if (st) AZ.emit(st, { kind: 'cmd', cli: 'az', path: spec.path, tag: spec.tag, ok: false, error: e.code }); if (e.noteHe) I.note(e.noteHe); return []; }
    throw e;
  }
  if (st) AZ.emit(st, { kind: 'cmd', cli: 'az', path: spec.path, tag: spec.tag, write: !!spec.write, ok: true, args: pa.a });
  if (data && data.__raw) return data.lines;
  if (data === undefined || pa.a.output === 'none') return [];
  let res = data;
  if (pa.a.query) { try { res = JP.search(data, pa.a.query); } catch (e) { emitErr(I, [`ERROR: argument --query: invalid jmespath_type value: '${pa.a.query}'`, `${e.message}`]); return []; } }
  const fmt = lc(pa.a.output || 'json');
  if (fmt === 'table') return toTable(res, spec, !!pa.a.query);
  if (fmt === 'tsv') return res === null || res === undefined ? [] : toTsv(res);
  if (fmt === 'yaml' || fmt === 'yamlc') return toYaml(res);
  if (fmt === 'json' || fmt === 'jsonc') return res === null || res === undefined ? [] : toJson(res).split('\n');
  emitErr(I, [`ERROR: argument --output/-o: invalid choice: '${pa.a.output}' (choose from 'json', 'jsonc', 'none', 'table', 'tsv', 'yaml', 'yamlc')`]);
  return [];
}
AZ.azMain = azMain;
if (PSX && PSX.NATIVE) {
  PSX.NATIVE.az = { run: azMain };
  /* completion: az <group> <command> --option */
  PSX.NATIVE_COMPLETE = PSX.NATIVE_COMPLETE || {};
  PSX.NATIVE_COMPLETE.az = function (left) {
    const seg = left.split(/[|;]/).pop().replace(/^\s+/, '');
    const parts = seg.split(/\s+/); const frag = parts[parts.length - 1]; const before = parts.slice(1, -1).filter(t => !/^-/.test(t));
    if (frag.startsWith('-')) { const hit = resolveCmd(before); if (!hit) return null; const opts = Object.values(CMDS[hit.path].argSpec).map(d => '--' + d.long).filter(o => o.startsWith(lc(frag))); return { frag, opts: [...new Set(opts)].sort() }; }
    const g = before.map(lc).join(' ');
    if (!GROUPS[g] && g) return null;
    const ch = childrenOf(g); const opts = ch.groups.concat(ch.cmds).filter(x => x.startsWith(lc(frag)));
    return { frag, opts };
  };
}

/* ================= helpers shared by command handlers ================= */
const H = AZ.cliH = {};
H.need = (v, code, msg) => { if (!v) throw AZ.err(code, msg); return v; };
H.rgNotFound = rg => AZ.err('ResourceGroupNotFound', `Resource group '${rg}' could not be found.`);
H.notFound = (type, name, rg) => AZ.err('ResourceNotFound', `The Resource '${type}/${name}' under resource group '${rg}' was not found. For more details please go to https://aka.ms/ARMResourceNotFoundFix`);
H.checkRg = (st, rg) => { if (rg && !AZ.rg(st, rg)) throw H.rgNotFound(rg); };
H.res = (st, type, name, rg) => { H.checkRg(st, rg); const r = AZ.find(st, type, name, rg); if (!r) throw H.notFound(type, name, rg); return r; };
H.list = (st, type, rg) => { H.checkRg(st, rg); return AZ.all(st, type, rg).sort((x, y) => (lc(x.resourceGroup) + lc(x.name) < lc(y.resourceGroup) + lc(y.name) ? -1 : 1)); };
H.ok = r => { if (!r.ok) { const e = AZ.err(r.error.code, r.error.message); if (r.error.details) e.details = r.error.details; if (r.error.noteHe) e.noteHe = r.error.noteHe; throw e; } return r; };
H.etag = (seed) => `W/"${AZ.guid('etag:' + seed)}"`;
H.ref = (st, id) => (id ? { id, resourceGroup: AZ.parseId(id).rg } : null);
H.bool = v => (v === true || /^(true|yes|1)$/i.test(String(v)));
H.tags = (arr) => { const t = {}; (arr || []).forEach(x => { const i = String(x).indexOf('='); if (i < 0) t[x] = ''; else t[x.slice(0, i)] = x.slice(i + 1); }); return t; };
H.raw = lines => ({ __raw: true, lines: [].concat(lines) });
})(typeof window !== 'undefined' ? window : globalThis);
