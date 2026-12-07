/* ir-app.js: the investigation room's pages. A hub with the five cases, and a case page:
   the alert, the evidence board, an event viewer, a PowerShell console on SOC01, account and file
   tools, findings, response, and the debrief. Registers itself in window.WSA_EXT before app.js boots.
   Progress is kept per viewer in localStorage (key wsa3-ir). */
(function (G) {
'use strict';
const IR = G.IR, PSX = G.PSX;
if (!IR || !IR.CASES || !IR.CASES.length || !PSX || !PSX.Console) return;
const EXT = G.WSA_EXT = G.WSA_EXT || {};
EXT.nav = EXT.nav || []; EXT.pages = EXT.pages || {}; EXT.icons = EXT.icons || {}; EXT.alias = EXT.alias || {};

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lc = s => String(s == null ? '' : s).toLowerCase();
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const stamp = t => { const d = new Date(t); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
let API = null;
const go = id => API && API.go(id);
/* mixed Hebrew and technical text: every run without Hebrew letters (commands, paths, names,
   addresses) is isolated as one left-to-right unit, so "net view \\FS01" or "0xC0000064" keep their order */
const HEB = /[\u0590-\u05FF]/;
function bidi(s) {
  return String(s == null ? '' : s).replace(/[^\u0590-\u05FF]+/g, run => {
    let a = run.search(/[A-Za-z0-9\\/"'{%$]/); if (a < 0 || !/[A-Za-z0-9]/.test(run)) return esc(run);
    let b = run.length; while (b > a && !/[A-Za-z0-9\\/"'}%$\])]/.test(run[b - 1])) b--;
    if (run[b - 1] === ')' && run.slice(a, b).split('(').length < run.slice(a, b).split(')').length) b--;
    /* a quote that opens or closes Hebrew text stays outside the isolate */
    for (const q of ['"', "'"]) while ((run.slice(a, b).split(q).length - 1) % 2) { if (run[b - 1] === q) b--; else if (run[a] === q) a++; else break; }
    while (a < b && /\s/.test(run[b - 1])) b--;
    if (a >= b || !/[A-Za-z0-9]/.test(run.slice(a, b))) return esc(run);
    return esc(run.slice(0, a)) + '<bdi>' + esc(run.slice(a, b)) + '</bdi>' + esc(run.slice(b));
  });
}
const ic = name => (API ? API.iconSvg(name) : '');
const SIM_NOTE = '<div class="ir-sim" role="note"><b>סימולציה לימודית.</b> היומנים, השרתים והתוקף מדומים בתוך הדפדפן. שום פעולה כאן לא נוגעת ברשת או במערכת אמיתית.</div>';
const LANES = new Map(IR.TACTICS.map(t => [t[0], { he: t[1], ta: t[2] }]));
const GRADE = { required: ['נדרש', 'ok'], good: ['מומלץ', 'ok'], neutral: ['ניטרלי', 'muted'], harmful: ['מזיק', 'bad'] };
const GROUPS = [['ps', 'PowerShell ב-SOC01', 'הפקודות נכנסות למסוף ורצות על ה-AD המדומה. מה שתשנו יירשם ביומן של DC01.'], ['ad', 'Active Directory (ממשק)', ''], ['edr', 'EDR', 'בידוד, הסגר ופעולות מרחוק בתחנות ובשרתים.'], ['net', 'רשת וחומת אש', ''], ['comm', 'תקשורת ותיעוד', '']];

/* ======================================================================== persistence */
const KEY = 'wsa3-ir';
const blank = () => ({ v: 1, runs: {}, best: {}, hist: [] });
let S = blank();
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.v === 1) S = Object.assign(blank(), s); } catch (e) { /* private window: start fresh */ }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage unavailable */ } }
const best = id => S.best[id] || null;
const solvedN = () => IR.CASES.filter(c => best(c.id) && best(c.id).stars >= 1).length;
const starsN = () => IR.CASES.reduce((a, c) => a + (best(c.id) ? best(c.id).stars : 0), 0);
const RANKS = [[0, 'SOC Tier 1 · מתלמד/ת'], [3, 'SOC Tier 1'], [6, 'SOC Tier 2'], [10, 'SOC Tier 3'], [14, 'IR Lead']];
const rank = () => { const n = starsN(); return RANKS.filter(r => n >= r[0]).pop()[1]; };

/* ======================================================================== the active run */
let run = null, term = null, ui = null;
const freshUi = () => ({ tab: 'viewer', f: { host: '', log: '', ids: '', text: '', range: 'all', from: '', to: '', group: '', match: null }, sel: null, file: null, fileQ: '', acct: '', acctShown: null, adView: null, confirm: null, hintOpen: {}, flash: [], back: null });
function loadRun(c) {
  if (run && run.c === c) return run;
  run = null; term = null; ui = freshUi();
  const st = S.runs[c.id];
  if (st) { try { run = new IR.Run(c, st); } catch (e) { console.error(e); delete S.runs[c.id]; save(); run = null; } }
  return run;
}
function newRun(c) { run = new IR.Run(c); term = null; ui = freshUi(); persist(); return run; }
function persist() { if (!run) return; S.runs[run.c.id] = run.toJSON(); save(); }

/* ======================================================================== shared bits */
const crumbs = list => `<nav class="az-crumbs" aria-label="מיקום">${list.map((c, i) => i < list.length - 1 && c[1] ? `<button class="linkbtn" data-go="${c[1]}">${esc(c[0])}</button>` : `<span>${esc(c[0])}</span>`).join('<span class="az-sep" aria-hidden="true">‹</span>')}</nav>`;
const chip = (text, kind) => `<span class="az-chip${kind ? ' az-chip-' + kind : ''}">${text}</span>`;
const starStr = n => '<span class="ir-stars" aria-label="' + n + ' מתוך 3 כוכבים">' + [0, 1, 2].map(i => `<span class="${i < n ? 'on' : ''}">★</span>`).join('') + '</span>';
function wireGo(root) { root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go)); }
const caseNo = c => 'תיק ' + pad(c.n);
const lanesOf = c => [...new Set(c.clues.map(k => k.lane))].sort((a, b) => IR.TACTICS.findIndex(t => t[0] === a) - IR.TACTICS.findIndex(t => t[0] === b));
const clueText = (k, r) => typeof k.text === 'function' ? k.text(r.v) : k.text;

/* ======================================================================== hub */
function renderHub(main) {
  const n = IR.CASES.length;
  const next = IR.CASES.find(c => !best(c.id)) || IR.CASES[0];
  main.innerHTML = `
  ${crumbs([['בית', 'home'], ['חדר חקירות']])}
  <header class="ir-hero">
    <div class="ir-hero-eyebrow">אבטחת מידע · Incident Response</div>
    <h1>חדר חקירות</h1>
    <p class="ir-lead">${n} אירועי אבטחה ברשת <bdi>corp.local</bdi>. בכל תיק מחכים יומני אירועים של כמה ימים: אלפי שורות של עבודה רגילה, ובתוכן העקבות של מה שקרה באמת. חוקרים במציג האירועים או ב-PowerShell, כותבים ממצאים, מגיבים, ורואים אם התוקף חוזר.</p>
    <div class="ir-hero-stats">
      <div class="ir-stat"><span class="ir-stat-n">${solvedN()}/${n}</span><span class="ir-stat-l">תיקים נפתרו</span></div>
      <div class="ir-stat"><span class="ir-stat-n">${starsN()}/${n * 3}</span><span class="ir-stat-l">כוכבים</span></div>
      <div class="ir-stat"><span class="ir-stat-n ir-rank">${esc(rank())}</span><span class="ir-stat-l">דרגה</span></div>
    </div>
    <div class="ir-hero-cta"><button class="btn" data-go="ir-${next.id}">${best(next.id) || S.runs[next.id] ? 'המשך' : 'התחילו'}: ${esc(next.title)}</button></div>
  </header>
  ${SIM_NOTE}
  <section class="ir-cases" aria-label="התיקים">
    ${IR.CASES.map(c => { const b = best(c.id), st = S.runs[c.id], live = st && st.phase !== 'done'; return `<article class="ir-card${b ? ' is-done' : ''}" data-level="${c.level}">
      <div class="ir-card-top"><span class="ir-card-no">${caseNo(c)}</span>${chip(esc(c.levelLabel), c.level >= 3 ? 'bad' : c.level === 2 ? 'warn' : 'ok')}<span class="ir-fine">כ-${c.minutes} דק׳</span>${c.urgent ? chip('נגד השעון', 'bad') : ''}${c.tutorial ? chip('מודרך', 'muted') : ''}</div>
      <h2>${esc(c.title)}</h2>
      <p>${bidi(c.sub)}</p>
      <div class="ir-card-foot">${b ? `${starStr(b.stars)}<span class="ir-fine">הכי טוב: ${b.score}</span>` : live ? '<span class="ir-fine">חקירה פתוחה</span>' : '<span class="ir-fine">עוד לא נפתח</span>'}<span class="ir-spacer"></span><button class="btn sm${b ? ' ghost' : ''}" data-go="ir-${c.id}">${live ? 'המשך חקירה' : b ? 'לתיק' : 'פתיחת התיק'}</button></div>
    </article>`; }).join('')}
  </section>
  <details class="ir-how">
    <summary><h2>איך זה עובד</h2></summary>
    <ol class="ir-steps">
      <li><b>קוראים את ההתראה.</b> כל תיק מתחיל בהודעה: התראה, טלפון מה-Helpdesk, מייל מהלילה.</li>
      <li><b>חוקרים.</b> מציג האירועים מסנן ומקבץ, ומסוף PowerShell ב-SOC01 מריץ <bdi>Get-WinEvent</bdi> אמיתי. ראיה נחשבת "נמצאה" כשהאירועים שלה מופיעים בתוצאה ממוקדת: עד 60 שורות, קבוצה, או אירוע שפתחתם.</li>
      <li><b>כותבים ממצאים.</b> אחרי שתי ראיות נפתח טופס הממצאים: מה קרה, מאיפה, ואיך.</li>
      <li><b>מגיבים.</b> PowerShell, EDR, חומת אש ותקשורת. חלק מהפעולות עוזרות, חלק מזיקות. כשמסיימים, התוקף מנסה לחזור דרך מה שנשאר פתוח.</li>
      <li><b>סיכום.</b> ציון, כוכבים, מה באמת קרה ומה לוקחים מזה. כל חקירה חוזרת מייצרת נתונים חדשים.</li>
    </ol>
    <p class="ir-fine">השעון: כל פקודה או חיפוש לוקחים דקה בזמן הסימולציה, ופעולת תגובה כמה דקות. בתיק 4 יש מועד אחרון.</p>
  </details>`;
  wireGo(main);
}

/* ======================================================================== case page */
function renderCase(main, c) {
  loadRun(c);
  main.dataset.wide = '1';
  if (!run) { renderIntro(main, c); return; }
  if (run.phase === 'done') { renderDebrief(main, c); return; }
  const b = c.brief(run.v);
  main.innerHTML = `
  ${crumbs([['חדר חקירות', 'ir'], [caseNo(c) + ' · ' + c.title]])}
  <header class="ir-head">
    <div class="ir-head-t"><div class="ir-head-no">${caseNo(c)}</div><h1>${esc(c.title)}</h1><div class="ir-chips">${chip(esc(c.levelLabel))}${run.round > 1 ? chip('סבב 2', 'bad') : ''}</div></div>
    <div class="ir-clock" id="irClock"></div>
  </header>
  ${SIM_NOTE}
  <ol class="ir-phases" id="irPhases"></ol>
  <div class="ir-grid">
    <div class="ir-main">
      <section class="ir-alert" aria-label="ההתראה">
        <div class="ir-alert-from"><span class="ir-dot" aria-hidden="true"></span><b>${esc(b.from)}</b><span class="ir-fine">${esc(b.channel)}</span></div>
        ${b.text.map(p => `<p>${bidi(p)}</p>`).join('')}
        <dl class="ir-alert-box"><div><dt>כלל</dt><dd><bdi>${esc(b.alert.rule)}</bdi></dd></div><div><dt>חומרה</dt><dd>${esc(b.alert.severity)}</dd></div><div><dt>מחשב</dt><dd><bdi>${esc(b.alert.host)}</bdi></dd></div><div><dt>שעה</dt><dd>${esc(b.alert.time)}</dd></div>${b.alert.details.map(d => `<div><dt>${esc(d[0])}</dt><dd>${bidi(d[1])}</dd></div>`).join('')}</dl>
      </section>
      <div id="irBack"></div>
      <div class="ir-tabs" role="tablist" aria-label="כלי החקירה" id="irTabs"></div>
      <section class="ir-pane" id="irPane" role="tabpanel"></section>
      <div class="ir-termwrap" id="irTermWrap" hidden><div id="irTerm"></div></div>
    </div>
    <aside class="ir-side" aria-label="לוח הראיות">
      <section class="ir-card ir-board" id="irBoard"></section>
      <section class="ir-card ir-journal" id="irJournal"></section>
      <details class="ir-card ir-envcard"><summary><h3>על הסביבה</h3></summary><dl>${c.env(run.v).map(e => `<div><dt>${esc(e[0])}</dt><dd>${bidi(e[1])}</dd></div>`).join('')}</dl></details>
      ${cheatSheet()}
    </aside>
  </div>
  <div class="ir-toasts" id="irToasts" aria-live="polite"></div>`;
  wireGo(main);
  ensureTerm(c);
  main.querySelector('#irTerm').appendChild(term.root);
  term.opts.scrollContainer = term.out;
  refreshAll();
}
function renderIntro(main, c) {
  const b = best(c.id);
  main.innerHTML = `
  ${crumbs([['חדר חקירות', 'ir'], [caseNo(c) + ' · ' + c.title]])}
  <section class="ir-intro">
    <div class="ir-head-no">${caseNo(c)}</div>
    <h1>${esc(c.title)}</h1>
    <p class="ir-lead">${bidi(c.sub)}</p>
    <div class="ir-chips">${chip(esc(c.levelLabel))}${chip('כ-' + c.minutes + ' דק׳')}${c.urgent ? chip('נגד השעון: יש מועד אחרון', 'bad') : ''}${b ? chip('הכי טוב: ' + b.score) : ''}</div>
    ${c.tutorial ? '<p>תיק מודרך: הרמזים בחינם, והם מראים בדיוק איפה לחפש ואיזו פקודה מריצים. מתאים להתחלה.</p>' : ''}
    ${c.urgent ? '<p><b>שימו לב:</b> בתיק הזה אפשר להגיב כבר מהדקה הראשונה. הזמן בסימולציה רץ עם כל פעולה.</p>' : ''}
    <button class="btn" id="irStart">פתיחת התיק</button>
  </section>
  ${SIM_NOTE}`;
  wireGo(main);
  main.querySelector('#irStart').onclick = () => { newRun(c); renderCase(main, c); window.scrollTo(0, 0); };
}

/* ---------- the console on SOC01 ---------- */
const DESTRUCT = /(^|[|;]\s*)(Remove-ADUser|Remove-ADGroupMember|Disable-ADAccount|Set-ADAccountPassword|Remove-ADComputer|Disable-ADComputer)\b/i;
function ensureTerm(c) {
  if (term && term.irRun === run) return;
  term = new PSX.Console({
    makeEnv: () => run.env, cwd: 'C:\\IR',
    confirm: src => DESTRUCT.test(src) ? 'פעולת תגובה: הפקודה משנה את ה-AD המדומה, והשינוי יירשם ביומן של DC01.' : null,
    banner: () => `<span class="t-dim">SOC01 · CORP\\${IR.ANALYST.sam} · מסוף החקירה (סימולציה)</span>\n<span class="t-note" dir="rtl"><span class="t-note-badge">i</span> יומני השרתים שמעבירים אירועים: ‎ForwardedEvents‎. שרת אחר: ‎-ComputerName‎. קבצים שנאספו: ‎C:\\IR‎.</span>\n<span class="t-note" dir="rtl"><span class="t-note-badge">i</span> כל פקודה לוקחת דקה בשעון. תוצאה של עד 60 שורות נחשבת "נבדקה".</span>\n<span class="term-cmd t-cmd" data-cmd="Get-WinEvent -LogName ForwardedEvents -MaxEvents 20">Get-WinEvent -LogName ForwardedEvents -MaxEvents 20</span>\n<span class="term-cmd t-cmd" data-cmd="Get-ChildItem C:\\IR -Recurse">Get-ChildItem C:\\IR -Recurse</span>\n`,
    onRun: (src, res) => { if (!run || run.phase === 'done') return; run.cmds++; run.tick(1); run.syncAD(); const n = run.consoleOutput(res.display, src); afterWork(n); },
  });
  term.irRun = run;
}
function toConsole(cmd) {
  ui.tab = 'console'; refreshTabs();
  term.input.value = cmd; term.autosize(); term.focus({ preventScroll: true });
  const wrap = document.getElementById('irTermWrap'); if (wrap) wrap.scrollIntoView({ block: 'nearest' });
}

/* ---------- after any investigative step ---------- */
function afterWork(newly) {
  newly = newly || [];
  for (const k of newly) ui.flash.push(k);
  persist();
  refreshClock(); refreshBoard(); refreshJournal(); refreshPhases(); refreshTabs(false);
  if (ui.tab === 'response') renderPane();
  for (const key of newly) toast(run.clue(key));
}
function toast(k) {
  const box = document.getElementById('irToasts'); if (!box || !k) return;
  const el = document.createElement('div'); el.className = 'ir-toast'; el.innerHTML = `<b>ראיה חדשה</b><span>${esc(k.title)}</span>`;
  box.appendChild(el); while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 2600);
}
function refreshAll() { refreshClock(); refreshPhases(); refreshBoard(); refreshJournal(); refreshBack(); refreshTabs(); }

function refreshClock() {
  const el = document.getElementById('irClock'); if (!el) return;
  const left = run.minutesLeft(), dl = run.c.deadline;
  let html = `<div class="ir-clock-row"><span class="ir-clock-l">שעון הסימולציה</span><span class="ir-clock-v">${hm(run.simNow())}</span></div><div class="ir-fine">${run.minutes} דק׳ מתחילת החקירה · ${run.foundCount()}/${run.c.clues.length} ראיות</div>`;
  if (dl) {
    /* the deadline is known only once the scheduled task is found */
    const known = !dl.clue || run.found[dl.clue];
    const pct = Math.max(0, Math.min(100, Math.round(100 * (left == null ? 0 : left) / dl.minutes)));
    html += run.impact ? `<div class="ir-deadline ${run.impact.prevented ? 'is-ok' : 'is-bad'}">${esc(run.impact.prevented ? dl.savedShort : dl.impactShort)}</div>`
      : known ? `<div class="ir-deadline${left <= 10 ? ' is-bad' : left <= 20 ? ' is-warn' : ''}"><span>${esc(dl.label)} · נותרו ${left} דק׳</span><span class="ir-bar"><i style="width:${pct}%"></i></span></div>`
      : `<div class="ir-deadline is-warn"><span>${esc(dl.unknown)}</span></div>`;
  }
  el.innerHTML = html;
}
function refreshPhases() {
  const el = document.getElementById('irPhases'); if (!el) return;
  const st = [['חקירה', true, run.phase === 'investigate'], ['ממצאים', !!run.findings, run.phase === 'investigate' && run.findingsUnlocked()], ['תגובה', run.phase === 'done', run.respondOpen()], ['סיכום', run.phase === 'done', false]];
  el.innerHTML = st.map(([l, done, cur], i) => `<li class="${done && i ? 'is-done' : ''}${cur ? ' is-cur' : ''}"><span>${i + 1}</span>${l}</li>`).join('');
}
function refreshBack() {
  const el = document.getElementById('irBack'); if (!el) return;
  const backs = run.log.filter(l => l.kind === 'back' || l.kind === 'impact');
  el.innerHTML = backs.length ? backs.map(l => `<div class="ir-back" role="alert"><b>${esc(l.title || (l.kind === 'impact' ? 'השפעה' : 'התוקף חזר'))}</b><p>${bidi(l.text)}</p>${l.kind === 'back' ? '<p class="ir-fine">היומנים כבר מכילים את מה שקרה. חקרו, השלימו את התגובה וסיימו שוב.</p>' : ''}</div>`).join('') : '';
}

/* ---------- the board ---------- */
function refreshBoard() {
  const el = document.getElementById('irBoard'); if (!el) return;
  const c = run.c, found = run.foundCount();
  el.innerHTML = `<div class="ir-board-h"><h3>לוח הראיות</h3><span class="ir-fine">${found}/${c.clues.length}</span></div>
    <div class="ir-meter" aria-hidden="true"><i style="width:${Math.round(100 * found / c.clues.length)}%"></i></div>
    ${lanesOf(c).map(lane => { const L = LANES.get(lane) || { he: lane, ta: '' }; return `<div class="ir-lane"><div class="ir-lane-h">${esc(L.he)}${L.ta ? ` <bdi class="ir-ta">${L.ta}</bdi>` : ''}</div>${c.clues.filter(k => k.lane === lane).map(k => clueCard(k)).join('')}</div>`; }).join('')}
    <p class="ir-fine">${c.freeHints ? 'רמזים בתיק הזה בחינם.' : 'רמז עולה 3 נקודות, הפקודה המלאה עוד 5.'}</p>`;
  el.querySelectorAll('[data-hint]').forEach(b => b.onclick = () => { const key = b.dataset.hint; run.hint(key); ui.hintOpen[key] = true; persist(); refreshBoard(); });
  el.querySelectorAll('[data-hintcmd]').forEach(b => b.onclick = () => toConsole(b.dataset.hintcmd));
  ui.flash = [];
}
function clueCard(k) {
  const f = run.found[k.key];
  if (f) return `<div class="ir-clue is-found${ui.flash.includes(k.key) ? ' is-new' : ''}"><div class="ir-clue-t">${esc(k.title)}${k.mitre ? ` <bdi class="ir-ta">${k.mitre[0]}</bdi>` : ''}</div><p>${bidi(clueText(k, run))}</p><div class="ir-fine">${f.via === 'alert' ? 'מההתראה' : 'נמצא ב-' + hm(run.alertTime + (3 + f.m) * 6e4) + (f.via === 'console' ? ' · PowerShell' : ' · מציג')}</div></div>`;
  const lv = run.hints[k.key] || 0;
  const seen = (run.seen[k.key] || []).length;
  return `<div class="ir-clue"><div class="ir-clue-t">?${k.need > 1 && seen ? ` <span class="ir-fine">(${seen}/${k.need} אירועים נראו)</span>` : ''}</div>
    ${lv >= 1 ? `<p class="ir-hint">${bidi(k.hint1)}</p>` : ''}
    ${lv >= 2 ? `<pre class="ir-code" dir="ltr">${esc(k.hint2)}</pre><button class="btn sm ghost" data-hintcmd="${esc(k.hint2)}">הכנסה למסוף</button>` : ''}
    ${k.hint1 && lv < 2 ? `<button class="linkbtn ir-hintbtn" data-hint="${k.key}">${lv ? 'הפקודה המלאה' : 'רמז'}${run.c.freeHints ? '' : lv ? ' (−5)' : ' (−3)'}</button>` : ''}</div>`;
}
function refreshJournal() {
  const el = document.getElementById('irJournal'); if (!el) return;
  const items = run.log.slice().reverse();
  el.innerHTML = `<h3>יומן החקירה</h3>${items.length ? `<ol class="ir-log">${items.map(l => `<li class="ir-log-${l.kind}"><span class="ir-log-t">${hm(run.alertTime + (3 + l.m) * 6e4)}</span><span>${bidi(l.text)}</span></li>`).join('')}</ol>` : '<p class="ir-fine">פעולות התגובה, תשובות מאנשים ואירועים חשובים יופיעו כאן.</p>'}`;
}

/* ---------- tabs ---------- */
const TABS = [['viewer', 'מציג אירועים'], ['console', 'PowerShell'], ['ad', 'חשבונות וקבצים'], ['findings', 'ממצאים'], ['response', 'תגובה']];
function refreshTabs(renderBody) {
  const el = document.getElementById('irTabs'); if (!el) return;
  const lockF = !run.findingsUnlocked() && !run.findings, lockR = !run.respondOpen();
  el.innerHTML = TABS.map(([id, label]) => { const locked = (id === 'findings' && lockF) || (id === 'response' && lockR); const badge = id === 'findings' && !lockF && !run.findings ? '<span class="ir-tab-dot" aria-label="פתוח"></span>' : ''; return `<button role="tab" id="irTab-${id}" aria-selected="${ui.tab === id}" aria-controls="irPane" data-tab="${id}"${locked ? ' class="is-locked"' : ''}>${label}${locked ? ' <span aria-hidden="true">🔒</span>' : badge}</button>`; }).join('');
  el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { ui.tab = b.dataset.tab; refreshTabs(); });
  const wrap = document.getElementById('irTermWrap'), pane = document.getElementById('irPane');
  wrap.hidden = ui.tab !== 'console'; pane.hidden = ui.tab === 'console';
  pane.setAttribute('aria-labelledby', 'irTab-' + ui.tab);
  if (ui.tab === 'console') { setTimeout(() => term && term.focus({ preventScroll: true }), 0); return; }
  if (renderBody !== false) renderPane();
}
function renderPane() {
  const pane = document.getElementById('irPane'); if (!pane) return;
  if (ui.tab === 'viewer') renderViewer(pane);
  else if (ui.tab === 'ad') renderAD(pane);
  else if (ui.tab === 'findings') renderFindings(pane);
  else if (ui.tab === 'response') renderResponse(pane);
}

/* ---------- the event viewer ---------- */
const LOGS = [['', 'כל היומנים'], ['Security', 'Security'], ['System', 'System'], ['Microsoft-Windows-PowerShell/Operational', 'PowerShell/Operational'], ['IIS', 'IIS (קבצים שנאספו)']];
const GROUPBY = [['', 'בלי קיבוץ'], ['machine', 'מחשב'], ['id', 'Event ID'], ['TargetUserName', 'TargetUserName'], ['SubjectUserName', 'SubjectUserName'], ['IpAddress', 'IpAddress'], ['WorkstationName', 'WorkstationName'], ['LogonType', 'LogonType'], ['ServiceName', 'ServiceName'], ['TicketEncryptionType', 'TicketEncryptionType'], ['SubStatus', 'SubStatus'], ['c-ip', 'IIS: c-ip'], ['hour', 'שעה']];
const RANGES = [['all', 'כל הזמן'], ['hour', 'השעה האחרונה'], ['midnight', 'מאז חצות'], ['day', '24 השעות האחרונות'], ['custom', 'טווח מותאם']];
const toLocalInput = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function rangeOf(f) {
  const now = run.simNow();
  if (f.range === 'hour') return { from: now - 36e5 }; if (f.range === 'day') return { from: now - 864e5 };
  if (f.range === 'midnight') { const d = new Date(now); d.setHours(0, 0, 0, 0); return { from: d.getTime() }; }
  if (f.range === 'custom') return { from: f.from ? new Date(f.from).getTime() : null, to: f.to ? new Date(f.to).getTime() + 59999 : null };
  return {};
}
function viewerResult() {
  const f = ui.f, r = rangeOf(f);
  let list = run.query({ host: f.host, log: f.log, ids: f.ids, text: f.text, from: r.from, to: r.to });
  if (f.match) list = list.filter(e => IR.Run.groupKey(e, f.match.field) === f.match.value);
  return list;
}
function renderViewer(pane) {
  const f = ui.f;
  const hosts = [...new Set(run.visible().map(e => e.machine))].sort();
  pane.innerHTML = `
  <form class="ir-filters" id="irFilt" autocomplete="off">
    <label><span>מחשב</span><select name="host"><option value="">כל המחשבים</option>${hosts.map(h => `<option value="${esc(h)}"${f.host === h ? ' selected' : ''}>${esc(h)}${IR.HOSTS[h] ? IR.HOSTS[h].fwd ? '' : ' (נאסף ישירות)' : ' (תחנה, נאסף ישירות)'}</option>`).join('')}</select></label>
    <label><span>יומן</span><select name="log">${LOGS.map(l => `<option value="${esc(l[0])}"${f.log === l[0] ? ' selected' : ''}>${esc(l[1])}</option>`).join('')}</select></label>
    <label><span>Event ID</span><input name="ids" value="${esc(f.ids)}" placeholder="4624,4625" inputmode="numeric" dir="ltr"></label>
    <label class="ir-f-wide"><span>טקסט</span><input name="text" value="${esc(f.text)}" placeholder="שם משתמש, כתובת, פקודה..." dir="auto"></label>
    <label><span>זמן</span><select name="range">${RANGES.map(r => `<option value="${r[0]}"${f.range === r[0] ? ' selected' : ''}>${r[1]}</option>`).join('')}</select></label>
    ${f.range === 'custom' ? `<label><span>מ-</span><input type="datetime-local" name="from" value="${esc(f.from)}"></label><label><span>עד</span><input type="datetime-local" name="to" value="${esc(f.to)}"></label>` : ''}
    <label><span>קיבוץ לפי</span><select name="group">${GROUPBY.map(g => `<option value="${g[0]}"${f.group === g[0] ? ' selected' : ''}>${esc(g[1])}</option>`).join('')}</select></label>
    <div class="ir-f-btns"><button class="btn sm" type="submit">חיפוש</button><button class="btn sm ghost" type="button" id="irFiltClear">ניקוי</button></div>
  </form>
  ${f.match ? `<div class="ir-matchchip">סינון: <bdi>${esc(f.match.field === 'machine' ? 'מחשב' : f.match.field)} = ${esc(f.match.value)}</bdi> <button class="linkbtn" id="irMatchX" aria-label="הסרת הסינון">✕</button></div>` : ''}
  <div id="irRes"></div>
  <div id="irDetail"></div>`;
  const form = pane.querySelector('#irFilt');
  form.onsubmit = e => { e.preventDefault(); readFilters(form); query(true); };
  form.querySelector('[name=range]').onchange = () => { readFilters(form); renderViewer(pane); };
  pane.querySelector('#irFiltClear').onclick = () => { ui.f = freshUi().f; ui.sel = null; renderViewer(pane); };
  const mx = pane.querySelector('#irMatchX'); if (mx) mx.onclick = () => { ui.f.match = null; query(true); renderViewer(pane); };
  query(false);
}
function readFilters(form) {
  const fd = new FormData(form), f = ui.f;
  for (const k of ['host', 'log', 'ids', 'text', 'range', 'group']) f[k] = String(fd.get(k) || '');
  if (f.range === 'custom') { f.from = String(fd.get('from') || '') || toLocalInput(run.simNow() - 6 * 36e5); f.to = String(fd.get('to') || ''); }
}
/* counted: a search costs a minute and can find clues; just re-showing the list does not */
function query(counted) {
  const res = document.getElementById('irRes'); if (!res) return;
  const list = viewerResult(), f = ui.f;
  let newly = [];
  if (f.group) {
    const groups = run.group(list, f.group);
    if (counted) { run.queries++; run.tick(1); newly = run.viewerGroups(groups); }
    res.innerHTML = `<div class="ir-res-h"><b>${list.length.toLocaleString('he-IL')} אירועים</b> ב-${groups.length} קבוצות${groups.length > IR.FOCUS ? ` <span class="ir-fine">· יותר מ-${IR.FOCUS} קבוצות: צמצמו כדי שייחשבו "נבדקו"</span>` : ''}</div>
      <div class="table-wrap"><table class="ir-table ir-groups"><thead><tr><th>${esc((GROUPBY.find(g => g[0] === f.group) || [0, f.group])[1])}</th><th>כמות</th><th>ראשון</th><th>אחרון</th></tr></thead><tbody>${groups.slice(0, 300).map((g, i) => `<tr data-g="${i}" tabindex="0"><td dir="ltr" class="ir-mono">${esc(g.name)}</td><td class="num">${g.count}</td><td class="ir-mono">${stamp(g.items[g.items.length - 1].time)}</td><td class="ir-mono">${stamp(g.items[0].time)}</td></tr>`).join('')}</tbody></table></div>`;
    res.querySelectorAll('[data-g]').forEach(tr => { const open = () => { const g = groups[+tr.dataset.g]; ui.f.match = { field: f.group, value: g.name }; ui.f.group = ''; renderViewer(document.getElementById('irPane')); query(true); }; tr.onclick = open; tr.onkeydown = e => { if (e.key === 'Enter') open(); }; });
  } else {
    if (counted) { run.queries++; run.tick(1); newly = run.viewerList(list); }
    const shown = list.slice(0, 300);
    res.innerHTML = `<div class="ir-res-h"><b>${list.length.toLocaleString('he-IL')} אירועים</b>${list.length > IR.FOCUS ? ` <span class="ir-fine">· יותר מ-${IR.FOCUS}: צמצמו כדי שהם ייחשבו "נבדקו", או פתחו אירוע</span>` : list.length ? ' <span class="ir-fine">· נבדקו</span>' : ''}${list.length > shown.length ? ` <span class="ir-fine">· מוצגים ${shown.length} האחרונים</span>` : ''}</div>
      ${shown.length ? `<div class="table-wrap"><table class="ir-table"><thead><tr><th>זמן</th><th>מחשב</th><th>ID</th><th>תיאור</th></tr></thead><tbody>${shown.map(e => `<tr data-rid="${e.rid}" tabindex="0" class="${e.kw === 'Audit Failure' ? 'is-fail' : ''}${ui.sel === e.rid ? ' is-sel' : ''}"><td class="ir-mono">${stamp(e.time)}</td><td class="ir-mono">${esc(e.machine)}</td><td class="num">${e.log === 'IIS' ? 'IIS' : e.id}</td><td class="ir-sum">${bidi(IR.summary(e))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="ir-empty">אין אירועים שמתאימים לסינון.</p>'}`;
    res.querySelectorAll('[data-rid]').forEach(tr => { const open = () => openEvent(+tr.dataset.rid); tr.onclick = open; tr.onkeydown = e => { if (e.key === 'Enter') open(); }; });
  }
  if (ui.sel) showEvent(run.events.find(e => e.rid === ui.sel));
  if (counted) afterWork(newly);
}
function openEvent(rid) {
  const e = run.events.find(x => x.rid === rid); if (!e) return;
  ui.sel = rid;
  document.querySelectorAll('.ir-table tr.is-sel').forEach(tr => tr.classList.remove('is-sel'));
  const tr = document.querySelector(`.ir-table tr[data-rid="${rid}"]`); if (tr) tr.classList.add('is-sel');
  const newly = run.viewerOpen(e);
  showEvent(e, true);
  if (newly.length) afterWork(newly); else persist();
}
function showEvent(e, scroll) {
  const box = document.getElementById('irDetail'); if (!box) return;
  if (!e) { box.innerHTML = ''; return; }
  const keys = IR.KEYFIELDS[e.id] || [];
  const names = e.names || Object.keys(e.data || {});
  box.innerHTML = `<article class="ir-ev" aria-label="פרטי האירוע">
    <div class="ir-ev-h"><b class="ir-ev-id">${e.log === 'IIS' ? 'IIS' : e.id}</b><span>${esc(e.log === 'IIS' ? 'שורה ביומן IIS' : String(e.message).split('\n')[0])}</span><button class="linkbtn" id="irEvX" aria-label="סגירה">✕</button></div>
    <div class="ir-ev-meta"><span>${esc(e.machine)}</span><span class="ir-mono">${stamp(e.time)}</span><span>${esc(e.log)}</span>${e.kw ? `<span>${esc(e.kw)}</span>` : ''}${e.log !== 'IIS' ? `<span>RecordId <bdi>${e.rid}</bdi></span>` : ''}</div>
    <p class="ir-ev-sum">${bidi(IR.summary(e))}</p>
    <div class="table-wrap"><table class="ir-fields"><thead><tr><th>${e.log === 'IIS' ? '' : '<span class="ir-th-long">Properties</span>[#]'}</th><th>שדה</th><th>ערך</th></tr></thead><tbody>${names.map((n, i) => `<tr class="${keys.includes(n) ? 'is-key' : ''}"><td class="num">${e.log === 'IIS' ? '' : i}</td><td class="ir-mono" dir="ltr">${esc(n)}</td><td class="ir-mono ir-val" dir="ltr">${esc(e.data[n])}</td></tr>`).join('')}</tbody></table></div>
    ${e.log === 'IIS' ? `<pre class="ir-code" dir="ltr">${esc(e.line)}</pre><p class="ir-fine">יומני IIS נכתבים בשעון UTC. השעה בטבלה כבר מתורגמת לשעון המקומי.</p>` : `<details><summary>ההודעה המלאה</summary><pre class="ir-code" dir="ltr">${esc(e.message)}</pre></details>`}
  </article>`;
  box.querySelector('#irEvX').onclick = () => { ui.sel = null; box.innerHTML = ''; document.querySelectorAll('.ir-table tr.is-sel').forEach(tr => tr.classList.remove('is-sel')); };
  if (scroll) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ---------- accounts and files ---------- */
function irFiles() { return Object.keys(run.env.fs).filter(k => /^C:\\IR\\/i.test(k) && !run.env.fs[k].dir).sort(); }
function renderAD(pane) {
  const users = run.env.users.map(u => u.sam).sort((a, b) => lc(a) < lc(b) ? -1 : 1);
  const files = irFiles();
  pane.innerHTML = `
  <div class="ir-adgrid">
    <section class="ir-subcard">
      <h3>חשבון ב-AD</h3>
      <form class="ir-acctform" id="irAcct" autocomplete="off"><input name="sam" list="irUsers" value="${esc(ui.acct)}" placeholder="שם משתמש (SamAccountName)" dir="ltr" aria-label="שם משתמש"><datalist id="irUsers">${users.map(u => `<option value="${esc(u)}">`).join('')}</datalist><button class="btn sm" type="submit">הצגה</button></form>
      <div class="ir-quick"><button class="btn sm ghost" data-grp="Domain Admins">חברי Domain Admins</button><button class="btn sm ghost" id="irPolicy">מדיניות סיסמאות ונעילה</button></div>
      <div id="irAcctOut"></div>
    </section>
    <section class="ir-subcard">
      <h3>קבצים שנאספו</h3>
      ${files.length ? `<ul class="ir-files">${files.map(p => `<li><button class="linkbtn${ui.file === p ? ' is-cur' : ''}" data-file="${esc(p)}" dir="ltr">${esc(p.replace(/^C:\\IR\\/i, ''))}</button><span class="ir-fine">${Math.max(1, Math.round((run.env.fs[p].content || '').length / 1024))} KB</span></li>`).join('')}</ul>` : '<p class="ir-fine">אין קבצים.</p>'}
      <div id="irFileOut"></div>
    </section>
  </div>`;
  const form = pane.querySelector('#irAcct');
  form.onsubmit = e => { e.preventDefault(); const sam = String(new FormData(form).get('sam') || '').trim(); if (!sam) return; ui.acct = sam; ui.adView = { kind: 'acct', sam }; run.tick(1); afterWork(run.viewerAccount(sam)); showAD(); };
  pane.querySelectorAll('[data-grp]').forEach(b => b.onclick = () => { ui.adView = { kind: 'group', name: b.dataset.grp }; run.tick(1); afterWork(run.viewerGroup(b.dataset.grp)); showAD(); });
  pane.querySelector('#irPolicy').onclick = () => { ui.adView = { kind: 'policy' }; run.tick(1); afterWork(run.viewerPolicy()); showAD(); };
  pane.querySelectorAll('[data-file]').forEach(b => b.onclick = () => { ui.file = b.dataset.file; ui.fileQ = ''; run.tick(1); const lines = fileLines(); afterWork(run.viewerFile(lines)); renderAD(pane); });
  showAD(); showFile();
}
const fmtD = d => d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}` : '—';
function showAD() {
  const out = document.getElementById('irAcctOut'); if (!out) return;
  const v = ui.adView; if (!v) { out.innerHTML = ''; return; }
  if (v.kind === 'policy') { const p = Object.assign({ threshold: 5, duration: 15, window: 15 }, run.env.policy || {}); out.innerHTML = `<dl class="ir-acct"><div><dt>LockoutThreshold</dt><dd>${p.threshold} ניסיונות</dd></div><div><dt>LockoutObservationWindow</dt><dd>${p.window} דק׳</dd></div><div><dt>LockoutDuration</dt><dd>${p.duration ? p.duration + ' דק׳' : '0: שחרור ידני בלבד'}</dd></div><div><dt>MinPasswordLength</dt><dd>12</dd></div><div><dt>MaxPasswordAge</dt><dd>90 יום</dd></div></dl><p class="ir-fine">ב-PowerShell: <bdi>Get-ADDefaultDomainPasswordPolicy</bdi></p>`; return; }
  if (v.kind === 'group') { const g = run.w.group(v.name); out.innerHTML = g ? `<h4 dir="ltr">${esc(g.name)}</h4><ul class="ir-members">${g.members.map(m => { const u = run.w.user(m); return `<li><button class="linkbtn" data-acct="${esc(m)}" dir="ltr">${esc(m)}</button>${u ? ` <span class="ir-fine">${esc(u.description || u.title || '')}</span>${u.enabled ? '' : ' ' + chip('מושבת', 'muted')}` : ''}</li>`; }).join('')}</ul><p class="ir-fine">ב-PowerShell: <bdi>Get-ADGroupMember '${esc(g.name)}'</bdi></p>` : '<p>אין קבוצה כזו.</p>'; out.querySelectorAll('[data-acct]').forEach(b => b.onclick = () => { ui.acct = b.dataset.acct; ui.adView = { kind: 'acct', sam: b.dataset.acct }; run.tick(1); afterWork(run.viewerAccount(b.dataset.acct)); renderAD(document.getElementById('irPane')); }); return; }
  const u = run.w.user(v.sam);
  if (!u) { out.innerHTML = `<p class="ir-empty">לא נמצא חשבון בשם <bdi>${esc(v.sam)}</bdi>.</p>`; return; }
  const row = (k, val) => `<div><dt dir="ltr">${k}</dt><dd>${val}</dd></div>`;
  out.innerHTML = `<dl class="ir-acct">${row('SamAccountName', `<bdi>${esc(u.sam)}</bdi>`)}${row('Name', esc(u.display))}${row('Enabled', u.enabled ? 'True' : chip('False', 'bad'))}${row('LockedOut', u.locked ? chip('True', 'bad') : 'False')}${row('PasswordLastSet', fmtD(u.pwdLastSet))}${row('PasswordNeverExpires', u.pwdNeverExpires ? chip('True', 'warn') : 'False')}${row('LastLogonDate', fmtD(u.lastLogon))}${row('whenCreated', fmtD(u.created))}${row('Description', bidi(u.description || ''))}${row('servicePrincipalName', (u.spn || []).map(s => `<bdi>${esc(s)}</bdi>`).join('<br>') || '—')}${row('MemberOf', (u.memberOf || []).map(g => chip(esc(g), g === 'Domain Admins' ? 'bad' : '')).join(' ') || '—')}</dl><p class="ir-fine">ב-PowerShell: <bdi>Get-ADUser ${esc(u.sam)} -Properties *</bdi></p>`;
}
function fileLines() {
  if (!ui.file || !run.env.fs[ui.file]) return [];
  const all = String(run.env.fs[ui.file].content || '').replace(/\r?\n$/, '').split(/\r?\n/);
  const q = lc(ui.fileQ.trim());
  return q ? all.filter(l => lc(l).includes(q)) : all;
}
function showFile() {
  const out = document.getElementById('irFileOut'); if (!out || !ui.file) return;
  const lines = fileLines(), shown = lines.slice(0, 400);
  out.innerHTML = `<form class="ir-acctform" id="irFileQ" autocomplete="off"><input name="q" value="${esc(ui.fileQ)}" placeholder="חיפוש בקובץ" dir="ltr" aria-label="חיפוש בקובץ"><button class="btn sm" type="submit">סינון</button></form>
    <div class="ir-res-h"><b>${lines.length} שורות</b>${lines.length > IR.FOCUS ? ` <span class="ir-fine">· יותר מ-${IR.FOCUS}: סננו כדי שהשורות ייחשבו "נבדקו"</span>` : ' <span class="ir-fine">· נבדקו</span>'}${/\\u_ex\d+\.log$/i.test(ui.file) ? ' <span class="ir-fine">· שעון UTC</span>' : ''}</div>
    <pre class="ir-code ir-filebody" dir="ltr" tabindex="0">${shown.map(l => esc(l)).join('\n')}${lines.length > shown.length ? '\n…' : ''}</pre>`;
  const f = out.querySelector('#irFileQ');
  f.onsubmit = e => { e.preventDefault(); ui.fileQ = String(new FormData(f).get('q') || ''); run.tick(1); afterWork(run.viewerFile(fileLines())); showFile(); };
}

/* ---------- findings ---------- */
function renderFindings(pane) {
  if (!run.findingsUnlocked() && !run.findings) { pane.innerHTML = `<div class="ir-locked"><h3>הממצאים נפתחים אחרי שתי ראיות</h3><p>עד עכשיו מצאתם ${run.foundCount(true)}. המשיכו לחקור במציג האירועים או ב-PowerShell.</p></div>`; return; }
  const qs = run.questions(), F = run.findings, ans = ui.answers = ui.answers || {};
  pane.innerHTML = `<form class="ir-findings" id="irFind">
    <p class="ir-lead-s">${F ? `ענית נכון על ${F.right} מתוך ${F.total}.` : 'ענו לפי מה שמצאתם. אפשר לחזור לחקור לפני ההגשה. אחרי ההגשה נפתח שלב התגובה.'}</p>
    ${qs.map((q, qi) => { const a = F ? F.answers[q.id] : ans[q.id]; const ok = F ? F.result[q.id] : null; return `<fieldset class="ir-q${F ? (ok ? ' is-right' : ' is-wrong') : ''}"><legend><span class="ir-qn">${qi + 1}</span>${bidi(q.q)}${q.multi ? ' <span class="ir-fine">(אפשר יותר מתשובה אחת)</span>' : ''}</legend>
      ${q.opts.map((o, oi) => { const picked = q.multi ? Array.isArray(a) && a.includes(oi) : a === oi; const right = q.multi ? q.ans.includes(oi) : q.ans === oi; return `<label class="ir-opt${F && right ? ' is-ans' : ''}${F && picked && !right ? ' is-bad' : ''}"><input type="${q.multi ? 'checkbox' : 'radio'}" name="${q.id}" value="${oi}"${picked ? ' checked' : ''}${F ? ' disabled' : ''}><span>${bidi(o)}</span></label>`; }).join('')}
      ${F ? `<p class="ir-explain">${ok ? '<b>נכון.</b> ' : '<b>לא בדיוק.</b> '}${bidi(q.explain)}</p>` : ''}</fieldset>`; }).join('')}
    ${F ? `<button class="btn" type="button" id="irToResp">לשלב התגובה</button>` : `<button class="btn" type="submit" id="irFindGo" disabled>הגשת הממצאים</button> <span class="ir-fine" id="irFindLeft"></span>`}
  </form>`;
  const form = pane.querySelector('#irFind');
  if (F) { pane.querySelector('#irToResp').onclick = () => { ui.tab = 'response'; refreshTabs(); window.scrollTo({ top: document.getElementById('irTabs').offsetTop - 70, behavior: 'smooth' }); }; return; }
  const sync = () => { for (const q of qs) { const els = [...form.querySelectorAll(`[name="${q.id}"]`)]; ans[q.id] = q.multi ? els.filter(x => x.checked).map(x => +x.value) : (els.find(x => x.checked) ? +els.find(x => x.checked).value : undefined); } const left = qs.filter(q => q.multi ? !(ans[q.id] || []).length : ans[q.id] == null).length; form.querySelector('#irFindGo').disabled = left > 0; form.querySelector('#irFindLeft').textContent = left ? `נותרו ${left} שאלות` : ''; };
  form.onchange = sync; sync();
  form.onsubmit = e => { e.preventDefault(); sync(); run.submitFindings(ans); persist(); refreshAll(); renderFindings(pane); };
}

/* ---------- response ---------- */
function renderResponse(pane) {
  if (!run.respondOpen()) { pane.innerHTML = `<div class="ir-locked"><h3>התגובה נפתחת אחרי הגשת הממצאים</h3><p>קודם מבינים מה קרה, אחר כך פועלים. ${run.findingsUnlocked() ? 'טופס הממצאים כבר פתוח.' : ''}</p></div>`; return; }
  const acts = run.actionDefs();
  pane.innerHTML = `${run.c.urgent && !run.findings ? '<p class="ir-urgent"><b>מצב חירום:</b> אפשר לפעול עוד לפני הממצאים. כל פעולה לוקחת זמן.</p>' : ''}
  ${GROUPS.map(([g, title, note]) => { const list = acts.filter(a => a.group === g); if (!list.length) return ''; return `<section class="ir-actgroup"><h3>${esc(title)}</h3>${note ? `<p class="ir-fine">${esc(note)}</p>` : ''}<ul class="ir-acts">${list.map(a => actionItem(a)).join('')}</ul></section>`; }).join('')}
  <section class="ir-finish">
    <h3>סיום התגובה</h3>
    <p>כשאתם חושבים שהאירוע מטופל, סיימו. ${run.round === 1 ? 'אם השארתם משהו פתוח, התוקף ינסה לחזור דרכו.' : 'זה הסבב האחרון.'}${run.c.deadline && !run.impact ? ' הסיום מריץ את השעון קדימה, גם מעבר למועד שהתוקף תכנן.' : ''}</p>
    ${ui.confirm === '__finish' ? `<div class="ir-confirm"><span>לסיים את התגובה?</span><button class="btn sm" id="irFinishYes">כן, לסיים</button><button class="btn sm ghost" id="irFinishNo">עוד לא</button></div>` : `<button class="btn" id="irFinish">סיום התגובה</button>`}
  </section>`;
  pane.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { ui.confirm = b.dataset.act; renderResponse(pane); const y = pane.querySelector('[data-yes]'); if (y) y.focus(); });
  pane.querySelectorAll('[data-no]').forEach(b => b.onclick = () => { ui.confirm = null; renderResponse(pane); });
  pane.querySelectorAll('[data-yes]').forEach(b => b.onclick = () => { ui.confirm = null; run.doAction(b.dataset.yes); afterWork([]); refreshBack(); renderResponse(pane); });
  pane.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => toConsole(b.dataset.cmd));
  const fin = pane.querySelector('#irFinish'); if (fin) fin.onclick = () => { ui.confirm = '__finish'; renderResponse(pane); };
  const no = pane.querySelector('#irFinishNo'); if (no) no.onclick = () => { ui.confirm = null; renderResponse(pane); };
  const yes = pane.querySelector('#irFinishYes'); if (yes) yes.onclick = () => finish();
}
function actionItem(a) {
  if (a.cmd) {
    const done = run.actionDone(a);
    return `<li class="ir-act${done ? ' is-done' : ''}"><div class="ir-act-t">${bidi(a.label)}${done ? ' ' + chip('בוצע', 'ok') : ''}</div><pre class="ir-code" dir="ltr">${esc(a.cmd)}</pre><button class="btn sm ghost" data-cmd="${esc(a.cmd)}">הכנסה למסוף</button></li>`;
  }
  const rec = run.actions.find(x => x.id === a.id);
  if (rec) { const reply = a.reply ? (typeof a.reply === 'function' ? a.reply(run) : a.reply) : ''; return `<li class="ir-act is-done"><div class="ir-act-t">${bidi(a.label)} ${chip('בוצע ב-' + hm(run.alertTime + (3 + rec.m) * 6e4), 'ok')}</div>${reply ? `<p class="ir-reply">${bidi(reply)}</p>` : ''}</li>`; }
  if (ui.confirm === a.id) return `<li class="ir-act"><div class="ir-act-t">${bidi(a.label)}</div><div class="ir-confirm"><span>לבצע? בסימולציה זה לוקח כ-${a.cost || 2} דק׳.</span><button class="btn sm" data-yes="${a.id}">ביצוע</button><button class="btn sm ghost" data-no="1">ביטול</button></div></li>`;
  return `<li class="ir-act"><button class="ir-actbtn" data-act="${a.id}">${bidi(a.label)}</button></li>`;
}
function finish() {
  ui.confirm = null;
  const r = run.finishResponse();
  persist();
  if (!r.done) { ui.tab = 'viewer'; const main = document.getElementById('main'); renderCase(main, run.c); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  record(run);
  const main = document.getElementById('main'); renderDebrief(main, run.c); window.scrollTo(0, 0);
  if (API && API.refreshNav) API.refreshNav();
}
function record(r) {
  const res = r.result, b = S.best[r.c.id];
  if (!b || res.total > b.score) S.best[r.c.id] = { score: res.total, stars: res.stars, at: Date.now() };
  S.hist.push({ id: r.c.id, score: res.total, stars: res.stars, at: Date.now(), min: res.minutes });
  if (S.hist.length > 60) S.hist = S.hist.slice(-60);
  save();
}

/* ---------- debrief ---------- */
function renderDebrief(main, c) {
  const r = run.result || run.score(), d = c.debrief(run.v, run), acts = run.actionDefs();
  const next = IR.CASES[IR.CASES.indexOf(c) + 1];
  const row = (label, val, max, note) => `<tr><th>${label}</th><td class="num">${val}${max != null ? '/' + max : ''}</td><td class="ir-fine">${note || ''}</td></tr>`;
  const pen = (label, val) => val ? `<tr class="is-pen"><th>${label}</th><td class="num">−${val}</td><td></td></tr>` : '';
  const circ = 2 * Math.PI * 52, dash = circ * r.total / 100;
  main.innerHTML = `
  ${crumbs([['חדר חקירות', 'ir'], [caseNo(c) + ' · ' + c.title], ['סיכום']])}
  <section class="ir-result">
    <div class="ir-score">
      <svg viewBox="0 0 120 120" role="img" aria-label="ציון ${r.total} מתוך 100"><circle cx="60" cy="60" r="52" class="ir-ring-bg"/><circle cx="60" cy="60" r="52" class="ir-ring" stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 60 60)"/><text x="60" y="58" text-anchor="middle" class="ir-ring-n">${r.total}</text><text x="60" y="80" text-anchor="middle" class="ir-ring-l">מתוך 100</text></svg>
      <div class="ir-score-t"><div class="ir-head-no">${caseNo(c)} · סיכום</div><h1>${esc(c.title)}</h1>${starStr(r.stars)}<p class="ir-verdict">${bidi(d.verdict)}</p></div>
    </div>
    <div class="table-wrap"><table class="ir-break"><tbody>
      ${row('ראיות', r.evidence, 30, `${r.foundN}/${r.clueN} נמצאו`)}
      ${row('ממצאים', r.findings, 30, `${r.fRight}/${r.fTotal} נכונים`)}
      ${row('תגובה', r.response, 30, `${r.reqDone}/${r.reqN} פעולות נדרשות · ${r.goodDone}/${r.goodN} מומלצות`)}
      ${row('יעילות', r.efficiency, 10, `${r.minutes} דק׳ בסימולציה (יעד: ${r.par})`)}
      ${pen('רמזים', r.hintCost)}${pen('פעולות מזיקות', r.harm)}${pen(run.c.id === 'lockout' ? 'הבעיה חזרה' : 'התוקף חזר', r.back)}${pen('השפעה (הצפנה)', r.impact)}
    </tbody></table></div>
  </section>
  <section class="ir-db"><h2>מה באמת קרה</h2><ol class="ir-story">${d.story.map(s => `<li><span class="ir-when">${bidi(s[0])}</span><span>${bidi(s[1])}</span></li>`).join('')}</ol></section>
  <section class="ir-db"><h2>הראיות</h2><ul class="ir-dblist">${c.clues.map(k => { const f = run.found[k.key]; return `<li class="${f ? 'is-ok' : 'is-miss'}"><span class="ir-mark" aria-hidden="true">${f ? '✓' : '✗'}</span><div><b>${esc(k.title)}</b>${k.mitre ? ` <bdi class="ir-ta">${k.mitre[0]} ${esc(k.mitre[1])}</bdi>` : ''}<p>${bidi(clueText(k, run))}</p>${f ? '' : k.hint2 ? `<p class="ir-fine">איך מוצאים: <bdi class="ir-mono">${esc(k.hint2)}</bdi></p>` : ''}</div></li>`; }).join('')}</ul></section>
  <section class="ir-db"><h2>התגובה שלכם</h2><ul class="ir-dblist">${acts.filter(a => a.grade !== 'neutral' || run.actionDone(a)).map(a => { const done = run.actionDone(a), g = GRADE[a.grade]; const good = a.grade === 'harmful' ? !done : done; return `<li class="${good ? 'is-ok' : 'is-miss'}"><span class="ir-mark" aria-hidden="true">${good ? '✓' : '✗'}</span><div><b>${bidi(a.label)}</b> ${chip(g[0], g[1])} ${done ? chip('בוצע') : chip('לא בוצע', 'muted')}<p>${bidi(a.why)}</p></div></li>`; }).join('')}</ul>
    ${run.log.filter(l => l.kind === 'back').map(l => `<div class="ir-back"><b>${esc(l.title || 'התוקף חזר')}</b><p>${bidi(l.text)}</p></div>`).join('')}</section>
  <section class="ir-db"><h2>מה לוקחים מזה</h2><ul class="ir-lessons">${d.lessons.map(l => `<li>${bidi(l)}</li>`).join('')}</ul></section>
  ${d.mitre.length ? `<section class="ir-db"><h2>MITRE ATT&amp;CK</h2><div class="ir-mitre">${d.mitre.map(m => `<span class="ir-mitre-i"><bdi>${esc(m[0])}</bdi> ${esc(m[1])}</span>`).join('')}</div></section>` : ''}
  <div class="ir-db-btns"><button class="btn" id="irAgain">חקירה חוזרת (נתונים חדשים)</button>${next ? `<button class="btn ghost" data-go="ir-${next.id}">התיק הבא: ${esc(next.title)}</button>` : ''}<button class="btn ghost" data-go="ir">לחדר החקירות</button></div>`;
  wireGo(main);
  main.querySelector('#irAgain').onclick = () => { newRun(c); renderCase(main, c); window.scrollTo(0, 0); };
}

/* ---------- the quick reference ---------- */
function cheatSheet() {
  const ev = [[4624, 'כניסה הצליחה'], [4625, 'כניסה נכשלה'], [4634, 'יציאה'], [4672, 'כניסה עם הרשאות מנהל'], [4688, 'תהליך נוצר (כולל שורת פקודה)'], [4698, 'משימה מתוזמנת נוצרה'], [4720, 'משתמש נוצר'], [4722, 'משתמש הופעל'], [4724, 'סיסמה אופסה ע״י מנהל'], [4725, 'משתמש הושבת'], [4728, 'נוסף לקבוצה גלובלית'], [4740, 'חשבון ננעל'], [4767, 'נעילה שוחררה'], [4768, 'בקשת TGT (Kerberos)'], [4769, 'בקשת כרטיס שירות'], [4771, 'Kerberos pre-auth נכשל'], [4776, 'אימות NTLM בבקר'], [4662, 'פעולה על אובייקט AD'], [5136, 'אובייקט AD שונה'], [5140, 'גישה לשיתוף'], [5145, 'גישה לקובץ בשיתוף'], [1102, 'יומן Security נמחק'], [7045, 'שירות הותקן'], [4104, 'סקריפט PowerShell']];
  const lt = [[2, 'מקומית (מקלדת)'], [3, 'רשת (SMB, LDAP)'], [4, 'Batch (משימה)'], [5, 'שירות'], [7, 'שחרור נעילת מסך'], [8, 'NetworkCleartext (IIS Basic)'], [9, 'NewCredentials (runas /netonly)'], [10, 'RDP'], [11, 'מטמון']];
  const st = [['0xC000006A', 'סיסמה שגויה'], ['0xC0000064', 'משתמש לא קיים'], ['0xC0000234', 'חשבון נעול'], ['0xC0000072', 'חשבון מושבת'], ['0x17', 'הצפנת RC4 בכרטיס'], ['0x12', 'הצפנת AES256']];
  const t = rows => `<table class="ir-cheat">${rows.map(r => `<tr><th dir="ltr">${r[0]}</th><td>${r[1]}</td></tr>`).join('')}</table>`;
  return `<details class="ir-card ir-cheatcard"><summary><h3>שליפה מהירה</h3></summary><h4>מזהי אירועים</h4>${t(ev)}<h4>סוגי כניסה (LogonType)</h4>${t(lt)}<h4>קודים</h4>${t(st)}<h4>שדות ב-PowerShell</h4><p class="ir-fine">כל שדה באירוע זמין לפי הסדר: <bdi class="ir-mono">$_.Properties[5].Value</bdi>. המספר מופיע בעמודה הראשונה כשפותחים אירוע במציג. ב-FilterHashtable המפתח <bdi class="ir-mono">Data='x'</bdi> מוצא אירועים שאחד השדות בהם שווה ל-x. לשדה מסוים: <bdi class="ir-mono">-FilterXPath "*[EventData[Data[@Name='TargetUserName']='x']]"</bdi>.</p></details>`;
}

/* ======================================================================== registration */
const page = (key, label, render) => ({ label, render: (main, api) => { API = api; render(main); } });
EXT.icons.shield = '<path d="M12 3l7 3v5c0 4.6-3 8.3-7 10-4-1.7-7-5.4-7-10V6z"/><path d="M9 12l2 2 4-4"/>';
EXT.pages.ir = page('ir', 'חדר חקירות', renderHub);
for (const c of IR.CASES) { EXT.pages['ir-' + c.id] = page('ir-' + c.id, 'חדר חקירות · ' + c.title, main => renderCase(main, c)); EXT.alias['ir-' + c.id] = 'ir'; }
EXT.nav.push({ group: 'אבטחת מידע', after: 'אבטחה', items: [{ id: 'ir', label: 'חדר חקירות', icon: 'shield', kind: 'ext' }] });
const prevCount = EXT.count;
EXT.count = id => (id === 'ir' ? solvedN() : prevCount ? prevCount(id) : 0);
EXT.homeMore = EXT.homeMore || [];
EXT.homeMore.push({ after: 'sec', html: api => { API = api; const w = (go2, icon, name, sub) => `<button class="map-item map-item-wide" data-go="${go2}"><span class="mi-ic">${api.iconSvg(icon)}</span><span class="mi-name">${name}</span><span class="mi-sub">${sub}</span></button>`; const next = IR.CASES.find(c => !best(c.id)); return `<div class="map-cat map-cat-ir"><div class="map-cat-h"><h3>חדר חקירות</h3><span class="map-cat-desc">${IR.CASES.length} אירועי אבטחה לחקירה ביומנים, מהתראת שווא ועד DCSync</span></div><div class="map-items">${w('ir', 'shield', 'חדר חקירות', `${solvedN()}/${IR.CASES.length} תיקים · ${starsN()} כוכבים`)}${next ? w('ir-' + next.id, 'target', esc(next.title), caseNo(next) + ' · ' + esc(next.levelLabel)) : ''}</div></div>`; } });
EXT.irStats = () => [solvedN(), starsN(), IR.CASES.length];
IR.ui = { state: () => S, run: () => run };
})(typeof window !== 'undefined' ? window : globalThis);
