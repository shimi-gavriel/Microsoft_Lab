/* az-scen-storage.js: AZ-104 labs, domain B (storage). */
(function (G) {
'use strict';
const AZ = G.AZ; if (!AZ || !AZ.defLab) return;
const T = AZ.T, L = AZ.L, lc = AZ.lc;
const at = (st, minutesAgo, fn) => { const c = st.clock; st.clock -= minutesAgo * 60000; try { return fn(); } finally { st.clock = c; } };
const UPN = a => `${a}@contosolab.onmicrosoft.com`;
const rgId = (st, rg) => AZ.rgScope(st, rg);
const isoDay = t => new Date(t).toISOString().slice(0, 16) + 'Z';
const KQL = (st, q) => `az monitor log-analytics query -w ${AZ.find(st, T.law, 'law-contoso').customerId} --analytics-query "${q}" -o table`;
const RUN = (rg, vm, script) => `az vm run-command invoke -g ${rg} -n ${vm} --command-id RunShellScript --scripts "${script}" --query "value[0].message" -o tsv`;
const newRole = (st, init, pred) => st.ra.some(a => pred(a) && !init.ra.some(b => b.name === a.name));

/* ---------------------------------------------------------------- B1 ---------------------------------------------------------------- */
const B1_OFFICE = '198.51.100.77', B1_OLD = '198.51.100.24';
function b1Req(st, v) {
  const sa = AZ.find(st, T.sa, 'stcontosoreports');
  if (v.id === 'b') { const last = st.ext.lastSas && st.ext.lastSas.account === 'stcontosoreports' && lc(st.ext.lastSas.container) === 'reports' ? st.ext.lastSas.token : st.ext.mayaSas; return { account: sa, service: 'blob', from: { ip: B1_OFFICE }, auth: { kind: 'sas', sas: AZ.parseSas(st, last) }, op: 'list', container: 'reports' }; }
  return { account: sa, service: 'blob', from: { ip: B1_OFFICE }, auth: { kind: 'oauth', principalId: AZ.principal(st, 'maya').id }, op: 'list', container: 'reports' };
}
AZ.defLab({
  id: 'B1', domain: 'B', level: 2, minutes: 15,
  title: '403 בגישה לדוחות ב-Blob Storage',
  skills: ['Configure Azure Storage firewalls and virtual networks', 'Create and use shared access signature (SAS) tokens', 'Configure identity-based access for Azure Files and Blob storage', 'Manage access keys'],
  ticket: { id: 'INC0042011', from: 'מאיה שפירא · BI, כספים', priority: 'P2', opened: 'היום, 08:40', text: 'אני לא מצליחה לקרוא את הדוחות מ-container בשם reports בחשבון stcontosoreports. כל ניסיון מחזיר 403. אני עובדת מהמשרד. דוח הסגירה החודשי צריך לצאת היום.', quote: 'HTTP 403 (Forbidden) — reports' },
  org: 'צוות ה-BI קורא דוחות שמערכת ה-ERP כותבת כל לילה לחשבון האחסון stcontosoreports. החשבון חסום לרשתות לא מוכרות (firewall), והגישה מתועדת ב-Log Analytics.',
  env: [['Storage account', 'stcontosoreports (RG-DATA), container: reports'], ['Firewall', 'defaultAction = Deny, מותרים המשרד ושרת ה-ERP (198.51.100.30)'], ['כתובת היציאה של המשרד', `${B1_OFFICE} (לפי צוות התקשורת)`], ['לוגים', 'Diagnostic settings → law-contoso (StorageBlobLogs)'], ['המשתמשת', 'maya@contosolab.onmicrosoft.com']],
  diagram: { w: 800, h: 210, groups: [{ label: 'RG-DATA', x: 320, y: 20, w: 460, h: 170, kind: 'rg' }], nodes: [{ id: 'maya', x: 70, y: 110, kind: 'user', label: 'maya', sub: 'HQ 198.51.100.77' }, { id: 'fw', x: 395, y: 110, kind: 'firewall', label: 'Storage firewall' }, { id: 'sa', x: 545, y: 110, kind: 'storage', label: 'stcontosoreports', sub: 'container: reports' }, { id: 'law', x: 700, y: 110, kind: 'law', label: 'law-contoso' }], edges: [['maya', 'fw', 'HTTPS 403'], ['fw', 'sa', ''], ['sa', 'law', 'logs', 'dashed']] },
  causes: [
    { id: 'rbac', text: 'למאיה יש תפקיד ניהול על החשבון, אבל אין לה תפקיד שמתיר קריאת נתונים (data role).' },
    { id: 'sas', text: 'פג התוקף של קישור ה-SAS שהכלי של מאיה משתמש בו.' },
    { id: 'firewall', text: 'כתובת היציאה של המשרד השתנתה, וה-firewall של החשבון מתיר רק את הכתובת הקודמת.' },
    { id: 'container', text: 'ה-container נמחק בטעות ונוצר מחדש בשם אחר.' },
    { id: 'tls', text: 'החשבון דורש TLS 1.2 והכלי של מאיה מתחבר ב-TLS 1.0.' },
  ],
  tools: [
    { id: 'logs', label: 'StorageBlobLogs: הבקשות האחרונות לחשבון', cmd: st => KQL(st, "StorageBlobLogs | where AccountName == 'stcontosoreports' | project TimeGenerated, OperationName, StatusCode, StatusText, AuthenticationType, CallerIpAddress, RequesterUpn | order by TimeGenerated desc | take 12"), tags: ['kql'] },
    { id: 'client', label: 'איך הכלי של מאיה מתחבר (מצורף לקריאה)', view: (st, v) => v.id === 'b' ? ['Power BI → Azure Blob Storage connector', 'Account URL + SAS:', `https://stcontosoreports.blob.core.windows.net/reports?${st.ext.mayaSas}`, '(הקישור התקבל מצוות האפליקציה לפני שבועיים)'] : ['Python script (reports_pull.py)', 'from azure.identity import DefaultAzureCredential', 'client = BlobServiceClient("https://stcontosoreports.blob.core.windows.net", credential=DefaultAzureCredential())', 'הסקריפט רץ במחשב של מאיה, מחובר בחשבון maya@contosolab.onmicrosoft.com'], tags: ['client-config'] },
    { id: 'ra', label: 'ההרשאות של מאיה', cmd: () => `az role assignment list --assignee ${UPN('maya')} --all -o table`, tags: ['ra-list'] },
    { id: 'fw', label: 'הגדרות ה-firewall של החשבון', cmd: () => 'az storage account show -n stcontosoreports --query "{defaultAction:networkRuleSet.defaultAction, ipRules:networkRuleSet.ipRules[].ipAddressOrRange, tls:minimumTlsVersion, publicAccess:publicNetworkAccess}"', tags: ['sa-show'] },
    { id: 'cont', label: 'ה-containers בחשבון (דרך ARM, בלי גישה לנתונים)', cmd: () => 'az storage container-rm list --storage-account stcontosoreports -o table', tags: ['sa-containers'] },
  ],
  fixes: [
    { id: 'role', label: 'Storage Blob Data Reader למאיה על container reports', cmd: st => `az role assignment create --assignee ${UPN('maya')} --role "Storage Blob Data Reader" --scope ${AZ.find(st, T.sa, 'stcontosoreports').id}/blobServices/default/containers/reports` },
    { id: 'sas', label: 'SAS חדש בהאצלת משתמש: קריאה ורשימה, 7 ימים, HTTPS בלבד', cmd: st => `az storage container generate-sas --account-name stcontosoreports -n reports --permissions rl --expiry ${isoDay(st.clock + 7 * 864e5 - 3600e3)} --https-only --as-user --auth-mode login -o tsv` },
    { id: 'ip', label: `הוספת כתובת המשרד ${B1_OFFICE} ל-firewall`, cmd: () => `az storage account network-rule add -g RG-DATA -n stcontosoreports --ip-address ${B1_OFFICE}` },
    { id: 'rmold', label: `הסרת הכתובת הישנה ${B1_OLD}`, cmd: () => `az storage account network-rule remove -g RG-DATA -n stcontosoreports --ip-address ${B1_OLD}` },
    { id: 'open', label: 'פתיחת החשבון לכל הרשתות', cmd: () => 'az storage account update -g RG-DATA -n stcontosoreports --default-action Allow' },
    { id: 'sacontrib', label: 'Storage Account Contributor למאיה', cmd: st => `az role assignment create --assignee ${UPN('maya')} --role "Storage Account Contributor" --scope ${AZ.find(st, T.sa, 'stcontosoreports').id}` },
    { id: 'sasyear', label: 'SAS לשנה עם כל ההרשאות (חתום במפתח)', cmd: st => `az storage container generate-sas --account-name stcontosoreports -n reports --permissions racwdl --expiry ${isoDay(st.clock + 365 * 864e5)} -o tsv` },
  ],
  build(st, v, u) {
    AZ.ensureRg(st, 'RG-DATA', 'westeurope', { CostCenter: 'FIN-3100' }); AZ.ensureRg(st, 'RG-MON');
    const sa = AZ.mkStorage(st, 'RG-DATA', 'stcontosoreports', { defaultAction: 'Deny', ipRules: [v.id === 'c' ? B1_OLD : B1_OFFICE, '198.51.100.30'], containers: [{ name: 'reports', blobs: [{ name: 'close-2026-09.xlsx', size: 1482211 }, { name: 'daily-2026-10-24.csv', size: 91022, type: 'text/csv' }] }, { name: 'erp-export', blobs: [{ name: 'gl-2026-10-24.parquet', size: 22011003 }] }], tags: { CostCenter: 'FIN-3100' } });
    const law = AZ.mkLaw(st, 'RG-MON', 'law-contoso');
    sa.diagSettings = [{ name: 'to-law-contoso', workspaceId: law.id, logs: [{ category: 'StorageRead', enabled: true }, { category: 'StorageWrite', enabled: true }], metrics: [], createdOn: st.start - 60 * 864e5 }];
    AZ.assign(st, st.me, 'Storage Blob Data Reader', sa.id, { createdOn: st.start - 100 * 864e5 });
    const maya = u.maya.id;
    if (v.id === 'a') AZ.assign(st, maya, 'Reader', sa.id, { createdOn: st.start - 3 * 864e5, description: 'BI onboarding: read reports' });
    if (v.id === 'c') AZ.assign(st, maya, 'Storage Blob Data Reader', sa.id + '/blobServices/default/containers/reports', { createdOn: st.start - 120 * 864e5 });
    st.ext.mayaSas = AZ.makeSas(st, sa, { permissions: 'rl', expiry: isoDay(st.start - 864e5 + 3600e3) });
    const req = (ip) => v.id === 'b' ? { account: sa, service: 'blob', from: { ip }, auth: { kind: 'sas', sas: AZ.parseSas(st, st.ext.mayaSas) }, op: 'list', container: 'reports' } : { account: sa, service: 'blob', from: { ip }, auth: { kind: 'oauth', principalId: maya }, op: 'list', container: 'reports' };
    if (v.id !== 'a') [4320, 2880, 1440].forEach(m => at(st, m - 30, () => L.pastStorage(st, 0, req(v.id === 'c' ? B1_OLD : B1_OFFICE), v.id === 'b' ? null : UPN('maya'))));
    [38, 31, 12].forEach(m => at(st, m, () => L.pastStorage(st, 0, req(B1_OFFICE), v.id === 'b' ? null : UPN('maya'))));
    at(st, 300, () => L.pastStorage(st, 0, { account: sa, service: 'blob', from: { ip: '198.51.100.30' }, auth: { kind: 'key' }, op: 'write', container: 'erp-export' }, null));
  },
  works: (st, v) => AZ.storageAccess(st, b1Req(st, v)).ok,
  verify(st, v) {
    const req = b1Req(st, v); const r = AZ.storageAccess(st, req); AZ.recordStorageReq(st, req, r, v.id === 'b' ? null : UPN('maya'));
    const how = v.id === 'b' ? 'Power BI עם קישור ה-SAS העדכני' : 'הסקריפט של מאיה (Entra ID)';
    return r.ok ? L.ok(`מאיה קוראת את container reports מהמשרד (${how}).`, ['GET https://stcontosoreports.blob.core.windows.net/reports?restype=container&comp=list → 200 OK'].concat(r.trace)) : L.bad(`הניסיון של מאיה עדיין נכשל (${how}).`, [`→ ${r.status} ${r.code}`].concat(r.trace));
  },
  relevant: () => ['stcontosoreports', 'maya'],
  risks: [
    { id: 'maya-broad', penalty: 10, label: 'מאיה קיבלה תפקיד רחב מקריאה (Contributor, Owner, Storage Account Contributor או הרשאת כתיבה לנתונים). צוות BI צריך רק לקרוא.', test: (st, init) => { const m = AZ.principal(st, 'maya').id; return newRole(st, init, a => a.principalId === m && ['Owner', 'Contributor', 'Storage Account Contributor', 'Storage Blob Data Contributor', 'Storage Blob Data Owner'].includes(a.roleDefinitionName)); } },
    { id: 'sas-broad', penalty: 10, label: 'נוצר SAS עם הרשאות כתיבה/מחיקה או לתקופה ארוכה (מעל 30 יום). SAS כזה שדולף נותן גישה רחבה לאורך זמן.', test: (st, init) => Object.entries(st.sas || {}).some(([k, s]) => !(init.sas || {})[k] && (/[wdca]/.test(s.perms || '') || Date.parse(s.se) - st.clock > 30 * 864e5)) },
    { id: 'wide-ip', penalty: 10, label: 'הוספתם ל-firewall טווח כתובות רחב, ולא את כתובת המשרד בלבד.', test: (st, init) => { const sa = AZ.find(st, T.sa, 'stcontosoreports'); return sa.networkRuleSet.ipRules.some(r => r.value.includes('/') && +r.value.split('/')[1] < 24); } },
  ],
  hint1: 'ב-403 של Storage יש כמה סיבות אפשריות, ולכל אחת קוד שגיאה אחר. את הקוד המדויק רואים ב-StorageBlobLogs.',
  variants: [
    { id: 'a', cause: 'rbac', key: ['kql', 'ra-list'], hints: ['מה העמודה StatusText ב-StorageBlobLogs אומרת על הבקשות של מאיה, ומה AuthenticationType?', 'StatusText הוא AuthorizationPermissionMismatch עם OAuth: האימות עבר, אבל לזהות אין data action. למאיה יש רק Reader (ניהול).'], solution: ['role'], risky: ['sacontrib', 'open'],
      explain: { cause: 'צוות ה-Onboarding נתן למאיה Reader על חשבון האחסון. Reader הוא תפקיד ניהול (control plane): הוא מאפשר לראות את החשבון בפורטל, אבל לא לקרוא Blobs. הסקריפט שלה מתחבר עם Entra ID (OAuth), ולכן נדרש תפקיד data.', why: 'בקשות OAuth ל-Blob נבדקות מול dataActions. AuthorizationPermissionMismatch אומר שהזהות אומתה, אבל אין לה את ההרשאה לפעולה. גם Owner לא מספיק לקריאת נתונים ב-OAuth.', fix: ['az role assignment create --assignee maya@contosolab.onmicrosoft.com --role "Storage Blob Data Reader" --scope <account ID>/blobServices/default/containers/reports', 'New-AzRoleAssignment -SignInName maya@contosolab.onmicrosoft.com -RoleDefinitionName "Storage Blob Data Reader" -Scope "<account ID>/blobServices/default/containers/reports"'], prevent: 'מבחינים בין תפקידי ניהול לתפקידי data, ומקצים ברמת ה-container כשמספיק. Storage Account Contributor לא נותן קריאת נתונים ב-OAuth, אבל נותן גישה למפתחות, כלומר לכל הנתונים.', wrong: 'ה-firewall מתיר את כתובת המשרד, וה-SAS לא רלוונטי לסקריפט שמשתמש ב-Entra ID.' } },
    { id: 'b', cause: 'sas', key: ['kql', 'client-config'], hints: ['באיזה סוג אימות הבקשות של מאיה משתמשות (AuthenticationType)? מה StatusText?', 'האימות הוא SAS והשגיאה AuthenticationFailed. בקישור של מאיה se= (expiry) הוא אתמול.'], solution: ['sas'], risky: ['sasyear'],
      explain: { cause: 'הכלי של מאיה משתמש בקישור SAS שצוות האפליקציה הנפיק לפני שבועיים, עם תוקף עד אתמול (se=…). מאז, כל בקשה נדחית עם AuthenticationFailed: Signature not valid in the specified time frame.', why: 'SAS הוא אסימון חתום עם זמן תפוגה. אחרי התפוגה השרת דוחה אותו גם אם הכל אחר תקין. SAS בהאצלת משתמש (user delegation) נחתם בזהות Entra ID ומוגבל לשבעה ימים, ולכן בטוח יותר מ-SAS שנחתם במפתח החשבון.', fix: ['az storage container generate-sas --account-name stcontosoreports -n reports --permissions rl --expiry <עד 7 ימים> --https-only --as-user --auth-mode login', '$ctx = New-AzStorageContext -StorageAccountName stcontosoreports -UseConnectedAccount; New-AzStorageContainerSASToken -Name reports -Permission rl -ExpiryTime (Get-Date).AddDays(7) -Context $ctx'], prevent: 'מגדירים מדיניות SAS (sasPolicy) עם תוקף מרבי, ומתזכרים חידוש. כשאפשר, עדיף שהכלי יתחבר ב-Entra ID במקום SAS. SAS לשנה עם הרשאות כתיבה הוא סיכון: מי שמחזיק בקישור יכול לשנות ולמחוק דוחות.', wrong: 'לא נדרש תפקיד RBAC למאיה (היא לא מתחברת ב-Entra ID), וה-firewall מתיר את המשרד.' } },
    { id: 'c', cause: 'firewall', key: ['kql', 'sa-show'], hints: ['מאיזו כתובת IP מגיעות הבקשות של מאיה היום (CallerIpAddress), ומאיזו הגיעו לפני כמה ימים?', `היום הבקשות מגיעות מ-${B1_OFFICE} והן נכשלות ב-AuthorizationFailure. ה-firewall מתיר רק את ${B1_OLD}.`], root: st => !AZ.find(st, T.sa, 'stcontosoreports').networkRuleSet.ipRules.some(r => r.value === '0.0.0.0/0'), solution: ['ip', 'rmold'], risky: ['open'],
      explain: { cause: `ספק האינטרנט של המשרד הוחלף בסוף השבוע, וכתובת היציאה השתנתה מ-${B1_OLD} ל-${B1_OFFICE}. ה-firewall של החשבון עדיין מתיר רק את הכתובת הישנה, ולכן כל בקשה מהמשרד נדחית עם AuthorizationFailure.`, why: 'AuthorizationFailure (בלי Permission) הוא החסימה של ה-firewall, לפני בדיקת ההרשאות. בלוגים רואים CallerIpAddress חדש, וכל הבקשות ממנו נכשלות.', fix: [`az storage account network-rule add -g RG-DATA -n stcontosoreports --ip-address ${B1_OFFICE}`, `az storage account network-rule remove -g RG-DATA -n stcontosoreports --ip-address ${B1_OLD}`, `Add-AzStorageAccountNetworkRule -ResourceGroupName RG-DATA -Name stcontosoreports -IPAddressOrRange ${B1_OFFICE}`], prevent: 'שינויי ספק אינטרנט נכנסים לרשימת התיוג של צוות התקשורת: כל firewall שמתיר את כתובת המשרד מעודכן. defaultAction=Allow פותר מיד, אבל חושף את הדוחות לכל האינטרנט.', wrong: 'למאיה יש Storage Blob Data Reader, והיא מתחברת ב-Entra ID ולא ב-SAS.' } },
  ],
});

/* ---------------------------------------------------------------- B2 ---------------------------------------------------------------- */
function b2JobIdentity(st, v) { const vm = AZ.find(st, T.vm, 'vm-etl01'); if (v.id === 'b') { const uai = AZ.find(st, T.uai, 'id-etl'); const att = vm.identity && vm.identity.userAssignedIdentities && Object.values(vm.identity.userAssignedIdentities).find(x => x.principalId === uai.principalId); return att ? uai.principalId : null; } return vm.identity && vm.identity.principalId; }
function b2Run(st, v) {
  const vm = AZ.find(st, T.vm, 'vm-etl01'); const pid = b2JobIdentity(st, v);
  if (!pid) return { ok: false, lines: [v.id === 'b' ? `Acquiring token for https://storage.azure.com/ (client_id=${AZ.find(st, T.uai, 'id-etl').clientId}) ... ERROR` : 'Acquiring token for https://storage.azure.com/ (system-assigned identity) ... ERROR', 'ManagedIdentityCredential authentication unavailable. The requested identity has not been assigned to this resource.', 'IMDS: {"error":"invalid_request","error_description":"Identity not found"}'] };
  const r = AZ.storageAccess(st, { account: 'stcontosoetl', service: 'blob', from: { vm: vm.id }, auth: { kind: 'oauth', principalId: pid }, op: 'list', container: 'raw' });
  return { ok: r.ok, lines: [`Acquiring token for https://storage.azure.com/ ${v.id === 'b' ? '(client_id=' + AZ.find(st, T.uai, 'id-etl').clientId + ')' : '(system-assigned identity)'} ... OK`, `GET https://stcontosoetl.blob.core.windows.net/raw?restype=container&comp=list -> ${r.ok ? '200 OK' : r.status + ' ' + r.code}`].concat(r.ok ? ['Downloaded 3 blobs, 1.2 GB. Done.'] : [`ERROR: ${String(r.message).split('\n')[0]}`]) };
}
AZ.defLab({
  id: 'B2', domain: 'B', level: 3, minutes: 18,
  title: 'עבודת ה-ETL הלילית לא מצליחה לקרוא מהאחסון',
  skills: ['Configure identity-based access for Blob storage', 'Manage built-in Azure roles', 'Interpret access assignments'],
  ticket: { id: 'INC0042038', from: 'מערכת הניטור · התראה אוטומטית', priority: 'P2', opened: 'היום, 02:05', text: 'עבודת etl-sync על vm-etl01 נכשלה הלילה (קוד יציאה 1). העבודה מושכת קבצים מ-container בשם raw בחשבון stcontosoetl באמצעות Managed Identity, בלי מפתחות או סיסמאות. אתמול בצהריים צוות התשתיות ביצע עבודה על המכונה.', quote: 'etl-sync: exit code 1 (see /var/log/etl/nightly.log)' },
  org: 'במדיניות האבטחה של Contoso אסור לשמור מפתחות אחסון או סיסמאות בסקריפטים. שירותים פנימיים ניגשים לנתונים רק עם Managed Identity ותפקיד RBAC מינימלי.',
  env: [['VM', 'vm-etl01 (RG-APP), Ubuntu'], ['Storage', 'stcontosoetl (RG-DATA), container: raw'], ['עבודה', 'etl-sync, cron 02:00, לוג: /var/log/etl/nightly.log'], ['זהויות', 'System-assigned על ה-VM; קיימת גם User-assigned בשם id-etl']],
  diagram: { w: 720, h: 255, groups: [{ label: 'RG-APP', x: 20, y: 20, w: 300, h: 220, kind: 'rg' }, { label: 'RG-DATA', x: 400, y: 20, w: 300, h: 220, kind: 'rg' }], nodes: [{ id: 'vm', x: 140, y: 88, kind: 'vm', label: 'vm-etl01', sub: 'etl-sync 02:00' }, { id: 'id', x: 140, y: 192, kind: 'identity', label: 'id-etl' }, { id: 'sa', x: 550, y: 120, kind: 'storage', label: 'stcontosoetl', sub: 'container: raw' }], edges: [['vm', 'sa', 'OAuth token → 403?'], ['id', 'vm', '', 'dashed']] },
  causes: [
    { id: 'control', text: 'לזהות של ה-VM יש תפקיד ניהול על החשבון (Reader), ולא תפקיד שמתיר קריאת Blobs.' },
    { id: 'uai', text: 'הזהות שהעבודה משתמשת בה (User-assigned) לא מחוברת ל-VM אחרי הבנייה מחדש.' },
    { id: 'firewall', text: 'ה-firewall של חשבון האחסון חוסם את ה-subnet של המכונה.' },
    { id: 'key', text: 'מפתח החשבון הוחלף, והסקריפט עדיין משתמש במפתח הישן.' },
    { id: 'token', text: 'ה-token שהזהות מקבלת מוגבל לשעה, והעבודה ארוכה יותר.' },
  ],
  tools: [
    { id: 'log', label: 'הלוג של העבודה (מתוך ה-VM)', cmd: () => RUN('RG-APP', 'vm-etl01', 'tail -n 8 /var/log/etl/nightly.log'), tags: ['guest', 'job-log'] },
    { id: 'ident', label: 'הזהויות שמחוברות ל-vm-etl01', cmd: () => 'az vm identity show -g RG-APP -n vm-etl01', tags: ['vm-identity'] },
    { id: 'rasys', label: 'ההרשאות של הזהות המובנית (System-assigned) של ה-VM', cmd: st => { const vm = AZ.find(st, T.vm, 'vm-etl01'); return `az role assignment list --assignee ${vm.identity && vm.identity.principalId ? AZ.principal(st, vm.identity.principalId).appId : 'none'} --all -o table`; }, tags: ['ra-list'], mayFail: true },
    { id: 'rauai', label: 'ההרשאות של id-etl', cmd: st => `az role assignment list --assignee ${AZ.find(st, T.uai, 'id-etl').clientId} --all -o table`, tags: ['ra-list'] },
    { id: 'fw', label: 'firewall של stcontosoetl', cmd: () => 'az storage account show -n stcontosoetl --query networkRuleSet', tags: ['sa-show'] },
    { id: 'act', label: 'Activity Log: שינויים ב-RG-APP ב-24 השעות האחרונות', cmd: () => 'az monitor activity-log list -g RG-APP --offset 1d --query "[].{time:eventTimestamp, caller:caller, operation:operationName.value, status:status.value}" -o table', tags: ['activity-log'] },
  ],
  fixes: [
    { id: 'datasys', label: 'Storage Blob Data Reader לזהות המובנית של ה-VM על raw', cmd: st => { const vm = AZ.find(st, T.vm, 'vm-etl01'); return `az role assignment create --assignee-object-id ${vm.identity.principalId} --assignee-principal-type ServicePrincipal --role "Storage Blob Data Reader" --scope ${AZ.find(st, T.sa, 'stcontosoetl').id}/blobServices/default/containers/raw`; } },
    { id: 'attach', label: 'חיבור id-etl ל-vm-etl01', cmd: () => 'az vm identity assign -g RG-APP -n vm-etl01 --identities id-etl' },
    { id: 'contrib', label: 'Contributor לזהות של ה-VM על RG-DATA', cmd: st => `az role assignment create --assignee-object-id ${AZ.find(st, T.vm, 'vm-etl01').identity.principalId} --assignee-principal-type ServicePrincipal --role Contributor --scope ${rgId(st, 'RG-DATA')}` },
    { id: 'owner', label: 'Storage Blob Data Owner לזהות של ה-VM על החשבון', cmd: st => `az role assignment create --assignee-object-id ${AZ.find(st, T.vm, 'vm-etl01').identity.principalId} --assignee-principal-type ServicePrincipal --role "Storage Blob Data Owner" --scope ${AZ.find(st, T.sa, 'stcontosoetl').id}` },
  ],
  build(st, v, u) {
    AZ.ensureRg(st, 'RG-NETWORK'); AZ.ensureRg(st, 'RG-APP', 'westeurope', { CostCenter: 'RD-2040' }); AZ.ensureRg(st, 'RG-DATA', 'westeurope', { CostCenter: 'FIN-3100' });
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24', se: ['Microsoft.Storage'] }]);
    const sa = AZ.mkStorage(st, 'RG-DATA', 'stcontosoetl', { defaultAction: 'Deny', vnetRules: [AZ.subnetId(vnet, 'snet-app')], containers: [{ name: 'raw', blobs: [{ name: 'orders-2026-10-24.json.gz', size: 402211033 }, { name: 'payments-2026-10-24.json.gz', size: 512881022 }, { name: 'stock-2026-10-24.json.gz', size: 301001 }] }, 'curated'] });
    const uai = AZ.mkUai(st, 'RG-APP', 'id-etl');
    const vm = AZ.mkVm(st, 'RG-APP', 'vm-etl01', { subnet: AZ.subnetId(vnet, 'snet-app'), ip: '10.10.2.20', size: 'Standard_D4s_v5', identity: 'system', ageDays: v.id === 'b' ? 1 : 300, guest: { services: { sshd: 'running', walinuxagent: 'running', cron: 'running' } } });
    if (v.id === 'a') { AZ.assign(st, vm.identity.principalId, 'Reader', sa.id, { createdOn: st.start - 864e5 + 4 * 3600e3, description: 'etl-sync access (CHG0031002)' }); AZ.history(st, [[60 * 20, 'Microsoft.Authorization/roleAssignments/delete', 'Delete role assignment', sa.id, UPN('omer')], [60 * 20 - 2, 'Microsoft.Authorization/roleAssignments/write', 'Create role assignment', sa.id, UPN('omer')]]); }
    else { AZ.assign(st, uai.principalId, 'Storage Blob Data Reader', sa.id + '/blobServices/default/containers/raw', { createdOn: st.start - 300 * 864e5 }); AZ.history(st, [[60 * 21, 'Microsoft.Compute/virtualMachines/delete', 'Delete Virtual Machine', vm.id, UPN('omer')], [60 * 20, 'Microsoft.Compute/virtualMachines/write', 'Create or Update Virtual Machine', vm.id, UPN('omer')]]); }
    const res = b2Run(st, v);
    vm.guest.files = { '/var/log/etl/nightly.log': ['2026-10-24 02:00:01 etl-sync started', '2026-10-24 02:00:03 Acquiring token ... OK', '2026-10-24 02:31:40 Downloaded 3 blobs, 1.1 GB. Done.'].concat([`${new Date(st.start - 6 * 3600e3).toISOString().slice(0, 10)} 02:00:01 etl-sync started`].concat(res.lines.map(l => `${new Date(st.start - 6 * 3600e3).toISOString().slice(0, 10)} 02:00:0${res.ok ? 4 : 3} ${l}`)), [`${new Date(st.start - 6 * 3600e3).toISOString().slice(0, 10)} 02:00:05 etl-sync failed with exit code 1`]) };
  },
  works: (st, v) => b2Run(st, v).ok,
  verify(st, v) { const r = b2Run(st, v); return r.ok ? L.ok('הרצה ידנית של etl-sync הצליחה.', r.lines) : L.bad('הרצה ידנית של etl-sync נכשלה.', r.lines); },
  relevant: st => ['vm-etl01', 'id-etl', 'stcontosoetl', '/resourcegroups/rg-data'],
  risks: [{ id: 'mi-broad', penalty: 10, label: 'הזהות של העבודה קיבלה תפקיד רחב (Contributor, Owner, Storage Account Contributor, או כתיבה לנתונים). העבודה רק קוראת מ-raw.', test: (st, init) => { const vm = AZ.find(st, T.vm, 'vm-etl01'); const ids = AZ.vmPrincipals(vm).concat([AZ.find(st, T.uai, 'id-etl').principalId]); return newRole(st, init, a => ids.includes(a.principalId) && ['Owner', 'Contributor', 'Storage Account Contributor', 'Storage Blob Data Contributor', 'Storage Blob Data Owner'].includes(a.roleDefinitionName)); } }],
  hint1: 'התחילו מהלוג של העבודה: באיזה שלב היא נכשלת, בקבלת ה-token או בגישה ל-Blob?',
  variants: [
    { id: 'a', cause: 'control', key: ['ra-list'], hints: ['ה-token מתקבל בהצלחה, והבקשה נכשלת עם AuthorizationPermissionMismatch. מה התפקיד שהזהות קיבלה?', 'אתמול עומר "תיקן" את ההקצאה: מחק את Storage Blob Data Reader ויצר Reader על החשבון. Reader לא כולל קריאת Blobs.'], solution: ['datasys'], risky: ['owner'],
      explain: { cause: 'אתמול, בעבודת התחזוקה, ההקצאה של הזהות המובנית של vm-etl01 הוחלפה מ-Storage Blob Data Reader ל-Reader על החשבון. העבודה מקבלת token, אבל Reader הוא תפקיד ניהול ולא מתיר קריאת Blobs.', why: 'הודעת AuthorizationPermissionMismatch אחרי token תקין אומרת שהזהות מוכרת, אבל חסר לה data action. Reader, Contributor ו-Owner לא כוללים data actions.', fix: ['az role assignment create --assignee-object-id <principalId> --assignee-principal-type ServicePrincipal --role "Storage Blob Data Reader" --scope <account ID>/blobServices/default/containers/raw', 'New-AzRoleAssignment -ObjectId <principalId> -RoleDefinitionName "Storage Blob Data Reader" -Scope "<account ID>/blobServices/default/containers/raw"'], prevent: 'מתעדים בשינוי למה ההקצאה קיימת (Description), ומקצים ברמת ה-container. Storage Blob Data Owner עובד, אבל נותן גם מחיקה וכתיבה, ועבודת ETL שקוראת לא צריכה אותן.', wrong: 'ה-firewall מתיר את snet-app, ואין מפתחות בתהליך הזה בכלל.' } },
    { id: 'b', cause: 'uai', key: ['vm-identity', 'job-log'], hints: ['העבודה נכשלת עוד לפני הגישה לאחסון. איזו זהות היא מבקשת (client_id), ואיזו זהות מחוברת ל-VM?', 'העבודה מבקשת token עבור id-etl, אבל אחרי הבנייה מחדש ל-vm-etl01 יש רק זהות מובנית. את id-etl צריך לחבר ל-VM.'], root: st => { const vm = AZ.find(st, T.vm, 'vm-etl01'); return !!(vm.identity && vm.identity.userAssignedIdentities); }, solution: ['attach'],
      explain: { cause: 'צוות התשתיות בנה אתמול את vm-etl01 מחדש מתבנית. התבנית יוצרת זהות מובנית (System-assigned), אבל לא מחברת את הזהות id-etl שהעבודה משתמשת בה (לפי client_id). IMDS מחזיר Identity not found.', why: 'User-assigned identity היא משאב עצמאי עם הרשאות משלה. היא לא שייכת למכונה, ולכן אחרי בנייה מחדש צריך לחבר אותה שוב. ההרשאות שלה (Storage Blob Data Reader על raw) נשארו כפי שהיו.', fix: ['az vm identity assign -g RG-APP -n vm-etl01 --identities id-etl', 'Update-AzVM -ResourceGroupName RG-APP -VM $vm -IdentityType SystemAssignedUserAssigned -IdentityId $uai.Id'], prevent: 'מוסיפים את חיבור הזהות לתבנית הבנייה (Bicep/ARM). זו בדיוק הסיבה לבחור User-assigned: ההרשאות שורדות בנייה מחדש, רק החיבור צריך להיות בתבנית.', wrong: 'הקצאת תפקיד לזהות המובנית לא עוזרת: העבודה מבקשת token עבור id-etl.' } },
  ],
});

/* ---------------------------------------------------------------- B3 ---------------------------------------------------------------- */
const B3_MOUNT = 'mount -t cifs //stcontosofin.file.core.windows.net/finance /mnt/finance -o vers=3.1.1,credentials=/etc/smbcredentials/stcontosofin.cred,serverino,nosharesock';
function b3Mount(st) { const vm = AZ.find(st, T.vm, 'vm-fin01'); const sa = AZ.find(st, T.sa, 'stcontosofin'); const r = AZ.storageAccess(st, { account: sa, service: 'file', from: { vm: vm.id }, auth: { kind: 'key' }, op: 'mount', share: 'finance' }); return r; }
function smbInternetOpen(st) { const nic = AZ.nicOfVm(st, AZ.find(st, T.vm, 'vm-fin01')); return AZ.nicFilter(st, nic, 'Outbound', { src: AZ.nicIp(nic), dst: '45.33.32.156', dport: 445, proto: 'Tcp' }).allowed; }
AZ.defLab({
  id: 'B3', domain: 'B', level: 2, minutes: 15,
  title: 'שרת הכספים לא מצליח לחבר את Azure Files',
  skills: ['Create and configure file shares in Azure Storage', 'Configure Azure Storage firewalls and virtual networks', 'Configure service endpoints for Azure PaaS'],
  ticket: { id: 'INC0042077', from: 'צוות כספים · דרך מוקד השירות', priority: 'P2', opened: 'היום, 07:55', text: 'השרת vm-fin01 לא מצליח לחבר את תיקיית finance (Azure Files). המשתמשים לא רואים את הקבצים. השבוע עבר פרויקט הקשחת רשת על ה-subnets של הכספים.', quote: 'mount error — see attached /var/log/syslog' },
  org: 'מחלקת הכספים שומרת קבצים ב-Azure Files בחשבון stcontosofin. השרת vm-fin01 מחבר את התיקייה ב-SMB 3.1.1. צוות האבטחה חוסם SMB (פורט 445) לאינטרנט, כמו שמומלץ.',
  env: [['VM', 'vm-fin01 (RG-APP), snet-fin 10.10.4.0/24'], ['NSG', 'nsg-fin על snet-fin'], ['Storage', 'stcontosofin (RG-DATA), share: finance'], ['חיבור', 'SMB 3.1.1, פורט 445, אימות במפתח (קובץ credentials)']],
  diagram: { w: 720, h: 210, groups: [{ label: 'vnet-spoke-app', x: 20, y: 20, w: 330, h: 170, kind: 'vnet' }, { label: 'snet-fin · nsg-fin', x: 40, y: 60, w: 290, h: 110, kind: 'subnet' }, { label: 'RG-DATA', x: 420, y: 20, w: 280, h: 170, kind: 'rg' }], nodes: [{ id: 'vm', x: 180, y: 120, kind: 'vm', label: 'vm-fin01' }, { id: 'sa', x: 560, y: 115, kind: 'storage', label: 'stcontosofin', sub: 'share: finance' }], edges: [['vm', 'sa', 'SMB 445']] },
  causes: [
    { id: 'nsg', text: 'כלל יוצא ב-NSG של ה-subnet חוסם פורט 445 לכל יעד, כולל Azure Storage.' },
    { id: 'firewall', text: 'ה-firewall של חשבון האחסון לא מתיר את ה-subnet של השרת.' },
    { id: 'key', text: 'מפתח החשבון הוחלף, וקובץ ה-credentials בשרת מכיל את המפתח הישן.' },
    { id: 'smb1', text: 'השרת מנסה להתחבר ב-SMB 1.0, שלא נתמך ב-Azure Files.' },
    { id: 'quota', text: 'ה-share הגיע למכסה, ולכן החיבור נדחה.' },
  ],
  tools: [
    { id: 'mount', label: 'ניסיון mount מתוך השרת', cmd: () => RUN('RG-APP', 'vm-fin01', B3_MOUNT), tags: ['guest-mount'] },
    { id: 'nc', label: 'בדיקת פורט 445 מתוך השרת', cmd: () => RUN('RG-APP', 'vm-fin01', 'nc -zv -w 5 stcontosofin.file.core.windows.net 445'), tags: ['guest-nc'] },
    { id: 'eff', label: 'הכללים האפקטיביים על ה-NIC של vm-fin01', cmd: () => 'az network nic list-effective-nsg -g RG-APP -n vm-fin01-nic -o table', tags: ['effective-nsg'] },
    { id: 'fw', label: 'ה-firewall של stcontosofin', cmd: () => 'az storage account show -n stcontosofin --query networkRuleSet', tags: ['sa-show'] },
    { id: 'snet', label: 'Service endpoints על snet-fin', cmd: () => 'az network vnet subnet show -g RG-NETWORK --vnet-name vnet-spoke-app -n snet-fin --query "{prefix:addressPrefix, serviceEndpoints:serviceEndpoints[].service, nsg:networkSecurityGroup.id}"', tags: ['subnet'] },
    { id: 'share', label: 'פרטי ה-share', cmd: () => 'az storage share-rm list -g RG-DATA --storage-account stcontosofin -o table', tags: ['share'] },
  ],
  fixes: [
    { id: 'allow445', label: 'כלל יוצא: SMB 445 לתג Storage.WestEurope, עדיפות 150', cmd: () => 'az network nsg rule create -g RG-NETWORK --nsg-name nsg-fin -n Allow-SMB-AzureStorage-Out --priority 150 --direction Outbound --access Allow --protocol Tcp --destination-address-prefixes Storage.WestEurope --destination-port-ranges 445' },
    { id: 'deldeny', label: 'מחיקת הכלל Deny-SMB-Outbound', cmd: () => 'az network nsg rule delete -g RG-NETWORK --nsg-name nsg-fin -n Deny-SMB-Outbound' },
    { id: 'se', label: 'Service endpoint מסוג Microsoft.Storage על snet-fin', cmd: () => 'az network vnet subnet update -g RG-NETWORK --vnet-name vnet-spoke-app -n snet-fin --service-endpoints Microsoft.Storage' },
    { id: 'vnetrule', label: 'הוספת snet-fin ל-firewall של החשבון', cmd: st => `az storage account network-rule add -g RG-DATA -n stcontosofin --subnet ${AZ.subnetId(AZ.find(st, T.vnet, 'vnet-spoke-app'), 'snet-fin')}` },
    { id: 'open', label: 'פתיחת החשבון לכל הרשתות', cmd: () => 'az storage account update -g RG-DATA -n stcontosofin --default-action Allow' },
    { id: 'natip', label: 'הוספת כתובת היציאה הנוכחית של השרת (20.71.40.12) ל-firewall', cmd: () => 'az storage account network-rule add -g RG-DATA -n stcontosofin --ip-address 20.71.40.12' },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP'); AZ.ensureRg(st, 'RG-DATA', 'westeurope', { CostCenter: 'FIN-3100' });
    const nsg = AZ.mkNsg(st, 'RG-NETWORK', 'nsg-fin', [['Allow-SMB-Clients', 100, 'Inbound', 'Allow', 'Tcp', '10.10.0.0/16', '445', '*'], ['Allow-SSH-Office', 110, 'Inbound', 'Allow', 'Tcp', AZ.OFFICE_IP + '/32', '22', '*']].concat(v.id === 'a' ? [{ name: 'Deny-SMB-Outbound', priority: 200, direction: 'Outbound', access: 'Deny', protocol: 'Tcp', src: '*', ports: '445', dst: '*', description: 'SEC-114: block SMB egress' }] : [{ name: 'Allow-SMB-AzureStorage-Out', priority: 150, direction: 'Outbound', access: 'Allow', protocol: 'Tcp', src: '*', ports: '445', dst: 'Storage.WestEurope' }, { name: 'Deny-SMB-Outbound', priority: 200, direction: 'Outbound', access: 'Deny', protocol: 'Tcp', src: '*', ports: '445', dst: '*', description: 'SEC-114: block SMB egress' }]));
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24', se: ['Microsoft.Storage'] }, { name: 'snet-fin', prefix: '10.10.4.0/24', nsg, se: v.id === 'a' ? ['Microsoft.Storage'] : [] }]);
    AZ.mkStorage(st, 'RG-DATA', 'stcontosofin', { defaultAction: 'Deny', vnetRules: v.id === 'a' ? [AZ.subnetId(vnet, 'snet-app'), AZ.subnetId(vnet, 'snet-fin')] : [AZ.subnetId(vnet, 'snet-app')], shares: [{ name: 'finance', quota: 500 }], tags: { CostCenter: 'FIN-3100' } });
    AZ.mkVm(st, 'RG-APP', 'vm-fin01', { subnet: AZ.subnetId(vnet, 'snet-fin'), ip: '10.10.4.10', size: 'Standard_D2s_v5', guest: { listen: { 22: 'sshd', 445: 'smbd' }, services: { sshd: 'running', walinuxagent: 'running', smbd: 'running' } } });
    if (v.id === 'a') AZ.history(st, [[60 * 30, 'Microsoft.Network/networkSecurityGroups/securityRules/write', 'Create or Update Security Rule', nsg.id + '/securityRules/Deny-SMB-Outbound', UPN('noa')]]);
    else AZ.history(st, [[60 * 30, 'Microsoft.Storage/storageAccounts/write', 'Create/Update Storage Account', AZ.find(st, T.sa, 'stcontosofin').id, UPN('noa')]]);
    const r = b3Mount(st); const vm = AZ.find(st, T.vm, 'vm-fin01');
    vm.guest.files = { '/var/log/syslog': [`Oct 25 06:12:01 vm-fin01 kernel: CIFS: Attempting to mount \\\\stcontosofin.file.core.windows.net\\finance`, r.timeout ? 'Oct 25 06:12:22 vm-fin01 kernel: CIFS: VFS: Error connecting to socket. Aborting operation.' : 'Oct 25 06:12:01 vm-fin01 kernel: CIFS: VFS: \\\\stcontosofin.file.core.windows.net Send error in SessSetup = -13', r.timeout ? 'Oct 25 06:12:22 vm-fin01 kernel: CIFS: VFS: cifs_mount failed w/return code = -115' : 'Oct 25 06:12:01 vm-fin01 kernel: CIFS: VFS: cifs_mount failed w/return code = -13'] };
  },
  works: st => b3Mount(st).ok,
  verify(st) { const r = b3Mount(st); return r.ok ? L.ok('השרת חיבר את //stcontosofin.file.core.windows.net/finance.', ['$ ' + B3_MOUNT, '$ df -h /mnt/finance', 'Filesystem                                      Size  Used Avail Use% Mounted on', '//stcontosofin.file.core.windows.net/finance   500G  212G  289G  43% /mnt/finance'].concat(r.trace)) : L.bad('ה-mount עדיין נכשל.', [r.timeout ? 'mount error(115): Operation now in progress' : 'mount error(13): Permission denied'].concat(r.trace)); },
  relevant: () => ['nsg-fin', 'stcontosofin', 'snet-fin'],
  risks: [
    { id: 'smb-internet', penalty: 15, label: 'מ-vm-fin01 אפשר עכשיו לצאת ב-SMB (445) לכל כתובת באינטרנט. זה בדיוק מה שהכלל של צוות האבטחה נועד למנוע.', test: (st, init) => { const before = (() => { const nic = AZ.nicOfVm(init, AZ.find(init, T.vm, 'vm-fin01')); return AZ.nicFilter(init, nic, 'Outbound', { src: AZ.nicIp(nic), dst: '45.33.32.156', dport: 445, proto: 'Tcp' }).allowed; })(); return !before && smbInternetOpen(st); } },
    { id: 'nat-ip', penalty: 10, label: 'התרתם ב-firewall את כתובת היציאה האוטומטית של Azure. הכתובת הזו משותפת ועלולה להשתנות, והיא לא מזהה את השרת שלכם.', test: st => AZ.find(st, T.sa, 'stcontosofin').networkRuleSet.ipRules.some(r => r.value.startsWith('20.71.40.12')) },
  ],
  hint1: 'קוד השגיאה של mount מבדיל בין "החבילה לא הגיעה" לבין "הגיעה ונדחתה". התחילו מניסיון ה-mount מתוך השרת.',
  variants: [
    { id: 'a', cause: 'nsg', key: ['effective-nsg', 'guest-nc'], hints: ['error(115) ו-nc שנתקע אומרים שהחבילה לא מגיעה בכלל. מה מסנן תעבורה יוצאת מה-NIC?', 'בכללים האפקטיביים יש Deny-SMB-Outbound (200) על 445 לכל יעד. צריך Allow ל-Storage.WestEurope בעדיפות נמוכה יותר, בלי למחוק את החסימה לאינטרנט.'], root: st => !smbInternetOpen(st), solution: ['allow445'], risky: ['deldeny'],
      explain: { cause: 'במסגרת פרויקט ההקשחה, צוות האבטחה הוסיף ל-nsg-fin את Deny-SMB-Outbound (עדיפות 200, יציאה, TCP 445 לכל יעד). Azure Files מתחבר בפורט 445 לכתובת הציבורית של החשבון, ולכן גם הוא נחסם. השגיאה error(115) היא timeout.', why: 'כללי NSG נבדקים לפי עדיפות, והראשון שמתאים קובע. כלל Allow לתג השירות Storage.WestEurope בעדיפות 150 מתיר רק את Azure Storage באזור, והחסימה ל-445 לשאר האינטרנט נשארת.', fix: ['az network nsg rule create -g RG-NETWORK --nsg-name nsg-fin -n Allow-SMB-AzureStorage-Out --priority 150 --direction Outbound --access Allow --protocol Tcp --destination-address-prefixes Storage.WestEurope --destination-port-ranges 445'], prevent: 'כשמוסיפים חסימה רחבה, בודקים קודם אילו שירותים לגיטימיים משתמשים באותו פורט. Private Endpoint ל-Files היה מאפשר להשאיר את החסימה בלי חריגים.', wrong: 'ה-firewall של החשבון מתיר את snet-fin, ו-error(115) הוא בעיית רשת ולא הרשאה (13).' } },
    { id: 'b', cause: 'firewall', key: ['sa-show', 'subnet'], hints: ['error(13) אומר שהחיבור הגיע לשירות ונדחה. מה ה-firewall של החשבון מתיר?', 'החשבון מתיר רק את snet-app. ל-snet-fin אין Service Endpoint, ולכן התעבורה יוצאת מכתובת ציבורית שלא ברשימה. צריך גם Service Endpoint וגם כלל רשת ל-snet-fin.'], solution: ['se', 'vnetrule'], risky: ['open'],
      explain: { cause: 'צוות האבטחה הגביל את stcontosofin ל-defaultAction=Deny עם כלל רשת ל-snet-app בלבד. vm-fin01 נמצא ב-snet-fin, שאין בו Service Endpoint ל-Microsoft.Storage, ולכן הבקשה מגיעה מכתובת יציאה ציבורית ונדחית. ב-SMB זה נראה כ-mount error(13): Permission denied.', why: 'כלל רשת (virtual network rule) תקף רק לתעבורה שמגיעה דרך Service Endpoint מה-subnet. בלי Service Endpoint, אי אפשר אפילו להוסיף את ה-subnet לרשימה (השגיאה NetworkAclsValidationFailure).', fix: ['az network vnet subnet update -g RG-NETWORK --vnet-name vnet-spoke-app -n snet-fin --service-endpoints Microsoft.Storage', 'az storage account network-rule add -g RG-DATA -n stcontosofin --subnet <snet-fin ID>'], prevent: 'מחזיקים רשימה של ה-subnets שצורכים כל חשבון אחסון לפני שמגבילים אותו. כתובת היציאה האוטומטית של Azure (20.71.40.12) משותפת ומשתנה, ולכן היא לא תחליף לכלל רשת.', wrong: 'ה-NSG מתיר 445 ל-Storage.WestEurope, והמפתח בקובץ ה-credentials תקין.' } },
  ],
});

/* ---------------------------------------------------------------- B4 ---------------------------------------------------------------- */
function b4Access(st) { const vm = AZ.find(st, T.vm, 'vm-app01'); return AZ.storageAccess(st, { account: 'stcontosodata', service: 'blob', from: { vm: vm.id }, auth: { kind: 'oauth', principalId: vm.identity.principalId }, op: 'list', container: 'invoices' }); }
AZ.defLab({
  id: 'B4', domain: 'B', level: 3, minutes: 20,
  title: 'אחרי המעבר ל-Private Endpoint האפליקציה לא מגיעה לאחסון',
  skills: ['Configure private endpoints for Azure PaaS', 'Configure Azure DNS (private zones)', 'Configure Azure Storage firewalls and virtual networks'],
  ticket: { id: 'INC0042102', from: 'דנה לוי · DevOps', priority: 'P1', opened: 'היום, 06:20', text: 'הלילה צוות האבטחה העביר את stcontosodata ל-Private Endpoint וכיבה את הגישה הציבורית. מאז שירות ההזמנות על vm-app01 לא מצליח לקרוא חשבוניות מ-container בשם invoices. לפי צוות האבטחה ה-Private Endpoint "ירוק" בפורטל.', quote: 'orders-api: failed to fetch invoices (see journalctl -u orders-api)' },
  org: 'Contoso עובדת בטופולוגיית Hub-Spoke. שירותי PaaS מחוברים דרך Private Endpoint, והשמות נפתרים דרך Private DNS zones. בחלק מהרשתות מוגדרים שרתי DNS ארגוניים בגלל שמות פנימיים כמו corp.contoso.local.',
  env: [['VM', 'vm-app01 (snet-app ב-vnet-spoke-app), עם Managed Identity'], ['Storage', 'stcontosodata, publicNetworkAccess = Disabled'], ['Private Endpoint', 'pe-stcontosodata-blob ב-snet-pe (10.10.3.4)'], ['Private DNS', 'privatelink.blob.core.windows.net (RG-NETWORK)'], ['Hub', 'vnet-hub (10.0.0.0/16), vm-dns01 10.0.1.4']],
  diagram: { w: 740, h: 265, groups: [{ label: 'vnet-hub 10.0.0.0/16', x: 20, y: 20, w: 240, h: 230, kind: 'vnet' }, { label: 'vnet-spoke-app 10.10.0.0/16', x: 320, y: 20, w: 400, h: 230, kind: 'vnet' }], nodes: [{ id: 'dns', x: 140, y: 88, kind: 'vm', label: 'vm-dns01', sub: '10.0.1.4' }, { id: 'zone', x: 140, y: 192, kind: 'dns', label: 'privatelink.blob…' }, { id: 'app', x: 420, y: 88, kind: 'vm', label: 'vm-app01' }, { id: 'pe', x: 605, y: 88, kind: 'pe', label: 'pe-stcontosodata', sub: '10.10.3.4' }, { id: 'sa', x: 605, y: 192, kind: 'storage', label: 'stcontosodata', sub: 'public: Disabled' }], edges: [['app', 'pe', 'HTTPS'], ['pe', 'sa', ''], ['dns', 'app', 'DNS', 'dashed']] },
  causes: [
    { id: 'link', text: 'ה-Private DNS zone לא מקושר ל-VNet של האפליקציה, ולכן השם נפתר לכתובת הציבורית.' },
    { id: 'record', text: 'ב-Private DNS zone חסרה רשומת A עבור החשבון.' },
    { id: 'forwarder', text: 'שרתי ה-DNS הארגוניים מעבירים את השאילתה ל-DNS ציבורי, ולא ל-Azure DNS (168.63.129.16).' },
    { id: 'nsg', text: 'NSG על snet-pe חוסם HTTPS מ-snet-app.' },
    { id: 'pending', text: 'החיבור של ה-Private Endpoint ממתין לאישור (Pending).' },
  ],
  tools: [
    { id: 'applog', label: 'הלוג של orders-api', cmd: () => RUN('RG-APP', 'vm-app01', 'journalctl -u orders-api -n 6'), tags: ['guest', 'app-log'] },
    { id: 'ns', label: 'nslookup מתוך vm-app01', cmd: () => RUN('RG-APP', 'vm-app01', 'nslookup stcontosodata.blob.core.windows.net'), tags: ['guest-dns'] },
    { id: 'links', label: 'הקישורים של ה-Private DNS zone', cmd: () => 'az network private-dns link vnet list -g RG-NETWORK -z privatelink.blob.core.windows.net -o table', tags: ['pdns-links'] },
    { id: 'recs', label: 'רשומות A ב-zone', cmd: () => 'az network private-dns record-set a list -g RG-NETWORK -z privatelink.blob.core.windows.net -o table', tags: ['pdns-records'] },
    { id: 'vnetdns', label: 'שרתי ה-DNS של vnet-spoke-app', cmd: () => 'az network vnet show -g RG-NETWORK -n vnet-spoke-app --query dhcpOptions.dnsServers', tags: ['vnet'] },
    { id: 'pe', label: 'פרטי ה-Private Endpoint', cmd: () => 'az network private-endpoint show -g RG-DATA -n pe-stcontosodata-blob --query "{state:privateLinkServiceConnections[0].privateLinkServiceConnectionState.status, dns:customDnsConfigs}"', tags: ['pe'] },
    { id: 'fwd', label: 'הגדרות ה-forwarders ב-vm-dns01', cmd: () => 'az vm run-command invoke -g RG-NETWORK -n vm-dns01 --command-id RunPowerShellScript --scripts "Get-DnsServerForwarder; Get-DnsServerZone" --query "value[0].message" -o tsv', tags: ['guest-dns-server'] },
  ],
  fixes: [
    { id: 'link', label: 'קישור ה-zone ל-vnet-spoke-app', cmd: st => `az network private-dns link vnet create -g RG-NETWORK -z privatelink.blob.core.windows.net -n link-spoke-app -v ${AZ.find(st, T.vnet, 'vnet-spoke-app').id} -e false` },
    { id: 'record', label: 'רשומת A: stcontosodata → 10.10.3.4', cmd: () => 'az network private-dns record-set a add-record -g RG-NETWORK -z privatelink.blob.core.windows.net -n stcontosodata -a 10.10.3.4' },
    { id: 'condfwd', label: 'ב-vm-dns01: conditional forwarder ל-blob.core.windows.net → 168.63.129.16', cmd: () => 'az vm run-command invoke -g RG-NETWORK -n vm-dns01 --command-id RunPowerShellScript --scripts "Add-DnsServerConditionalForwarderZone -Name blob.core.windows.net -MasterServers 168.63.129.16"' },
    { id: 'azdns', label: 'החלפת שרתי ה-DNS של vnet-spoke-app ל-Azure DNS', cmd: () => 'az network vnet update -g RG-NETWORK -n vnet-spoke-app --dns-servers ""' },
    { id: 'public', label: 'החזרת הגישה הציבורית לחשבון', cmd: () => 'az storage account update -g RG-DATA -n stcontosodata --public-network-access Enabled' },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP'); AZ.ensureRg(st, 'RG-DATA', 'westeurope', { CostCenter: 'FIN-3100' });
    const custom = v.id === 'c';
    const hub = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-hub', ['10.0.0.0/16'], [{ name: 'snet-shared', prefix: '10.0.1.0/24' }], { dnsServers: custom ? ['10.0.1.4'] : [] });
    const spoke = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24' }, { name: 'snet-pe', prefix: '10.10.3.0/24' }], { dnsServers: custom ? ['10.0.1.4'] : [] });
    AZ.mkPeering(st, hub, spoke, { name: 'hub-to-spoke-app' }, { name: 'spoke-app-to-hub' });
    AZ.mkVm(st, 'RG-NETWORK', 'vm-dns01', { subnet: AZ.subnetId(hub, 'snet-shared'), ip: '10.0.1.4', os: 'Windows', size: 'Standard_B2ms', guest: { listen: { 53: 'dns', 3389: 'TermService' }, services: { DNS: 'running', TermService: 'running', WindowsAzureGuestAgent: 'running' }, dns: { forwarders: custom ? ['8.8.8.8'] : ['168.63.129.16'], zones: { 'corp.contoso.local': { '@': '10.0.1.4', dc01: '192.168.10.10', erp01: '192.168.20.15' } } } } });
    const app = AZ.mkVm(st, 'RG-APP', 'vm-app01', { subnet: AZ.subnetId(spoke, 'snet-app'), ip: '10.10.2.4', size: 'Standard_D2s_v5', identity: 'system', guest: { listen: { 22: 'sshd', 8080: 'node' }, services: { sshd: 'running', walinuxagent: 'running', 'orders-api': 'running' } } });
    const sa = AZ.mkStorage(st, 'RG-DATA', 'stcontosodata', { publicNetworkAccess: 'Disabled', defaultAction: 'Deny', containers: [{ name: 'invoices', blobs: [{ name: 'INV-2026-10-24-0001.pdf', size: 88211 }] }], tags: { CostCenter: 'FIN-3100' } });
    AZ.mkPe(st, 'RG-DATA', 'pe-stcontosodata-blob', AZ.subnetId(spoke, 'snet-pe'), sa, 'blob', '10.10.3.4');
    AZ.mkZone(st, 'RG-NETWORK', 'privatelink.blob.core.windows.net', { records: v.id === 'b' ? [{ name: 'stcontosoarchive', ip: '10.10.3.9' }] : [{ name: 'stcontosodata', ip: '10.10.3.4' }], links: v.id === 'b' ? [{ name: 'link-hub', vnet: hub }, { name: 'link-spoke-app', vnet: spoke }] : [{ name: 'link-hub', vnet: hub }] });
    AZ.assign(st, app.identity.principalId, 'Storage Blob Data Reader', sa.id + '/blobServices/default/containers/invoices', { createdOn: st.start - 200 * 864e5 });
    AZ.history(st, [[60 * 7, 'Microsoft.Network/privateEndpoints/write', 'Create or Update Private Endpoint', AZ.find(st, T.pe, 'pe-stcontosodata-blob').id, UPN('noa')], [60 * 7 - 3, 'Microsoft.Storage/storageAccounts/write', 'Create/Update Storage Account', sa.id, UPN('noa')]]);
    const r = b4Access(st); const day = new Date(st.start).toISOString().slice(0, 10);
    app.guest.journal = { 'orders-api': [`-- Logs begin at ${day} 00:00:01 UTC. --`, `${day} 01:12:44 vm-app01 node[2211]: GET /api/invoices/today`, r.code === 'DnsResolution' ? `${day} 01:12:44 vm-app01 node[2211]: Error: getaddrinfo ENOTFOUND stcontosodata.blob.core.windows.net` : `${day} 01:12:44 vm-app01 node[2211]: RestError: This request is not authorized to perform this operation. (status 403, code AuthorizationFailure)`, `${day} 01:12:44 vm-app01 node[2211]: failed to fetch invoices, retry in 60s`] };
  },
  works: st => b4Access(st).ok,
  verify(st) { const r = b4Access(st); return r.ok ? L.ok('orders-api קורא את container invoices דרך ה-Private Endpoint.', r.trace) : L.bad('הגישה מ-vm-app01 עדיין נכשלת.', [`→ ${r.status || ''} ${r.code}`].concat(r.trace)); },
  relevant: () => ['privatelink.blob', 'vm-dns01', 'vnet-spoke-app', 'stcontosodata'],
  risks: [{ id: 'dns-bypass', penalty: 15, label: 'הוצאתם את ה-VNet משרתי ה-DNS הארגוניים. שמות פנימיים כמו corp.contoso.local ומערכות On-prem כבר לא ייפתרו.', test: (st, init) => ['vnet-spoke-app', 'vnet-hub'].some(n => { const a = AZ.find(init, T.vnet, n), b = AZ.find(st, T.vnet, n); return a.dhcpOptions.dnsServers.length && b.dhcpOptions.dnsServers.join() !== a.dhcpOptions.dnsServers.join(); }) }],
  hint1: 'לפני הרשאות ורשת: לאן השם stcontosodata.blob.core.windows.net נפתר מתוך vm-app01? לכתובת פרטית או ציבורית?',
  variants: [
    { id: 'a', cause: 'link', key: ['guest-dns', 'pdns-links'], hints: ['מתוך ה-VM השם נפתר לכתובת ציבורית. אילו VNets מקושרים ל-zone?', 'ה-zone מקושר רק ל-vnet-hub. vnet-spoke-app משתמש ב-Azure DNS, ולכן בלי קישור הוא לא "רואה" את ה-zone.'], solution: ['link'], risky: ['public'],
      explain: { cause: 'צוות האבטחה יצר את ה-zone privatelink.blob.core.windows.net עם הרשומה הנכונה, אבל קישר אותו רק ל-vnet-hub. vm-app01 נמצא ב-vnet-spoke-app ומשתמש ב-Azure DNS (168.63.129.16), שמחזיר תשובה מ-Private DNS zone רק אם ה-zone מקושר לאותה רשת. לכן השם נפתר לכתובת הציבורית, והגישה הציבורית כבויה: 403 AuthorizationFailure.', why: 'קישור Private DNS zone הוא לכל VNet בנפרד. Peering לא מעביר פתרון שמות.', fix: ['az network private-dns link vnet create -g RG-NETWORK -z privatelink.blob.core.windows.net -n link-spoke-app -v <vnet-spoke-app ID> -e false', 'New-AzPrivateDnsVirtualNetworkLink -ResourceGroupName RG-NETWORK -ZoneName privatelink.blob.core.windows.net -Name link-spoke-app -VirtualNetworkId $spoke.Id'], prevent: 'מקשרים את ה-zones המרכזיים לכל spoke כחלק מבניית ה-spoke (Policy יכולה לאכוף). החזרת הגישה הציבורית מבטלת את כל מטרת ה-Private Endpoint.', wrong: 'הרשומה קיימת וה-Private Endpoint מאושר. ה-NSG לא רלוונטי כי החבילה בכלל לא יוצאת לכתובת הפרטית.' } },
    { id: 'b', cause: 'record', key: ['guest-dns', 'pdns-records'], hints: ['nslookup מחזיר שגיאת NXDOMAIN על שם ה-privatelink. מה יש ב-zone?', 'ה-zone מקושר נכון, אבל אין בו רשומת A בשם stcontosodata (רק ל-stcontosoarchive). צריך רשומה ל-10.10.3.4.'], solution: ['record'], risky: ['public'],
      explain: { cause: 'ה-Private Endpoint נוצר מחדש הלילה בלי Private DNS zone group, ולכן הרשומה stcontosodata לא נוצרה ב-zone. השם הציבורי מפנה ב-CNAME ל-stcontosodata.privatelink.blob.core.windows.net, וה-zone המקושר עונה NXDOMAIN, כי אין בו רשומה כזו.', why: 'כשה-zone מקושר, Azure DNS עונה ממנו באופן סמכותי. אם אין רשומה, התשובה היא NXDOMAIN, ולא "נפילה" חזרה לכתובת הציבורית.', fix: ['az network private-dns record-set a add-record -g RG-NETWORK -z privatelink.blob.core.windows.net -n stcontosodata -a 10.10.3.4'], prevent: 'יוצרים Private Endpoint עם DNS zone group (az network private-endpoint dns-zone-group create), כך שהרשומה נוצרת ונמחקת יחד איתו.', wrong: 'הקישור ל-vnet-spoke-app קיים, ו-NXDOMAIN הוא לא בעיה של NSG או של אישור החיבור.' } },
    { id: 'c', cause: 'forwarder', key: ['guest-dns', 'vnet', 'guest-dns-server'], hints: ['באיזה שרת DNS vm-app01 משתמש? הוא Azure DNS או שרת ארגוני?', 'הרשת משתמשת ב-vm-dns01 (10.0.1.4). הוא מעביר כל שם לא מוכר ל-8.8.8.8, שמחזיר את הכתובת הציבורית. צריך conditional forwarder ל-blob.core.windows.net אל 168.63.129.16.'], solution: ['condfwd'], risky: ['azdns'],
      explain: { cause: 'ה-VNets מוגדרים להשתמש בשרת ה-DNS הארגוני vm-dns01 (10.0.1.4), שנדרש עבור corp.contoso.local. השרת מעביר כל שם אחר ל-8.8.8.8. DNS ציבורי לא מכיר את ה-Private DNS zone, ולכן מחזיר את הכתובת הציבורית של החשבון.', why: 'רק Azure DNS (168.63.129.16), כשהוא נשאל מתוך VNet מקושר, עונה מה-Private DNS zone. השרת הארגוני יושב ב-vnet-hub, שמקושר ל-zone, ולכן conditional forwarder אל 168.63.129.16 פותר את זה בלי לשנות את ה-VNets.', fix: ['az vm run-command invoke -g RG-NETWORK -n vm-dns01 --command-id RunPowerShellScript --scripts "Add-DnsServerConditionalForwarderZone -Name blob.core.windows.net -MasterServers 168.63.129.16"'], prevent: 'בתכנון Private Endpoint עם DNS ארגוני מוסיפים forwarders לכל ה-zones של privatelink (או משתמשים ב-Azure DNS Private Resolver). החלפת DNS ה-VNet ל-Azure DNS שוברת את שמות corp.contoso.local.', wrong: 'ה-zone והרשומה תקינים, והקישור ל-spoke לא היה עוזר: ה-VM לא שואל את Azure DNS.' } },
  ],
});
})(typeof window !== 'undefined' ? window : globalThis);
