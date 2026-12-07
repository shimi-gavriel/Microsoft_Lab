/* az-lab.js: runs one troubleshooting lab. It builds the lab state for one of the scenario's
   variants (the hidden root cause), watches every command and portal action through the engine's
   event hook, and scores the attempt:
     root cause 30 · diagnostic tool 20 · fix 30 · verification 20
     minus hints, irrelevant changes, and risky or overly broad changes.
   Scenario data lives in az-scenarios.js; nothing here knows any particular scenario. */
(function (G) {
'use strict';
const AZ = G.AZ; if (!AZ) return;
const lc = AZ.lc;
AZ.LABS = AZ.LABS || []; AZ.LAB = AZ.LAB || {};
AZ.defLab = function (def) { if (AZ.LAB[def.id]) AZ.LABS.splice(AZ.LABS.indexOf(AZ.LAB[def.id]), 1); AZ.LABS.push(def); AZ.LAB[def.id] = def; return def; };
AZ.DOMAINS = {
  A: { he: 'זהויות וממשל', en: 'Manage Azure identities and governance', weight: '20–25%' },
  B: { he: 'אחסון', en: 'Implement and manage storage', weight: '15–20%' },
  C: { he: 'משאבי מחשוב', en: 'Deploy and manage Azure compute resources', weight: '20–25%' },
  D: { he: 'רשתות וירטואליות', en: 'Implement and manage virtual networking', weight: '15–20%' },
  E: { he: 'ניטור וגיבוי', en: 'Monitor and maintain Azure resources', weight: '10–15%' },
};
const DIAG_POINTS = [30, 15, 5, 0];
const HINT_COST = [5, 5, 10];
const MIN_READS = 2;

/* a read is a command plus what it was pointed at; output formatting doesn't make it a new check */
const FORMAT_ARGS = new Set(['o', 'output', 'query', 'only-show-errors', 'debug', 'verbose', 'h', 'help']);
function argSig(a) { if (!a) return ''; const ks = Object.keys(a).filter(k => !FORMAT_ARGS.has(k)).sort(); return ks.length ? ' ' + ks.map(k => k + '=' + String(a[k])).join(' ') : ''; }
function riskList(def, v) { return AZ.GENERIC_RISKS.filter(r => !(def.ignoreRisks || []).includes(r.id) && !(v.ignoreRisks || []).includes(r.id)).concat(def.risks || [], v.risks || []); }
function scenCtx(def, v) { return { allowDelete: (def.allowDelete || []).concat(v.allowDelete || []) }; }

class LabRun {
  constructor(def, opts) {
    opts = opts || {};
    this.def = def; this.id = def.id;
    this.seed = opts.seed || def.id + ':' + Math.floor(Math.random() * 1e9);
    this.vi = opts.variant != null ? opts.variant : Math.floor(AZ.rng(this.seed)() * def.variants.length);
    this.v = def.variants[this.vi];
    this.now = opts.now || Date.now();
    this.st = AZ.newState({ seed: this.seed, now: this.now });
    this.u = AZ.baseOrg(this.st);
    def.build(this.st, this.v, this.u, this);
    this.st.label = def.id; this.st.log = [];
    this.init = AZ.snapshot(this.st);
    this.seq = 0; this.reads = []; this.tagFirst = {}; this.writes = []; this.diag = { tries: [], correct: false, at: null };
    this.hintsUsed = 0; this.verifications = []; this.everRisk = {}; this.started = Date.now(); this.done = false; this.result = null; this.history = [];
    this.attach();
  }
  attach() { this.st._hooks.onEvent = ev => this.onEvent(ev); }
  /* ---------- events from the engine ---------- */
  onEvent(ev) {
    const i = ++this.seq;
    if (ev.kind === 'cmd' && ev.ok && !ev.write) this.noteRead((ev.cli || 'az') + ':' + ev.path + argSig(ev.args), ev.tag ? [ev.tag] : [], i);
    else if (ev.kind === 'guest') this.noteRead('guest:' + (ev.tags || []).join(','), (ev.tags || []).concat(['guest']), i);
    else if (ev.kind === 'shell') this.noteRead('shell:' + ev.how, ['shell-' + ev.how], i);
    else if (ev.kind === 'tool') this.noteRead('tool:' + ev.id, ev.tags || [], i);
    else if (ev.kind === 'verify') { if (this.def.cliVerify && this.def.cliVerify(ev, this.v, this.st)) this.verifications.push({ ok: !!ev.ok && this.works(), afterWrite: this.writes.length, via: ev.how }); }
    else if (ev.kind === 'write') {
      if (ev.via === 'verify') return;
      this.writes.push({ i, op: ev.op, target: ev.target, via: ev.via, risk: this.trackRisks() });
    }
    if (this.onChange) { try { this.onChange(ev); } catch (e) { /* UI listener */ } }
  }
  noteRead(key, tags, i) {
    if (!this.reads.includes(key)) this.reads.push(key);
    for (const t of tags) if (this.tagFirst[t] == null) this.tagFirst[t] = i;
  }
  investigations() { return this.reads.length; }
  canDiagnose() { return this.investigations() >= MIN_READS; }
  /* ---------- risks ---------- */
  activeRisks() { const sc = scenCtx(this.def, this.v); return riskList(this.def, this.v).filter(r => { try { return r.test(this.st, this.init, sc, this.v); } catch (e) { return false; } }); }
  trackRisks() { const act = this.activeRisks().filter(r => !r.final); let fresh = false; act.forEach(r => { if (!this.everRisk[r.id]) { this.everRisk[r.id] = true; fresh = true; } }); return fresh; }
  /* ---------- learner actions ---------- */
  tool(id) {
    const t = (this.def.tools || []).find(x => x.id === id); if (!t || !t.view) return null;
    const out = t.view(this.st, this.v, this);
    AZ.emit(this.st, { kind: 'tool', id, tags: t.tags || [] });
    return out;
  }
  action(id) {
    const f = (this.def.fixes || []).find(x => x.id === id); if (!f || !f.apply) return null;
    return f.apply(this.st, this.v, this);
  }
  diagnose(causeId) {
    if (this.diag.correct) return { correct: true, already: true };
    if (!this.canDiagnose()) return { blocked: true, need: MIN_READS - this.investigations() };
    const correct = causeId === this.v.cause;
    this.diag.tries.push({ id: causeId, correct, i: this.seq });
    if (correct) { this.diag.correct = true; this.diag.at = this.seq; }
    return { correct, tries: this.diag.tries.length };
  }
  hint() {
    if (this.hintsUsed >= 3) return null;
    const list = (this.v.hints || []).length === 3 ? this.v.hints : [(this.def.hint1 || '')].concat(this.v.hints || []);
    const text = list[this.hintsUsed]; this.hintsUsed++;
    return { level: this.hintsUsed, text, cost: HINT_COST[this.hintsUsed - 1] };
  }
  hintsShown() { const list = (this.v.hints || []).length === 3 ? this.v.hints : [(this.def.hint1 || '')].concat(this.v.hints || []); return list.slice(0, this.hintsUsed); }
  works() { try { return !!this.def.works(this.st, this.v, this); } catch (e) { if (G.console) console.error(e); return false; } }
  rootFixed() { if (!this.works()) return false; const r = this.v.root || this.def.root; const okRoot = r ? !!r(this.st, this.v, this) : true; return okRoot && this.activeRisks().length === 0; }
  verify() {
    const r = this.def.verify(this.st, this.v, this);
    const ok = !!r.ok && this.works();
    this.verifications.push({ ok, afterWrite: this.writes.length, via: 'button' });
    return Object.assign({}, r, { ok });
  }
  relevant(w) {
    const keys = (this.def.relevant ? this.def.relevant(this.st, this.v) : []).concat(this.v.relevant || []).map(lc);
    const t = lc(w.target || '');
    return keys.some(k => t.includes(k));
  }
  /* ---------- scoring ---------- */
  score() {
    const v = this.v;
    const triesToCorrect = this.diag.correct ? this.diag.tries.findIndex(t => t.correct) + 1 : 0;
    const diag = this.diag.correct ? DIAG_POINTS[Math.min(triesToCorrect - 1, 3)] : 0;
    const keyAt = Math.min(...(v.key || []).map(t => (this.tagFirst[t] != null ? this.tagFirst[t] : Infinity)));
    const tool = keyAt === Infinity ? 0 : keyAt < (this.diag.at != null ? this.diag.at : Infinity) ? 20 : 10;
    const works = this.works(), root = this.rootFixed();
    const fix = root ? 30 : works ? 15 : 0;
    const lastV = this.verifications[this.verifications.length - 1];
    const verify = works && lastV && lastV.ok && lastV.afterWrite === this.writes.length ? 20 : 0;
    const hints = HINT_COST.slice(0, this.hintsUsed).reduce((a, b) => a + b, 0);
    const irrelevantWrites = this.writes.filter(w => !w.risk && !this.relevant(w));
    const irrelevant = Math.min(15, irrelevantWrites.length * 5);
    const active = this.activeRisks(); const actIds = active.map(r => r.id);
    const all = riskList(this.def, v);
    const risks = Object.keys(this.everRisk).map(id => { const r = all.find(x => x.id === id); if (!r) return null; const on = actIds.includes(id); return { id, label: r.label, active: on, penalty: on ? r.penalty : Math.ceil(r.penalty / 2) }; }).filter(Boolean);
    const riskPen = risks.reduce((a, r) => a + r.penalty, 0);
    const total = Math.max(0, Math.min(100, diag + tool + fix + verify - hints - irrelevant - riskPen));
    return { total, parts: { diag, tool, fix, verify }, deductions: { hints, irrelevant, irrelevantWrites: irrelevantWrites.map(w => ({ op: w.op, target: w.target })), risks, riskPen }, flags: { solved: works, root, safe: works && active.length === 0, firstTry: triesToCorrect === 1, verified: verify > 0 }, triesToCorrect, keyUsed: keyAt !== Infinity, keyBefore: tool === 20, ms: Date.now() - this.started };
  }
  submit() {
    if (this.done) return this.result;
    this.done = true;
    const s = this.score();
    this.result = Object.assign(s, { id: this.id, variant: this.v.id, cause: this.v.cause, causeText: (this.def.causes.find(c => c.id === this.v.cause) || {}).text, explain: this.v.explain, reads: this.reads.length, writes: this.writes.length, hintsUsed: this.hintsUsed, at: Date.now() });
    return this.result;
  }
  /* ---------- persistence (resume an unfinished lab) ---------- */
  toJSON() { return { id: this.id, seed: this.seed, vi: this.vi, now: this.now, st: AZ.snapshotFull(this.st), init: this.init, seq: this.seq, reads: this.reads, tagFirst: this.tagFirst, writes: this.writes, diag: this.diag, hintsUsed: this.hintsUsed, verifications: this.verifications, everRisk: this.everRisk, started: this.started, done: this.done, history: this.history.slice(-200) }; }
  static fromJSON(data) {
    const def = AZ.LAB[data.id]; if (!def) return null;
    const run = Object.create(LabRun.prototype);
    Object.assign(run, data, { def, v: def.variants[data.vi] });
    Object.defineProperty(run.st, '_hooks', { value: {}, enumerable: false, writable: true });
    run.result = null; run.attach();
    return run;
  }
}
AZ.snapshotFull = st => JSON.parse(JSON.stringify(st));
AZ.LabRun = LabRun;

/* Commands that delete, cut access or interrupt a service. The terminal asks for an explicit OK
   before running them, and says why (the CLI's own --yes / -Force rules still apply after that). */
const DESTRUCTIVE = [
  [/\baz\s+group\s+delete\b|\bRemove-AzResourceGroup\b/i, 'מחיקת Resource Group מוחקת את כל המשאבים שבו.'],
  [/\baz\s+(vm|storage\s+account|network\s+public-ip)\s+delete\b|\bRemove-Az(VM|StorageAccount|PublicIpAddress)\b/i, 'מחיקת משאב היא פעולה שאי אפשר לבטל.'],
  [/\baz\s+lock\s+delete\b|\bRemove-AzResourceLock\b/i, 'הסרת נעילה מבטלת הגנה מפני מחיקה או שינוי.'],
  [/\baz\s+role\s+assignment\s+delete\b|\bRemove-AzRoleAssignment\b/i, 'הסרת הקצאת RBAC חוסמת גישה של משתמש או שירות.'],
  [/\baz\s+policy\s+assignment\s+delete\b|\bRemove-AzPolicyAssignment\b/i, 'מחיקת הקצאת Policy מבטלת בקרה ארגונית.'],
  [/\baz\s+network\s+nsg\s+rule\s+delete\b|\bRemove-AzNetworkSecurityRuleConfig\b/i, 'מחיקת כלל NSG משנה מיד את התעבורה המותרת.'],
  [/\baz\s+network\s+route-table\s+route\s+delete\b|\bRemove-AzRouteConfig\b/i, 'מחיקת Route משנה את ניתוב התעבורה מה-Subnet.'],
  [/\bnetwork-rule\s+remove\b|\bRemove-AzStorageAccountNetworkRule\b/i, 'הסרת כלל רשת חוסמת את הכתובת או הרשת שהוסרה.'],
  [/\bkeys\s+renew\b|\bNew-AzStorageAccountKey\b/i, 'החלפת מפתח גישה שוברת כל אפליקציה שמשתמשת במפתח הנוכחי.'],
  [/\baz\s+vm\s+(deallocate|stop|restart|resize)\b|\b(Stop|Restart)-AzVM\b/i, 'הפעולה משביתה את ה-VM לזמן מה.'],
  [/\baz\s+vm\s+extension\s+delete\b|\bRemove-AzVMExtension\b/i, 'הסרת Extension מפסיקה את מה שהוא עושה במכונה, למשל ניטור או גיבוי.'],
  [/\baz\s+webapp\s+restart\b|\bRestart-AzWebApp\b/i, 'אתחול האפליקציה מנתק את המשתמשים המחוברים.'],
  [/\bappsettings\s+delete\b/i, 'מחיקת הגדרת אפליקציה עלולה להפיל את האפליקציה.'],
  [/\brecord-set\s+a\s+remove-record\b/i, 'הסרת רשומת DNS שוברת את רזולוציית השם.'],
];
AZ.destructive = src => {
  const s = String(src || '');
  if (/^\s*(Get-Help|help|man|Get-Command)\b/i.test(s) || /\s(--help|-h)(\s|$)/.test(s) || /-WhatIf\b/i.test(s)) return null;
  for (const [re, why] of DESTRUCTIVE) if (re.test(s)) return why;
  return null;
};
AZ.startLab = (id, opts) => new LabRun(AZ.LAB[id], opts);

/* ---------- small helpers the scenarios share ---------- */
AZ.L = {
  /* lines for a verification result */
  ok: (title, lines) => ({ ok: true, lines: ['✔ ' + title].concat(lines || []) }),
  bad: (title, lines) => ({ ok: false, lines: ['✘ ' + title].concat(lines || []) }),
  /* past storage requests, computed from the current state and stamped in the past */
  pastStorage(st, minutesAgo, req, who) { const r = AZ.storageAccess(st, req); AZ.recordStorageReq(st, req, r, who); st.storageReq[st.storageReq.length - 1].t = st.clock - minutesAgo * 60000; return r; },
  /* is there an inbound rule set (any NSG on the path) that allows src -> NIC:port */
  inboundOk(st, nic, src, port) { return AZ.nicFilter(st, nic, 'Inbound', { src, dst: AZ.nicIp(nic), dport: port, proto: 'Tcp' }).allowed; },
  vm: (st, name) => AZ.find(st, AZ.T.vm, name),
  nic: (st, vmName) => AZ.nicOfVm(st, AZ.find(st, AZ.T.vm, vmName)),
  sa: (st, name) => AZ.find(st, AZ.T.sa, name),
  nsg: (st, name) => AZ.find(st, AZ.T.nsg, name),
  /* role assignments that give principal p an action at scope */
  can: (st, p, action, scope, data) => AZ.rbac(st, typeof p === 'string' ? (AZ.principal(st, p) || {}).id || p : p.id, action, scope, data).allowed,
  /* a risk: a new allow rule from a broad source to a port */
  openTo(st, init, port, nsgFilter) {
    const OPEN = ['*', 'internet', 'any', '0.0.0.0/0'];
    for (const n of AZ.all(st, AZ.T.nsg)) {
      if (nsgFilter && !nsgFilter(n)) continue;
      const old = AZ.get(init, n.id) || { securityRules: [] };
      for (const r of n.securityRules) {
        if (lc(r.direction) !== 'inbound' || r.access !== 'Allow') continue;
        const src = r.sourceAddressPrefixes && r.sourceAddressPrefixes.length ? r.sourceAddressPrefixes : [r.sourceAddressPrefix];
        const ports = r.destinationPortRanges && r.destinationPortRanges.length ? r.destinationPortRanges : [r.destinationPortRange];
        const hit = src.some(x => OPEN.includes(lc(x))) && ports.some(p => p === '*' || +p === port || (/-/.test(p) && port >= +p.split('-')[0] && port <= +p.split('-')[1]));
        if (hit && !old.securityRules.some(o => o.name === r.name && JSON.stringify(o) === JSON.stringify(r))) return true;
      }
    }
    return false;
  },
};
})(typeof window !== 'undefined' ? window : globalThis);
