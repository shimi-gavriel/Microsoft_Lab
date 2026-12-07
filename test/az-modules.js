/* Every command in the five AZ-104 modules: the ones marked runnable must run cleanly in the
   simulated Cloud Shell against the sandbox (or fail only for the reason the explanation
   promises), and the ones marked "real Azure only" must really be unsupported here. */
const h = require('./harness.js');
const PSX = h.PSX, AZ = global.AZ;
const NOW = Date.parse('2026-10-25T08:00:00Z');
let fails = 0, checks = 0;
const ok = (c, m, x) => { checks++; if (!c) { fails++; console.log('  FAIL ' + m + (x ? '\n' + x : '')); } };
/* commands whose explanation says the sandbox will block them on purpose */
const EXPECTED_ERR = [/storage container list .*--auth-mode login/, /New-AzStorageContext[\s\S]*Get-AzStorageContainer/];
function shell() { const st = AZ.envs.sandbox({ now: NOW }); const env = AZ.shell.makeEnv(st); const I = new PSX.Interp(env); I.cwd = '/home/shimi'; AZ.shell.setup(I); return { st, I }; }
let total = 0, runnable = 0;
for (const m of AZ.MODULES) {
  ok(m.skills.length >= 2 && m.concepts.length >= 6 && m.flow.steps.length >= 4 && m.cmds.length >= 8 && m.tips.length >= 4, `${m.id}: module has enough content`);
  ok(m.labs.every(id => AZ.LAB[id]), `${m.id}: labs exist`);
  for (const c of m.cmds) {
    total++;
    const sup = AZ.cmdSupported(c[1]);
    if (!sup) { ok(/לא מדומה כאן/.test(c[2]), `${m.id}: "${c[0]}" is not runnable but the explanation doesn't say so`, c[1]); continue; }
    runnable++;
    const { I } = shell();
    const r = I.run(c[1]); const lines = PSX.render(r.display, { concise: true });
    const text = lines.map(l => (l.cls === 'err' ? 'E| ' : '   ') + l.text).join('\n');
    const hasErr = lines.some(l => l.cls === 'err');
    const expected = EXPECTED_ERR.some(re => re.test(c[1]));
    ok(!/TypeError|ReferenceError|שגיאה פנימית/.test(text), `${m.id}: "${c[0]}" internal error`, text.slice(0, 500));
    if (expected) ok(hasErr, `${m.id}: "${c[0]}" should be blocked as the explanation says`, text.slice(0, 400));
    else ok(!hasErr && lines.length > 0, `${m.id}: "${c[0]}" failed`, c[1] + '\n' + text.slice(0, 700));
  }
}
console.log(`${total} module commands (${runnable} runnable), ${checks} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
