/* az-app.js: the AZ-104 track in the site's UI: a dashboard, the five study modules, the
   troubleshooting labs, a free Cloud Shell, the practice exam and a review page.
   It registers its pages in window.WSA_EXT before app.js boots; app.js puts them in the sidebar
   and calls render(main, api). Progress is kept per viewer in localStorage (key wsa3-az). */
(function (G) {
'use strict';
const AZ = G.AZ, PSX = G.PSX;
if (!AZ || !PSX || !AZ.LABS) return;
const EXT = G.WSA_EXT = G.WSA_EXT || {};
EXT.nav = EXT.nav || []; EXT.pages = EXT.pages || {}; EXT.icons = EXT.icons || {}; EXT.alias = EXT.alias || {};

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const DK = ['A', 'B', 'C', 'D', 'E'];
const DOM = AZ.DOMAINS;
const LEVEL = { 1: 'בסיסי', 2: 'בינוני', 3: 'מתקדם' };
const HINT_COST = [5, 5, 10];
let API = null;
const go = id => API && API.go(id);
const bidi = s => (API ? API.bidi(s) : esc(s));
const ic = name => (API ? API.iconSvg(name) : '');
const mmss = ms => { const t = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0'); };
const fmtDate = t => { const d = new Date(t); return `${d.getDate()}.${d.getMonth() + 1} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const SIM_NOTE = '<div class="az-sim" role="note"><b>סימולציה לימודית.</b> הפקודות רצות על סביבת מעבדה מדומה בתוך הדפדפן. שום דבר לא נשלח ל-Azure, ואין צורך במינוי או בסיסמה.</div>';

/* ======================================================================== persistence */
const KEY = 'wsa3-az';
const blank = () => ({ v: 1, labs: {}, active: null, exam: { active: null, history: [], q: {} }, days: [], cmds: {}, lastModule: 'A', shell: null });
let S = blank();
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.v === 1) { S = Object.assign(blank(), s); S.exam = Object.assign(blank().exam, s.exam || {}); } } catch (e) { /* private window: start fresh */ }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { try { S.shell = null; localStorage.setItem(KEY, JSON.stringify(S)); } catch (e2) { /* storage unavailable */ } } }
let saveTimer = null;
const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 500); };
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function touchDay() { const t = dayKey(new Date()); if (!S.days.includes(t)) { S.days.push(t); if (S.days.length > 400) S.days = S.days.slice(-400); } }
function streak() { const set = new Set(S.days); const d = new Date(); if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1); let n = 0; while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); } return n; }
/* commands that ran without an error count as learned */
function cmdKey(src) {
  const t = src.trim().replace(/^\$[\w:]+\s*=\s*/, '').replace(/^\(/, ''); const w = t.split(/\s+/);
  if (/^az$/i.test(w[0])) { const path = []; for (const x of w.slice(1)) { if (x.startsWith('-') || /^["'$(]/.test(x)) break; path.push(x.toLowerCase()); } for (let n = Math.min(path.length, 5); n >= 1; n--) { const p = path.slice(0, n).join(' '); if (AZ.CMDS[p]) return 'az ' + p; } return null; }
  if (/^[A-Za-z]+-Az[A-Za-z]+$/.test(w[0])) { const def = PSX.CMDS_LC[w[0].toLowerCase()]; return def ? def.name : null; }
  return null;
}
function noteCmds(src, res) { if (!res || (res.display || []).some(d => d.k === 'err')) return; for (const part of src.split(/\n|;|\|/)) { const k = cmdKey(part); if (k) S.cmds[k] = (S.cmds[k] || 0) + 1; } }

/* ======================================================================== derived stats */
const labRec = id => S.labs[id] || { attempts: [], best: null };
const solved = id => labRec(id).attempts.some(a => a.flags && a.flags.solved);
const solvedCount = () => AZ.LABS.filter(d => solved(d.id)).length;
function stats() {
  const tried = AZ.LABS.filter(d => labRec(d.id).attempts.length);
  const bests = tried.map(d => labRec(d.id).best || 0);
  const firsts = tried.filter(d => { const a = labRec(d.id).attempts[0]; return a.flags.solved && a.flags.firstTry; }).length;
  const solvedAtt = tried.flatMap(d => labRec(d.id).attempts.filter(a => a.flags.solved));
  const exams = S.exam.history.filter(h => h.mode === 'quick' || h.mode === 'full');
  const bestExam = exams.length ? Math.max(...exams.map(h => h.pct)) : null;
  const labPart = AZ.LABS.reduce((a, d) => a + (labRec(d.id).best || 0), 0) / AZ.LABS.length;
  const overall = Math.round(labPart * 0.7 + (bestExam || 0) * 0.3);
  const per = {};
  for (const k of DK) {
    const labs = AZ.LABS.filter(d => d.domain === k); const t = labs.filter(d => labRec(d.id).attempts.length);
    const labAvg = t.length ? t.reduce((a, d) => a + (labRec(d.id).best || 0), 0) / t.length : null;
    let r = 0, n = 0; for (const h of S.exam.history) { const p = h.per && h.per[k]; if (p && p.total) { r += p.right; n += p.total; } }
    const exam = n ? r / n * 100 : null;
    const parts = [labAvg, exam].filter(x => x != null);
    per[k] = { labs: labs.length, solved: labs.filter(d => solved(d.id)).length, labAvg, exam, examN: n, score: parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : null };
  }
  const sc = solvedCount(), avgBest = bests.length ? Math.round(bests.reduce((a, b) => a + b, 0) / bests.length) : null;
  let level = 'Beginner', next = `ל-Intermediate: ${Math.max(0, 5 - sc)} מעבדות פתורות נוספות וממוצע 60 ומעלה`;
  if (sc >= 5 && (avgBest || 0) >= 60) { level = 'Intermediate'; next = `ל-Advanced: ${Math.max(0, 14 - sc)} מעבדות נוספות, ממוצע 80 ומעלה ומבחן תרגול של 80% ומעלה`; }
  if (sc >= 14 && (avgBest || 0) >= 80 && (bestExam || 0) >= 80) { level = 'Advanced'; next = 'הרמה הגבוהה במסלול. המשיכו לתרגל מבחנים מלאים.'; }
  return { tried: tried.length, solved: sc, avgBest, firstPct: tried.length ? Math.round(firsts / tried.length * 100) : null, avgMs: solvedAtt.length ? solvedAtt.reduce((a, x) => a + x.ms, 0) / solvedAtt.length : null, bestExam, lastExam: S.exam.history[S.exam.history.length - 1] || null, overall, per, level, next, streak: streak(), cmds: Object.keys(S.cmds).length };
}
function recommendLab() {
  const st = stats(); const order = DK.slice().sort((a, b) => (st.per[a].score == null ? -1 : st.per[a].score) - (st.per[b].score == null ? -1 : st.per[b].score));
  for (const k of order) { const d = AZ.LABS.find(x => x.domain === k && !solved(x.id)); if (d) return { def: d, why: st.per[k].score == null ? 'עוד לא תרגלתם את התחום הזה' : 'זה התחום החלש ביותר שלכם כרגע' }; }
  const low = AZ.LABS.slice().sort((a, b) => (labRec(a.id).best || 0) - (labRec(b.id).best || 0))[0];
  return { def: low, why: 'הציון הנמוך ביותר שלכם במעבדות' };
}

/* ======================================================================== shared bits */
EXT.icons.cloud = '<path d="M7 18h10a4 4 0 0 0 .7-7.94A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 7 18z"/>';
EXT.icons.exam = '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>';
EXT.icons.review = '<path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.7"/><path d="M4 4v4.7h4.7M12 8v4l3 2"/>';
EXT.icons.play = '<path d="M8 5v14l11-7z"/>';
const crumbs = list => `<nav class="az-crumbs" aria-label="מיקום">${list.map((c, i) => i < list.length - 1 && c[1] ? `<button class="linkbtn" data-go="${c[1]}">${esc(c[0])}</button>` : `<span>${esc(c[0])}</span>`).join('<span class="az-sep" aria-hidden="true">‹</span>')}</nav>`;
const ltr = s => `<bdi dir="ltr">${s}</bdi>`;
const chip = (text, kind) => `<span class="az-chip${kind ? ' az-chip-' + kind : ''}">${text}</span>`;
function wireGo(root) { root.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => go(b.dataset.go); }); }
function copyBtn(btn, text) { const done = () => { const t = btn.textContent; btn.textContent = 'הועתק'; setTimeout(() => { btn.textContent = t; }, 1300); }; try { navigator.clipboard.writeText(text).then(done).catch(() => selectFallback(btn)); } catch (e) { selectFallback(btn); } }
function selectFallback(btn) { const pre = btn.closest('.cmd') && btn.closest('.cmd').querySelector('pre'); if (pre) { const r = document.createRange(); r.selectNodeContents(pre); const s = getSelection(); s.removeAllRanges(); s.addRange(r); btn.textContent = 'סומן. Ctrl+C'; } }
/* a two-click confirmation built into the button, since the page can't show dialogs */
function armed(btn, label, fn) { btn.onclick = () => { if (btn._armed) { btn._armed = false; btn.textContent = btn._label; fn(); return; } btn._label = btn.textContent; btn._armed = true; btn.textContent = label; setTimeout(() => { if (btn._armed) { btn._armed = false; btn.textContent = btn._label; } }, 3500); }; }
/* horizontal bar with the value at its tip */
function bar(value, max, label) { const pct = value == null ? 0 : Math.max(0, Math.min(100, value / max * 100)); return `<span class="az-bar" role="img" aria-label="${esc(label || '')} ${value == null ? 'אין נתונים' : value + ' מתוך ' + max}" title="${esc(label || '')}: ${value == null ? 'אין נתונים' : value + '/' + max}"><i style="width:${pct}%"></i></span>`; }
const strength = s => (s == null ? chip('אין נתונים', 'muted') : s >= 80 ? chip('חזק', 'ok') : s >= 60 ? chip('בינוני', 'warn') : chip('לחיזוק', 'bad'));

/* ======================================================================== architecture diagrams */
const DG = {
  vm: 'M4 5h16v10H4zM9 19h6M12 15v4',
  disk: 'M5 7c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 7v10c0 1.7 3.1 3 7 3s7-1.3 7-3V7',
  app: 'M4 5h16v14H4zM4 9h16M9 13l-2 2 2 2M15 13l2 2-2 2',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c1.4-3.3 4.3-5 7.5-5s6.1 1.7 7.5 5',
  identity: 'M4 6h16v12H4zM9 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.5 16.5c.5-1.3 1.4-2 2.5-2s2 .7 2.5 2M14 10h4M14 13h3',
  kv: 'M7.5 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM11 12h9M17 12v3M20 12v2',
  storage: 'M4 5h16v4H4zM4 10h16v4H4zM4 15h16v4H4zM7 7h.01M7 12h.01M7 17h.01',
  law: 'M4 4h16v16H4zM7 15l3-3 3 2 4-5',
  alert: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 20.5h4',
  ag: 'M4 6h16v12H4zM4 7l8 6 8-6',
  dcr: 'M4 5h16l-6 7v6l-4 2v-8z',
  rsv: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM9 12l2 2 4-4',
  internet: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.4 2.5 3.5 5.5 3.5 9s-1.1 6.5-3.5 9c-2.4-2.5-3.5-5.5-3.5-9s1.1-6.5 3.5-9z',
  office: 'M4 20V6l8-3v17M12 9h8v11M7 9h2M7 13h2M15 13h2M15 16h2M2 20h20',
  vnet: 'M7 7l-4 5 4 5M17 7l4 5-4 5M9.5 12h.01M12 12h.01M14.5 12h.01',
  subnet: 'M4 4h16v16H4zM4 12h16M12 4v16',
  pip: 'M12 21s7-6.1 7-11.5a7 7 0 0 0-14 0C5 14.9 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  nsg: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM8.5 12h7',
  firewall: 'M3 5h18v14H3zM3 10h18M3 15h18M9 5v5M15 10v5M9 15v4',
  route: 'M12 3v18M12 6h6l2 2-2 2h-6M12 13H6l-2 2 2 2h6',
  lb: 'M12 4v5M12 9l-6 7M12 9v7M12 9l6 7M4.5 17h3v3h-3zM10.5 17h3v3h-3zM16.5 17h3v3h-3z',
  vpngw: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3M12 15v2',
  pe: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  dns: 'M4 6h16M4 12h16M4 18h16M7 6h.01M7 12h.01M7 18h.01',
};
function diagramSvg(g, title) {
  if (!g) return '';
  const nodes = {}; (g.nodes || []).forEach(n => { nodes[n.id] = n; });
  const P = [];
  for (const gr of g.groups || []) {
    P.push(`<rect x="${gr.x}" y="${gr.y}" width="${gr.w}" height="${gr.h}" rx="8" class="dg-group dg-g-${gr.kind || 'rg'}"/>`);
    P.push(`<text x="${gr.x + 10}" y="${gr.y + 16}" class="dg-glabel" direction="ltr" text-anchor="start">${esc(gr.label)}</text>`);
  }
  for (const e of g.edges || []) {
    const a = nodes[e[0]], b = nodes[e[1]]; if (!a || !b) continue;
    /* leave each node through the edge of its footprint: the tile sideways or upward, and below
       its labels downward, so arrows never cross a node's text */
    const ax = a.x, ay = a.y - 8, bx = b.x, by = b.y - 8; const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1; const ux = dx / len, uy = dy / len;
    const reach = (n, vx, vy) => { const tx = Math.abs(vx) > 1e-6 ? 27 / Math.abs(vx) : Infinity; const ty = vy > 1e-6 ? ((n.sub ? 52 : 38) + 8) / vy : vy < -1e-6 ? 27 / -vy : Infinity; return Math.min(tx, ty); };
    const t1 = reach(a, ux, uy), t2 = reach(b, -ux, -uy) + 3;
    const x1 = ax + ux * t1, y1 = ay + uy * t1, x2 = bx - ux * t2, y2 = by - uy * t2;
    P.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="dg-edge${e[3] === 'dashed' ? ' dg-dashed' : ''}" marker-end="url(#dgArrow)"/>`);
    if (e[2]) { const w = e[2].length * 6.4 + 10; const side = Math.abs(ux) < 0.35; /* a short vertical arrow keeps its label beside it, not on it */ const mx = (x1 + x2) / 2 + (side ? w / 2 + 6 : 0), my = (y1 + y2) / 2 + (side ? 5 : -7); P.push(`<rect x="${(mx - w / 2).toFixed(1)}" y="${(my - 10).toFixed(1)}" width="${w.toFixed(1)}" height="15" rx="4" class="dg-elabel-bg"/><text x="${mx.toFixed(1)}" y="${(my + 1).toFixed(1)}" class="dg-elabel" text-anchor="middle">${esc(e[2])}</text>`); }
  }
  for (const n of g.nodes || []) {
    P.push(`<rect x="${n.x - 22}" y="${n.y - 30}" width="44" height="44" rx="11" class="dg-tile"/><g transform="translate(${n.x - 12} ${n.y - 20})"><path d="${DG[n.kind] || DG.vm}" class="dg-ic"/></g><text x="${n.x}" y="${n.y + 30}" class="dg-label" text-anchor="middle">${esc(n.label)}</text>${n.sub ? `<text x="${n.x}" y="${n.y + 44}" class="dg-sub" text-anchor="middle" direction="ltr">${esc(n.sub)}</text>` : ''}`);
  }
  return `<figure class="az-diagram"><div class="az-diagram-scroll"><svg viewBox="0 0 ${g.w} ${g.h}" role="img" aria-label="${esc(title || 'תרשים הסביבה')}" style="max-width:${g.w}px"><defs><marker id="dgArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="dg-arrow"/></marker></defs>${P.join('')}</svg></div><figcaption>${esc(title || '')}</figcaption></figure>`;
}

AZ.diagramSvg = diagramSvg;

/* ======================================================================== DASHBOARD */
function renderDash(main) {
  const st = stats(); const rec = recommendLab(); const active = S.active && AZ.LAB[S.active.id];
  const hist = [];
  for (const d of AZ.LABS) for (const a of labRec(d.id).attempts) hist.push({ at: a.at, kind: 'lab', id: d.id, name: d.title, score: a.total, ms: a.ms, a });
  for (const h of S.exam.history) hist.push({ at: h.at, kind: 'exam', name: AZ.EXAM.modes[h.mode].label + (h.domain ? ' · ' + h.domain : ''), score: h.pct, ms: h.ms, h });
  hist.sort((x, y) => y.at - x.at);
  main.innerHTML = `
  ${crumbs([['בית', 'home'], ['AZ-104']])}
  <header class="az-blade-head">
    <span class="az-blade-ic">${ic('cloud')}</span>
    <div class="az-blade-t"><h1>לוח AZ-104</h1><div class="az-blade-sub">Microsoft Azure Administrator · הכנה לבחינה דרך תקלות אמיתיות</div></div>
  </header>
  <div class="az-cmdbar" role="toolbar" aria-label="פעולות">
    <button class="az-cmd" data-act="start">${ic('play')}<span>התחלת מעבדה</span></button>
    <button class="az-cmd" data-act="continue">${ic('review')}<span>${active ? 'המשך המעבדה ' + esc(S.active.id) : 'המשך למידה'}</span></button>
    <button class="az-cmd" data-act="exam">${ic('exam')}<span>${S.exam.active ? 'המשך המבחן' : 'מבחן תרגול'}</span></button>
    <button class="az-cmd" data-act="review">${ic('wrench')}<span>חזרה על טעויות</span></button>
  </div>
  ${SIM_NOTE}
  <section class="az-overview">
    <div class="az-hero-fig">
      <div class="az-hero-l">ציון כללי</div>
      <div class="az-hero-n">${st.overall}<small>/100</small></div>
      <div class="az-hero-meter">${bar(st.solved, AZ.LABS.length, 'מעבדות שנפתרו')}<span>${st.solved} מתוך ${AZ.LABS.length} מעבדות נפתרו</span></div>
      <p class="az-fine">70% מהציון: ממוצע הציון הטוב ביותר בכל 20 המעבדות. 30%: המבחן הטוב ביותר (סימולציה קצרה או מלאה).</p>
    </div>
    <dl class="az-ess">
      <div><dt>רמה</dt><dd>${st.level}<small>${esc(st.next)}</small></dd></div>
      <div><dt>רצף ימי לימוד</dt><dd>${st.streak} ${st.streak === 1 ? 'יום' : 'ימים'}</dd></div>
      <div><dt>הצלחה בניסיון ראשון</dt><dd>${st.firstPct == null ? '–' : st.firstPct + '%'}<small>אבחנה נכונה בפעם הראשונה ותקלה שנפתרה</small></dd></div>
      <div><dt>זמן ממוצע לפתרון</dt><dd class="az-num">${st.avgMs == null ? '–' : mmss(st.avgMs)}</dd></div>
      <div><dt>ציון ממוצע במעבדות שניסיתם</dt><dd>${st.avgBest == null ? '–' : st.avgBest}</dd></div>
      <div><dt>מבחן אחרון</dt><dd>${st.lastExam ? st.lastExam.pct + '%<small>' + esc(AZ.EXAM.modes[st.lastExam.mode].label) + '</small>' : '–'}</dd></div>
      <div><dt>פקודות שהרצתם בהצלחה</dt><dd>${st.cmds}<small>פקודות az ו-Az PowerShell שונות</small></dd></div>
      <div><dt>מעבדות שניסיתם</dt><dd>${st.tried} מתוך ${AZ.LABS.length}</dd></div>
    </dl>
  </section>
  <section class="az-card">
    <div class="az-card-h"><h2>חוזק לפי תחום</h2><span class="az-fine">ממוצע של הציון הטוב במעבדות התחום ושל התשובות במבחנים</span></div>
    <div class="az-domains">${DK.map(k => { const p = st.per[k]; return `<button class="az-drow" data-go="az-${k.toLowerCase()}"><span class="az-dl"><b>${k}</b> ${esc(DOM[k].he)}<small>${ltr(DOM[k].weight)}</small></span>${bar(p.score, 100, DOM[k].he)}<span class="az-dv">${p.score == null ? '–' : p.score}</span>${strength(p.score)}<span class="az-dm">מעבדות ${p.solved}/${p.labs}${p.examN ? ' · מבחנים ' + Math.round(p.exam) + '%' : ''}</span></button>`; }).join('')}</div>
  </section>
  <section class="az-card az-next">
    <div><div class="az-eyebrow">המעבדה הבאה שכדאי לפתור</div><h2>${esc(rec.def.id)} · ${esc(rec.def.title)}</h2><p class="az-muted">${esc(rec.why)}. ${esc(DOM[rec.def.domain].he)}, רמה ${LEVEL[rec.def.level]}, כ-${rec.def.minutes} דקות.</p></div>
    <button class="btn" data-lab="${rec.def.id}">התחלה</button>
  </section>
  <section>
    <h2>מודולי לימוד</h2>
    <div class="az-mods">${AZ.MODULES.map(m => `<button class="az-mod" data-go="${m.key}"><span class="az-mod-k">${m.id}</span><span class="az-mod-t"><b>${esc(m.title)}</b><small>${esc(m.en)}</small></span><span class="az-mod-w">${ltr(m.weight)}</span><span class="az-mod-p">${st.per[m.id].solved}/${st.per[m.id].labs} מעבדות</span></button>`).join('')}</div>
  </section>
  <section>
    <h2>היסטוריית תרגילים</h2>
    ${hist.length ? `<div class="table-wrap"><table class="team-table az-hist"><thead><tr><th>מתי</th><th>סוג</th><th>תרגיל</th><th>ציון</th><th>זמן</th><th>פרטים</th></tr></thead><tbody>${hist.slice(0, 14).map(r => `<tr><td class="num">${fmtDate(r.at)}</td><td>${r.kind === 'lab' ? 'מעבדה' : 'מבחן'}</td><td>${r.kind === 'lab' ? `<button class="linkbtn" data-lab="${r.id}">${esc(r.id)}</button> ${esc(r.name)}` : esc(r.name)}</td><td class="num">${r.score}${r.kind === 'exam' ? '%' : ''}</td><td class="num">${mmss(r.ms || 0)}</td><td>${r.kind === 'lab' ? [r.a.flags.solved ? chip('נפתר', 'ok') : chip('לא נפתר', 'bad'), r.a.flags.solved ? (r.a.flags.safe ? chip('תיקון בטוח', 'ok') : chip('תיקון עם סיכון', 'warn')) : '', r.a.flags.firstTry ? chip('אבחנה ראשונה', 'muted') : ''].join(' ') : `${r.h.right}/${r.h.total} נכונות`}</td></tr>`).join('')}</tbody></table></div>` : `<div class="az-empty"><b>עוד אין פעילות.</b> כל מעבדה שתגישו וכל מבחן שתסיימו יופיעו כאן, עם ציון, זמן ומה הלך טוב. <button class="linkbtn" data-lab="${rec.def.id}">התחילו ב-${esc(rec.def.id)}</button> או <button class="linkbtn" data-go="az-exam">במבחן קצר</button>.</div>`}
  </section>`;
  wireGo(main);
  main.querySelectorAll('[data-lab]').forEach(b => { b.onclick = () => startLab(b.dataset.lab); });
  main.querySelector('[data-act="start"]').onclick = () => go('az-labs');
  main.querySelector('[data-act="continue"]').onclick = () => { if (S.active && AZ.LAB[S.active.id]) go('az-lab'); else go('az-' + (S.lastModule || 'A').toLowerCase()); };
  main.querySelector('[data-act="exam"]').onclick = () => go('az-exam');
  main.querySelector('[data-act="review"]').onclick = () => go('az-review');
}

/* ======================================================================== MODULES */
let pendingShell = null;
function renderModule(main, key) {
  const m = AZ.MODULE[key]; S.lastModule = m.id; saveSoon();
  const labs = m.labs.map(id => AZ.LAB[id]).filter(Boolean);
  const qn = AZ.EXAM.QS.filter(q => q.d === m.id).length;
  main.innerHTML = `
  ${crumbs([['AZ-104', 'az'], ['מודולי לימוד'], [m.id + ' · ' + m.title]])}
  <nav class="az-modtabs" aria-label="מודולים">${AZ.MODULES.map(x => `<button data-go="${x.key}" aria-current="${x.id === m.id ? 'page' : 'false'}"><b>${x.id}</b><span>${esc(x.title)}</span></button>`).join('')}</nav>
  <section class="topic-head">
    <div class="eyebrow">Domain ${m.id} · ${esc(m.en)} · ${m.weight}</div>
    <h1>${esc(m.title)}</h1>
    <p class="lead">${esc(m.lead)}</p>
  </section>
  <section>
    <h2>מה נבדק בבחינה</h2>
    <div class="az-skills">${m.skills.map(s => `<div class="az-skill"><h3>${esc(s[1])}</h3><div class="az-skill-en" dir="ltr">${esc(s[0])}</div><ul dir="ltr">${s[2].map(b => `<li>${esc(b)}</li>`).join('')}</ul></div>`).join('')}</div>
    <p class="az-fine">לפי מדריך הבחינה הרשמי של AZ-104 (Skills measured as of April 17, 2026).</p>
  </section>
  <section><h2>מושגי יסוד</h2><div class="concepts">${m.concepts.map((c, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(c[0])}<span class="en">${esc(c[1])}</span></summary><div class="body">${c[2]}</div></details>`).join('')}</div></section>
  <section class="flow"><h2>${esc(m.flow.title)}</h2>
    <div class="steps">${m.flow.steps.map((s, i) => `<div class="step" data-i="${i}"><span class="n">${String(i + 1).padStart(2, '0')}</span><b>${esc(s[0])}</b></div>`).join('')}</div>
    <div class="flow-ctl"><button class="btn" id="flowNext">הצעד הבא</button><button class="btn ghost" id="flowReset">התחל מחדש</button></div>
    <p class="flow-note" id="flowNote">לחצו ״הצעד הבא״ כדי לעבור על התהליך שלב אחר שלב.</p>
  </section>
  <section><h2>פקודות</h2>
    <p class="sub">הכפתור ״הרץ ב-Cloud Shell״ מריץ את הפקודה על סביבת המעבדה החופשית. פקודות שהסימולציה לא מכסה מסומנות ״Azure אמיתי״.</p>
    <div class="cmds">${m.cmds.map((c, i) => moduleCmd(c, i)).join('')}</div>
  </section>
  <section><h2>מלכודות נפוצות בבחינה</h2><ul class="az-tips">${m.tips.map(t => `<li>${t}</li>`).join('')}</ul></section>
  <section><h2>מעבדות תקלות בתחום</h2><div class="az-labcards">${labs.map(labCard).join('')}</div>
    <div class="az-row az-gap"><button class="btn ghost" id="domPractice">תרגול ${qn} שאלות מבחן בתחום ${m.id}</button></div>
  </section>`;
  wireGo(main);
  wireLabCards(main);
  /* flow stepper */
  let step = -1; const steps = [...main.querySelectorAll('.flow .step')], note = main.querySelector('#flowNote');
  const show = () => { steps.forEach((s, i) => s.classList.toggle('on', i <= step)); if (step >= 0) note.innerHTML = `<b>${esc(m.flow.steps[step][0])}:</b> ${m.flow.steps[step][1]}`; main.querySelector('#flowNext').disabled = step >= steps.length - 1; };
  main.querySelector('#flowNext').onclick = () => { step = Math.min(steps.length - 1, step + 1); show(); };
  main.querySelector('#flowReset').onclick = () => { step = -1; steps.forEach(s => s.classList.remove('on')); note.textContent = 'לחצו ״הצעד הבא״ כדי לעבור על התהליך שלב אחר שלב.'; main.querySelector('#flowNext').disabled = false; };
  main.querySelectorAll('.cmd').forEach(el => {
    const src = m.cmds[+el.dataset.i][1];
    const run = el.querySelector('.runbtn'); if (run) run.onclick = () => { pendingShell = src; go('az-shell'); };
    el.querySelector('.copy').onclick = e => copyBtn(e.currentTarget, src);
  });
  main.querySelector('#domPractice').onclick = () => startExam({ mode: 'domain', domain: m.id });
}
function moduleCmd(c, i) {
  const params = c[3] && c[3].length ? `<dl class="params">${c[3].map(p => `<dt><code>${esc(p[0])}</code></dt><dd>${esc(p[1])}</dd>`).join('')}</dl>` : '';
  const runnable = AZ.cmdSupported(c[1]);
  const act = runnable ? '<button class="runbtn" title="הרץ על סביבת המעבדה">▶ הרץ ב-Cloud Shell</button>' : '<span class="realonly" title="הסימולציה לא מכסה את הפקודה הזו. היא רצה רק ב-Azure אמיתי.">Azure אמיתי</span>';
  return `<div class="cmd" data-i="${i}"><div class="desc"><span>${esc(c[0])}</span><span class="cmd-actions">${act}<button class="copy">העתק</button></span></div><pre>${esc(c[1])}</pre>${c[2] ? `<div class="cexp"><p>${c[2]}</p>${params}</div>` : ''}</div>`;
}

/* ======================================================================== LAB CATALOG */
let labFilter = { d: 'all', s: 'all' };
function labCard(d) {
  const r = labRec(d.id), isSolved = solved(d.id), isActive = S.active && S.active.id === d.id;
  return `<article class="az-labcard${isSolved ? ' is-solved' : ''}">
    <div class="az-labcard-top"><span class="az-id">${esc(d.id)}</span><span>${esc(DOM[d.domain].he)}</span><span class="az-lvl az-lvl-${d.level}">${LEVEL[d.level]}</span></div>
    <h3>${esc(d.title)}</h3>
    <p>${bidi((d.ticket.text.match(/^.*?[.!?](?=\s|$)/) || [d.ticket.text])[0])}</p>
    <div class="az-labcard-foot"><span class="az-fine">כ-${d.minutes} דק׳ · ${d.variants.length} גרסאות תקלה${r.attempts.length ? ' · ' + r.attempts.length + ' ניסיונות' : ''}</span>${r.best != null ? chip('הכי טוב: ' + r.best, r.best >= 80 ? 'ok' : r.best >= 60 ? 'warn' : 'bad') : ''}<button class="btn sm" data-lab="${d.id}">${isActive ? 'המשך' : r.attempts.length ? 'ניסיון חדש' : 'התחלה'}</button></div>
  </article>`;
}
function wireLabCards(root) { root.querySelectorAll('[data-lab]').forEach(b => { b.onclick = () => { if (S.active && S.active.id === b.dataset.lab) go('az-lab'); else startLab(b.dataset.lab); }; }); }
function renderLabs(main) {
  const list = AZ.LABS.filter(d => (labFilter.d === 'all' || d.domain === labFilter.d) && (labFilter.s === 'all' || (labFilter.s === 'done' ? solved(d.id) : !solved(d.id))));
  main.innerHTML = `
  ${crumbs([['AZ-104', 'az'], ['מעבדות תקלות']])}
  <section class="topic-head">
    <div class="eyebrow">AZ-104 · Troubleshooting labs</div>
    <h1>מעבדות תקלות</h1>
    <p class="lead">${AZ.LABS.length} תקלות מסביבת Azure ארגונית. לכל מעבדה כמה גרסאות עם גורם שונה, ולכן כל ניסיון חדש יכול להיות תקלה אחרת. חוקרים בטרמינל, מאבחנים, מתקנים ומאמתים. הניקוד מבחין בין תיקון שעובד לתיקון בטוח.</p>
  </section>
  ${S.active && AZ.LAB[S.active.id] ? `<section class="az-card az-next"><div><div class="az-eyebrow">מעבדה פתוחה</div><h2>${esc(S.active.id)} · ${esc(AZ.LAB[S.active.id].title)}</h2></div><button class="btn" data-go="az-lab">המשך</button></section>` : ''}
  <div class="az-filters" role="toolbar" aria-label="סינון">
    <div class="az-seg">${[['all', 'כל התחומים']].concat(DK.map(k => [k, k + ' · ' + DOM[k].he])).map(([v, l]) => `<button data-fd="${v}" aria-pressed="${labFilter.d === v}">${esc(l)}</button>`).join('')}</div>
    <div class="az-seg">${[['all', 'הכל'], ['open', 'לא נפתרו'], ['done', 'נפתרו']].map(([v, l]) => `<button data-fs="${v}" aria-pressed="${labFilter.s === v}">${l}</button>`).join('')}</div>
  </div>
  <div class="az-labcards">${list.map(labCard).join('') || '<div class="az-empty">אין מעבדות שמתאימות לסינון.</div>'}</div>
  <section class="az-card az-how"><h2>איך מתקדמים במעבדה</h2>
    <ol class="az-howlist"><li><b>חקירה.</b> מריצים כלי אבחון או פקודות משלכם בטרמינל. צריך לפחות שתי בדיקות שונות לפני אבחנה.</li><li><b>אבחון.</b> בוחרים את הגורם מתוך רשימה. כל ניסיון שגוי מוריד מניקוד האבחון (30, 15, 5, 0).</li><li><b>תיקון.</b> אחרי אבחנה נכונה נפתחות פעולות תיקון. אפשר גם לתקן ישירות מהטרמינל.</li><li><b>אימות.</b> בדיקת הצלחה, או פקודת בדיקה בטרמינל, אחרי השינוי האחרון.</li><li><b>סיכום.</b> ניקוד מפורט: אבחון 30, כלי אבחון 20, תיקון 30, אימות 20, פחות רמזים, שינויים לא רלוונטיים ופעולות מסוכנות.</li></ol>
  </section>`;
  wireGo(main); wireLabCards(main);
  main.querySelectorAll('[data-fd]').forEach(b => { b.onclick = () => { labFilter.d = b.dataset.fd; renderLabs(main); }; });
  main.querySelectorAll('[data-fs]').forEach(b => { b.onclick = () => { labFilter.s = b.dataset.fs; renderLabs(main); }; });
}

/* ======================================================================== LAB RUNNER */
let run = null, labTerm = null, labTermFor = null, ui = null, lastRecord = null, labClock = null, persistTimer = null;
const freshUi = () => ({ portal: null, verify: null, diagMsg: null, used: {}, fixNote: null });
function startLab(id, opts) {
  const def = AZ.LAB[id]; if (!def) return;
  const o = { now: Date.now() }; if (opts && opts.variant != null) o.variant = opts.variant; if (opts && opts.seed) o.seed = opts.seed;
  run = new AZ.LabRun(def, o); bindRun(); labTerm = null; ui = freshUi(); lastRecord = null;
  S.active = { id, json: run.toJSON() }; touchDay(); save();
  go('az-lab');
}
function bindRun() { run.onChange = () => { persistRun(); liveRefresh(); }; }
function persistRun() { clearTimeout(persistTimer); persistTimer = setTimeout(() => { if (run && !run.done) { S.active = { id: run.id, json: run.toJSON(), used: ui ? ui.used : {} }; save(); } }, 400); }
function resumeRun() { if (run || !S.active) return; try { run = AZ.LabRun.fromJSON(S.active.json); } catch (e) { run = null; } if (run) { bindRun(); ui = freshUi(); ui.used = Object.assign({}, S.active.used || {}); } else { S.active = null; save(); } }
function stages() {
  const r = run, inv = r.investigations(), last = r.verifications[r.verifications.length - 1];
  return [
    { label: 'חקירה', done: inv >= 2, info: inv + ' בדיקות' },
    { label: 'אבחון', done: r.diag.correct, info: r.diag.correct ? 'נכון' : r.diag.tries.length ? r.diag.tries.length + ' ניסיונות' : '' },
    { label: 'תיקון', done: r.writes.length > 0, info: r.writes.length ? r.writes.length + ' שינויים' : '' },
    { label: 'אימות', done: !!(last && last.ok && last.afterWrite === r.writes.length), info: last ? (last.ok && last.afterWrite === r.writes.length ? 'עבר' : last.ok ? 'צריך שוב' : 'נכשל') : '' },
    { label: 'סיכום', done: r.done, info: '' },
  ];
}
function stageBar() { const s = stages(); const cur = s.findIndex(x => !x.done); return `<ol class="az-stages">${s.map((x, i) => `<li class="${x.done ? 'is-done' : i === cur ? 'is-cur' : ''}"><span class="az-stage-n">${x.done ? '✓' : i + 1}</span><span class="az-stage-l">${x.label}</span><small>${esc(x.info)}</small></li>`).join('')}</ol>`; }
function renderLab(main) {
  resumeRun(); if (!ui) ui = freshUi();
  if (!run) {
    if (lastRecord) { renderResult(main, lastRecord); return; }
    main.innerHTML = `${crumbs([['AZ-104', 'az'], ['מעבדות תקלות', 'az-labs'], ['מעבדה']])}<section class="topic-head"><h1>אין מעבדה פתוחה</h1><p class="lead">בחרו מעבדה מהרשימה כדי להתחיל.</p></section><button class="btn" data-go="az-labs">לרשימת המעבדות</button>`;
    wireGo(main); return;
  }
  if (run.done && lastRecord) { renderResult(main, lastRecord); return; }
  main.dataset.wide = '1';
  const def = run.def;
  main.innerHTML = `
  ${crumbs([['AZ-104', 'az'], ['מעבדות תקלות', 'az-labs'], [def.id]])}
  <header class="az-blade-head az-lab-head">
    <span class="az-blade-ic">${ic('wrench')}</span>
    <div class="az-blade-t"><h1>${esc(def.title)}</h1><div class="az-blade-sub">${chip(esc(def.id))} ${chip(esc(DOM[def.domain].he))} ${chip('רמה ' + LEVEL[def.level])} ${chip('כ-' + def.minutes + ' דק׳')}</div></div>
    <div class="az-clock" title="זמן מתחילת המעבדה"><span id="azClock" class="az-num">${mmss(Date.now() - run.started)}</span></div>
  </header>
  ${SIM_NOTE}
  <div id="azStages">${stageBar()}</div>
  <div class="az-casehead">
    <section class="az-ticket">
      <div class="az-ticket-top"><span class="az-num">${esc(def.ticket.id)}</span>${chip(esc(def.ticket.priority), def.ticket.priority === 'P1' ? 'bad' : def.ticket.priority === 'P2' ? 'warn' : 'muted')}<span class="az-fine">${esc(def.ticket.opened)}</span></div>
      <div class="az-ticket-from">${esc(def.ticket.from)}</div>
      <p>${bidi(def.ticket.text)}</p>
      ${def.ticket.quote ? `<pre class="az-quote">${esc(def.ticket.quote)}</pre>` : ''}
    </section>
    <section class="az-card az-envcard">
      <h3>הסביבה</h3>
      <p class="az-muted">${bidi(def.org)}</p>
      <dl class="az-ess az-ess-tight">${(def.env || []).map(e => `<div><dt>${esc(e[0])}</dt><dd>${bidi(e[1])}</dd></div>`).join('')}</dl>
    </section>
  </div>
  ${def.diagram ? `<details class="az-card az-diagcard" open><summary><h3>תרשים הסביבה</h3><span class="az-fine">כפי שמתואר בכרטיס. הוא לא מסמן איפה התקלה.</span></summary>${diagramSvg(def.diagram, 'תרשים הסביבה של ' + def.id)}</details>` : ''}
  <div class="az-labgrid">
    <div class="az-case">
      <section class="az-card" id="azDiagBox"></section>
      <section class="az-card" id="azHintBox"></section>
    </div>
    <div class="az-work">
      <section class="az-card">
        <div class="az-card-h"><h3>כלי אבחון</h3><span class="az-fine">פקודות רצות בטרמינל. תצוגות Portal נפתחות מתחת לו.</span></div>
        <div class="az-tools">${def.tools.map(t => { const cmd = t.cmd ? t.cmd(run.st, run.v) : null; const k = t.view ? 'Portal' : /^az /.test(cmd) ? 'az' : 'PS'; return `<button class="az-tool${ui.used[t.id] ? ' is-used' : ''}" data-tool="${t.id}"><span class="az-k">${k}</span><span>${esc(t.label)}</span></button>`; }).join('')}</div>
      </section>
      <div id="azTerm"></div>
      <section class="az-card az-portal" id="azPortal"${ui.portal ? '' : ' hidden'}></section>
    </div>
    <div class="az-act">
      <section class="az-card" id="azFixBox"></section>
      <section class="az-card az-verifybox">
        <div class="az-row az-wrap"><button class="btn" id="azVerify">בדיקת הצלחה</button><button class="btn ghost" id="azSubmit">הגשה וסיכום</button><span class="az-spacer"></span><button class="btn ghost sm danger" id="azReset">איפוס המעבדה</button></div>
        <div id="azVerifyOut"></div>
      </section>
    </div>
  </div>`;
  wireGo(main);
  /* terminal bound to this run's lab state */
  if (!labTerm || labTermFor !== run) {
    labTerm = new PSX.Console({ makeEnv: () => AZ.shell.makeEnv(run.st), cwd: '/home/shimi', setup: AZ.shell.setup, confirm: AZ.destructive, banner: () => AZ.shell.banner() + `<span class="t-note" dir="rtl"><span class="t-note-badge">i</span> מעבדה ${esc(run.def.id)}: ${esc(run.def.title)}. הקלידו פקודות az או Az PowerShell, או השתמשו בכלי האבחון.</span>\n`, onRun: (src, res) => { noteCmds(src, res); touchDay(); persistRun(); liveRefresh(); } });
    labTermFor = run;
  }
  main.querySelector('#azTerm').appendChild(labTerm.root); labTerm.opts.scrollContainer = labTerm.out;
  main.querySelectorAll('[data-tool]').forEach(b => { b.onclick = () => useTool(b.dataset.tool, b); });
  main.querySelector('#azVerify').onclick = () => { const r = run.verify(); ui.verify = r; persistRun(); paintVerify(); liveRefresh(); };
  const sub = main.querySelector('#azSubmit');
  sub.onclick = () => { const s = stages(); if (!s[3].done && !sub._armed) { sub._armed = true; sub.textContent = 'עוד לא אימתתם. להגיש בכל זאת?'; setTimeout(() => { sub._armed = false; sub.textContent = 'הגשה וסיכום'; }, 4000); return; } submitLab(); };
  armed(main.querySelector('#azReset'), 'לחצו שוב: הסביבה תחזור למצב ההתחלתי', () => { const id = run.id, vi = run.vi, seed = run.seed; startLab(id, { variant: vi, seed }); });
  paintDiag(); paintHints(); paintFixes(); paintPortal(); paintVerify();
  clearInterval(labClock); labClock = setInterval(() => { const el = document.getElementById('azClock'); if (!el || !run) { clearInterval(labClock); return; } el.textContent = mmss(Date.now() - run.started); }, 1000);
  setTimeout(() => { if (matchMedia('(min-width: 861px)').matches) labTerm.focus({ preventScroll: true }); }, 60); /* ready to type, but the page opens on the ticket */
}
function liveRefresh() { const el = document.getElementById('azStages'); if (el && run) el.innerHTML = stageBar(); const d = document.getElementById('azDiagBox'); if (d && run && !run.diag.correct) { if (run.canDiagnose() !== ui.lastCan) paintDiag(); else if (!ui.lastCan) { const m = d.querySelector('#azDiagMsg'); if (m) m.textContent = `בצעו לפחות 2 בדיקות שונות לפני אבחנה (בוצעו ${run.investigations()}).`; } } }
function useTool(id, btn) {
  const t = run.def.tools.find(x => x.id === id); if (!t) return;
  ui.used[id] = true; if (btn) btn.classList.add('is-used');
  if (t.view) { const out = run.tool(id) || []; ui.portal = { title: t.label, lines: out }; paintPortal(); const p = document.getElementById('azPortal'); if (p) p.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); persistRun(); return; }
  labTerm.exec(t.cmd(run.st, run.v)); persistRun();
}
function paintPortal() { const el = document.getElementById('azPortal'); if (!el) return; if (!ui.portal) { el.hidden = true; return; } el.hidden = false; el.innerHTML = `<div class="az-card-h"><h3>${esc(ui.portal.title)}</h3><span class="az-k">Portal</span></div><pre class="az-pre">${esc(ui.portal.lines.join('\n'))}</pre>`; }
function paintDiag() {
  const el = document.getElementById('azDiagBox'); if (!el) return;
  const r = run, can = r.canDiagnose(), wrong = new Set(r.diag.tries.filter(t => !t.correct).map(t => t.id));
  const prev = el.querySelector('input[name="azCause"]:checked'); const prevVal = prev && !wrong.has(prev.value) ? prev.value : null; ui.lastCan = can;
  el.innerHTML = `<h3>מה גורם לתקלה?</h3>
    <div class="az-causes" role="radiogroup" aria-label="גורם התקלה">${r.def.causes.map(c => { const isRight = r.diag.correct && c.id === r.v.cause; const dis = r.diag.correct || wrong.has(c.id); return `<label class="az-cause${wrong.has(c.id) ? ' is-wrong' : ''}${isRight ? ' is-right' : ''}"><input type="radio" name="azCause" value="${c.id}"${dis ? ' disabled' : ''}${isRight ? ' checked' : ''}><span>${bidi(c.text)}</span></label>`; }).join('')}</div>
    <div class="az-row az-wrap"><button class="btn sm" id="azDiag"${!can || r.diag.correct ? ' disabled' : ''}>זו האבחנה שלי</button><span class="az-fine" id="azDiagMsg">${r.diag.correct ? '✔ אבחנה נכונה. פעולות התיקון נפתחו.' : !can ? `בצעו לפחות 2 בדיקות שונות לפני אבחנה (בוצעו ${r.investigations()}).` : ui.diagMsg || 'כל ניסיון שגוי מוריד מניקוד האבחון: 30, 15, 5, 0.'}</span></div>`;
  if (prevVal && !r.diag.correct) { const again = el.querySelector(`input[name="azCause"][value="${prevVal}"]`); if (again) again.checked = true; }
  const btn = el.querySelector('#azDiag');
  if (btn) btn.onclick = () => { const pick = el.querySelector('input[name="azCause"]:checked'); if (!pick) { el.querySelector('#azDiagMsg').textContent = 'בחרו גורם מהרשימה.'; return; } const res = run.diagnose(pick.value); ui.diagMsg = res.blocked ? `צריך עוד ${res.need} בדיקות.` : res.correct ? null : 'לא זה. בדקו שוב את הפלטים ונסו גורם אחר.'; persistRun(); paintDiag(); paintFixes(); liveRefresh(); };
}
function paintHints() {
  const el = document.getElementById('azHintBox'); if (!el) return;
  const shown = run.hintsShown(), n = run.hintsUsed;
  el.innerHTML = `<div class="az-card-h"><h3>רמזים</h3>${n < 3 ? `<button class="btn ghost sm" id="azHint">רמז ${n + 1} מתוך 3 · ‎−${HINT_COST[n]} נק׳</button>` : '<span class="az-fine">כל הרמזים נחשפו</span>'}</div>${shown.length ? `<ol class="az-hints">${shown.map(h => `<li>${bidi(h)}</li>`).join('')}</ol>` : '<p class="az-fine">רמז 1 מכוון לתחום, רמז 2 לכלי האבחון, ורמז 3 כמעט לפתרון.</p>'}`;
  const b = el.querySelector('#azHint'); if (b) b.onclick = () => { run.hint(); persistRun(); paintHints(); };
}
function paintFixes() {
  const el = document.getElementById('azFixBox'); if (!el) return;
  if (!run.diag.correct) { el.innerHTML = `<h3>פעולות תיקון</h3><p class="az-fine">ייפתחו אחרי אבחנה נכונה. אפשר גם לתקן ישירות מהטרמינל בכל שלב.</p>`; return; }
  el.innerHTML = `<div class="az-card-h"><h3>פעולות תיקון</h3><span class="az-fine">פקודה נכנסת לשורת הטרמינל, ומריצים אותה ב-Enter. פעולת Portal מתבצעת אחרי לחיצה שנייה.</span></div>
    <div class="az-tools">${run.def.fixes.map(f => `<button class="az-tool az-fix" data-fix="${f.id}"><span class="az-k">${f.cmd ? 'cmd' : 'Portal'}</span><span>${esc(f.label)}</span></button>`).join('')}</div>
    <p class="az-fine" id="azFixNote">${esc(ui.fixNote || 'לא כל הפעולות כאן נכונות, וחלקן מסוכנות. התיקון הטוב פותר את שורש הבעיה בהיקף המצומצם ביותר.')}</p>`;
  el.querySelectorAll('[data-fix]').forEach(b => {
    const f = run.def.fixes.find(x => x.id === b.dataset.fix);
    if (f.cmd) b.onclick = () => { const cmd = f.cmd(run.st, run.v); labTerm.input.value = cmd; labTerm.autosize(); labTerm.focus(); ui.fixNote = 'הפקודה בשורת הטרמינל. קראו אותה, ולחצו Enter כדי להריץ.'; el.querySelector('#azFixNote').textContent = ui.fixNote; };
    else armed(b, 'לחצו שוב כדי לבצע', () => { const r = run.action(f.id) || { lines: [] }; ui.portal = { title: f.label, lines: r.lines || [] }; ui.fixNote = r.ok === false ? 'הפעולה נכשלה. הפרטים למטה.' : 'הפעולה בוצעה. כדאי להריץ בדיקת הצלחה.'; paintPortal(); paintFixes(); persistRun(); liveRefresh(); });
  });
}
function paintVerify() { const el = document.getElementById('azVerifyOut'); if (!el) return; el.innerHTML = ui.verify ? `<pre class="az-pre ${ui.verify.ok ? 'is-ok' : 'is-bad'}">${esc((ui.verify.lines || []).join('\n'))}</pre>` : '<p class="az-fine">בדיקת הצלחה מחושבת ממצב הסביבה עכשיו. כדי לקבל את נקודות האימות, היא צריכה לעבור אחרי השינוי האחרון שלכם.</p>'; }
function submitLab() {
  const res = run.submit();
  const rec = { id: run.id, variant: run.v.id, at: Date.now(), total: res.total, parts: res.parts, deductions: res.deductions, flags: res.flags, ms: res.ms, hints: run.hintsUsed, wrongDiag: run.diag.tries.filter(t => !t.correct).map(t => t.id), triesToCorrect: res.triesToCorrect, keyBefore: res.keyBefore };
  const r = S.labs[run.id] || { attempts: [], best: null }; r.attempts.push(rec); if (r.attempts.length > 30) r.attempts = r.attempts.slice(-30); r.best = Math.max(r.best == null ? 0 : r.best, rec.total); S.labs[run.id] = r;
  S.active = null; touchDay(); save(); lastRecord = rec; clearInterval(labClock);
  const main = document.getElementById('main'); renderResult(main, rec); window.scrollTo(0, 0); if (main) main.scrollTop = 0; if (API) API.refreshNav();
}
function renderResult(main, rec) {
  const def = AZ.LAB[rec.id], v = def.variants.find(x => x.id === rec.variant) || def.variants[0], ex = v.explain || {};
  const cause = def.causes.find(c => c.id === v.cause);
  const P = [['אבחון הגורם', rec.parts.diag, 30], ['כלי אבחון מתאים', rec.parts.tool, 20], ['תיקון', rec.parts.fix, 30], ['אימות', rec.parts.verify, 20]];
  const dd = rec.deductions || { hints: 0, irrelevant: 0, risks: [] };
  const others = def.variants.length > 1;
  main.removeAttribute('data-wide');
  main.innerHTML = `
  ${crumbs([['AZ-104', 'az'], ['מעבדות תקלות', 'az-labs'], [def.id + ' · סיכום']])}
  <header class="az-blade-head"><span class="az-blade-ic">${ic('wrench')}</span><div class="az-blade-t"><h1>${esc(def.title)}</h1><div class="az-blade-sub">${chip(esc(def.id))} ${chip(esc(DOM[def.domain].he))} ${chip('זמן ' + mmss(rec.ms))}</div></div></header>
  <section class="az-result-top">
    <div class="az-score"><span class="az-score-n">${rec.total}</span><span class="az-score-of">/100</span></div>
    <div class="az-result-flags">${rec.flags.solved ? chip('✔ התקלה נפתרה', 'ok') : chip('✘ התקלה לא נפתרה', 'bad')} ${rec.flags.solved ? (rec.flags.safe ? chip('תיקון בטוח, לפי Best Practices', 'ok') : chip('תוקן, אבל עם סיכון פעיל', 'warn')) : ''} ${rec.flags.root ? chip('טיפול בשורש הבעיה', 'ok') : rec.flags.solved ? chip('התיקון לא בשורש הבעיה', 'warn') : ''} ${rec.flags.firstTry ? chip('אבחנה נכונה בניסיון ראשון', 'muted') : ''} ${rec.flags.verified ? chip('אומת אחרי השינוי האחרון', 'muted') : chip('בלי אימות תקף', 'muted')}</div>
  </section>
  <section class="az-card">
    <h2>פירוט הניקוד</h2>
    <div class="az-parts">${P.map(p => `<div class="az-part"><span>${p[0]}</span>${bar(p[1], p[2], p[0])}<span class="az-num">${p[1]}/${p[2]}</span></div>`).join('')}</div>
    ${dd.hints || dd.irrelevant || (dd.risks || []).length ? `<h3>הפחתות</h3><ul class="az-ded">${dd.hints ? `<li><b>‎−${dd.hints}</b> שימוש ב-${rec.hints} רמזים</li>` : ''}${dd.irrelevant ? `<li><b>‎−${dd.irrelevant}</b> שינויים שלא קשורים לתקלה: ${(dd.irrelevantWrites || []).map(w => `<code>${esc(w.op)}</code>`).join(' ')}</li>` : ''}${(dd.risks || []).map(r => `<li><b>‎−${r.penalty}</b> ${bidi(r.label)} ${r.active ? chip('עדיין פעיל', 'bad') : chip('תוקן בהמשך, חצי הפחתה', 'muted')}</li>`).join('')}</ul>` : '<p class="az-fine">בלי הפחתות.</p>'}
    ${rec.wrongDiag && rec.wrongDiag.length ? `<p class="az-fine">אבחנות שגויות בדרך: ${rec.wrongDiag.map(id => esc((def.causes.find(c => c.id === id) || {}).text || id)).join(' · ')}</p>` : ''}
  </section>
  <section class="az-card az-explain">
    <h2>מה היה שם</h2>
    <div class="az-ex"><h3>הגורם</h3><p><b>${bidi(cause ? cause.text : '')}</b></p><p>${bidi(ex.cause || '')}</p></div>
    ${ex.why ? `<div class="az-ex"><h3>למה זה קרה כך</h3><p>${bidi(ex.why)}</p></div>` : ''}
    ${ex.fix && ex.fix.length ? `<div class="az-ex"><h3>התיקון הנכון</h3>${ex.fix.map(f => /^(az |[A-Z][a-z]+-Az|Serial|\$)/.test(f) ? `<pre class="az-pre">${esc(f)}</pre>` : `<p>${bidi(f)}</p>`).join('')}</div>` : ''}
    ${ex.prevent ? `<div class="az-ex"><h3>איך מונעים</h3><p>${bidi(ex.prevent)}</p></div>` : ''}
    ${ex.wrong ? `<div class="az-ex"><h3>מה שלל את האפשרויות האחרות</h3><p>${bidi(ex.wrong)}</p></div>` : ''}
  </section>
  <div class="az-row az-wrap az-gap">
    <button class="btn" id="azAgainSame">ניסיון חוזר על אותה תקלה</button>
    ${others ? '<button class="btn ghost" id="azAgainOther">גרסה אחרת של המעבדה</button>' : ''}
    <button class="btn ghost" id="azNextLab">המעבדה הבאה</button>
    <button class="btn ghost" data-go="az-labs">לרשימת המעבדות</button>
  </div>`;
  wireGo(main);
  main.querySelector('#azAgainSame').onclick = () => startLab(def.id, { variant: def.variants.findIndex(x => x.id === rec.variant) });
  const o = main.querySelector('#azAgainOther'); if (o) o.onclick = () => { const idx = def.variants.map((x, i) => i).filter(i => def.variants[i].id !== rec.variant); startLab(def.id, { variant: idx[Math.floor(Math.random() * idx.length)] }); };
  main.querySelector('#azNextLab').onclick = () => { const i = AZ.LABS.findIndex(x => x.id === def.id); const nx = AZ.LABS.slice(i + 1).concat(AZ.LABS.slice(0, i)).find(x => !solved(x.id)) || AZ.LABS[(i + 1) % AZ.LABS.length]; startLab(nx.id); };
}

/* ======================================================================== CLOUD SHELL SANDBOX */
let sbx = null, shellTerm = null;
function sandbox() {
  if (sbx) return sbx;
  if (S.shell) { try { sbx = JSON.parse(JSON.stringify(S.shell)); Object.defineProperty(sbx, '_hooks', { value: {}, enumerable: false, writable: true }); } catch (e) { sbx = null; } }
  if (!sbx) sbx = AZ.envs.sandbox({ now: Date.now() });
  sbx.log = [];
  return sbx;
}
function inventory(st) {
  const rgs = Object.values(st.rgs).sort((a, b) => (a.name < b.name ? -1 : 1));
  const byRg = rg => Object.values(st.res).filter(r => r.resourceGroup === rg.name);
  const vms = AZ.all(st, AZ.T.vm);
  return `<h3>מה יש בסביבה</h3>
    <dl class="az-ess az-ess-tight"><div><dt>Subscription</dt><dd dir="ltr">${esc(st.sub.name)}</dd></div><div><dt>Tenant</dt><dd dir="ltr">contosolab.onmicrosoft.com</dd></div><div><dt>Region</dt><dd dir="ltr">${esc(st.location)}</dd></div></dl>
    <h4>קבוצות משאבים</h4><ul class="az-inv">${rgs.map(rg => `<li><span dir="ltr">${esc(rg.name)}</span><span class="az-fine">${byRg(rg).length} משאבים</span></li>`).join('')}</ul>
    <h4>מכונות וירטואליות</h4><ul class="az-inv">${vms.map(v => `<li><span dir="ltr">${esc(v.name)}</span>${v.power === 'running' ? chip('Running', 'ok') : chip(v.power === 'deallocated' ? 'Deallocated' : 'Stopped', 'muted')}</li>`).join('')}</ul>
    <p class="az-fine">משתמשים לדוגמה: dana, yossi, noa, avi, omer, maya (@contosolab.onmicrosoft.com).</p>`;
}
function renderShell(main) {
  main.dataset.wide = '1';
  const st = sandbox();
  const quick = [['az vm list -d -o table', 'מכונות'], ['Get-AzVM -Status', 'מכונות ב-PowerShell'], ['az network vnet list -o table', 'רשתות'], ['az storage account list -o table', 'אחסון'], ['az role assignment list --all -o table', 'הרשאות'], ['az lock list -o table', 'נעילות'], ['az monitor activity-log list --offset 1d -o table', 'Activity log'], ['az vm list-usage -l westeurope -o table', 'מכסות']];
  main.innerHTML = `
  ${crumbs([['AZ-104', 'az'], ['Cloud Shell']])}
  <section class="topic-head"><div class="eyebrow">Azure Cloud Shell · PowerShell 7.4 · az 2.67</div><h1>Cloud Shell</h1>
    <p class="lead">סביבת Azure שלמה לחקירה חופשית: hub ו-spoke, מכונות, Load Balancer, חשבון אחסון עם Private Endpoint, ניטור, גיבוי, App Service ו-Key Vault. הסביבה תקינה, ושינויים שתעשו נשמרים עד שתאפסו אותה.</p></section>
  ${SIM_NOTE}
  <div class="console-bar">${quick.map(q => `<button class="btn ghost sm" data-cmd="${esc(q[0])}">${esc(q[1])}</button>`).join('')}<button class="btn ghost sm danger" id="sbxReset">איפוס הסביבה</button></div>
  <div class="az-shellgrid"><div id="sbxTerm"></div><aside class="az-card az-inventory" id="sbxInv">${inventory(st)}</aside></div>
  <p class="console-foot">טיפ: <code>az &lt;group&gt; -h</code> לעזרה · Tab משלים פקודות az ופרמטרים · ↑↓ להיסטוריה · <code>Get-Help Get-AzVM -Examples</code></p>`;
  if (!shellTerm) shellTerm = new PSX.Console({ makeEnv: () => AZ.shell.makeEnv(sandbox()), cwd: '/home/shimi', setup: AZ.shell.setup, confirm: AZ.destructive, banner: () => AZ.shell.banner(), onRun: (src, res) => { noteCmds(src, res); touchDay(); try { S.shell = AZ.snapshotFull(sbx); } catch (e) { /* ignore */ } saveSoon(); const inv = document.getElementById('sbxInv'); if (inv) inv.innerHTML = inventory(sbx); } });
  main.querySelector('#sbxTerm').appendChild(shellTerm.root); shellTerm.opts.scrollContainer = shellTerm.out;
  wireGo(main);
  main.querySelectorAll('[data-cmd]').forEach(b => { b.onclick = () => { shellTerm.exec(b.dataset.cmd); shellTerm.focus(); }; });
  armed(main.querySelector('#sbxReset'), 'לחצו שוב לאישור', () => { sbx = AZ.envs.sandbox({ now: Date.now() }); sbx.log = []; S.shell = null; save(); shellTerm.reset(true); main.querySelector('#sbxInv').innerHTML = inventory(sbx); shellTerm.focus(); });
  if (pendingShell) { const c = pendingShell; pendingShell = null; setTimeout(() => { shellTerm.exec(c); shellTerm.focus(); }, 60); }
  else setTimeout(() => { if (matchMedia('(min-width: 861px)').matches) shellTerm.focus({ preventScroll: true }); }, 60);
}

/* ======================================================================== PRACTICE EXAM */
let examView = null, examClock = null, examClockFor = null, examTick = 0, reviewFilter = 'all';
const E = () => AZ.EXAM;
function startExam(opts) { S.exam.active = Object.assign(E().build(Object.assign({ seed: Date.now() + ':' + Math.random() }, opts)), { checked: {} }); examView = null; touchDay(); save(); go('az-exam'); }
function renderExam(main, nav) {
  /* opening the page from the menu shows the exam home; results stay up right after finishing
     (finishExam and the history's review buttons render directly, without nav) */
  if (nav) examView = null;
  const ex = S.exam.active;
  if (ex && !ex.done) { renderExamRun(main, ex); return; }
  if (examView != null && S.exam.history[examView]) { renderExamResult(main, S.exam.history[examView]); return; }
  renderExamStart(main);
}
function renderExamStart(main) {
  const wrongIds = Object.keys(S.exam.q).filter(id => S.exam.q[id].last === 'w' && E().byId[id]);
  const hist = S.exam.history.slice().reverse();
  main.innerHTML = `
  ${crumbs([['AZ-104', 'az'], ['מבחן תרגול']])}
  <section class="topic-head"><div class="eyebrow">AZ-104 · Practice exam</div><h1>מבחן תרגול</h1>
    <p class="lead">${E().QS.length} שאלות מקוריות שנכתבו לאתר הזה, לפי תחומי הבחינה הרשמית ומשקליהם: שאלות עם תשובה אחת, עם כמה תשובות, על פלטי פקודות, ושני case studies.</p></section>
  <div class="az-modes">
    ${['quick', 'full'].map(k => { const m = E().modes[k]; return `<article class="az-mode"><h3>${m.label}</h3><p>${esc(m.desc)}</p><div class="az-row"><span class="az-fine">${m.n} שאלות · ${m.minutes} דקות</span><button class="btn sm" data-mode="${k}">התחלה</button></div></article>`; }).join('')}
    <article class="az-mode"><h3>${E().modes.domain.label}</h3><p>${esc(E().modes.domain.desc)}</p><div class="az-seg az-seg-sm">${DK.map(k => `<button data-dom="${k}">${k} · ${E().COUNT[k]}</button>`).join('')}</div></article>
    <article class="az-mode az-mode-ch"><h3>★ ${E().modes.challenge.label}</h3><p>${esc(E().modes.challenge.desc)}</p><div class="az-seg az-seg-sm"><button data-ch="">הכל · ${E().CHQS.length}</button>${DK.map(k => `<button data-ch="${k}">${k} · ${E().CHQS.filter(q => q.d === k).length}</button>`).join('')}</div></article>
    <article class="az-mode"><h3>${E().modes.retry.label}</h3><p>${esc(E().modes.retry.desc)}</p><div class="az-row"><span class="az-fine">${wrongIds.length} שאלות</span><button class="btn sm" id="exRetry"${wrongIds.length ? '' : ' disabled'}>התחלה</button></div></article>
  </div>
  <section class="az-card"><h2>כללים</h2><ul class="az-rules">
    <li>במבחן, התשובות וההסברים מוצגים רק אחרי הסיום. בתרגול לפי תחום, באתגרים ובחזרה על טעויות רואים הסבר אחרי כל שאלה, ואחרי טעות אפשר לנסות שוב. בציון נספר הניסיון הראשון.</li>
    <li>שאלה עם כמה תשובות נכונה רק כשכל הבחירות נכונות. אין ניקוד חלקי.</li>
    <li>אפשר לסמן שאלות לבדיקה חוזרת ולנווט חופשי. ה-case studies מופיעים בסוף, כמו בבחינה האמיתית.</li>
    <li>הטיימר נעצר כשיוצאים מהדף, וממשיך כשחוזרים. כשהזמן נגמר, המבחן מוגש אוטומטית.</li>
    <li><b>הציון כאן לא מבטיח מעבר.</b> בבחינה הרשמית ציון המעבר הוא 700 בסולם של 1 עד 1000, והסולם מותאם. האחוז כאן הוא אחוז התשובות הנכונות בסימולציה.</li>
  </ul></section>
  <section><h2>מבחנים קודמים</h2>${hist.length ? `<div class="table-wrap"><table class="team-table"><thead><tr><th>מתי</th><th>סוג</th><th>ציון</th><th>נכונות</th><th>זמן</th>${DK.map(k => `<th>${k}</th>`).join('')}<th></th></tr></thead><tbody>${hist.map(h => { const i = S.exam.history.indexOf(h); return `<tr><td class="num">${fmtDate(h.at)}</td><td>${esc(E().modes[h.mode].label)}${h.domain ? ' · ' + h.domain : ''}</td><td class="num">${h.pct}%</td><td class="num">${h.right}/${h.total}</td><td class="num">${mmss(h.ms)}</td>${DK.map(k => { const p = h.per[k]; return `<td class="num">${p && p.total ? Math.round(p.right / p.total * 100) + '%' : '–'}</td>`; }).join('')}<td><button class="linkbtn" data-view="${i}">סקירה</button></td></tr>`; }).join('')}</tbody></table></div>` : '<div class="az-empty">עוד לא סיימתם מבחן. סימולציה קצרה לוקחת עד 100 דקות, ואפשר לעצור ולהמשיך.</div>'}</section>`;
  wireGo(main);
  main.querySelectorAll('[data-mode]').forEach(b => { b.onclick = () => startExam({ mode: b.dataset.mode }); });
  main.querySelectorAll('[data-dom]').forEach(b => { b.onclick = () => startExam({ mode: 'domain', domain: b.dataset.dom }); });
  main.querySelectorAll('[data-ch]').forEach(b => { b.onclick = () => startExam({ mode: 'challenge', domain: b.dataset.ch || null }); });
  const r = main.querySelector('#exRetry'); if (r) r.onclick = () => startExam({ mode: 'retry', ids: wrongIds });
  main.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => { examView = +b.dataset.view; reviewFilter = 'all'; renderExam(main); window.scrollTo(0, 0); }; });
}
function qLetter(i) { return 'ABCDEF'[i]; }
function renderExamRun(main, ex) {
  const id = ex.ids[ex.cur], q = E().byId[id], order = ex.order[id], picked = ex.answers[id] || [], checked = ex.learn && ex.checked && ex.checked[id];
  const answered = ex.ids.filter(x => (ex.answers[x] || []).length).length, flagged = ex.ids.filter(x => ex.flags[x]).length;
  const cs = q.caseId ? E().CASES[q.caseId] : null;
  const isRight = checked ? E().isCorrect(q, picked) : null;
  /* learning modes: a wrong check leaves the question open for another try; the first try is what counts in the score */
  const tried = ex.learn && ex.tried && ex.tried[id], revealed = ex.learn && ex.revealed && ex.revealed[id];
  main.innerHTML = `
  ${crumbs([['AZ-104', 'az'], ['מבחן תרגול', null], [E().modes[ex.mode].label + (ex.domain ? ' · ' + ex.domain : '')]])}
  <header class="az-exam-head">
    <h1>${esc(E().modes[ex.mode].label)}${ex.domain ? ' · ' + ex.domain + ' ' + esc(DOM[ex.domain].he) : ''}</h1>
    <div class="az-exam-stats">${chip(`שאלה ${ex.cur + 1} מתוך ${ex.ids.length}`)} ${chip(`נענו ${answered}`)} ${flagged ? chip(`מסומנות ${flagged}`, 'warn') : ''} ${ex.limitMs ? `<span class="az-timer" id="exTimer" aria-label="זמן שנותר">${mmss(ex.limitMs - ex.elapsedMs)}</span>` : ''}</div>
  </header>
  <div class="az-examgrid">
    <section class="az-qcard">
      ${cs ? `<details class="az-case-study"${ex.cur === ex.ids.findIndex(x => E().byId[x].caseId === q.caseId) ? ' open' : ''}><summary>${esc(cs.title)} <span class="az-fine">· התרחיש והדרישות</span></summary><div class="az-cs-body">${cs.text}</div></details>` : ''}
      <div class="az-qmeta"><span>${esc(q.id)}</span><span>${esc(DOM[q.d].he)}</span><span>${q.t === 'multi' ? `בחרו ${q.pick} תשובות` : 'תשובה אחת'}</span></div>
      <div class="az-qtext">${q.q}</div>
      ${q.code ? `<pre class="az-pre az-qcode">${esc(q.code)}</pre>` : ''}
      <div class="az-opts" role="${q.t === 'multi' ? 'group' : 'radiogroup'}" aria-label="תשובות">${order.map((oi, pos) => { const on = picked.includes(oi); const cls = checked ? (q.a.includes(oi) ? ' is-right' : on ? ' is-wrong' : '') : ''; return `<button class="az-opt${on ? ' is-on' : ''}${cls}" role="${q.t === 'multi' ? 'checkbox' : 'radio'}" aria-checked="${on}" data-oi="${oi}"${checked ? ' disabled' : ''}><span class="az-opt-k">${qLetter(pos)}</span><span>${bidi(q.opts[oi])}</span></button>`; }).join('')}</div>
      ${ex.learn ? (checked ? `<div class="az-feedback ${isRight && !tried ? 'is-ok' : 'is-bad'}"><b>${revealed ? 'התשובה הנכונה מסומנת.' : isRight ? (tried ? 'נכון בניסיון נוסף.' : 'נכון.') : 'לא נכון.'}</b> ${q.why}</div>` : `${tried ? `<div class="az-feedback is-try"><b>לא נכון.</b> ${q.t === 'multi' ? 'לפחות אחת הבחירות שגויה, או שחסרה בחירה.' : 'זו לא התשובה.'} שנו את הבחירה ובדקו שוב. <button class="linkbtn" id="exReveal">הצגת התשובה</button></div>` : ''}<div class="az-row"><button class="btn sm" id="exCheck"${picked.length ? '' : ' disabled'}>${tried ? 'בדיקה חוזרת' : 'בדיקה'}</button></div>`) : ''}
      <div class="az-qctl">
        <button class="btn ghost sm" id="exPrev"${ex.cur === 0 ? ' disabled' : ''}>הקודמת</button>
        <button class="btn ghost sm" id="exFlag" aria-pressed="${!!ex.flags[id]}">${ex.flags[id] ? 'הסרת סימון' : 'סימון לבדיקה'}</button>
        <button class="btn sm" id="exNext"${ex.cur === ex.ids.length - 1 ? ' disabled' : ''}>הבאה</button>
        <span class="az-spacer"></span>
        <button class="btn ghost sm" id="exFinish">${ex.learn ? 'סיום התרגול' : 'סיום המבחן'}</button>
      </div>
      <div id="exConfirm"></div>
    </section>
    <nav class="az-qnav" aria-label="ניווט בין שאלות">${ex.ids.map((x, i) => { const a = (ex.answers[x] || []).length; const st = ex.learn && ex.checked && ex.checked[x] ? (E().isCorrect(E().byId[x], ex.answers[x]) && !(ex.tried && ex.tried[x]) ? ' is-ok' : ' is-bad') : ex.learn && ex.tried && ex.tried[x] ? ' is-bad' : a ? ' is-ans' : ''; return `<button class="${st}${ex.flags[x] ? ' is-flag' : ''}${i === ex.cur ? ' is-cur' : ''}" data-q="${i}" aria-label="שאלה ${i + 1}${a ? ', נענתה' : ''}${ex.flags[x] ? ', מסומנת' : ''}">${i + 1}</button>`; }).join('')}</nav>
  </div>`;
  wireGo(main);
  const persist = () => saveSoon();
  main.querySelectorAll('.az-opt').forEach(b => { b.onclick = () => { const oi = +b.dataset.oi; let p = (ex.answers[id] || []).slice(); if (q.t === 'multi') p = p.includes(oi) ? p.filter(x => x !== oi) : p.concat(oi); else p = [oi]; ex.answers[id] = p; persist(); renderExamRun(main, ex); }; });
  const ck = main.querySelector('#exCheck'); if (ck) ck.onclick = () => {
    const right = E().isCorrect(q, ex.answers[id]);
    if (!(ex.tried && ex.tried[id])) noteQ(id, ex.answers[id]); // statistics follow the first try
    if (right) { ex.checked = ex.checked || {}; ex.checked[id] = true; } else { ex.tried = ex.tried || {}; ex.tried[id] = (ex.tried[id] || 0) + 1; }
    persist(); renderExamRun(main, ex);
  };
  const rv = main.querySelector('#exReveal'); if (rv) rv.onclick = () => { ex.checked = ex.checked || {}; ex.checked[id] = true; ex.revealed = ex.revealed || {}; ex.revealed[id] = true; persist(); renderExamRun(main, ex); };
  main.querySelector('#exPrev').onclick = () => { ex.cur = Math.max(0, ex.cur - 1); persist(); renderExamRun(main, ex); };
  main.querySelector('#exNext').onclick = () => { ex.cur = Math.min(ex.ids.length - 1, ex.cur + 1); persist(); renderExamRun(main, ex); };
  main.querySelector('#exFlag').onclick = () => { ex.flags[id] = !ex.flags[id]; if (!ex.flags[id]) delete ex.flags[id]; persist(); renderExamRun(main, ex); };
  main.querySelectorAll('[data-q]').forEach(b => { b.onclick = () => { ex.cur = +b.dataset.q; persist(); renderExamRun(main, ex); }; });
  main.querySelector('#exFinish').onclick = () => {
    const un = ex.ids.length - answered; const box = main.querySelector('#exConfirm');
    box.innerHTML = `<div class="az-confirm"><span>${un ? `${un} שאלות לא נענו${flagged ? ` ו-${flagged} מסומנות לבדיקה` : ''}. ` : flagged ? `${flagged} שאלות מסומנות לבדיקה. ` : ''}לסיים ולקבל ציון?</span><button class="btn sm" id="exYes">סיום והצגת ציון</button><button class="btn ghost sm" id="exNo">חזרה למבחן</button></div>`;
    box.querySelector('#exYes').onclick = () => finishExam(false);
    box.querySelector('#exNo').onclick = () => { box.innerHTML = ''; };
  };
  /* the clock runs while this page is open, and keeps running across re-renders of the question */
  if (!examClock || examClockFor !== ex) {
    clearInterval(examClock); examTick = Date.now(); examClockFor = ex;
    examClock = setInterval(() => {
      if (!document.querySelector('.az-qcard') || S.exam.active !== ex) { clearInterval(examClock); examClock = null; examClockFor = null; save(); return; }
      const now = Date.now(); ex.elapsedMs += now - examTick; examTick = now;
      if (!ex.limitMs) return;
      const left = ex.limitMs - ex.elapsedMs; const el = document.getElementById('exTimer');
      if (el) { el.textContent = mmss(left); el.classList.toggle('is-low', left < 5 * 60000); }
      if (Math.round(ex.elapsedMs / 1000) % 15 === 0) save();
      if (left <= 0) { clearInterval(examClock); examClock = null; examClockFor = null; finishExam(true); }
    }, 1000);
  }
}
function noteQ(id, picked) { const q = E().byId[id]; const ok = E().isCorrect(q, picked); const r = S.exam.q[id] || { r: 0, w: 0 }; if (ok) r.r++; else r.w++; r.last = ok ? 'r' : 'w'; r.pick = (picked || []).slice(); r.at = Date.now(); S.exam.q[id] = r; }
function finishExam(timeout) {
  const ex = S.exam.active; if (!ex) return; clearInterval(examClock); examClock = null; examClockFor = null;
  ex.done = true; const sc = E().score(ex);
  for (const id of ex.ids) if (!ex.learn || !((ex.checked && ex.checked[id]) || (ex.tried && ex.tried[id]))) { if ((ex.answers[id] || []).length || !ex.learn) noteQ(id, ex.answers[id]); }
  S.exam.history.push({ at: Date.now(), mode: ex.mode, domain: ex.domain, pct: sc.pct, right: sc.right, total: sc.total, per: sc.per, ms: ex.elapsedMs, ids: ex.ids, answers: ex.answers, order: ex.order, tried: ex.tried || {}, timeout: !!timeout });
  if (S.exam.history.length > 25) S.exam.history = S.exam.history.slice(-25);
  S.exam.active = null; examView = S.exam.history.length - 1; reviewFilter = 'all'; touchDay(); save();
  const main = document.getElementById('main'); if (main && document.querySelector('.az-qcard')) { renderExam(main); window.scrollTo(0, 0); main.scrollTop = 0; }
}
function renderExamResult(main, h) {
  const items = h.ids.map((id, i) => ({ i, q: E().byId[id], picked: h.answers[id] || [] })).filter(x => x.q);
  const retried = id => !!(h.tried && h.tried[id]);
  const wrong = items.filter(x => !E().isCorrect(x.q, x.picked) || retried(x.q.id));
  const shown = reviewFilter === 'wrong' ? wrong : items;
  main.innerHTML = `
  ${crumbs([['AZ-104', 'az'], ['מבחן תרגול', null], ['תוצאות']])}
  <section class="topic-head"><div class="eyebrow">${esc(E().modes[h.mode].label)}${h.domain ? ' · ' + h.domain : ''} · ${fmtDate(h.at)}</div><h1>תוצאות</h1></section>
  <section class="az-result-top">
    <div class="az-score"><span class="az-score-n">${h.pct}%</span></div>
    <div><div class="az-result-flags">${chip(`${h.right} מתוך ${h.total} נכונות`)} ${chip('זמן ' + mmss(h.ms))} ${h.timeout ? chip('הוגש כשנגמר הזמן', 'warn') : ''}</div>
    <p class="az-fine">בבחינה הרשמית ציון המעבר הוא 700 בסולם מותאם של 1 עד 1000. האחוז כאן הוא אחוז תשובות נכונות בסימולציה, ולא תחזית לציון הרשמי.</p></div>
  </section>
  <section class="az-card"><h2>לפי תחום</h2><div class="az-domains">${DK.filter(k => h.per[k] && h.per[k].total).map(k => { const p = h.per[k]; const pc = Math.round(p.right / p.total * 100); return `<div class="az-drow"><span class="az-dl"><b>${k}</b> ${esc(DOM[k].he)}<small>${ltr(DOM[k].weight)}</small></span>${bar(pc, 100, DOM[k].he)}<span class="az-dv">${pc}%</span>${strength(pc)}<span class="az-dm">${p.right}/${p.total}</span></div>`; }).join('')}</div></section>
  <div class="az-row az-wrap az-gap">
    <button class="btn" id="exRetryWrong"${wrong.length ? '' : ' disabled'}>תרגול ${wrong.length} השגויות</button>
    <button class="btn ghost" id="exNew">מבחן חדש</button>
    <button class="btn ghost" data-go="az">ללוח AZ-104</button>
  </div>
  <section><div class="az-card-h"><h2>סקירת התשובות</h2><div class="az-seg az-seg-sm"><button data-rf="all" aria-pressed="${reviewFilter === 'all'}">הכל (${items.length})</button><button data-rf="wrong" aria-pressed="${reviewFilter === 'wrong'}">שגויות (${wrong.length})</button></div></div>
    <div class="az-review">${shown.map(x => reviewItem(x.q, x.picked, x.i + 1, h.order && h.order[x.q.id], retried(x.q.id))).join('') || '<div class="az-empty">אין שאלות שגויות. כל הכבוד.</div>'}</div></section>`;
  wireGo(main);
  main.querySelector('#exRetryWrong').onclick = () => startExam({ mode: 'retry', ids: wrong.map(x => x.q.id) });
  main.querySelector('#exNew').onclick = () => { examView = null; renderExam(main); };
  main.querySelectorAll('[data-rf]').forEach(b => { b.onclick = () => { reviewFilter = b.dataset.rf; renderExamResult(main, h); }; });
}
function reviewItem(q, picked, n, order, retried) {
  const right = E().isCorrect(q, picked), ok = right && !retried; const ord = order || q.opts.map((_, i) => i);
  return `<article class="az-rv ${ok ? 'is-ok' : 'is-bad'}">
    <div class="az-qmeta"><span>${n ? 'שאלה ' + n : esc(q.id)}</span><span>${esc(DOM[q.d].he)}</span>${q.caseId ? `<span>${esc(E().CASES[q.caseId].title)}</span>` : ''}<span class="az-rv-st">${ok ? '✔ נכון' : right ? '✔ נכון בניסיון נוסף' : picked.length ? '✘ שגוי' : '✘ לא נענתה'}</span></div>
    <div class="az-qtext">${q.q}</div>${q.code ? `<pre class="az-pre az-qcode">${esc(q.code)}</pre>` : ''}
    <ul class="az-rv-opts">${ord.map((oi, pos) => `<li class="${q.a.includes(oi) ? 'is-right' : picked.includes(oi) ? 'is-wrong' : ''}"><span class="az-opt-k">${qLetter(pos)}</span><span>${bidi(q.opts[oi])}</span>${q.a.includes(oi) ? '<small>תשובה נכונה</small>' : picked.includes(oi) ? '<small>הבחירה שלכם</small>' : ''}</li>`).join('')}</ul>
    <p class="az-rv-why">${q.why}</p>
  </article>`;
}

/* ======================================================================== REVIEW MISTAKES */
function renderReview(main) {
  const wrongIds = Object.keys(S.exam.q).filter(id => S.exam.q[id].last === 'w' && E().byId[id]).sort((a, b) => S.exam.q[b].at - S.exam.q[a].at);
  const labIssues = AZ.LABS.map(d => { const r = labRec(d.id); const last = r.attempts[r.attempts.length - 1]; if (!last) return null; const issues = []; if (!last.flags.solved) issues.push(chip('לא נפתרה', 'bad')); else if (!last.flags.safe) issues.push(chip('תיקון עם סיכון', 'warn')); if (last.flags.solved && !last.flags.root) issues.push(chip('לא בשורש הבעיה', 'warn')); if ((last.wrongDiag || []).length) issues.push(chip(`${last.wrongDiag.length} אבחנות שגויות`, 'warn')); if (!last.flags.verified) issues.push(chip('בלי אימות', 'muted')); if (last.hints) issues.push(chip(`${last.hints} רמזים`, 'muted')); return issues.length || last.total < 90 ? { d, last, issues } : null; }).filter(Boolean);
  main.innerHTML = `
  ${crumbs([['AZ-104', 'az'], ['טעויות לחזרה']])}
  <section class="topic-head"><div class="eyebrow">AZ-104 · Review mistakes</div><h1>טעויות לחזרה</h1><p class="lead">שאלות מבחן שהתשובה האחרונה שלכם עליהן הייתה שגויה, ומעבדות שהניסיון האחרון בהן לא היה מושלם. כשתענו נכון או תשפרו את המעבדה, הן יורדו מכאן.</p></section>
  <section><div class="az-card-h"><h2>שאלות מבחן (${wrongIds.length})</h2>${wrongIds.length ? '<button class="btn sm" id="rvPractice">תרגול כל השאלות</button>' : ''}</div>
    ${wrongIds.length ? `<div class="az-review">${wrongIds.slice(0, 40).map(id => `<details class="az-rv-d"><summary><span class="az-num">${esc(id)}</span> ${esc(DOM[E().byId[id].d].he)} · <span class="az-rv-q">${esc(E().byId[id].q.replace(/<[^>]+>/g, '').slice(0, 110))}…</span></summary>${reviewItem(E().byId[id], S.exam.q[id].pick || [], null, null)}</details>`).join('')}</div>` : '<div class="az-empty">אין שאלות שגויות לחזרה. אחרי מבחן, השאלות שטעיתם בהן יופיעו כאן.</div>'}
  </section>
  <section><h2>מעבדות לחזרה (${labIssues.length})</h2>
    ${labIssues.length ? `<div class="az-labcards">${labIssues.map(x => `<article class="az-labcard"><div class="az-labcard-top"><span class="az-id">${esc(x.d.id)}</span><span>${esc(DOM[x.d.domain].he)}</span><span class="az-num">${x.last.total}/100</span></div><h3>${esc(x.d.title)}</h3><div class="az-chips">${x.issues.join(' ')}</div><div class="az-labcard-foot"><span class="az-fine">${fmtDate(x.last.at)}</span><button class="btn sm" data-lab="${x.d.id}">ניסיון חדש</button></div></article>`).join('')}</div>` : '<div class="az-empty">אין מעבדות לחזרה. מעבדה עם ציון מתחת ל-90, או עם אבחנה שגויה, תיקון מסוכן או בלי אימות, תופיע כאן.</div>'}
  </section>`;
  wireGo(main); wireLabCards(main);
  const p = main.querySelector('#rvPractice'); if (p) p.onclick = () => startExam({ mode: 'retry', ids: wrongIds });
}

/* ======================================================================== registration */
/* app.js reports every page it renders, so a page can tell where the viewer came from */
let lastPage = null, fromPage = null;
EXT.onRender = id => { fromPage = lastPage; lastPage = id; };
const page = (key, label, render) => ({ label, render: (main, api) => { API = api; render(main, { from: fromPage }); } });
EXT.pages.az = page('az', 'לוח AZ-104', renderDash);
AZ.MODULES.forEach(m => { EXT.pages[m.key] = page(m.key, 'AZ-104 · ' + m.title, main => renderModule(main, m.key)); });
EXT.pages['az-labs'] = page('az-labs', 'מעבדות תקלות', renderLabs);
EXT.pages['az-lab'] = page('az-lab', 'מעבדה', renderLab);
EXT.pages['az-shell'] = page('az-shell', 'Cloud Shell', renderShell);
EXT.pages['az-exam'] = page('az-exam', 'מבחן תרגול', renderExam);
EXT.pages['az-review'] = page('az-review', 'טעויות לחזרה', renderReview);
EXT.nav.push({ group: 'AZ-104 · Azure', items: [
  { id: 'az', label: 'לוח AZ-104', icon: 'cloud', kind: 'ext' },
  { id: 'az-a', label: 'מודולי לימוד', icon: 'book', kind: 'ext' },
  { id: 'az-labs', label: 'מעבדות תקלות', icon: 'wrench', kind: 'ext' },
  { id: 'az-shell', label: 'Cloud Shell', icon: 'term', kind: 'ext' },
  { id: 'az-exam', label: 'מבחן תרגול', icon: 'exam', kind: 'ext' },
  { id: 'az-review', label: 'טעויות לחזרה', icon: 'review', kind: 'ext' },
] });
Object.assign(EXT.alias, { 'az-b': 'az-a', 'az-c': 'az-a', 'az-d': 'az-a', 'az-e': 'az-a', 'az-lab': 'az-labs' });
EXT.count = id => (id === 'az-labs' ? solvedCount() : 0);
EXT.homeCat = api => { API = api; const st = stats(); const w = (go2, icon, name, sub) => `<button class="map-item map-item-wide" data-go="${go2}"><span class="mi-ic">${api.iconSvg(icon)}</span><span class="mi-name">${name}</span><span class="mi-sub">${sub}</span></button>`; return `<div class="map-cat map-cat-az"><div class="map-cat-h"><h3>AZ-104 · Azure Administrator</h3><span class="map-cat-desc">מודולים לפי תחומי הבחינה, ${AZ.LABS.length} מעבדות תקלות, Cloud Shell מדומה ומבחן תרגול</span></div><div class="map-items">${w('az', 'cloud', 'לוח AZ-104', 'רמה ' + st.level)}${w('az-labs', 'wrench', 'מעבדות תקלות', st.solved + '/' + AZ.LABS.length + ' נפתרו')}${w('az-shell', 'term', 'Cloud Shell', 'az ו-Az PowerShell')}${w('az-exam', 'exam', 'מבחן תרגול', st.bestExam == null ? E().QS.length + ' שאלות' : 'הכי טוב: ' + st.bestExam + '%')}</div></div>`; };
EXT.teamStats = () => { const st = stats(); return [st.solved, st.bestExam, AZ.LABS.length]; };
})(typeof window !== 'undefined' ? window : globalThis);
