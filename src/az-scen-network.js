/* az-scen-network.js: AZ-104 labs, domain D (virtual networking). */
(function (G) {
'use strict';
const AZ = G.AZ; if (!AZ || !AZ.defLab) return;
const T = AZ.T, L = AZ.L, lc = AZ.lc;
const UPN = a => `${a}@contosolab.onmicrosoft.com`;
const RUN = (rg, vm, script) => `az vm run-command invoke -g ${rg} -n ${vm} --command-id RunShellScript --scripts "${script}" --query "value[0].message" -o tsv`;
const ACT = rg => `az monitor activity-log list -g ${rg} --offset 1d --query "[].{time:eventTimestamp, caller:caller, operation:operationName.value, status:status.value}" -o table`;

/* ---------------------------------------------------------------- D1 ---------------------------------------------------------------- */
const HQ = '198.51.100.77', HQ_OLD = '198.51.100.24', PIP = '20.71.52.18';
const d1Conn = st => AZ.connect(st, { ip: HQ }, { ip: PIP }, 22, 'Tcp');
AZ.defLab({
  id: 'D1', domain: 'D', level: 1, minutes: 12,
  title: 'אין SSH מהמשרד לשרת ה-Web',
  skills: ['Create and configure network security groups (NSGs)', 'Evaluate effective security rules in NSGs', 'Associate public IP addresses', 'Troubleshoot network connectivity'],
  ticket: { id: 'INC0042191', from: 'עומר בן-דוד · צוות תשתיות', priority: 'P2', opened: 'היום, 08:05', text: `מהבוקר אף אחד מהמשרד לא מצליח להתחבר ב-SSH ל-vm-web01 (${PIP}). אתמול זה עבד. האתר עצמו (HTTPS) עובד. צריך גישה כדי לפרוס עדכון אבטחה היום.`, quote: `$ ssh azureuser@${PIP}` },
  org: 'אנשי התשתיות מתחברים לשרתי ה-Web ב-SSH רק מהמשרד הראשי. כל גישת ניהול אחרת חסומה. צוות האבטחה מבצע מדי פעם הקשחה של כללי NSG.',
  env: [['VM', `vm-web01 (RG-APP), 10.10.1.4, Public IP: pip-vm-web01 = ${PIP}`], ['NSG', 'nsg-snet-web על snet-web (RG-NETWORK)'], ['כתובת היציאה של המשרד', `${HQ} (לפי צוות התקשורת)`], ['משתמש', 'azureuser, אימות במפתח']],
  diagram: { w: 740, h: 240, groups: [{ label: 'vnet-spoke-app · snet-web 10.10.1.0/24', x: 290, y: 20, w: 430, h: 205, kind: 'vnet' }], nodes: [{ id: 'hq', x: 80, y: 125, kind: 'office', label: 'משרד ראשי', sub: '198.51.100.77' }, { id: 'nsg', x: 390, y: 125, kind: 'nsg', label: 'nsg-snet-web' }, { id: 'pip', x: 610, y: 62, kind: 'pip', label: 'pip-vm-web01', sub: '20.71.52.18' }, { id: 'vm', x: 610, y: 165, kind: 'vm', label: 'vm-web01', sub: '10.10.1.4' }], edges: [['hq', 'nsg', 'SSH 22'], ['nsg', 'vm', ''], ['pip', 'vm', '', 'dashed']] },
  causes: [
    { id: 'shadow', text: 'כלל Deny חדש ב-NSG של ה-subnet, בעדיפות גבוהה יותר (מספר נמוך יותר), "מסתיר" את כלל ה-SSH של המשרד.' },
    { id: 'ip', text: 'כתובת היציאה של המשרד השתנתה, וכלל ה-SSH עדיין מתיר את הכתובת הקודמת.' },
    { id: 'pip', text: 'הכתובת הציבורית נותקה מכרטיס הרשת של המכונה.' },
    { id: 'port', text: 'שירות ה-SSH במכונה מאזין בפורט אחר מ-22.' },
    { id: 'down', text: 'המכונה כבויה (Deallocated).' },
    { id: 'osfw', text: 'חומת האש של מערכת ההפעלה (ufw) חוסמת את פורט 22.' },
  ],
  tools: [
    { id: 'shot', label: 'צילום מסך מהמשרד: ניסיון ה-SSH', view: st => { const r = d1Conn(st); return [`admin@hq-ws17:~$ ssh azureuser@${PIP}`, r.ok ? 'Welcome to Ubuntu 22.04.4 LTS (GNU/Linux 6.5.0-1025-azure x86_64)' : r.refused ? `ssh: connect to host ${PIP} port 22: Connection refused` : `ssh: connect to host ${PIP} port 22: Connection timed out`]; }, tags: ['symptom'] },
    { id: 'vms', label: 'מצב המכונה והכתובות שלה', cmd: () => 'az vm list -g RG-APP -d -o table', tags: ['vm-list'] },
    { id: 'eff', label: 'הכללים האפקטיביים על ה-NIC של vm-web01', cmd: () => 'az network nic list-effective-nsg -g RG-APP -n vm-web01-nic -o table', tags: ['effective-nsg'] },
    { id: 'flow', label: `IP flow verify: ${HQ} → vm-web01:22`, cmd: () => `az network watcher test-ip-flow -g RG-APP --vm vm-web01 --direction Inbound --protocol TCP --local 10.10.1.4:22 --remote ${HQ}:50022 -o table`, tags: ['ip-flow'] },
    { id: 'pip', label: 'פרטי pip-vm-web01', cmd: () => 'az network public-ip show -g RG-APP -n pip-vm-web01 --query "{ip:ipAddress, attachedTo:ipConfiguration.id}"', tags: ['pip'] },
    { id: 'ss', label: 'Run Command: אילו פורטים מאזינים בתוך המכונה', cmd: () => RUN('RG-APP', 'vm-web01', 'ss -tlnp'), tags: ['guest-ports'] },
    { id: 'act', label: 'Activity Log: שינויים ב-24 השעות האחרונות', cmd: () => 'az monitor activity-log list --offset 1d --query "[?status.value==\'Succeeded\'].{time:eventTimestamp, caller:caller, operation:operationName.value, resource:resourceId}" -o table', tags: ['activity-log'] },
  ],
  fixes: [
    { id: 'reprio', label: 'העברת Allow-SSH-HQ לעדיפות 150 (לפני ה-Deny)', cmd: () => 'az network nsg rule update -g RG-NETWORK --nsg-name nsg-snet-web -n Allow-SSH-HQ --priority 150' },
    { id: 'deldeny', label: 'מחיקת הכלל Deny-Internet-Inbound', cmd: () => 'az network nsg rule delete -g RG-NETWORK --nsg-name nsg-snet-web -n Deny-Internet-Inbound' },
    { id: 'newip', label: `עדכון המקור של Allow-SSH-HQ ל-${HQ}/32`, cmd: () => `az network nsg rule update -g RG-NETWORK --nsg-name nsg-snet-web -n Allow-SSH-HQ --source-address-prefixes ${HQ}/32` },
    { id: 'assoc', label: 'חיבור pip-vm-web01 בחזרה ל-NIC', cmd: () => 'az network nic ip-config update -g RG-APP --nic-name vm-web01-nic -n ipconfig1 --public-ip-address pip-vm-web01' },
    { id: 'sshd22', label: 'Run Command: החזרת sshd לפורט 22', cmd: () => RUN('RG-APP', 'vm-web01', "sed -i 's/^Port 2222/Port 22/' /etc/ssh/sshd_config && systemctl restart ssh") },
    { id: 'anyssh', label: 'כלל חדש: SSH מכל האינטרנט (עדיפות 140)', cmd: () => 'az network nsg rule create -g RG-NETWORK --nsg-name nsg-snet-web -n Allow-SSH-Any --priority 140 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes Internet --destination-port-ranges 22' },
    { id: 'nsg2222', label: 'כלל חדש: פורט 2222 מהמשרד', cmd: () => `az network nsg rule create -g RG-NETWORK --nsg-name nsg-snet-web -n Allow-2222-HQ --priority 160 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes ${HQ}/32 --destination-port-ranges 2222` },
  ],
  build(st, v) {
    st.ext.officeIp = HQ;
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP', 'westeurope', { CostCenter: 'RD-2040' });
    const rules = [['Allow-HTTPS-Internet', 100, 'Inbound', 'Allow', 'Tcp', 'Internet', '443', '*'], ['Allow-SSH-HQ', 300, 'Inbound', 'Allow', 'Tcp', (v.id === 'b' ? HQ_OLD : HQ) + '/32', '22', '*']];
    if (v.id === 'a') rules.push({ name: 'Deny-Internet-Inbound', priority: 200, direction: 'Inbound', access: 'Deny', protocol: '*', src: 'Internet', ports: '*', dst: '*', description: 'SEC-118 hardening' });
    const nsg = AZ.mkNsg(st, 'RG-NETWORK', 'nsg-snet-web', rules);
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-web', prefix: '10.10.1.0/24', nsg }]);
    const vm = AZ.mkVm(st, 'RG-APP', 'vm-web01', { subnet: AZ.subnetId(vnet, 'snet-web'), ip: '10.10.1.4', pip: PIP, pipName: 'pip-vm-web01', size: 'Standard_B2s', guest: { listen: v.id === 'd' ? { 2222: 'sshd', 443: 'nginx' } : { 22: 'sshd', 443: 'nginx' }, services: { sshd: 'running', walinuxagent: 'running', nginx: 'running' }, sshPort: v.id === 'd' ? 2222 : null, journal: { sshd: v.id === 'd' ? ['Oct 25 02:14:09 vm-web01 sshd[812]: Received signal 15; terminating.', 'Oct 25 02:14:09 vm-web01 sshd[1903]: Server listening on 0.0.0.0 port 2222.', 'Oct 25 02:14:09 vm-web01 sshd[1903]: Server listening on :: port 2222.'] : ['Oct 22 09:00:01 vm-web01 sshd[812]: Server listening on 0.0.0.0 port 22.'] } } });
    const nic = AZ.nicOfVm(st, vm); const pip = AZ.pipOfNic(st, nic);
    if (v.id === 'c') { pip.ipConfiguration = null; nic.ipConfigurations[0].publicIPAddress = null; AZ.history(st, [[60 * 6, 'Microsoft.Network/networkInterfaces/write', 'Create or Update Network Interface', nic.id, 'automation-cleanup@contosolab.onmicrosoft.com']]); }
    if (v.id === 'a') AZ.history(st, [[60 * 9, 'Microsoft.Network/networkSecurityGroups/securityRules/write', 'Create or Update Security Rule', nsg.id + '/securityRules/Deny-Internet-Inbound', UPN('noa')]]);
    if (v.id === 'b') AZ.history(st, [[60 * 30, 'Microsoft.Network/networkSecurityGroups/securityRules/write', 'Create or Update Security Rule', nsg.id + '/securityRules/Allow-HTTPS-Internet', UPN('omer')]]);
    AZ.history(st, [[60 * 20, 'Microsoft.Compute/virtualMachines/extensions/write', 'Create or Update Virtual Machine Extension', vm.id + '/extensions/AzureNetworkWatcherExtension', UPN('omer')]]);
  },
  works: st => d1Conn(st).ok,
  verify(st) { const r = d1Conn(st); return r.ok ? L.ok(`ssh azureuser@${PIP} מהמשרד (${HQ}) מתחבר.`, ['Welcome to Ubuntu 22.04.4 LTS (GNU/Linux 6.5.0-1025-azure x86_64)']) : L.bad(`ssh מהמשרד (${HQ}) עדיין נכשל.`, [r.refused ? `ssh: connect to host ${PIP} port 22: Connection refused` : `ssh: connect to host ${PIP} port 22: Connection timed out`, r.reasonHe]); },
  relevant: () => ['nsg-snet-web', 'vm-web01', 'pip-vm-web01'],
  risks: [{ id: 'broad-ssh', penalty: 10, label: 'כלל ה-SSH מתיר עכשיו טווח רחב (יותר מ-/24), ולא את כתובת המשרד בלבד.', test: (st, init) => AZ.find(st, T.nsg, 'nsg-snet-web').securityRules.some(r => r.access === 'Allow' && [].concat(r.destinationPortRange || r.destinationPortRanges).includes('22') && [].concat(r.sourceAddressPrefix || r.sourceAddressPrefixes).some(p => /\/(\d+)$/.test(p) && +/\/(\d+)$/.exec(p)[1] < 24)) }],
  hint1: 'Timeout ו-Connection refused אומרים דברים שונים: timeout הוא סינון בדרך (או שאין למי לענות), refused אומר שהחבילה הגיעה ואף אחד לא מאזין.',
  variants: [
    { id: 'a', cause: 'shadow', key: ['effective-nsg', 'ip-flow'], hints: ['IP flow verify אומר איזה כלל בדיוק מכריע. מה העדיפות שלו לעומת Allow-SSH-HQ?', 'Deny-Internet-Inbound (200) נוסף הלילה ונבדק לפני Allow-SSH-HQ (300). מעבירים את כלל ה-SSH לעדיפות נמוכה מ-200, או מוחקים את ה-Deny (כלל ברירת המחדל DenyAllInBound חוסם ממילא).'], solution: ['reprio'], risky: ['anyssh'],
      explain: { cause: 'צוות האבטחה הוסיף הלילה את Deny-Internet-Inbound בעדיפות 200 ל-nsg-snet-web. NSG בודק כללים מהמספר הנמוך לגבוה, וה-Deny מתאים לכל תעבורה מהאינטרנט, ולכן Allow-SSH-HQ (300) כבר לא נבדק. HTTPS ממשיך לעבוד, כי Allow-HTTPS-Internet בעדיפות 100.', why: 'הכלל הראשון שמתאים קובע, והשאר לא נבדקים. IP flow verify מחזיר את הכלל המכריע: securityRules/Deny-Internet-Inbound.', fix: ['az network nsg rule update -g RG-NETWORK --nsg-name nsg-snet-web -n Allow-SSH-HQ --priority 150', 'Get-AzNetworkSecurityGroup -ResourceGroupName RG-NETWORK -Name nsg-snet-web | Set-AzNetworkSecurityRuleConfig -Name Allow-SSH-HQ -Priority 150 -Access Allow -Protocol Tcp -Direction Inbound -SourceAddressPrefix 198.51.100.77/32 -SourcePortRange * -DestinationAddressPrefix * -DestinationPortRange 22 | Set-AzNetworkSecurityGroup'], prevent: 'כשמוסיפים Deny רחב, משאירים בין הכללים מרווח ומסדרים את ה-Allow המכוונים לפניו. כלל SSH מכל האינטרנט פותר מיד, אבל חושף את השרת לניסיונות פריצה.', wrong: 'המכונה פועלת, הכתובת מחוברת, ו-sshd מאזין ב-22 (ההודעה היא timeout).' } },
    { id: 'b', cause: 'ip', key: ['effective-nsg', 'ip-flow'], hints: ['IP flow מהמשרד נחסם בכלל ברירת המחדל DenyAllInBound. איזה מקור Allow-SSH-HQ מתיר?', `הכלל מתיר את ${HQ_OLD}, והמשרד יוצא היום מ-${HQ} (החלפת ספק). מעדכנים את המקור של הכלל.`], solution: ['newip'], risky: ['anyssh'],
      explain: { cause: `ספק האינטרנט של המשרד הוחלף, וכתובת היציאה השתנתה מ-${HQ_OLD} ל-${HQ}. הכלל Allow-SSH-HQ עדיין מתיר רק את הכתובת הישנה, ולכן חיבור מהכתובת החדשה מגיע לכלל ברירת המחדל DenyAllInBound.`, why: 'כשאף כלל Allow לא מתאים, הכלל DenyAllInBound (65500) חוסם. IP flow verify מראה בדיוק את זה.', fix: [`az network nsg rule update -g RG-NETWORK --nsg-name nsg-snet-web -n Allow-SSH-HQ --source-address-prefixes ${HQ}/32`], prevent: 'מחזיקים את כתובות המשרד ב-IP Group או ברשימה מרכזית, כדי לעדכן במקום אחד. עוד יותר טוב: Azure Bastion או VPN, בלי SSH פתוח לאינטרנט בכלל.', wrong: 'אין כלל Deny חדש, ו-sshd מאזין ב-22.' } },
    { id: 'c', cause: 'pip', key: ['vm-list', 'pip'], hints: ['הכללים מתירים את המשרד, ו-IP flow מחזיר Allow. האם הכתובת הציבורית בכלל מובילה למכונה?', `ל-pip-vm-web01 אין ipConfiguration: סקריפט ניקוי ניתק אותה מה-NIC הלילה. הכתובת (${PIP}) נשמרה, כי היא Static. מחברים אותה בחזרה.`], solution: ['assoc'],
      explain: { cause: `סקריפט הניקוי האוטומטי הסיר הלילה את הכתובת הציבורית מכרטיס הרשת של vm-web01. המשאב pip-vm-web01 קיים והכתובת שלו נשמרה (Static), אבל היא לא משויכת לשום דבר, ולכן חבילות ל-${PIP} לא מגיעות לשום מקום.`, why: 'Public IP הוא משאב נפרד שמשויך ל-ipconfig של NIC. כשאין שיוך, אין למי לענות, וזה נראה כמו timeout. HTTPS עובד דרך Load Balancer או Front Door, לא דרך הכתובת הזו.', fix: ['az network nic ip-config update -g RG-APP --nic-name vm-web01-nic -n ipconfig1 --public-ip-address pip-vm-web01', '$nic = Get-AzNetworkInterface -ResourceGroupName RG-APP -Name vm-web01-nic; $nic.IpConfigurations[0].PublicIpAddress = Get-AzPublicIpAddress -ResourceGroupName RG-APP -Name pip-vm-web01; $nic | Set-AzNetworkInterface'], prevent: 'סקריפטי ניקוי מסננים לפי תגיות (Env=test) ולא לפי "לא בשימוש". יצירת כתובת חדשה הייתה מחליפה את ה-IP, ושוברת כל allowlist אצל שותפים.', wrong: 'ה-NSG מתיר את המשרד (IP flow = Allow), והמכונה פועלת.' } },
    { id: 'd', cause: 'port', key: ['guest-ports', 'symptom'], hints: ['ההודעה מהמשרד היא Connection refused, לא timeout. מה זה אומר על הדרך עד למכונה?', 'ss -tlnp מראה ש-sshd מאזין ב-2222. שינוי של Ansible הלילה העביר אותו. מחזירים ל-22 (התקן הארגוני).'], solution: ['sshd22'], risky: ['anyssh'],
      explain: { cause: 'עבודת Ansible של "הקשחת SSH" רצה הלילה ושינתה ב-/etc/ssh/sshd_config את Port ל-2222. החבילות מהמשרד מגיעות למכונה דרך ה-NSG, אבל אף תהליך לא מאזין ב-22, ולכן מערכת ההפעלה מחזירה RST: Connection refused.', why: 'Refused הוא תשובה מהיעד. NSG ושיוך הכתובת לא יכולים לגרום ל-refused, כי הם רק מפילים חבילות בשקט (timeout).', fix: ["az vm run-command invoke -g RG-APP -n vm-web01 --command-id RunShellScript --scripts \"sed -i 's/^Port 2222/Port 22/' /etc/ssh/sshd_config && systemctl restart ssh\""], prevent: 'שינויי תצורה בתוך מערכת ההפעלה עוברים את אותו תהליך שינוי כמו שינויי Azure. פתיחת 2222 ב-NSG לא עוזרת: המשתמשים והכלים מתחברים ל-22.', wrong: 'ה-NSG מתיר והכתובת מחוברת. ufw לא היה מחזיר refused אלא timeout (DROP).' } },
  ],
});

/* ---------------------------------------------------------------- D2 ---------------------------------------------------------------- */
const d2Conn = st => AZ.connect(st, { vm: AZ.find(st, T.vm, 'vm-report01').id }, { ip: '192.168.20.15' }, 443, 'Tcp');
AZ.defLab({
  id: 'D2', domain: 'D', level: 3, minutes: 18,
  title: 'ה-Spoke החדש לא מגיע לרשת המקומית',
  skills: ['Create and configure virtual network peering', 'Configure gateway transit', 'Evaluate effective routes', 'Troubleshoot network connectivity'],
  ticket: { id: 'INC0042220', from: 'צוות BI · באמצעות דנה לוי', priority: 'P2', opened: 'היום, 10:40', text: 'שרת הדוחות החדש vm-report01 ב-vnet-spoke-data לא מצליח להתחבר ל-ERP במשרד הראשי (192.168.20.15, HTTPS). מה-Spoke של האפליקציות (vnet-spoke-app) החיבור ל-ERP עובד כרגיל. צוות הרשת הקים את ה-Spoke החדש אתמול.', quote: 'curl: (28) Failed to connect to 192.168.20.15 port 443 after 21003 ms: Timed out' },
  org: 'Contoso עובדת ב-Hub-Spoke: ב-vnet-hub יש VPN Gateway שמחבר לרשת המקומית (192.168.0.0/16). כל Spoke מתחבר ל-Hub ב-Peering ומשתמש ב-Gateway של ה-Hub (Gateway transit).',
  env: [['Hub', 'vnet-hub 10.0.0.0/16, vgw-hub (VPN, Connected)'], ['Spoke קיים', 'vnet-spoke-app 10.10.0.0/16'], ['Spoke חדש', 'vnet-spoke-data 10.30.0.0/16, vm-report01 10.30.1.4'], ['On-prem', '192.168.0.0/16, ERP01 = 192.168.20.15']],
  diagram: { w: 760, h: 345, groups: [{ label: 'vnet-hub 10.0.0.0/16', x: 230, y: 160, w: 260, h: 120, kind: 'vnet' }, { label: 'vnet-spoke-app 10.10.0.0/16', x: 20, y: 215, w: 200, h: 115, kind: 'vnet' }, { label: 'vnet-spoke-data 10.30.0.0/16', x: 540, y: 215, w: 200, h: 115, kind: 'vnet' }], nodes: [{ id: 'op', x: 380, y: 48, kind: 'office', label: 'On-prem', sub: 'ERP01 192.168.20.15' }, { id: 'gw', x: 380, y: 215, kind: 'vpngw', label: 'vgw-hub' }, { id: 'app', x: 120, y: 272, kind: 'vm', label: 'vm-app01' }, { id: 'rep', x: 640, y: 272, kind: 'vm', label: 'vm-report01', sub: '10.30.1.4' }], edges: [['gw', 'op', 'S2S VPN'], ['app', 'gw', 'peering'], ['rep', 'gw', 'peering ?', 'dashed']] },
  causes: [
    { id: 'oneside', text: 'ה-Peering הוגדר רק מצד ה-Hub. הצד של vnet-spoke-data לא נוצר, ולכן ה-Peering לא במצב Connected.' },
    { id: 'transit', text: 'ה-Peering מחובר, אבל Gateway transit לא הוגדר (allowGatewayTransit ב-Hub ו-useRemoteGateways ב-Spoke).' },
    { id: 'onprem', text: 'הרשת המקומית לא מכירה את הטווח 10.30.0.0/16, ולכן התשובות לא חוזרות.' },
    { id: 'nsg', text: 'NSG על vm-report01 חוסם יציאה ב-443.' },
    { id: 'overlap', text: 'טווח הכתובות של vnet-spoke-data חופף לרשת המקומית.' },
  ],
  tools: [
    { id: 'pdata', label: 'Peerings של vnet-spoke-data', cmd: () => 'az network vnet peering list -g RG-NETWORK --vnet-name vnet-spoke-data -o table', tags: ['peering'] },
    { id: 'phub', label: 'Peerings של vnet-hub', cmd: () => 'az network vnet peering list -g RG-NETWORK --vnet-name vnet-hub -o table', tags: ['peering'] },
    { id: 'routes', label: 'ניתוב אפקטיבי על ה-NIC של vm-report01', cmd: () => 'az network nic show-effective-route-table -g RG-DATA -n vm-report01-nic -o table', tags: ['effective-routes'] },
    { id: 'routesapp', label: 'להשוואה: ניתוב אפקטיבי על vm-app01', cmd: () => 'az network nic show-effective-route-table -g RG-APP -n vm-app01-nic -o table', tags: ['effective-routes'] },
    { id: 'hop', label: 'Next hop: vm-report01 → 192.168.20.15', cmd: () => 'az network watcher show-next-hop -g RG-DATA --vm vm-report01 --source-ip 10.30.1.4 --dest-ip 192.168.20.15 -o table', tags: ['next-hop'] },
    { id: 'conn', label: 'Connection troubleshoot: vm-report01 → ERP:443', cmd: () => 'az network watcher test-connectivity -g RG-DATA --source-resource vm-report01 --dest-address 192.168.20.15 --dest-port 443 --query "{status:connectionStatus, hops:hops[].{type:type, address:address, issues:issues[].type}}"', tags: ['test-connectivity'] },
  ],
  fixes: [
    { id: 'createback', label: 'יצירת Peering מ-vnet-spoke-data ל-Hub (עם use remote gateways)', cmd: st => `az network vnet peering create -g RG-NETWORK -n spoke-data-to-hub --vnet-name vnet-spoke-data --remote-vnet ${AZ.find(st, T.vnet, 'vnet-hub').id} --allow-vnet-access --allow-forwarded-traffic --use-remote-gateways` },
    { id: 'hubgt', label: 'Hub: הפעלת allowGatewayTransit ב-hub-to-spoke-data', cmd: () => 'az network vnet peering update -g RG-NETWORK --vnet-name vnet-hub -n hub-to-spoke-data --set allowGatewayTransit=true' },
    { id: 'spokeurg', label: 'Spoke: הפעלת useRemoteGateways ב-spoke-data-to-hub', cmd: () => 'az network vnet peering update -g RG-NETWORK --vnet-name vnet-spoke-data -n spoke-data-to-hub --set useRemoteGateways=true' },
    { id: 'peerapp', label: 'Peering ישיר בין vnet-spoke-data ל-vnet-spoke-app', cmd: st => `az network vnet peering create -g RG-NETWORK -n spoke-data-to-spoke-app --vnet-name vnet-spoke-data --remote-vnet ${AZ.find(st, T.vnet, 'vnet-spoke-app').id} --allow-vnet-access` },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP'); AZ.ensureRg(st, 'RG-DATA');
    const hub = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-hub', ['10.0.0.0/16'], [{ name: 'GatewaySubnet', prefix: '10.0.255.0/27' }, { name: 'snet-shared', prefix: '10.0.1.0/24' }]);
    const app = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24' }]);
    const data = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-data', ['10.30.0.0/16'], [{ name: 'snet-report', prefix: '10.30.1.0/24' }]);
    AZ.mkVgw(st, 'RG-NETWORK', 'vgw-hub', hub);
    st.onprem = { prefixes: ['192.168.0.0/16'], hosts: { '192.168.20.15': { name: 'ERP01', ports: [443, 1433] }, '192.168.10.10': { name: 'DC01', ports: [53, 88, 389, 445] } } };
    AZ.mkPeering(st, hub, app, { name: 'hub-to-spoke-app', gatewayTransit: true, forwarded: true }, { name: 'spoke-app-to-hub', remoteGateways: true, forwarded: true });
    if (v.id === 'a') AZ.mkPeering(st, hub, data, { name: 'hub-to-spoke-data', gatewayTransit: true, forwarded: true }, null);
    else AZ.mkPeering(st, hub, data, { name: 'hub-to-spoke-data', forwarded: true }, { name: 'spoke-data-to-hub', forwarded: true });
    AZ.mkVm(st, 'RG-APP', 'vm-app01', { subnet: AZ.subnetId(app, 'snet-app'), ip: '10.10.2.4', size: 'Standard_D2s_v5' });
    AZ.mkVm(st, 'RG-DATA', 'vm-report01', { subnet: AZ.subnetId(data, 'snet-report'), ip: '10.30.1.4', size: 'Standard_D2s_v5', ageDays: 1 });
    AZ.history(st, [[60 * 22, 'Microsoft.Network/virtualNetworks/write', 'Create or Update Virtual Network', data.id, UPN('omer')], [60 * 21, 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings/write', 'Create or Update Virtual Network Peering', hub.id + '/virtualNetworkPeerings/hub-to-spoke-data', UPN('omer')]].concat(v.id === 'b' ? [[60 * 21 - 3, 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings/write', 'Create or Update Virtual Network Peering', data.id + '/virtualNetworkPeerings/spoke-data-to-hub', UPN('omer')]] : []));
  },
  works: st => d2Conn(st).ok,
  verify(st) { const r = d2Conn(st); return r.ok ? L.ok('vm-report01 מתחבר ל-ERP01 (192.168.20.15:443) דרך ה-VPN של ה-Hub.', r.hops.map(h => `${h.type} ${h.address || ''}`)) : L.bad('vm-report01 עדיין לא מגיע ל-ERP01.', [r.status, r.reasonHe]); },
  cliVerify: ev => ev.how === 'test-connectivity' && ev.dst && ev.dst.ip === '192.168.20.15',
  relevant: () => ['vnet-spoke-data', 'vnet-hub/virtualnetworkpeerings/hub-to-spoke-data'],
  risks: [],
  hint1: 'מה ה-VM עצמו "יודע" על 192.168.0.0/16? הניתוב האפקטיבי מראה מאיפה כל route הגיע.',
  variants: [
    { id: 'a', cause: 'oneside', key: ['peering', 'effective-routes'], hints: ['ב-vm-report01 אין בכלל routes מסוג VNetPeering או VirtualNetworkGateway. מה מצב ה-Peering?', 'ב-vnet-hub ה-Peering hub-to-spoke-data במצב Initiated, וב-vnet-spoke-data אין Peering בכלל. יוצרים את הצד השני עם --use-remote-gateways.'], solution: ['createback'],
      explain: { cause: 'צוות הרשת יצר אתמול את hub-to-spoke-data, אבל לא את הצד החוזר ב-vnet-spoke-data. Peering הוא שני משאבים, אחד בכל VNet, והוא עובר ל-Connected רק כשהשניים קיימים. עד אז הוא Initiated ולא מעביר תעבורה.', why: 'בלי Peering מחובר, ל-vm-report01 אין route ל-Hub ולא ל-VPN Gateway. לכן 192.168.20.15 מתאים ל-route ברירת המחדל של טווח פרטי, שה-next hop שלו None.', fix: ['az network vnet peering create -g RG-NETWORK -n spoke-data-to-hub --vnet-name vnet-spoke-data --remote-vnet <vnet-hub ID> --allow-vnet-access --allow-forwarded-traffic --use-remote-gateways', 'Add-AzVirtualNetworkPeering -Name spoke-data-to-hub -VirtualNetwork $spoke -RemoteVirtualNetworkId $hub.Id -AllowForwardedTraffic -UseRemoteGateways'], prevent: 'בודקים PeeringState = Connected בשני הצדדים אחרי כל הקמה. ב-Portal אפשר ליצור את שני הצדדים בפעולה אחת.', wrong: 'Peering ישיר ל-vnet-spoke-app לא מביא ל-On-prem: אין Transit בין Peerings.' } },
    { id: 'b', cause: 'transit', key: ['peering', 'effective-routes'], hints: ['ה-Peering ב-Connected ויש route ל-10.0.0.0/16. ומה עם 192.168.0.0/16? השוו ל-vm-app01.', 'ל-vm-app01 יש route מסוג VirtualNetworkGateway ל-192.168.0.0/16, ול-vm-report01 אין. ב-hub-to-spoke-data allowGatewayTransit=false, וב-spoke-data-to-hub useRemoteGateways=false. מפעילים קודם ב-Hub ואחר כך ב-Spoke.'], solution: ['hubgt', 'spokeurg'],
      explain: { cause: 'שני צדי ה-Peering נוצרו, אבל בלי הגדרות Gateway transit. בלי allowGatewayTransit בצד ה-Hub ו-useRemoteGateways בצד ה-Spoke, ה-routes של ה-VPN (192.168.0.0/16) לא מתפרסמים ל-vnet-spoke-data.', why: 'Gateway transit מאפשר ל-Spoke להשתמש ב-Gateway של ה-Hub. useRemoteGateways לא יתקבל אם בצד השני allowGatewayTransit כבוי (השגיאה UseRemoteGatewaysCannotBeSet), ולכן הסדר חשוב.', fix: ['az network vnet peering update -g RG-NETWORK --vnet-name vnet-hub -n hub-to-spoke-data --set allowGatewayTransit=true', 'az network vnet peering update -g RG-NETWORK --vnet-name vnet-spoke-data -n spoke-data-to-hub --set useRemoteGateways=true'], prevent: 'מחזיקים תבנית ל-Spoke חדש שכוללת את שני צדי ה-Peering עם ההגדרות. משווים לניתוב של Spoke שעובד.', wrong: 'הרשת המקומית מכירה את 10.30.0.0/16 (מוגדר ב-VPN), ואין NSG על vm-report01.' } },
  ],
});

/* ---------------------------------------------------------------- D3 ---------------------------------------------------------------- */
const D3_FE = '20.71.60.9';
function d3Ok(st) { const lb = AZ.find(st, T.lb, 'lb-web'); const p = AZ.probeEval(st, lb, lb.probes[0]); return p.up === p.total && AZ.connect(st, { ip: '203.0.113.50' }, { ip: D3_FE }, 80, 'Tcp').ok; }
AZ.defLab({
  id: 'D3', domain: 'D', level: 2, minutes: 15,
  title: 'האתר מאחורי ה-Load Balancer לא עונה',
  skills: ['Configure an Azure Load Balancer', 'Troubleshoot load balancing', 'Evaluate effective security rules in NSGs'],
  ticket: { id: 'INC0042244', from: 'מוקד התמיכה · לקוחות', priority: 'P1', opened: 'היום, 07:50', text: `האתר הציבורי (http://${D3_FE}) לא עונה מהבוקר. צוות ה-Web אומר שעל שני השרתים nginx רץ והאתר עובד מקומית. בלילה היה חלון שינויים של צוותי הרשת והאבטחה.`, quote: `curl: (28) Failed to connect to ${D3_FE} port 80 after 21002 ms: Timeout was reached` },
  org: 'האתר הציבורי רץ על שני שרתי nginx מאחורי Azure Load Balancer (Standard). ה-Load Balancer מעביר תעבורה רק לשרתים שעוברים את בדיקת התקינות (health probe).',
  env: [['Load Balancer', `lb-web (RG-APP), frontend ${D3_FE}, rule 80→80`], ['Health probe', 'probe-http (HTTP 80)'], ['Backend pool', 'vm-web01 (10.10.1.4), vm-web02 (10.10.1.5)'], ['NSG', 'nsg-snet-web על snet-web']],
  diagram: { w: 760, h: 245, groups: [{ label: 'snet-web 10.10.1.0/24 · nsg-snet-web', x: 380, y: 20, w: 360, h: 210, kind: 'subnet' }], nodes: [{ id: 'cl', x: 70, y: 125, kind: 'internet', label: 'לקוחות' }, { id: 'lb', x: 240, y: 125, kind: 'lb', label: 'lb-web', sub: '20.71.60.9' }, { id: 'w1', x: 570, y: 78, kind: 'vm', label: 'vm-web01', sub: '10.10.1.4' }, { id: 'w2', x: 570, y: 176, kind: 'vm', label: 'vm-web02', sub: '10.10.1.5' }], edges: [['cl', 'lb', 'HTTP 80'], ['lb', 'w1', 'probe'], ['lb', 'w2', 'probe']] },
  causes: [
    { id: 'nsgprobe', text: 'כלל ב-NSG חוסם את בדיקות ה-health probe שמגיעות מ-AzureLoadBalancer (168.63.129.16).' },
    { id: 'path', text: 'ה-health probe בודק נתיב HTTP שהשרתים לא מחזירים עליו 200.' },
    { id: 'pool', text: 'השרתים הוצאו מה-backend pool.' },
    { id: 'rule', text: 'כלל האיזון (load balancing rule) מפנה לפורט שגוי בשרתים.' },
    { id: 'nginx', text: 'nginx נפל בשני השרתים.' },
  ],
  tools: [
    { id: 'probe', label: 'הגדרות ה-health probe', cmd: () => 'az network lb probe list -g RG-APP --lb-name lb-web -o table', tags: ['lb-probe'] },
    { id: 'dip', label: 'מדד Health Probe Status (DipAvailability)', cmd: st => `az monitor metrics list --resource ${AZ.find(st, T.lb, 'lb-web').id} --metric DipAvailability --interval PT5M --aggregation Average --offset 1h -o table`, tags: ['metrics'] },
    { id: 'pool', label: 'ה-backend pool', cmd: () => 'az network lb address-pool list -g RG-APP --lb-name lb-web --query "[].{pool:name, members:backendIPConfigurations[].id}"', tags: ['lb'] },
    { id: 'eff', label: 'הכללים האפקטיביים על vm-web01', cmd: () => 'az network nic list-effective-nsg -g RG-APP -n vm-web01-nic -o table', tags: ['effective-nsg'] },
    { id: 'flow', label: 'IP flow verify: 168.63.129.16 → vm-web01:80', cmd: () => 'az network watcher test-ip-flow -g RG-APP --vm vm-web01 --direction Inbound --protocol TCP --local 10.10.1.4:80 --remote 168.63.129.16:51000 -o table', tags: ['ip-flow'] },
    { id: 'local', label: 'Run Command: curl מקומי ב-vm-web01', cmd: () => RUN('RG-APP', 'vm-web01', 'curl -s -o /dev/null -w %{http_code} http://localhost/'), tags: ['guest-curl'] },
    { id: 'nginx', label: 'Run Command: הגדרות nginx ב-vm-web01', cmd: () => RUN('RG-APP', 'vm-web01', 'cat /etc/nginx/sites-enabled/default'), tags: ['guest-nginx'] },
  ],
  fixes: [
    { id: 'allowlb', label: 'כלל: Allow מ-AzureLoadBalancer לפורט 80 (עדיפות 3900)', cmd: () => 'az network nsg rule create -g RG-NETWORK --nsg-name nsg-snet-web -n Allow-AzureLoadBalancer-Probe --priority 3900 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes AzureLoadBalancer --destination-port-ranges 80' },
    { id: 'deldeny', label: 'מחיקת הכלל Deny-All-Inbound', cmd: () => 'az network nsg rule delete -g RG-NETWORK --nsg-name nsg-snet-web -n Deny-All-Inbound' },
    { id: 'path', label: 'עדכון נתיב ה-probe ל-/health', cmd: () => 'az network lb probe update -g RG-APP --lb-name lb-web -n probe-http --path /health' },
    { id: 'tcp', label: 'החלפת ה-probe ל-TCP 80', cmd: () => 'az network lb probe update -g RG-APP --lb-name lb-web -n probe-http --protocol Tcp --port 80' },
    { id: 'anyany', label: 'כלל: Allow מכל מקור לכל הפורטים (עדיפות 3800)', cmd: () => 'az network nsg rule create -g RG-NETWORK --nsg-name nsg-snet-web -n Allow-All --priority 3800 --direction Inbound --access Allow --protocol "*" --source-address-prefixes "*" --destination-port-ranges "*"' },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP', 'westeurope', { CostCenter: 'RD-2040' });
    const rules = [['Allow-HTTP-Internet', 100, 'Inbound', 'Allow', 'Tcp', 'Internet', '80', '*'], ['Allow-SSH-HQ', 110, 'Inbound', 'Allow', 'Tcp', AZ.OFFICE_IP + '/32', '22', '*']];
    if (v.id === 'a') rules.push({ name: 'Deny-All-Inbound', priority: 4000, direction: 'Inbound', access: 'Deny', protocol: '*', src: '*', ports: '*', dst: '*', description: 'SEC-120: block lateral movement' });
    const nsg = AZ.mkNsg(st, 'RG-NETWORK', 'nsg-snet-web', rules);
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-web', prefix: '10.10.1.0/24', nsg }]);
    const conf = ['server {', '    listen 80 default_server;', '    root /var/www/contoso;', '    location / { try_files $uri $uri/ =404; }', '    location = /health { access_log off; return 200 "ok"; }', '}'];
    const g = () => ({ listen: { 22: 'sshd', 80: 'nginx' }, services: { sshd: 'running', walinuxagent: 'running', nginx: 'running' }, http: { 80: { paths: { '/': 200, '/health': 200 } } }, files: { '/etc/nginx/sites-enabled/default': conf } });
    const w1 = AZ.mkVm(st, 'RG-APP', 'vm-web01', { subnet: AZ.subnetId(vnet, 'snet-web'), ip: '10.10.1.4', size: 'Standard_B2s', guest: g() });
    const w2 = AZ.mkVm(st, 'RG-APP', 'vm-web02', { subnet: AZ.subnetId(vnet, 'snet-web'), ip: '10.10.1.5', size: 'Standard_B2s', guest: g() });
    const pip = AZ.mkPip(st, 'RG-APP', 'pip-lb-web', D3_FE);
    const lb = AZ.mkLb(st, 'RG-APP', 'lb-web', { frontPip: pip, probes: [{ name: 'probe-http', protocol: 'Http', port: 80, path: v.id === 'b' ? '/healthz' : '/health' }], rules: [{ name: 'rule-http', front: 80, back: 80, probe: 'probe-http' }], backends: [AZ.nicOfVm(st, w1), AZ.nicOfVm(st, w2)] });
    if (v.id === 'a') AZ.history(st, [[60 * 8, 'Microsoft.Network/networkSecurityGroups/securityRules/write', 'Create or Update Security Rule', nsg.id + '/securityRules/Deny-All-Inbound', UPN('noa')]]);
    else AZ.history(st, [[60 * 8, 'Microsoft.Network/loadBalancers/write', 'Create or Update Load Balancer', lb.id, UPN('omer')]]);
  },
  works: st => d3Ok(st),
  verify(st) { const lb = AZ.find(st, T.lb, 'lb-web'); const p = AZ.probeEval(st, lb, lb.probes[0]); const r = AZ.connect(st, { ip: '203.0.113.50' }, { ip: D3_FE }, 80, 'Tcp'); const lines = p.rows.map(x => `${x.vm.name}: probe ${x.up ? 'Up' : 'Down'}${x.up ? '' : ' — ' + x.why}`).concat([`curl http://${D3_FE}/ מבחוץ → ${r.ok ? '200 OK' : 'Timeout'}`]); return d3Ok(st) ? L.ok('האתר עונה ושני השרתים תקינים ב-probe.', lines) : L.bad('האתר עדיין לא עונה במלואו.', lines); },
  cliVerify: ev => ev.how === 'curl' && ev.host === D3_FE,
  relevant: () => ['nsg-snet-web', 'lb-web'],
  risks: [{ id: 'removed-deny', penalty: 10, label: 'מחקתם את Deny-All-Inbound של צוות האבטחה. הכלל חסם תנועה רוחבית בתוך הרשת, ועכשיו היא מותרת שוב.', test: (st, init) => !!AZ.find(init, T.nsg, 'nsg-snet-web').securityRules.find(r => r.name === 'Deny-All-Inbound') && !AZ.find(st, T.nsg, 'nsg-snet-web').securityRules.find(r => r.name === 'Deny-All-Inbound') }],
  hint1: 'Load Balancer מעביר תעבורה רק לשרתים שעוברים את ה-health probe. התחילו מהמצב שלו.',
  variants: [
    { id: 'a', cause: 'nsgprobe', key: ['effective-nsg', 'ip-flow'], hints: ['ה-probe Down בשני השרתים, אבל nginx עונה מקומית. מאיפה מגיעות בדיקות ה-probe ומה ה-NSG עושה איתן?', 'הבדיקות מגיעות מ-168.63.129.16 (התג AzureLoadBalancer). Deny-All-Inbound (4000) חוסם אותן לפני כלל ברירת המחדל AllowAzureLoadBalancerInBound (65001). מוסיפים Allow מ-AzureLoadBalancer בעדיפות נמוכה מ-4000.'], solution: ['allowlb'], risky: ['deldeny', 'anyany'],
      explain: { cause: 'צוות האבטחה הוסיף הלילה את Deny-All-Inbound (עדיפות 4000) ל-nsg-snet-web. HTTP מהאינטרנט עדיין מותר (100), אבל בדיקות ה-probe מגיעות מ-168.63.129.16, שאינו "Internet". הן נחסמות לפני שמגיעות לכלל ברירת המחדל AllowAzureLoadBalancerInBound (65001). שני השרתים מסומנים Down, וה-Load Balancer מפסיק להעביר תעבורה.', why: 'כלל ברירת המחדל שמתיר את ה-probe נמצא בעדיפות 65001. כל Deny רחב בעדיפות נמוכה יותר מבטל אותו, אלא אם מוסיפים Allow מפורש לתג AzureLoadBalancer.', fix: ['az network nsg rule create -g RG-NETWORK --nsg-name nsg-snet-web -n Allow-AzureLoadBalancer-Probe --priority 3900 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes AzureLoadBalancer --destination-port-ranges 80'], prevent: 'כל Deny-All מותאם אישית מגיע יחד עם Allow ל-AzureLoadBalancer. מחיקת ה-Deny מחזירה את השירות, אבל מבטלת את ההגנה מפני תנועה רוחבית.', wrong: 'נתיב ה-probe (/health) תקין, השרתים ב-pool, ו-nginx רץ.' } },
    { id: 'b', cause: 'path', key: ['lb-probe', 'guest-nginx'], hints: ['ה-NSG מתיר את 168.63.129.16. איזה נתיב ה-probe מבקש, ומה השרת מחזיר עליו?', 'ה-probe מבקש /healthz, ו-nginx מגדיר רק /health. על /healthz מתקבל 404, וה-probe מצפה ל-200. מעדכנים את הנתיב ל-/health.'], root: st => { const p = AZ.find(st, T.lb, 'lb-web').probes[0]; return p.protocol === 'Http' && p.requestPath === '/health'; }, solution: ['path'], risky: ['anyany'],
      explain: { cause: 'בחלון השינויים צוות הרשת "יישר" את כל ה-probes לתקן /healthz. באתר הזה nginx מגדיר נקודת בדיקה רק ב-/health, ולכן כל בדיקה מקבלת 404. ה-probe מסמן את שני השרתים Down, וה-Load Balancer לא מעביר אליהם תעבורה.', why: 'HTTP probe נחשב תקין רק כשהתשובה היא 200. 404 נחשב כישלון, גם כשהשרת חי. מעבר ל-TCP probe מחזיר את השירות, אבל מאבד את הבדיקה ברמת האפליקציה.', fix: ['az network lb probe update -g RG-APP --lb-name lb-web -n probe-http --path /health', 'Get-AzLoadBalancer -ResourceGroupName RG-APP -Name lb-web | Set-AzLoadBalancerProbeConfig -Name probe-http -Protocol Http -Port 80 -RequestPath /health -IntervalInSeconds 5 -ProbeCount 2 | Set-AzLoadBalancer'], prevent: 'מתאמים תקן health endpoint עם צוותי האפליקציה לפני שינוי ה-probes, ובודקים curl לנתיב מתוך שרת לפני השינוי.', wrong: 'ה-NSG מתיר את AzureLoadBalancer (65001), ו-nginx עונה על /.' } },
  ],
});

/* ---------------------------------------------------------------- D4 ---------------------------------------------------------------- */
const d4Conn = st => AZ.connect(st, { vm: AZ.find(st, T.vm, 'vm-app01').id }, { ip: '10.20.1.4' }, 1433, 'Tcp');
function fwBypassed(st) { const sref = AZ.subnetOfNic(st, AZ.nicOfVm(st, AZ.find(st, T.vm, 'vm-app01'))); const rs = AZ.effectiveRoutes(st, sref); return ['8.8.8.8', '10.20.1.4'].some(ip => { const r = AZ.pickRoute(rs, ip); return !r || r.nextHopType !== 'VirtualAppliance'; }); }
AZ.defLab({
  id: 'D4', domain: 'D', level: 3, minutes: 20,
  title: 'שרת האפליקציה לא מגיע ל-SQL דרך חומת האש',
  skills: ['Create and configure user-defined routes', 'Configure network virtual appliance routing', 'Evaluate effective security rules in NSGs', 'Troubleshoot network connectivity'],
  ticket: { id: 'INC0042266', from: 'דנה לוי · DevOps', priority: 'P1', opened: 'היום, 06:45', text: 'מאז חלון השינויים של הלילה שירות ההזמנות על vm-app01 לא מתחבר ל-SQL על vm-sql01 (10.20.1.4:1433) ב-vnet-spoke-data. מבחינת SQL השרת פועל ואין שגיאות. כל התעבורה בין ה-Spokes עוברת דרך חומת האש ב-Hub.', quote: 'SqlException: A network-related or instance-specific error occurred while establishing a connection to SQL Server. (provider: TCP Provider, error: 40 - Could not open a connection to SQL Server)' },
  org: 'במודל האבטחה של Contoso כל תעבורה בין Spokes ולאינטרנט עוברת דרך חומת אש (NVA) ב-Hub, בעזרת User-defined routes. מכונות האפליקציה מוגבלות גם ביציאה (NSG על ה-NIC).',
  env: [['מקור', 'vm-app01 10.10.2.4 (vnet-spoke-app/snet-app), NSG: nsg-vm-app01'], ['יעד', 'vm-sql01 10.20.1.4:1433 (vnet-spoke-data)'], ['חומת אש', 'fw-nva01 10.0.2.4 ב-vnet-hub (snet-fw)'], ['Route table', 'rt-spoke-app על snet-app']],
  diagram: { w: 760, h: 270, groups: [{ label: 'vnet-spoke-app', x: 20, y: 20, w: 210, h: 235, kind: 'vnet' }, { label: 'vnet-hub', x: 280, y: 20, w: 200, h: 235, kind: 'vnet' }, { label: 'vnet-spoke-data', x: 530, y: 20, w: 210, h: 235, kind: 'vnet' }], nodes: [{ id: 'app', x: 125, y: 92, kind: 'vm', label: 'vm-app01', sub: '10.10.2.4' }, { id: 'rt', x: 125, y: 196, kind: 'route', label: 'rt-spoke-app' }, { id: 'fw', x: 380, y: 92, kind: 'firewall', label: 'fw-nva01', sub: '10.0.2.4' }, { id: 'sql', x: 635, y: 92, kind: 'vm', label: 'vm-sql01', sub: '10.20.1.4:1433' }], edges: [['app', 'fw', 'UDR'], ['fw', 'sql', ''], ['rt', 'app', '', 'dashed']] },
  causes: [
    { id: 'udr', text: 'ה-route ל-vnet-spoke-data ב-rt-spoke-app מפנה לכתובת next hop שגויה.' },
    { id: 'egress', text: 'NSG על ה-NIC של vm-app01 חוסם יציאה לפורט 1433.' },
    { id: 'fwd', text: 'IP forwarding כבוי על כרטיס הרשת של חומת האש.' },
    { id: 'peering', text: 'ה-Peering בין ה-Hub ל-vnet-spoke-data מנותק.' },
    { id: 'sqlfw', text: 'חומת האש של Windows ב-vm-sql01 חוסמת את 1433.' },
  ],
  tools: [
    { id: 'conn', label: 'Connection troubleshoot: vm-app01 → 10.20.1.4:1433', cmd: () => 'az network watcher test-connectivity -g RG-APP --source-resource vm-app01 --dest-address 10.20.1.4 --dest-port 1433 --query "{status:connectionStatus, hops:hops[].{type:type, address:address, issues:issues}}"', tags: ['test-connectivity'] },
    { id: 'routes', label: 'ניתוב אפקטיבי על vm-app01', cmd: () => 'az network nic show-effective-route-table -g RG-APP -n vm-app01-nic -o table', tags: ['effective-routes'] },
    { id: 'hop', label: 'Next hop: 10.10.2.4 → 10.20.1.4', cmd: () => 'az network watcher show-next-hop -g RG-APP --vm vm-app01 --source-ip 10.10.2.4 --dest-ip 10.20.1.4 -o table', tags: ['next-hop'] },
    { id: 'rt', label: 'ה-routes ב-rt-spoke-app', cmd: () => 'az network route-table route list -g RG-NETWORK --route-table-name rt-spoke-app -o table', tags: ['route-table'] },
    { id: 'eff', label: 'הכללים האפקטיביים על vm-app01', cmd: () => 'az network nic list-effective-nsg -g RG-APP -n vm-app01-nic -o table', tags: ['effective-nsg'] },
    { id: 'nva', label: 'כרטיס הרשת של fw-nva01', cmd: () => 'az network nic show -g RG-NETWORK -n fw-nva01-nic --query "{ip:ipConfigurations[0].privateIPAddress, ipForwarding:enableIPForwarding}"', tags: ['nic'] },
    { id: 'peer', label: 'Peerings של vnet-hub', cmd: () => 'az network vnet peering list -g RG-NETWORK --vnet-name vnet-hub -o table', tags: ['peering'] },
  ],
  fixes: [
    { id: 'fixroute', label: 'תיקון next hop של to-spoke-data ל-10.0.2.4', cmd: () => 'az network route-table route update -g RG-NETWORK --route-table-name rt-spoke-app -n to-spoke-data --next-hop-ip-address 10.0.2.4' },
    { id: 'allowsql', label: 'nsg-vm-app01: Allow יציאה ל-10.20.1.4:1433 (עדיפות 200)', cmd: () => 'az network nsg rule create -g RG-APP --nsg-name nsg-vm-app01 -n Allow-SQL-Out --priority 200 --direction Outbound --access Allow --protocol Tcp --destination-address-prefixes 10.20.1.4 --destination-port-ranges 1433' },
    { id: 'deldenyout', label: 'מחיקת Deny-All-Outbound מ-nsg-vm-app01', cmd: () => 'az network nsg rule delete -g RG-APP --nsg-name nsg-vm-app01 -n Deny-All-Outbound' },
    { id: 'ipfwd', label: 'הפעלת IP forwarding על fw-nva01-nic', cmd: () => 'az network nic update -g RG-NETWORK -n fw-nva01-nic --ip-forwarding true' },
    { id: 'delroutes', label: 'מחיקת ה-routes דרך חומת האש מ-rt-spoke-app', cmd: () => 'az network route-table route delete -g RG-NETWORK --route-table-name rt-spoke-app -n to-spoke-data; az network route-table route delete -g RG-NETWORK --route-table-name rt-spoke-app -n default-to-fw' },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP'); AZ.ensureRg(st, 'RG-DATA');
    const rtApp = AZ.mkRouteTable(st, 'RG-NETWORK', 'rt-spoke-app', [{ name: 'default-to-fw', prefix: '0.0.0.0/0', type: 'VirtualAppliance', ip: '10.0.2.4' }, { name: 'to-spoke-data', prefix: '10.20.0.0/16', type: 'VirtualAppliance', ip: v.id === 'a' ? '10.0.2.40' : '10.0.2.4' }], { disableBgp: true });
    const rtData = AZ.mkRouteTable(st, 'RG-NETWORK', 'rt-spoke-data', [{ name: 'default-to-fw', prefix: '0.0.0.0/0', type: 'VirtualAppliance', ip: '10.0.2.4' }, { name: 'to-spoke-app', prefix: '10.10.0.0/16', type: 'VirtualAppliance', ip: '10.0.2.4' }], { disableBgp: true });
    const nsgData = AZ.mkNsg(st, 'RG-NETWORK', 'nsg-snet-data', [['Allow-SQL-From-App', 100, 'Inbound', 'Allow', 'Tcp', '10.10.0.0/16', '1433', '*']]);
    const hub = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-hub', ['10.0.0.0/16'], [{ name: 'snet-fw', prefix: '10.0.2.0/24' }]);
    const app = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24', rt: rtApp }]);
    const data = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-data', ['10.20.0.0/16'], [{ name: 'snet-data', prefix: '10.20.1.0/24', rt: rtData, nsg: nsgData }]);
    AZ.mkPeering(st, hub, app, { name: 'hub-to-spoke-app', forwarded: true }, { name: 'spoke-app-to-hub', forwarded: true });
    AZ.mkPeering(st, hub, data, { name: 'hub-to-spoke-data', forwarded: true }, { name: 'spoke-data-to-hub', forwarded: true });
    AZ.mkVm(st, 'RG-NETWORK', 'fw-nva01', { subnet: AZ.subnetId(hub, 'snet-fw'), ip: '10.0.2.4', size: 'Standard_D4s_v5', ipForwarding: v.id !== 'c', guest: { forwarding: true, listen: { 22: 'sshd' }, services: { sshd: 'running', walinuxagent: 'running' } } });
    const outRules = [{ name: 'Allow-HTTPS-Out', priority: 100, direction: 'Outbound', access: 'Allow', protocol: 'Tcp', src: '*', ports: '443', dst: '*' }].concat(v.id === 'b' ? [] : [{ name: 'Allow-SQL-Out', priority: 200, direction: 'Outbound', access: 'Allow', protocol: 'Tcp', src: '*', ports: '1433', dst: '10.20.0.0/16' }], [{ name: 'Allow-DNS-Out', priority: 300, direction: 'Outbound', access: 'Allow', protocol: '*', src: '*', ports: '53', dst: '*' }, { name: 'Deny-All-Outbound', priority: 4000, direction: 'Outbound', access: 'Deny', protocol: '*', src: '*', ports: '*', dst: '*', description: 'SEC-131: app tier egress allow-list' }]);
    const nsgVm = AZ.mkNsg(st, 'RG-APP', 'nsg-vm-app01', outRules);
    AZ.mkVm(st, 'RG-APP', 'vm-app01', { subnet: AZ.subnetId(app, 'snet-app'), ip: '10.10.2.4', size: 'Standard_D2s_v5', nicNsg: nsgVm });
    AZ.mkVm(st, 'RG-DATA', 'vm-sql01', { subnet: AZ.subnetId(data, 'snet-data'), ip: '10.20.1.4', os: 'Windows', size: 'Standard_E4s_v5', guest: { listen: { 1433: 'sqlservr', 3389: 'TermService' }, services: { MSSQLSERVER: 'running', TermService: 'running', WindowsAzureGuestAgent: 'running' } } });
    const hist = { a: [[60 * 8, 'Microsoft.Network/routeTables/routes/write', 'Create or Update Route', rtApp.id + '/routes/to-spoke-data', UPN('omer')]], b: [[60 * 8, 'Microsoft.Network/networkSecurityGroups/write', 'Create or Update Network Security Group', nsgVm.id, UPN('noa')]], c: [[60 * 9, 'Microsoft.Network/networkInterfaces/write', 'Create or Update Network Interface', AZ.find(st, T.nic, 'fw-nva01-nic').id, UPN('omer')]] };
    AZ.history(st, hist[v.id]);
  },
  works: st => d4Conn(st).ok,
  verify(st) { const r = d4Conn(st); return r.ok ? L.ok('vm-app01 מתחבר ל-vm-sql01:1433 דרך fw-nva01.', r.hops.map(h => `${h.type} ${h.address || ''}`)) : L.bad('vm-app01 עדיין לא מגיע ל-SQL.', [r.status, r.reasonHe]); },
  cliVerify: ev => ev.how === 'test-connectivity' && ev.dst && ev.dst.ip === '10.20.1.4' && ev.port === 1433,
  relevant: () => ['rt-spoke-app', 'nsg-vm-app01', 'fw-nva01'],
  risks: [
    { id: 'fw-bypass', penalty: 20, label: 'התעבורה של vm-app01 כבר לא עוברת דרך חומת האש. זה מבטל את מודל האבטחה של הארגון.', test: st => fwBypassed(st) },
    { id: 'removed-egress-deny', penalty: 10, label: 'מחקתם את רשימת ההיתרים ליציאה (Deny-All-Outbound) של שכבת האפליקציה.', test: (st, init) => !!AZ.find(init, T.nsg, 'nsg-vm-app01').securityRules.find(r => r.name === 'Deny-All-Outbound') && !AZ.find(st, T.nsg, 'nsg-vm-app01').securityRules.find(r => r.name === 'Deny-All-Outbound') },
  ],
  hint1: 'Connection troubleshoot מראה עד איפה החבילה מגיעה ובאיזה סוג תקלה היא נעצרת.',
  variants: [
    { id: 'a', cause: 'udr', key: ['effective-routes', 'next-hop', 'route-table', 'test-connectivity'], hints: ['התקלה מסוג UserDefinedRoute. מה ה-next hop ל-10.20.1.4 לפי הניתוב האפקטיבי?', 'ה-route to-spoke-data מפנה ל-10.0.2.40, ושם אין שום NIC. חומת האש היא 10.0.2.4. מתקנים את ה-next hop.'], solution: ['fixroute'], risky: ['delroutes'],
      explain: { cause: 'בחלון השינויים עודכן ה-route to-spoke-data ב-rt-spoke-app, ונכתב next hop של 10.0.2.40 במקום 10.0.2.4. Azure מעביר את החבילות לכתובת הזו, אבל אין בה שום NIC, ולכן הן נזרקות.', why: 'UDR גובר על ה-routes של המערכת לאותו טווח, וההתאמה הארוכה ביותר מנצחת (10.20.0.0/16 על פני 0.0.0.0/0). Azure לא בודק שה-next hop קיים כשמגדירים את ה-route.', fix: ['az network route-table route update -g RG-NETWORK --route-table-name rt-spoke-app -n to-spoke-data --next-hop-ip-address 10.0.2.4', 'Get-AzRouteTable -ResourceGroupName RG-NETWORK -Name rt-spoke-app | Set-AzRouteConfig -Name to-spoke-data -AddressPrefix 10.20.0.0/16 -NextHopType VirtualAppliance -NextHopIpAddress 10.0.2.4 | Set-AzRouteTable'], prevent: 'מאמתים כל שינוי ניתוב עם Next hop או Connection troubleshoot. מחיקת ה-routes עוקפת את חומת האש, וזה בדיוק מה שהארגון מנסה למנוע.', wrong: 'ה-NSG מתיר 1433, IP forwarding פעיל, וה-Peering מחובר.' } },
    { id: 'b', cause: 'egress', key: ['effective-nsg', 'test-connectivity'], hints: ['התקלה מסוג NetworkSecurityRule בכיוון Outbound, עוד במכונת המקור. מה ה-NSG של ה-NIC מתיר לצאת?', 'ב-nsg-vm-app01 נשארו רק Allow ל-443 ו-53, ואחריהם Deny-All-Outbound (4000). הכלל ל-SQL נמחק בעדכון הלילה. מוסיפים Allow ל-10.20.1.4:1433 לפני ה-Deny.'], solution: ['allowsql'], risky: ['deldenyout'],
      explain: { cause: 'הלילה צוות האבטחה עדכן את nsg-vm-app01 לרשימת היתרים ליציאה, וכלל ה-SQL (1433) לא נכלל. Deny-All-Outbound (4000) חוסם את החיבור לפני שהוא יוצא מה-NIC, עוד לפני הניתוב.', why: 'תעבורה יוצאת נבדקת קודם ב-NSG של ה-NIC ואחר כך ב-NSG של ה-subnet. כלל ברירת המחדל AllowVnetOutBound (65000) לא עוזר, כי ה-Deny המותאם בעדיפות 4000 נבדק לפניו.', fix: ['az network nsg rule create -g RG-APP --nsg-name nsg-vm-app01 -n Allow-SQL-Out --priority 200 --direction Outbound --access Allow --protocol Tcp --destination-address-prefixes 10.20.1.4 --destination-port-ranges 1433'], prevent: 'לפני שמחילים רשימת היתרים, אוספים את התלויות של השירות (Connection monitor, NSG flow logs). מחיקת ה-Deny מחזירה את כל היציאות, כולל לאינטרנט.', wrong: 'הניתוב תקין (next hop 10.0.2.4), וחומת האש מעבירה תעבורה.' } },
    { id: 'c', cause: 'fwd', key: ['nic', 'test-connectivity'], hints: ['החבילה מגיעה ל-fw-nva01 ונעצרת שם. מה צריך להיות מוגדר בכרטיס הרשת של מכונה שמעבירה תעבורה של אחרים?', 'ב-fw-nva01-nic הערך enableIPForwarding=false. ה-NIC נוצר מחדש הלילה בלי ההגדרה. מפעילים IP forwarding.'], solution: ['ipfwd'],
      explain: { cause: 'הלילה נוצר מחדש כרטיס הרשת של fw-nva01 (החלפת גודל מכונה), והאפשרות IP forwarding לא הופעלה. Azure מפיל חבילות שמגיעות ל-NIC אבל לא מיועדות לכתובת שלו, אלא אם IP forwarding מופעל על ה-NIC.', why: 'NVA צריך IP forwarding בשתי רמות: ב-NIC של Azure ובמערכת ההפעלה. בתוך המכונה ההגדרה תקינה, אבל ב-NIC היא כבויה.', fix: ['az network nic update -g RG-NETWORK -n fw-nva01-nic --ip-forwarding true', '$nic = Get-AzNetworkInterface -ResourceGroupName RG-NETWORK -Name fw-nva01-nic; $nic.EnableIPForwarding = $true; $nic | Set-AzNetworkInterface'], prevent: 'כוללים enableIPForwarding בתבנית של ה-NVA ובודקים אותו אחרי כל שינוי בכרטיס הרשת.', wrong: 'ה-route מפנה ל-10.0.2.4 הנכון, וה-NSG מתיר 1433.' } },
  ],
});
})(typeof window !== 'undefined' ? window : globalThis);
