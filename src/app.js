/* app.js: the UI shell — sidebar navigation, home page with the learning map,
   topic pages (concepts/flow/commands/quiz), the PowerShell console, and missions.
   State (quiz answers, lab/mission completion) persists per-viewer in localStorage. */
(function () {
'use strict';
const T = window.TOPICS, PSX = window.PSX, PR = window.PRACTICE;
const KEY = 'wsa3';
/* true when the page is served by the login server (server/), which defines window.__WSA before this runs */
const SERVED = !!(window.__WSA && window.__WSA.user);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/* ---- navigation model ---- */
const NAV = [
  { id: 'home', label: 'דף הבית', icon: 'home', kind: 'home' },
  { group: 'יסודות', items: ['dc', 'dns', 'dhcp'] },
  { group: 'PowerShell', items: [{ id: 'lessons', label: 'שיעורים', icon: 'book', kind: 'lessons' }, { id: 'console', label: 'מסוף אימון', icon: 'term', kind: 'console' }, { id: 'missions', label: 'משימות', icon: 'target', kind: 'missions' }, { id: 'ps', label: 'מושגים ובוחן', icon: 'server', topic: 'ps' }] },
  { group: 'תרגול מעשי', items: [{ id: 'trouble', label: 'מרכז תקלות', icon: 'wrench', kind: 'trouble' }, { id: 'lab', label: 'מעבדת Hyper-V', icon: 'lab', kind: 'lab' }] },
  { group: 'זהות וניהול', items: ['gpo', 'entra'] },
  { group: 'אבטחה', items: ['secevents', 'hardening', 'laps', 'pki'] },
  { group: 'תשתית ושירותים', items: ['files', 'backup', 'hyperv', 'exchange', 'iis', 'nps', 'wsus', 'kms'] },
  { id: 'team', label: 'צוות והתקדמות', icon: 'users', kind: 'team' },
];
/* extension tracks (the AZ-104 section) register in window.WSA_EXT before this file runs */
const EXT = window.WSA_EXT || { nav: [], pages: {}, icons: {}, alias: {} };
/* a track can ask to sit right after a group ({after: 'אבטחה'}); otherwise it goes before the team page */
for (const sec of EXT.nav || []) {
  const at = sec.after ? NAV.findIndex(s => s.group === sec.after) : -1;
  NAV.splice(at >= 0 ? at + 1 : NAV.findIndex(s => s.id === 'team'), 0, sec);
}
const PAGES = {}; // id -> {kind, topic?, label}
PAGES.home = { kind: 'home', label: 'דף הבית' };
PAGES.console = { kind: 'console', label: 'מסוף אימון' };
PAGES.missions = { kind: 'missions', label: 'משימות' };
PAGES.lessons = { kind: 'lessons', label: 'שיעורים' };
PAGES.trouble = { kind: 'trouble', label: 'מרכז תקלות' };
PAGES.lab = { kind: 'lab', label: 'מעבדת Hyper-V' };
PAGES.team = { kind: 'team', label: 'צוות והתקדמות' };
for (const k in T) PAGES[k] = { kind: 'topic', topic: k, label: T[k].label };
for (const [id, p] of Object.entries(EXT.pages || {})) PAGES[id] = Object.assign({ kind: 'ext' }, p);
const navCurrent = id => id === cur || (EXT.alias || {})[cur] === id;
const api = () => ({ go, esc, bidi, iconSvg, refreshNav: buildSidebar });

/* ---- persistence ---- */
let state = { quiz: {}, labs: {}, missions: {}, lessons: {}, scen: {}, lab: {}, name: '', seenConsole: false };
try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); if (s && typeof s === 'object') state = Object.assign(state, s); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };
/* carry quiz answers over from the earlier four-tab version (same questions, same order) */
try {
  const old = JSON.parse(localStorage.getItem('wsa-progress-v2') || 'null');
  if (old && !state.migratedV2) {
    for (const t of ['dc', 'dns', 'dhcp', 'ps']) if (old[t] && T[t] && !Object.keys(state.quiz[t] || {}).length) state.quiz[t] = old[t];
    state.migratedV2 = true; save();
  }
} catch (e) {}

/* ---- which commands the training console can actually run ---- */
const KEYWORDS = /^(foreach|if|else|elseif|try|catch|finally|while|do|function|param|return|switch)$/i;
function cmdNames(src) {
  const names = new Set();
  (src.match(/\b[A-Z][a-zA-Z]+-[A-Z][A-Za-z0-9]+\b/g) || []).forEach(n => names.add(n));
  src.split('\n').forEach(l => {
    const t = l.trim(); if (!t || '#$({}|"\'@'.includes(t[0])) return;
    if (t[0] === '&') { names.add('&'); return; }
    const m = /^([A-Za-z][\w.]*)(?=\s|$)/.exec(t); if (m && !KEYWORDS.test(m[1])) names.add(m[1]);
  });
  return [...names];
}
function runnable(src) { return cmdNames(src).every(n => n !== '&' && PSX.isSimulated(n)); }
for (const k in T) for (const c of T[k].cmds) for (const n of cmdNames(c[1])) if (n !== '&' && /-/.test(n) && !PSX.isSimulated(n)) PSX.registerRealOnly(n, T[k].title);

/* ---- routing ---- */
let cur = (location.hash || '').replace(/^#/, '');
if (!PAGES[cur]) { try { cur = localStorage.getItem(KEY + '-page'); } catch (e) {} }
if (!PAGES[cur]) cur = 'home';
let consoleInst = null, curConsoleTopic = null;

function go(id) { if (!PAGES[id]) return; cur = id; try { localStorage.setItem(KEY + '-page', id); } catch (e) {} try { history.replaceState(null, '', '#' + id); } catch (e) {} render(); window.scrollTo(0, 0); const main = document.getElementById('main'); if (main) main.scrollTop = 0; closeSidebar(); }
window.addEventListener('hashchange', () => { const h = location.hash.replace(/^#/, ''); if (h && PAGES[h] && h !== cur) go(h); });

/* ---- quiz stage helpers ---- */
const STAGES = [['שלב א׳', 'יסודות'], ['שלב ב׳', 'תפעול'], ['שלב ג׳', 'מתקדם'], ['שלב ד׳', 'אתגרים']];
const nStages = tid => Math.ceil(T[tid].quiz.length / 5);
/* An answer entry: { c: last choice, ok: right on the first try, w: wrong choices so far,
   done: finished (right, or the answer was revealed), fixed: right after a retry, rev: revealed }.
   Entries saved before retries existed have no "done" and count as finished. */
const qDone = e => !!e && e.done !== false;
function qStageScore(tid, s) { const a = state.quiz[tid] || {}; let r = 0, d = 0, f = 0; for (let i = s * 5; i < s * 5 + 5; i++) { if (a[i]) { d++; if (a[i].ok) r++; if (qDone(a[i])) f++; } } return { r, d, f }; }
function qTotal(tid) { const a = state.quiz[tid] || {}; const n = T[tid].quiz.length; const v = Object.values(a); const r = v.filter(x => x.ok).length; const d = Object.keys(a).length; return { r, n, d, f: v.filter(qDone).length, wrong: v.filter(x => !x.ok).length, p: Math.round(r / n * 100) }; }
function topicDone(tid) { const q = qTotal(tid); return q.f === q.n; }

/* ============ SIDEBAR ============ */
function iconSvg(name) {
  const p = {
    home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>', term: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    server: '<rect x="3" y="4" width="18" height="7" rx="1"/><rect x="3" y="13" width="18" height="7" rx="1"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M9 7h6"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8-3-3 6.3-6.3a4 4 0 0 0-5-5L9 5l2.5-2.5a4 4 0 0 0 3.2 3.8z"/><path d="M3 21l6-6"/>',
    lab: '<path d="M9 3h6M10 3v6L4.5 18.5A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.7-2.5L14 9V3"/><path d="M7 15h10"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5.5 5"/>',
  }[name] || (EXT.icons || {})[name] || '<circle cx="12" cy="12" r="8"/>';
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}
function buildSidebar() {
  const nav = document.getElementById('nav'); nav.innerHTML = '';
  for (const section of NAV) {
    if (section.kind) { nav.appendChild(navBtn(section.id, section.label, section.icon)); continue; }
    const g = document.createElement('div'); g.className = 'nav-group';
    const h = document.createElement('div'); h.className = 'nav-group-h'; h.textContent = section.group; g.appendChild(h);
    for (const it of section.items) {
      if (typeof it === 'string') g.appendChild(navBtn(it, T[it].label, 'server', it));
      else g.appendChild(navBtn(it.id, it.label, it.icon, it.topic));
    }
    nav.appendChild(g);
  }
}
function navBtn(id, label, icon, topicId) {
  const b = document.createElement('button'); b.className = 'nav-btn'; b.dataset.id = id;
  b.setAttribute('aria-current', navCurrent(id) ? 'page' : 'false');
  let badge = '';
  if (topicId && topicDone(topicId)) badge = '<span class="nav-done" title="הושלם">✓</span>';
  const cnt = id === 'missions' ? Object.values(state.missions).filter(m => m.done).length : id === 'lessons' ? PR.LESSONS.filter(l => state.lessons[l.id]).length : id === 'trouble' ? PR.SCENARIOS.filter(s => state.scen[s.id]).length : id === 'lab' ? Object.values(state.lab).filter(Boolean).length : EXT.count ? EXT.count(id) : 0;
  if (cnt) badge = `<span class="nav-count">${cnt}</span>`;
  b.innerHTML = `<span class="nav-ic">${iconSvg(icon)}</span><span class="nav-lbl">${esc(label)}</span>${badge}`;
  b.onclick = () => go(id);
  return b;
}
function refreshNavState() { document.querySelectorAll('.nav-btn').forEach(b => b.setAttribute('aria-current', navCurrent(b.dataset.id) ? 'page' : 'false')); }
function openSidebar() { document.body.classList.add('sb-open'); }
function closeSidebar() { document.body.classList.remove('sb-open'); }

/* ============ RENDER ============ */
function render() {
  refreshNavState();
  const main = document.getElementById('main');
  const page = PAGES[cur];
  main.removeAttribute('data-wide');
  if (EXT.onRender) EXT.onRender(cur);
  if (page.kind === 'home') renderHome(main);
  else if (page.kind === 'ext') page.render(main, api());
  else if (page.kind === 'console') renderConsole(main);
  else if (page.kind === 'missions') renderMissions(main);
  else if (page.kind === 'lessons') renderLessons(main);
  else if (page.kind === 'trouble') renderTrouble(main);
  else if (page.kind === 'lab') renderLab(main);
  else if (page.kind === 'team') renderTeam(main);
  else renderTopic(main, page.topic);
  buildSidebar();
}

/* ---- HOME ---- */
function renderHome(main) {
  const topicIds = Object.keys(T);
  const doneCount = topicIds.filter(topicDone).length;
  const quizAnswered = topicIds.reduce((a, t) => a + qTotal(t).d, 0);
  const quizTotal = topicIds.reduce((a, t) => a + T[t].quiz.length, 0);
  const missionsDone = Object.values(state.missions).filter(m => m.done).length;
  const lessonsDone = PR.LESSONS.filter(l => state.lessons[l.id]).length;
  const scenDone = PR.SCENARIOS.filter(x => state.scen[x.id]).length;
  const labDone = PR.LAB.steps.filter((x, i) => state.lab[i]).length;
  const nextLesson = PR.LESSONS.findIndex(l => !state.lessons[l.id]);
  const cats = [
    { id: 'core', label: 'יסודות', desc: 'הבסיס: בקר דומיין, DNS ו-DHCP' },
    { id: 'ps', label: 'PowerShell', desc: 'שיעורים מודרכים, מסוף אימון ומשימות מהשטח', special: 'ps' },
    { id: 'practice', label: 'תרגול מעשי', desc: 'תקלות לפתרון ומעבדה ביתית', special: 'practice' },
    { id: 'mgmt', label: 'זהות וניהול', desc: 'מדיניות קבוצתית וסנכרון היברידי' },
    { id: 'sec', label: 'אבטחה', desc: 'אירועים, הקשחה, LAPS ותעודות' },
    { id: 'infra', label: 'תשתית ושירותים', desc: 'קבצים, גיבוי, וירטואליזציה, עדכונים ושירותים' },
  ];
  if (EXT.homeCat) cats.splice(3, 0, { id: 'az', special: 'az' });
  for (const m of EXT.homeMore || []) { const at = cats.findIndex(c => c.id === m.after); cats.splice(at >= 0 ? at + 1 : cats.length, 0, { special: 'more', f: m.html }); }
  const wide = (go, icon, name, sub) => `<button class="map-item map-item-wide" data-go="${go}"><span class="mi-ic">${iconSvg(icon)}</span><span class="mi-name">${name}</span><span class="mi-sub">${sub}</span></button>`;
  let html = `
  <header class="hero">
    <div class="hero-eyebrow">PS C:\\&gt; מעבדת Windows Server</div>
    <h1>לומדים לנהל שרתי מיקרוסופט, בידיים</h1>
    <p class="hero-lead">מושגים, פקודות PowerShell עם הסבר, שיעורים מודרכים, מסוף חי שמדמה דומיין אמיתי, תקלות לפתרון ומעבדה ביתית, ${EXT.pages && EXT.pages.ir ? 'חדר חקירות לאירועי אבטחה ' : ''}ומסלול הכנה ל-AZ-104 עם Cloud Shell מדומה. הכל בעברית, והכל עובד גם ברשת סגורה.</p>
    <div class="hero-stats">
      <div class="stat"><span class="stat-n">${doneCount}/${topicIds.length}</span><span class="stat-l">נושאים הושלמו</span></div>
      <div class="stat"><span class="stat-n">${quizAnswered}/${quizTotal}</span><span class="stat-l">שאלות נענו</span></div>
      <div class="stat"><span class="stat-n">${lessonsDone}/${PR.LESSONS.length}</span><span class="stat-l">שיעורים</span></div>
      <div class="stat"><span class="stat-n">${missionsDone}/${PSX.TASKS.length}</span><span class="stat-l">משימות</span></div>
      <div class="stat"><span class="stat-n">${scenDone}/${PR.SCENARIOS.length}</span><span class="stat-l">תקלות נפתרו</span></div>
    </div>
    <div class="hero-cta">
      <button class="btn" data-go="lessons">${nextLesson > 0 ? 'המשיכו לשיעור ' + (nextLesson + 1) : nextLesson === 0 ? 'התחילו בשיעור הראשון' : 'חזרה לשיעורים'}</button>
      <button class="btn ghost" data-go="dc">התחילו ביסודות</button>
      <button class="btn ghost" data-go="trouble">פתרו תקלה</button>${EXT.pages && EXT.pages.ir ? '<button class="btn ghost" data-go="ir">חדר חקירות</button>' : ''}${EXT.homeCat ? '<button class="btn ghost" data-go="az">מסלול AZ-104</button>' : ''}
    </div>
  </header>
  <section class="map">
    <h2>מפת הלימוד</h2>
    <div class="map-grid">`;
  for (const cat of cats) {
    if (cat.special === 'ps') {
      html += `<div class="map-cat map-cat-ps">
        <div class="map-cat-h"><h3>${cat.label}</h3><span class="map-cat-desc">${cat.desc}</span></div>
        <div class="map-items">
          ${wide('lessons', 'book', 'שיעורים', lessonsDone + '/' + PR.LESSONS.length + ' הושלמו')}
          ${wide('console', 'term', 'מסוף אימון', 'כתבו פקודות אמיתיות')}
          ${wide('missions', 'target', 'משימות', missionsDone + '/' + PSX.TASKS.length + ' הושלמו')}
          ${wide('ps', 'server', 'מושגים ובוחן', qTotal('ps').r + '/' + T.ps.quiz.length + ' נכונות')}
        </div></div>`;
      continue;
    }
    if (cat.special === 'az') { html += EXT.homeCat(api()); continue; }
    if (cat.special === 'more') { html += cat.f(api()); continue; }
    if (cat.special === 'practice') {
      html += `<div class="map-cat">
        <div class="map-cat-h"><h3>${cat.label}</h3><span class="map-cat-desc">${cat.desc}</span></div>
        <div class="map-items">
          ${wide('trouble', 'wrench', 'מרכז תקלות', scenDone + '/' + PR.SCENARIOS.length + ' נפתרו')}
          ${wide('lab', 'lab', 'מעבדת Hyper-V', labDone + '/' + PR.LAB.steps.length + ' שלבים')}
        </div></div>`;
      continue;
    }
    const ids = topicIds.filter(t => (T[t].cat || 'core') === cat.id);
    html += `<div class="map-cat">
      <div class="map-cat-h"><h3>${cat.label}</h3><span class="map-cat-desc">${cat.desc}</span></div>
      <div class="map-items">`;
    for (const id of ids) {
      const q = qTotal(id), done = topicDone(id);
      html += `<button class="map-item${done ? ' is-done' : ''}" data-go="${id}">
        <span class="mi-name">${esc(T[id].title)}</span>
        <span class="mi-bar"><i style="width:${q.p}%"></i></span>
        <span class="mi-sub">${done ? '✓ הושלם' : q.d ? q.r + '/' + q.n + ' נכונות' : T[id].label}</span>
      </button>`;
    }
    html += `</div></div>`;
  }
  html += `</div></section>
  <section class="home-note">
    <p>הסביבה במסוף היא דומיין מדומה בשם <code>corp.local</code>: משתמשים, מחשבים, שירותים ורשומות DNS לתרגול. שום פעולה לא נוגעת במערכת אמיתית, אז אפשר לנסות הכל. ${SERVED ? 'ההתקדמות נשמרת בחשבון שלכם בשרת, ומנהל המערכת רואה את התקדמות הצוות.' : 'ההתקדמות נשמרת בדפדפן הזה. כדי לשתף אותה עם מנהל הצוות, <button class="linkbtn" data-go="team">העתיקו קוד התקדמות</button>.'}</p>
  </section>`;
  main.innerHTML = html;
  main.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
}

/* ---- TOPIC ---- */
function renderTopic(main, tid) {
  const m = T[tid];
  const catLabel = { core: 'יסודות', mgmt: 'זהות וניהול', sec: 'אבטחה', infra: 'תשתית ושירותים' }[m.cat] || '';
  let html = `
  <section class="topic-head">
    <div class="eyebrow">${esc(m.en)}${catLabel ? ' · ' + catLabel : ''}</div>
    <h1>${esc(m.title)}</h1>
    <p class="lead">${esc(m.lead)}</p>
    <div class="facts">${m.facts.map(f => `<span>${esc(f)}</span>`).join('')}</div>
  </section>
  <section><h2>מושגי יסוד</h2><div class="concepts">${m.concepts.map((c, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(c[0])}<span class="en">${esc(c[1])}</span></summary><div class="body">${c[2]}</div></details>`).join('')}</div></section>
  <section class="flow"><h2>${esc(m.flow.title)}</h2>
    <div class="steps">${m.flow.steps.map((s, i) => `<div class="step" data-i="${i}"><span class="n">${String(i + 1).padStart(2, '0')}</span><b>${esc(s[0])}</b></div>`).join('')}</div>
    <div class="flow-ctl"><button class="btn" id="flowNext">הצעד הבא</button><button class="btn ghost" id="flowReset">התחל מחדש</button></div>
    <p class="flow-note" id="flowNote">לחצו ״הצעד הבא״ כדי לעבור על התהליך שלב אחר שלב.</p>
  </section>
  ${PR.SCENARIOS.filter(x => x.topic === tid).map(x => `<section class="trouble-link">
    <div class="tl-text"><div class="eyebrow he">תרגול תקלה · ${esc(x.level)}${state.scen[x.id] ? ' · ✓ נפתרה' : ''}</div><b>${esc(x.title)}</b><p>${bidi(x.symptom)}</p></div>
    <button class="btn" data-scen="${x.id}">${state.scen[x.id] ? 'פתרו שוב' : 'פתרו את התקלה'}</button>
  </section>`).join('')}
  <section><h2>פקודות PowerShell</h2>
    <p class="sub">פקודות עם הכפתור ״הרץ״ רצות ב-<button class="linkbtn" data-go="console">מסוף האימון</button>. פקודות של מודולים שהמסוף לא מדמה מסומנות ״שרת אמיתי״.</p>
    <div class="cmds">${m.cmds.map(c => cmdCard(c)).join('')}</div>
  </section>
  <section><h2>בוחן</h2>
    <div class="score"><div class="bar"><i id="qbar"></i></div><span class="num" id="qnum"></span></div>
    <div class="stages" id="stages"></div>
    <div class="quiz" id="quiz"></div>
    <div class="reset-all"><button class="btn ghost" id="retryWrong" hidden></button><button class="btn ghost danger" id="resetAll">אפס את כל התשובות ב-${esc(m.label)}</button><span id="resetMsg" class="explain"></span></div>
  </section>`;
  main.innerHTML = html;
  wireFlow(main, m);
  wireCmds(main);
  wireQuiz(main, tid);
  main.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  main.querySelectorAll('[data-scen]').forEach(b => b.onclick = () => { openScen = b.dataset.scen; resetScen(openScen); go('trouble'); });
}
function cmdCard(c) {
  const params = c[3] && c[3].length ? `<dl class="params">${c[3].map(p => `<dt><code>${esc(p[0])}</code></dt><dd>${p[1]}</dd>`).join('')}</dl>` : '';
  const run = runnable(c[1]) ? '<button class="runbtn" title="הרץ במסוף האימון">▶ הרץ</button>' : '<span class="realonly" title="המסוף לא מדמה את המודול הזה. מריצים על השרת עצמו.">שרת אמיתי</span>';
  return `<div class="cmd"><div class="desc"><span>${esc(c[0])}</span><span class="cmd-actions">${run}<button class="copy">העתק</button></span></div><pre data-cmd="${esc(c[1]).replace(/"/g, '&quot;')}">${esc(c[1])}</pre>${c[2] ? `<div class="cexp"><p>${c[2]}</p>${params}</div>` : ''}</div>`;
}
function wireFlow(main, m) {
  let step = -1; const steps = [...main.querySelectorAll('.flow .step')], note = main.querySelector('#flowNote');
  const show = () => { steps.forEach((s, i) => s.classList.toggle('on', i <= step)); if (step >= 0) note.innerHTML = `<b>${esc(m.flow.steps[step][0])}:</b> ${m.flow.steps[step][1]}`; main.querySelector('#flowNext').disabled = step >= steps.length - 1; };
  main.querySelector('#flowNext').onclick = () => { step++; show(); };
  main.querySelector('#flowReset').onclick = () => { step = -1; show(); note.textContent = 'לחצו ״הצעד הבא״ כדי לעבור על התהליך שלב אחר שלב.'; };
  steps.forEach(s => { s.style.cursor = 'pointer'; s.onclick = () => { step = +s.dataset.i; show(); }; });
}
function wireCmds(main) {
  main.querySelectorAll('.copy').forEach(b => b.onclick = () => { const t = b.closest('.cmd,.lab,.lab-sol').querySelector('pre'); const txt = t.dataset.cmd || t.textContent; navigator.clipboard.writeText(txt).then(() => { b.textContent = 'הועתק'; setTimeout(() => b.textContent = 'העתק', 1200); }).catch(() => { const r = document.createRange(); r.selectNodeContents(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }); });
  main.querySelectorAll('.runbtn').forEach(b => b.onclick = () => { const pre = b.closest('.cmd').querySelector('pre'); const cmd = pre.dataset.cmd || pre.textContent; runInConsole(cmd); });
}
function runInConsole(cmd) { pendingConsoleCmd = cmd; go('console'); }
let pendingConsoleCmd = null;

/* quiz */
function wireQuiz(main, tid) {
  let stage = 0;
  const stagesBox = main.querySelector('#stages'), quizBox = main.querySelector('#quiz');
  const m = T[tid];
  function shuffle(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function renderStages() {
    stagesBox.innerHTML = STAGES.slice(0, nStages(tid)).map((st, i) => { const x = qStageScore(tid, i); return `<button data-s="${i}" aria-pressed="${i === stage}" class="${x.f === 5 ? 'done' : ''}${i === 3 ? ' is-challenge' : ''}"><b>${st[0]}</b><small>${st[1]}</small><span class="sc">${x.r}/5 נכונות</span></button>`; }).join('');
    stagesBox.querySelectorAll('button').forEach(b => b.onclick = () => { stage = +b.dataset.s; renderQuiz(); });
  }
  function renderQuiz() {
    renderStages();
    const a = state.quiz[tid] = state.quiz[tid] || {};
    const from = stage * 5;
    quizBox.innerHTML = (stage === 3 ? '<p class="sub challenge-note">אתגרים: תרחישים מהשטח, ברמה של שלב ג׳ ומעליה. טעיתם? אפשר לנסות שוב.</p>' : '')
      + m.quiz.slice(from, from + 5).map((q, k) => `<div class="q"><p>${k + 1}. ${q[0]}</p><div class="opts">${shuffle(q[1].map((o, i) => [o, i])).map(([o, i]) => `<button data-o="${i}">${o}</button>`).join('')}</div><div class="explain" hidden></div></div>`).join('');
    quizBox.querySelectorAll('.q').forEach((el, k) => {
      const qi = from + k; const q = m.quiz[qi]; const btns = [...el.querySelectorAll('.opts button')]; const ex = el.querySelector('.explain');
      /* show an entry: finished questions show the answer and the explanation; a wrong try marks
         that option and leaves the others open, without giving the answer away */
      const show = e => {
        btns.forEach(b => { const oi = +b.dataset.o; b.classList.remove('right', 'wrong'); b.disabled = false; if ((e.w || []).includes(oi) || (!e.w && !e.ok && oi === e.c)) { b.classList.add('wrong'); b.disabled = true; } });
        ex.hidden = false;
        if (qDone(e)) {
          btns.forEach(b => { b.disabled = true; if (+b.dataset.o === q[2]) b.classList.add('right'); });
          ex.className = 'explain';
          ex.innerHTML = (e.ok ? '<b>נכון.</b> ' : e.fixed ? '<b>נכון בניסיון נוסף.</b> ' : e.rev ? '<b>התשובה הנכונה מסומנת.</b> ' : '<b>לא מדויק.</b> ') + q[3];
        } else {
          ex.className = 'explain try';
          ex.innerHTML = '<b>לא נכון.</b> נסו שוב: בחרו תשובה אחרת. <button class="linkbtn reveal">הצגת התשובה</button>';
          ex.querySelector('.reveal').onclick = () => { e.done = true; e.rev = true; save(); show(e); updScore(); renderStages(); buildSidebar(); };
        }
      };
      if (a[qi]) show(a[qi]);
      btns.forEach(b => b.onclick = () => {
        const oi = +b.dataset.o, right = oi === q[2];
        let e = a[qi];
        if (!e) e = a[qi] = right ? { c: oi, ok: true, done: true } : { c: oi, ok: false, w: [oi], done: false };
        else { e.c = oi; if (!e.w) e.w = e.ok ? [] : [e.c]; if (right) { e.done = true; e.fixed = true; } else if (!e.w.includes(oi)) e.w.push(oi); }
        save(); show(e); updScore(); renderStages(); buildSidebar();
      });
    });
    updScore();
  }
  function updScore() {
    const s = qTotal(tid); main.querySelector('#qbar').style.width = s.p + '%'; main.querySelector('#qnum').textContent = `${s.r}/${s.n} נכונות בניסיון הראשון`;
    const rw = main.querySelector('#retryWrong'); rw.hidden = !s.wrong; rw.textContent = `ענו שוב על ${s.wrong} השאלות שטעיתם בהן`;
  }
  /* a fresh first try for every question that was wrong the first time */
  main.querySelector('#retryWrong').onclick = () => {
    const a = state.quiz[tid] || {}; let first = null;
    for (const k of Object.keys(a)) if (!a[k].ok) { delete a[k]; if (first == null || +k < first) first = +k; }
    save(); if (first != null) stage = Math.floor(first / 5); renderQuiz(); buildSidebar();
    main.querySelector('#resetMsg').textContent = 'השאלות שטעיתם בהן פתוחות שוב.';
  };
  const ra = main.querySelector('#resetAll'), rm = main.querySelector('#resetMsg'); let armed = false, tm;
  ra.onclick = () => {
    if (!armed) { armed = true; ra.textContent = `לחצו שוב לאישור: כל ${m.quiz.length} התשובות יימחקו`; tm = setTimeout(() => { armed = false; ra.textContent = `אפס את כל התשובות ב-${m.label}`; }, 4000); return; }
    clearTimeout(tm); armed = false; state.quiz[tid] = {}; stage = 0; save(); renderQuiz(); buildSidebar();
    ra.textContent = `אפס את כל התשובות ב-${m.label}`; rm.textContent = 'כל התשובות נמחקו.';
  };
  renderQuiz();
}

/* ---- CONSOLE ---- */
function renderConsole(main) {
  main.innerHTML = `
  <section class="topic-head console-head">
    <div class="eyebrow">PowerShell · corp.local (סביבה מדומה)</div>
    <h1>מסוף אימון</h1>
    <p class="lead">כתבו פקודות PowerShell אמיתיות על דומיין מדומה. יש השלמה עם Tab, היסטוריה עם חצים, ו-Get-Help לכל פקודה. נסו Get-ADUser, Get-Service, או התחילו ממשימה.</p>
  </section>
  <div class="console-bar">
    <button class="btn ghost sm" data-cmd="Get-ADUser -Filter * | Measure-Object">כמה משתמשים?</button>
    <button class="btn ghost sm" data-cmd="Search-ADAccount -LockedOut -UsersOnly">מי נעול?</button>
    <button class="btn ghost sm" data-cmd="Get-Service | Where-Object Status -eq 'Stopped'">שירותים עצורים</button>
    <button class="btn ghost sm" data-cmd="Get-Command -Module ActiveDirectory">פקודות AD</button>
    <button class="btn ghost sm" data-go="missions">למשימות ←</button>
    <button class="btn ghost sm danger" id="resetTerm">אפס סביבה</button>
  </div>
  <div id="termMount"></div>
  <p class="console-foot">טיפ: <code>Get-Help &lt;פקודה&gt; -Examples</code> לדוגמאות · <code>Get-Command *מילה*</code> לחיפוש · Tab להשלמה · ↑↓ להיסטוריה</p>`;
  const mount = main.querySelector('#termMount');
  if (!consoleInst) consoleInst = new PSX.Console({ scrollContainer: null });
  mount.appendChild(consoleInst.root);
  consoleInst.opts.scrollContainer = consoleInst.out;
  main.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => { consoleInst.exec(b.dataset.cmd); consoleInst.focus(); });
  main.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  main.querySelector('#resetTerm').onclick = () => { if (confirmReset(main.querySelector('#resetTerm'))) { consoleInst.reset(true); consoleInst.focus(); } };
  if (pendingConsoleCmd) { const c = pendingConsoleCmd; pendingConsoleCmd = null; setTimeout(() => { consoleInst.exec(c); consoleInst.focus(); }, 60); }
  else setTimeout(() => consoleInst.focus(), 60);
}
function confirmReset(btn) { if (btn._armed) { btn._armed = false; btn.textContent = 'אפס סביבה'; return true; } btn._armed = true; btn.textContent = 'לחצו שוב לאישור'; setTimeout(() => { btn._armed = false; btn.textContent = 'אפס סביבה'; }, 3000); return false; }

/* ---- MISSIONS ---- */
let missionStage = 0, missionCat = 'daily';
function renderMissions(main) {
  const tasks = PSX.TASKS;
  const cats = PSX.taskCats;
  const done = id => state.missions[id] && state.missions[id].done;
  const total = tasks.length, doneN = tasks.filter(t => done(t.id)).length;
  let html = `
  <section class="topic-head">
    <div class="eyebrow">PowerShell · משימות מהשטח</div>
    <h1>משימות</h1>
    <p class="lead">תרחישים מהעבודה היומית. פותרים במסוף המשובץ, וכל פתרון נכון מתקבל — המשימה נבדקת לפי התוצאה, לא לפי הנוסח המדויק. יש רמזים בשלוש דרגות ופתרון מלא.</p>
    <div class="score"><div class="bar"><i style="width:${Math.round(doneN / total * 100)}%"></i></div><span class="num">${doneN}/${total} הושלמו</span></div>
  </section>
  <div class="mission-cats">${Object.entries(cats).map(([k, v]) => { const n = tasks.filter(t => t.cat === k).length; const d = tasks.filter(t => t.cat === k && done(t.id)).length; return `<button class="mcat${k === missionCat ? ' on' : ''}" data-cat="${k}">${v}<span class="mcat-n">${d}/${n}</span></button>`; }).join('')}</div>
  <div class="missions">`;
  const list = tasks.filter(t => t.cat === missionCat);
  for (const t of list) html += missionCard(t, done(t.id));
  html += `</div>`;
  main.innerHTML = html;
  main.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { missionCat = b.dataset.cat; renderMissions(main); });
  list.forEach(t => wireMission(main, t));
}
function missionCard(t, isDone) {
  const stageLabel = PSX.taskStages[t.stage][0] + ' · ' + PSX.taskStages[t.stage][1];
  const kindLabel = { task: 'במסוף', gui: 'מהממשק לפקודה', script: 'קריאת סקריפט' }[t.kind];
  return `<div class="mission${isDone ? ' is-done' : ''}" data-id="${t.id}">
    <div class="mission-head">
      <span class="lvl">${stageLabel}</span><span class="lvl kind">${kindLabel}</span>
      <b>${esc(t.title)}</b>
      <span class="mission-status">${isDone ? '<span class="done-badge">✓ הושלם</span>' : ''}</span>
    </div>
    <p class="mission-scenario">${t.scenario}</p>
    <div class="mission-body"></div>
  </div>`;
}
function wireMission(main, t) {
  const el = main.querySelector(`.mission[data-id="${t.id}"] .mission-body`);
  if (t.kind === 'script') return wireScriptMission(el, t, main);
  return wireTaskMission(el, t, main);
}
function wireTaskMission(el, t, main) {
  const gui = t.gui ? `<details class="mission-gui"><summary>איך עושים זאת בממשק הגרפי (${esc(t.gui.tool)})</summary><ol>${t.gui.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol><p class="gui-note">עכשיו בצעו את אותו דבר בפקודה, במסוף למטה.</p></details>` : '';
  el.innerHTML = `
    ${gui}
    <div class="mission-hints">
      ${t.hints.map((h, i) => `<button class="hintbtn" data-h="${i}">${i < 2 ? 'רמז ' + (i + 1) : 'הצג פתרון'}</button>`).join('')}
    </div>
    <div class="hint-box" hidden></div>
    <div class="mission-term"></div>
    <div class="mission-result" hidden></div>`;
  const hintBox = el.querySelector('.hint-box');
  el.querySelectorAll('.hintbtn').forEach(b => b.onclick = () => {
    const i = +b.dataset.h;
    if (i < 2) { hintBox.hidden = false; hintBox.innerHTML = `<span class="hint-ic">💡</span> ${esc(t.hints[i])}`; }
    else { hintBox.hidden = false; hintBox.innerHTML = `<div class="sol-head">פתרון לדוגמה (כל פתרון נכון מתקבל):</div><pre dir="ltr">${esc(t.hints[i])}</pre><button class="copy">העתק</button>`; hintBox.querySelector('.copy').onclick = () => { navigator.clipboard.writeText(t.hints[i]).catch(() => {}); hintBox.querySelector('.copy').textContent = 'הועתק'; }; }
  });
  const mount = el.querySelector('.mission-term');
  const mc = new PSX.Console({ compact: true });
  mount.appendChild(mc.root);
  mc.opts.scrollContainer = mc.out;
  const resultBox = el.querySelector('.mission-result');
  mc.onRun = (src, res, env, I) => {
    let ok = false; try { ok = t.verify(res, env, I, src); } catch (e) { ok = false; }
    if (ok) {
      state.missions[t.id] = { done: true }; save();
      resultBox.hidden = false; resultBox.className = 'mission-result ok';
      resultBox.innerHTML = `<b>✓ הצלחתם!</b> ${esc(t.success || '')}`;
      const card = el.closest('.mission'); card.classList.add('is-done');
      const st = card.querySelector('.mission-status'); if (st && !st.querySelector('.done-badge')) st.innerHTML = '<span class="done-badge">✓ הושלם</span>';
      buildSidebar();
    }
  };
  setTimeout(() => { if (mc.out) mc.out.scrollTop = 0; }, 30);
}
function wireScriptMission(el, t, main) {
  const codeSrc = t.code || '';
  const fileLine = t.file ? `<div class="script-file">${esc(t.file)}</div>` : '';
  el.innerHTML = `
    ${t.code ? `<div class="script-view">${fileLine}<pre dir="ltr">${esc(codeSrc)}</pre></div>` : `<p class="sub">קראו את הסקריפט ב-<code>${esc(t.file)}</code>. הריצו <code>Get-Content ${esc(t.file)}</code> במסוף למטה כדי לראות אותו.</p><div class="mission-term"></div>`}
    <div class="mcq">
      <p class="mcq-q">${esc(t.question)}</p>
      <div class="mcq-opts">${t.options.map((o, i) => `<button data-o="${i}">${esc(o)}</button>`).join('')}</div>
      <div class="mcq-explain" hidden></div>
    </div>`;
  if (!t.code) { const mount = el.querySelector('.mission-term'); const mc = new PSX.Console({ compact: true }); mount.appendChild(mc.root); mc.opts.scrollContainer = mc.out; setTimeout(() => mc.focus(), 40); }
  const saved = state.missions[t.id];
  const optsBox = el.querySelector('.mcq-opts'), ex = el.querySelector('.mcq-explain');
  const btns = [...optsBox.querySelectorAll('button')];
  /* a wrong answer marks that option and leaves the others open; the mission is done when the
     right one is picked (or the answer is revealed, which does not complete it) */
  const show = sv => {
    const w = sv.w || (sv.done ? [] : [sv.chosen]), over = sv.done || sv.rev;
    btns.forEach((b, i) => { b.classList.toggle('wrong', w.includes(i)); b.classList.toggle('right', over && i === t.answer); b.disabled = over || w.includes(i); });
    ex.hidden = false;
    if (over) { ex.className = 'mcq-explain'; ex.innerHTML = (sv.done ? (w.length ? '<b>נכון בניסיון נוסף.</b> ' : '<b>נכון.</b> ') : '<b>התשובה הנכונה מסומנת.</b> ') + t.explain; }
    else { ex.className = 'mcq-explain try'; ex.innerHTML = '<b>לא נכון.</b> נסו שוב: בחרו תשובה אחרת. <button class="linkbtn reveal">הצגת התשובה</button>'; ex.querySelector('.reveal').onclick = () => { sv.rev = true; state.missions[t.id] = sv; save(); show(sv); }; }
  };
  if (saved && saved.chosen != null) show(saved);
  btns.forEach((b, i) => b.onclick = () => {
    const prev = state.missions[t.id] || {}, w = (prev.w || (prev.chosen != null && !prev.done ? [prev.chosen] : [])).slice();
    if (i !== t.answer && !w.includes(i)) w.push(i);
    const sv = state.missions[t.id] = { done: i === t.answer, chosen: i, w };
    save(); show(sv);
    if (sv.done) { const card = el.closest('.mission'); card.classList.add('is-done'); const st = card.querySelector('.mission-status'); if (st) st.innerHTML = '<span class="done-badge">✓ הושלם</span>'; }
    buildSidebar();
  });
}

/* ---- LESSONS: explanation, runnable examples, checked exercise ---- */
let lessonIdx = null, lessonConsole = null;
function renderLessons(main) {
  const Ls = PR.LESSONS;
  if (lessonIdx == null) { const first = Ls.findIndex(l => !state.lessons[l.id]); lessonIdx = state.lessonAt != null ? state.lessonAt : (first < 0 ? 0 : first); }
  lessonIdx = Math.max(0, Math.min(Ls.length - 1, lessonIdx));
  state.lessonAt = lessonIdx; save();
  const L = Ls[lessonIdx], isDone = !!state.lessons[L.id];
  const nDone = Ls.filter(l => state.lessons[l.id]).length;
  main.innerHTML = `
  <section class="topic-head">
    <div class="eyebrow he">PowerShell · שיעורים מודרכים</div>
    <h1>PowerShell צעד אחר צעד</h1>
    <p class="lead">לומדים בהקלדה: בכל שיעור הסבר קצר, דוגמאות שרצות בלחיצה, ותרגיל שנבדק אוטומטית במסוף. כל פתרון נכון מתקבל, לא רק הנוסח שבפתרון.</p>
    <div class="score"><div class="bar"><i style="width:${Math.round(nDone / Ls.length * 100)}%"></i></div><span class="num">${nDone}/${Ls.length} שיעורים הושלמו</span></div>
  </section>
  <nav class="lesson-steps" aria-label="רשימת השיעורים">${Ls.map((l, i) => `<button data-l="${i}" class="${state.lessons[l.id] ? 'done' : ''}" aria-current="${i === lessonIdx ? 'step' : 'false'}"><span class="ls-n">${state.lessons[l.id] ? '✓' : i + 1}</span><span class="ls-t">${esc(l.title)}</span></button>`).join('')}</nav>
  <article class="lesson">
    <div class="lesson-text">
      <div class="eyebrow he">שיעור ${lessonIdx + 1} מתוך ${Ls.length}</div>
      <h2>${esc(L.title)} <span class="lesson-sub" dir="ltr">${esc(L.sub)}</span></h2>
      <div class="lesson-body">${L.body}</div>
      <h3 class="lesson-h3">דוגמאות</h3>
      <div class="ex-list">${L.examples.map(([c, lab], i) => `<div class="ex"><pre dir="ltr">${esc(c)}</pre><div class="ex-foot"><span>${esc(lab)}</span><button class="runbtn" data-ex="${i}">▶ הרץ</button></div></div>`).join('')}</div>
      <div class="task-card${isDone ? ' is-done' : ''}" id="taskCard">
        <div class="task-h"><b>תורכם</b><span class="task-status">${isDone ? '<span class="done-badge">✓ הושלם</span>' : ''}</span></div>
        <p>${L.task}</p>
        <div class="mission-hints">${L.hints.map((h, i) => `<button class="hintbtn" data-h="${i}">רמז${L.hints.length > 1 ? ' ' + (i + 1) : ''}</button>`).join('')}<button class="hintbtn" data-sol="1">הצג פתרון</button></div>
        <div class="hint-box" hidden></div>
        <div class="mission-result" hidden></div>
      </div>
    </div>
    <div class="lesson-term"><div id="lessonTerm"></div><p class="console-foot">כתבו את הפתרון כאן ולחצו Enter. Tab משלים, ↑ מחזיר פקודה קודמת.</p></div>
  </article>
  <div class="lesson-nav"><button class="btn ghost" id="lPrev"${lessonIdx === 0 ? ' disabled' : ''}>→ השיעור הקודם</button><button class="btn" id="lNext"${lessonIdx === Ls.length - 1 ? ' disabled' : ''}>השיעור הבא ←</button></div>`;
  if (!lessonConsole) { lessonConsole = new PSX.Console({ compact: true }); }
  main.querySelector('#lessonTerm').appendChild(lessonConsole.root);
  lessonConsole.opts.scrollContainer = lessonConsole.out;
  const resultBox = main.querySelector('.mission-result'), hintBox = main.querySelector('.hint-box');
  const showWin = () => {
    resultBox.hidden = false; resultBox.className = 'mission-result ok';
    resultBox.innerHTML = `<b>✓ נכון!</b> ${esc(L.success)}${lessonIdx < Ls.length - 1 ? ' <button class="linkbtn" id="lGoNext">לשיעור הבא</button>' : ' <button class="linkbtn" data-go="missions">המשיכו למשימות</button>'}`;
    const n = resultBox.querySelector('#lGoNext'); if (n) n.onclick = () => { lessonIdx++; renderLessons(main); window.scrollTo(0, 0); };
    const m = resultBox.querySelector('[data-go]'); if (m) m.onclick = () => go('missions');
  };
  lessonConsole.onRun = (src, res, env, I) => {
    let ok = false; try { ok = L.verify(res, env, I, src); } catch (e) { ok = false; }
    if (!ok) return;
    const first = !state.lessons[L.id];
    state.lessons[L.id] = true; save();
    main.querySelector('#taskCard').classList.add('is-done');
    main.querySelector('.task-status').innerHTML = '<span class="done-badge">✓ הושלם</span>';
    const chip = main.querySelector(`.lesson-steps [data-l="${lessonIdx}"]`); if (chip) { chip.classList.add('done'); chip.querySelector('.ls-n').textContent = '✓'; }
    if (first) buildSidebar();
    showWin();
  };
  const narrow = () => window.matchMedia('(max-width: 1100px)').matches;
  main.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => { lessonConsole.exec(L.examples[+b.dataset.ex][0]); if (narrow()) lessonConsole.root.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); lessonConsole.focus(); });
  main.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { hintBox.hidden = false; hintBox.innerHTML = `<span class="hint-ic">💡</span> ${esc(L.hints[+b.dataset.h])}`; });
  main.querySelector('[data-sol]').onclick = () => {
    hintBox.hidden = false;
    hintBox.innerHTML = `<div class="sol-head">פתרון לדוגמה:</div><pre dir="ltr">${esc(L.solution)}</pre><button class="btn ghost sm" id="solIns">העתיקו לשורת הפקודה</button>`;
    hintBox.querySelector('#solIns').onclick = () => { lessonConsole.input.value = L.solution; lessonConsole.autosize(); lessonConsole.focus(); };
  };
  main.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { lessonIdx = +b.dataset.l; renderLessons(main); });
  main.querySelector('#lPrev').onclick = () => { lessonIdx--; renderLessons(main); window.scrollTo(0, 0); };
  main.querySelector('#lNext').onclick = () => { lessonIdx++; renderLessons(main); window.scrollTo(0, 0); };
  const cur = main.querySelector('.lesson-steps [aria-current="step"]'); if (cur && cur.scrollIntoView) { const nav = cur.parentElement; nav.scrollLeft = cur.offsetLeft - nav.clientWidth / 2 + cur.clientWidth / 2; }
  if (isDone) { resultBox.hidden = false; resultBox.className = 'mission-result ok'; resultBox.innerHTML = `<b>✓ השלמתם את השיעור.</b> ${esc(L.success)}`; }
}

/* ---- TROUBLESHOOTING: pick a command, read the output, decide ---- */
const bidi = s => esc(s).replace(/[A-Za-z0-9_$\\][A-Za-z0-9_.:\-\\/$]*(?:[ ][A-Za-z0-9_$\\][A-Za-z0-9_.:\-\\/$]*)*/g, m => '<bdi>' + m.replace(/\.$/, '') + '</bdi>' + (m.endsWith('.') ? '.' : ''));
const splitWhere = c => { const m = /^([\s\S]*?)\s{2,}\(([^()]+)\)\s*$/.exec(c); return m ? [m[1], m[2]] : [c, '']; };
let openScen = null; const scenRun = {};
function resetScen(id) { const s = PR.SCENARIOS.find(x => x.id === id); scenRun[id] = { node: s.start, log: [], wrong: 0, steps: 0, done: false, tried: {} }; }
function renderTrouble(main) {
  const S = PR.SCENARIOS;
  if (!openScen) { const u = S.find(x => !state.scen[x.id]); openScen = (u || S[0]).id; }
  if (!scenRun[openScen]) resetScen(openScen);
  const sc = S.find(x => x.id === openScen), run = scenRun[openScen];
  const nDone = S.filter(x => state.scen[x.id]).length;
  let html = `
  <section class="topic-head">
    <div class="eyebrow he">תרגול מעשי · סימולטור תקלות</div>
    <h1>מרכז תקלות</h1>
    <p class="lead">תקלה אמיתית מהשטח. בכל שלב בוחרים איזו פקודה להריץ, קוראים את הפלט, ומחליטים מה הצעד הבא. בחירה לא יעילה לא נכשלת, היא רק מוסיפה צעד. המטרה היא להגיע לשורש הבעיה ולתקן אותה.</p>
    <div class="score"><div class="bar"><i style="width:${Math.round(nDone / S.length * 100)}%"></i></div><span class="num">${nDone}/${S.length} תקלות נפתרו</span></div>
  </section>
  <div class="scen-list">${S.map(x => `<button class="scen-pick${x.id === openScen ? ' on' : ''}${state.scen[x.id] ? ' solved' : ''}" data-pick="${x.id}"><span class="sp-top"><span class="lvl">${esc(T[x.topic] ? T[x.topic].label : '')}</span><span class="lvl">${esc(x.level)}</span>${state.scen[x.id] ? '<span class="done-badge">✓</span>' : ''}</span><b>${esc(x.title)}</b></button>`).join('')}</div>
  <article class="scen">
    <div class="scen-report"><div class="eyebrow he">הדיווח</div><p>${bidi(sc.symptom)}</p></div>
    <ol class="scen-log">`;
  for (const e of run.log) {
    html += `<li class="sl-${e.kind}"><div class="sl-cmd"><span class="sl-tag">${e.fix ? 'תיקון' : 'הרצתם'}</span>${(() => { const [c, w] = splitWhere(e.cmd); return `<pre dir="auto">${esc(c)}</pre>${w ? `<span class="so-where">${bidi(w)}</span>` : ''}`; })()}</div>${e.out ? `<pre class="sl-out" dir="ltr">${esc(e.out)}</pre>` : ''}<p class="sl-fb">${e.kind === 'good' || e.kind === 'win' ? '<b>✓</b> ' : e.kind === 'bad' ? '<b>✗</b> ' : ''}${bidi(e.fb)}</p></li>`;
  }
  html += `</ol>`;
  if (run.done) {
    html += `<div class="scen-done"><div class="eyebrow he">נפתר · ${run.steps} צעדים${run.wrong ? ', ' + run.wrong + ' בחירות לא יעילות' : ', בלי בחירות מיותרות'}</div><h3>מה למדנו</h3><p>${bidi(sc.summary)}</p>
      <div class="scen-actions"><button class="btn ghost" id="scenAgain">התחילו מחדש</button>${S.find(x => !state.scen[x.id]) ? '<button class="btn" id="scenNext">לתקלה הבאה</button>' : ''}<button class="btn ghost" data-go="${sc.topic}">לנושא ${esc(T[sc.topic].label)}</button></div></div>`;
  } else {
    const node = sc.nodes[run.node], keys = Object.keys(sc.nodes), at = keys.indexOf(run.node) + 1;
    html += `<div class="scen-q${node.fix ? ' is-fix' : ''}" id="scenQ">
      <div class="eyebrow he">שלב ${at} מתוך ${keys.length}${node.fix ? ' · תיקון' : ''}</div>
      <h3>${bidi(node.q)}</h3>
      <p class="scen-how">${node.fix ? 'בחרו את התיקון שאתם הייתם מבצעים.' : 'לחצו על פקודה כדי להריץ אותה ולראות את הפלט. אפשר לנסות יותר מאחת.'}</p>
      <div class="scen-opts">${node.opts.map((o, i) => { const tried = run.tried[run.node + i]; return `<button type="button" class="scen-opt" data-o="${i}"${tried ? ' disabled' : ''}><span class="so-act">${node.fix ? 'בחירה' : '▶ הרץ'}</span>${(() => { const [c, w] = splitWhere(o.cmd); return `<span class="so-cmd${/^[A-Za-z]/.test(c) ? ' mono' : ''}" dir="auto">${esc(c)}</span>${w ? `<span class="so-where">${bidi(w)}</span>` : ''}`; })()}${tried ? '<span class="so-tried">נוסה</span>' : ''}</button>`; }).join('')}</div>
    </div>`;
  }
  html += `</article>`;
  main.innerHTML = html;
  const scrollTo = el => { if (!el) return; try { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(); } };
  main.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { openScen = b.dataset.pick; if (!scenRun[openScen] || scenRun[openScen].done) resetScen(openScen); renderTrouble(main); scrollTo(main.querySelector('.scen-report')); });
  main.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  /* one delegated listener on the scenario: survives re-renders and catches taps on any part of an option */
  main.querySelector('.scen').addEventListener('click', ev => {
    const b = ev.target.closest('.scen-opt'); if (!b || b.disabled) return;
    const node = sc.nodes[run.node], i = +b.dataset.o, o = node.opts[i];
    run.steps++; run.tried[run.node + i] = true;
    const kind = o.win ? 'win' : o.good ? 'good' : o.bad ? 'bad' : 'meh';
    if (o.bad) run.wrong++;
    run.log.push({ cmd: o.cmd, out: o.out, fb: o.fb, kind, fix: !!node.fix });
    if (o.win) { run.done = true; state.scen[sc.id] = { steps: run.steps, wrong: run.wrong }; save(); buildSidebar(); }
    else if (o.next) run.node = o.next;
    renderTrouble(main);
    scrollTo(main.querySelector('.scen-log li:last-child'));
  });
  const again = main.querySelector('#scenAgain'); if (again) again.onclick = () => { resetScen(openScen); renderTrouble(main); };
  const nxt = main.querySelector('#scenNext'); if (nxt) nxt.onclick = () => { openScen = S.find(x => !state.scen[x.id]).id; resetScen(openScen); renderTrouble(main); window.scrollTo(0, 0); };
}

/* ---- HYPER-V HOME LAB ---- */
function renderLab(main) {
  const L = PR.LAB, steps = L.steps;
  const nDone = steps.filter((x, i) => state.lab[i]).length;
  main.innerHTML = `
  <section class="topic-head">
    <div class="eyebrow he">תרגול מעשי · Hyper-V</div>
    <h1>מעבדה ביתית</h1>
    <p class="lead">${esc(L.intro)}</p>
    <div class="score"><div class="bar"><i style="width:${Math.round(nDone / steps.length * 100)}%"></i></div><span class="num">${nDone}/${steps.length} שלבים בוצעו</span></div>
  </section>
  <section class="topo" aria-label="מבנה המעבדה">
    <div class="topo-host"><span class="topo-k">מחשב מארח</span><span dir="ltr">vSwitch ${esc(L.net.name)} (${esc(L.net.type)}) · ${esc(L.net.subnet)} · ${esc(L.net.host)}</span></div>
    <div class="topo-vms">${L.vms.map(v => `<div class="topo-vm"><b dir="ltr">${esc(v[0])}</b><span dir="ltr">${esc(v[1])}</span><small>${esc(v[2])}</small></div>`).join('')}</div>
  </section>
  <ol class="lab-steps">${steps.map((s, i) => `
    <li class="lab-step${state.lab[i] ? ' is-done' : ''}" data-i="${i}">
      <div class="lab-h"><span class="lab-n">${i + 1}</span><b>${esc(s.title)}</b><span class="lvl">${esc(s.where)}</span><label class="lab-check"><input type="checkbox" id="lab-${i}"${state.lab[i] ? ' checked' : ''}> ביצעתי</label></div>
      <p>${esc(s.goal)}</p>
      <div class="lab-block"><div class="desc"><span>פקודות</span><button class="copy">העתק</button></div><pre dir="ltr">${esc(s.cmds)}</pre></div>
      <div class="lab-block verify"><div class="desc"><span>בדיקה</span><button class="copy">העתק</button></div><pre dir="ltr">${esc(s.verify)}</pre></div>
      <p class="lab-note">${esc(s.note)}</p>
    </li>`).join('')}</ol>`;
  main.querySelectorAll('.lab-block .copy').forEach(b => b.onclick = () => { const t = b.closest('.lab-block').querySelector('pre'); navigator.clipboard.writeText(t.textContent).then(() => { b.textContent = 'הועתק'; setTimeout(() => b.textContent = 'העתק', 1200); }).catch(() => { const r = document.createRange(); r.selectNodeContents(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }); });
  main.querySelectorAll('.lab-check input').forEach(cb => cb.onchange = () => { const i = +cb.closest('.lab-step').dataset.i; state.lab[i] = cb.checked; save(); cb.closest('.lab-step').classList.toggle('is-done', cb.checked); const n = steps.filter((x, k) => state.lab[k]).length; main.querySelector('.score .bar i').style.width = Math.round(n / steps.length * 100) + '%'; main.querySelector('.score .num').textContent = `${n}/${steps.length} שלבים בוצעו`; buildSidebar(); });
}

/* ---- TEAM: progress codes, since a static page has no server ---- */
function summary() {
  const q = {}; for (const t in T) { const x = qTotal(t); if (x.d) q[t] = [x.d, x.r]; }
  return { v: 1, n: state.name || '', d: new Date().toISOString().slice(0, 10), q, l: PR.LESSONS.filter(l => state.lessons[l.id]).length, m: Object.values(state.missions).filter(m => m.done).length, s: PR.SCENARIOS.filter(x => state.scen[x.id]).length, b: PR.LAB.steps.filter((x, i) => state.lab[i]).length, z: EXT.teamStats ? EXT.teamStats() : null, x: EXT.irStats ? EXT.irStats() : null };
}
function myCode() { return 'WSL1.' + btoa(unescape(encodeURIComponent(JSON.stringify(summary())))); }
/* Behind the login server (server/), sync.js reads this to show the team table on the admin page:
   the same numbers as the progress code, plus the totals they are counted against. */
window.WSA_SUMMARY = () => Object.assign(summary(), { tot: { l: PR.LESSONS.length, m: PSX.TASKS.length, s: PR.SCENARIOS.length, b: PR.LAB.steps.length, topics: Object.keys(T).map(t => [t, T[t].label, T[t].quiz.length]) } });
function readCode(c) { const m = /WSL1\.([A-Za-z0-9+/=]+)/.exec(c); if (!m) return null; try { const d = JSON.parse(decodeURIComponent(escape(atob(m[1])))); return d && d.v === 1 ? d : null; } catch (e) { return null; } }
let teamCodes = '';
function renderTeam(main) {
  const tids = Object.keys(T);
  main.innerHTML = `
  <section class="topic-head">
    <div class="eyebrow he">צוות · התקדמות</div>
    <h1>צוות והתקדמות</h1>
    <p class="lead">${SERVED ? 'ההתקדמות שלכם נשמרת אוטומטית בשרת, ומנהל המערכת רואה את כל הצוות בדף הניהול. הקודים כאן נשארו בשביל מי שעובד עם הקובץ האופליין.' : 'האתר עובד בלי שרת, ולכן ההתקדמות נשמרת רק בדפדפן של כל עובד. כדי לראות את הצוות, כל עובד מעתיק כאן את קוד ההתקדמות שלו ושולח אותו, ואתם מדביקים את כל הקודים בסיכום הצוות.'}</p>
  </section>
  <section class="team-card">
    <h2>הקוד שלי</h2>
    <label class="field"><span>השם שיופיע בסיכום</span><input id="teamName" type="text" value="${esc(state.name || '')}" placeholder="למשל: יוסי, תמיכה"></label>
    <div class="code-row"><textarea id="myCode" readonly rows="3" dir="ltr"></textarea><button class="btn" id="copyCode">העתק קוד</button></div>
    <p class="sub" id="copyMsg"></p>
  </section>
  <section class="team-card">
    <h2>סיכום צוות</h2>
    <p class="sub">הדביקו קודים, אחד בכל שורה. אפשר להדביק גם הודעת מייל שלמה, הקודים יימצאו בתוכה.</p>
    <textarea id="teamIn" rows="5" dir="ltr" placeholder="WSL1.eyJ2Ijox...">${esc(teamCodes)}</textarea>
    <div class="flow-ctl"><button class="btn" id="teamGo">הצג טבלה</button><button class="btn ghost" id="teamMe">הוסף את הקוד שלי</button></div>
    <div id="teamOut"></div>
  </section>`;
  const nameEl = main.querySelector('#teamName'), codeEl = main.querySelector('#myCode');
  const refresh = () => { codeEl.value = myCode(); };
  refresh();
  nameEl.oninput = () => { state.name = nameEl.value.trim().slice(0, 40); save(); refresh(); };
  main.querySelector('#copyCode').onclick = () => { navigator.clipboard.writeText(codeEl.value).then(() => { main.querySelector('#copyMsg').textContent = 'הקוד הועתק. שלחו אותו למנהל הצוות.'; }).catch(() => { codeEl.select(); main.querySelector('#copyMsg').textContent = 'הקוד מסומן. העתיקו עם Ctrl+C.'; }); };
  const tin = main.querySelector('#teamIn');
  main.querySelector('#teamMe').onclick = () => { tin.value = (tin.value.trim() + '\n' + myCode()).trim(); teamCodes = tin.value; };
  main.querySelector('#teamGo').onclick = () => {
    teamCodes = tin.value;
    const rows = (tin.value.match(/WSL1\.[A-Za-z0-9+/=]+/g) || []).map(readCode).filter(Boolean);
    const out = main.querySelector('#teamOut');
    if (!rows.length) { out.innerHTML = '<p class="sub">לא נמצאו קודים תקינים. קוד מתחיל ב-WSL1.</p>'; return; }
    const pctCell = (d, t) => { const x = d.q[t]; if (!x) return '<td class="num muted">–</td>'; const p = Math.round(x[1] / T[t].quiz.length * 100); return `<td class="num"><span class="pbar"><i style="width:${p}%"></i></span>${p}%</td>`; };
    out.innerHTML = `<div class="table-wrap"><table class="team-table"><thead><tr><th>שם</th><th>עדכון</th><th>שיעורים</th><th>משימות</th><th>תקלות</th><th>מעבדה</th>${EXT.teamStats ? '<th>AZ-104</th>' : ''}${EXT.irStats ? '<th>חקירות</th>' : ''}${tids.map(t => `<th>${esc(T[t].label)}</th>`).join('')}</tr></thead><tbody>${rows.map(d => `<tr><td>${esc(d.n || 'ללא שם')}</td><td class="num">${esc(d.d)}</td><td class="num">${d.l}/${PR.LESSONS.length}</td><td class="num">${d.m}/${PSX.TASKS.length}</td><td class="num">${d.s}/${PR.SCENARIOS.length}</td><td class="num">${d.b}/${PR.LAB.steps.length}</td>${EXT.teamStats ? `<td class="num">${d.z ? `${d.z[0]}/${d.z[2] || 20} · ${d.z[1] == null ? '–' : d.z[1] + '%'}` : '–'}</td>` : ''}${EXT.irStats ? `<td class="num">${Array.isArray(d.x) ? `${d.x[0]}/${d.x[2] || 5} · ${d.x[1]}★` : '–'}</td>` : ''}${tids.map(t => pctCell(d, t)).join('')}</tr>`).join('')}</tbody></table></div><p class="sub">אחוז = תשובות נכונות מתוך כל השאלות בנושא.${EXT.teamStats ? ' AZ-104 = מעבדות שנפתרו · הציון הטוב ביותר במבחן תרגול.' : ''}${EXT.irStats ? ' חקירות = תיקים שנפתרו · כוכבים.' : ''}</p>`;
  };
  if (teamCodes) main.querySelector('#teamGo').click();
}

/* ---- boot ---- */
document.getElementById('menuBtn').onclick = () => document.body.classList.toggle('sb-open');
document.getElementById('scrim').onclick = closeSidebar;
document.getElementById('brand').onclick = () => go('home');
buildSidebar();
render();
window.__wsaGo = go;
})();
