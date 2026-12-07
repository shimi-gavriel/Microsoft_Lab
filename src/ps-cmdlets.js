/* ps-cmdlets.js: the cmdlets, native commands, output views, aliases and help
   that make the simulated console usable for the training missions. */
(function (G) {
'use strict';
const PSX = G.PSX;
const { mk, toStr, toNum, toArr, truthy, collapse, unroll, cmp, eq, wild, isWild, getProp, setProp, Hashtable, ScriptBlock, SecureString, TimeSpan, PSError, fmtNum, roundEven, lc } = PSX;

const CMDS = PSX.CMDS = {};
const CMDS_LC = PSX.CMDS_LC = {};
const VIEWS = {};
const ALIASES = {
  '?': 'Where-Object', where: 'Where-Object', '%': 'ForEach-Object', foreach: 'ForEach-Object',
  select: 'Select-Object', sort: 'Sort-Object', group: 'Group-Object', measure: 'Measure-Object',
  ft: 'Format-Table', fl: 'Format-List', gm: 'Get-Member', gcm: 'Get-Command', ghy: 'Get-History',
  gc: 'Get-Content', cat: 'Get-Content', sc: 'Set-Content', ac: 'Add-Content', gci: 'Get-ChildItem', ls: 'Get-ChildItem', dir: 'Get-ChildItem',
  echo: 'Write-Output', write: 'Write-Output', gsv: 'Get-Service', gps: 'Get-Process', ps: 'Get-Process',
  cls: 'Clear-Host', clear: 'Clear-Host', sls: 'Select-String', icm: 'Invoke-Command', iex: 'Invoke-Expression',
  gu: 'Get-ADUser', sort_object: 'Sort-Object', tee: 'Tee-Object', fw: 'Format-Wide', man: 'Get-Help', help: 'Get-Help',
  gv: 'Get-Variable', sv: 'Set-Variable', gal: 'Get-Alias', measure_object: 'Measure-Object', oss: 'Out-String',
  gm_: 'Get-Member', epcsv: 'Export-Csv', ipcsv: 'Import-Csv', ogv: 'Out-GridView', rcjb: 'Receive-Job',
  set: 'Set-Variable', cd: 'Set-Location', pwd: 'Get-Location', pushd: 'Push-Location', popd: 'Pop-Location',
};

function def(name, spec) { spec.name = name; spec.ns = spec.ns || 'Microsoft.PowerShell.Commands'; CMDS[name] = spec; CMDS_LC[lc(name)] = spec; }
function P(type, opts) { return Object.assign({ type }, opts || {}); }

/* ---------- identity helpers for the simulated AD ---------- */
function identToName(v) {
  if (v == null) return null;
  if (isO(v)) { const n = getProp(v, 'SamAccountName') || getProp(v, 'Name') || getProp(v, 'DistinguishedName'); if (n != null) return toStr(n); }
  return toStr(v);
}
function isO(v) { return v !== null && typeof v === 'object' && v[PSX.S.T] !== undefined; }
function findUser(env, id, inccomputer) {
  const s = identToName(id); if (s == null) return null; const key = lc(s);
  let u = env.users.find(x => lc(x.sam) === key || lc(x.sam) === key.replace(/^corp\\/, '') || lc(x.upn) === key || lc(x.dn) === key || lc(x.display) === key || x.sid === s || lc(x.guid) === key);
  if (!u && incompat(key)) u = env.users.find(x => lc(x.sam) === key.split('\\').pop());
  return u || null;
}
function incompat(k) { return k.includes('\\'); }
function findComputer(env, id) { const s = identToName(id); if (s == null) return null; const key = lc(s).replace(/\$$/, ''); return env.computers.find(x => lc(x.name) === key || lc(x.sam.replace(/\$$/, '')) === key || lc(x.dn) === lc(s) || lc(x.dns || '') === key || x.sid === s) || null; }
function findGroup(env, id) { const s = identToName(id); if (s == null) return null; const key = lc(s); return env.groups.find(x => lc(x.sam) === key || lc(x.name) === key || lc(x.dn) === key || x.sid === s || lc(x.guid) === key) || null; }
function notFoundId(kind, id, cmd, filterUsed) {
  return new PSError(`Cannot find an object with identity: '${identToName(id)}' under: 'DC=corp,DC=local'.`, { category: 'ObjectNotFound', errorId: 'ActiveDirectoryCmdlet:Microsoft.ActiveDirectory.Management.ADIdentityNotFoundException,Microsoft.ActiveDirectory.Management.Commands.Get' + kind, exType: 'ADIdentityNotFoundException', cmd, target: identToName(id), ttype: 'AD' + kind, terminating: true, fqid: `ActiveDirectoryCmdlet:Microsoft.ActiveDirectory.Management.ADIdentityNotFoundException,Microsoft.ActiveDirectory.Management.Commands.Get${kind}` });
}

/* AD object projections (what the cmdlets return) */
const DEFAULT_USER_PROPS = ['DistinguishedName', 'Enabled', 'GivenName', 'Name', 'ObjectClass', 'ObjectGUID', 'SamAccountName', 'SID', 'Surname', 'UserPrincipalName'];
function adUser(env, u, props) {
  const o = mk('Microsoft.ActiveDirectory.Management.ADUser', {}, { src: u, str: () => u.sam });
  const names = u.display.split(' ');
  const base = {
    DistinguishedName: u.dn, Enabled: u.enabled, GivenName: names[0] || u.display, Surname: names.slice(1).join(' ') || null,
    Name: u.display, SamAccountName: u.sam, UserPrincipalName: u.upn, SID: u.sid, ObjectGUID: u.guid, ObjectClass: 'user',
    LockedOut: u.locked, PasswordNeverExpires: u.pwdNeverExpires, PasswordLastSet: u.pwdLastSet, PasswordExpired: u.mustChange,
    LastLogonDate: u.lastLogon, whenCreated: u.created, Created: u.created, BadLogonCount: u.badPwdCount, badPwdCount: u.badPwdCount,
    Description: u.description || null, Title: u.title || null, Department: u.department || null, EmailAddress: u.mail, mail: u.mail,
    Manager: u.manager, MemberOf: u.memberOf.map(g => { const gg = findGroup(env, g); return gg ? gg.dn : 'CN=' + g + ',OU=Groups,DC=corp,DC=local'; }),
    AccountExpirationDate: null, DisplayName: u.display, CN: u.display, servicePrincipalName: u.spn, 'msDS-SupportedEncryptionTypes': u.enc === 'RC4' ? 4 : null, adminCount: u.admin ? 1 : null,
  };
  const show = props === 'all' ? Object.keys(base) : DEFAULT_USER_PROPS.concat(props || []);
  for (const k of show) { const kk = Object.keys(base).find(x => lc(x) === lc(k)); if (kk) o[kk] = base[kk]; else if (props === 'all') {} else o[k] = base[k] !== undefined ? base[k] : null; }
  if (props && props !== 'all') for (const p of props) if (!(p in o)) { const kk = Object.keys(base).find(x => lc(x) === lc(p)); o[kk || p] = kk ? base[kk] : null; }
  return o;
}
function adComputer(env, c, props) {
  const o = mk('Microsoft.ActiveDirectory.Management.ADComputer', {}, { src: c, str: () => c.name });
  const base = { DistinguishedName: c.dn, DNSHostName: c.dns, Enabled: c.enabled, Name: c.name, ObjectClass: 'computer', ObjectGUID: c.guid, SamAccountName: c.sam, SID: c.sid, UserPrincipalName: null, OperatingSystem: c.os, OperatingSystemVersion: c.osVer, LastLogonDate: c.lastLogon, IPv4Address: c.ip, PasswordLastSet: c.pwdLastSet, whenCreated: c.created, Description: c.description || null };
  const DEF = ['DistinguishedName', 'DNSHostName', 'Enabled', 'Name', 'ObjectClass', 'ObjectGUID', 'SamAccountName', 'SID', 'UserPrincipalName'];
  const show = props === 'all' ? Object.keys(base) : DEF.concat(props || []);
  for (const k of show) { const kk = Object.keys(base).find(x => lc(x) === lc(k)); o[kk || k] = kk ? base[kk] : null; }
  return o;
}
function adGroup(env, g, props) {
  const o = mk('Microsoft.ActiveDirectory.Management.ADGroup', {}, { src: g, str: () => g.name });
  const base = { DistinguishedName: g.dn, GroupCategory: g.category, GroupScope: g.scope, Name: g.name, ObjectClass: 'group', ObjectGUID: g.guid, SamAccountName: g.sam, SID: g.sid, Description: g.description || null, Members: g.members, MemberOf: g.memberOf, info: null, ManagedBy: null };
  const DEF = ['DistinguishedName', 'GroupCategory', 'GroupScope', 'Name', 'ObjectClass', 'ObjectGUID', 'SamAccountName', 'SID'];
  const show = props === 'all' ? Object.keys(base) : DEF.concat(props || []);
  for (const k of show) { const kk = Object.keys(base).find(x => lc(x) === lc(k)); o[kk || k] = kk ? base[kk] : null; }
  return o;
}
VIEWS['Microsoft.ActiveDirectory.Management.ADUser'] = { kind: 'table', cols: [{ h: 'DistinguishedName', p: 'DistinguishedName' }, { h: 'Enabled', p: 'Enabled' }, { h: 'GivenName', p: 'GivenName' }, { h: 'Name', p: 'Name' }, { h: 'ObjectClass', p: 'ObjectClass' }, { h: 'SamAccountName', p: 'SamAccountName' }] };
/* AD objects have no format view in PowerShell: every property on the object is listed, sorted by name.
   So properties requested with -Properties show up in the default output, like the real module. */
VIEWS['Microsoft.ActiveDirectory.Management.ADUser'] = { kind: 'list', dynamic: true };
VIEWS['Microsoft.ActiveDirectory.Management.ADComputer'] = { kind: 'list', dynamic: true };
VIEWS['Microsoft.ActiveDirectory.Management.ADGroup'] = { kind: 'list', dynamic: true };

/* ---------- -Filter / -LDAPFilter parsing (small subset) ---------- */
function makeFilter(expr, I, scope) {
  if (expr == null) return () => true;
  if (expr instanceof ScriptBlock) return o => truthy(collapse(I.invokeSB(expr, scope, o)));
  const s = toStr(expr).trim();
  if (s === '*' || s === '') return () => true;
  let toks, i = 0;
  try { toks = tokenizeFilter(s); } catch (e) { throw filterErr(s); }
  function peek() { return toks[i]; }
  function next() { return toks[i++]; }
  function parseOr() { let l = parseAnd(); while (peek() && lc(peek().v) === '-or') { next(); const r = parseAnd(); const a = l, b = r; l = o => a(o) || b(o); } return l; }
  function parseAnd() { let l = parsePrim(); while (peek() && lc(peek().v) === '-and') { next(); const r = parsePrim(); const a = l, b = r; l = o => a(o) && b(o); } return l; }
  function parsePrim() {
    const t = peek();
    if (t && t.t === 'lp') { next(); const e = parseOr(); if (!peek() || peek().t !== 'rp') throw filterErr(s); next(); return e; }
    if (t && lc(t.v) === '-not') { next(); const e = parsePrim(); return o => !e(o); }
    const prop = next(); if (!prop || prop.t !== 'word') throw filterErr(s);
    const op = next(); if (!op || op.t !== 'op') throw filterErr(s);
    const valTok = next(); if (!valTok) throw filterErr(s);
    let val = valTok.t === 'var' ? resolveFilterVar(valTok.v, I, scope) : valTok.v;
    const pn = prop.v, opl = lc(op.v);
    return o => {
      let pv = getProp(o, pn);
      if (pn.toLowerCase() === 'memberof') pv = getProp(o, 'MemberOf');
      const comp = (a) => {
        switch (opl) {
          case '-eq': if (val === '$null' || val === null) return a == null; if (lc(toStr(val)) === 'true') return a === true; if (lc(toStr(val)) === 'false') return a === false; return isWild(toStr(val)) ? wild(toStr(val)).test(toStr(a)) : eq(a, coerceFilterVal(val, a));
          case '-ne': return !(isWild(toStr(val)) ? wild(toStr(val)).test(toStr(a)) : eq(a, coerceFilterVal(val, a)));
          case '-like': return wild(toStr(val)).test(toStr(a));
          case '-notlike': return !wild(toStr(val)).test(toStr(a));
          case '-gt': return cmp(a, coerceFilterVal(val, a)) > 0; case '-ge': return cmp(a, coerceFilterVal(val, a)) >= 0;
          case '-lt': return cmp(a, coerceFilterVal(val, a)) < 0; case '-le': return cmp(a, coerceFilterVal(val, a)) <= 0;
        }
        return false;
      };
      if (Array.isArray(pv)) return pv.some(comp) || (opl === '-ne' && pv.every(comp));
      return comp(pv);
    };
  }
  const fn = parseOr();
  if (peek()) throw filterErr(s);
  return fn;
}
function coerceFilterVal(val, a) { if (a instanceof Date && !(val instanceof Date)) { const d = PSX.toDate(val); if (d) return d; } if (typeof a === 'number') { const n = PSX.numLit(toStr(val)); if (n !== null) return n; } return val; }
function tokenizeFilter(s) {
  const out = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '(') { out.push({ t: 'lp' }); i++; continue; }
    if (c === ')') { out.push({ t: 'rp' }); i++; continue; }
    if (c === "'" || c === '"') { const q = c; let v = ''; i++; while (i < s.length && s[i] !== q) { v += s[i++]; } i++; out.push({ t: 'str', v }); continue; }
    if (c === '$') { let v = '$'; i++; while (i < s.length && /[\w:]/.test(s[i])) v += s[i++]; out.push({ t: 'var', v }); continue; }
    if (c === '-') { let v = '-'; i++; while (i < s.length && /[a-z]/i.test(s[i])) v += s[i++]; out.push({ t: 'op', v }); continue; }
    let v = ''; while (i < s.length && !/[\s()]/.test(s[i])) v += s[i++];
    out.push({ t: 'word', v });
  }
  // reclassify: tokens that look like operators but are values
  let toks = out.map(t => t.t === 'str' ? { t: 'val', v: t.v } : (t.t === 'op' && !/^-(eq|ne|like|notlike|gt|ge|lt|le|and|or|not|recursivematch|approx|bor|band)$/i.test(t.v)) ? { t: 'val', v: t.v } : t).map(t => t.t === 'word' && /^(true|false|\d+)$/i.test(t.v) ? { t: 'val', v: t.v } : t);
  // coalesce an expanded datetime value: a date word/val followed by a time word/val
  const merged = [];
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k], n = toks[k + 1];
    if ((t.t === 'val' || t.t === 'word') && n && (n.t === 'val' || n.t === 'word') && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(t.v) && /^\d{1,2}:\d{2}(:\d{2})?$/.test(n.v)) { merged.push({ t: 'val', v: t.v + ' ' + n.v + (toks[k + 2] && /^(AM|PM)$/i.test(toks[k + 2].v) ? ' ' + toks[k + 2].v : '') }); k += (toks[k + 2] && /^(AM|PM)$/i.test(toks[k + 2].v)) ? 2 : 1; continue; }
    merged.push(t);
  }
  return merged;
}
function resolveFilterVar(name, I, scope) { if (lc(name) === '$null') return '$null'; if (lc(name) === '$true') return true; if (lc(name) === '$false') return false; return I.getVar(name.slice(1), scope); }
function filterErr(s) { const eqNote = /\s=\s|=/.test(s) && !/-/.test(s.replace(/[^=]/g, '')); return new PSError(`Error parsing query: '${s}' Error Message: 'syntax error' at position: '1'.`, { category: 'ParserError', errorId: 'ActiveDirectoryCmdlet:Microsoft.ActiveDirectory.Management.ADFilterParsingException', exType: 'ADFilterParsingException', terminating: true, note: /[^-\w]=[^=]|\s=\s/.test(s) ? 'ב--Filter משתמשים באופרטורים במילים: ‎-eq‎ ולא ‎=‎. למשל: ‎-Filter "Enabled -eq \\$true"‎.' : 'ב-‎-Filter‎ עוטפים את הביטוי במחרוזת וכותבים אופרטורים במילים: ‎-Filter "Enabled -eq \\$true"‎.' }); }

/* =======================================================================
   Core utility cmdlets
   ======================================================================= */
def('Where-Object', {
  rawPositional: true,
  params: { FilterScript: P('scriptblock'), Property: P('string'), Value: P('object'), EQ: P('switch'), NE: P('switch'), GT: P('switch'), GE: P('switch'), LT: P('switch'), LE: P('switch'), Like: P('switch'), NotLike: P('switch'), Match: P('switch'), NotMatch: P('switch'), Contains: P('switch'), NotContains: P('switch'), In: P('switch'), Is: P('switch'), Not: P('switch') },
  run(c) {
    const input = c.input;
    let block = c.has('FilterScript') ? c.p.FilterScript : (c.pos[0] instanceof ScriptBlock ? c.pos[0] : null);
    if (block) { if (!(block instanceof ScriptBlock)) throw c.fail('Cannot convert the value to type ScriptBlock.', { category: 'InvalidArgument', errorId: 'BadFilterScript' }); return input.filter(x => truthy(collapse(c.sb(block, x)))); }
    const prop = c.has('Property') ? c.p.Property : (c.pos[0] != null ? toStr(c.pos[0]) : null);
    if (prop != null) {
      const val = c.has('Value') ? c.p.Value : (c.pos.length > 1 ? c.pos[1] : null);
      const op = ['EQ', 'NE', 'GT', 'GE', 'LT', 'LE', 'Like', 'NotLike', 'Match', 'NotMatch', 'Contains', 'NotContains', 'In', 'Not', 'Is'].find(o => c.p[o]) || 'EQ';
      return input.filter(x => {
        const pv = getProp(x, prop);
        switch (op) { case 'EQ': return eq(pv, val); case 'NE': return !eq(pv, val); case 'GT': return cmp(pv, val) > 0; case 'GE': return cmp(pv, val) >= 0; case 'LT': return cmp(pv, val) < 0; case 'LE': return cmp(pv, val) <= 0; case 'Like': return wild(toStr(val)).test(toStr(pv)); case 'NotLike': return !wild(toStr(val)).test(toStr(pv)); case 'Match': return PSX.binop('-match', pv, val); case 'NotMatch': return !PSX.binop('-match', pv, val); case 'Contains': return toArr(pv).some(y => eq(y, val)); case 'NotContains': return !toArr(pv).some(y => eq(y, val)); case 'In': return toArr(val).some(y => eq(y, pv)); case 'Not': return !truthy(pv); }
      });
    }
    throw c.fail('The Where-Object command requires a FilterScript or a Property.', { category: 'InvalidArgument', errorId: 'DictionaryKeyUnknownForWhereObject', note: 'דוגמה: ... | Where-Object { $_.Status -eq \'Running\' }   או   ... | Where-Object Status -eq Running' });
  },
});
def('ForEach-Object', {
  params: { Process: P('object[]', { pos: 0, rest: true }), Begin: P('scriptblock'), End: P('scriptblock'), MemberName: P('string'), ArgumentList: P('object[]', { alias: ['Args'] }), InputObject: P('object') },
  run(c) {
    const out = [];
    let blocks = c.p.Process;
    if (c.p.MemberName || (blocks && blocks.length === 1 && !(blocks[0] instanceof ScriptBlock))) {
      const mn = c.p.MemberName || toStr(blocks[0]);
      for (const x of c.input) { const m = getProp(x, mn); if (typeof m === 'function' || (m == null && PSX.callMethod)) { try { out.push(...unroll(PSX.callMethod(x, mn, toArr(c.p.ArgumentList), c.I))); continue; } catch (e) {} } out.push(...unroll(m)); }
      return out;
    }
    if (!blocks) return out;
    blocks = toArr(blocks).filter(b => b instanceof ScriptBlock);
    let process = blocks, begin = c.p.Begin, end = c.p.End;
    if (blocks.length >= 2 && !begin) { begin = blocks[0]; end = blocks.length >= 3 ? blocks[2] : null; process = [blocks[1]]; }
    if (begin) out.push(...c.sb(begin, null));
    for (const x of c.input) for (const b of process) out.push(...c.sb(b, x));
    if (end) out.push(...c.sb(end, null));
    return out;
  },
});
def('Select-Object', {
  params: { Property: P('object[]', { pos: 0 }), ExcludeProperty: P('string[]'), First: P('int'), Last: P('int'), Skip: P('int'), Unique: P('switch'), ExpandProperty: P('string'), InputObject: P('object'), SkipLast: P('int'), Index: P('int') },
  run(c) {
    let input = c.input.slice();
    if (c.p.Unique) { const seen = new Set(), out = []; for (const x of input) { const k = toStr(x) + '|' + PSX.typeName(x); if (!seen.has(k)) { seen.add(k); out.push(x); } } input = out; }
    if (c.has('Index')) { input = toArr(c.p.Index).map(i => input[i]).filter(x => x !== undefined); }
    if (c.has('First')) input = input.slice(0, c.p.First);
    if (c.has('Last')) input = input.slice(-c.p.Last);
    if (c.has('Skip')) input = input.slice(c.p.Skip);
    if (c.has('SkipLast')) input = input.slice(0, -c.p.SkipLast || undefined);
    if (c.p.ExpandProperty) {
      const out = [];
      for (const x of input) { const v = getProp(x, c.p.ExpandProperty); if (v == null) { c.err(`Property "${c.p.ExpandProperty}" cannot be found.`, { category: 'InvalidArgument', errorId: 'ExpandPropertyNotFound' }); continue; } out.push(...unroll(v)); }
      return out;
    }
    if (!c.p.Property && !c.p.ExcludeProperty) return input;
    const specs = buildPropSpecs(c.p.Property, c);
    const excl = (c.p.ExcludeProperty || []).map(lc);
    return input.map(x => {
      const o = mk(isO(x) && x[PSX.S.T] && x[PSX.S.T].startsWith('Microsoft.ActiveDirectory') ? 'Selected.' + x[PSX.S.T] : 'Selected.' + PSX.typeName(x), {}, isO(x) && x[PSX.S.EVT] ? { evt: x[PSX.S.EVT] } : null);
      let keys = specs;
      if (!c.p.Property && c.p.ExcludeProperty) keys = allProps(x).map(k => ({ name: k })).filter(s => !excl.includes(lc(s.name)));
      for (const sp of keys) {
        if (excl.includes(lc(sp.name))) continue;
        if (sp.wild) { for (const k of allProps(x)) if (sp.wild.test(k) && !excl.includes(lc(k))) o[k] = getProp(x, k); continue; }
        o[sp.name] = sp.expr ? collapse(c.sb(sp.expr, x)) : (sp.get ? sp.get(x) : getProp(x, sp.name));
      }
      return o;
    });
  },
});
function allProps(x) { if (x instanceof Hashtable) return x.keys(); if (isO(x)) return Object.keys(x); if (x instanceof Date) return ['Date', 'Day', 'DayOfWeek', 'Hour', 'Minute', 'Month', 'Second', 'Year']; if (typeof x === 'string') return ['Length']; return []; }
function buildPropSpecs(prop, c) {
  const out = [];
  for (const p of toArr(prop)) {
    if (p instanceof Hashtable) {
      const nameK = ['name', 'n', 'label', 'l'].find(k => p.has(k));
      const exprK = ['expression', 'e'].find(k => p.has(k));
      const name = nameK ? toStr(p.get(nameK)) : 'Property';
      const ev = exprK ? p.get(exprK) : null;
      if (ev instanceof ScriptBlock) out.push({ name, expr: ev });
      else out.push({ name, get: () => ev });
    } else { const s = toStr(p); if (isWild(s)) out.push({ name: s, wild: wild(s) }); else out.push({ name: s }); }
  }
  return out;
}
def('Sort-Object', {
  params: { Property: P('object[]', { pos: 0 }), Descending: P('switch'), Unique: P('switch'), CaseSensitive: P('switch'), InputObject: P('object'), Stable: P('switch') },
  run(c) {
    let arr = c.input.map((v, idx) => ({ v, idx }));
    const props = c.p.Property ? buildSortKeys(c.p.Property) : null;
    arr.sort((A, B) => {
      if (!props) { const r = cmp(A.v, B.v); return r !== 0 ? r * (c.p.Descending ? -1 : 1) : A.idx - B.idx; }
      for (const k of props) {
        const a = k.expr ? collapse(c.sb(k.expr, A.v)) : getProp(A.v, k.name);
        const b = k.expr ? collapse(c.sb(k.expr, B.v)) : getProp(B.v, k.name);
        let r = cmp(a, b); if (r !== 0) return r * ((k.desc != null ? k.desc : c.p.Descending) ? -1 : 1);
      }
      return A.idx - B.idx;
    });
    let out = arr.map(x => x.v);
    if (c.p.Unique) { const seen = new Set(), res = []; for (const x of out) { const k = props ? props.map(p => toStr(getProp(x, p.name))).join('|') : toStr(x); const kk = c.p.CaseSensitive ? k : lc(k); if (!seen.has(kk)) { seen.add(kk); res.push(x); } } out = res; }
    return out;
  },
});
function buildSortKeys(prop) { return toArr(prop).map(p => { if (p instanceof ScriptBlock) return { expr: p, desc: null, name: '' }; if (p instanceof Hashtable) { const eK = ['expression', 'e'].find(k => p.has(k)); const ev = eK ? p.get(eK) : null; const dK = ['descending', 'd'].find(k => p.has(k)); return ev instanceof ScriptBlock ? { expr: ev, desc: dK ? truthy(p.get(dK)) : null, name: '' } : { name: toStr(ev), desc: dK ? truthy(p.get(dK)) : null }; } return { name: toStr(p), desc: null }; }); }
def('Group-Object', {
  params: { Property: P('object[]', { pos: 0 }), NoElement: P('switch'), AsHashTable: P('switch'), AsString: P('switch'), InputObject: P('object'), CaseSensitive: P('switch') },
  run(c) {
    const map = new Map();
    for (const x of c.input) {
      const key = c.p.Property ? toArr(c.p.Property).map(p => { const pp = p instanceof ScriptBlock ? collapse(c.sb(p, x)) : p instanceof Hashtable ? collapse(c.sb(p.get('expression') || p.get('e'), x)) : getProp(x, toStr(p)); return toStr(pp); }).join(', ') : toStr(x);
      const kk = c.p.CaseSensitive ? key : lc(key);
      if (!map.has(kk)) map.set(kk, { name: key, items: [] });
      map.get(kk).items.push(x);
    }
    if (c.p.AsHashTable) { const h = new Hashtable(); for (const g of map.values()) h.set(g.name, g.items.length === 1 && !c.p.Property ? g.items[0] : g.items); return h; }
    /* -NoElement returns GroupInfoNoElement (Count and Name only); both keep the event records behind them */
    return [...map.values()].map(g => { const evs = g.items.map(x => isO(x) && x[PSX.S.EVT]).filter(Boolean); return c.p.NoElement ? mk('Microsoft.PowerShell.Commands.GroupInfoNoElement', { Count: g.items.length, Name: g.name }, { str: () => g.name, evt: evs.length ? evs : undefined }) : mk('Microsoft.PowerShell.Commands.GroupInfo', { Count: g.items.length, Name: g.name, Group: g.items }, { str: () => g.name, evt: evs.length ? evs : undefined }); });
  },
});
VIEWS['Microsoft.PowerShell.Commands.GroupInfo'] = { kind: 'table', cols: [{ h: 'Count', p: 'Count', align: 'right' }, { h: 'Name', p: 'Name' }, { h: 'Group', p: 'Group' }] };
VIEWS['Microsoft.PowerShell.Commands.GroupInfoNoElement'] = { kind: 'table', cols: [{ h: 'Count', p: 'Count', align: 'right' }, { h: 'Name', p: 'Name' }] };
def('Measure-Object', {
  params: { Property: P('string[]', { pos: 0 }), Sum: P('switch'), Average: P('switch'), Maximum: P('switch'), Minimum: P('switch'), Line: P('switch'), Word: P('switch'), Character: P('switch'), InputObject: P('object'), StandardDeviation: P('switch') },
  run(c) {
    const prop = c.p.Property ? c.p.Property[0] : null;
    if (c.p.Line || c.p.Word || c.p.Character) {
      let lines = 0, words = 0, chars = 0; for (const x of c.input) { const s = toStr(x); lines++; words += s.split(/\s+/).filter(Boolean).length; chars += s.length; }
      return mk('Microsoft.PowerShell.Commands.GenericMeasureInfo', { Lines: c.p.Line ? lines : null, Words: c.p.Word ? words : null, Characters: c.p.Character ? chars : null, Property: prop }, { view: { kind: 'list', props: ['Lines', 'Words', 'Characters', 'Property'] } });
    }
    const doStat = c.p.Sum || c.p.Average || c.p.Maximum || c.p.Minimum || c.p.StandardDeviation;
    let count = 0, sum = 0, min = null, max = null, nums = [];
    for (const x of c.input) { count++; if (doStat) { const v = prop ? getProp(x, prop) : x; const n = toNum(v); if (!Number.isNaN(n)) { nums.push(n); sum += n; if (min === null || n < min) min = n; if (max === null || n > max) max = n; } } }
    const o = mk('Microsoft.PowerShell.Commands.GenericMeasureInfo', { Count: count, Average: c.p.Average ? (nums.length ? sum / nums.length : null) : null, Sum: c.p.Sum ? sum : null, Maximum: c.p.Maximum ? max : null, Minimum: c.p.Minimum ? min : null, StandardDeviation: c.p.StandardDeviation ? stdev(nums) : null, Property: prop || null });
    o[PSX.S.VIEW] = { kind: 'list', props: ['Count', 'Average', 'Sum', 'Maximum', 'Minimum', 'StandardDeviation', 'Property'] };
    return o;
  },
});
function stdev(a) { if (a.length < 2) return null; const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); }

def('Format-Table', { params: { Property: P('object[]', { pos: 0 }), AutoSize: P('switch'), Wrap: P('switch'), HideTableHeaders: P('switch'), GroupBy: P('object'), InputObject: P('object'), Force: P('switch') }, run(c) { return applyFormat(c, 'table'); } });
def('Format-List', { params: { Property: P('object[]', { pos: 0 }), GroupBy: P('object'), InputObject: P('object'), Force: P('switch') }, run(c) { return applyFormat(c, 'list'); } });
def('Format-Wide', { params: { Property: P('object', { pos: 0 }), Column: P('int'), AutoSize: P('switch'), InputObject: P('object') }, run(c) { return c.input.map(x => ({ __wide: c.p.Property ? getProp(x, toStr(c.p.Property)) : x })).map(w => mk('__fmtwide', w)); } });
/* Objects that went through Format-* are display data. Marked so that Export-Csv can reproduce the real trap. */
const FMTD = PSX.S.FMTD = PSX.S.FMTD || Symbol('formatted');
/* calculated properties (@{n=...;e={...}}) are evaluated here, while the script engine is at hand */
const CALC = Symbol('calc');
function applyFormat(c, kind) {
  const specs = c.p.Property ? buildPropSpecs(c.p.Property, c) : null;
  return c.input.map(x => {
    if (!isO(x) && !(x instanceof Hashtable) && !(x instanceof Date)) return x;
    const view = specs ? (kind === 'table' ? { kind: 'table', cols: specs.map(toCol) } : { kind: 'list', props: specs.map(toListProp) }) : (PSX.viewOf(x) || PSX.defaultView(x));
    const v = kind === 'table' ? Object.assign({ kind: 'table', wrap: c.p.Wrap }, view.kind === 'table' ? view : { cols: (view.props || Object.keys(x)).map(p => ({ h: p, p })) }) : Object.assign({ kind: 'list' }, view.kind === 'list' ? view : { props: (view.cols ? view.cols.map(cc => cc.h) : Object.keys(x)) });
    const o = clone(x); o[PSX.S.VIEW] = v; o[FMTD] = kind;
    if (specs && specs.some(sp => sp.expr)) { const vals = {}; for (const sp of specs) if (sp.expr) vals[sp.name] = collapse(c.sb(sp.expr, x)); Object.defineProperty(o, CALC, { value: vals }); }
    return o;
  });
}
function toCol(sp) { return { h: sp.name, get: o => sp.expr ? (o[CALC] || {})[sp.name] : (sp.get ? sp.get(o) : getProp(o, sp.name)), p: sp.name }; }
function toListProp(sp) { return sp.expr ? { h: sp.name, p: sp.name, get: o => (o[CALC] || {})[sp.name] } : sp.name; }
function clone(x) { if (!isO(x)) return x; const o = mk(x[PSX.S.T], {}, { src: x[PSX.S.SRC], str: x[PSX.S.STR], evt: x[PSX.S.EVT] }); for (const k of Object.keys(x)) o[k] = x[k]; return o; }

VIEWS['Microsoft.PowerShell.Commands.MatchInfo'] = { kind: 'custom', render: objs => [''].concat(objs.map(o => toStr(o)), ['']) };
def('Select-String', {
  params: { Pattern: P('string[]', { pos: 0 }), InputObject: P('object'), Path: P('string[]'), SimpleMatch: P('switch'), CaseSensitive: P('switch'), NotMatch: P('switch'), Quiet: P('switch'), List: P('switch'), AllMatches: P('switch') },
  run(c) {
    const pats = (c.p.Pattern || []).map(p => c.p.SimpleMatch ? null : new RegExp(toStr(p), c.p.CaseSensitive ? '' : 'i'));
    const test = s => (c.p.Pattern || []).some((p, i) => c.p.SimpleMatch ? (c.p.CaseSensitive ? s.includes(toStr(p)) : lc(s).includes(lc(toStr(p)))) : pats[i].test(s));
    const out = [];
    const lines = [];
    if (c.p.Path) { for (const pth of c.p.Path) { const ps = PSX.fs.glob(c.I, pth); if (!ps.length) { c.err(`Cannot find path '${pth}' because it does not exist.`, { category: 'ObjectNotFound', errorId: 'PathNotFound' }); continue; } for (const p of ps) { const txt = PSX.fs.readText(c.env, p); if (txt == null) { c.err(`Cannot find path '${pth}' because it does not exist.`, { category: 'ObjectNotFound', errorId: 'PathNotFound' }); continue; } txt.replace(/\r?\n$/, '').split(/\r?\n/).forEach((l, i) => lines.push({ s: l, path: p, n: i + 1 })); } } }
    else for (const x of c.input) lines.push({ s: toStr(x), path: 'InputStream', n: 0 });
    const cwd = lc(String(c.I.cwd || '').replace(/\\$/, '') + '\\');
    const rel = p => lc(p).startsWith(cwd) ? p.slice(cwd.length) : p;
    for (const ln of lines) { const m = test(ln.s); if (m !== !!c.p.NotMatch) out.push(mk('Microsoft.PowerShell.Commands.MatchInfo', { Line: ln.s, LineNumber: ln.n, Path: ln.path, Filename: ln.path.split('\\').pop(), Pattern: toStr(c.p.Pattern[0]) }, { str: o => (ln.path === 'InputStream' ? '' : `${rel(ln.path)}:${o.LineNumber}:`) + ln.s })); }
    if (c.p.Quiet) return out.length ? [true] : [];
    return out;
  },
});

/* ---------- output / write ---------- */
def('Write-Output', { params: { InputObject: P('object[]', { pos: 0, rest: true }) }, run(c) { return c.has('InputObject') ? toArr(c.p.InputObject) : c.input; } });
def('Write-Host', {
  params: { Object: P('object[]', { pos: 0, rest: true }), NoNewline: P('switch'), ForegroundColor: P('enum', { values: COLORS() }), BackgroundColor: P('enum', { values: COLORS() }), Separator: P('string') },
  run(c) { const sep = c.has('Separator') ? toStr(c.p.Separator) : ' '; c.host(toArr(c.p.Object || []).map(toStr).join(sep), c.p.ForegroundColor, c.p.BackgroundColor); return []; },
});
/* Read-Host: the training console does not stop for input. A secure string stands in for what would be typed. */
def('Read-Host', { params: { Prompt: P('object', { pos: 0 }), AsSecureString: P('switch'), MaskInput: P('switch') }, run(c) {
  const pr = c.has('Prompt') ? toStr(c.p.Prompt) : '';
  if (c.p.AsSecureString || c.p.MaskInput) { c.host((pr ? pr + ': ' : '') + '****************'); return [new SecureString(16)]; }
  c.host(pr ? pr + ': ' : ''); c.note('במסוף האימון Read-Host לא מחכה להקלדה ומחזיר מחרוזת ריקה. ‎-AsSecureString‎ מחזיר סיסמה מדומה.'); return [''];
} });
def('Write-Warning', { params: { Message: P('string', { pos: 0 }) }, run(c) { c.warn(toStr(c.p.Message)); return []; } });
def('Write-Error', { params: { Message: P('string', { pos: 0 }), Category: P('string'), ErrorId: P('string'), TargetObject: P('object') }, run(c) { c.err(toStr(c.p.Message), { errorId: c.p.ErrorId || 'Microsoft.PowerShell.Commands.WriteErrorException', exType: 'WriteErrorException', category: c.p.Category || 'NotSpecified', fqid: (c.p.ErrorId || 'Microsoft.PowerShell.Commands.WriteErrorException') }); return []; } });
def('Write-Verbose', { params: { Message: P('string', { pos: 0 }) }, run(c) { const pref = lc(toStr(c.I.getVar('VerbosePreference', c.scope))); if (c.has('Verbose') ? c.p.Verbose : (pref === 'continue' || pref === 'inquire')) c.I.display.push({ k: 'verbose', text: toStr(c.p.Message) }); return []; } });
def('Write-Debug', { params: { Message: P('string', { pos: 0 }) }, run(c) { return []; } });
def('Write-Progress', { params: { Activity: P('string', { pos: 0 }), Status: P('string'), PercentComplete: P('int'), Id: P('int'), Completed: P('switch') }, run(c) { return []; } });
def('Out-Null', { params: { InputObject: P('object') }, run(c) { return []; } });
def('Out-Default', { params: { InputObject: P('object') }, run(c) { return c.input; } });
def('Out-Host', { params: { InputObject: P('object') }, run(c) { return c.input; } });
def('Out-String', { params: { InputObject: P('object'), Stream: P('switch'), Width: P('int') }, run(c) { const txt = PSX.renderText(c.input); return c.p.Stream ? txt.split('\n') : [txt]; } });
def('Out-GridView', { params: { InputObject: P('object'), Title: P('string'), PassThru: P('switch'), Wait: P('switch'), OutputMode: P('string') }, run(c) {
  c.I.display.push({ k: 'gridview', title: c.p.Title || 'Out-GridView', rows: c.input.slice(), cols: gridCols(c.input) });
  return c.p.PassThru ? [] : [];
} });
function gridCols(input) { const first = input[0]; if (!first) return []; if (isO(first)) return Object.keys(first); if (first instanceof Hashtable) return ['Name', 'Value']; return ['Value']; }
def('Tee-Object', { params: { FilePath: P('string', { pos: 0 }), InputObject: P('object'), Variable: P('string'), Append: P('switch') }, run(c) { if (c.p.Variable) c.I.setVar(c.p.Variable, collapse(c.input), c.scope); else if (c.p.FilePath) PSX.fs.writeText(c.I, c.p.FilePath, PSX.renderText(c.input), c.p.Append); return c.input; } });
def('Clear-Host', { params: {}, run(c) { c.I.display.push({ k: 'clear' }); return []; } });
function COLORS() { return ['Black', 'DarkBlue', 'DarkGreen', 'DarkCyan', 'DarkRed', 'DarkMagenta', 'DarkYellow', 'Gray', 'DarkGray', 'Blue', 'Green', 'Cyan', 'Red', 'Magenta', 'Yellow', 'White']; }

/* ---------- objects / variables ---------- */
def('Get-Member', {
  params: { Name: P('string[]', { pos: 0 }), MemberType: P('string'), InputObject: P('object'), Static: P('switch'), Force: P('switch') },
  run(c) {
    const items = c.has('InputObject') ? [c.p.InputObject] : c.input;
    if (!items.length) { c.err('You must specify an object for the Get-Member cmdlet.', { category: 'CloseError', errorId: 'NoObjectInGetMember' }); return []; }
    const seen = new Set(), out = [];
    for (const x of items) {
      const tn = PSX.typeName(x); if (seen.has(tn)) continue; seen.add(tn);
      for (const m of membersOf(x)) { if (c.p.MemberType && !lc(m.MemberType).includes(lc(c.p.MemberType).replace('properties', 'property'))) continue; if (c.p.Name && !c.p.Name.some(n => wild(n).test(m.Name))) continue; out.push(mk('Microsoft.PowerShell.Commands.MemberDefinition', { TypeName: tn, Name: m.Name, MemberType: m.MemberType, Definition: m.Definition }, { str: () => m.Name })); }
    }
    out.sort((a, b) => a.Name < b.Name ? -1 : a.Name > b.Name ? 1 : 0);
    out.sort((a, b) => mOrder(a.MemberType) - mOrder(b.MemberType));
    if (out.length) out[0][PSX.S.VIEW] = { kind: 'table', group: () => '   TypeName: ' + out[0].TypeName, cols: [{ h: 'Name', p: 'Name' }, { h: 'MemberType', p: 'MemberType' }, { h: 'Definition', p: 'Definition' }] };
    return out;
  },
});
function mOrder(t) { return ['Method', 'Property', 'NoteProperty', 'ScriptProperty', 'AliasProperty'].indexOf(t); }
VIEWS['Microsoft.PowerShell.Commands.MemberDefinition'] = { kind: 'table', group: o => '   TypeName: ' + o.TypeName, cols: [{ h: 'Name', p: 'Name' }, { h: 'MemberType', p: 'MemberType' }, { h: 'Definition', p: 'Definition' }] };
function membersOf(x) {
  const base = [{ Name: 'Equals', MemberType: 'Method', Definition: 'bool Equals(System.Object obj)' }, { Name: 'GetHashCode', MemberType: 'Method', Definition: 'int GetHashCode()' }, { Name: 'GetType', MemberType: 'Method', Definition: 'type GetType()' }, { Name: 'ToString', MemberType: 'Method', Definition: 'string ToString()' }];
  if (isO(x)) { const props = Object.keys(x).map(k => ({ Name: k, MemberType: 'NoteProperty', Definition: `${simpleType(x[k])} ${k}=${PSX.cellStr(x[k])}` })); return base.concat(props); }
  if (x instanceof Hashtable) return base.concat([{ Name: 'Count', MemberType: 'Property', Definition: 'int Count {get;}' }, { Name: 'Keys', MemberType: 'Property', Definition: 'System.Collections.ICollection Keys {get;}' }, { Name: 'Values', MemberType: 'Property', Definition: 'System.Collections.ICollection Values {get;}' }, { Name: 'Add', MemberType: 'Method', Definition: 'void Add(System.Object key, System.Object value)' }, { Name: 'ContainsKey', MemberType: 'Method', Definition: 'bool ContainsKey(System.Object key)' }, { Name: 'Remove', MemberType: 'Method', Definition: 'void Remove(System.Object key)' }]);
  if (typeof x === 'string') return base.concat(['Contains', 'EndsWith', 'IndexOf', 'Insert', 'PadLeft', 'PadRight', 'Remove', 'Replace', 'Split', 'StartsWith', 'Substring', 'ToCharArray', 'ToLower', 'ToUpper', 'Trim', 'TrimEnd', 'TrimStart'].map(n => ({ Name: n, MemberType: 'Method', Definition: `string ${n}(...)` })).concat([{ Name: 'Length', MemberType: 'Property', Definition: 'int Length {get;}' }]));
  if (x instanceof Date) return base.concat(['AddDays', 'AddHours', 'AddMinutes', 'AddMonths', 'AddYears', 'Subtract', 'ToString', 'ToShortDateString'].map(n => ({ Name: n, MemberType: 'Method', Definition: `datetime ${n}(...)` })), ['Date', 'Day', 'DayOfWeek', 'DayOfYear', 'Hour', 'Minute', 'Month', 'Second', 'Year', 'Ticks', 'TimeOfDay'].map(n => ({ Name: n, MemberType: 'Property', Definition: `type ${n} {get;}` })));
  if (typeof x === 'number') return base.concat([{ Name: 'CompareTo', MemberType: 'Method', Definition: 'int CompareTo(...)' }, { Name: 'ToString', MemberType: 'Method', Definition: 'string ToString(...)' }]);
  if (Array.isArray(x)) return base.concat([{ Name: 'Count', MemberType: 'Property', Definition: 'int Count {get;}' }, { Name: 'Length', MemberType: 'Property', Definition: 'int Length {get;}' }, { Name: 'Where', MemberType: 'Method', Definition: 'Object Where(...)' }, { Name: 'ForEach', MemberType: 'Method', Definition: 'Object ForEach(...)' }]);
  return base;
}
function simpleType(v) { return PSX.typeName(v).replace(/^System\./, '').toLowerCase().replace('int32', 'int').replace('boolean', 'bool').replace('string', 'string').replace('object[]', 'Object[]').replace('datetime', 'datetime'); }
def('Get-Variable', { params: { Name: P('string[]', { pos: 0 }), ValueOnly: P('switch'), Scope: P('string') }, run(c) {
  const names = c.p.Name; const all = c.scope.names();
  const picked = names ? all.filter(n => names.some(p => wild(p).test(n))) : all;
  const out = picked.map(n => { const v = c.I.getVar(n, c.scope); return c.p.ValueOnly ? v : mk('System.Management.Automation.PSVariable', { Name: n, Value: v }, { str: () => n }); });
  return out;
} });
VIEWS['System.Management.Automation.PSVariable'] = { kind: 'table', cols: [{ h: 'Name', p: 'Name' }, { h: 'Value', p: 'Value' }] };
def('Set-Variable', { params: { Name: P('string', { pos: 0 }), Value: P('object', { pos: 1 }), Scope: P('string') }, run(c) { c.I.setVar(c.p.Name, c.p.Value, c.scope); return []; } });
def('Clear-Variable', { params: { Name: P('string', { pos: 0 }) }, run(c) { c.I.setVar(c.p.Name, null, c.scope); return []; } });
def('New-Variable', { params: { Name: P('string', { pos: 0 }), Value: P('object', { pos: 1 }) }, run(c) { c.I.setVar(c.p.Name, c.p.Value, c.scope); return []; } });
def('Remove-Variable', { params: { Name: P('string[]', { pos: 0 }) }, run(c) { for (const n of c.p.Name || []) c.scope.v.delete(lc(n)); return []; } });

/* ---------- misc helpers ---------- */
def('Get-Date', {
  params: { Date: P('datetime', { pos: 0, alias: ['D'] }), Format: P('string'), UFormat: P('string'), Year: P('int'), Month: P('int'), Day: P('int'), Hour: P('int'), Minute: P('int'), Second: P('int'), DisplayHint: P('string') },
  run(c) {
    let d = c.has('Date') ? new Date(c.p.Date) : new Date(c.env && typeof c.env.now === 'function' ? c.env.now() : Date.now());
    if (c.has('Year')) d.setFullYear(c.p.Year); if (c.has('Month')) d.setMonth(c.p.Month - 1); if (c.has('Day')) d.setDate(c.p.Day);
    if (c.has('Hour')) d.setHours(c.p.Hour); if (c.has('Minute')) d.setMinutes(c.p.Minute); if (c.has('Second')) d.setSeconds(c.p.Second);
    if (c.p.Format) return [PSX.fmtDateCustom(d, c.p.Format)];
    return [d];
  },
});
def('New-TimeSpan', { params: { Start: P('datetime'), End: P('datetime'), Days: P('int'), Hours: P('int'), Minutes: P('int'), Seconds: P('int') }, run(c) {
  if (c.has('Start') || c.has('End')) { const s = c.has('Start') ? c.p.Start : PSX.nowOf(c.env); const e = c.has('End') ? c.p.End : PSX.nowOf(c.env); return [new TimeSpan(e - s)]; }
  return [new TimeSpan((c.get('Days', 0)) * 864e5 + c.get('Hours', 0) * 36e5 + c.get('Minutes', 0) * 6e4 + c.get('Seconds', 0) * 1e3)];
} });
def('Start-Sleep', { params: { Seconds: P('int', { pos: 0 }), Milliseconds: P('int', { alias: ['ms'] }) }, run(c) { return []; } });
def('Measure-Command', { params: { Expression: P('scriptblock', { pos: 0 }) }, run(c) { c.sb(c.p.Expression, null); return [new TimeSpan(Math.random() * 400 + 20)]; } });
def('ConvertTo-SecureString', { params: { String: P('string', { pos: 0 }), AsPlainText: P('switch'), Force: P('switch'), Key: P('object') }, run(c) {
  if (c.p.String && !c.p.AsPlainText) c.warn('ConvertTo-SecureString: ללא -AsPlainText המחרוזת מפוענחת כטקסט מוצפן. לסיסמה בטקסט גלוי מוסיפים -AsPlainText -Force.');
  return [new SecureString(toStr(c.p.String).length)];
} });
def('ConvertFrom-SecureString', { params: { SecureString: P('securestring', { pos: 0 }), AsPlainText: P('switch') }, run(c) { return ['01000000d08c9ddf0115d1118c7a00c04fc297eb' + '0'.repeat(40)]; } });
def('Get-Credential', { params: { UserName: P('string', { pos: 0 }), Message: P('string') }, run(c) {
  c.note('במסוף האימון אין חלון הזדהות. משתמשים ב- $cred = [pscredential]::new(\'CORP\\Administrator\', (ConvertTo-SecureString \'P@ssw0rd!\' -AsPlainText -Force))');
  return [mk('System.Management.Automation.PSCredential', { UserName: c.p.UserName || 'CORP\\Administrator', Password: new SecureString(10) }, { str: o => o.UserName })];
} });
VIEWS['System.Management.Automation.PSCredential'] = { kind: 'table', cols: [{ h: 'UserName', p: 'UserName' }, { h: 'Password', p: 'Password', get: () => 'System.Security.SecureString' }] };
def('New-Object', { params: { TypeName: P('string', { pos: 0 }), ArgumentList: P('object[]', { pos: 1, alias: ['Args'] }), Property: P('hashtable') }, run(c) {
  const t = lc(toStr(c.p.TypeName)); const a = toArr(c.p.ArgumentList);
  if (t === 'pscustomobject' || t === 'psobject' || t === 'system.management.automation.psobject') { const o = mk('System.Management.Automation.PSCustomObject', {}); if (c.p.Property) c.p.Property.entries().forEach(e => o[e.k] = e.v); return [o]; }
  if (t === 'system.collections.arraylist' || t === 'collections.arraylist') return [a.slice()];
  if (t === 'system.collections.hashtable') { return [new Hashtable()]; }
  if (t === 'system.net.ipaddress' || t === 'net.ipaddress') return [PSX.cast(a[0], 'ipaddress')];
  if (t === 'system.datetime') return [new Date(a[0], (a[1] || 1) - 1, a[2] || 1, a[3] || 0, a[4] || 0, a[5] || 0)];
  if (t === 'system.management.automation.pscredential' || t === 'pscredential') return [mk('System.Management.Automation.PSCredential', { UserName: toStr(a[0]), Password: a[1] || new SecureString(8) }, { str: o => o.UserName })];
  throw c.fail(`Cannot find type [${c.p.TypeName}]: verify that the assembly containing this type is loaded.`, { category: 'InvalidType', errorId: 'TypeNotFound' });
} });
def('Compare-Object', { params: { ReferenceObject: P('object[]', { pos: 0 }), DifferenceObject: P('object[]', { pos: 1 }), Property: P('string[]'), IncludeEqual: P('switch'), ExcludeDifferent: P('switch'), PassThru: P('switch') }, run(c) {
  const ref = toArr(c.p.ReferenceObject), dif = toArr(c.p.DifferenceObject); const out = [];
  const key = x => c.p.Property ? c.p.Property.map(p => toStr(getProp(x, p))).join('|') : toStr(x);
  const rk = ref.map(key), dk = dif.map(key);
  dif.forEach((x, i) => { if (!rk.includes(dk[i])) out.push(side(x, '=>', c)); else if (c.p.IncludeEqual && !c.p.ExcludeDifferent) {} });
  ref.forEach((x, i) => { if (!dk.includes(rk[i])) out.push(side(x, '<=', c)); });
  if (c.p.IncludeEqual) ref.forEach((x, i) => { if (dk.includes(rk[i])) out.push(side(x, '==', c)); });
  return out;
} });
function side(x, ind, c) { if (c.p.PassThru) return x; const o = mk('System.Management.Automation.PSCustomObject', {}); if (c.p.Property) c.p.Property.forEach(p => o[p] = getProp(x, p)); else o.InputObject = x; o.SideIndicator = ind; return o; }
def('Invoke-Expression', { params: { Command: P('string', { pos: 0 }) }, run(c) { const r = c.I.run ? null : null; const sub = new PSX.Interp(c.env); return []; } });

/* ========= loader hooks ========= */
PSX.ALIASES = ALIASES;
Object.assign(PSX.VIEWS = PSX.VIEWS || {}, VIEWS);
PSX._defCore = def; PSX._P = P; PSX._adUser = adUser; PSX._adComputer = adComputer; PSX._adGroup = adGroup;
PSX._findUser = findUser; PSX._findComputer = findComputer; PSX._findGroup = findGroup; PSX._notFoundId = notFoundId;
PSX._makeFilter = makeFilter; PSX._isO = isO; PSX._identToName = identToName; PSX._buildPropSpecs = buildPropSpecs;
PSX._clone = clone; PSX._COLORS = COLORS;
})(typeof window !== 'undefined' ? window : globalThis);
