/* ps-console.js: the interactive terminal widget — input line, history,
   tab-completion, colored output — wrapping the PSX engine for the UI. */
(function (G) {
'use strict';
const PSX = G.PSX;

const COLORMAP = { Black: '#1b2330', DarkBlue: '#1a3a6b', DarkGreen: '#13703f', DarkCyan: '#157e8a', DarkRed: '#9e2a22', DarkMagenta: '#7a2a7a', DarkYellow: '#b8860b', Gray: '#c0c6cf', DarkGray: '#6b7585', Blue: '#4d8ef0', Green: '#2ec27e', Cyan: '#2bc0d4', Red: '#f0655c', Magenta: '#d46bd4', Yellow: '#e8c35a', White: '#f2f5fa' };

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

class Console {
  constructor(opts) {
    this.opts = opts || {};
    this.hist = []; this.histIdx = -1; this.draft = '';
    this.onRun = this.opts.onRun || (() => {});
    this.pending = null;
    this.makeInterp();
    this.build();
    this.banner();
  }
  /* opts.makeEnv / opts.cwd / opts.setup let another environment (the Azure Cloud Shell) reuse this widget */
  makeInterp() {
    this.env = this.opts.makeEnv ? this.opts.makeEnv() : PSX.buildEnv(); this.env.isAdmin = true;
    this.I = new PSX.Interp(this.env);
    this.I.cwd = this.opts.cwd || 'C:\\Users\\Administrator';
    if (this.opts.setup) this.opts.setup(this.I, this.env);
  }
  reset(keepHistory) {
    this.makeInterp(); this.pending = null; if (this.input) this.input.disabled = false;
    if (!keepHistory) { this.hist = []; }
    this.out.innerHTML = ''; this.banner(); this.updatePrompt();
  }
  build() {
    const root = this.root = document.createElement('div'); root.className = 'term';
    this.out = document.createElement('div'); this.out.className = 'term-out'; this.out.setAttribute('aria-live', 'polite');
    const inWrap = document.createElement('div'); inWrap.className = 'term-in';
    this.promptEl = document.createElement('span'); this.promptEl.className = 'term-prompt';
    this.input = document.createElement('textarea'); this.input.className = 'term-input'; this.input.rows = 1; this.input.spellcheck = false; this.input.autocapitalize = 'off'; this.input.setAttribute('aria-label', 'שורת פקודה'); this.input.dir = 'ltr';
    inWrap.appendChild(this.promptEl); inWrap.appendChild(this.input);
    root.appendChild(this.out); root.appendChild(inWrap);
    this.updatePrompt();
    this.input.addEventListener('keydown', e => this.onKey(e));
    this.input.addEventListener('input', () => this.autosize());
    root.addEventListener('mousedown', e => { if (e.target === this.input) return; const sel = window.getSelection(); if (sel && sel.toString()) return; });
    root.addEventListener('click', e => { const sel = window.getSelection(); if (sel && sel.toString().length) return; if (e.target.closest('.term-cmd')) { this.input.value = e.target.closest('.term-cmd').dataset.cmd; this.autosize(); } this.input.focus(); });
  }
  updatePrompt() { this.promptEl.textContent = this.I.prompt(); }
  autosize() { this.input.style.height = 'auto'; this.input.style.height = Math.min(this.input.scrollHeight, 160) + 'px'; }
  focus(opts) { this.input.focus(opts); }
  banner() {
    if (this.opts.banner) { this.writeRaw(typeof this.opts.banner === 'function' ? this.opts.banner(this.env) : this.opts.banner); return; }
    this.writeRaw('<span class="t-dim">Windows PowerShell — מסוף אימון (סביבת corp.local מדומה)\nהקלידו <b>Get-Help</b> לעזרה, <b>Get-Command</b> לרשימת פקודות, <b>help</b> לפקודה מודרכת.\nזו סביבה מדומה ובטוחה: כל פעולה אפשרית, שום דבר לא משפיע על מערכת אמיתית.</span>\n');
  }
  onKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.submit(); return; }
    if (e.key === 'ArrowUp' && !this.input.value.includes('\n')) { e.preventDefault(); this.histNav(-1); return; }
    if (e.key === 'ArrowDown' && !this.input.value.includes('\n')) { e.preventDefault(); this.histNav(1); return; }
    if (e.key === 'Tab') { e.preventDefault(); this.complete(e.shiftKey ? -1 : 1); return; }
    if (e.key === 'c' && e.ctrlKey) { if (!window.getSelection().toString()) { e.preventDefault(); this.writeRaw(esc(this.I.prompt()) + esc(this.input.value) + '<span class="t-dim">^C</span>\n'); this.input.value = ''; this.autosize(); } return; }
    if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); this.out.innerHTML = ''; return; }
    this.tabState = null;
  }
  histNav(dir) {
    if (!this.hist.length) return;
    if (this.histIdx === -1) { this.draft = this.input.value; this.histIdx = this.hist.length; }
    this.histIdx = Math.max(0, Math.min(this.hist.length, this.histIdx + dir));
    this.input.value = this.histIdx === this.hist.length ? this.draft : this.hist[this.histIdx];
    this.autosize(); setTimeout(() => this.input.setSelectionRange(this.input.value.length, this.input.value.length), 0);
  }
  complete(dir) {
    const val = this.input.value, pos = this.input.selectionStart;
    if (this.tabState && this.tabState.base === val) { this.tabState.i = (this.tabState.i + dir + this.tabState.opts.length) % this.tabState.opts.length; this.applyComplete(); return; }
    const left = val.slice(0, pos);
    /* native commands with their own completer (az <group> <command> --arg) */
    const segCmd = PSX.lc(this.curCmdName(left) || '');
    if (PSX.NATIVE_COMPLETE && PSX.NATIVE_COMPLETE[segCmd] && /\s/.test(left.split(/[|;]/).pop().replace(/^\s+/, ''))) {
      const r = PSX.NATIVE_COMPLETE[segCmd](left);
      if (r && r.opts && r.opts.length) { this.tabState = { base: null, frag: r.frag, start: pos - r.frag.length, end: pos, opts: r.opts, i: dir > 0 ? 0 : r.opts.length - 1 }; this.applyComplete(); }
      return;
    }
    const m = /([A-Za-z][\w-]*|\$[\w:]*|-[\w]*)$/.exec(left);
    if (!m) return;
    const frag = m[0]; let opts = [];
    const allowed = d => !this.env.cmdFilter || this.env.cmdFilter(d);
    if (frag[0] === '$') { const names = this.I.global.names().concat(['_', 'PSItem', 'true', 'false', 'null', 'PSVersionTable', 'Error']); opts = names.filter(n => PSX.lc('$' + n).startsWith(PSX.lc(frag))).map(n => '$' + n); }
    else if (frag[0] === '-') { const cmd = this.curCmdName(left); const def = cmd && PSX.CMDS_LC[PSX.lc(cmd)]; if (def) { const ps = Object.keys(def.params || {}).concat(Object.keys(PSX.COMMON)); opts = ps.filter(p => PSX.lc('-' + p).startsWith(PSX.lc(frag))).map(p => '-' + p); } }
    else { const cmds = Object.values(PSX.CMDS).filter(allowed).map(d => d.name).filter((v, i, a) => a.indexOf(v) === i); const al = Object.keys(PSX.ALIASES); const nat = Object.keys(PSX.NATIVE).filter(n => !this.env.nativeAllow || this.env.nativeAllow.includes(n)).concat(Object.keys(this.env.natives || {})); opts = cmds.concat(al, nat).filter(n => PSX.lc(n).startsWith(PSX.lc(frag))); opts = [...new Set(opts)].sort(); }
    if (!opts.length) return;
    this.tabState = { base: null, frag, start: pos - frag.length, end: pos, opts, i: dir > 0 ? 0 : opts.length - 1 };
    this.applyComplete();
  }
  applyComplete() {
    const t = this.tabState, pick = t.opts[t.i];
    const val = this.input.value;
    this.input.value = val.slice(0, t.start) + pick + val.slice(t.end);
    t.end = t.start + pick.length; t.base = this.input.value;
    const p = t.start + pick.length; this.input.setSelectionRange(p, p); this.autosize();
    if (t.opts.length > 1 && this.opts.showCompletions !== false) this.hintCompletions(t.opts, t.i);
  }
  hintCompletions(opts, idx) { /* subtle: show count in prompt area via title */ this.input.title = opts.length > 1 ? `${idx + 1}/${opts.length}: ${opts.slice(0, 8).join('  ')}${opts.length > 8 ? ' …' : ''}` : ''; }
  curCmdName(left) { const parts = left.split(/[|;]/).pop().trim().split(/\s+/); return parts[0]; }
  /* destructive commands: opts.confirm(src) returns a reason, and the command waits for an explicit OK */
  askConfirm(src, why) {
    this.input.value = ''; this.autosize(); this.input.disabled = true; this.pending = src;
    const box = document.createElement('div'); box.className = 'term-confirm';
    box.innerHTML = '<div class="tc-msg" dir="rtl"><b>אישור נדרש: פעולה הרסנית</b><span>' + esc(why) + '</span></div><div class="tc-cmd">' + esc(this.I.prompt() + src) + '</div><div class="tc-btns" dir="rtl"><button type="button" class="tc-yes">הרץ את הפקודה</button><button type="button" class="tc-no">ביטול</button></div>';
    this.out.appendChild(box); this.scroll();
    const done = label => { box.querySelector('.tc-btns').innerHTML = '<span class="tc-done">' + label + '</span>'; box.classList.add('is-done'); this.input.disabled = false; this.pending = null; };
    box.querySelector('.tc-yes').onclick = () => { done('אושר והורץ'); this.input.value = src; this.submit(true); this.focus({ preventScroll: true }); };
    box.querySelector('.tc-no').onclick = () => { done('בוטל, הפקודה לא הורצה'); this.input.value = src; this.autosize(); this.focus({ preventScroll: true }); };
    setTimeout(() => { const b = box.querySelector('.tc-no'); if (b) b.focus({ preventScroll: true }); }, 0);
  }
  submit(force) {
    if (this.pending) return;
    const src = this.input.value;
    if (!force && this.opts.confirm && src.trim()) { const why = this.opts.confirm(src); if (why) { this.askConfirm(src, why); return; } }
    this.input.value = ''; this.input.title = ''; this.autosize(); this.tabState = null; this.histIdx = -1;
    this.writeRaw('<span class="t-prompt">' + esc(this.I.prompt()) + '</span>' + esc(src) + '\n');
    if (src.trim() === '') return;
    this.hist.push(src); this.I.history.push(src);
    if (/^\s*(clear|cls)\s*$/i.test(src)) { this.out.innerHTML = ''; return; }
    if (/^\s*exit\s*$/i.test(src)) { if (this.I.session) { this.I.session = null; this.updatePrompt(); } return; }
    let res;
    try { res = this.I.run(src); }
    catch (err) { this.writeRaw('<span class="t-err">' + esc('שגיאה פנימית: ' + (err && err.message)) + '</span>\n'); console.error(err); return; }
    this.renderResult(res);
    this.updatePrompt();
    this.scroll();
    try { this.onRun(src, res, this.env, this.I); } catch (e) { console.error(e); }
  }
  renderResult(res) {
    for (const d of res.display) {
      if (d.k === 'clear') { this.out.innerHTML = ''; continue; }
      if (d.k === 'gridview') { this.renderGrid(d); continue; }
      if (d.k === 'help') { this.renderHelp(d); continue; }
    }
    const lines = PSX.render(res.display.filter(d => d.k !== 'clear' && d.k !== 'gridview' && d.k !== 'help'), { concise: !!this.env.concise });
    for (const l of lines) {
      const cls = { err: 't-err', warn: 't-warn', note: 't-note', verbose: 't-verbose', host: 't-host' }[l.cls] || 't-out';
      let style = '';
      if (l.cls === 'host' && l.color) style += 'color:' + (COLORMAP[l.color] || '') + ';';
      if (l.cls === 'host' && l.bg) style += 'background:' + (COLORMAP[l.bg] || '') + ';';
      const prefix = l.cls === 'note' ? '<span class="t-note-badge">i</span> ' : '';
      /* Hebrew explanations read right-to-left inside the left-to-right terminal */
      const dir = l.cls === 'note' || l.cls === 'err' ? (/[\u0590-\u05FF]/.test(l.text) ? ' dir="rtl"' : '') : '';
      this.writeRaw(`<span class="${cls}"${dir}${style ? ' style="' + style + '"' : ''}>${prefix}${esc(l.text) || '&nbsp;'}</span>\n`);
    }
  }
  renderHelp(d) {
    const h = d.help, def = d.def;
    const name = d.cmd;
    const L = [];
    L.push('<span class="t-help-h">NAME</span>'); L.push('    ' + name);
    if (h.synopsis) { L.push(''); L.push('<span class="t-help-h">SYNOPSIS</span>'); L.push('    ' + esc(h.synopsis)); }
    if (d.mode === 'param' && h.params) { const p = Object.keys(h.params).find(k => PSX.lc(k).startsWith(PSX.lc(d.param))); L.push(''); L.push('<span class="t-help-h">-' + (p || d.param) + '</span>'); L.push('    ' + esc(p ? h.params[p] : 'אין תיעוד לפרמטר זה.')); this.writeHelp(L); return; }
    if (h.syntax && d.mode !== 'examples') { L.push(''); L.push('<span class="t-help-h">SYNTAX</span>'); h.syntax.forEach(s => L.push('    ' + esc(s))); }
    if (h.description && (d.mode === 'full' || d.mode === 'detailed' || d.mode === 'default')) { L.push(''); L.push('<span class="t-help-h">DESCRIPTION</span>'); L.push('    ' + wrap(esc(h.description), 92, '    ')); }
    if (h.params && (d.mode === 'full')) { L.push(''); L.push('<span class="t-help-h">PARAMETERS</span>'); for (const k in h.params) { L.push('    <span class="t-help-p">-' + k + '</span>'); L.push('        ' + wrap(esc(h.params[k]), 88, '        ')); L.push(''); } }
    if (h.examples && (d.mode === 'examples' || d.mode === 'full' || d.mode === 'detailed')) { L.push(''); L.push('<span class="t-help-h">EXAMPLES</span>'); h.examples.forEach((ex, i) => { L.push(''); L.push('    <span class="t-dim">-------- EXAMPLE ' + (i + 1) + ' --------</span>'); L.push('    <span class="term-cmd t-cmd" data-cmd="' + esc(ex[0]).replace(/"/g, '&quot;') + '">PS C:\\&gt; ' + esc(ex[0]) + '</span>'); L.push('    ' + wrap(esc(ex[1]), 88, '    ')); }); }
    if (!h.synopsis && !h.syntax) { L.push('    ' + esc(h.__about || 'אין תיעוד מפורט לפקודה זו במסוף האימון.')); }
    if (d.mode === 'default' && h.examples) { L.push(''); L.push('<span class="t-dim">    לדוגמאות: Get-Help ' + name + ' -Examples    לעזרה מלאה: Get-Help ' + name + ' -Full</span>'); }
    this.writeHelp(L);
  }
  writeHelp(L) { this.writeRaw('\n' + L.join('\n') + '\n'); }
  renderGrid(d) {
    const box = document.createElement('div'); box.className = 't-grid';
    const title = document.createElement('div'); title.className = 't-grid-title'; title.textContent = '▦ ' + d.title + ' (' + d.rows.length + ' שורות)'; box.appendChild(title);
    const tbl = document.createElement('table');
    const cols = d.cols;
    const thead = document.createElement('tr'); cols.forEach(c => { const th = document.createElement('th'); th.textContent = c; thead.appendChild(th); }); tbl.appendChild(thead);
    d.rows.slice(0, 200).forEach(r => { const tr = document.createElement('tr'); cols.forEach(c => { const td = document.createElement('td'); td.textContent = PSX.cellStr(PSX.getProp(r, c)); tr.appendChild(td); }); tbl.appendChild(tr); });
    box.appendChild(tbl); this.out.appendChild(box); this.scroll();
  }
  writeRaw(html) { const span = document.createElement('div'); span.className = 'term-line'; span.innerHTML = html; this.out.appendChild(span); this.scroll(); }
  scroll() { const sc = this.opts.scrollContainer || this.out; requestAnimationFrame(() => { sc.scrollTop = sc.scrollHeight; }); }
  exec(src, o) { if (this.pending) return false; this.input.value = src; this.submit(o && o.noConfirm); return true; }
}
function wrap(s, width, indent) {
  const words = s.split(' '); let line = '', out = [];
  for (const w of words) { if ((line + ' ' + w).length > width && line) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; }
  if (line) out.push(line);
  return out.join('\n' + (indent || ''));
}
PSX.Console = Console;
})(typeof window !== 'undefined' ? window : globalThis);
