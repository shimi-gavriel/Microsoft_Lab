/* az-scen-monitor.js: AZ-104 labs, domain E (monitor and maintain). */
(function (G) {
'use strict';
const AZ = G.AZ; if (!AZ || !AZ.defLab) return;
const T = AZ.T, L = AZ.L, lc = AZ.lc;
const UPN = a => `${a}@contosolab.onmicrosoft.com`;
const RUN = (rg, vm, script) => `az vm run-command invoke -g ${rg} -n ${vm} --command-id RunShellScript --scripts "${script}" --query "value[0].message" -o tsv`;
const KQL = (st, ws, q) => `az monitor log-analytics query -w ${AZ.find(st, T.law, ws).customerId} --analytics-query "${q}" -o table`;

/* ---------------------------------------------------------------- E1 ---------------------------------------------------------------- */
const alertOf = st => AZ.find(st, T.alert, 'alert-cpu-app01');
/* Alert instances: a stateful metric alert fires when its condition becomes true and resolves when it
   clears. Instances from before the learner's last change are evaluated with the original
   configuration, so fixing the rule never rewrites what already happened. */
function e1Eval(st) { const r = AZ.alertEval(st, alertOf(st)); const seq = r.results.slice().reverse(); const inst = []; let prev = false; for (const x of seq) { if (x.met && !prev) inst.push(Object.assign({ t: Date.parse(x.at), notes: r.notifications }, x)); prev = x.met; } return { r, inst }; }
const e1Changed = st => Math.max(alertOf(st).updatedOn || 0, AZ.find(st, T.ag, 'ag-noc').updatedOn || 0);
function e1Timeline(st, run) {
  const now = e1Eval(st); const changed = e1Changed(st);
  const open = !!(now.r.results.length && now.r.results[0].met);
  if (!run || !run.init || !changed) return { r: now.r, inst: now.inst.sort((a, b) => b.t - a.t), open, changed: 0 };
  const old = AZ.clone(run.init); old.clock = st.clock;
  const inst = e1Eval(old).inst.filter(x => x.t < changed).concat(now.inst.filter(x => x.t >= changed)).sort((a, b) => b.t - a.t);
  return { r: now.r, inst, open, changed };
}
const e1Note = x => x.notes.map(n => `${n.ag || ''}/${n.receiver || ''}: ${n.ok ? 'Sent' : 'Not sent (' + n.why + ')'}`).join('; ') || 'no action group';
function e1History(st, v, run) {
  const { r, inst, open } = e1Timeline(st, run); const al = alertOf(st);
  if (!al.enabled) return ['alert-cpu-app01 is disabled. No evaluations.'];
  if (!inst.length) return ['No alerts in the last hour for alert-cpu-app01.', `Evaluations: ${r.results.length}, highest evaluated value: ${r.maxValue == null ? '-' : r.maxValue}`];
  const lines = [`Alerts in the last hour for alert-cpu-app01: ${inst.length}`, '', 'Fired time (UTC)     Monitor condition  Value  Notifications'];
  inst.forEach((x, i) => lines.push(`${x.at.slice(0, 16).replace('T', ' ')}     ${i === 0 && open ? 'Fired   ' : 'Resolved'}           ${String(x.value).padEnd(6)} ${e1Note(x)}`));
  return lines;
}
AZ.defLab({
  id: 'E1', domain: 'E', level: 2, minutes: 15,
  title: 'קפיצות CPU, ואף התראה לא נשלחה',
  skills: ['Create and configure alert rules', 'Configure action groups', 'Interpret metrics in Azure Monitor'],
  ticket: { id: 'PRB0007731', from: 'אבי פרץ · NOC', priority: 'P3', opened: 'היום, 09:00', text: 'לקוחות מתלוננים על איטיות לסירוגין בשירות ההזמנות. בגרף של vm-app01 רואים קפיצות של CPU ל-100%, כל כמה דקות. יש לנו התראה על CPU גבוה ל-vm-app01, אבל אף מייל לא הגיע ל-NOC. צריך שההתראה תעבוד לפני סוף השבוע.', quote: 'alert-cpu-app01 · Severity 2 · Enabled' },
  org: 'צוות ה-NOC מקבל התראות Azure Monitor במייל דרך Action Group משותף. כלל ההתראה נוצר לפני חודש מתבנית של שרת אחר.',
  env: [['VM', 'vm-app01 (RG-APP), Standard_D2s_v5'], ['Alert rule', 'alert-cpu-app01 (RG-MON)'], ['Action group', 'ag-noc (RG-MON), נמען: noc-team'], ['דרישה', 'התראה כשה-CPU מגיע ל-90% ומעלה']],
  diagram: { w: 720, h: 200, groups: [{ label: 'RG-MON', x: 280, y: 20, w: 420, h: 160, kind: 'rg' }], nodes: [{ id: 'vm', x: 120, y: 100, kind: 'vm', label: 'vm-app01', sub: 'Percentage CPU' }, { id: 'al', x: 380, y: 100, kind: 'alert', label: 'alert-cpu-app01' }, { id: 'ag', x: 560, y: 100, kind: 'ag', label: 'ag-noc', sub: 'email: noc-team' }], edges: [['vm', 'al', 'metric'], ['al', 'ag', 'fires →'], ] },
  causes: [
    { id: 'scope', text: 'כלל ההתראה מוגדר על מכונה אחרת (Scope שגוי).' },
    { id: 'agg', text: 'הכלל בודק ממוצע על חלון זמן ארוך, ולכן קפיצות קצרות לא חוצות את הסף.' },
    { id: 'receiver', text: 'ההתראה מופעלת, אבל נמען המייל ב-Action Group במצב Disabled.' },
    { id: 'disabled', text: 'כלל ההתראה כבוי.' },
    { id: 'agent', text: 'למכונה אין Azure Monitor Agent, ולכן אין לה מדדי CPU.' },
  ],
  tools: [
    { id: 'rule', label: 'הגדרת כלל ההתראה', cmd: () => 'az monitor metrics alert show -g RG-MON -n alert-cpu-app01 --query "{enabled:enabled, scopes:scopes, window:windowSize, frequency:evaluationFrequency, condition:criteria.allOf[0], actions:actions[].actionGroupId}"', tags: ['alert'] },
    { id: 'cpu', label: 'Percentage CPU של vm-app01 (ממוצע ומקסימום, 5 דקות)', cmd: st => `az monitor metrics list --resource ${AZ.find(st, T.vm, 'vm-app01').id} --metric "Percentage CPU" --interval PT5M --aggregation Average Maximum --offset 1h -o table`, tags: ['metrics'] },
    { id: 'ag', label: 'ה-Action group ag-noc', cmd: () => 'az monitor action-group show -g RG-MON -n ag-noc --query "{enabled:enabled, email:emailReceivers}"', tags: ['action-group'] },
    { id: 'fired', label: 'היסטוריית ההתראות של הכלל (Monitor › Alerts)', view: (st, v, run) => e1History(st, v, run), tags: ['alert-history'] },
    { id: 'vms', label: 'מכונות ב-RG-APP', cmd: () => 'az vm list -g RG-APP -d --query "[].{name:name, id:id, power:powerState}" -o table', tags: ['vm-list'] },
  ],
  fixes: [
    { id: 'scope', label: 'עדכון ה-Scope של הכלל ל-vm-app01', cmd: st => `az monitor metrics alert update -g RG-MON -n alert-cpu-app01 --scopes ${AZ.find(st, T.vm, 'vm-app01').id}` },
    { id: 'agg', label: 'שינוי התנאי למקסימום מעל 90, חלון 5 דקות', cmd: () => 'az monitor metrics alert update -g RG-MON -n alert-cpu-app01 --add-condition "max Percentage CPU > 90" --remove-conditions cond0 --window-size 5m' },
    { id: 'enable', label: 'הפעלת הנמען noc-team ב-ag-noc', cmd: () => 'az monitor action-group enable-receiver -g RG-MON --action-group ag-noc -n noc-team' },
    { id: 'low', label: 'הורדת הסף לממוצע מעל 40', cmd: () => 'az monitor metrics alert update -g RG-MON -n alert-cpu-app01 --add-condition "avg Percentage CPU > 40" --remove-conditions cond0' },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK'); AZ.ensureRg(st, 'RG-APP'); AZ.ensureRg(st, 'RG-MON');
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24' }]);
    const a1 = AZ.mkVm(st, 'RG-APP', 'vm-app01', { subnet: AZ.subnetId(vnet, 'snet-app'), ip: '10.10.2.4', size: 'Standard_D2s_v5', guest: { cpu: [{ from: -1e9, pattern: 'steady', base: 22 }, { from: -600, pattern: 'spike', base: 30 }] } });
    const a2 = AZ.mkVm(st, 'RG-APP', 'vm-app02', { subnet: AZ.subnetId(vnet, 'snet-app'), ip: '10.10.2.5', size: 'Standard_D2s_v5' });
    const ag = AZ.mkAg(st, 'RG-MON', 'ag-noc', 'noc', [{ name: 'noc-team', email: 'noc@contoso.co.il', status: v.id === 'c' ? 'Disabled' : 'Enabled' }]);
    AZ.mkAlert(st, 'RG-MON', 'alert-cpu-app01', { scopes: [v.id === 'a' ? a2 : a1], agg: v.id === 'b' ? 'Average' : 'Maximum', window: v.id === 'b' ? 'PT15M' : 'PT5M', threshold: 90, actions: [ag], description: 'High CPU on orders API (copied from vm-app02 template)' });
    AZ.history(st, [[60 * 24 * 30, 'Microsoft.Insights/metricAlerts/write', 'Create or update metric alert', alertOf(st).id, UPN('avi')]]);
  },
  works: st => { const r = AZ.alertEval(st, alertOf(st)); return r.fired && r.delivered && alertOf(st).scopes.some(s => lc(s) === lc(AZ.find(st, T.vm, 'vm-app01').id)); },
  verify(st, v, run) {
    const changed = e1Changed(st); let waited = 0;
    const fresh = () => e1Timeline(st, run).inst.filter(x => x.t >= changed);
    while (!fresh().length && waited < 16) { AZ.tick(st, 1); waited++; }
    const got = fresh(); const lines = waited ? [`(המתנה של ${waited} דקות למדידות חדשות)`] : [];
    if (!got.length) lines.push('No alert fired for alert-cpu-app01 in the evaluated period.');
    else lines.push(`Alert fired at ${got[0].at.slice(11, 16)} UTC, value ${got[0].value}`, `Notifications: ${e1Note(got[0])}`);
    return this.works(st) && got.length && got[0].notes.some(n => n.ok) ? L.ok('ההתראה מופעלת על הקפיצות והמייל נשלח ל-NOC.', lines) : L.bad('ההתראה עדיין לא מגיעה ל-NOC.', lines);
  },
  relevant: () => ['alert-cpu-app01', 'ag-noc'],
  risks: [{ id: 'noisy', penalty: 5, label: 'הסף הורד לרמה שבה ההתראה תופעל כמעט תמיד. התראה שמרעישה כל הזמן מפסיקה לקבל תשומת לב.', test: st => alertOf(st).criteria.allOf.some(c => c.threshold < 70) }],
  hint1: 'בדקו את שלוש החוליות לפי הסדר: האם הכלל מסתכל על המכונה הנכונה, האם התנאי שלו מתקיים בפועל, והאם ההודעה נשלחת.',
  variants: [
    { id: 'a', cause: 'scope', key: ['alert', 'vm-list'], hints: ['על איזה משאב הכלל מוגדר? השוו את ה-Scope ל-ID של vm-app01.', 'ה-Scope הוא vm-app02: הכלל הועתק מתבנית ולא עודכן. vm-app02 רגועה, ולכן ההתראה לא מופעלת. מעדכנים את ה-Scope ל-vm-app01.'], solution: ['scope'],
      explain: { cause: 'הכלל alert-cpu-app01 נוצר מתבנית של vm-app02, וה-Scope לא עודכן. הכלל מודד את vm-app02, שה-CPU שלה נמוך, ולכן התנאי אף פעם לא מתקיים.', why: 'שם הכלל לא קובע כלום: מה שנמדד הוא ה-Scope. בהיסטוריית ההפעלות לא מופיעה אף הפעלה, וזה סימן שהבעיה לפני ה-Action group.', fix: ['az monitor metrics alert update -g RG-MON -n alert-cpu-app01 --scopes <vm-app01 ID>'], prevent: 'יוצרים התראות מתבנית (Bicep) עם פרמטר של המשאב, ובודקים כל כלל חדש בהפעלה יזומה.', wrong: 'ה-Action group תקין והנמען Enabled. הכלל פעיל.' } },
    { id: 'b', cause: 'agg', key: ['metrics', 'alert'], hints: ['השוו בגרף בין Average ל-Maximum בחלונות של 5 דקות. ומה הכלל בודק, ועל איזה חלון?', 'הכלל בודק Average על PT15M. הקפיצות נמשכות כ-4 דקות, ולכן הממוצע נשאר סביב 50. Maximum על PT5M חוצה את 90 בכל קפיצה.'], solution: ['agg'], risky: ['low'],
      explain: { cause: 'הכלל בודק את ממוצע ה-CPU על חלון של 15 דקות. הקפיצות ל-100% נמשכות כ-4 דקות בכל פעם, וביתר הזמן ה-CPU סביב 30%. הממוצע לחלון נשאר בערך 50%, רחוק מ-90.', why: 'הצבירה (aggregation) והחלון קובעים מה ההתראה "רואה". ממוצע מחליק קפיצות קצרות, ומקסימום מראה אותן. התאמה נכונה לדרישה "להתריע כשמגיעים ל-90%" היא Maximum על חלון קצר.', fix: ['az monitor metrics alert update -g RG-MON -n alert-cpu-app01 --add-condition "max Percentage CPU > 90" --remove-conditions cond0 --window-size 5m'], prevent: 'מגדירים התראות לפי השאלה העסקית: לעומס מתמשך ממוצע, לקפיצות מקסימום. הורדת הסף ל-40 גורמת להתראה להרעיש כל הזמן.', wrong: 'ה-Scope נכון והנמען פעיל. המדדים קיימים (הם באים מהפלטפורמה, בלי סוכן).' } },
    { id: 'c', cause: 'receiver', key: ['action-group', 'alert-history'], hints: ['האם ההתראה הופעלה בכלל? בדקו את היסטוריית ההפעלות ואת מצב ההודעות.', 'ההתראה מופעלת בכל קפיצה, אבל הנמען noc-team במצב Disabled. כך קורה בדרך כלל כשמישהו לוחץ על קישור ה-Unsubscribe באחד המיילים. מפעילים את הנמען מחדש.'], solution: ['enable'],
      explain: { cause: 'ההתראה מופעלת כמו שצריך, אבל הנמען noc-team ב-ag-noc במצב Disabled. זה קורה בדרך כלל כשמישהו לוחץ על קישור ה-Unsubscribe באחד המיילים: Azure Monitor מסמן את הנמען כ-Disabled ומפסיק לשלוח לכתובת.', why: 'נמען שביטל מינוי עובר ל-Disabled ונשאר כך עד שמפעילים אותו מחדש ב-Action group. ההתראה מופעלת, אבל ההודעה לא נשלחת.', fix: ['az monitor action-group enable-receiver -g RG-MON --action-group ag-noc -n noc-team'], prevent: 'מגדירים יותר מערוץ אחד (מייל + SMS/Teams) להתראות קריטיות, ובודקים מדי פעם את מצב הנמענים.', wrong: 'הכלל מופעל (רואים זאת בהיסטוריה), ולכן ה-Scope והתנאי תקינים.' } },
  ],
});

/* ---------------------------------------------------------------- E2 ---------------------------------------------------------------- */
function e2Flows(st, vmName, wsName) { const vm = AZ.find(st, T.vm, vmName); const ws = AZ.find(st, T.law, wsName || 'law-contoso'); return AZ.amaInstalled(vm) && AZ.agentReady(vm) && AZ.dcrAssocs(st, vm).some(x => x.dcr.destinations.some(d => lc(d) === lc(ws.id))); }
AZ.defLab({
  id: 'E2', domain: 'E', level: 2, minutes: 15,
  title: 'השרת החדש לא שולח נתונים ל-Log Analytics',
  skills: ['Configure Azure Monitor Agent and data collection rules', 'Query and analyze logs in Azure Monitor (KQL)', 'Configure Log Analytics workspaces'],
  ticket: { id: 'REQ0019477', from: 'נועה מזרחי · אבטחת מידע', priority: 'P3', opened: 'היום, 10:20', text: 'בדשבורד האבטחה שלנו (law-contoso) אין שום נתון מ-vm-app03 שהוקמה השבוע: לא Heartbeat ולא Perf. מ-vm-app01 ו-vm-app02 הנתונים מגיעים כרגיל. השרת חייב להיות מנוטר לפני שהוא עולה לייצור.', quote: "Heartbeat | where Computer == 'vm-app03'  →  0 records" },
  org: 'Contoso אוספת נתוני מערכת הפעלה עם Azure Monitor Agent (AMA). מה נאסף ולאן נשלח מוגדר ב-Data Collection Rules (DCR), שמשויכות לכל מכונה.',
  env: [['Workspace', 'law-contoso (RG-MON); קיים גם law-contoso-dev'], ['DCR', 'dcr-linux-perf (Perf + Syslog → law-contoso)'], ['מכונות', 'vm-app01, vm-app02 (מנוטרות), vm-app03 (חדשה)']],
  diagram: { w: 740, h: 335, groups: [{ label: 'RG-APP', x: 20, y: 20, w: 260, h: 300, kind: 'rg' }, { label: 'RG-MON', x: 340, y: 20, w: 380, h: 300, kind: 'rg' }], nodes: [{ id: 'v1', x: 120, y: 80, kind: 'vm', label: 'vm-app01' }, { id: 'v2', x: 120, y: 172, kind: 'vm', label: 'vm-app02' }, { id: 'v3', x: 120, y: 264, kind: 'vm', label: 'vm-app03', sub: 'חדשה' }, { id: 'dcr', x: 450, y: 172, kind: 'dcr', label: 'dcr-linux-perf' }, { id: 'law', x: 625, y: 172, kind: 'law', label: 'law-contoso' }], edges: [['v1', 'dcr', ''], ['v2', 'dcr', ''], ['v3', 'dcr', '?', 'dashed'], ['dcr', 'law', '']] },
  causes: [
    { id: 'assoc', text: 'המכונה לא משויכת לאף Data Collection Rule שמפנה ל-law-contoso.' },
    { id: 'dest', text: 'המכונה משויכת ל-DCR שהיעד שלה הוא Workspace אחר.' },
    { id: 'ama', text: 'Azure Monitor Agent לא מותקן על המכונה.' },
    { id: 'retention', text: 'תקופת השמירה (retention) של ה-Workspace קצרה מדי, והנתונים נמחקים.' },
    { id: 'cap', text: 'ה-Workspace הגיע למכסת הקליטה היומית (daily cap).' },
  ],
  tools: [
    { id: 'hb', label: 'KQL: מי שלח Heartbeat ל-law-contoso בשעה האחרונה', cmd: st => KQL(st, 'law-contoso', 'Heartbeat | where TimeGenerated > ago(1h) | summarize LastSeen = max(TimeGenerated), Beats = count() by Computer'), tags: ['kql'] },
    { id: 'hbdev', label: 'KQL: אותה שאילתה על law-contoso-dev', cmd: st => KQL(st, 'law-contoso-dev', 'Heartbeat | where TimeGenerated > ago(1h) | summarize LastSeen = max(TimeGenerated) by Computer'), tags: ['kql'] },
    { id: 'assoc', label: 'שיוכי DCR של vm-app03', cmd: st => `az monitor data-collection rule association list --resource ${AZ.find(st, T.vm, 'vm-app03').id} -o table`, tags: ['dcr-assoc'] },
    { id: 'dcrs', label: 'כל ה-DCRs והיעדים שלהן', cmd: () => 'az monitor data-collection rule list --query "[].{name:name, destinations:destinations.logAnalytics[].workspaceResourceId}"', tags: ['dcr'] },
    { id: 'ext', label: 'ההרחבות של vm-app03', cmd: () => 'az vm extension list -g RG-APP --vm-name vm-app03 -o table', tags: ['vm-ext'] },
    { id: 'law', label: 'הגדרות law-contoso', cmd: () => 'az monitor log-analytics workspace show -g RG-MON -n law-contoso --query "{retention:retentionInDays, cap:workspaceCapping}"', tags: ['law'] },
  ],
  fixes: [
    { id: 'assoc', label: 'שיוך vm-app03 ל-dcr-linux-perf', cmd: st => `az monitor data-collection rule association create --name vm-app03-dcra --rule-id ${AZ.find(st, T.dcr, 'dcr-linux-perf').id} --resource ${AZ.find(st, T.vm, 'vm-app03').id}` },
    { id: 'dest', label: 'עדכון היעד של dcr-app03 ל-law-contoso', cmd: st => `az monitor data-collection rule update -g RG-MON -n dcr-app03 --log-analytics name=la-dest resource-id=${AZ.find(st, T.law, 'law-contoso').id}` },
    { id: 'ama', label: 'התקנת Azure Monitor Agent על vm-app03', cmd: () => 'az vm extension set -g RG-APP --vm-name vm-app03 -n AzureMonitorLinuxAgent --publisher Microsoft.Azure.Monitor --version 1.29 --enable-auto-upgrade true' },
    { id: 'retarget', label: 'הפניית dcr-linux-perf ל-law-contoso-dev', cmd: st => `az monitor data-collection rule update -g RG-MON -n dcr-linux-perf --log-analytics name=la-dest resource-id=${AZ.find(st, T.law, 'law-contoso-dev').id}` },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK'); AZ.ensureRg(st, 'RG-APP'); AZ.ensureRg(st, 'RG-MON');
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24' }]);
    const mk = (n, ip, ama) => AZ.mkVm(st, 'RG-APP', n, { subnet: AZ.subnetId(vnet, 'snet-app'), ip, size: 'Standard_D2s_v5', extensions: ama ? [AZ.amaExt('Linux')] : [], guest: { services: Object.assign({ sshd: 'running', walinuxagent: 'running' }, ama ? { azuremonitoragent: 'running' } : {}) } });
    const v1 = mk('vm-app01', '10.10.2.4', true), v2 = mk('vm-app02', '10.10.2.5', true), v3 = mk('vm-app03', '10.10.2.6', v.id !== 'c');
    v3.timeCreated = AZ.iso(st.start - 3 * 864e5);
    const law = AZ.mkLaw(st, 'RG-MON', 'law-contoso'), dev = AZ.mkLaw(st, 'RG-MON', 'law-contoso-dev');
    const dcr = AZ.mkDcr(st, 'RG-MON', 'dcr-linux-perf', { workspace: law, vms: v.id === 'c' ? [v1, v2, v3] : [v1, v2] });
    if (v.id === 'b') { const d2 = AZ.mkDcr(st, 'RG-MON', 'dcr-app03', { workspace: dev, vms: [v3], description: 'copied from dcr-dev-linux' }); d2.associations[0].createdOn = st.start - 3 * 864e5; }
    if (v.id === 'c') dcr.associations.find(a => a.resourceId === v3.id).createdOn = st.start - 3 * 864e5;
    AZ.history(st, [[60 * 24 * 3, 'Microsoft.Compute/virtualMachines/write', 'Create or Update Virtual Machine', v3.id, UPN('dana')]]);
  },
  works: st => e2Flows(st, 'vm-app03') && e2Flows(st, 'vm-app01') && e2Flows(st, 'vm-app02'),
  verify(st) {
    AZ.tick(st, 5);
    const rows = AZ.kql(st, AZ.find(st, T.law, 'law-contoso'), "Heartbeat | where TimeGenerated > ago(10m) | summarize Beats = count() by Computer").rows;
    const lines = ['(המתנה של 5 דקות לקליטת נתונים)', "Heartbeat | where TimeGenerated > ago(10m) | summarize Beats = count() by Computer"].concat(rows.map(r => `  ${r.Computer}: ${r.Beats}`));
    return this.works(st) ? L.ok('vm-app03 מדווחת ל-law-contoso, וגם שאר המכונות ממשיכות לדווח.', lines) : L.bad('הנתונים מ-vm-app03 (או ממכונות אחרות) לא מגיעים ל-law-contoso.', lines);
  },
  relevant: () => ['vm-app03', 'dcr-app03', 'dcr-linux-perf'],
  risks: [{ id: 'broke-others', penalty: 15, label: 'השינוי עצר את הנתונים מ-vm-app01 או vm-app02. תיקון של שרת אחד לא אמור לשבור את הניטור של אחרים.', test: (st, init) => e2Flows(init, 'vm-app01') && !(e2Flows(st, 'vm-app01') && e2Flows(st, 'vm-app02')) }],
  hint1: 'כדי שנתונים יגיעו צריך שלושה דברים: סוכן (AMA) על המכונה, שיוך ל-DCR, ויעד נכון ב-DCR. בדקו כל חוליה.',
  variants: [
    { id: 'a', cause: 'assoc', key: ['dcr-assoc', 'kql'], hints: ['ה-AMA מותקן. לאילו DCRs vm-app03 משויכת?', 'ל-vm-app03 אין שיוך לאף DCR. dcr-linux-perf משויכת רק ל-vm-app01 ו-vm-app02. משייכים גם את vm-app03.'], solution: ['assoc'],
      explain: { cause: 'vm-app03 הוקמה עם Azure Monitor Agent, אבל אף אחד לא שייך אותה ל-dcr-linux-perf. סוכן בלי DCR לא יודע מה לאסוף ולאן לשלוח, ולכן לא נשלח כלום.', why: 'ב-AMA ההגדרה לא נמצאת על המכונה אלא ב-DCR. רק שיוך (Data Collection Rule Association) מחבר בין המכונה לכלל.', fix: ['az monitor data-collection rule association create --name vm-app03-dcra --rule-id <dcr-linux-perf ID> --resource <vm-app03 ID>', 'New-AzDataCollectionRuleAssociation -AssociationName vm-app03-dcra -ResourceUri $vm.Id -DataCollectionRuleId $dcr.Id'], prevent: 'Azure Policy ("Configure Linux machines to be associated with a DCR") משייכת כל מכונה חדשה אוטומטית.', wrong: 'הסוכן מותקן, ואין מכסה או retention שמונעים נתונים מכל המכונות.' } },
    { id: 'b', cause: 'dest', key: ['dcr', 'kql'], hints: ['vm-app03 משויכת ל-DCR. לאיזה Workspace ה-DCR הזו שולחת?', 'vm-app03 משויכת ל-dcr-app03, שהועתקה מסביבת הפיתוח ושולחת ל-law-contoso-dev (שם הנתונים כן מופיעים). מפנים את dcr-app03 ל-law-contoso, או משייכים את המכונה ל-dcr-linux-perf.'], solution: ['dest'],
      explain: { cause: 'בהקמת vm-app03 נוצרה DCR בשם dcr-app03 בהעתקה מסביבת הפיתוח, והיעד שלה נשאר law-contoso-dev. הנתונים נאספים ונשלחים, אבל ל-Workspace הלא נכון.', why: 'היעד מוגדר ב-DCR, לא בסוכן. שאילתה על law-contoso-dev מראה את vm-app03, וזו ההוכחה שהאיסוף עצמו עובד.', fix: ['az monitor data-collection rule update -g RG-MON -n dcr-app03 --log-analytics name=la-dest resource-id=<law-contoso ID>', 'חלופה: לשייך את vm-app03 ל-dcr-linux-perf ולמחוק את dcr-app03'], prevent: 'מחזיקים מעט DCRs משותפות לפי סוג שרת, ולא DCR לכל מכונה. שינוי היעד של dcr-linux-perf ישבור את הניטור של שאר השרתים.', wrong: 'הסוכן מותקן והשיוך קיים, והנתונים כן מגיעים, רק לא לכאן.' } },
    { id: 'c', cause: 'ama', key: ['vm-ext'], hints: ['השיוך ל-dcr-linux-perf קיים. מה מותקן על המכונה בפועל?', 'ברשימת ההרחבות של vm-app03 אין AzureMonitorLinuxAgent. ה-DCR משויכת, אבל אין מי שיאסוף. מתקינים את הסוכן.'], solution: ['ama'],
      explain: { cause: 'vm-app03 הוקמה מתמונה בלי Azure Monitor Agent. השיוך ל-dcr-linux-perf נוסף (Policy שייכה אוטומטית), אבל בלי סוכן אין מי שיאסוף וישלח.', why: 'DCR היא רק הגדרה. האיסוף מתבצע על ידי ההרחבה AzureMonitorLinuxAgent במכונה. בלי ההרחבה, אין Heartbeat בכלל.', fix: ['az vm extension set -g RG-APP --vm-name vm-app03 -n AzureMonitorLinuxAgent --publisher Microsoft.Azure.Monitor --version 1.29 --enable-auto-upgrade true'], prevent: 'מוסיפים לאותה Policy גם את התקנת הסוכן (Deploy Azure Monitor Agent), כך ששיוך והתקנה קורים יחד.', wrong: 'השיוך קיים והיעד נכון, ובשאר המכונות הנתונים מגיעים.' } },
  ],
});

/* ---------------------------------------------------------------- E3 ---------------------------------------------------------------- */
const e3 = st => { const v = AZ.find(st, T.rsv, 'rsv-contoso'); return { vault: v, item: v.backupItems.find(i => i.friendlyName === 'vm-erp01') }; };
function egressOpen(st) { const nic = AZ.nicOfVm(st, AZ.find(st, T.vm, 'vm-erp01')); return AZ.nicFilter(st, nic, 'Outbound', { src: AZ.nicIp(nic), dst: '45.33.32.156', dport: 443, proto: 'Tcp' }).allowed; }
AZ.defLab({
  id: 'E3', domain: 'E', level: 3, minutes: 18,
  title: 'הגיבוי של שרת ה-ERP נכשל כבר שלושה לילות',
  skills: ['Back up and restore Azure VMs', 'Monitor backup jobs and alerts', 'Configure VM agent and extensions'],
  ticket: { id: 'INC0042290', from: 'Azure Backup · התראה אוטומטית', priority: 'P2', opened: 'היום, 02:35', text: 'הגיבוי המתוזמן של vm-erp01 ב-rsv-contoso נכשל זה הלילה השלישי ברציפות. שרת ה-ERP עצמו עובד והמשתמשים לא מרגישים בעיה. בשבוע שעבר בוצעה על השרת הקשחה לפי תקן האבטחה החדש.', quote: 'Backup job for vm-erp01 failed. Status: Failed' },
  org: 'כל שרתי הייצור של Contoso מגובים כל לילה ל-Recovery Services vault בשם rsv-contoso. לפי תקן האבטחה, שרתים יוצאים לאינטרנט רק לשירותים מאושרים.',
  env: [['VM', 'vm-erp01 (RG-APP), Ubuntu, 10.10.2.40'], ['Vault', 'rsv-contoso (RG-BACKUP), DailyPolicy-30d, 02:00'], ['NSG', 'nsg-app על snet-app (RG-NETWORK)']],
  diagram: { w: 720, h: 200, groups: [{ label: 'snet-app · nsg-app', x: 20, y: 30, w: 300, h: 150, kind: 'subnet' }, { label: 'RG-BACKUP', x: 420, y: 30, w: 280, h: 150, kind: 'rg' }], nodes: [{ id: 'vm', x: 170, y: 110, kind: 'vm', label: 'vm-erp01', sub: 'VM Agent + VMSnapshotLinux' }, { id: 'rsv', x: 560, y: 110, kind: 'rsv', label: 'rsv-contoso' }], edges: [['vm', 'rsv', 'snapshot / transfer ✘', 'dashed']] },
  causes: [
    { id: 'agent', text: 'ה-VM Agent במכונה לא פועל, ולכן שירות הגיבוי לא יכול לתקשר עם המכונה.' },
    { id: 'egress', text: 'NSG חוסם את היציאה של המכונה לשירותי Azure Backup ו-Storage.' },
    { id: 'policy', text: 'מדיניות הגיבוי פגה ואין לה חלון גיבוי.' },
    { id: 'disk', text: 'הדיסק של המכונה גדול מהמגבלה של Azure Backup.' },
    { id: 'softdelete', text: 'הגיבויים נמחקו ונמצאים ב-Soft delete.' },
  ],
  tools: [
    { id: 'jobs', label: 'עבודות הגיבוי האחרונות', cmd: () => 'az backup job list -g RG-BACKUP -v rsv-contoso -o table', tags: ['backup-jobs'] },
    { id: 'err', label: 'פרטי השגיאה של העבודה האחרונה שנכשלה', cmd: () => 'az backup job list -g RG-BACKUP -v rsv-contoso --status Failed --query "[0].properties.errorDetails"', tags: ['backup-jobs'] },
    { id: 'iv', label: 'מצב ה-VM Agent ב-vm-erp01', cmd: () => 'az vm get-instance-view -g RG-APP -n vm-erp01 --query "{power:instanceView.statuses[1].displayStatus, agent:instanceView.vmAgent}"', tags: ['vm-instance'] },
    { id: 'eff', label: 'הכללים האפקטיביים על vm-erp01', cmd: () => 'az network nic list-effective-nsg -g RG-APP -n vm-erp01-nic -o table', tags: ['effective-nsg'] },
    { id: 'rc', label: 'Run Command: מצב walinuxagent', cmd: () => RUN('RG-APP', 'vm-erp01', 'systemctl status walinuxagent'), tags: ['run-command'], mayFail: true },
    { id: 'item', label: 'מצב הפריט המוגן', cmd: () => 'az backup item list -g RG-BACKUP -v rsv-contoso -o table', tags: ['backup-items'] },
  ],
  fixes: [
    { id: 'serial', label: 'Serial Console: systemctl enable --now walinuxagent', apply(st) { const vm = AZ.find(st, T.vm, 'vm-erp01'); if (vm.power !== 'running') return { ok: false, lines: ['Serial console requires a running VM.'] }; const r = AZ.guestAction(st, vm, 'agent-start', null, { via: 'serial-console' }); return { ok: r.ok, lines: ['vm-erp01 login: azureadmin', 'Password: ********', 'azureadmin@vm-erp01:~$ sudo systemctl enable --now walinuxagent', 'Created symlink /etc/systemd/system/multi-user.target.wants/walinuxagent.service → /lib/systemd/system/walinuxagent.service.', 'azureadmin@vm-erp01:~$ systemctl is-active walinuxagent', 'active'] }; } },
    { id: 'restart', label: 'Restart ל-vm-erp01', cmd: () => 'az vm restart -g RG-APP -n vm-erp01' },
    { id: 'allow', label: 'כלל יוצא: 443 לתגים AzureBackup ו-Storage (עדיפות 3900)', cmd: () => 'az network nsg rule create -g RG-NETWORK --nsg-name nsg-app -n Allow-AzureBackup-Storage-Out --priority 3900 --direction Outbound --access Allow --protocol Tcp --destination-address-prefixes AzureBackup Storage --destination-port-ranges 443' },
    { id: 'deldeny', label: 'מחיקת הכלל Deny-Internet-Outbound', cmd: () => 'az network nsg rule delete -g RG-NETWORK --nsg-name nsg-app -n Deny-Internet-Outbound' },
    { id: 'now', label: 'גיבוי מיידי (Backup now)', cmd: () => 'az backup protection backup-now -g RG-BACKUP -v rsv-contoso -c vm-erp01 -i vm-erp01 --backup-management-type AzureIaasVM' },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP'); AZ.ensureRg(st, 'RG-BACKUP');
    const rules = [['Allow-ERP-Clients', 100, 'Inbound', 'Allow', 'Tcp', '10.0.0.0/8', '443', '*'], ['Allow-SSH-Office', 110, 'Inbound', 'Allow', 'Tcp', AZ.OFFICE_IP + '/32', '22', '*']];
    if (v.id === 'b') rules.push({ name: 'Allow-Ubuntu-Updates-Out', priority: 200, direction: 'Outbound', access: 'Allow', protocol: 'Tcp', src: '*', ports: ['80', '443'], dst: ['91.189.91.0/24', '185.125.190.0/24'], description: 'SEC-140: Canonical archive mirrors' }, { name: 'Deny-Internet-Outbound', priority: 4000, direction: 'Outbound', access: 'Deny', protocol: '*', src: '*', ports: '*', dst: 'Internet', description: 'SEC-140 egress hardening' });
    const nsg = AZ.mkNsg(st, 'RG-NETWORK', 'nsg-app', rules);
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24', nsg }]);
    const vm = AZ.mkVm(st, 'RG-APP', 'vm-erp01', { subnet: AZ.subnetId(vnet, 'snet-app'), ip: '10.10.2.40', size: 'Standard_D4s_v5', admin: 'azureadmin', guest: { listen: { 22: 'sshd', 443: 'erp' }, services: { sshd: 'running', walinuxagent: v.id === 'a' ? 'stopped' : 'running', erp: 'running' }, agentDisabled: v.id === 'a' }, extensions: [AZ.ext('VMSnapshotLinux', 'VMSnapshotLinux', 'Microsoft.Azure.RecoveryServices', '1.0')] });
    if (v.id === 'a') { const J = (minAgo, l) => `${AZ.jts(st.clock - minAgo * 60000)} vm-erp01 ${l}`; const W = 60 * 24 * 7; vm.guest.journal = { walinuxagent: [J(W + 1, 'python3[903]: 2026/10/18 09:01:12.448812 INFO ExtHandler ExtHandler All extensions are in a healthy state.'), J(W, 'systemd[1]: Stopping Azure Linux Agent...'), J(W, 'systemd[1]: walinuxagent.service: Deactivated successfully.'), J(W, 'systemd[1]: Stopped Azure Linux Agent.'), J(W, 'systemd[1]: Reloading.')] }; }
    const vault = AZ.mkVault(st, 'RG-BACKUP', 'rsv-contoso', [vm]);
    AZ.backupHistory(st, vault, vm, 7, 3);
    AZ.history(st, [[60 * 24 * 7, 'Microsoft.Compute/virtualMachines/runCommand/action', 'Run Command on Virtual Machine', vm.id, UPN('noa')]].concat(v.id === 'b' ? [[60 * 24 * 3 + 300, 'Microsoft.Network/networkSecurityGroups/securityRules/write', 'Create or Update Security Rule', nsg.id + '/securityRules/Deny-Internet-Outbound', UPN('noa')]] : []));
  },
  works: st => { const { vault, item } = e3(st); return AZ.backupEval(st, vault, item).ok; },
  verify(st) { const { vault, item } = e3(st); const r = AZ.backupNow(st, vault, item, { via: 'verify' }); const res = r.result || {}; const lines = [`Backup job ${r.job ? r.job.name : ''}: ${res.ok ? 'Completed' : 'Failed'}`].concat(res.ok ? [] : [`${res.code}: ${res.msg}`]); return res.ok ? L.ok('גיבוי מיידי של vm-erp01 הושלם בהצלחה.', lines) : L.bad('הגיבוי המיידי נכשל.', lines); },
  cliVerify: ev => ev.how === 'backup',
  relevant: () => ['vm-erp01', 'nsg-app', 'rsv-contoso'],
  risks: [{ id: 'egress-open', penalty: 10, label: 'vm-erp01 יכול עכשיו לצאת לכל כתובת באינטרנט. תקן האבטחה מתיר יציאה רק לשירותים מאושרים.', test: (st, init) => { const nic = AZ.nicOfVm(init, AZ.find(init, T.vm, 'vm-erp01')); const before = AZ.nicFilter(init, nic, 'Outbound', { src: AZ.nicIp(nic), dst: '45.33.32.156', dport: 443, proto: 'Tcp' }).allowed; return !before && egressOpen(st); } }],
  hint1: 'בעבודה שנכשלה יש קוד שגיאה והמלצות. הוא אומר באיזו חוליה הגיבוי נתקע.',
  variants: [
    { id: 'a', cause: 'agent', key: ['vm-instance', 'backup-jobs'], hints: ['קוד השגיאה הוא UserErrorGuestAgentStatusUnavailable. מה מצב ה-VM Agent ב-Instance View?', 'ה-VM Agent במצב Not Ready: בהקשחה כיבו את השירות walinuxagent (disable). Restart לא יפעיל אותו. מפעילים מה-Serial Console.'], solution: ['serial'],
      explain: { cause: 'בהקשחה של השבוע שעבר רץ סקריפט שעצר וביטל (disable) את השירות walinuxagent, כי הוא נראה כמו "שירות לא מוכר". בלי סוכן, Azure Backup לא יכול להתקין או להפעיל את הרחבת ה-snapshot, וכל עבודת גיבוי נכשלת עם UserErrorGuestAgentStatusUnavailable.', why: 'גיבוי של VM נשען על VM Agent ועל ההרחבה VMSnapshotLinux. גם Run Command והרחבות אחרות תלויים בסוכן, ולכן גם הם לא עובדים. השירות מבוטל, ולכן Restart לא מפעיל אותו.', fix: ['Serial Console (או SSH) → sudo systemctl enable --now walinuxagent', 'az backup protection backup-now -g RG-BACKUP -v rsv-contoso -c vm-erp01 -i vm-erp01'], prevent: 'מוסיפים את walinuxagent לרשימת השירותים הנדרשים בתקן ההקשחה, ומגדירים התראה על VM Agent Not Ready.', wrong: 'ה-NSG לא חוסם יציאה, ומדיניות הגיבוי תקינה (שלושה לילות לפני כן הצליחו).' } },
    { id: 'b', cause: 'egress', key: ['effective-nsg', 'backup-jobs'], hints: ['קוד השגיאה הוא ExtensionSnapshotFailedNoNetwork. לאן ההרחבה צריכה להגיע, ומה מותר לצאת מה-NIC?', 'Deny-Internet-Outbound (4000) נוסף לפני שלושה ימים, ואין Allow לתגים AzureBackup ו-Storage. מוסיפים כלל Allow לתגים האלה בעדיפות נמוכה מ-4000.'], solution: ['allow'], risky: ['deldeny'],
      explain: { cause: 'לפני שלושה ימים נוסף ל-nsg-app הכלל Deny-Internet-Outbound (4000), כחלק מהקשחת היציאה. הרחבת ה-snapshot צריכה לצאת ב-443 לשירותי Azure Backup ו-Azure Storage, שנחשבים "Internet" מבחינת NSG. הגיבוי נכשל עם ExtensionSnapshotFailedNoNetwork.', why: 'תגי שירות (Service tags) מאפשרים להתיר רק את טווחי הכתובות של שירות מסוים. כלל Allow ל-AzureBackup ול-Storage לפני ה-Deny פותר את הגיבוי, וחסימת שאר האינטרנט נשארת.', fix: ['az network nsg rule create -g RG-NETWORK --nsg-name nsg-app -n Allow-AzureBackup-Storage-Out --priority 3900 --direction Outbound --access Allow --protocol Tcp --destination-address-prefixes AzureBackup Storage --destination-port-ranges 443'], prevent: 'לפני הקשחת יציאה ממפים את התלויות של הסוכנים: Backup, Monitor, Update Manager. מחיקת ה-Deny מחזירה את הגיבוי, אבל פותחת את השרת לכל האינטרנט.', wrong: 'ה-VM Agent תקין (Ready), ומדיניות הגיבוי לא השתנתה.' } },
  ],
});

/* ---------------------------------------------------------------- E4 ---------------------------------------------------------------- */
const e4Vm = st => AZ.find(st, T.vm, 'vm-api01');
function e4CpuNow(st) { const vm = e4Vm(st); return AZ.cpuAt(st, vm, st.clock, AZ.rng(st.seed + 'e4now')); }
function e4Cpu(st, minutes) { const pts = AZ.metricSeries(st, e4Vm(st), 'Percentage CPU', { interval: 1, minutes: minutes || 5 }).filter(p => p.average != null); return pts.length ? pts.reduce((a, p) => a + p.average, 0) / pts.length : 0; }
function e4Throttled(st) { const segs = e4Vm(st).guest.cpu; return segs[segs.length - 1].pattern === 'credits'; }
const E4_DEMAND = 0.76; /* the API's normal demand, in cores */
AZ.defLab({
  id: 'E4', domain: 'E', level: 2, minutes: 15,
  title: 'שרת ה-API איטי מהבוקר',
  skills: ['Interpret metrics in Azure Monitor', 'Manage VM sizes', 'Use Run Command for troubleshooting'],
  ticket: { id: 'INC0042311', from: 'מוקד התמיכה · לקוחות', priority: 'P2', opened: 'היום, 09:45', text: 'ה-API הציבורי שרץ על vm-api01 איטי מאוד מהבוקר: זמני תגובה של 3–4 שניות במקום 200ms. לא היו פריסות חדשות. צריך לחזור לביצועים רגילים בלי להשבית את השירות לזמן ארוך.', quote: 'p95 latency: 3.8s (SLO: 300ms)' },
  org: 'ה-API של Contoso רץ על מכונה אחת שנבחרה לפני שנה לפי עומס נמוך. מאז נוספו לקוחות, ועל המכונה רץ גם סוכן ששולח לוגים לשירות חיצוני.',
  env: [['VM', 'vm-api01 (RG-APP)'], ['שירותים', 'api (Node.js), log-shipper'], ['מדדים', 'Azure Monitor: Percentage CPU, CPU Credits Remaining, Available Memory Bytes, OS Disk IOPS Consumed Percentage']],
  diagram: { w: 700, h: 170, groups: [{ label: 'RG-APP', x: 200, y: 20, w: 480, h: 130, kind: 'rg' }], nodes: [{ id: 'cl', x: 80, y: 85, kind: 'internet', label: 'לקוחות API' }, { id: 'vm', x: 330, y: 85, kind: 'vm', label: 'vm-api01', sub: 'api + log-shipper' }, { id: 'mon', x: 560, y: 85, kind: 'law', label: 'Azure Monitor', sub: 'metrics' }], edges: [['cl', 'vm', 'HTTPS'], ['vm', 'mon', 'metrics', 'dashed']] },
  causes: [
    { id: 'runaway', text: 'תהליך log-shipper נתקע בלולאה וצורך את רוב ה-CPU.' },
    { id: 'credits', text: 'המכונה מסדרת B (burstable) גמרה את קרדיטי ה-CPU, ולכן היא מוגבלת לרמת הבסיס.' },
    { id: 'memory', text: 'המכונה גמרה זיכרון ומשתמשת ב-swap.' },
    { id: 'disk', text: 'הדיסק הגיע למגבלת ה-IOPS שלו.' },
    { id: 'network', text: 'רוחב הפס של המכונה מוצה.' },
  ],
  tools: [
    { id: 'cpu', label: 'Percentage CPU בשעה האחרונה (ממוצע ומקסימום)', cmd: st => `az monitor metrics list --resource ${e4Vm(st).id} --metric "Percentage CPU" --interval PT5M --aggregation Average Maximum --offset 1h -o table`, tags: ['metrics'] },
    { id: 'credits', label: 'CPU Credits Remaining בשעה האחרונה', cmd: st => `az monitor metrics list --resource ${e4Vm(st).id} --metric "CPU Credits Remaining" --interval PT5M --aggregation Average --offset 1h -o table`, tags: ['metrics', 'credits'] },
    { id: 'mem', label: 'Available Memory Bytes', cmd: st => `az monitor metrics list --resource ${e4Vm(st).id} --metric "Available Memory Bytes" --interval PT15M --aggregation Minimum --offset 1h -o table`, tags: ['metrics'] },
    { id: 'disk', label: 'OS Disk IOPS Consumed Percentage', cmd: st => `az monitor metrics list --resource ${e4Vm(st).id} --metric "OS Disk IOPS Consumed Percentage" --interval PT15M --aggregation Maximum --offset 1h -o table`, tags: ['metrics'] },
    { id: 'top', label: 'Run Command: top', cmd: () => RUN('RG-APP', 'vm-api01', 'top -bn1 | head -12'), tags: ['guest-top'] },
    { id: 'size', label: 'הגודל של vm-api01', cmd: () => 'az vm show -g RG-APP -n vm-api01 --query hardwareProfile.vmSize -o tsv', tags: ['vm-show'] },
    { id: 'jlog', label: 'Run Command: הלוג של log-shipper', cmd: () => RUN('RG-APP', 'vm-api01', 'journalctl -u log-shipper -n 6'), tags: ['guest'] },
  ],
  fixes: [
    { id: 'svc', label: 'Run Command: systemctl restart log-shipper', cmd: () => RUN('RG-APP', 'vm-api01', 'systemctl restart log-shipper') },
    { id: 'resize', label: 'שינוי גודל ל-Standard_D2s_v5 (לא burstable)', cmd: () => 'az vm resize -g RG-APP -n vm-api01 --size Standard_D2s_v5' },
    { id: 'big', label: 'שינוי גודל ל-Standard_D8s_v5', cmd: () => 'az vm resize -g RG-APP -n vm-api01 --size Standard_D8s_v5' },
    { id: 'restart', label: 'Restart למכונה', cmd: () => 'az vm restart -g RG-APP -n vm-api01' },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK'); AZ.ensureRg(st, 'RG-APP');
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24' }]);
    const J = (minAgo, l) => `${AZ.jts(st.clock - minAgo * 60000)} vm-api01 ${l}`;
    const procs = (api, shipper, hot) => [{ pid: 2210, user: 'api', svc: 'api', cpu: api, mem: 11.2, cmd: 'node /opt/api/server.js' }, { pid: 3112, user: 'shipper', svc: 'log-shipper', cpu: shipper, hot, mem: 2.1, cmd: '/opt/log-shipper/bin/shipper --config /etc/shipper.yaml' }];
    const g = v.id === 'a'
      ? { cpu: [{ from: -1e9, pattern: 'steady', base: 16 }, { from: -110, pattern: 'runaway' }], runawayService: 'log-shipper', restartFixes: ['runaway'], procs: procs(28.0, 1.9, 171.6),
          journal: { 'log-shipper': [J(111, 'shipper[3112]: upload batch 88213 failed: 429 Too Many Requests (Retry-After: 60)'), J(111, 'shipper[3112]: retry policy: immediate, max_retries=0 (unlimited)'), J(2, 'shipper[3112]: upload batch 88213 failed: 429 Too Many Requests, retrying immediately'), J(2, 'shipper[3112]: upload batch 88213 failed: 429 Too Many Requests, retrying immediately'), J(1, 'shipper[3112]: upload batch 88213 failed: 429 Too Many Requests, retrying immediately'), J(1, 'shipper[3112]: retry queue length 1048576')] },
          afterRestart: { 'log-shipper': ['shipper[3149]: log-shipper 2.4.1 starting, config /etc/shipper.yaml', 'shipper[3149]: uploaded batch 88214 (412 events)'] } }
      : { cpu: [{ from: -1e9, pattern: 'steady', base: 34 }, { from: -300, pattern: 'credits', base: Math.round(E4_DEMAND * 50) }], credits: { pts: [[-1e9, 0, 0]], floor: 0, max: 576 }, procs: procs(71.2, 4.1),
          journal: { 'log-shipper': [J(3, 'shipper[3112]: uploaded batch 88213 (412 events)'), J(1, 'shipper[3112]: uploaded batch 88214 (398 events)')] } };
    AZ.mkVm(st, 'RG-APP', 'vm-api01', { subnet: AZ.subnetId(vnet, 'snet-app'), ip: '10.10.2.50', size: v.id === 'a' ? 'Standard_D2s_v5' : 'Standard_B2s', guest: Object.assign({ listen: { 22: 'sshd', 443: 'node' }, services: { sshd: 'running', walinuxagent: 'running', api: 'running', 'log-shipper': 'running' } }, g) });
  },
  works: st => !e4Throttled(st) && e4CpuNow(st) < 70,
  verify(st) {
    AZ.tick(st, 5); const cpu = e4Cpu(st, 5); const vm = e4Vm(st); const s = AZ.sizeOf(vm.hardwareProfile.vmSize);
    const lines = [`(5 דקות אחרי השינוי) Percentage CPU ממוצע: ${cpu.toFixed(1)}%`, `Size: ${s.name}${s.burst ? ` (burstable, baseline ${s.baseline}% of one vCPU)` : ''}`, `CPU throttled by credits: ${e4Throttled(st) ? 'yes' : 'no'}`];
    return this.works(st) ? L.ok('ה-API חזר לזמני תגובה רגילים.', lines.concat(['p95 latency: 190ms'])) : L.bad('ה-API עדיין איטי.', lines.concat(['p95 latency: 3.6s']));
  },
  relevant: () => ['vm-api01'],
  risks: [{ id: 'oversize', penalty: 10, label: 'הגדלתם את המכונה הרבה מעבר לנדרש (8 ליבות לעומס של פחות מליבה אחת). העלות עולה פי ארבעה, והבעיה האמיתית לא בהכרח נפתרה.', test: st => AZ.sizeOf(e4Vm(st).hardwareProfile.vmSize).vcpu > 4 }],
  hint1: 'מדד CPU לבדו לא מספר את כל הסיפור. השוו אותו לגודל המכונה ולמה שרץ בתוכה.',
  variants: [
    { id: 'a', cause: 'runaway', key: ['guest-top', 'metrics'], hints: ['ה-CPU קרוב ל-100% כבר כשעתיים. מי צורך אותו בתוך המכונה?', 'ב-top התהליך shipper (השירות log-shipper) צורך יותר מ-170% CPU, כמעט שתי ליבות. בלוג שלו רואים לולאת retry בלי השהיה אחרי 429. מפעילים מחדש רק את השירות הזה.'], solution: ['svc'], risky: ['big'],
      root: (st, v, run) => e4Vm(st).hardwareProfile.vmSize === 'Standard_D2s_v5' && !run.writes.some(w => /^vm\.(restart|stop|deallocate|start)$/.test(w.op)),
      explain: { cause: 'שירות הלוגים החיצוני החזיר 429 (Too Many Requests), ו-log-shipper מוגדר לנסות שוב מיד וללא הגבלה. התהליך נכנס ללולאה שתופסת כמעט את כל ה-CPU, וה-API מקבל רק את מה שנשאר.', why: 'Percentage CPU מראה שהמכונה עמוסה, אבל לא מי עמוס. Run Command עם top מראה את התהליך האשם בלי צורך ב-SSH, ו-journalctl מראה למה הוא נתקע.', fix: ['az vm run-command invoke -g RG-APP -n vm-api01 --command-id RunShellScript --scripts "systemctl restart log-shipper"'], prevent: 'מגדירים לסוכנים exponential backoff ומגבלת CPU (CPUQuota ב-systemd), ומתריעים על CPU גבוה לאורך זמן. Restart למכונה כולה גם עוצר את הלולאה, אבל משבית את ה-API בלי צורך. הגדלה ל-8 ליבות רק מסתירה את הלולאה ומכפילה את העלות.', wrong: 'המכונה לא burstable (D2s_v5), הזיכרון פנוי וה-IOPS נמוכים.' } },
    { id: 'b', cause: 'credits', key: ['credits', 'guest-top'], hints: ['Percentage CPU נמוך, כ-20%, ושטוח לגמרי, ובכל זאת ה-API איטי. מה הגודל של המכונה, ומה מראה CPU Credits Remaining?', 'המכונה היא Standard_B2s. ביצועי הבסיס שלה הם 40% מליבה אחת, כלומר 20% במדד Percentage CPU (שמחושב על שתי הליבות). CPU Credits Remaining על 0, ולכן היא מוגבלת לבסיס, וב-top רואים steal גבוה. מעבירים לגודל שאינו burstable, למשל Standard_D2s_v5.'], solution: ['resize'], risky: ['big'],
      root: st => { const s = AZ.sizeOf(e4Vm(st).hardwareProfile.vmSize); return !s.burst || s.baseline / 100 >= E4_DEMAND; },
      explain: { cause: 'vm-api01 היא Standard_B2s, מכונה burstable. ביצועי הבסיס שלה הם 40% מליבה אחת (20% במדד Percentage CPU, שמנורמל לשתי הליבות). מעל הבסיס היא נשענת על קרדיטים שנצברים בזמן שקט. עם הגידול בלקוחות העומס נשאר מעל הבסיס לאורך כל היום, והקרדיטים נגמרו. מאז המכונה מוגבלת לבסיס, וה-API ממתין ל-CPU.', why: 'Percentage CPU שטוח בדיוק על קו הבסיס, יחד עם CPU Credits Remaining על 0, הוא החתימה של throttling במכונות B. בתוך מערכת ההפעלה זה נראה כ-steal time גבוה (st ב-top): המערכת רוצה CPU, וה-hypervisor לא נותן.', fix: ['az vm resize -g RG-APP -n vm-api01 --size Standard_D2s_v5'], prevent: 'מכונות B מתאימות לעומס נמוך עם קפיצות. לעומס קבוע מעל הבסיס בוחרים D-series, ומגדירים התראה על CPU Credits Remaining נמוך. מעבר ל-B2ms לא מספיק (בסיס של 60% מליבה), ו-D8s_v5 גדול בהרבה מהנדרש.', wrong: 'אין תהליך תקוע (log-shipper כמעט לא צורך CPU), הזיכרון פנוי, ו-Restart לא מחזיר קרדיטים.' } },
  ],
});
})(typeof window !== 'undefined' ? window : globalThis);
