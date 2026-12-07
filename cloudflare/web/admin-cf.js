/* Admin page of the Cloudflare version: users (by email) and their progress. */
(function () {
  'use strict';
  const W = window.WSA, { $, api, esc, when, modal, toast } = W;
  let me = null, users = [], open = null;

  const EV = {
    visit: 'כניסה לאתר', logout: 'יציאה', denied: 'ניסיון כניסה בלי הרשאה',
    admin_create_user: 'הוספת משתמש', admin_update_user: 'עדכון משתמש', admin_reset_progress: 'איפוס התקדמות', admin_delete_user: 'מחיקת משתמש',
  };
  const meter = (n, of) => {
    if (n == null || !of) return '<span class="muted">–</span>';
    const p = Math.round(n / of * 100);
    return `<span class="meter" title="${p}%"><i><b style="width:${p}%"></b></i>${n}/${of}</span>`;
  };
  function cells(u) {
    const s = u.progress && u.progress.summary, t = s && s.tot;
    if (!s || !t) return '<td class="num muted">–</td>'.repeat(7);
    let right = 0, done = 0, total = 0; const tip = [];
    for (const [id, label, n] of t.topics || []) { const q = (s.q || {})[id]; total += n; if (q) { done += q[0]; right += q[1]; tip.push(`${label}: ${q[1]} נכונות מתוך ${q[0]}`); } }
    const quiz = total ? `<span title="${esc(tip.join(' · ') || 'עוד לא ענה על בחנים')}">${meter(done, total)}${done ? `<span class="qnote">${Math.round(right / done * 100)}% נכון</span>` : ''}</span>` : '–';
    const z = s.z;
    const az = z ? `${z[0]}/${z[2] || 20} מעבדות${z[1] != null ? ` · מבחן ${z[1]}%` : ''}` : '<span class="muted">–</span>';
    /* x: the investigation room, [cases solved, stars, cases] */
    const x = Array.isArray(s.x) ? s.x : null;
    const ir = x ? `${meter(x[0], x[2] || 5)}<span class="qnote">${x[1]} כוכבים</span>` : '<span class="muted">–</span>';
    return `<td class="num">${meter(s.l, t.l)}</td><td class="num">${meter(s.m, t.m)}</td><td class="num">${meter(s.s, t.s)}</td><td class="num">${meter(s.b, t.b)}</td><td class="num">${quiz}</td><td class="num">${az}</td><td class="num">${ir}</td>`;
  }
  function badges(u) {
    const b = [];
    if (u.role === 'admin') b.push(`<span class="badge role"${u.pinned ? ' title="מוגדר ב-ADMIN_EMAILS"' : ''}>מנהל</span>`);
    b.push(u.disabled ? '<span class="badge bad">מושבת</span>' : u.lastSeen ? '<span class="badge ok">פעיל</span>' : '<span class="badge warn">עוד לא נכנס</span>');
    return b.join('');
  }
  function actionsRow(u) {
    const locked = u.pinned || u.email === me.user.email;
    return `<tr class="actions-row" data-for="${esc(u.email)}"><td colspan="12"><div class="act-grid">
      <div class="grp"><label class="field">שם<input type="text" maxlength="40" value="${esc(u.name)}" data-k="name"></label><button class="btn sm" data-act="name">שמירה</button></div>
      ${locked ? `<p class="fine">${u.pinned ? 'מנהל קבוע (מוגדר ב-ADMIN_EMAILS בקובץ wrangler.jsonc).' : 'זה החשבון שלכם.'}</p>` : `
      <div class="grp">
        <button class="btn sm ghost" data-act="role">${u.role === 'admin' ? 'הפוך ללומד' : 'הפוך למנהל'}</button>
        <button class="btn sm ${u.disabled ? '' : 'danger'}" data-act="toggle">${u.disabled ? 'הפעלה' : 'השבתה'}</button>
        <button class="btn sm danger" data-act="delete">מחיקה</button>
      </div>`}
      <div class="grp"><button class="btn sm danger" data-act="progress">איפוס התקדמות</button></div>
      <p class="fine">נוסף ${esc(when(u.created))}</p>
    </div></td></tr>`;
  }
  function render() {
    const tb = $('users').querySelector('tbody');
    tb.innerHTML = users.map(u => `<tr class="${u.disabled ? 'is-off' : ''}" data-id="${esc(u.email)}">
      <td><div class="dname">${esc(u.name || u.email.split('@')[0])}</div><div class="uname">${esc(u.email)}</div></td>
      <td>${badges(u)}</td>
      <td>${esc(when(u.lastSeen))}</td>
      ${cells(u)}
      <td>${esc(when(u.progress && u.progress.updated))}</td>
      <td><button class="btn sm ghost" data-toggle="${esc(u.email)}" aria-expanded="${open === u.email}">${open === u.email ? 'סגירה' : 'ניהול'}</button></td>
    </tr>${open === u.email ? actionsRow(u) : ''}`).join('') || '<tr><td colspan="12" class="muted">אין עדיין משתמשים</td></tr>';
    const week = Date.now() - 7 * 864e5, active = users.filter(u => !u.disabled);
    const stat = (n, label) => `<div class="stat"><b>${n}</b><span>${esc(label)}</span></div>`;
    const withLessons = active.filter(u => u.progress && u.progress.summary && u.progress.summary.tot);
    const avg = withLessons.length ? Math.round(withLessons.reduce((a, u) => a + u.progress.summary.l / u.progress.summary.tot.l, 0) / withLessons.length * 100) : null;
    $('stats').innerHTML = stat(active.length, 'משתמשים פעילים') + stat(active.filter(u => u.lastSeen && new Date(u.lastSeen) > week).length, 'נכנסו בשבוע האחרון')
      + stat(active.filter(u => !u.lastSeen).length, 'עוד לא נכנסו') + stat(avg == null ? '–' : avg + '%', 'ממוצע שיעורים שהושלמו');
    $('usersNote').textContent = `${users.length} משתמשים`;
  }
  async function load() {
    const r = await api('GET', '/api/admin/users');
    if (!r.ok) { toast('טעינת המשתמשים נכשלה'); return; }
    users = r.data.users; render();
    const a = await api('GET', '/api/admin/audit');
    if (a.ok) $('audit').querySelector('tbody').innerHTML = a.data.events.map(e => `<tr>
      <td>${esc(when(e.t))}</td><td class="ev" style="color:${e.ev === 'denied' ? 'var(--bad)' : 'inherit'}">${esc(EV[e.ev] || e.ev)}${e.detail ? ` <span class="muted">(${esc(e.detail)})</span>` : ''}</td>
      <td><span class="mono">${esc(e.user || '')}</span></td><td><span class="mono">${esc(e.target || '')}</span></td><td><span class="mono">${esc(e.ip || '')}</span></td></tr>`).join('') || '<tr><td colspan="5" class="muted">אין עדיין אירועים</td></tr>';
  }
  const confirm = (title, txt, label) => modal(title, `<p>${esc(txt)}</p>`, [{ label, value: true, cls: 'danger' }, { label: 'ביטול', value: false, cls: 'ghost' }]);
  const post = body => api('POST', '/api/admin/user', body);

  async function act(u, what, row) {
    const name = u.name || u.email; let r;
    if (what === 'name') { r = await post({ action: 'update', email: u.email, name: row.querySelector('[data-k=name]').value }); if (r.ok) toast('השם נשמר'); }
    else if (what === 'role') {
      const to = u.role === 'admin' ? 'learner' : 'admin';
      if (!await confirm(to === 'admin' ? `${name} יהיה מנהל` : `${name} יחזור להיות לומד`, to === 'admin' ? 'מנהל רואה את ההתקדמות של כולם, מוסיף ומסיר משתמשים ורואה את היומן.' : 'המשתמש יאבד את הגישה לדף הניהול.', 'אישור')) return;
      r = await post({ action: 'update', email: u.email, role: to });
    } else if (what === 'toggle') {
      if (!u.disabled && !await confirm(`השבתת ${name}`, 'המשתמש לא יוכל להיכנס לאתר עד שתפעילו אותו שוב. ההתקדמות שלו נשמרת.', 'השבתה')) return;
      r = await post({ action: 'update', email: u.email, disabled: !u.disabled });
    } else if (what === 'delete') {
      if (!await confirm(`מחיקת ${name}`, 'המשתמש יוסר מהרשימה, וכל ההתקדמות שלו תימחק. אי אפשר לבטל את הפעולה.', 'מחיקה')) return;
      r = await post({ action: 'delete', email: u.email }); if (r.ok) { open = null; toast('המשתמש נמחק'); }
    } else if (what === 'progress') {
      if (!await confirm(`איפוס ההתקדמות של ${name}`, 'כל ההתקדמות של המשתמש באתר תימחק: בחנים, שיעורים, משימות, תקלות, מעבדות, חקירות ומבחני AZ-104. אי אפשר לבטל את הפעולה.', 'מחיקת ההתקדמות')) return;
      r = await post({ action: 'reset-progress', email: u.email }); if (r.ok) toast('ההתקדמות אופסה');
    }
    if (r && !r.ok) await modal('הפעולה נכשלה', `<p>${esc(r.data.message || 'שגיאה בשרת. נסו שוב.')}</p>`, [{ label: 'סגירה', value: true }]);
    await load();
  }
  $('users').addEventListener('click', e => {
    const t = e.target.closest('[data-toggle]');
    if (t) { open = open === t.dataset.toggle ? null : t.dataset.toggle; render(); return; }
    const b = e.target.closest('[data-act]');
    if (b) { const row = b.closest('tr'); const u = users.find(x => x.email === row.dataset.for); if (u) act(u, b.dataset.act, row); }
  });
  $('add').addEventListener('submit', async e => {
    e.preventDefault(); $('aErr').textContent = '';
    const body = { action: 'create', email: $('aMail').value.trim().toLowerCase(), name: $('aName').value.trim(), role: $('aRole').value };
    if (!body.email) { $('aErr').textContent = 'מלאו כתובת מייל.'; return; }
    const r = await post(body);
    if (!r.ok) { $('aErr').textContent = r.data.message || 'ההוספה נכשלה.'; return; }
    $('add').reset(); toast('המשתמש נוסף'); await load();
  });
  $('refresh').addEventListener('click', load);
  $('out').addEventListener('click', W.logout);
  (async () => {
    const r = await api('GET', '/api/me'); if (!r.ok) return;
    me = r.data; me.user.email = me.user.email || me.user.username; W.csrf = me.csrf;
    $('who').textContent = me.user.display || me.user.email;
    await load();
  })();
})();
