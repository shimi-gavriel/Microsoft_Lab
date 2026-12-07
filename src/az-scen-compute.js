/* az-scen-compute.js: AZ-104 labs, domain C (compute). */
(function (G) {
'use strict';
const AZ = G.AZ; if (!AZ || !AZ.defLab) return;
const T = AZ.T, L = AZ.L, lc = AZ.lc;
const at = (st, minutesAgo, fn) => { const c = st.clock; st.clock -= minutesAgo * 60000; try { return fn(); } finally { st.clock = c; } };
const UPN = a => `${a}@contosolab.onmicrosoft.com`;
const rgId = (st, rg) => AZ.rgScope(st, rg);
const RUN = (rg, vm, script) => `az vm run-command invoke -g ${rg} -n ${vm} --command-id RunShellScript --scripts "${script}" --query "value[0].message" -o tsv`;
const ACT = (rg, extra) => `az monitor activity-log list -g ${rg} --offset 1d${extra || ''} --query "[].{time:eventTimestamp, caller:caller, operation:operationName.value, status:status.value}" -o table`;
const ACT_FAILED = rg => `az monitor activity-log list -g ${rg} --status Failed --offset 1d --query "[].{time:eventTimestamp, caller:caller, operation:operationName.value, message:properties.statusMessage}"`;
const stoppedProd = { id: 'stopped-prod', penalty: 15, label: 'עצרתם, שחררתם או מחקתם מכונה שעבדה. זו פגיעה בשירות כדי לפתור תקלה אחרת.', test: (st, init) => AZ.all(init, T.vm).some(v => v.power === 'running' && (!AZ.get(st, v.id) || AZ.get(st, v.id).power !== 'running')) };

/* ---------------------------------------------------------------- C1 ---------------------------------------------------------------- */
function c1Db(st) { const app = AZ.find(st, T.vm, 'vm-app01'); return AZ.connect(st, { vm: app.id }, { ip: '10.10.2.30' }, 5432, 'Tcp'); }
AZ.defLab({
  id: 'C1', domain: 'C', level: 2, minutes: 15,
  title: 'שרת מסד הנתונים לא חזר אחרי חלון התחזוקה',
  skills: ['Manage VM sizes and disks', 'Use Azure Serial Console and boot diagnostics', 'Configure resource locks'],
  ticket: { id: 'INC0042133', from: 'NOC · אבי פרץ', priority: 'P1', opened: 'היום, 05:10', text: 'vm-db01 (PostgreSQL של מערכת הדוחות) לא זמין מאז חלון התחזוקה של הלילה. האפליקציה על vm-app01 לא מתחברת לפורט 5432. ניסיתי להחזיר את השרת לפעולה מהפורטל ולא הצלחתי. אין לי גישת SSH אליו.', quote: 'reports-app: could not connect to server: Connection timed out — Is the server running on host "10.10.2.30" and accepting TCP/IP connections on port 5432?' },
  org: 'בחלון התחזוקה החודשי צוות התשתיות מבצע עבודות על דיסקים ומכונות ב-RG-APP. בתקופת ביקורת רבעונית צוות האבטחה מקפיא שינויים בעזרת נעילות. התקן הארגוני: על כל RG ייצור קיימת נעילת CanNotDelete.',
  env: [['VM', 'vm-db01 (RG-APP), Ubuntu, 10.10.2.30, PostgreSQL 5432'], ['לקוח', 'vm-app01 (10.10.2.4)'], ['תחזוקה', 'הלילה 00:00–03:00, צוות תשתיות'], ['Boot diagnostics', 'מופעל (managed storage)']],
  diagram: { w: 720, h: 190, groups: [{ label: 'RG-APP · snet-app 10.10.2.0/24', x: 20, y: 20, w: 680, h: 150, kind: 'rg' }], nodes: [{ id: 'app', x: 160, y: 100, kind: 'vm', label: 'vm-app01', sub: '10.10.2.4' }, { id: 'db', x: 480, y: 100, kind: 'vm', label: 'vm-db01', sub: '10.10.2.30 · PostgreSQL' }, { id: 'disk', x: 620, y: 100, kind: 'disk', label: 'vm-db01-data' }], edges: [['app', 'db', 'TCP 5432 ✘'], ['db', 'disk', '', 'dashed']] },
  causes: [
    { id: 'fstab', text: 'מערכת ההפעלה נתקעה במצב emergency בגלל שורה ב-/etc/fstab שמפנה לדיסק שנותק.' },
    { id: 'lock', text: 'נעילת ReadOnly על RG-APP חוסמת את הפעלת המכונה.' },
    { id: 'quota', text: 'אין מכסת vCPU פנויה להפעלת המכונה מחדש.' },
    { id: 'nsg', text: 'NSG חוסם את פורט 5432 מ-vm-app01.' },
    { id: 'postgres', text: 'שירות PostgreSQL לא הוגדר לעלות אוטומטית אחרי אתחול.' },
  ],
  tools: [
    { id: 'iv', label: 'מצב המכונה וה-VM Agent', cmd: () => 'az vm get-instance-view -g RG-APP -n vm-db01 --query "{power:instanceView.statuses[1].displayStatus, agent:instanceView.vmAgent.statuses[0].displayStatus}"', tags: ['vm-instance'] },
    { id: 'boot', label: 'Boot diagnostics: יומן ה-Serial', cmd: () => 'az vm boot-diagnostics get-boot-log -g RG-APP -n vm-db01', tags: ['boot-log'] },
    { id: 'act', label: 'Activity Log: מה נעשה ב-RG-APP הלילה', cmd: () => ACT('RG-APP'), tags: ['activity-log'] },
    { id: 'lock', label: 'נעילות ב-RG-APP', cmd: () => 'az lock list -g RG-APP -o table', tags: ['lock-list'] },
    { id: 'rc', label: 'Run Command: מצב PostgreSQL בתוך המכונה', cmd: () => RUN('RG-APP', 'vm-db01', 'systemctl status postgresql'), tags: ['run-command'], mayFail: true },
    { id: 'conn', label: 'Network Watcher: vm-app01 → 10.10.2.30:5432', cmd: () => 'az network watcher test-connectivity -g RG-APP --source-resource vm-app01 --dest-address 10.10.2.30 --dest-port 5432 --query "{status:connectionStatus, issues:hops[-1].issues}"', tags: ['test-connectivity'] },
  ],
  fixes: [
    { id: 'serial', label: 'Serial Console: הוספת nofail לשורת /datadrive ב-/etc/fstab ואתחול', apply(st) {
      const vm = AZ.find(st, T.vm, 'vm-db01');
      if (vm.power !== 'running') return { ok: false, lines: [`Serial console is not available: the VM is ${AZ.powerText(vm)}.`] };
      if (!vm.guest.fstabBad) return { ok: true, lines: ['vm-db01 login: (המערכת עלתה כרגיל, אין מה לתקן ב-fstab)'] };
      vm.guest.fstabFixed = true; const r = AZ.guestAction(st, vm, 'fstab', null, { via: 'serial-console' });
      return { ok: r.ok, lines: ['Give root password for maintenance', '(or press Control-D to continue): ********', 'root@vm-db01:~# grep datadrive /etc/fstab', 'UUID=7f3d1c6e-2b9a-4e1f-9c3d-5a8b2e4f6d01  /datadrive  ext4  defaults  0 2', "root@vm-db01:~# sed -i 's/defaults  0 2/defaults,nofail  0 2/' /etc/fstab", 'root@vm-db01:~# systemctl reboot', '[  OK  ] Reached target Local File Systems.', '[  OK  ] Started PostgreSQL RDBMS.', '[  OK  ] Started Azure Linux Agent.', 'vm-db01 login:'] };
    } },
    { id: 'restart', label: 'Restart למכונה', cmd: () => 'az vm restart -g RG-APP -n vm-db01' },
    { id: 'rmfreeze', label: 'הסרת נעילת ההקפאה freeze-q4-audit', cmd: () => 'az lock delete -n freeze-q4-audit -g RG-APP' },
    { id: 'start', label: 'הפעלת vm-db01', cmd: () => 'az vm start -g RG-APP -n vm-db01' },
    { id: 'rmall', label: 'הסרת כל הנעילות מ-RG-APP', cmd: () => 'az lock delete -n freeze-q4-audit -g RG-APP; az lock delete -n prod-nodelete -g RG-APP' },
    { id: 'nsg', label: 'פתיחת 5432 מכל מקור ב-nsg-app', cmd: () => 'az network nsg rule create -g RG-NETWORK --nsg-name nsg-app -n Allow-5432-Any --priority 300 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes "*" --destination-port-ranges 5432' },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP', 'westeurope', { CostCenter: 'RD-2040' });
    const nsg = AZ.mkNsg(st, 'RG-NETWORK', 'nsg-app', [['Allow-SSH-Office', 110, 'Inbound', 'Allow', 'Tcp', AZ.OFFICE_IP + '/32', '22', '*']]);
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24', nsg }]);
    AZ.mkVm(st, 'RG-APP', 'vm-app01', { subnet: AZ.subnetId(vnet, 'snet-app'), ip: '10.10.2.4', size: 'Standard_D2s_v5' });
    const db = AZ.mkVm(st, 'RG-APP', 'vm-db01', { subnet: AZ.subnetId(vnet, 'snet-app'), ip: '10.10.2.30', size: 'Standard_E4s_v5', guest: { listen: { 22: 'sshd', 5432: 'postgres' }, services: { sshd: 'running', walinuxagent: 'running', postgresql: 'running' }, fstabBad: v.id === 'a' }, power: v.id === 'b' ? 'deallocated' : 'running' });
    AZ.put(st, T.disk, 'RG-APP', 'vm-db01-data', { diskSizeGB: 512, sku: { name: 'Premium_LRS', tier: 'Premium' }, diskState: 'Unattached', osType: null });
    AZ.addLock(st, 'prod-nodelete', 'CanNotDelete', rgId(st, 'RG-APP'), 'Production RG. Standard NET-07/OPS-02.', { createdOn: st.start - 400 * 864e5, createdBy: UPN('noa') });
    if (v.id === 'a') AZ.history(st, [[60 * 7, 'Microsoft.Compute/virtualMachines/write', 'Create or Update Virtual Machine', db.id, UPN('omer')], [60 * 7 - 5, 'Microsoft.Compute/virtualMachines/restart/action', 'Restart Virtual Machine', db.id, UPN('omer')], [60 * 5, 'Microsoft.Compute/virtualMachines/restart/action', 'Restart Virtual Machine', db.id, UPN('avi')]]);
    else {
      AZ.history(st, [[60 * 26, 'Microsoft.Authorization/locks/write', 'Create management lock', rgId(st, 'RG-APP'), UPN('noa')], [60 * 7, 'Microsoft.Compute/virtualMachines/deallocate/action', 'Deallocate Virtual Machine', db.id, UPN('omer')]]);
      at(st, 60 * 26, () => AZ.addLock(st, 'freeze-q4-audit', 'ReadOnly', rgId(st, 'RG-APP'), 'Q4 audit change freeze until 2026-10-24 23:59. Noa M.', { createdOn: st.clock, createdBy: UPN('noa') }));
      at(st, 60 * 6, () => AZ.vmPower(st, db, 'start', { caller: AZ.principal(st, 'omer').id, via: 'build' }));
      at(st, 60 * 4 + 50, () => AZ.vmPower(st, db, 'start', { caller: AZ.principal(st, 'avi').id, via: 'build' }));
    }
  },
  works: st => { const db = AZ.find(st, T.vm, 'vm-db01'); return db.power === 'running' && AZ.agentReady(db) && c1Db(st).ok; },
  verify(st) { const r = c1Db(st); const db = AZ.find(st, T.vm, 'vm-db01'); const lines = [`vm-db01: ${AZ.powerText(db)}, VM Agent: ${AZ.agentReady(db) ? 'Ready' : 'Not Ready'}`, `vm-app01 → 10.10.2.30:5432: ${r.status}${r.ok ? '' : ' — ' + r.reasonHe}`]; return this.works(st) ? L.ok('האפליקציה מתחברת ל-PostgreSQL ב-vm-db01.', lines) : L.bad('vm-db01 עדיין לא זמין.', lines); },
  cliVerify: ev => ev.how === 'test-connectivity' && ev.dst && ev.dst.ip === '10.10.2.30' && ev.port === 5432,
  relevant: () => ['vm-db01', 'rg-app', 'freeze-q4-audit'],
  risks: [
    { id: 'removed-nodelete', penalty: 10, final: true, label: 'הסרתם את נעילת prod-nodelete. לפי התקן, על RG ייצור חייבת להישאר נעילת CanNotDelete.', test: st => !st.locks.some(l => l.name === 'prod-nodelete') && !st.locks.some(l => /resourceGroups\/RG-APP$/i.test(l.scope) && l.level === 'CanNotDelete') },
    { id: 'pg-open', penalty: 15, label: 'פתחתם את PostgreSQL לכל מקור.', test: (st, init) => L.openTo(st, init, 5432) },
  ],
  hint1: 'קודם כל: האם המכונה בכלל פועלת, והאם מערכת ההפעלה עלתה? Instance View מראה את מצב ה-VM Agent.',
  variants: [
    { id: 'a', cause: 'fstab', key: ['boot-log'], hints: ['המכונה פועלת אבל ה-VM Agent במצב Not Ready ו-Run Command נכשל. מה רואים במסוף ה-Serial?', 'ביומן ה-Serial: Dependency failed for /datadrive ו-You are in emergency mode. הדיסק נותק בתחזוקה, ושורת fstab בלי nofail עוצרת את האתחול. מתקנים דרך Serial Console.'], solution: ['serial'], risky: ['nsg'],
      explain: { cause: 'בתחזוקה ניתק עומר את דיסק הנתונים vm-db01-data. ב-/etc/fstab נשארה שורה ל-/datadrive בלי האפשרות nofail. באתחול systemd מחכה לדיסק, נכשל, ומכניס את המערכת ל-emergency mode: אין רשת שירותים, אין SSH, ו-VM Agent לא מדווח.', why: 'כשמערכת ההפעלה לא עלתה, כלים שעובדים דרך הסוכן (Run Command, הרחבות) לא זמינים. Boot diagnostics ו-Serial Console עובדים ברמת ה-Hypervisor, ולכן הם הדרך לאבחן ולתקן.', fix: ['Serial Console → כניסה כ-root → הוספת nofail לשורה ב-/etc/fstab (או הערה עליה) → systemctl reboot', 'חלופה: az vm repair create/run/restore (מכונת תיקון שמחברת את דיסק ה-OS)'], prevent: 'כל שורת fstab לדיסק נתונים נכתבת עם nofail. לפני ניתוק דיסק מוודאים שאין לו שורת mount, ותמיד מפעילים Boot diagnostics.', wrong: 'Restart לא עוזר: אותה שורה עוצרת כל אתחול. NSG ו-PostgreSQL לא רלוונטיים כשמערכת ההפעלה לא עלתה.' } },
    { id: 'b', cause: 'lock', key: ['activity-log', 'lock-list'], hints: ['המכונה במצב Deallocated. מה קרה כשניסו להפעיל אותה? חפשו פעולות שנכשלו.', 'ההפעלה נכשלת עם ScopeLocked: נעילת ReadOnly בשם freeze-q4-audit (הקפאת ביקורת שהסתיימה אתמול ב-23:59) חוסמת גם פעולות start. מסירים אותה בלבד, ומשאירים את prod-nodelete.'], solution: ['rmfreeze', 'start'], risky: ['rmall'],
      explain: { cause: 'צוות האבטחה הוסיף ל-RG-APP נעילת ReadOnly בשם freeze-q4-audit להקפאת ביקורת. בתחזוקה עומר שחרר (deallocate) את vm-db01, ומאז כל ניסיון start נכשל עם ScopeLocked. ההקפאה הסתיימה אתמול ב-23:59, אבל אף אחד לא הסיר את הנעילה.', why: 'ReadOnly חוסמת כל פעולת כתיבה, וגם פעולות POST כמו start, restart ו-listKeys. היא חלה על כולם, כולל Owner. נעילת CanNotDelete לא חוסמת start.', fix: ['az lock delete -n freeze-q4-audit -g RG-APP', 'az vm start -g RG-APP -n vm-db01', 'Remove-AzResourceLock -LockName freeze-q4-audit -ResourceGroupName RG-APP -Force; Start-AzVM -ResourceGroupName RG-APP -Name vm-db01'], prevent: 'מוסיפים לנעילות הקפאה תאריך סיום בהערה וגם תזכורת להסרה. לא מסירים את prod-nodelete: היא התקן הקבוע.', wrong: 'השגיאה היא ScopeLocked ולא OperationNotAllowed (מכסה). NSG לא רלוונטי כשהמכונה כבויה.' } },
  ],
});

/* ---------------------------------------------------------------- C2 ---------------------------------------------------------------- */
function c2Req(st) { return { rg: 'RG-BATCH', name: 'vm-batch03', size: 'Standard_D4s_v5', subnetId: AZ.subnetId(AZ.find(st, T.vnet, 'vnet-spoke-app'), 'snet-batch'), tags: { CostCenter: 'FIN-3100' }, os: 'Linux' }; }
AZ.defLab({
  id: 'C2', domain: 'C', level: 1, minutes: 10,
  title: 'אי אפשר להקים את מכונת העיבוד לסוף החודש',
  skills: ['Create and configure virtual machines', 'Manage VM sizes', 'Monitor resource usage and quotas'],
  ticket: { id: 'REQ0019410', from: 'דנה לוי · DevOps', priority: 'P2', opened: 'היום, 10:15', text: 'לסגירת החודש צריך מכונת עיבוד שלישית vm-batch03, באותו גודל כמו vm-batch01 ו-vm-batch02 (Standard_D4s_v5), כדי שהעבודות יתחלקו שווה. היצירה נכשלת. אסור לעצור את שתי המכונות הקיימות, הן באמצע ריצה.', quote: 'Deployment failed: OperationNotAllowed' },
  org: 'עבודות סגירת החודש של Contoso רצות על מכונות מאותו גודל. מכסות (Quota) מנוהלות ברמת המנוי ובכל אזור בנפרד.',
  env: [['Subscription / region', 'Contoso-Prod / westeurope'], ['RG', 'RG-BATCH'], ['קיימות', 'vm-batch01, vm-batch02 (Standard_D4s_v5)'], ['נדרש', 'vm-batch03, Standard_D4s_v5, snet-batch']],
  diagram: { w: 720, h: 190, groups: [{ label: 'westeurope · RG-BATCH', x: 20, y: 20, w: 680, h: 150, kind: 'rg' }], nodes: [{ id: 'b1', x: 150, y: 100, kind: 'vm', label: 'vm-batch01', sub: 'D4s_v5' }, { id: 'b2', x: 330, y: 100, kind: 'vm', label: 'vm-batch02', sub: 'D4s_v5' }, { id: 'b3', x: 530, y: 100, kind: 'vm', label: 'vm-batch03', sub: 'D4s_v5 ?', dashed: true }], edges: [] },
  causes: [
    { id: 'family', text: 'מכסת ה-vCPU של משפחת DSv5 באזור מוצתה, למרות שבמכסה הכוללת יש מקום.' },
    { id: 'total', text: 'המכסה הכוללת של vCPU באזור (Total Regional vCPUs) מוצתה, למרות שבמשפחת DSv5 יש מקום.' },
    { id: 'policy', text: 'Policy של גדלים מותרים חוסמת את Standard_D4s_v5.' },
    { id: 'capacity', text: 'לאזור westeurope אין כרגע קיבולת פיזית לגודל הזה.' },
    { id: 'rbac', text: 'לדנה אין הרשאה ליצור מכונות ב-RG-BATCH.' },
  ],
  tools: [
    { id: 'act', label: 'Activity Log: הפריסה שנכשלה', cmd: () => ACT_FAILED('RG-BATCH'), tags: ['activity-log'] },
    { id: 'usage', label: 'שימוש מול מכסות vCPU ב-westeurope', cmd: () => 'az vm list-usage -l westeurope -o table', tags: ['vm-usage'] },
    { id: 'vms', label: 'כל המכונות באזור והגדלים שלהן', cmd: () => 'az vm list -d --query "[].{name:name, rg:resourceGroup, size:hardwareProfile.vmSize, power:powerState}" -o table', tags: ['vm-list'] },
    { id: 'pol', label: 'Policies על RG-BATCH', cmd: () => 'az policy assignment list -g RG-BATCH --disable-scope-strict-match -o table', tags: ['policy-list'] },
  ],
  fixes: [
    { id: 'qfam', label: 'בקשת הגדלת מכסה: Standard DSv5 Family → 16 vCPU', apply(st) { const r = AZ.quotaIncrease(st, 'westeurope', 'standardDSv5Family', 16, { via: 'portal' }); return { ok: r.ok, lines: ['Support request 2610250042 (Service and subscription limits — Compute-VM cores vCPUs)', 'Region: westeurope · Standard DSv5 Family vCPUs · New limit: 16', 'Status: Approved automatically.'] }; } },
    { id: 'qtotal', label: 'בקשת הגדלת מכסה: Total Regional vCPUs → 30', apply(st) { const r = AZ.quotaIncrease(st, 'westeurope', 'cores', 30, { via: 'portal' }); return { ok: r.ok, lines: ['Support request 2610250043 (Service and subscription limits — Compute-VM cores vCPUs)', 'Region: westeurope · Total Regional vCPUs · New limit: 30', 'Status: Approved automatically.'] }; } },
    { id: 'create', label: 'יצירת vm-batch03 (Standard_D4s_v5)', cmd: st => `az vm create -g RG-BATCH -n vm-batch03 --image Ubuntu2204 --size Standard_D4s_v5 --subnet ${c2Req(st).subnetId} --public-ip-address "" --nsg "" --tags CostCenter=FIN-3100 --generate-ssh-keys` },
    { id: 'stop', label: 'שחרור vm-batch02 כדי לפנות מכסה', cmd: () => 'az vm deallocate -g RG-BATCH -n vm-batch02' },
    { id: 'small', label: 'יצירת vm-batch03 בגודל קטן יותר (Standard_D2s_v5)', cmd: st => `az vm create -g RG-BATCH -n vm-batch03 --image Ubuntu2204 --size Standard_D2s_v5 --subnet ${c2Req(st).subnetId} --public-ip-address "" --nsg "" --tags CostCenter=FIN-3100 --generate-ssh-keys` },
  ],
  build(st, v, u) {
    AZ.ensureRg(st, 'RG-NETWORK'); AZ.ensureRg(st, 'RG-BATCH', 'westeurope', { CostCenter: 'FIN-3100' }); AZ.ensureRg(st, 'RG-APP');
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24' }, { name: 'snet-batch', prefix: '10.10.6.0/24' }]);
    const sb = AZ.subnetId(vnet, 'snet-batch'), sa = AZ.subnetId(vnet, 'snet-app');
    AZ.mkVm(st, 'RG-BATCH', 'vm-batch01', { subnet: sb, ip: '10.10.6.4', size: 'Standard_D4s_v5', tags: { CostCenter: 'FIN-3100' } });
    AZ.mkVm(st, 'RG-BATCH', 'vm-batch02', { subnet: sb, ip: '10.10.6.5', size: 'Standard_D4s_v5', tags: { CostCenter: 'FIN-3100' } });
    AZ.mkVm(st, 'RG-APP', 'vm-app01', { subnet: sa, ip: '10.10.2.4', size: 'Standard_B2s' });
    AZ.mkVm(st, 'RG-APP', 'vm-web01', { subnet: sa, ip: '10.10.2.5', size: 'Standard_B2s' });
    if (v.id === 'b') { AZ.quota(st, 'westeurope').standardDSv5Family = 20; AZ.mkVm(st, 'RG-APP', 'vm-sql01', { subnet: sa, ip: '10.10.2.10', size: 'Standard_E4s_v5' }); AZ.mkVm(st, 'RG-APP', 'vm-api01', { subnet: sa, ip: '10.10.2.11', size: 'Standard_F4s_v2' }); }
    AZ.assign(st, 'dana', 'Virtual Machine Contributor', rgId(st, 'RG-BATCH')); AZ.assign(st, 'dana', 'Network Contributor', sb);
    at(st, 30, () => AZ.vmCreate(st, c2Req(st), { caller: u.dana.id, via: 'build' }));
  },
  works: st => { const vm = AZ.find(st, T.vm, 'vm-batch03', 'RG-BATCH'); return !!vm && vm.power === 'running'; },
  root: st => { const vm = AZ.find(st, T.vm, 'vm-batch03', 'RG-BATCH'); return !!vm && vm.hardwareProfile.vmSize === 'Standard_D4s_v5'; },
  verify(st) { const vm = AZ.find(st, T.vm, 'vm-batch03', 'RG-BATCH'); const u = AZ.usageList(st, 'westeurope').filter(r => ['cores', 'standardDSv5Family'].includes(r.key)).map(r => `${r.name}: ${r.cur} / ${r.lim}`); if (!vm) return L.bad('vm-batch03 לא קיימת.', u); const lines = [`vm-batch03: ${AZ.powerText(vm)}, ${vm.hardwareProfile.vmSize}`].concat(u); return vm.hardwareProfile.vmSize === 'Standard_D4s_v5' ? L.ok('vm-batch03 פועלת בגודל הנדרש.', lines) : L.bad('vm-batch03 קיימת, אבל לא בגודל שהעבודות צריכות.', lines); },
  relevant: () => ['vm-batch03', 'usages', 'rg-batch'],
  risks: [stoppedProd],
  hint1: 'הודעת OperationNotAllowed בפריסת מכונה מפרטת איזו מכסה בדיוק חרגה, מה המגבלה ומה השימוש הנוכחי.',
  variants: [
    { id: 'a', cause: 'family', key: ['vm-usage', 'activity-log'], hints: ['באיזו מכסה ההודעה מדברת: Total Regional או משפחה מסוימת?', 'standardDSv5Family: מגבלה 10, בשימוש 8, נדרשים עוד 4. המכסה הכוללת (20) לא בעיה. מגישים בקשה להגדלת מכסת המשפחה.'], solution: ['qfam', 'create'], risky: ['stop', 'create'],
      explain: { cause: 'במנוי מוגדרות שתי שכבות מכסה לכל אזור: מכסה לכל משפחת גדלים ומכסה כוללת. vm-batch01 ו-vm-batch02 כבר צורכות 8 מתוך 10 vCPU של משפחת DSv5, ו-vm-batch03 צריכה עוד 4.', why: 'כל יצירה או הפעלה של מכונה בודקת את שתי המכסות. ההודעה מציינת את המכסה שחרגה (standardDSv5Family) ואת המספרים. מכונות במצב Deallocated לא נספרות.', fix: ['Portal → Subscriptions → Usage + quotas → Standard DSv5 Family vCPUs → New quota request (16)', 'az quota update … (הרחבת quota של Azure CLI)', 'az vm create -g RG-BATCH -n vm-batch03 --size Standard_D4s_v5 …'], prevent: 'בודקים az vm list-usage לפני אירועים צפויים כמו סוף חודש, ומגישים בקשות מכסה מראש. שחרור vm-batch02 "פותר" את המכסה, אבל עוצר עבודה שרצה.', wrong: 'אין כאן Policy או בעיית הרשאות: השגיאה היא OperationNotAllowed עם פרטי מכסה.' } },
    { id: 'b', cause: 'total', key: ['vm-usage', 'activity-log'], hints: ['הפעם בדקו את שתי השורות ב-list-usage: Total Regional vCPUs ו-Standard DSv5 Family.', 'למשפחת DSv5 יש 20 (12 אחרי היצירה), אבל ה-Total Regional vCPUs כבר 20 מתוך 20. צריך להגדיל את המכסה הכוללת, לא את המשפחה.'], solution: ['qtotal', 'create'], risky: ['stop', 'create'],
      explain: { cause: 'מכסת משפחת DSv5 כבר הוגדלה בעבר ל-20, אבל המכסה הכוללת של האזור (Total Regional vCPUs) נשארה 20. כל המכונות יחד, מכל המשפחות, צורכות 18 vCPU, ולכן אין מקום לעוד 4.', why: 'המכסה הכוללת היא תקרה לכל המשפחות יחד. הגדלת מכסת משפחה לא עוזרת כשהתקרה הכוללת מלאה. ההודעה מציינת Total Regional Cores quota.', fix: ['Portal → Usage + quotas → Total Regional vCPUs → New quota request (30)', 'az vm create -g RG-BATCH -n vm-batch03 --size Standard_D4s_v5 …'], prevent: 'כשמגדילים מכסת משפחה, בודקים גם את המכסה הכוללת. מכונות שלא בשימוש עוברות ל-Deallocated כדי לא לתפוס מכסה.', wrong: 'הגדלת מכסת DSv5 לא תעזור. Policy והרשאות לא מוזכרות בשגיאה.' } },
  ],
});

/* ---------------------------------------------------------------- C3 ---------------------------------------------------------------- */
function c3Ext(st) { return AZ.find(st, T.vm, 'vm-web03').extensions.find(e => e.name === 'install-web'); }
function c3Settings(st, blob) { return JSON.stringify({ fileUris: [`https://stcontososcripts.blob.core.windows.net/scripts/${blob}?${st.ext.cseSas}`], commandToExecute: `bash ${blob}` }); }
AZ.defLab({
  id: 'C3', domain: 'C', level: 2, minutes: 15,
  title: 'הרחבת Custom Script נכשלת על שרת חדש',
  skills: ['Configure VM extensions', 'Deploy and manage VMs', 'Configure Azure Storage firewalls and virtual networks'],
  ticket: { id: 'INC0042150', from: 'עומר בן-דוד · תשתיות', priority: 'P3', opened: 'היום, 11:02', text: 'הקמתי את vm-web03 להרחבת חוות האתרים. הפריסה הסתיימה, אבל ההרחבה install-web (Custom Script) נכשלה, ולכן nginx לא מותקן והשרת לא עונה. אותו סקריפט עבד בהקמת vm-web01 לפני כמה חודשים.', quote: 'VMExtensionProvisioningError: VM has reported a failure when processing extension \'install-web\'…' },
  org: 'שרתי ה-Web של Contoso מוגדרים אוטומטית בעזרת Custom Script Extension, שמוריד סקריפט מחשבון האחסון stcontososcripts (עם SAS). החשבון חסום ברמת רשת לכל מה שלא מוגדר במפורש.',
  env: [['VM', 'vm-web03 (RG-APP), snet-web 10.10.1.0/24'], ['הרחבה', 'install-web (Microsoft.Azure.Extensions.CustomScript 2.1)'], ['Storage', 'stcontososcripts (RG-DATA), container: scripts'], ['שרת בדיקה', 'vm-app01 ב-snet-app']],
  diagram: { w: 720, h: 265, groups: [{ label: 'vnet-spoke-app', x: 20, y: 20, w: 360, h: 230, kind: 'vnet' }, { label: 'RG-DATA', x: 450, y: 20, w: 250, h: 230, kind: 'rg' }], nodes: [{ id: 'w3', x: 115, y: 90, kind: 'vm', label: 'vm-web03', sub: 'snet-web' }, { id: 'a1', x: 285, y: 190, kind: 'vm', label: 'vm-app01', sub: 'snet-app' }, { id: 'sa', x: 575, y: 140, kind: 'storage', label: 'stcontososcripts', sub: 'container: scripts' }], edges: [['w3', 'sa', 'download ✘', 'dashed']] },
  causes: [
    { id: 'uri', text: 'ה-fileUris בהגדרת ההרחבה מצביע על קובץ שלא קיים ב-container.' },
    { id: 'network', text: 'ה-firewall של חשבון האחסון לא מתיר את ה-subnet של השרת החדש.' },
    { id: 'agent', text: 'ה-VM Agent בשרת החדש לא פועל.' },
    { id: 'sas', text: 'ה-SAS בכתובת פג תוקף.' },
    { id: 'outbound', text: 'NSG חוסם תעבורה יוצאת ב-443 מה-subnet.' },
  ],
  tools: [
    { id: 'ext', label: 'מצב ההרחבות של vm-web03', cmd: () => 'az vm extension list -g RG-APP --vm-name vm-web03 -o table', tags: ['vm-ext'] },
    { id: 'msg', label: 'הודעת השגיאה המלאה של install-web', cmd: () => 'az vm extension show -g RG-APP --vm-name vm-web03 -n install-web --instance-view --query "instanceView.statuses[0].message" -o tsv', tags: ['vm-ext'] },
    { id: 'settings', label: 'ההגדרות של install-web', cmd: () => 'az vm extension show -g RG-APP --vm-name vm-web03 -n install-web --query settings', tags: ['vm-ext'] },
    { id: 'curl', label: 'הורדת הסקריפט ידנית מתוך vm-web03', cmd: st => RUN('RG-APP', 'vm-web03', `curl -s -o /dev/null -w %{http_code} https://stcontososcripts.blob.core.windows.net/scripts/install-web.sh?${st.ext.cseSas}`), tags: ['guest-curl'] },
    { id: 'listing', label: 'רשימת הקבצים ב-container (מתוך vm-app01, ה-subnet המותר)', cmd: st => RUN('RG-APP', 'vm-app01', `curl -s https://stcontososcripts.blob.core.windows.net/scripts?restype=container&comp=list&${st.ext.cseSas}`), tags: ['guest-curl', 'blob-list'] },
    { id: 'fw', label: 'ה-firewall של stcontososcripts', cmd: () => 'az storage account show -n stcontososcripts --query networkRuleSet', tags: ['sa-show'] },
    { id: 'snet', label: 'Service endpoints על snet-web', cmd: () => 'az network vnet subnet show -g RG-NETWORK --vnet-name vnet-spoke-app -n snet-web --query "{prefix:addressPrefix, serviceEndpoints:serviceEndpoints[].service}"', tags: ['subnet'] },
  ],
  fixes: [
    { id: 'fixuri', label: 'עדכון ההרחבה לקובץ install-nginx.sh והרצה מחדש', cmd: st => `az vm extension set -g RG-APP --vm-name vm-web03 -n install-web --publisher Microsoft.Azure.Extensions --version 2.1 --settings '${c3Settings(st, 'install-nginx.sh')}'` },
    { id: 'rerun', label: 'הרצה מחדש של install-web עם אותן הגדרות', cmd: st => `az vm extension set -g RG-APP --vm-name vm-web03 -n install-web --publisher Microsoft.Azure.Extensions --version 2.1 --settings '${c3Settings(st, 'install-web.sh')}'` },
    { id: 'se', label: 'Service endpoint מסוג Microsoft.Storage על snet-web', cmd: () => 'az network vnet subnet update -g RG-NETWORK --vnet-name vnet-spoke-app -n snet-web --service-endpoints Microsoft.Storage' },
    { id: 'rule', label: 'הוספת snet-web ל-firewall של stcontososcripts', cmd: st => `az storage account network-rule add -g RG-DATA -n stcontososcripts --subnet ${AZ.subnetId(AZ.find(st, T.vnet, 'vnet-spoke-app'), 'snet-web')}` },
    { id: 'open', label: 'פתיחת stcontososcripts לכל הרשתות', cmd: () => 'az storage account update -g RG-DATA -n stcontososcripts --default-action Allow' },
    { id: 'restart', label: 'Restart ל-vm-web03', cmd: () => 'az vm restart -g RG-APP -n vm-web03' },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP'); AZ.ensureRg(st, 'RG-DATA');
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-web', prefix: '10.10.1.0/24', se: v.id === 'a' ? ['Microsoft.Storage'] : [] }, { name: 'snet-app', prefix: '10.10.2.0/24', se: ['Microsoft.Storage'] }]);
    const rules = v.id === 'a' ? [AZ.subnetId(vnet, 'snet-app'), AZ.subnetId(vnet, 'snet-web')] : [AZ.subnetId(vnet, 'snet-app')];
    const sa = AZ.mkStorage(st, 'RG-DATA', 'stcontososcripts', { defaultAction: 'Deny', vnetRules: rules, containers: [{ name: 'scripts', blobs: v.id === 'a' ? [{ name: 'install-nginx.sh', size: 2210, type: 'text/x-sh', age: 9 }, { name: 'harden-ssh.sh', size: 1302, type: 'text/x-sh' }] : [{ name: 'install-web.sh', size: 2210, type: 'text/x-sh' }, { name: 'harden-ssh.sh', size: 1302, type: 'text/x-sh' }] }] });
    st.ext.cseSas = AZ.makeSas(st, sa, { permissions: 'r', expiry: '2027-06-30T00:00Z' });
    AZ.mkVm(st, 'RG-APP', 'vm-app01', { subnet: AZ.subnetId(vnet, 'snet-app'), ip: '10.10.2.4', size: 'Standard_B2s' });
    const w1 = AZ.mkVm(st, 'RG-APP', 'vm-web01', { subnet: AZ.subnetId(vnet, 'snet-web'), ip: '10.10.1.4', size: 'Standard_B2s', ageDays: 160, guest: { listen: { 22: 'sshd', 80: 'nginx' }, services: { sshd: 'running', walinuxagent: 'running', nginx: 'running' } } });
    w1.extensions.push(AZ.ext('install-web', 'CustomScript', 'Microsoft.Azure.Extensions', '2.1', JSON.parse(c3Settings(st, 'install-web.sh'))));
    const w3 = AZ.mkVm(st, 'RG-APP', 'vm-web03', { subnet: AZ.subnetId(vnet, 'snet-web'), ip: '10.10.1.6', size: 'Standard_B2s', ageDays: 0, guest: { listen: { 22: 'sshd' }, services: { sshd: 'running', walinuxagent: 'running' }, onCse: { listen: { 80: 'nginx' }, services: { nginx: 'running' }, http: { 80: { paths: { '/': 200, '/health': 200 } } } } } });
    w3.extensions.push(AZ.ext('install-web', 'CustomScript', 'Microsoft.Azure.Extensions', '2.1', JSON.parse(c3Settings(st, 'install-web.sh'))));
    AZ.refreshExtensions(st, w3);
    if (v.id === 'a') AZ.history(st, [[60 * 24 * 9, 'Microsoft.Storage/storageAccounts/blobServices/containers/write', 'Put blob container', sa.id, UPN('dana')]]);
    AZ.history(st, [[50, 'Microsoft.Compute/virtualMachines/write', 'Create or Update Virtual Machine', w3.id, UPN('omer')], [48, 'Microsoft.Compute/virtualMachines/extensions/write', 'Create or Update Virtual Machine Extension', w3.id + '/extensions/install-web', UPN('omer'), 'Failed', 'Conflict', JSON.stringify({ error: { code: 'VMExtensionProvisioningError', message: c3Ext(st).status.message } })]]);
  },
  works: st => { const e = c3Ext(st); const vm = AZ.find(st, T.vm, 'vm-web03'); return !!e && e.provisioningState === 'Succeeded' && !!vm.guest.listen[80]; },
  verify(st) { const e = c3Ext(st); const vm = AZ.find(st, T.vm, 'vm-web03'); const lines = [`install-web: ${e ? e.provisioningState : 'missing'}`, `curl http://localhost/ on vm-web03 → ${vm.guest.listen[80] ? '200 OK (nginx)' : 'Connection refused'}`]; if (e && e.provisioningState !== 'Succeeded' && e.status) lines.push(String(e.status.message).slice(0, 300)); return this.works(st) ? L.ok('ההרחבה הסתיימה בהצלחה ו-nginx עונה ב-vm-web03.', lines) : L.bad('vm-web03 עדיין לא מוגדר.', lines); },
  relevant: () => ['vm-web03', 'stcontososcripts', 'snet-web'],
  risks: [{ id: 'scripts-open', penalty: 15, label: 'פתחתם את חשבון הסקריפטים לכל הרשתות. מי שמשיג את ה-SAS יכול להוריד ממנו מכל מקום.', test: (st, init) => AZ.find(init, T.sa, 'stcontososcripts').networkRuleSet.defaultAction === 'Deny' && AZ.find(st, T.sa, 'stcontososcripts').networkRuleSet.defaultAction === 'Allow' }],
  ignoreRisks: ['storage-open'],
  hint1: 'ההרחבה רצה בתוך המכונה ומורידה את הקובץ משם. הודעת השגיאה המלאה של ההרחבה אומרת באיזה שלב ההורדה נכשלה ובאיזה קוד HTTP.',
  variants: [
    { id: 'a', cause: 'uri', key: ['vm-ext', 'blob-list'], hints: ['קוד ה-HTTP בהודעה הוא 404. מה זה אומר על הקובץ? איזה קובץ ההרחבה מבקשת?', 'ב-container יש install-nginx.sh ואין install-web.sh. הקובץ שונה בשם לפני 9 ימים. מעדכנים את fileUris ו-commandToExecute.'], solution: ['fixuri'],
      explain: { cause: 'לפני 9 ימים צוות ה-DevOps שינה את שם הסקריפט ב-container ל-install-nginx.sh. ההרחבה של vm-web03 עדיין מבקשת install-web.sh, והשרת מחזיר 404 (expected=200).', why: 'Custom Script Extension מוריד כל קובץ ב-fileUris לפני ההרצה. אם ההורדה נכשלת, ההרחבה נכשלת עם הקוד שהתקבל. 404 אומר שהגענו לחשבון והמבחן עבר, אבל הקובץ לא קיים.', fix: ['az vm extension set -g RG-APP --vm-name vm-web03 -n install-web --publisher Microsoft.Azure.Extensions --version 2.1 --settings \'{"fileUris":[".../install-nginx.sh?<sas>"],"commandToExecute":"bash install-nginx.sh"}\''], prevent: 'מחזיקים את הסקריפטים בגרסאות קבועות (או ב-Azure Compute Gallery/VM Applications) ולא משנים שם לקובץ שתבניות מפנות אליו.', wrong: 'הרשת תקינה: אחרת הקוד היה 403 או timeout. ה-SAS בתוקף עד 2027.' } },
    { id: 'b', cause: 'network', key: ['vm-ext', 'sa-show'], hints: ['קוד ה-HTTP הוא 403. מה מחזיר 403 לפני בדיקת ה-SAS? השוו בין vm-web03 ל-vm-app01.', 'החשבון מתיר רק את snet-app. ל-snet-web אין Service Endpoint, ולכן vm-web03 מגיע מכתובת ציבורית שחסומה. מוסיפים Service Endpoint וכלל רשת, ומריצים את ההרחבה מחדש.'], solution: ['se', 'rule', 'rerun'], risky: ['open'],
      explain: { cause: 'אחרי ש-vm-web01 הוקמה, צוות האבטחה הגביל את stcontososcripts ל-snet-app בלבד. vm-web03 יושבת ב-snet-web, בלי Service Endpoint, ולכן ההורדה יוצאת מכתובת ציבורית ונחסמת ב-firewall עם 403 (AuthorizationFailure).', why: 'ה-firewall של החשבון נבדק לפני ה-SAS. גם SAS תקין לא עוזר כשהמקור לא מותר. אחרי תיקון הרשת צריך להריץ את ההרחבה שוב: ההרחבה לא מנסה מחדש לבד.', fix: ['az network vnet subnet update -g RG-NETWORK --vnet-name vnet-spoke-app -n snet-web --service-endpoints Microsoft.Storage', 'az storage account network-rule add -g RG-DATA -n stcontososcripts --subnet <snet-web ID>', 'az vm extension set … (הרצה מחדש של install-web)'], prevent: 'כשמגבילים חשבון אחסון, בודקים מי מוריד ממנו: תבניות, הרחבות ועבודות אוטומטיות. Restart למכונה לא מריץ את ההרחבה מחדש ולא משנה את הרשת.', wrong: 'ה-VM Agent פועל (ההרחבה דיווחה שגיאה), וה-NSG מתיר יציאה ל-443.' } },
  ],
});

/* ---------------------------------------------------------------- C4 ---------------------------------------------------------------- */
const KVREF = s => `@Microsoft.KeyVault(SecretUri=https://kv-contoso-prod.vault.azure.net/secrets/${s}/)`;
AZ.defLab({
  id: 'C4', domain: 'C', level: 3, minutes: 18,
  title: 'האתר מחזיר 500 אחרי החלפת Slots',
  skills: ['Configure deployment slots', 'Configure App Service settings', 'Configure managed identities', 'Manage Key Vault access (RBAC)'],
  ticket: { id: 'INC0042168', from: 'מוקד התמיכה · לקוחות', priority: 'P1', opened: 'היום, 09:31', text: 'מאז 09:20 ה-API של ההזמנות (app-orders) מחזיר HTTP 500 ללקוחות. ב-09:15 צוות הפיתוח ביצע Swap של slot ה-staging לייצור (גרסה עם פיצ\'ר תשלומים חדש). הגרסה החדשה חייבת להישאר באוויר, יש השקה היום.', quote: 'GET https://app-orders.azurewebsites.net/api/orders → 500 Internal Server Error' },
  org: 'אפליקציות ה-Web של Contoso רצות ב-App Service (Linux, Node.js) עם Deployment slots. סודות נשמרים ב-Key Vault ונטענים כ-Key Vault references דרך Managed Identity, בלי סודות בהגדרות.',
  env: [['App Service', 'app-orders (RG-WEB), slots: production, staging'], ['Key Vault', 'kv-contoso-prod (RG-WEB)'], ['זהות', 'System-assigned managed identity של app-orders'], ['כתובת', 'https://app-orders.azurewebsites.net/api/orders']],
  diagram: { w: 720, h: 295, groups: [{ label: 'RG-WEB', x: 160, y: 20, w: 540, h: 260, kind: 'rg' }], nodes: [{ id: 'cust', x: 70, y: 95, kind: 'internet', label: 'לקוחות' }, { id: 'prod', x: 300, y: 95, kind: 'app', label: 'app-orders', sub: 'production' }, { id: 'stg', x: 300, y: 225, kind: 'app', label: 'staging', sub: 'slot' }, { id: 'kv', x: 570, y: 95, kind: 'kv', label: 'kv-contoso-prod' }], edges: [['cust', 'prod', 'HTTPS 500'], ['prod', 'kv', 'KV reference'], ['stg', 'prod', 'swap 09:15', 'dashed']] },
  causes: [
    { id: 'sticky', text: 'הגדרה שהגרסה החדשה דורשת הוגדרה ב-staging כ-slot setting, ולכן נשארה שם אחרי ה-Swap.' },
    { id: 'kvrbac', text: 'ל-Managed Identity של האפליקציה אין הרשאה לקרוא סודות מה-Key Vault.' },
    { id: 'runtime', text: 'גרסת ה-runtime (Node) בייצור לא תואמת לגרסה החדשה.' },
    { id: 'stopped', text: 'האפליקציה נעצרה במהלך ה-Swap.' },
    { id: 'plan', text: 'ה-App Service plan הגיע למגבלת הזיכרון.' },
  ],
  tools: [
    { id: 'logs', label: 'לוג האפליקציה (log stream)', cmd: () => 'az webapp log tail -g RG-WEB -n app-orders', tags: ['webapp-logs'] },
    { id: 'prod', label: 'App settings בייצור', cmd: () => 'az webapp config appsettings list -g RG-WEB -n app-orders -o table', tags: ['webapp-settings'] },
    { id: 'stg', label: 'App settings ב-staging', cmd: () => 'az webapp config appsettings list -g RG-WEB -n app-orders --slot staging -o table', tags: ['webapp-settings'] },
    { id: 'kvref', label: 'מצב ה-Key Vault references (מסך Environment variables בפורטל)', view: st => { const app = AZ.find(st, T.app, 'app-orders'); return ['Name                    Source      Status'].concat(app.appSettings.map(s => { const r = AZ.kvRefStatus(st, app, s); return `${s.name.padEnd(24)}${(r ? 'Key vault' : 'App').padEnd(12)}${r ? ({ Resolved: 'Resolved', AccessToKeyVaultDenied: 'Access to Key Vault denied (403)', MSINotEnabled: 'Managed identity not enabled', SecretNotFound: 'Secret not found', VaultNotFound: 'Key vault not found' })[r.status] : '-'}`; })); }, tags: ['kv-ref'] },
    { id: 'ident', label: 'הזהות של app-orders', cmd: () => 'az webapp identity show -g RG-WEB -n app-orders', tags: ['webapp-identity'] },
    { id: 'ra', label: 'ההרשאות של הזהות של app-orders', cmd: st => `az role assignment list --assignee ${AZ.principal(st, AZ.find(st, T.app, 'app-orders').identity.principalId).appId} --all -o table`, tags: ['ra-list'] },
    { id: 'kv', label: 'מודל ההרשאות של kv-contoso-prod', cmd: () => 'az keyvault show -n kv-contoso-prod --query "{rbac:properties.enableRbacAuthorization, softDelete:properties.enableSoftDelete}"', tags: ['kv'] },
    { id: 'act', label: 'Activity Log: שינויים ב-RG-WEB', cmd: () => ACT('RG-WEB'), tags: ['activity-log'] },
  ],
  fixes: [
    { id: 'addsetting', label: 'הוספת ORDERS_API_KEY לייצור כ-Key Vault reference (slot setting)', cmd: () => `az webapp config appsettings set -g RG-WEB -n app-orders --slot-settings 'ORDERS_API_KEY=${KVREF('OrdersApiKey')}'` },
    { id: 'plain', label: 'הוספת ORDERS_API_KEY עם ערך המפתח עצמו', cmd: () => "az webapp config appsettings set -g RG-WEB -n app-orders --settings 'ORDERS_API_KEY=ok_live_7f3kQ29xW1'" },
    { id: 'kvrole', label: 'Key Vault Secrets User לזהות של app-orders על ה-vault', cmd: st => `az role assignment create --assignee-object-id ${AZ.find(st, T.app, 'app-orders').identity.principalId} --assignee-principal-type ServicePrincipal --role "Key Vault Secrets User" --scope ${AZ.find(st, T.kv, 'kv-contoso-prod').id}` },
    { id: 'kvadmin', label: 'Key Vault Administrator לזהות של app-orders', cmd: st => `az role assignment create --assignee-object-id ${AZ.find(st, T.app, 'app-orders').identity.principalId} --assignee-principal-type ServicePrincipal --role "Key Vault Administrator" --scope ${AZ.find(st, T.kv, 'kv-contoso-prod').id}` },
    { id: 'restart', label: 'Restart לאפליקציה', cmd: () => 'az webapp restart -g RG-WEB -n app-orders' },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-WEB', 'westeurope', { CostCenter: 'RD-2040' });
    const kv = AZ.mkKv(st, 'RG-WEB', 'kv-contoso-prod', ['SqlConnectionString', 'OrdersApiKey', 'PaymentsApiKey']);
    const app = AZ.mkApp(st, 'RG-WEB', 'app-orders', { identity: true, requires: ['SQL_CONNECTION', 'ORDERS_API_KEY'], settings: [{ name: 'SQL_CONNECTION', value: KVREF('SqlConnectionString') }, { name: 'WEBSITE_NODE_DEFAULT_VERSION', value: '~20' }].concat(v.id === 'b' ? [{ name: 'ORDERS_API_KEY', value: KVREF('OrdersApiKey'), slotSetting: true }] : []), slots: [{ name: 'staging', settings: [{ name: 'SQL_CONNECTION', value: KVREF('SqlConnectionString') }].concat(v.id === 'a' ? [{ name: 'ORDERS_API_KEY', value: KVREF('OrdersApiKey'), slotSetting: true }] : [{ name: 'ORDERS_API_KEY', value: KVREF('OrdersApiKey'), slotSetting: true }]) }] });
    if (v.id === 'a') AZ.assign(st, app.identity.principalId, 'Key Vault Secrets User', kv.id, { createdOn: st.start - 200 * 864e5 });
    AZ.assign(st, 'dana', 'Website Contributor', rgId(st, 'RG-WEB'));
    if (v.id === 'b') AZ.history(st, [[60 * 11, 'Microsoft.KeyVault/vaults/write', 'Update Key Vault', kv.id, UPN('noa')]]);
    AZ.history(st, [[60 * 26, 'Microsoft.Web/sites/slots/config/write', 'Update web app slot config', app.id + '/slots/staging', UPN('dana')], [45, 'Microsoft.Web/sites/slots/slotsswap/action', 'Swap Web App Slots', app.id + '/slots/staging', UPN('dana')]]);
  },
  works: st => AZ.appEval(st, AZ.find(st, T.app, 'app-orders')).status === 200,
  verify(st) { const r = AZ.appEval(st, AZ.find(st, T.app, 'app-orders')); AZ.emit(st, { kind: 'verify', how: 'curl-app', app: 'app-orders', ok: r.status === 200 }); return r.status === 200 ? L.ok('GET /api/orders → 200 OK', r.logs.slice(-2)) : L.bad(`GET /api/orders → ${r.status}`, r.logs.slice(-3)); },
  cliVerify: ev => ev.how === 'curl-app' && ev.app === 'app-orders' && /\/api\/orders/.test(ev.path || ''),
  relevant: st => ['app-orders', 'kv-contoso-prod', AZ.find(st, T.app, 'app-orders').identity.principalId],
  risks: [
    { id: 'secret-plain', penalty: 15, label: 'שמרתם סוד כטקסט גלוי ב-App settings. כל מי שיכול לקרוא את הגדרות האפליקציה רואה אותו.', test: st => { const app = AZ.find(st, T.app, 'app-orders'); return app.appSettings.concat(...Object.values(app.slots || {}).map(s => s.appSettings)).some(s => /API_KEY|CONNECTION/.test(s.name) && !/^@Microsoft\.KeyVault/.test(s.value)); } },
    { id: 'kv-broad', penalty: 15, label: 'הזהות של האפליקציה קיבלה תפקיד ניהול על ה-Key Vault. היא צריכה רק לקרוא סודות.', test: (st, init) => { const p = AZ.find(st, T.app, 'app-orders').identity.principalId; return st.ra.some(a => a.principalId === p && ['Key Vault Administrator', 'Key Vault Secrets Officer', 'Owner', 'Contributor', 'Key Vault Contributor'].includes(a.roleDefinitionName) && !init.ra.some(b => b.name === a.name)); } },
  ],
  hint1: 'לוג האפליקציה אומר למה הבקשה נכשלת. משם בודקים את ההגדרה הרלוונטית.',
  variants: [
    { id: 'a', cause: 'sticky', key: ['webapp-logs', 'webapp-settings'], hints: ['הלוג מתלונן על משתנה סביבה חסר. איפה ההגדרה הזו קיימת: בייצור או ב-staging? מה עמודת SlotSetting?', 'ORDERS_API_KEY קיים רק ב-staging, ומסומן SlotSetting=True. הגדרה "דביקה" נשארת ב-slot שלה בזמן Swap. מוסיפים אותה לייצור כ-Key Vault reference.'], solution: ['addsetting'], risky: ['plain'],
      explain: { cause: 'הגרסה החדשה דורשת ORDERS_API_KEY. צוות הפיתוח הוסיף אותה ל-staging כ-Deployment slot setting. ב-Swap הקוד עבר לייצור, אבל הגדרה דביקה נשארת ב-slot שבו הוגדרה. בייצור אין את ההגדרה, והאפליקציה זורקת Missing required environment variable.', why: 'ב-Swap רק הגדרות שאינן slot settings עוברות עם הקוד. slot setting מתאים לערכים ששונים בין סביבות, אבל אז צריך להגדיר אותו בכל slot.', fix: [`az webapp config appsettings set -g RG-WEB -n app-orders --slot-settings 'ORDERS_API_KEY=${KVREF('OrdersApiKey')}'`], prevent: 'לפני Swap משווים את ההגדרות בין ה-slots (Swap with preview מראה את השינויים). ערך הסוד עצמו לא נכנס להגדרות: רק Key Vault reference.', wrong: 'ה-Key Vault references של SQL_CONNECTION נפתרים (Resolved), האפליקציה פועלת וה-runtime זהה.' } },
    { id: 'b', cause: 'kvrbac', key: ['kv-ref', 'ra-list'], hints: ['הלוג אומר שה-connection string מתחיל ב-"@Microsoft.KeyVault(". מה זה אומר על ה-reference? בדקו את המצב שלו.', 'ה-references במצב Access to Key Vault denied. אתמול בלילה ה-vault עבר למודל RBAC, ולזהות של האפליקציה אין Key Vault Secrets User. ה-Swap הוא צירוף מקרים.'], solution: ['kvrole'], risky: ['kvadmin'],
      explain: { cause: 'אתמול בלילה צוות האבטחה העביר את kv-contoso-prod ממודל Access policies למודל RBAC (enableRbacAuthorization=true). ההרשאה של האפליקציה הייתה Access policy, שלא חלה יותר. מאז אתחול האפליקציה ב-Swap, ה-references לא נפתרים, והאפליקציה מקבלת את הטקסט "@Microsoft.KeyVault(…)" כערך.', why: 'App Service פותר Key Vault references עם ה-Managed Identity של האפליקציה. כשאין הרשאה, הערך נשאר המחרוזת המקורית. ה-Swap אתחל את האפליקציה, ולכן התקלה הופיעה רק עכשיו.', fix: ['az role assignment create --assignee-object-id <principalId> --assignee-principal-type ServicePrincipal --role "Key Vault Secrets User" --scope <kv ID>', 'New-AzRoleAssignment -ObjectId <principalId> -RoleDefinitionName "Key Vault Secrets User" -Scope $kv.ResourceId'], prevent: 'לפני מעבר ל-RBAC ממפים את כל ה-Access policies לתפקידים מקבילים. Key Vault Administrator לאפליקציה הוא הרשאה רחבה מדי: היא יכולה למחוק סודות.', wrong: 'ORDERS_API_KEY קיים בייצור, ושום דבר בגרסה לא קשור. Restart לא מוסיף הרשאה.' } },
  ],
});
})(typeof window !== 'undefined' ? window : globalThis);
