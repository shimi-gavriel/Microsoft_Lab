/* Runs every Node test suite in turn and exits non-zero if any fails.
   Usage: node test/run-all.js        (the browser tests are separate: python3 test/ui.py, test/ui-retry.py, test/ui-ir.py, server/test/ui-server.py) */
const { spawnSync } = require('child_process');
const path = require('path');
const SUITES = ['topics.js', 'ps-training.js', 'az-smoke.js', 'az-labs.js', 'az-modules.js', 'az-exam.js', 'ir.js', '../server/test/server-test.js'];
let failed = 0;
for (const s of SUITES) {
  const r = spawnSync(process.execPath, [path.join(__dirname, s)], { encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  const last = out.trim().split('\n').pop();
  const pass = r.status === 0;
  if (!pass) { failed++; console.log(out.trim().split('\n').slice(-30).join('\n')); }
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${path.basename(s).padEnd(16)} ${last}`);
}
console.log(failed ? `${failed} suite(s) failed` : 'all suites passed');
process.exit(failed ? 1 : 0);
