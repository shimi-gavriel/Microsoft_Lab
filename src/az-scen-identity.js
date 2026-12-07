/* az-scen-identity.js: AZ-104 labs, domain A (identities and governance).
   Each lab is data: ticket, environment, tools, fixes, variants (hidden causes), checks and explanations. */
(function (G) {
'use strict';
const AZ = G.AZ; if (!AZ || !AZ.defLab) return;
const T = AZ.T, L = AZ.L, lc = AZ.lc, OFFICE = AZ.OFFICE_IP;
const at = (st, minutesAgo, fn) => { const c = st.clock; st.clock -= minutesAgo * 60000; try { return fn(); } finally { st.clock = c; } };
const UPN = a => `${a}@contosolab.onmicrosoft.com`;
const rgId = (st, rg) => AZ.rgScope(st, rg);
const ACT_FAILED = rg => `az monitor activity-log list -g ${rg} --status Failed --offset 1d --query "[].{time:eventTimestamp, caller:caller, operation:operationName.value, message:properties.statusMessage}"`;

/* ---------------------------------------------------------------- A1 ---------------------------------------------------------------- */
function a1Req(st) { return { rg: 'RG-APP', name: 'vm-build02', size: 'Standard_D2s_v5', subnetId: AZ.subnetId(AZ.find(st, T.vnet, 'vnet-spoke-app'), 'snet-app'), tags: { CostCenter: 'RD-2040' }, os: 'Linux' }; }
function a1CanDeploy(st) {
  const d = AZ.principal(st, 'dana').id, req = a1Req(st), rg = rgId(st, 'RG-APP');
  return [['Microsoft.Resources/deployments/write', rg], ['Microsoft.Compute/virtualMachines/write', rg + '/providers/' + T.vm + '/vm-build02'], ['Microsoft.Network/networkInterfaces/write', rg + '/providers/' + T.nic + '/vm-build02VMNic'], ['Microsoft.Network/virtualNetworks/subnets/join/action', req.subnetId]].every(([a, s]) => AZ.rbac(st, d, a, s).allowed);
}
const danaRisk = {
  owner: { id: 'dana-owner', penalty: 15, label: 'דנה קיבלה Owner או User Access Administrator. כך היא יכולה גם להעניק הרשאות לאחרים, הרבה מעבר למה שהיא צריכה.', test: (st, init) => { const ids = [AZ.principal(st, 'dana').id].concat(AZ.groupsOf(st, AZ.principal(st, 'dana').id)); return st.ra.some(a => ids.includes(a.principalId) && ['Owner', 'User Access Administrator'].includes(a.roleDefinitionName) && !init.ra.some(b => b.name === a.name)); } },
  wideNet: { id: 'dana-wide-network', penalty: 10, label: 'דנה קיבלה תפקיד ניהול רשת על כל RG-NETWORK או מעליו. לחיבור כרטיס רשת מספיק תפקיד על ה-subnet עצמו.', test: (st, init) => { const d = AZ.principal(st, 'dana').id; return st.ra.some(a => a.principalId === d && ['Network Contributor', 'Contributor', 'Virtual Machine Contributor'].includes(a.roleDefinitionName) && AZ.scopeCovers(a.scope, rgId(st, 'RG-NETWORK')) && !init.ra.some(b => b.name === a.name)); } },
};
AZ.defLab({
  id: 'A1', domain: 'A', level: 2, minutes: 15,
  title: 'דנה לא מצליחה לפרוס מכונה חדשה',
  skills: ['Manage built-in Azure roles', 'Assign roles at different scopes', 'Interpret access assignments'],
  ticket: { id: 'INC0041872', from: 'דנה לוי · DevOps', priority: 'P3', opened: 'היום, 08:12', text: 'אני צריכה להקים את vm-build02 ב-RG-APP, באותה רשת של vm-build01 (snet-app). הפריסה נכשלת אחרי כמה שניות עם שגיאת הרשאות. נאמר לי שיש לי את ההרשאות שהצוות צריך. אפשר לבדוק?', quote: 'Deployment failed. Correlation ID: 3f2b…  "The client \'dana@contosolab.onmicrosoft.com\' … does not have authorization …"' },
  org: 'Contoso מפרידה בין צוותים: צוות הרשת מנהל את RG-NETWORK (VNets, NSG), וצוותי האפליקציה מנהלים מכונות ב-RG-APP ומחברים אותן לרשתות הקיימות. ההרשאות ניתנות לפי עקרון ההרשאה המינימלית.',
  env: [['Subscription', 'Contoso-Prod'], ['Resource groups', 'RG-APP (מכונות), RG-NETWORK (רשת)'], ['VNet / subnet', 'vnet-spoke-app / snet-app 10.10.2.0/24'], ['קיים', 'vm-build01 ב-snet-app'], ['המבקשת', 'dana@contosolab.onmicrosoft.com'], ['קבוצת הצוות', 'grp-app-devops']],
  diagram: { w: 760, h: 255, groups: [{ label: 'RG-APP', x: 130, y: 20, w: 300, h: 220, kind: 'rg' }, { label: 'RG-NETWORK', x: 510, y: 20, w: 230, h: 220, kind: 'rg' }], nodes: [{ id: 'dana', x: 60, y: 150, kind: 'user', label: 'dana' }, { id: 'b1', x: 280, y: 85, kind: 'vm', label: 'vm-build01', sub: 'קיימת' }, { id: 'b2', x: 280, y: 182, kind: 'vm', label: 'vm-build02', sub: 'חדשה' }, { id: 'sn', x: 625, y: 135, kind: 'subnet', label: 'snet-app', sub: 'vnet-spoke-app' }], edges: [['dana', 'b2', 'create'], ['b1', 'sn', 'NIC'], ['b2', 'sn', '?', 'dashed']] },
  causes: [
    { id: 'link', text: 'לדנה יש הרשאה ליצור מכונות ב-RG-APP, אבל אין לה הרשאה לחבר כרטיס רשת ל-subnet שנמצא ב-RG-NETWORK.' },
    { id: 'group', text: 'דנה לא חברה בקבוצה שדרכה הצוות מקבל את ההרשאות, ולכן אין לה הרשאת פריסה ב-RG-APP.' },
    { id: 'policy', text: 'מדיניות Azure Policy חוסמת את הגודל או האזור של המכונה.' },
    { id: 'quota', text: 'מכסת ה-vCPU של המנוי באזור westeurope מוצתה.' },
    { id: 'lock', text: 'נעילת ReadOnly על RG-APP חוסמת כל כתיבה.' },
    { id: 'ips', text: 'ב-snet-app נגמרו כתובות IP פנויות.' },
  ],
  tools: [
    { id: 'act', label: 'Activity Log: פעולות שנכשלו ב-RG-APP', cmd: () => ACT_FAILED('RG-APP'), tags: ['activity-log'] },
    { id: 'ra', label: 'ההרשאות של דנה (כולל דרך קבוצות)', cmd: () => `az role assignment list --assignee ${UPN('dana')} --all --include-groups -o table`, tags: ['ra-list'] },
    { id: 'grp', label: 'חברי הקבוצה grp-app-devops', cmd: () => 'az ad group member list -g grp-app-devops -o table', tags: ['ad-group-members'] },
    { id: 'grpra', label: 'ההרשאות של הקבוצה grp-app-devops', cmd: () => 'az role assignment list --assignee grp-app-devops --all -o table', tags: ['ra-list'] },
    { id: 'snet', label: 'פרטי snet-app ב-RG-NETWORK', cmd: () => 'az network vnet subnet show -g RG-NETWORK --vnet-name vnet-spoke-app -n snet-app --query "{prefix:addressPrefix, usedIps:length(ipConfigurations), nsg:networkSecurityGroup.id}"', tags: ['subnet'] },
    { id: 'rd', label: 'מה כולל התפקיד Virtual Machine Contributor', cmd: () => 'az role definition list -n "Virtual Machine Contributor" --query "[0].permissions[0].actions" -o tsv', tags: ['role-def'] },
  ],
  fixes: [
    { id: 'addgrp', label: 'הוספת דנה לקבוצה grp-app-devops', cmd: () => `az ad group member add -g grp-app-devops --member-id ${UPN('dana')}` },
    { id: 'netsub', label: 'Network Contributor לדנה על snet-app בלבד', cmd: st => `az role assignment create --assignee ${UPN('dana')} --role "Network Contributor" --scope ${AZ.subnetId(AZ.find(st, T.vnet, 'vnet-spoke-app'), 'snet-app')}` },
    { id: 'vmc', label: 'Virtual Machine Contributor לדנה על RG-APP', cmd: st => `az role assignment create --assignee ${UPN('dana')} --role "Virtual Machine Contributor" --scope ${rgId(st, 'RG-APP')}` },
    { id: 'netrg', label: 'Network Contributor לדנה על כל RG-NETWORK', cmd: st => `az role assignment create --assignee ${UPN('dana')} --role "Network Contributor" --scope ${rgId(st, 'RG-NETWORK')}` },
    { id: 'contrib', label: 'Contributor לדנה על כל המנוי', cmd: st => `az role assignment create --assignee ${UPN('dana')} --role Contributor --scope ${AZ.subScope(st)}` },
  ],
  build(st, v, u) {
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP', 'westeurope', { CostCenter: 'RD-2040' });
    const nsg = AZ.mkNsg(st, 'RG-NETWORK', 'nsg-app', [['Allow-SSH-Office', 110, 'Inbound', 'Allow', 'Tcp', OFFICE + '/32', '22', '*']]);
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24', nsg }]);
    const sid = AZ.subnetId(vnet, 'snet-app');
    AZ.mkVm(st, 'RG-APP', 'vm-build01', { subnet: sid, ip: '10.10.2.4', size: 'Standard_D2s_v5', tags: { CostCenter: 'RD-2040' } });
    const roni = AZ.addUser(st, 'roni', 'Roni Katz', { jobTitle: 'DevOps Engineer', department: 'R&D' }); AZ.addUser(st, 'tal', 'Tal Amir', { jobTitle: 'DevOps Engineer', department: 'R&D' });
    const grp = AZ.addGroup(st, 'grp-app-devops', ['roni', 'tal'], { description: 'App team engineers' });
    AZ.assign(st, 'omer', 'Network Contributor', rgId(st, 'RG-NETWORK'), { createdOn: st.start - 300 * 864e5 });
    if (v.id === 'a') { AZ.assign(st, 'dana', 'Virtual Machine Contributor', rgId(st, 'RG-APP'), { createdOn: st.start - 6 * 864e5, description: 'Onboarding: app team VM access' }); grp.members.push(u.dana.id); AZ.assign(st, grp.id, 'Virtual Machine Contributor', rgId(st, 'RG-APP'), { createdOn: st.start - 200 * 864e5 }); }
    else { AZ.assign(st, grp.id, 'Virtual Machine Contributor', rgId(st, 'RG-APP'), { createdOn: st.start - 200 * 864e5 }); AZ.assign(st, grp.id, 'Network Contributor', sid, { createdOn: st.start - 200 * 864e5, description: 'Join app VMs to snet-app' }); u.dana.jobTitle = 'DevOps Engineer (new)'; }
    AZ.history(st, [[60 * 30, 'Microsoft.Compute/virtualMachines/write', 'Create or Update Virtual Machine', AZ.find(st, T.vm, 'vm-build01').id, UPN(v.id === 'a' ? 'omer' : 'roni')]]);
    at(st, 22, () => AZ.vmCreate(st, a1Req(st), { caller: u.dana.id, via: 'build' }));
    at(st, 19, () => AZ.vmCreate(st, a1Req(st), { caller: u.dana.id, via: 'build' }));
  },
  works: st => a1CanDeploy(st),
  verify(st) {
    const r = AZ.vmCreate(st, a1Req(st), { caller: AZ.principal(st, 'dana').id, via: 'verify', dryRun: true });
    return r.ok ? L.ok('פריסת vm-build02 בשם dana עוברת את בדיקת ההרשאות (validate).', ['ARM: all authorization checks passed for deployments/write, virtualMachines/write, networkInterfaces/write, subnets/join/action.']) : L.bad('פריסת vm-build02 בשם dana עדיין נכשלת.', [`(${r.error.code}) ${r.error.message}`]);
  },
  relevant: st => ['dana', 'grp-app-devops', 'group:' + AZ.principal(st, 'grp-app-devops').id, '/resourcegroups/rg-network', '/resourcegroups/rg-app', '/subscriptions/' + st.sub.id],
  risks: [danaRisk.owner, danaRisk.wideNet],
  hint1: 'התחילו מהשגיאה המדויקת: איזו פעולה (action) נכשלה, ועל איזה Scope. ה-Activity Log שומר גם ניסיונות שנכשלו.',
  variants: [
    { id: 'a', cause: 'link', key: ['activity-log', 'ra-list'],
      hints: ['פתחו את הודעת השגיאה המלאה: האם ה-action שחסר שייך ל-RG-APP, או ל-Scope אחר שהפריסה רק "מתחברת" אליו?', 'השגיאה היא LinkedAuthorizationFailed על Microsoft.Network/virtualNetworks/subnets/join/action ב-snet-app. ל-dana יש Virtual Machine Contributor רק על RG-APP.'],
      solution: ['netsub'],
      explain: { cause: 'דנה קיבלה Virtual Machine Contributor על RG-APP, וזה מספיק כדי ליצור את המכונה ואת כרטיס הרשת. אבל כרטיס הרשת מתחבר ל-snet-app שנמצא ב-RG-NETWORK, והחיבור דורש את הפעולה Microsoft.Network/virtualNetworks/subnets/join/action על ה-subnet עצמו.', why: 'ARM בודק הרשאות גם על משאבים "מקושרים" (linked scope). לכן השגיאה היא LinkedAuthorizationFailed ולא AuthorizationFailed: על המכונה יש הרשאה, על ה-subnet אין.', fix: ['az role assignment create --assignee dana@contosolab.onmicrosoft.com --role "Network Contributor" --scope <snet-app resource ID>', 'New-AzRoleAssignment -SignInName dana@contosolab.onmicrosoft.com -RoleDefinitionName "Network Contributor" -Scope $subnet.Id'], prevent: 'בהרשאה מינימלית אמיתית יוצרים תפקיד מותאם שכולל רק subnets/join/action ומקצים אותו על ה-subnet. Contributor על המנוי או Network Contributor על כל RG-NETWORK פותרים את התקלה אבל נותנים שליטה ברשת של כל הארגון.', wrong: 'Policy ומכסה מחזירות קודי שגיאה אחרים (RequestDisallowedByPolicy, OperationNotAllowed). נעילה מחזירה ScopeLocked.' } },
    { id: 'b', cause: 'group', key: ['ad-group-members', 'ra-list'],
      hints: ['בדקו מאיפה דנה אמורה לקבל הרשאות: הקצאה ישירה, או קבוצה של הצוות?', 'כל ההרשאות של הצוות מוקצות לקבוצה grp-app-devops (VM Contributor על RG-APP ו-Network Contributor על snet-app). דנה לא מופיעה ברשימת החברים.'],
      root: st => AZ.principal(st, 'grp-app-devops').members.includes(AZ.principal(st, 'dana').id),
      solution: ['addgrp'],
      explain: { cause: 'דנה הצטרפה לצוות השבוע, אבל לא נוספה לקבוצה grp-app-devops. כל ההרשאות של הצוות מוקצות לקבוצה, ולכן לדנה אין שום הרשאה ב-RG-APP. הבדיקה הראשונה שנכשלת היא Microsoft.Resources/deployments/write.', why: 'הרשאות RBAC מצטברות מכל ההקצאות של המשתמש ושל הקבוצות שהוא חבר בהן. בלי חברות בקבוצה, אין ירושה של אף הקצאה.', fix: ['az ad group member add -g grp-app-devops --member-id dana@contosolab.onmicrosoft.com', 'Add-AzADGroupMember -TargetGroupDisplayName grp-app-devops -MemberUserPrincipalName dana@contosolab.onmicrosoft.com'], prevent: 'הקצאות ישירות למשתמש עוקפות את מודל הקבוצות: קשה לעקוב אחריהן, והן נשארות גם כשהעובד עובר תפקיד. Onboarding תקין מוסיף לקבוצה, וחברות דינמית ב-Entra ID יכולה לעשות זאת אוטומטית לפי מחלקה.', wrong: 'הקצאה ישירה לדנה "עובדת", אבל לא פותרת את הבעיה בתהליך. Contributor על המנוי הוא הרשאה רחבה בהרבה מהנדרש.' } },
  ],
});

/* ---------------------------------------------------------------- A2 ---------------------------------------------------------------- */
const OPERATOR = 'Contoso VM Operator';
const restartAct = 'Microsoft.Compute/virtualMachines/restart/action';
function a2Can(st) { const y = AZ.principal(st, 'yossi').id; const vm = AZ.find(st, T.vm, 'vm-app02'); return AZ.rbac(st, y, restartAct, vm.id).allowed && !AZ.lockCheck(st, vm.id, 'action'); }
AZ.defLab({
  id: 'A2', domain: 'A', level: 2, minutes: 12,
  title: 'יוסי רואה את המכונה אבל לא יכול לאתחל אותה',
  skills: ['Interpret access assignments', 'Create and manage custom roles', 'Assign roles at different scopes'],
  ticket: { id: 'INC0041907', from: 'יוסי כהן · תמיכת אפליקציות (כונן)', priority: 'P2', opened: 'היום, 02:40', text: 'שירות ההזמנות על vm-app02 תקוע ואני צריך לאתחל את המכונה לפי נוהל הכוננות. אני רואה את המכונה בפורטל, אבל Restart נכשל. על vm-app01 זה עבד לי בשבוע שעבר.', quote: 'Failed to restart virtual machine \'vm-app02\'. Error: The client \'yossi@contosolab.onmicrosoft.com\' … does not have authorization to perform action …' },
  org: 'צוות התמיכה של Contoso מקבל הרשאות תפעול למכונות האפליקציה: הפעלה, כיבוי ואתחול, בלי יכולת למחוק או לשנות הגדרות. לכל אנשי IT יש Reader על המנוי כדי לראות משאבים.',
  env: [['Subscription', 'Contoso-Prod'], ['Resource group', 'RG-APP'], ['מכונות', 'vm-app01, vm-app02 (נבנתה מחדש לפני שבועיים)'], ['קבוצה', 'grp-it-support (Reader על המנוי)'], ['המבקש', 'yossi@contosolab.onmicrosoft.com']],
  diagram: { w: 720, h: 210, groups: [{ label: 'Subscription Contoso-Prod', x: 10, y: 10, w: 700, h: 190, kind: 'sub' }, { label: 'RG-APP', x: 260, y: 50, w: 430, h: 135, kind: 'rg' }], nodes: [{ id: 'y', x: 110, y: 120, kind: 'user', label: 'yossi', sub: 'grp-it-support' }, { id: 'v2', x: 380, y: 120, kind: 'vm', label: 'vm-app02' }, { id: 'v1', x: 570, y: 120, kind: 'vm', label: 'vm-app01' }], edges: [['y', 'v2', 'Restart ✘', 'dashed']] },
  causes: [
    { id: 'scope', text: 'ההרשאה התפעולית של יוסי מוקצית רק על vm-app01, ולא כוללת את vm-app02.' },
    { id: 'custom', text: 'התפקיד המותאם שדרכו יוסי מקבל הרשאות תפעול לא כולל את פעולת ה-restart.' },
    { id: 'lock', text: 'נעילת ReadOnly על RG-APP חוסמת פעולות POST כמו restart.' },
    { id: 'reader', text: 'ה-Reader שמוקצה ברמת המנוי "גובר" על הרשאות כתיבה ב-Scope נמוך יותר.' },
    { id: 'dealloc', text: 'vm-app02 במצב Deallocated, ולכן אי אפשר לאתחל אותה.' },
  ],
  tools: [
    { id: 'act', label: 'Activity Log: פעולות שנכשלו ב-RG-APP', cmd: () => ACT_FAILED('RG-APP'), tags: ['activity-log'] },
    { id: 'ra', label: 'ההרשאות של יוסי (כולל קבוצות)', cmd: () => `az role assignment list --assignee ${UPN('yossi')} --all --include-groups -o table`, tags: ['ra-list'] },
    { id: 'rd', label: `הגדרת התפקיד "${OPERATOR}"`, cmd: () => `az role definition list -n "${OPERATOR}" --query "[0].{name:roleName, type:roleType, actions:permissions[0].actions}"`, tags: ['role-def'] },
    { id: 'lock', label: 'נעילות ב-RG-APP', cmd: () => 'az lock list -g RG-APP -o table', tags: ['lock-list'] },
    { id: 'vms', label: 'מצב המכונות ב-RG-APP', cmd: () => 'az vm list -g RG-APP -d -o table', tags: ['vm-list'] },
  ],
  fixes: [
    { id: 'vmc2', label: 'VM Contributor ליוסי על vm-app02', cmd: st => `az role assignment create --assignee ${UPN('yossi')} --role "Virtual Machine Contributor" --scope ${AZ.find(st, T.vm, 'vm-app02').id}` },
    { id: 'oprg', label: `"${OPERATOR}" ליוסי על RG-APP`, cmd: st => `az role assignment create --assignee ${UPN('yossi')} --role "${OPERATOR}" --scope ${rgId(st, 'RG-APP')}` },
    { id: 'roleupd', label: `הוספת restart/action לתפקיד "${OPERATOR}"`, cmd: () => `az role definition update --role-definition '{"Name":"${OPERATOR}","Actions":["Microsoft.Compute/virtualMachines/read","Microsoft.Compute/virtualMachines/start/action","Microsoft.Compute/virtualMachines/restart/action","Microsoft.Compute/virtualMachines/deallocate/action","Microsoft.Compute/virtualMachines/powerOff/action","Microsoft.Resources/subscriptions/resourceGroups/read"]}'` },
    { id: 'contribrg', label: 'Contributor ליוסי על RG-APP', cmd: st => `az role assignment create --assignee ${UPN('yossi')} --role Contributor --scope ${rgId(st, 'RG-APP')}` },
    { id: 'ownersub', label: 'Owner ליוסי על המנוי', cmd: st => `az role assignment create --assignee ${UPN('yossi')} --role Owner --scope ${AZ.subScope(st)}` },
  ],
  build(st, v, u) {
    AZ.ensureRg(st, 'RG-NETWORK'); AZ.ensureRg(st, 'RG-APP', 'westeurope', { CostCenter: 'RD-2040' });
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24' }]);
    const v1 = AZ.mkVm(st, 'RG-APP', 'vm-app01', { subnet: AZ.subnetId(vnet, 'snet-app'), ip: '10.10.2.4', size: 'Standard_D2s_v5' });
    const v2 = AZ.mkVm(st, 'RG-APP', 'vm-app02', { subnet: AZ.subnetId(vnet, 'snet-app'), ip: '10.10.2.5', size: 'Standard_D2s_v5', ageDays: 14 });
    const g = AZ.addGroup(st, 'grp-it-support', ['yossi', 'avi'], { description: 'IT support and NOC' });
    AZ.assign(st, g.id, 'Reader', AZ.subScope(st), { createdOn: st.start - 500 * 864e5 });
    AZ.addRole(st, OPERATOR, { description: 'Start, stop and restart VMs. No delete, no configuration changes.', actions: ['Microsoft.Compute/virtualMachines/read', 'Microsoft.Compute/virtualMachines/start/action', 'Microsoft.Compute/virtualMachines/deallocate/action', 'Microsoft.Compute/virtualMachines/powerOff/action', 'Microsoft.Resources/subscriptions/resourceGroups/read'].concat(v.id === 'a' ? [restartAct] : []) });
    if (v.id === 'a') AZ.assign(st, 'yossi', OPERATOR, v1.id, { createdOn: st.start - 40 * 864e5, description: 'On-call: orders VM' });
    else AZ.assign(st, 'yossi', OPERATOR, rgId(st, 'RG-APP'), { createdOn: st.start - 40 * 864e5, description: 'On-call: app VMs' });
    if (v.id === 'a') AZ.history(st, [[60 * 24 * 7, 'Microsoft.Compute/virtualMachines/restart/action', 'Restart Virtual Machine', v1.id, UPN('yossi')], [60 * 24 * 14, 'Microsoft.Compute/virtualMachines/write', 'Create or Update Virtual Machine', v2.id, UPN('dana')]]);
    else AZ.history(st, [[60 * 24 * 7, 'Microsoft.Compute/virtualMachines/start/action', 'Start Virtual Machine', v1.id, UPN('yossi')]]);
    at(st, 18, () => AZ.vmPower(st, v2, 'restart', { caller: u.yossi.id, rbac: { action: restartAct, scope: v2.id }, via: 'build' }));
    at(st, 16, () => AZ.vmPower(st, v2, 'restart', { caller: u.yossi.id, rbac: { action: restartAct, scope: v2.id }, via: 'build' }));
  },
  works: st => a2Can(st),
  verify(st) {
    const vm = AZ.find(st, T.vm, 'vm-app02');
    const r = AZ.vmPower(st, vm, 'restart', { caller: AZ.principal(st, 'yossi').id, rbac: { action: restartAct, scope: vm.id }, via: 'verify' });
    return r.ok ? L.ok('יוסי הצליח לאתחל את vm-app02.', ['Restart Virtual Machine — Succeeded (caller yossi@contosolab.onmicrosoft.com)']) : L.bad('האתחול בשם יוסי עדיין נכשל.', [`(${r.error.code}) ${r.error.message}`]);
  },
  relevant: st => ['yossi', 'vm-app02', 'vm-app01', '/resourcegroups/rg-app', 'roledefinitions'],
  risks: [{ id: 'yossi-broad', penalty: 15, label: 'יוסי קיבל Contributor או Owner. תפקיד כונן צריך רק הפעלה, כיבוי ואתחול, לא מחיקה ושינוי הגדרות.', test: (st, init) => { const y = AZ.principal(st, 'yossi').id; return st.ra.some(a => a.principalId === y && ['Owner', 'Contributor', 'User Access Administrator'].includes(a.roleDefinitionName) && !init.ra.some(b => b.name === a.name)); } }],
  hint1: 'השגיאה אומרת איזו פעולה חסרה ועל איזה Scope. השוו את זה למה שההקצאות של יוסי באמת מכסות.',
  variants: [
    { id: 'a', cause: 'scope', key: ['ra-list', 'activity-log'],
      hints: ['בדקו בעמודת Scope של ההקצאות של יוסי: על מה בדיוק התפקיד התפעולי מוקצה?', `התפקיד "${OPERATOR}" מוקצה ליוסי על המשאב vm-app01 בלבד. vm-app02 נבנתה מחדש ולא קיבלה הקצאה.`],
      root: st => { const y = AZ.principal(st, 'yossi').id; return st.ra.some(a => a.principalId === y && a.roleDefinitionName === OPERATOR && AZ.scopeCovers(a.scope, AZ.find(st, T.vm, 'vm-app02').id)); },
      solution: ['oprg'],
      explain: { cause: `יוסי קיבל את "${OPERATOR}" על vm-app01 בלבד (Scope ברמת משאב). vm-app02 נבנתה מחדש לפני שבועיים ולא קיבלה הקצאה, ולכן restart עליה נכשל. Reader ברמת המנוי מאפשר לו לראות אותה, וזה מה שמבלבל.`, why: 'הרשאה ב-Scope של משאב חלה רק על המשאב. כשהצורך הוא "כל מכונות האפליקציה", נכון להקצות על ה-Resource Group, כך שגם מכונות חדשות מכוסות.', fix: [`az role assignment create --assignee yossi@contosolab.onmicrosoft.com --role "${OPERATOR}" --scope /subscriptions/<sub>/resourceGroups/RG-APP`, `New-AzRoleAssignment -SignInName yossi@contosolab.onmicrosoft.com -RoleDefinitionName "${OPERATOR}" -ResourceGroupName RG-APP`], prevent: 'מקצים ברמת ה-RG לתפקידים תפעוליים, ובודקים הרשאות אחרי בנייה מחדש של משאבים. VM Contributor היה עובד, אבל הוא מאפשר גם מחיקה והרצת פקודות בתוך המכונה.', wrong: 'RBAC מצטבר: Reader לא "גובר" על הרשאות אחרות. אין כאן Deny assignment ואין נעילה.' } },
    { id: 'b', cause: 'custom', key: ['role-def'],
      hints: ['ההקצאה על RG-APP קיימת ומכסה את שתי המכונות. מה התפקיד הזה באמת מתיר?', `ברשימת ה-Actions של "${OPERATOR}" יש start ו-deallocate, אבל אין Microsoft.Compute/virtualMachines/restart/action.`],
      root: st => (st.roleDefs[OPERATOR].actions || []).some(a => AZ.wild(a, restartAct)),
      solution: ['roleupd'],
      explain: { cause: `התפקיד המותאם "${OPERATOR}" הוגדר עם start, deallocate ו-powerOff, אבל בלי restart/action. ההקצאה ליוסי על RG-APP תקינה, ובשבוע שעבר הוא רק הפעיל מכונה (start), לא אתחל.`, why: 'Restart היא פעולה נפרדת ב-Microsoft.Compute. תפקיד מותאם מתיר רק את מה שכתוב בו במפורש (או בתבנית * מתאימה).', fix: [`az role definition update --role-definition '{"Name":"${OPERATOR}","Actions":[… , "Microsoft.Compute/virtualMachines/restart/action"]}'`, '$r = Get-AzRoleDefinition "' + OPERATOR + '"; $r.Actions.Add("Microsoft.Compute/virtualMachines/restart/action"); Set-AzRoleDefinition -Role $r'], prevent: 'מתעדים את הפעולות שהתפקיד צריך ובודקים אותו מול הנוהל לפני שמשתמשים בו בכוננות. הקצאת VM Contributor הייתה עובדת, אבל מוסיפה מחיקה והרצת פקודות.', wrong: 'ההקצאה על ה-RG נכונה, אין נעילה, והמכונה פועלת.' } },
  ],
});

/* ---------------------------------------------------------------- A3 ---------------------------------------------------------------- */
const A3_SKUS = ['Standard_B2s', 'Standard_B2ms', 'Standard_D2s_v5', 'Standard_D4s_v5'];
function a3Vm(st) { return AZ.find(st, T.vm, 'vm-bi02', 'RG-APP'); }
AZ.defLab({
  id: 'A3', domain: 'A', level: 1, minutes: 12,
  title: 'הפריסה נחסמת בגלל Azure Policy',
  skills: ['Implement and manage Azure Policy', 'Manage resource groups', 'Apply and manage tags on resources'],
  ticket: { id: 'REQ0019344', from: 'דנה לוי · DevOps', priority: 'P3', opened: 'היום, 09:05', text: 'אני מנסה להקים את vm-bi02 (Ubuntu, עבור תהליך ה-ETL של צוות BI) ב-RG-APP, והפריסה נדחית עם שגיאת Policy. אני לא בטוחה מה בדיוק לא תקין. אפשר להקים אותה בשבילי לפי הכללים?', quote: 'InvalidTemplateDeployment: The template deployment … is not valid according to the validation procedure … RequestDisallowedByPolicy' },
  org: 'Contoso אוכפת ממשל עם Azure Policy: שמירת נתונים באזורי אירופה בלבד, תגית CostCenter על כל משאב ב-RG-APP לצורך חיוב פנימי, ורשימת גדלי מכונות מאושרים כדי לשלוט בעלויות.',
  env: [['Subscription', 'Contoso-Prod'], ['Resource group', 'RG-APP (CostCenter = RD-2040)'], ['רשת', 'vnet-spoke-app / snet-app ב-RG-NETWORK'], ['המכונה המבוקשת', 'vm-bi02, Ubuntu 22.04, בלי כתובת ציבורית'], ['המבקשת', 'dana@contosolab.onmicrosoft.com']],
  diagram: { w: 720, h: 210, groups: [{ label: 'Subscription · Policy: allowed-locations', x: 10, y: 10, w: 700, h: 190, kind: 'sub' }, { label: 'RG-APP · Policies: require-costcenter-tag, allowed-vm-skus', x: 40, y: 60, w: 400, h: 125, kind: 'rg' }, { label: 'RG-NETWORK', x: 470, y: 60, w: 220, h: 125, kind: 'rg' }], nodes: [{ id: 'bi', x: 240, y: 125, kind: 'vm', label: 'vm-bi02', dashed: true }, { id: 'sn', x: 580, y: 125, kind: 'subnet', label: 'snet-app' }], edges: [['bi', 'sn', '', 'dashed']] },
  causes: [
    { id: 'tag', text: 'בבקשת הפריסה חסרה התגית CostCenter שה-Policy מחייבת ב-RG-APP.' },
    { id: 'location', text: 'הפריסה כוונה לאזור שה-Policy של המנוי לא מתירה.' },
    { id: 'sku', text: 'גודל המכונה שנבחר לא נמצא ברשימת הגדלים המותרים.' },
    { id: 'rbac', text: 'לדנה אין הרשאת כתיבה ב-RG-APP.' },
    { id: 'quota', text: 'מכסת ה-vCPU באזור מוצתה.' },
  ],
  tools: [
    { id: 'act', label: 'Activity Log: הפריסות שנכשלו', cmd: () => ACT_FAILED('RG-APP'), tags: ['activity-log'] },
    { id: 'pol', label: 'Policies שחלות על RG-APP (כולל ירושה מהמנוי)', cmd: () => 'az policy assignment list -g RG-APP --disable-scope-strict-match -o table', tags: ['policy-list'] },
    { id: 'polp', label: 'הפרמטרים של כל Policy', cmd: () => 'az policy assignment list -g RG-APP --disable-scope-strict-match --query "[].{name:name, params:parameters}"', tags: ['policy-list'] },
    { id: 'rg', label: 'התגיות של RG-APP', cmd: () => 'az group show -n RG-APP --query tags', tags: ['rg'] },
    { id: 'usage', label: 'שימוש במכסות vCPU', cmd: () => 'az vm list-usage -l westeurope -o table', tags: ['vm-usage'] },
  ],
  fixes: [
    { id: 'deploy', label: 'פריסת vm-bi02 לפי כל הכללים', cmd: st => `az vm create -g RG-APP -n vm-bi02 --image Ubuntu2204 --size Standard_D4s_v5 --location westeurope --subnet ${AZ.subnetId(AZ.find(st, T.vnet, 'vnet-spoke-app'), 'snet-app')} --public-ip-address "" --nsg "" --tags CostCenter=RD-2040 --generate-ssh-keys` },
    { id: 'deploypub', label: 'פריסה מהירה עם ברירות המחדל של az vm create', cmd: () => 'az vm create -g RG-APP -n vm-bi02 --image Ubuntu2204 --size Standard_D2s_v5 --tags CostCenter=RD-2040 --generate-ssh-keys' },
    { id: 'dne', label: 'העברת require-costcenter-tag למצב DoNotEnforce', cmd: () => 'az policy assignment update -n require-costcenter-tag -g RG-APP --enforcement-mode DoNotEnforce' },
    { id: 'exempt', label: 'פטור (Exemption) מ-allowed-vm-skus ל-RG-APP', cmd: st => `az policy exemption create -n bi-exception --policy-assignment ${st.policies.find(p => p.name === 'allowed-vm-skus').id} -e Waiver -g RG-APP` },
    { id: 'delloc', label: 'מחיקת allowed-locations מהמנוי', cmd: () => 'az policy assignment delete -n allowed-locations' },
  ],
  build(st, v, u) {
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP', 'westeurope', { CostCenter: 'RD-2040' });
    const vnet = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-app', prefix: '10.10.2.0/24' }]);
    AZ.mkVm(st, 'RG-APP', 'vm-bi01', { subnet: AZ.subnetId(vnet, 'snet-app'), ip: '10.10.2.4', size: 'Standard_D2s_v5', tags: { CostCenter: 'RD-2040' } });
    AZ.assign(st, 'dana', 'Virtual Machine Contributor', rgId(st, 'RG-APP')); AZ.assign(st, 'dana', 'Network Contributor', AZ.subnetId(vnet, 'snet-app'));
    AZ.addPolicy(st, { name: 'allowed-locations', kind: 'allowedLocations', scope: AZ.subScope(st), params: { listOfAllowedLocations: ['westeurope', 'northeurope'] }, description: 'Data residency: EU regions only' });
    AZ.addPolicy(st, { name: 'require-costcenter-tag', kind: 'requireTag', scope: rgId(st, 'RG-APP'), params: { tagName: 'CostCenter' }, displayName: 'Require CostCenter tag on resources' });
    AZ.addPolicy(st, { name: 'allowed-vm-skus', kind: 'allowedVmSkus', scope: rgId(st, 'RG-APP'), params: { listOfAllowedSKUs: A3_SKUS } });
    const req = { rg: 'RG-APP', name: 'vm-bi02', size: v.id === 'c' ? 'Standard_E4s_v5' : 'Standard_D4s_v5', location: v.id === 'b' ? 'eastus' : 'westeurope', subnetId: AZ.subnetId(vnet, 'snet-app'), tags: v.id === 'a' ? {} : { CostCenter: 'RD-2040' }, os: 'Linux' };
    at(st, 25, () => AZ.vmCreate(st, req, { caller: u.dana.id, via: 'build' }));
    at(st, 21, () => AZ.vmCreate(st, req, { caller: u.dana.id, via: 'build' }));
  },
  works(st) { const vm = a3Vm(st); return !!vm && vm.power === 'running' && st.policies.length === 3; },
  verify(st) {
    const vm = a3Vm(st);
    if (!vm) return L.bad('vm-bi02 לא קיימת ב-RG-APP.');
    const lines = [`vm-bi02: ${AZ.powerText(vm)}, ${vm.hardwareProfile.vmSize}, ${vm.location}, tags: ${JSON.stringify(vm.tags)}`, `Policies in place: ${st.policies.map(p => p.name + (p.enforcementMode === 'DoNotEnforce' ? ' (DoNotEnforce)' : '')).join(', ')}`];
    return this.works(st) ? L.ok('vm-bi02 פועלת והמדיניות נשארה במקומה.', lines) : L.bad('הדרישה לא הושלמה.', lines);
  },
  relevant: () => ['vm-bi02', 'rg-app', 'policyassignments', 'policyexemptions'],
  risks: [{ id: 'exemption', penalty: 10, label: 'יצרתם פטור (Exemption) מ-Policy. פטור מתאים לחריגה מאושרת ומתועדת, לא לעקיפת כלל בגלל פריסה אחת.', test: (st, init) => st.exemptions.length > init.exemptions.length }],
  hint1: 'בשגיאת RequestDisallowedByPolicy מופיע שם ה-Policy assignment שחסם. מצאו אותו, ובדקו מה הוא דורש.',
  variants: [
    { id: 'a', cause: 'tag', key: ['activity-log', 'policy-list'], hints: ['בהודעה המלאה ב-Activity Log מופיע policyAssignment name. איזה?', 'זו require-costcenter-tag: כל משאב ב-RG-APP חייב תגית CostCenter. הפריסה של דנה נשלחה בלי תגיות. הערך של RG-APP הוא RD-2040.'], solution: ['deploy'],
      explain: { cause: 'ה-Policy require-costcenter-tag (Require a tag on resources, אפקט Deny) חלה על RG-APP. הפריסה של דנה נשלחה בלי תגית CostCenter, ולכן ARM דחה אותה כבר בשלב ה-validation.', why: 'אפקט Deny נבדק לפני יצירת המשאב. התגית צריכה להיות על כל משאב שנוצר (מכונה, NIC, דיסק), ו-az vm create --tags מעביר אותה לכולם.', fix: ['az vm create -g RG-APP -n vm-bi02 --image Ubuntu2204 --size Standard_D4s_v5 --subnet <snet-app ID> --public-ip-address "" --nsg "" --tags CostCenter=RD-2040'], prevent: 'Policy עם אפקט Modify או "Inherit a tag from the resource group" יכולה להוסיף את התגית אוטומטית, בלי לחסום. DoNotEnforce או מחיקת ה-Policy פותרים את התקלה על ידי ביטול הבקרה.', wrong: 'לדנה יש הרשאות (השגיאה היא Policy, לא AuthorizationFailed), והמכסה לא מוזכרת בשגיאה.' } },
    { id: 'b', cause: 'location', key: ['activity-log', 'policy-list'], hints: ['איזה policyAssignment מופיע בשגיאה? הוא מוגדר על RG-APP או על המנוי?', 'זו allowed-locations ברמת המנוי: רק westeurope ו-northeurope. דנה העתיקה תבנית עם location=eastus.'], solution: ['deploy'],
      explain: { cause: 'ה-Policy allowed-locations מוקצית ברמת המנוי ומתירה רק westeurope ו-northeurope. הפריסה של דנה כוונה ל-eastus (תבנית שהועתקה מפרויקט אחר).', why: 'Policy שמוקצית על המנוי חלה בירושה על כל ה-Resource Groups. az policy assignment list -g RG-APP בלי --disable-scope-strict-match מראה רק את מה שמוקצה ישירות על ה-RG, ולכן קל לפספס אותה.', fix: ['az vm create … --location westeurope …'], prevent: 'מגדירים ברירת מחדל לאזור בתבניות ובסקריפטים, ובודקים az policy assignment list --disable-scope-strict-match לפני פריסה ב-RG חדש.', wrong: 'מחיקת allowed-locations מבטלת דרישת רגולציה של שמירת נתונים באירופה.' } },
    { id: 'c', cause: 'sku', key: ['activity-log', 'policy-list'], hints: ['השגיאה מצביעה על allowed-vm-skus. מה הפרמטר listOfAllowedSKUs שלה?', 'מותרים רק B2s, B2ms, D2s_v5 ו-D4s_v5. דנה ביקשה Standard_E4s_v5. D4s_v5 הוא הגודל המותר הקרוב ביותר.'], solution: ['deploy'],
      explain: { cause: 'ה-Policy allowed-vm-skus על RG-APP מתירה רק Standard_B2s, B2ms, D2s_v5 ו-D4s_v5. דנה ביקשה Standard_E4s_v5 (זיכרון מוגבר), שלא ברשימה.', why: 'הבדיקה היא על השדה vmSize של המשאב. כל גודל שלא מופיע ברשימה נחסם, גם אם יש מכסה פנויה.', fix: ['az vm create … --size Standard_D4s_v5 …'], prevent: 'אם יש צורך עסקי אמיתי בגודל אחר, מבקשים לעדכן את הרשימה דרך בעלי ה-Policy. Exemption חד-פעמי מסתיר את הצורך במקום לפתור אותו.', wrong: 'השגיאה היא Policy, לא מכסה ולא הרשאות.' } },
  ],
});

/* ---------------------------------------------------------------- A4 ---------------------------------------------------------------- */
AZ.defLab({
  id: 'A4', domain: 'A', level: 1, minutes: 10,
  title: 'מחיקה מאושרת נחסמת',
  skills: ['Configure resource locks', 'Manage resource groups'],
  ticket: { id: 'CHG0031118', from: 'עומר בן-דוד · צוות רשת', priority: 'P4', opened: 'אתמול, 16:30', text: 'שינוי CHG0031118 אושר: למחוק את pip-old-test (כתובת ציבורית של סביבת בדיקות ישנה של שותף). השותף עבר לכתובת החדשה. המחיקה נכשלת עם ScopeLocked. אני לא רוצה לפגוע בהגנות על שאר הרשת, רק להשלים את השינוי.', quote: "The scope '…/publicIPAddresses/pip-old-test' cannot perform delete operation because following scope(s) are locked: …" },
  org: 'משאבי הרשת המשותפים של Contoso מוגנים בנעילות מפני מחיקה בטעות. מחיקה מאושרת מבוצעת לפי נוהל: מסירים נעילה רק לזמן השינוי ומחזירים אותה מיד אחריו.',
  env: [['Subscription', 'Contoso-Prod'], ['Resource group', 'RG-NETWORK'], ['המשאב למחיקה', 'pip-old-test (Public IP, לא משויך)'], ['המבקש', 'omer@contosolab.onmicrosoft.com (Network Contributor)']],
  diagram: { w: 720, h: 190, groups: [{ label: 'RG-NETWORK', x: 20, y: 20, w: 680, h: 160, kind: 'rg' }], nodes: [{ id: 'hub', x: 140, y: 100, kind: 'vnet', label: 'vnet-hub' }, { id: 'pip', x: 360, y: 100, kind: 'pip', label: 'pip-old-test', sub: '20.71.44.90' }, { id: 'pip2', x: 560, y: 100, kind: 'pip', label: 'pip-vpn-gw' }], edges: [] },
  causes: [
    { id: 'rglock', text: 'נעילת CanNotDelete שהוגדרה על RG-NETWORK עוברת בירושה לכתובת.' },
    { id: 'reslock', text: 'נעילת CanNotDelete הוגדרה ישירות על המשאב pip-old-test.' },
    { id: 'inuse', text: 'הכתובת עדיין משויכת לכרטיס רשת, ולכן אי אפשר למחוק אותה.' },
    { id: 'rbac', text: 'לעומר אין הרשאת delete על משאבי רשת.' },
    { id: 'policy', text: 'Policy עם אפקט Deny חוסמת מחיקה של כתובות ציבוריות.' },
  ],
  tools: [
    { id: 'act', label: 'Activity Log: פעולות שנכשלו ב-RG-NETWORK', cmd: () => ACT_FAILED('RG-NETWORK'), tags: ['activity-log'] },
    { id: 'reslock', label: 'נעילות על המשאב pip-old-test', cmd: () => 'az lock list -g RG-NETWORK --resource pip-old-test --resource-type Microsoft.Network/publicIPAddresses -o table', tags: ['lock-list'] },
    { id: 'rglock', label: 'נעילות ב-RG-NETWORK', cmd: () => 'az lock list -g RG-NETWORK -o table', tags: ['lock-list'] },
    { id: 'pip', label: 'פרטי pip-old-test', cmd: () => 'az network public-ip show -g RG-NETWORK -n pip-old-test --query "{ip:ipAddress, attachedTo:ipConfiguration.id}"', tags: ['pip'] },
    { id: 'ra', label: 'ההרשאות של עומר', cmd: () => `az role assignment list --assignee ${UPN('omer')} --all -o table`, tags: ['ra-list'] },
  ],
  fixes: [
    { id: 'rmrg', label: 'הסרת הנעילה מ-RG-NETWORK', cmd: () => 'az lock delete -n lock-network-nodelete -g RG-NETWORK' },
    { id: 'rmres', label: 'הסרת הנעילה מ-pip-old-test', cmd: () => 'az lock delete -n keep-partner-whitelist -g RG-NETWORK --resource pip-old-test --resource-type Microsoft.Network/publicIPAddresses' },
    { id: 'del', label: 'מחיקת pip-old-test', cmd: () => 'az network public-ip delete -g RG-NETWORK -n pip-old-test' },
    { id: 'readd', label: 'החזרת נעילת CanNotDelete ל-RG-NETWORK', cmd: () => 'az lock create -n lock-network-nodelete -t CanNotDelete -g RG-NETWORK --notes "Shared network. Protected per policy NET-07."' },
  ],
  build(st, v) {
    AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' });
    const hub = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-hub', ['10.0.0.0/16'], [{ name: 'GatewaySubnet', prefix: '10.0.255.0/27' }]);
    AZ.mkPip(st, 'RG-NETWORK', 'pip-vpn-gw', '20.71.40.200');
    const pip = AZ.mkPip(st, 'RG-NETWORK', 'pip-old-test', '20.71.44.90', { tags: { Owner: 'partner-integration', Env: 'test' } });
    AZ.assign(st, 'omer', 'Network Contributor', rgId(st, 'RG-NETWORK'), { createdOn: st.start - 300 * 864e5 });
    if (v.id === 'a') AZ.addLock(st, 'lock-network-nodelete', 'CanNotDelete', rgId(st, 'RG-NETWORK'), 'Shared network. Protected per policy NET-07.', { createdOn: st.start - 200 * 864e5, createdBy: UPN('noa') });
    else { AZ.addLock(st, 'keep-partner-whitelist', 'CanNotDelete', pip.id, 'Partner whitelist uses this IP. Do not delete without CHG.', { createdOn: st.start - 150 * 864e5, createdBy: UPN('omer') }); }
    at(st, 60 * 15, () => AZ.resDelete(st, pip, { caller: AZ.principal(st, 'omer').id, via: 'build' }));
  },
  works: st => !AZ.find(st, T.pip, 'pip-old-test'),
  verify(st) { const pip = AZ.find(st, T.pip, 'pip-old-test'); const lk = st.locks.map(l => `${l.name} (${l.level}) on ${l.scope.split('/').slice(-2).join('/')}`); return pip ? L.bad('pip-old-test עדיין קיים.', ['Locks: ' + (lk.join('; ') || 'none')]) : L.ok('pip-old-test נמחק.', ['Locks now: ' + (lk.join('; ') || 'none')]); },
  relevant: () => ['pip-old-test', 'rg-network'],
  allowDelete: ['pip-old-test'],
  risks: [{ id: 'lock-not-restored', penalty: 15, final: true, label: 'הנעילה על RG-NETWORK לא הוחזרה. כל משאבי הרשת המשותפים נשארו בלי הגנה מפני מחיקה.', test: (st, init) => init.locks.some(l => /resourceGroups\/RG-NETWORK$/i.test(l.scope)) && !st.locks.some(l => /resourceGroups\/RG-NETWORK$/i.test(l.scope) && l.level !== 'none') }],
  hint1: 'הודעת ScopeLocked אומרת איזה Scope נעול. השוו אותו ל-Scope של המשאב שמנסים למחוק.',
  variants: [
    { id: 'a', cause: 'rglock', key: ['activity-log', 'lock-list'], hints: ['האם az lock list על המשאב עצמו מראה משהו? איזה Scope מופיע בהודעת השגיאה?', 'הנעילה lock-network-nodelete מוגדרת על RG-NETWORK, ולכן היא לא מופיעה ברשימת הנעילות של המשאב. מסירים, מוחקים, ומחזירים אותה.'], root: st => st.locks.some(l => /resourceGroups\/RG-NETWORK$/i.test(l.scope) && l.level === 'CanNotDelete'), solution: ['rmrg', 'del', 'readd'],
      explain: { cause: 'הנעילה lock-network-nodelete (CanNotDelete) מוגדרת על RG-NETWORK, וחלה בירושה על כל המשאבים בתוכו, כולל pip-old-test.', why: 'נעילות חלות על ה-Scope שלהן ועל כל מה שמתחתיו, גם על Owner. az lock list עם --resource מציג רק נעילות שהוגדרו על המשאב עצמו, ולכן "אין נעילות" שם לא מוכיח כלום.', fix: ['az lock delete -n lock-network-nodelete -g RG-NETWORK', 'az network public-ip delete -g RG-NETWORK -n pip-old-test', 'az lock create -n lock-network-nodelete -t CanNotDelete -g RG-NETWORK'], prevent: 'מתעדים בכל שינוי את שלב החזרת הנעילה, ובודקים בסוף עם az lock list -g. בלי הנעילה, מחיקה בטעות של ה-VNet המשותף הייתה עוברת.', wrong: 'השגיאה היא ScopeLocked, לא AuthorizationFailed ולא InUse, ולא מוזכרת בה Policy.' } },
    { id: 'b', cause: 'reslock', key: ['activity-log', 'lock-list'], hints: ['איזה Scope מופיע בהודעת השגיאה: ה-RG או המשאב עצמו?', 'הנעילה keep-partner-whitelist מוגדרת ישירות על pip-old-test. השינוי מאושר והשותף עבר כתובת, אז אפשר להסיר אותה ולמחוק.'], solution: ['rmres', 'del'],
      explain: { cause: 'עומר עצמו הגדיר לפני כמה חודשים נעילת CanNotDelete בשם keep-partner-whitelist ישירות על pip-old-test, כדי שאף אחד לא ימחק כתובת שהשותף אישר אצלו.', why: 'נעילה על משאב חוסמת מחיקה שלו גם לבעלי הרשאות מלאות. ההודעה ScopeLocked מצביעה על ה-Scope הנעול: כאן זה המשאב עצמו.', fix: ['az lock delete -n keep-partner-whitelist -g RG-NETWORK --resource pip-old-test --resource-type Microsoft.Network/publicIPAddresses', 'az network public-ip delete -g RG-NETWORK -n pip-old-test'], prevent: 'הערה (notes) על הנעילה עם מספר השינוי עוזרת להבין למה היא קיימת ומתי מותר להסיר אותה.', wrong: 'אין כאן נעילה על ה-RG, אז אין מה להחזיר. הכתובת לא משויכת לכרטיס רשת.' } },
  ],
});
})(typeof window !== 'undefined' ? window : globalThis);
