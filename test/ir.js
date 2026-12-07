/* The investigation room: every clue can be found with its own hint command, the evidence is in
   place when the case opens, answers and actions are well formed, PowerShell actions change the AD
   and leave events, the attacker comes back through what was left open, the deadline, a perfect
   run, saving and restoring, and the multi-host Get-WinEvent. */
const h = require('./harness.js');
const PSX = h.PSX, IR = global.IR;
let fails = 0, checks = 0;
const ok = (c, m, x) => { checks++; if (!c) { fails++; console.log('  FAIL ' + m + (x ? '\n' + x : '')); } };
const NOW = Date.parse('2026-11-11T17:00:00+02:00');
function sh(run) { const I = new PSX.Interp(run.env); I.cwd = 'C:\\IR'; return I; }
/* what the page does after each console command */
function cmd(run, I, src) { const r = I.run(src); run.cmds++; run.tick(1); run.syncAD(); const n = run.consoleOutput(r.display, src); return { r, n, errs: r.display.filter(d => d.k === 'err'), text: PSX.render(r.display).map(l => l.text).join('\n') }; }
const answersOf = run => { const a = {}; for (const q of run.questions()) a[q.id] = q.ans; return a; };

ok(IR.CASES.length === 5, 'five cases');
const lanes = new Set(IR.TACTICS.map(t => t[0]));
for (const c of IR.CASES) {
  const tag = c.id;
  /* ---- structure ---- */
  ok(c.title && c.sub && c.levelLabel && c.alertAt && c.par > 0, `${tag}: metadata`);
  const keys = new Set();
  for (const k of c.clues) {
    ok(!keys.has(k.key), `${tag}: unique clue ${k.key}`); keys.add(k.key);
    ok(lanes.has(k.lane), `${tag}/${k.key}: lane ${k.lane} exists`);
    ok(k.title && typeof k.text === 'function', `${tag}/${k.key}: title and text`);
    if (!(c.autoFound || []).includes(k.key)) ok(k.hint1 && k.hint2, `${tag}/${k.key}: two hint levels`);
  }
  for (const a of c.autoFound || []) ok(keys.has(a), `${tag}: auto clue ${a} exists`);
  const run0 = new IR.Run(c, null, NOW);
  const qs = run0.questions(), qids = new Set();
  ok(qs.length >= 4, `${tag}: at least 4 findings questions`);
  for (const q of qs) {
    ok(!qids.has(q.id), `${tag}: unique question ${q.id}`); qids.add(q.id);
    ok(q.opts.length >= 3 && new Set(q.opts).size === q.opts.length, `${tag}/${q.id}: distinct options`);
    if (q.multi) ok(Array.isArray(q.ans) && q.ans.length >= 2 && q.ans.every(i => i >= 0 && i < q.opts.length), `${tag}/${q.id}: multi answer in range`);
    else ok(Number.isInteger(q.ans) && q.ans >= 0 && q.ans < q.opts.length, `${tag}/${q.id}: answer in range`);
    ok(q.explain && q.explain.length > 20, `${tag}/${q.id}: explanation`);
  }
  const acts = run0.actionDefs(), aids = new Set();
  for (const a of acts) {
    ok(!aids.has(a.id), `${tag}: unique action ${a.id}`); aids.add(a.id);
    ok(['ps', 'ad', 'edr', 'net', 'comm'].includes(a.group), `${tag}/${a.id}: group`);
    ok(['required', 'good', 'neutral', 'harmful'].includes(a.grade), `${tag}/${a.id}: grade`);
    ok(a.why && a.why.length > 15, `${tag}/${a.id}: explanation`);
    if (a.cmd) ok(typeof a.check === 'function', `${tag}/${a.id}: PowerShell action has a check`);
  }
  ok(acts.filter(a => a.grade === 'required').length >= 2 && acts.some(a => a.grade === 'harmful'), `${tag}: required and harmful actions`);
  const d = c.debrief(run0.v, run0);
  ok(d.verdict && d.story.length >= 4 && d.lessons.length >= 4, `${tag}: debrief`);

  /* ---- the evidence exists, is tagged enough, and is visible when the case opens ---- */
  const now = run0.simNow();
  for (const k of c.clues) {
    if (k.ad || k.obj) continue;
    const evs = run0.events.filter(e => e.tag && e.tag.split(' ').includes(k.key)).concat(run0.w.docs.filter(x => x.tag === k.key));
    const vis = evs.filter(e => !e.time || e.time.getTime() <= now);
    ok(vis.length >= (k.need || 1), `${tag}/${k.key}: ${vis.length} tagged items visible at start (need ${k.need || 1})`);
  }
  ok(run0.events.length > 600, `${tag}: a busy log (${run0.events.length} events)`);
  ok(run0.events.filter(e => e.tag).length < run0.events.length / 4, `${tag}: the evidence is a small part of the logs`);
  /* the same seed gives the same case */
  const again = new IR.Run(c, { seed: run0.seed, day0: run0.day0 });
  ok(again.events.length === run0.events.length && again.events.filter(e => e.tag).map(e => e.rid).join() === run0.events.filter(e => e.tag).map(e => e.rid).join(), `${tag}: deterministic per seed`);

  /* ---- every hint command runs clean and finds its own clue ---- */
  const run = new IR.Run(c, null, NOW), I = sh(run);
  for (const k of c.clues) {
    if (!k.hint2) continue;
    const res = cmd(run, I, k.hint2);
    ok(!res.errs.length, `${tag}/${k.key}: hint command runs without errors`, res.text.slice(0, 600));
    ok(!!run.found[k.key], `${tag}/${k.key}: hint command finds the clue`, res.text.slice(0, 800));
  }
  ok(run.foundCount() === c.clues.length, `${tag}: all clues found (${run.foundCount()}/${c.clues.length})`);
  ok(run.findingsUnlocked(), `${tag}: findings unlocked`);

  /* ---- each PowerShell action does what its check expects, and leaves an event on DC01 ---- */
  for (const a of acts.filter(x => x.cmd)) {
    const r2 = new IR.Run(c, null, NOW), I2 = sh(r2);
    const before = r2.events.length;
    let res = cmd(r2, I2, a.cmd);
    if (!a.check(r2)) res = cmd(r2, I2, a.cmd.replace(/\s+#.*$/, ''));
    ok(!res.errs.length, `${tag}/${a.id}: "${a.cmd}" runs`, res.text.slice(0, 400));
    ok(a.check(r2), `${tag}/${a.id}: the check sees the change`);
    const last = r2.events.reduce((m, e) => e.rid > m.rid ? e : m, r2.events[0]);
    ok(r2.events.length > before && last.machine === 'DC01' && last.data.SubjectUserName === IR.ANALYST.sam && last.time.getTime() <= r2.simNow(), `${tag}/${a.id}: the change is logged on DC01, visible now`);
  }

  ok(!acts.some(a => a.onlyAfter), `${tag}: conditional actions are hidden before a return`);
  /* ---- doing nothing: the attacker comes back ---- */
  const lazy = new IR.Run(c, null, NOW);
  lazy.submitFindings({});
  const f1 = lazy.finishResponse();
  ok(!f1.done && f1.returned.length >= 1, `${tag}: with nothing done, something comes back (${(f1.returned || []).map(b => b.key)})`);
  const backRids = (f1.returned || []).flatMap(b => (b.events || []).map(e => e.rid));
  ok(backRids.length && backRids.every(rid => { const e = lazy.events.find(x => x.rid === rid); return e && e.time.getTime() <= lazy.simNow(); }), `${tag}: the return is in the logs and already visible`);
  for (const a of lazy.actionDefs().filter(x => x.onlyAfter)) {
    ok(lazy.returned.includes(a.onlyAfter), `${tag}/${a.id}: shown after its return`);
    const Il = sh(lazy); cmd(lazy, Il, a.cmd); ok(a.check(lazy), `${tag}/${a.id}: works after the return`);
  }
  const f2 = lazy.finishResponse();
  ok(f2.done && f2.result.total < 50, `${tag}: a lazy run scores low (${f2.result && f2.result.total})`);
  ok(lazy.finishResponse().done, `${tag}: finishing twice is safe`);

  /* ---- a perfect run: find everything, answer right, do the required and good actions ---- */
  const best = new IR.Run(c, null, NOW), IB = sh(best);
  for (const k of c.clues) if (k.hint2) cmd(best, IB, k.hint2);
  best.submitFindings(answersOf(best));
  ok(best.findings.right === best.findings.total, `${tag}: right answers accepted`);
  for (const a of best.actionDefs().filter(x => x.grade === 'required' || x.grade === 'good')) {
    if (a.cmd) { cmd(best, IB, a.cmd); ok(a.check(best), `${tag}/${a.id}: done in the perfect run`); }
    else ok(!!best.doAction(a.id), `${tag}/${a.id}: button action recorded`);
  }
  const fb = best.finishResponse();
  ok(fb.done && !best.returned.length, `${tag}: nothing comes back after a full response (${best.returned})`);
  ok(fb.result.stars === 3, `${tag}: a perfect run earns 3 stars (score ${fb.result.total}, ${fb.result.minutes} min, par ${c.par})`, JSON.stringify(fb.result));
  ok(!best.doAction(best.actionDefs().find(a => !a.cmd).id), `${tag}: no actions after the end`);

  /* ---- harmful actions cost points ---- */
  const harm = new IR.Run(c, null, NOW), IH = sh(harm);
  for (const k of c.clues) if (k.hint2) cmd(harm, IH, k.hint2);
  harm.submitFindings(answersOf(harm));
  for (const a of harm.actionDefs().filter(x => x.grade === 'required')) { if (a.cmd) cmd(harm, IH, a.cmd); else harm.doAction(a.id); }
  const bad = harm.actionDefs().find(a => a.grade === 'harmful');
  if (bad.cmd) { cmd(harm, IH, bad.cmd); if (!bad.check(harm)) cmd(harm, IH, bad.cmd.replace(/\s+#.*$/, '')); } else harm.doAction(bad.id);
  harm.finishResponse(); const hr = harm.finishResponse().result;
  ok(hr.harm >= 5 && hr.harmful.includes(bad.id), `${tag}: harmful action "${bad.id}" is penalised`);

  /* ---- saving and restoring ---- */
  const sv = new IR.Run(c, null, NOW), IS = sh(sv);
  cmd(sv, IS, c.clues.find(k => k.hint2).hint2);
  const psAct = sv.actionDefs().find(a => a.cmd && a.grade !== 'harmful');
  cmd(sv, IS, psAct.cmd);
  sv.hint(c.clues.find(k => k.hint2).key);
  const json = JSON.stringify(sv.toJSON());
  ok(json.length < 60000, `${tag}: saved state is small (${json.length} bytes)`);
  const back = new IR.Run(c, JSON.parse(json));
  ok(back.simNow() === sv.simNow() && back.minutes === sv.minutes, `${tag}: clock restored`);
  ok(JSON.stringify(back.found) === JSON.stringify(sv.found) && JSON.stringify(back.hints) === JSON.stringify(sv.hints), `${tag}: evidence and hints restored`);
  ok(psAct.check(back), `${tag}: the AD change survives a reload (${psAct.id})`);
  ok(back.events.length === sv.events.length, `${tag}: the logged change survives a reload (${back.events.length}/${sv.events.length})`);
  const IB2 = sh(back); const res2 = cmd(back, IB2, 'Get-ADUser -Filter * | Measure-Object');
  ok(!res2.errs.length, `${tag}: the console works on a restored run`);
}

/* ---- the deadline in the ransomware case ---- */
{
  const c = IR.caseById('ransom');
  const late = new IR.Run(c, null, NOW);
  late.tick(45);
  ok(late.impact && !late.impact.prevented, 'ransom: the task runs at 00:30 if nobody stops it');
  ok(late.events.some(e => e.id === 4663 && /\.lockd$/.test(e.data.ObjectName) && e.time.getTime() <= late.simNow()), 'ransom: encrypted files appear in FS01\'s log');
  ok(late.log.some(l => l.kind === 'impact'), 'ransom: the impact is in the journal');
  const saved = new IR.Run(c, null, NOW);
  ok(saved.respondOpen(), 'ransom: response is open from the start');
  saved.doAction('edr-task'); saved.tick(45);
  ok(saved.impact && saved.impact.prevented && !saved.events.some(e => e.id === 4663), 'ransom: deleting the task in time prevents the encryption');
  ok(saved.events.some(e => e.id === 4699 && e.machine === 'FS01'), 'ransom: the task deletion is logged (4699)');
  const off = new IR.Run(c, null, NOW); off.doAction('shutdown'); off.tick(45);
  ok(off.impact && !off.impact.prevented, 'ransom: shutting FS01 down does not prevent it (boot trigger)');
  const fin = new IR.Run(c, null, NOW); fin.submitFindings({}); fin.finishResponse();
  ok(fin.impact && !fin.impact.prevented, 'ransom: finishing early runs the clock past 00:30');
  const t = new IR.Run(c, null, NOW), I = sh(t);
  const xml = cmd(t, I, "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4698} | Format-List Message");
  ok(/TimeTrigger[\s\S]*00:30:00[\s\S]*BootTrigger/.test(xml.text), 'ransom: the task XML shows both triggers');
}

/* ---- the lockout tutorial: hints are free, the phone fixes it ---- */
{
  const c = IR.caseById('lockout');
  const r = new IR.Run(c, null, NOW), I = sh(r);
  for (const k of c.clues) if (k.hint2) r.hint(k.key), r.hint(k.key);
  ok(r.score().hintCost === 0, 'lockout: hints are free in the tutorial');
  ok(r.w.user('rivka.stern').locked, 'lockout: rivka is locked when the case opens');
  const u = cmd(r, I, 'Get-ADUser rivka.stern -Properties LockedOut | Select-Object -ExpandProperty LockedOut');
  ok(/True/.test(u.text), 'lockout: the console shows the lock');
  cmd(r, I, 'Unlock-ADAccount -Identity rivka.stern');
  ok(r.events.some(e => e.id === 4767 && e.data.SubjectUserName === IR.ANALYST.sam), 'lockout: the analyst\'s unlock is logged (4767)');
  r.submitFindings(answersOf(r)); const f = r.finishResponse();
  ok(!f.done && f.returned[0].key === 'relock' && r.w.user('rivka.stern').locked, 'lockout: without fixing the phone she is locked again');
  r.doAction('phone'); cmd(r, I, 'Unlock-ADAccount -Identity rivka.stern');
  const f2 = r.finishResponse();
  ok(f2.done && f2.result.reqDone === f2.result.reqN, 'lockout: second round completes the response');
}

/* ---- the multi-host Get-WinEvent ---- */
{
  const c = IR.caseById('spray'), r = new IR.Run(c, null, NOW), I = sh(r);
  const t = s => cmd(r, I, s);
  let x = t('Get-WinEvent -ListLog *');
  ok(/ForwardedEvents/.test(x.text) && /Security/.test(x.text), '-ListLog lists the collector logs');
  x = t('Get-WinEvent -ComputerName NOSUCH -LogName Security');
  ok(/RPC server is unavailable/.test(x.text), 'an unknown host fails like RPC');
  x = t('Get-WinEvent -LogName Nope');
  ok(/There is not an event log on the localhost computer that matches "Nope"/.test(x.text), 'an unknown log fails like Windows');
  x = t("Get-WinEvent -LogName ForwardedEvents -FilterXPath '*[System[EventID=4625]]' -MaxEvents 3 | Select-Object -ExpandProperty Id");
  ok(x.text.trim().split('\n').every(l => l.trim() === '4625') && !x.errs.length, '-FilterXPath with EventID');
  x = t("Get-WinEvent -LogName ForwardedEvents -FilterXPath \"*[EventData[Data[@Name='TargetUserName']='avi.friedman']]\" | Measure-Object | Select-Object -ExpandProperty Count");
  ok(+x.text.trim() >= 3, `-FilterXPath with named data (${x.text.trim()})`);
  x = t("Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4625; TargetUserName='avi.friedman'}");
  ok(x.errs.length && /PowerShell 6/.test(x.text) && /Data=/.test(x.text), 'a named-data key fails as in 5.1, and shows the 5.1 way');
  x = t("Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4625; Data='avi.friedman'} | Measure-Object | Select-Object -ExpandProperty Count");
  ok(+x.text.trim() >= 1, `the Data key matches any field (${x.text.trim()})`);
  x = t("Get-WinEvent -LogName ForwardedEvents -FilterXPath \"*[System[EventID=4625] and EventData[Data[@Name='TargetUserName']='avi.friedman']]\" | Measure-Object | Select-Object -ExpandProperty Count");
  ok(+x.text.trim() >= 1 && !x.errs.length, `XPath with EventID and a named field (${x.text.trim()})`);
  x = t("Get-WinEvent -LogName ForwardedEvents -FilterXPath '*[System[Execution[@ProcessID=4]]]'");
  ok(x.errs.length && /FilterHashtable/.test(x.text), 'unsupported XPath says so instead of guessing');
  x = t("Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4625; Level=4} -MaxEvents 1");
  ok(/No events were found/.test(x.text), 'Security audits are level 0, as on Windows');
  x = t("(Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4625} -MaxEvents 1).Properties[19].Value");
  ok(x.text.trim() === r.v.atkIp, 'Properties[19] of 4625 is the source address');
  x = t("(Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4625} -MaxEvents 1).ToXml()");
  ok(/<Data Name='IpAddress'>/.test(x.text) && /<EventID>4625<\/EventID>/.test(x.text), 'ToXml has the event data');
  x = t("Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4625; Keywords=4503599627370496} -MaxEvents 2 | Select-Object -ExpandProperty Id");
  ok(/4625/.test(x.text), 'Keywords filter for audit failures');
  x = t("Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4625} | Group-Object { $_.Properties[19].Value } -NoElement");
  ok(/Count Name/.test(x.text) && !/Group/.test(x.text.split('\n')[0] + x.text.split('\n')[1]), 'Group-Object -NoElement shows Count and Name');
  x = t('Get-WinEvent -LogName Security -MaxEvents 5 | Select-Object -ExpandProperty MachineName');
  ok(x.text.split('\n').filter(Boolean).every(l => /SOC01/.test(l)), 'the local Security log is SOC01\'s own');
  x = t('Get-WinEvent -ComputerName RDS01 -FilterHashtable @{LogName="Security"; Id=4688} | Measure-Object | Select-Object -ExpandProperty Count');
  ok(+x.text.trim() >= 4, 'a direct query to RDS01');
  ok(r.events.some(e => e.fwd && e.time.getTime() > r.simNow()), 'the logs go on after the alert (events still to come)');
  const visible = r.events.filter(e => e.fwd && e.time.getTime() <= r.simNow());
  x = t('Get-WinEvent -LogName ForwardedEvents | Measure-Object | Select-Object -ExpandProperty Count');
  ok(+x.text.trim() === visible.length, `ForwardedEvents holds only what already happened (${x.text.trim()}/${visible.length})`);
  const newest = r.events.filter(e => e.fwd && e.time.getTime() <= r.simNow()).sort((a, b) => b.time - a.time || b.rid - a.rid)[0];
  x = t('(Get-WinEvent -LogName ForwardedEvents -MaxEvents 1).RecordId');
  ok(+x.text.trim() === newest.rid, 'the newest forwarded event comes first');
  const expect = new Date(r.simNow()).toTimeString().slice(0, 5);
  x = t('Get-Date -Format HH:mm');
  ok(x.text.trim() === expect, `Get-Date follows the simulated clock (${x.text.trim()} / ${expect})`);
  x = t("Select-String -Path C:\\IR\\FW\\*.txt -Pattern 'RDS'");
  ok(/FW\\nat-rules\.txt:\d+:/.test(x.text), 'Select-String shows path:line:text');
  /* the analyst's own changes appear in the logs like anyone else's */
  t('Disable-ADAccount -Identity avi.friedman');
  x = t("Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4725} | Select-Object -First 1 | Format-List Message");
  ok(/A user account was disabled[\s\S]*shimi\.admin[\s\S]*avi\.friedman/.test(x.text), 'disabling an account writes 4725 with the analyst as subject');
  x = t('Get-ADUser avi.friedman | Select-Object -ExpandProperty Enabled');
  ok(/False/.test(x.text), 'and AD shows it disabled');
  t("Remove-ADGroupMember -Identity 'Domain Admins' -Members dana.levi -Confirm:$false");
  ok(r.events.some(e => e.id === 4729 && /Dana/.test(e.data.MemberName)), 'removing a group member writes 4729');
  /* evtx files collected from WEB01 in the ransomware case */
  const rr = new IR.Run(IR.caseById('ransom'), null, NOW), IR2 = sh(rr);
  x = cmd(rr, IR2, 'Get-WinEvent -Path C:\\IR\\WEB01\\Security.evtx | Select-Object -ExpandProperty Id');
  ok(x.text.trim() === '1102', 'WEB01\'s cleared Security log holds only the 1102');
  x = cmd(rr, IR2, 'Get-WinEvent -ComputerName WEB01 -LogName Security -Oldest -MaxEvents 1 | Select-Object -ExpandProperty Id');
  ok(x.text.trim() === '1102', 'the same through -ComputerName');
}

/* ---- the viewer path finds clues too ---- */
{
  const c = IR.caseById('roast'), r = new IR.Run(c, null, NOW);
  const list = r.query({ ids: '4769', text: '0x17' });
  ok(list.length <= IR.FOCUS && r.viewerList(list).includes('roast'), 'viewer: a focused list finds Kerberoasting');
  const all = r.query({});
  ok(all.length > IR.FOCUS && !r.viewerList(all).length, 'viewer: an unfocused list finds nothing');
  const g = r.group(r.query({ ids: '4728' }), 'SubjectUserName');
  ok(g.length <= IR.FOCUS && g.some(x => x.name === 'svc-sql'), 'viewer: grouping by who made the change');
  ok(r.viewerAccount('svc-sql').includes('svcda') && r.found.oldpwd, 'viewer: the account card shows group and password age');
  const d = IR.caseById('dcsync'), r2 = new IR.Run(d, null, NOW);
  const g2 = r2.group(r2.query({ ids: '4662' }), 'SubjectUserName');
  ok(r2.viewerGroups(g2).includes('dcsync'), 'viewer: grouping 4662 by account finds the DCSync');
  const l = IR.caseById('lockout'), r3 = new IR.Run(l, null, NOW);
  ok(r3.viewerPolicy().includes('policy'), 'viewer: the password policy card');
  const lines = Object.keys(r3.env.fs).filter(k => /MBX2\\u_ex/.test(k)).flatMap(k => r3.env.fs[k].content.split(/\r?\n/)).filter(s => /User=rivka\.stern/.test(s) && / 401 1 /.test(s));
  ok(r3.viewerFile(lines.slice(-20)).includes('device'), 'viewer: filtered IIS lines find the device');
}

console.log(`investigation room: ${IR.CASES.length} cases, ${checks} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
