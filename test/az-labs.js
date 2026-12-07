/* For every lab and every variant: the problem is real at the start, the tools run cleanly,
   the documented solution fixes it with a perfect score, and risky shortcuts are penalized. */
const h = require('./harness.js');
const PSX = h.PSX, AZ = global.AZ;
const NOW = Date.parse('2026-10-25T08:00:00Z');
let fails = 0, checks = 0;
const only = process.argv[2];
function shell(run) { const env = AZ.shell.makeEnv(run.st); const I = new PSX.Interp(env); I.cwd = '/home/shimi'; AZ.shell.setup(I); return I; }
function exec(I, src) { const r = I.run(src); const lines = PSX.render(r.display, { concise: true }); return { lines, text: lines.map(l => (l.cls === 'err' ? 'E| ' : l.cls === 'note' ? 'N| ' : '   ') + l.text).join('\n'), err: lines.some(l => l.cls === 'err') }; }
function ok(cond, msg, extra) { checks++; if (!cond) { fails++; console.log('  FAIL ' + msg + (extra ? '\n' + extra : '')); } }
function doStep(run, I, step) {
  if (typeof step === 'string' && !/^az |^Get-|^Set-|^New-|^Remove-|^Add-|^Update-|^Invoke-|^Start-|^Stop-|^Restart-|^\$/.test(step)) {
    const f = run.def.fixes.find(x => x.id === step); if (!f) return { text: 'no fix ' + step, err: true };
    if (f.cmd) return exec(I, f.cmd(run.st, run.v));
    const r = run.action(step); return { text: JSON.stringify(r && r.lines), err: r && r.ok === false };
  }
  return exec(I, step);
}
for (const def of AZ.LABS) {
  if (only && def.id !== only) continue;
  for (let vi = 0; vi < def.variants.length; vi++) {
    const v = def.variants[vi];
    const tag = `${def.id}/${v.id}`;
    const run = new AZ.LabRun(def, { variant: vi, seed: 'test-' + tag, now: NOW });
    const I = shell(run);
    ok(!run.works(), `${tag}: problem should exist at start`);
    ok(def.causes.some(c => c.id === v.cause), `${tag}: cause id in list`);
    for (const t of def.tools) {
      if (t.view) { const out = run.tool(t.id); ok(out && out.length, `${tag}: view tool ${t.id}`); continue; }
      const r = exec(I, t.cmd(run.st, run.v));
      ok(!/שגיאה פנימית|TypeError|ReferenceError/.test(r.text), `${tag}: tool ${t.id} internal error`, r.text.slice(0, 600));
      if (r.err && !t.mayFail) ok(false, `${tag}: tool ${t.id} errored`, r.text.slice(0, 700));
    }
    ok(run.canDiagnose(), `${tag}: can diagnose after tools`);
    const wrong = def.causes.find(c => c.id !== v.cause);
    const d = run.diagnose(v.cause); ok(d.correct, `${tag}: diagnosis accepted`);
    for (const step of v.solution || []) { const r = doStep(run, I, step); ok(!r.err, `${tag}: solution step ${typeof step === 'string' ? step.slice(0, 60) : step}`, r.text.slice(0, 900)); }
    ok(run.works(), `${tag}: works after solution`);
    ok(run.rootFixed(), `${tag}: root fixed after solution`, 'risks: ' + run.activeRisks().map(r => r.id).join(','));
    const vr = run.verify(); ok(vr.ok, `${tag}: verify ok`, (vr.lines || []).join('\n'));
    const res = run.submit();
    ok(res.total === 100, `${tag}: perfect score (got ${res.total})`, JSON.stringify({ parts: res.parts, ded: res.deductions }, null, 1).slice(0, 800));
    /* risky path */
    if (v.risky || def.risky) {
      const run2 = new AZ.LabRun(def, { variant: vi, seed: 'risk-' + tag, now: NOW }); const I2 = shell(run2);
      for (const step of (v.risky || def.risky)) doStep(run2, I2, step);
      const s2 = run2.score(); ok(s2.deductions.risks.length > 0 || !s2.flags.root, `${tag}: risky path flagged`, JSON.stringify(s2.deductions));
    }
    /* JSON round trip */
    const back = AZ.LabRun.fromJSON(JSON.parse(JSON.stringify(run.toJSON())));
    ok(back && back.works() === run.works(), `${tag}: resume from JSON`);
  }
}
console.log(`${checks} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
