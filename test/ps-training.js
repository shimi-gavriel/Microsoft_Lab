/* The Windows Server / PowerShell training content: every mission and lesson is solvable with
   its own sample solution, is NOT solved by an unrelated command, and the troubleshooting
   scenarios are complete graphs (every step leads somewhere and every path can end in a fix). */
const h = require('./harness.js');
const PSX = h.PSX, P = global.PRACTICE;
let fails = 0, checks = 0;
const ok = (c, m, x) => { checks++; if (!c) { fails++; console.log('  FAIL ' + m + (x ? '\n' + x : '')); } };
const INTERNAL = /TypeError|ReferenceError|RangeError|שגיאה פנימית|undefined is not|is not a function/;
/* called as a method, exactly like the page does (lessons compare against this.solution) */
const verify = (item, res, ctx, src) => { try { return !!item.verify(res.r, ctx.env, ctx.I, src); } catch (e) { return 'threw: ' + e.message; } };
/* examples that are meant to show a red error */
const EXPECTED_ERR = { 'l-errors': [0, 1] };

/* ---- missions (PSX.TASKS) ---- */
const TASKS = PSX.TASKS;
ok(TASKS.length >= 15, `at least 15 missions (have ${TASKS.length})`);
ok(new Set(TASKS.map(t => t.id)).size === TASKS.length, 'mission ids are unique');
for (const t of TASKS) {
  ok(t.title && t.scenario && (t.kind === 'script' || (Array.isArray(t.hints) && t.hints.length >= 2)), `${t.id}: title, scenario and hints`);
  ok([0, 1, 2].includes(t.stage), `${t.id}: stage is 0-2`);
  if (t.kind === 'script') {
    ok(Array.isArray(t.options) && t.options.length >= 3 && t.answer >= 0 && t.answer < t.options.length, `${t.id}: MCQ has options and a valid answer`);
    ok(!!t.explain && !!t.question, `${t.id}: MCQ explains the answer`);
    if (!t.code && t.file) { const r = h.run('Get-Content ' + t.file); ok(!r.lines.some(l => l.cls === 'err'), `${t.id}: the script file can be read in the console`, r.text.slice(0, 300)); }
    continue;
  }
  const sol = t.hints[t.hints.length - 1];
  const good = h.run(sol);
  ok(!INTERNAL.test(good.text), `${t.id}: sample solution hits an internal error`, good.text.slice(0, 400));
  ok(verify(t, good, good.ctx, sol) === true, `${t.id}: sample solution is not accepted`, sol + '\n' + good.text.slice(0, 500));
  const bad = h.run('Get-Date');
  ok(verify(t, bad, bad.ctx, 'Get-Date') === false, `${t.id}: an unrelated command (Get-Date) is accepted`);
  if (t.kind === 'gui') ok(t.gui && t.gui.tool && t.gui.steps && t.gui.steps.length >= 2, `${t.id}: GUI path is described`);
}

/* ---- lessons ---- */
const LS = P.LESSONS;
ok(LS.length >= 10, `at least 10 lessons (have ${LS.length})`);
const shared = h.fresh(); /* the lesson page keeps one console for all lessons */
for (const L of LS) {
  ok(L.title && L.body && L.task && L.solution && L.examples.length >= 1, `${L.id}: lesson has body, examples, task and solution`);
  L.examples.forEach(([cmd], i) => {
    const r = h.run(cmd); const meant = (EXPECTED_ERR[L.id] || []).includes(i);
    ok(!INTERNAL.test(r.text), `${L.id}: example "${cmd}" hits an internal error`, r.text.slice(0, 300));
    ok(r.lines.some(l => l.cls === 'err') === meant, `${L.id}: example "${cmd}" ${meant ? 'should show an error' : 'fails'}`, r.text.slice(0, 300));
  });
  const good = h.run(L.solution);
  ok(verify(L, good, good.ctx, L.solution) === true, `${L.id}: solution not accepted in a fresh console`, L.solution + '\n' + good.text.slice(0, 400));
  const seq = h.run(L.solution, shared);
  ok(verify(L, seq, shared, L.solution) === true, `${L.id}: solution not accepted after the previous lessons`, seq.text.slice(0, 400));
  const bad = h.run('Get-Date');
  ok(verify(L, bad, bad.ctx, 'Get-Date') === false, `${L.id}: an unrelated command (Get-Date) is accepted`);
}

/* ---- troubleshooting scenarios: graph integrity ---- */
for (const s of P.SCENARIOS) {
  const N = s.nodes; ok(N[s.start], `${s.id}: start node exists`);
  const seen = new Set(), stack = [s.start]; let canWin = false;
  while (stack.length) {
    const k = stack.pop(); if (seen.has(k)) continue; seen.add(k); const n = N[k];
    if (!n) { ok(false, `${s.id}: missing node ${k}`); continue; }
    ok(n.q && n.opts && n.opts.length >= 2, `${s.id}/${k}: question with at least two options`);
    ok(n.opts.some(o => o.good || o.win), `${s.id}/${k}: has a way forward`);
    for (const o of n.opts) {
      ok(!!o.cmd && !!o.fb, `${s.id}/${k}: every option has a command and feedback`);
      if (o.next) { ok(!!N[o.next], `${s.id}/${k}: option points at missing node ${o.next}`); stack.push(o.next); }
      if (o.win) canWin = true;
      ok(!(o.good && o.bad), `${s.id}/${k}: option is both good and bad`);
    }
  }
  ok(canWin, `${s.id}: some path ends in a fix`);
  ok(seen.size === Object.keys(N).length, `${s.id}: every node is reachable`);
  ok(!!s.summary, `${s.id}: has a summary`);
}

/* ---- Hyper-V lab path ---- */
ok(P.LAB.steps.length >= 6 && P.LAB.steps.every(st => st.title && st.cmds && st.verify), 'Hyper-V lab: every step has commands and a check');
ok(!P.LAB.steps.some(st => /password\s*=|ConvertTo-SecureString\s+['"][^'"]+['"]\s+-AsPlainText/i.test(st.cmds)), 'Hyper-V lab: no plain-text passwords in the steps');

console.log(`${TASKS.length} missions, ${LS.length} lessons, ${P.SCENARIOS.length} scenarios: ${checks} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
