/* Loads the engine files in build order into Node, for tests and probes. */
global.window = global;
const path = require('path'), fs = require('fs');
const SRC = path.join(__dirname, '..', 'src');
const ORDER = ['ps-core', 'ps-cmdlets', 'ps-modules', 'ps-support', 'ps-help', 'ps-domain', 'az-engine', 'az-cli', 'az-views', 'az-cmds', 'az-ps', 'az-env', 'az-lab', 'az-scen-identity', 'az-scen-storage', 'az-scen-compute', 'az-scen-network', 'az-scen-monitor', 'ps-tasks', 'practice', 'az-exam', 'az-modules', 'ir-engine', 'ir-cases'];
for (const f of ORDER) { const p = path.join(SRC, f + '.js'); if (fs.existsSync(p)) require(p); }
const PSX = global.PSX;
function fresh(env) { env = env || PSX.buildEnv(); env.isAdmin = true; const I = new PSX.Interp(env); I.cwd = 'C:\\Users\\Administrator'; return { env, I }; }
function run(src, ctx) { ctx = ctx || fresh(); const r = ctx.I.run(src); const lines = PSX.render(r.display); return { r, ctx, lines, text: lines.map(l => (l.cls === 'err' ? 'E| ' : l.cls === 'warn' ? 'W| ' : l.cls === 'note' ? 'N| ' : '   ') + l.text).join('\n') }; }
module.exports = { PSX, fresh, run };
