/* Assembles the engine, topics, app and styles into one self-contained HTML.
   Produces two outputs:
     dist/winserver-academy.html     artifact form (no doctype/head skeleton; the Artifact tool adds it)
     dist/winserver-lab-offline.html standalone (full doctype, opens from disk with no network)
   Usage: node build.js */
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, 'src'), DIST = path.join(__dirname, 'dist');
fs.mkdirSync(DIST, { recursive: true });
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');

/* Load order matters: the PowerShell engine first, then the Azure engine (which plugs into it),
   then content (topics, missions, practice, Azure data), then the AZ-104 pages and the
   investigation room (both register themselves in window.WSA_EXT), and the UI shell last,
   which boots with them in place. */
const JS_ORDER = [
  'ps-core.js', 'ps-cmdlets.js', 'ps-modules.js', 'ps-support.js', 'ps-help.js', 'ps-domain.js', 'ps-console.js',
  'az-engine.js', 'az-cli.js', 'az-views.js', 'az-cmds.js', 'az-ps.js', 'az-env.js', 'az-lab.js',
  'topics-core.js', 'topics-mgmt-sec.js', 'topics-infra.js', 'topics-extra.js', 'topics-challenges.js', 'ps-tasks.js', 'practice.js',
  'az-modules.js', 'az-scen-identity.js', 'az-scen-storage.js', 'az-scen-compute.js', 'az-scen-network.js', 'az-scen-monitor.js', 'az-exam.js',
  'az-app.js', 'ir-engine.js', 'ir-cases.js', 'ir-app.js', 'app.js',
].filter(f => fs.existsSync(path.join(SRC, f)));
const css = ['styles.css', 'az-styles.css', 'ir-styles.css'].filter(f => fs.existsSync(path.join(SRC, f))).map(read).join('\n');
const js = JS_ORDER.map(f => `/* ===== ${f} ===== */\n` + read(f)).join('\n\n');

const TITLE = 'מעבדת Windows Server';
const DESC = 'אתר לימוד אינטראקטיבי בעברית לשרתי מיקרוסופט ול-Azure: 18 נושאים, שיעורי PowerShell, מסוף אימון, משימות, סימולטור תקלות, מעבדת Hyper-V, חדר חקירות לאירועי אבטחה, ומסלול AZ-104 עם Cloud Shell מדומה, מעבדות תקלות ומבחן תרגול.';
const bodyInner = read('_body.html');

const artifact = `<title>${TITLE}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>
${css}
</style>
${bodyInner}<script>
${js}
</script>
`;
fs.writeFileSync(path.join(DIST, 'winserver-academy.html'), artifact);

const offline = `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${TITLE}</title>
<meta name="description" content="${DESC}">
<style>
:root{color-scheme:light}
html,body{margin:0;height:100%}
img{max-width:100%}
[hidden]{display:none!important}
${css}
</style>
</head>
<body>
${bodyInner}<script>
${js}
</script>
</body>
</html>
`;
fs.writeFileSync(path.join(DIST, 'winserver-lab-offline.html'), offline);

const kb = f => (fs.statSync(path.join(DIST, f)).size / 1024).toFixed(0);
console.log('built (' + JS_ORDER.length + ' scripts):');
console.log('  dist/winserver-academy.html     ' + kb('winserver-academy.html') + ' KB');
console.log('  dist/winserver-lab-offline.html ' + kb('winserver-lab-offline.html') + ' KB');
