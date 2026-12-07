/* az-ps.js: Az PowerShell cmdlets for the simulated Cloud Shell (PowerShell 7).
   Same lab state as the az CLI, so a change made with either tool shows up in the other.
   Az.Network follows the real get / modify-locally / Set-* pattern: Add-AzNetworkSecurityRuleConfig
   only changes the object in memory, and nothing reaches "Azure" until Set-AzNetworkSecurityGroup. */
(function (G) {
'use strict';
const PSX = G.PSX, AZ = G.AZ;
if (!PSX || !AZ || !PSX._defCore) return;
const { mk, toStr, toArr, lc, PSError, getProp, Hashtable, isObj } = PSX;
const P = PSX._P, VIEWS = PSX.VIEWS;
const T = AZ.T;

/* ================= registration and errors ================= */
AZ.PS = { list: [] };
const STATUS = { ResourceNotFound: [404, 'Not Found'], ResourceGroupNotFound: [404, 'Not Found'], NotFound: [404, 'Not Found'], ParentResourceNotFound: [404, 'Not Found'], AuthorizationFailed: [403, 'Forbidden'], LinkedAuthorizationFailed: [403, 'Forbidden'], RequestDisallowedByPolicy: [403, 'Forbidden'], InvalidTemplateDeployment: [400, 'Bad Request'], ScopeLocked: [409, 'Conflict'], Conflict: [409, 'Conflict'], OperationNotAllowed: [409, 'Conflict'], RoleAssignmentExists: [409, 'Conflict'], Forbidden: [403, 'Forbidden'] };
function armErr(c, st, e) {
  const [sc, rp] = STATUS[e.code] || [400, 'Bad Request'];
  const lines = [String(e.message).split('\n')[0], `ErrorCode: ${e.code}`, `ErrorMessage: ${e.message}`];
  if (e.details && e.details.length) lines.push(`ErrorTarget: ${e.details[0].target || ''}`, `Details: (${e.details[0].code}) ${e.details[0].message}`); else lines.push('ErrorTarget: ');
  lines.push(`StatusCode: ${sc}`, `ReasonPhrase: ${rp}`, `OperationID : ${AZ.guid('op:' + e.code + (st ? st.clock : 0))}`);
  return new PSError(lines.join('\n'), { cmd: c.def.name, category: 'CloseError', errorId: e.code, exType: 'Microsoft.Rest.Azure.CloudException', terminating: true, note: e.noteHe || null });
}
function azdef(name, module, spec) {
  const run = spec.run;
  PSX._defCore(name, Object.assign(spec, {
    module, ns: 'Microsoft.Azure.Commands.' + module.replace(/^Az\./, ''),
    run(c) {
      const st = c.env.az;
      if (!st && !spec.noLogin) throw c.fail('Run Connect-AzAccount to login.', { category: 'CloseError', errorId: 'Microsoft.Azure.Commands.Common.Authentication.AuthenticationException', exType: 'Microsoft.Azure.Commands.Common.Exceptions.AzPSApplicationException', note: 'המסוף הזה מחובר לדומיין corp.local, לא ל-Azure. פקודות Az רצות ב-Cloud Shell של מסלול AZ-104.' });
      let out;
      try { out = run(c, st); }
      catch (e) {
        if (e instanceof PSError) { if (st) AZ.emit(st, { kind: 'cmd', cli: 'ps', path: name, tag: spec.tag, write: !!spec.write, ok: false, error: e.errorId }); throw e; }
        if (e && e.code) { if (st) AZ.emit(st, { kind: 'cmd', cli: 'ps', path: name, tag: spec.tag, write: !!spec.write, ok: false, error: e.code }); throw armErr(c, st, e); }
        throw e;
      }
      if (st && !c._noEmit) AZ.emit(st, { kind: 'cmd', cli: 'ps', path: name, tag: spec.tag, write: !!spec.write, ok: true, args: psArgs(c.p) });
      return out;
    },
  }));
  AZ.PS.list.push(name);
}
function need(c, ...names) { const miss = names.filter(n => !c.has(n) || c.p[n] == null || c.p[n] === ''); if (miss.length) throw c.fail(`Cannot process command because of one or more missing mandatory parameters: ${miss.join(' ')}.`, { category: 'InvalidArgument', errorId: 'MissingMandatoryParameter', exType: 'ParameterBindingException', note: `חסר פרמטר חובה: ${miss.map(x => '-' + x).join(', ')}. במסוף הזה אין שאלה אינטראקטיבית, לכן כותבים את כל פרמטרי החובה בשורה.` }); }
/* the identifying parameters of a call, so two checks on different resources count as two */
function psArgs(p) { const o = {}; for (const [k, v] of Object.entries(p || {})) { if (v == null) continue; if (['string', 'number', 'boolean'].includes(typeof v)) o[k] = v; else if (Array.isArray(v) && v.every(x => typeof x === 'string')) o[k] = v.join(','); } return o; }
function okOr(r) { if (!r.ok) { const e = AZ.err(r.error.code, r.error.message); if (r.error.details) e.details = r.error.details; if (r.error.noteHe) e.noteHe = r.error.noteHe; throw e; } return r; }
const notFound = (type, name, rg) => AZ.err('ResourceNotFound', `The Resource '${type}/${name}' under resource group '${rg}' was not found. For more details please go to https://aka.ms/ARMResourceNotFoundFix`);
const rgNotFound = rg => AZ.err('ResourceGroupNotFound', `Resource group '${rg}' could not be found.`);
function checkRg(st, rg) { if (rg && !AZ.rg(st, rg)) throw rgNotFound(rg); }
function res(st, type, name, rg) { checkRg(st, rg); const r = String(name).startsWith('/') ? AZ.get(st, name) : AZ.find(st, type, name, rg); if (!r) throw notFound(type, String(name).split('/').pop(), rg || '?'); return r; }
function list(st, type, rg) { checkRg(st, rg); return AZ.all(st, type, rg).sort((a, b) => (lc(a.resourceGroup + a.name) < lc(b.resourceGroup + b.name) ? -1 : 1)); }
const yes = (c, what, target) => { if (c.p.Force) return true; c.host(`Confirm\n${what}\n[Y] Yes  [N] No  [S] Suspend  [?] Help (default is "Y"): N`); c.noteAfter(`בסימולציה אין שאלת אישור אינטראקטיבית, ולכן הפעולה לא בוצעה. כדי לאשר מראש מוסיפים ‎-Force‎. כך גם מגינים על פעולות הרסניות בסקריפט: רק -Force מפורש מבצע אותן.`); return false; };
function arr(v) { return toArr(v == null ? [] : v).flat(3).map(x => (isObj(x) ? x : toStr(x))).filter(x => x !== ''); }
function plain(v) {
  if (v instanceof Hashtable) { const o = {}; v.entries().forEach(e => { o[e.k] = plain(e.v); }); return o; }
  if (Array.isArray(v)) return v.map(plain);
  if (isObj(v)) { const o = {}; Object.keys(v).forEach(k => { o[k] = plain(v[k]); }); return o; }
  return v;
}
const idOf = v => (v == null ? null : isObj(v) ? toStr(getProp(v, 'Id') || getProp(v, 'ResourceId') || '') || null : toStr(v) || null);

/* ================= PS object building ================= */
const NS = { compute: 'Microsoft.Azure.Commands.Compute.Models.', net: 'Microsoft.Azure.Commands.Network.Models.', res: 'Microsoft.Azure.Commands.ResourceManager.Cmdlets.SdkModels.', sto: 'Microsoft.Azure.Commands.Management.Storage.Models.', mon: 'Microsoft.Azure.Commands.Insights.OutputClasses.' };
function wrap(v, hint) {
  if (v == null || typeof v !== 'object' || v instanceof Date || isObj(v) || v instanceof Hashtable) return v;
  if (Array.isArray(v)) return v.map(x => wrap(x, hint));
  const o = {}; for (const [k, x] of Object.entries(v)) o[k] = wrap(x, k);
  return mk('Microsoft.Azure.Management.Models.' + hint, o, { str: () => '{' + Object.keys(o).filter(k => o[k] != null).join(', ') + '}' });
}
function obj(type, props, meta) { const o = {}; for (const [k, v] of Object.entries(props)) o[k] = wrap(v, k); return mk(type, o, meta); }
function tags(t) { const h = new Hashtable(); Object.entries(t || {}).forEach(([k, v]) => h.set(k, v)); return h; }
/* Az.Network formats nested values as JSON text in Format-List, exactly like the real module. */
function jsonVal(v) {
  if (v == null) return null;
  if (v instanceof Date) return v.toISOString();
  if (v instanceof Hashtable) { const o = {}; v.entries().forEach(e => { o[e.k] = jsonVal(e.v); }); return o; }
  if (Array.isArray(v)) return v.map(jsonVal);
  if (isObj(v)) { const o = {}; Object.keys(v).forEach(k => { if (v[k] !== undefined) o[k] = jsonVal(v[k]); }); return o; }
  return v;
}
const jsonText = v => (v == null ? '' : Array.isArray(v) && !v.length ? '[]' : JSON.stringify(jsonVal(v), null, 2));
const J = (p) => ({ h: p, p, fmt: v => jsonText(v) });
const L = (p, get) => (get ? { h: p, get } : p);
const bracket = v => (v == null ? '' : '[' + toArr(v).map(x => (isObj(x) ? toStr(x) : String(x))).join(',') + ']');
const ref = id => (id ? { Id: id } : null);

/* ---------- context, resources, governance ---------- */
const psContext = st => obj('Microsoft.Azure.Commands.Profile.Models.Core.PSAzureContext', { Name: `${st.sub.name} (${st.sub.id}) - ${st.tenant.id} - ${AZ.pName(st, st.me)}`, Account: AZ.pName(st, st.me), Environment: 'AzureCloud', Subscription: st.sub.id, SubscriptionName: st.sub.name, Tenant: st.tenant.id, TenantId: st.tenant.id, TokenCache: null, VersionProfile: null, ExtendedProperties: {} }, { str: o => o.Name });
VIEWS['Microsoft.Azure.Commands.Profile.Models.Core.PSAzureContext'] = { kind: 'table', cols: [{ h: 'Name', p: 'Name', w: 40 }, { h: 'Account', p: 'Account', w: 28 }, { h: 'SubscriptionName', p: 'SubscriptionName' }, { h: 'Environment', p: 'Environment' }, { h: 'TenantId', p: 'TenantId' }] };
const psSub = st => obj('Microsoft.Azure.Commands.Profile.Models.PSAzureSubscription', { Name: st.sub.name, Id: st.sub.id, TenantId: st.tenant.id, State: st.sub.state, HomeTenantId: st.tenant.id }, { str: o => o.Id });
VIEWS['Microsoft.Azure.Commands.Profile.Models.PSAzureSubscription'] = { kind: 'table', cols: [{ h: 'Name', p: 'Name' }, { h: 'Id', p: 'Id' }, { h: 'TenantId', p: 'TenantId' }, { h: 'State', p: 'State' }] };
const psRg = (st, rg) => obj(NS.res + 'PSResourceGroup', { ResourceGroupName: rg.name, Location: rg.location, ProvisioningState: 'Succeeded', Tags: tags(rg.tags), ResourceId: rg.id }, { str: o => o.ResourceGroupName });
/* Get-AzResourceGroup / Get-AzResource print tags as a small Name/Value table */
function tagTable(h, pad) { const ents = h instanceof Hashtable ? h.entries().map(e => [e.k, toStr(e.v)]) : []; if (!ents.length) return []; const w = Math.max(4, ...ents.map(e => e[0].length)), vw = Math.max(5, ...ents.map(e => e[1].length)); return [`${pad}${'Name'.padEnd(w)}  ${'Value'.padEnd(vw)}`, `${pad}${'='.repeat(w)}  ${'='.repeat(vw)}`].concat(ents.map(e => `${pad}${e[0].padEnd(w)}  ${e[1]}`)); }
function listWithTags(o, props) { const w = Math.max(...props.map(p => p.length)); const out = ['']; for (const p of props) { if (p === 'Tags') { const t = getProp(o, 'Tags'); const rows = tagTable(t, ' '.repeat(w + 3)); out.push(`${p.padEnd(w)} : ${rows.length ? '' : ''}`.replace(/\s+$/, '')); rows.forEach(r => out.push(r)); continue; } out.push(`${p.padEnd(w)} : ${toStr(getProp(o, p) == null ? '' : getProp(o, p))}`); } out.push(''); return out; }
VIEWS[NS.res + 'PSResourceGroup'] = { kind: 'custom', render: o => listWithTags(o, ['ResourceGroupName', 'Location', 'ProvisioningState', 'Tags', 'ResourceId']) };
const psRes = (st, r) => obj('Microsoft.Azure.Commands.ResourceManager.Cmdlets.SdkModels.PSResource', { Name: r.name, ResourceGroupName: r.resourceGroup, ResourceType: r.type, Location: r.location, ResourceId: r.id, Id: r.id, Tags: tags(r.tags) }, { str: o => o.ResourceId });
VIEWS['Microsoft.Azure.Commands.ResourceManager.Cmdlets.SdkModels.PSResource'] = { kind: 'custom', render: o => listWithTags(o, ['Name', 'ResourceGroupName', 'ResourceType', 'Location', 'ResourceId', 'Tags']) };
const psLock = (st, l) => { const p = AZ.parseId(l.scope); return obj(NS.res + 'PSResourceLock', { Name: l.name, ResourceId: l.id, ResourceName: l.name, ResourceType: p.provider ? `${p.provider}/${p.type}/providers/Microsoft.Authorization/locks` : 'Microsoft.Authorization/locks', ExtensionResourceName: null, ResourceGroupName: p.rg || null, SubscriptionId: st.sub.id, Properties: obj('System.Management.Automation.PSCustomObject', Object.assign({ level: l.level }, l.notes ? { notes: l.notes } : {}), { str: o => '@{' + Object.entries(o).map(([k, v]) => k + '=' + v).join('; ') + '}' }), LockId: l.id }, { str: o => o.LockId }); };
VIEWS[NS.res + 'PSResourceLock'] = { kind: 'list', props: ['Name', 'ResourceId', 'ResourceName', 'ResourceType', 'ExtensionResourceName', 'ResourceGroupName', 'SubscriptionId', 'Properties', 'LockId'] };
const psRa = (st, a) => { const p = st.principals[a.principalId] || {}; const rd = st.roleDefs[a.roleDefinitionName] || {}; return obj('Microsoft.Azure.Commands.Resources.Models.Authorization.PSRoleAssignment', { RoleAssignmentName: a.name, RoleAssignmentId: a.id, Scope: a.scope, DisplayName: p.displayName || '', SignInName: p.type === 'User' ? p.upn : null, RoleDefinitionName: a.roleDefinitionName, RoleDefinitionId: rd.id, ObjectId: a.principalId, ObjectType: p.type, CanDelegate: false, Description: a.description, ConditionVersion: null, Condition: null }, { str: o => o.RoleAssignmentId }); };
VIEWS['Microsoft.Azure.Commands.Resources.Models.Authorization.PSRoleAssignment'] = { kind: 'list', props: ['RoleAssignmentName', 'RoleAssignmentId', 'Scope', 'DisplayName', 'SignInName', 'RoleDefinitionName', 'RoleDefinitionId', 'ObjectId', 'ObjectType', 'CanDelegate', 'Description', 'ConditionVersion', 'Condition'] };
const psRoleDef = (st, rd) => obj('Microsoft.Azure.Commands.Resources.Models.Authorization.PSRoleDefinition', { Name: rd.name, Id: rd.id, IsCustom: rd.type === 'CustomRole', Description: rd.description, Actions: rd.actions, NotActions: rd.notActions, DataActions: rd.dataActions, NotDataActions: rd.notDataActions, AssignableScopes: rd.type === 'CustomRole' ? [AZ.subScope(st)] : ['/'], Condition: null, ConditionVersion: null }, { str: o => o.Name });
VIEWS['Microsoft.Azure.Commands.Resources.Models.Authorization.PSRoleDefinition'] = { kind: 'list', props: ['Name', 'Id', 'IsCustom', 'Description', 'Actions', 'NotActions', 'DataActions', 'NotDataActions', 'AssignableScopes', 'Condition', 'ConditionVersion'] };
const GRAPH = 'Microsoft.Azure.PowerShell.Cmdlets.Resources.MSGraph.Models.ApiV10.';
const psUser = (st, p) => obj(GRAPH + 'MicrosoftGraphUser', { DisplayName: p.displayName, Id: p.id, Mail: p.mail, UserPrincipalName: p.upn, JobTitle: p.jobTitle, Department: p.department, UserType: p.userType, AccountEnabled: true, OdataType: '#microsoft.graph.user' }, { str: o => o.Id });
VIEWS[GRAPH + 'MicrosoftGraphUser'] = { kind: 'table', cols: [{ h: 'DisplayName', p: 'DisplayName' }, { h: 'Id', p: 'Id' }, { h: 'Mail', p: 'Mail' }, { h: 'UserPrincipalName', p: 'UserPrincipalName' }] };
const psGroup = (st, g) => obj(GRAPH + 'MicrosoftGraphGroup', { DisplayName: g.displayName, Id: g.id, Description: g.description, SecurityEnabled: true, MailEnabled: false, MailNickname: g.mailNickname, OdataType: '#microsoft.graph.group' }, { str: o => o.Id });
VIEWS[GRAPH + 'MicrosoftGraphGroup'] = { kind: 'table', cols: [{ h: 'DisplayName', p: 'DisplayName' }, { h: 'Id', p: 'Id' }, { h: 'MailNickname', p: 'MailNickname' }, { h: 'Description', p: 'Description' }] };
const psMember = (st, p) => obj(GRAPH + 'MicrosoftGraphDirectoryObject', { DisplayName: p.displayName, Id: p.id, OdataType: p.type === 'User' ? '#microsoft.graph.user' : p.type === 'Group' ? '#microsoft.graph.group' : '#microsoft.graph.servicePrincipal', UserPrincipalName: p.upn || null }, { str: o => o.Id });
VIEWS[GRAPH + 'MicrosoftGraphDirectoryObject'] = { kind: 'table', cols: [{ h: 'DisplayName', p: 'DisplayName' }, { h: 'Id', p: 'Id' }, { h: 'OdataType', p: 'OdataType' }, { h: 'UserPrincipalName', p: 'UserPrincipalName' }] };
const psSp = (st, p) => obj(GRAPH + 'MicrosoftGraphServicePrincipal', { DisplayName: p.displayName, Id: p.id, AppId: p.appId, ServicePrincipalType: p.servicePrincipalType, AlternativeName: p.alternativeNames, OdataType: '#microsoft.graph.servicePrincipal' }, { str: o => o.Id });
VIEWS[GRAPH + 'MicrosoftGraphServicePrincipal'] = { kind: 'table', cols: [{ h: 'DisplayName', p: 'DisplayName' }, { h: 'Id', p: 'Id' }, { h: 'AppId', p: 'AppId' }, { h: 'ServicePrincipalType', p: 'ServicePrincipalType' }] };
const POLT = 'Microsoft.Azure.PowerShell.Cmdlets.Policy.Models.IPolicyAssignment';
const psPolicy = (st, p) => { const params = new Hashtable(); Object.entries(p.params || {}).forEach(([k, v]) => params.set(k, obj('System.Management.Automation.PSCustomObject', { value: v }, { str: o => '@{value=' + toStr(o.value) + '}' }))); return obj(POLT, { Name: p.name, Id: p.id, Scope: p.scope, DisplayName: p.displayName, Description: p.description, PolicyDefinitionId: p.policyDefinitionId, EnforcementMode: p.enforcementMode, NotScope: p.notScopes, Parameter: params, ResourceGroupName: AZ.parseId(p.scope).rg || null, Metadata: { assignedBy: 'Shimi Gavriel', createdOn: AZ.iso(p.createdOn) } }, { str: o => o.Id }); };
VIEWS[POLT] = { kind: 'list', props: ['Name', 'Id', 'Scope', 'DisplayName', 'Description', 'PolicyDefinitionId', 'EnforcementMode', 'NotScope', 'Parameter'] };
const psExemption = (st, e) => obj('Microsoft.Azure.PowerShell.Cmdlets.Policy.Models.IPolicyExemption', { Name: e.name, Id: e.id, Scope: e.scope, ExemptionCategory: e.category, PolicyAssignmentId: e.policyAssignmentId, ExpiresOn: null }, { str: o => o.Id });
VIEWS['Microsoft.Azure.PowerShell.Cmdlets.Policy.Models.IPolicyExemption'] = { kind: 'list', props: ['Name', 'Id', 'Scope', 'ExemptionCategory', 'PolicyAssignmentId', 'ExpiresOn'] };

/* ---------- compute ---------- */
function psVm(st, vm, asList, withStatus) {
  const nic = AZ.nicOfVm(st, vm); const lin = vm.guest.os === 'Linux';
  const ident = vm.identity ? { PrincipalId: vm.identity.principalId || null, TenantId: vm.identity.principalId ? st.tenant.id : null, Type: vm.identity.type, UserAssignedIdentities: vm.identity.userAssignedIdentities ? Object.fromEntries(Object.entries(vm.identity.userAssignedIdentities).map(([id, u]) => [id, { PrincipalId: u.principalId, ClientId: u.clientId }])) : null } : null;
  const props = {
    ResourceGroupName: vm.resourceGroup, Id: vm.id, VmId: vm.vmId, Name: vm.name, Type: T.vm, Location: vm.location, Tags: tags(vm.tags),
    DiagnosticsProfile: { BootDiagnostics: { Enabled: vm.diagnosticsProfile.bootDiagnostics.enabled } },
    Extensions: vm.extensions.map(e => obj('Microsoft.Azure.Management.Compute.Models.VirtualMachineExtension', { Name: e.name, Publisher: e.publisher, VirtualMachineExtensionType: e.type, TypeHandlerVersion: e.typeHandlerVersion, ProvisioningState: e.provisioningState }, { str: o => o.Name })),
    HardwareProfile: { VmSize: vm.hardwareProfile.vmSize }, Identity: ident,
    NetworkProfile: { NetworkInterfaces: nic ? [{ Id: nic.id, Primary: true }] : [] },
    OSProfile: { ComputerName: vm.osProfile.computerName, AdminUsername: vm.osProfile.adminUsername, LinuxConfiguration: lin ? { DisablePasswordAuthentication: true } : null, WindowsConfiguration: lin ? null : { ProvisionVMAgent: true, EnableAutomaticUpdates: true }, Secrets: [], AllowExtensionOperations: true, RequireGuestProvisionSignal: true },
    ProvisioningState: vm.provisioningState, StatusCode: 'OK',
    StorageProfile: { ImageReference: { Publisher: vm.storageProfile.imageReference.publisher, Offer: vm.storageProfile.imageReference.offer, Sku: vm.storageProfile.imageReference.sku, Version: vm.storageProfile.imageReference.version }, OsDisk: { OsType: vm.guest.os, Name: vm.storageProfile.osDisk.name, Caching: 'ReadWrite', CreateOption: 'FromImage', DiskSizeGB: vm.storageProfile.osDisk.diskSizeGB, ManagedDisk: { Id: vm.storageProfile.osDisk.managedDisk.id, StorageAccountType: 'Premium_LRS' } }, DataDisks: [] },
    TimeCreated: new Date(Date.parse(vm.timeCreated)), Zones: vm.zones || [],
  };
  if (asList) { props.OsType = vm.guest.os; props.NIC = nic ? nic.name : ''; props.VmSize = vm.hardwareProfile.vmSize; props.Zone = (vm.zones || []).join(','); }
  if (withStatus) { props.PowerState = AZ.powerText(vm); props.MaintenanceAllowed = false; }
  return obj(NS.compute + (asList ? 'PSVirtualMachineList' : 'PSVirtualMachine'), props, { str: o => o.Name, src: { kind: 'vm', id: vm.id } });
}
VIEWS[NS.compute + 'PSVirtualMachineList'] = { kind: 'table', cols: [{ h: 'ResourceGroupName', p: 'ResourceGroupName' }, { h: 'Name', p: 'Name' }, { h: 'Location', p: 'Location' }, { h: 'VmSize', p: 'VmSize' }, { h: 'OsType', p: 'OsType' }, { h: 'NIC', p: 'NIC' }, { h: 'ProvisioningState', p: 'ProvisioningState' }, { h: 'Zone', p: 'Zone' }] };
const VM_LIST_STATUS = { kind: 'table', cols: VIEWS[NS.compute + 'PSVirtualMachineList'].cols.concat([{ h: 'PowerState', p: 'PowerState' }, { h: 'MaintenanceAllowed', p: 'MaintenanceAllowed' }]) };
VIEWS[NS.compute + 'PSVirtualMachine'] = { kind: 'list', props: ['ResourceGroupName', 'Id', 'VmId', 'Name', 'Type', 'Location', 'Tags', 'DiagnosticsProfile', 'Extensions', 'HardwareProfile', 'Identity', 'NetworkProfile', 'OSProfile', 'ProvisioningState', 'StorageProfile', 'TimeCreated', 'Zones'] };
/* nested "Key[0] :" layout used by Get-AzVM -Status and Invoke-AzVMRunCommand */
function nestedLines(o) {
  const rows = [];
  const walk = (v, indent) => {
    for (const k of Object.keys(v)) {
      const x = v[k];
      if (x == null || (Array.isArray(x) && !x.length)) continue;
      if (Array.isArray(x)) { x.forEach((it, i) => { if (isObj(it)) { rows.push([indent, `${k}[${i}]`, '']); walk(it, indent + 2); } else rows.push([indent, `${k}[${i}]`, PSX.cellStr(it)]); }); continue; }
      if (isObj(x)) { rows.push([indent, k, '']); walk(x, indent + 2); continue; }
      rows.push([indent, k, PSX.cellStr(x, true)]);
    }
  };
  walk(o, 0);
  const w = Math.max(...rows.map(r => r[0] + r[1].length)) + 1;
  const out = [''];
  for (const [ind, k, val] of rows) { const parts = String(val).split('\n'); out.push((' '.repeat(ind) + k).padEnd(w) + ': ' + parts[0]); parts.slice(1).forEach(p => out.push(p)); }
  out.push('');
  return out;
}
const NESTED = { kind: 'custom', render: objs => objs.flatMap(nestedLines) };
function psInstanceView(st, vm) {
  const iv = AZ.view.instanceView(st, vm);
  const stat = s => ({ Code: s.code, Level: s.level, DisplayStatus: s.displayStatus, Message: s.message || null, Time: s.time ? new Date(Date.parse(s.time)) : null });
  return obj(NS.compute + 'PSVirtualMachineInstanceView', {
    ResourceGroupName: vm.resourceGroup, Name: vm.name, HyperVGeneration: iv.hyperVGeneration,
    BootDiagnostics: iv.bootDiagnostics ? { ConsoleScreenshotBlobUri: null } : null,
    ComputerName: iv.computerName, Disks: iv.disks.map(d => ({ Name: d.name, Statuses: d.statuses.map(stat) })),
    Extensions: iv.extensions.map(e => ({ Name: e.name, Type: e.type, TypeHandlerVersion: e.typeHandlerVersion, Statuses: e.statuses.map(stat) })),
    OsName: iv.osName, OsVersion: iv.osVersion,
    VMAgent: iv.vmAgent ? { VmAgentVersion: iv.vmAgent.vmAgentVersion, Statuses: iv.vmAgent.statuses.map(stat), ExtensionHandlers: iv.vmAgent.extensionHandlers.map(h => ({ Type: h.type, TypeHandlerVersion: h.typeHandlerVersion, Status: stat(h.status) })) } : null,
    Statuses: iv.statuses.map(stat),
  }, { str: o => o.Name });
}
VIEWS[NS.compute + 'PSVirtualMachineInstanceView'] = NESTED;
const psLro = (st, ok, err) => obj(NS.compute + 'PSComputeLongRunningOperation', { OperationId: AZ.guid('lro:' + st.clock), Status: ok ? 'Succeeded' : 'Failed', StartTime: new Date(st.clock - 31000), EndTime: new Date(st.clock), Error: err || null }, { str: o => o.Status });
VIEWS[NS.compute + 'PSComputeLongRunningOperation'] = { kind: 'list', props: ['OperationId', 'Status', 'StartTime', 'EndTime', 'Error'] };
const psResp = (st) => obj('Microsoft.Azure.Commands.Compute.Models.PSAzureOperationResponse', { RequestId: AZ.guid('req:' + st.clock), IsSuccessStatusCode: true, StatusCode: 'OK', ReasonPhrase: 'OK' });
VIEWS['Microsoft.Azure.Commands.Compute.Models.PSAzureOperationResponse'] = { kind: 'table', cols: [{ h: 'RequestId', p: 'RequestId' }, { h: 'IsSuccessStatusCode', p: 'IsSuccessStatusCode' }, { h: 'StatusCode', p: 'StatusCode' }, { h: 'ReasonPhrase', p: 'ReasonPhrase' }] };
function psExt(st, vm, e, status) {
  const s = AZ.view.extStatus(st, vm, e);
  return obj(NS.compute + 'PSVirtualMachineExtension', { ResourceGroupName: vm.resourceGroup, VMName: vm.name, Name: e.name, Location: vm.location, Etag: 'null', Publisher: e.publisher, ExtensionType: e.type, TypeHandlerVersion: e.typeHandlerVersion, Id: vm.id + '/extensions/' + e.name, PublicSettings: e.settings && Object.keys(e.settings).length ? JSON.stringify(e.settings, null, 2) : null, ProtectedSettings: null, ProvisioningState: e.provisioningState, Statuses: status ? [{ Code: s.code, Level: s.level, DisplayStatus: s.displayStatus, Message: s.message, Time: new Date(Date.parse(s.time)) }] : null, SubStatuses: null, AutoUpgradeMinorVersion: e.autoUpgradeMinorVersion, ForceUpdateTag: null, EnableAutomaticUpgrade: null }, { str: o => o.Name });
}
VIEWS[NS.compute + 'PSVirtualMachineExtension'] = { kind: 'list', props: ['ResourceGroupName', 'VMName', 'Name', 'Location', 'Etag', 'Publisher', 'ExtensionType', 'TypeHandlerVersion', 'Id', 'PublicSettings', 'ProtectedSettings', 'ProvisioningState', 'Statuses', 'SubStatuses', 'AutoUpgradeMinorVersion', 'ForceUpdateTag', 'EnableAutomaticUpgrade'] };

/* ---------- network ---------- */
const NETV = n => NS.net + n;
function psRule(st, nsg, r, dflt) {
  const lst = (one, many) => (many && many.length ? many.slice() : [one == null ? '*' : one]);
  return obj(NETV('PSSecurityRule'), { Name: r.name, Id: nsg.id + (dflt ? '/defaultSecurityRules/' : '/securityRules/') + r.name, Etag: AZ.view.etag(nsg.id + r.name), ProvisioningState: 'Succeeded', Description: r.description, Protocol: r.protocol, SourcePortRange: lst(r.sourcePortRange, r.sourcePortRanges), DestinationPortRange: lst(r.destinationPortRange, r.destinationPortRanges), SourceAddressPrefix: lst(r.sourceAddressPrefix, r.sourceAddressPrefixes), DestinationAddressPrefix: lst(r.destinationAddressPrefix, r.destinationAddressPrefixes), SourceApplicationSecurityGroups: [], DestinationApplicationSecurityGroups: [], Access: r.access, Priority: r.priority, Direction: r.direction }, { str: o => o.Name });
}
VIEWS[NETV('PSSecurityRule')] = { kind: 'list', props: ['Name', 'Id', 'Etag', 'ProvisioningState', 'Description', 'Protocol', 'SourcePortRange', 'DestinationPortRange', 'SourceAddressPrefix', 'DestinationAddressPrefix', L('SourceApplicationSecurityGroups', o => '[]'), L('DestinationApplicationSecurityGroups', o => '[]'), 'Access', 'Priority', 'Direction'] };
function ruleJson(r) { return { Name: getProp(r, 'Name'), Description: getProp(r, 'Description'), Protocol: getProp(r, 'Protocol'), SourcePortRange: getProp(r, 'SourcePortRange'), DestinationPortRange: getProp(r, 'DestinationPortRange'), SourceAddressPrefix: getProp(r, 'SourceAddressPrefix'), DestinationAddressPrefix: getProp(r, 'DestinationAddressPrefix'), Access: getProp(r, 'Access'), Priority: getProp(r, 'Priority'), Direction: getProp(r, 'Direction'), ProvisioningState: 'Succeeded' }; }
function psNsg(st, nsg) {
  const as = AZ.nsgAssociations(st, nsg);
  return obj(NETV('PSNetworkSecurityGroup'), { Name: nsg.name, ResourceGroupName: nsg.resourceGroup, Location: nsg.location, Id: nsg.id, Etag: AZ.view.etag(nsg.id), ResourceGuid: AZ.guid('rguid:' + nsg.id), ProvisioningState: 'Succeeded', Tags: tags(nsg.tags), SecurityRules: nsg.securityRules.slice().sort((a, b) => a.priority - b.priority).map(r => psRule(st, nsg, r, false)), DefaultSecurityRules: AZ.defaultRules().map(r => psRule(st, nsg, r, true)), NetworkInterfaces: as.nics.map(ref), Subnets: as.subnets.map(ref) }, { str: o => o.Id });
}
VIEWS[NETV('PSNetworkSecurityGroup')] = { kind: 'list', props: ['Name', 'ResourceGroupName', 'Location', 'Id', 'Etag', 'ResourceGuid', 'ProvisioningState', 'Tags', { h: 'SecurityRules', p: 'SecurityRules', fmt: v => jsonText(toArr(v || []).map(ruleJson)) }, { h: 'DefaultSecurityRules', p: 'DefaultSecurityRules', fmt: v => jsonText(toArr(v || []).map(ruleJson)) }, J('NetworkInterfaces'), J('Subnets')] };
function psSubnet(st, v, s) {
  const sid = AZ.subnetId(v, s.name);
  return obj(NETV('PSSubnet'), { Name: s.name, Id: sid, Etag: AZ.view.etag(sid), ProvisioningState: 'Succeeded', AddressPrefix: [s.addressPrefix], IpConfigurations: AZ.all(st, T.nic).filter(n => lc(n.ipConfigurations[0].subnet.id) === lc(sid)).map(n => ref(n.id + '/ipConfigurations/' + n.ipConfigurations[0].name)), ServiceEndpoints: (s.serviceEndpoints || []).map(x => ({ ProvisioningState: 'Succeeded', Service: x.service, Locations: x.locations })), NetworkSecurityGroup: s.networkSecurityGroup ? ref(s.networkSecurityGroup.id) : null, RouteTable: s.routeTable ? ref(s.routeTable.id) : null, PrivateEndpoints: AZ.all(st, T.pe).filter(p => lc(p.subnet.id) === lc(sid)).map(p => ref(p.id)), PrivateEndpointNetworkPolicies: s.privateEndpointNetworkPolicies || 'Disabled', Delegations: [] }, { str: o => o.Id });
}
VIEWS[NETV('PSSubnet')] = { kind: 'list', props: ['Name', 'Id', 'Etag', 'ProvisioningState', 'AddressPrefix', J('IpConfigurations'), J('ServiceEndpoints'), J('NetworkSecurityGroup'), J('RouteTable'), J('PrivateEndpoints'), 'PrivateEndpointNetworkPolicies', J('Delegations')] };
function psVnet(st, v) {
  return obj(NETV('PSVirtualNetwork'), { Name: v.name, ResourceGroupName: v.resourceGroup, Location: v.location, Id: v.id, Etag: AZ.view.etag(v.id), ResourceGuid: AZ.guid('rguid:' + v.id), ProvisioningState: 'Succeeded', Tags: tags(v.tags), AddressSpace: { AddressPrefixes: v.addressSpace.addressPrefixes.slice() }, DhcpOptions: { DnsServers: (v.dhcpOptions.dnsServers || []).slice() }, Subnets: v.subnets.map(s => psSubnet(st, v, s)), VirtualNetworkPeerings: v.virtualNetworkPeerings.map(p => psPeering(st, v, p)), EnableDdosProtection: false }, { str: o => o.Id });
}
VIEWS[NETV('PSVirtualNetwork')] = { kind: 'list', props: ['Name', 'ResourceGroupName', 'Location', 'Id', 'Etag', 'ResourceGuid', 'ProvisioningState', 'Tags', J('AddressSpace'), J('DhcpOptions'), { h: 'Subnets', p: 'Subnets', fmt: v => jsonText(toArr(v || []).map(s => ({ Name: getProp(s, 'Name'), AddressPrefix: getProp(s, 'AddressPrefix'), NetworkSecurityGroup: getProp(s, 'NetworkSecurityGroup'), RouteTable: getProp(s, 'RouteTable'), ServiceEndpoints: getProp(s, 'ServiceEndpoints') }))) }, { h: 'VirtualNetworkPeerings', p: 'VirtualNetworkPeerings', fmt: v => jsonText(toArr(v || []).map(p => ({ Name: getProp(p, 'Name'), PeeringState: getProp(p, 'PeeringState'), RemoteVirtualNetwork: getProp(p, 'RemoteVirtualNetwork'), AllowVirtualNetworkAccess: getProp(p, 'AllowVirtualNetworkAccess'), AllowForwardedTraffic: getProp(p, 'AllowForwardedTraffic'), AllowGatewayTransit: getProp(p, 'AllowGatewayTransit'), UseRemoteGateways: getProp(p, 'UseRemoteGateways') }))) }, 'EnableDdosProtection'] };
function psPeering(st, v, p) {
  const state = AZ.peeringState(st, v, p); const remote = AZ.get(st, p.remoteVirtualNetwork.id);
  return obj(NETV('PSVirtualNetworkPeering'), { Name: p.name, Id: v.id + '/virtualNetworkPeerings/' + p.name, Etag: AZ.view.etag(v.id + p.name), ResourceGroupName: v.resourceGroup, VirtualNetworkName: v.name, PeeringSyncLevel: state === 'Connected' ? 'FullyInSync' : 'RemoteNotInSync', PeeringState: state, ProvisioningState: 'Succeeded', RemoteVirtualNetwork: ref(p.remoteVirtualNetwork.id), AllowVirtualNetworkAccess: p.allowVirtualNetworkAccess, AllowForwardedTraffic: p.allowForwardedTraffic, AllowGatewayTransit: p.allowGatewayTransit, UseRemoteGateways: p.useRemoteGateways, RemoteGateways: null, RemoteVirtualNetworkAddressSpace: remote ? { AddressPrefixes: remote.addressSpace.addressPrefixes.slice() } : null }, { str: o => o.Id });
}
VIEWS[NETV('PSVirtualNetworkPeering')] = { kind: 'list', props: ['Name', 'Id', 'Etag', 'ResourceGroupName', 'VirtualNetworkName', 'PeeringSyncLevel', 'PeeringState', 'ProvisioningState', J('RemoteVirtualNetwork'), 'AllowVirtualNetworkAccess', 'AllowForwardedTraffic', 'AllowGatewayTransit', 'UseRemoteGateways', J('RemoteGateways'), J('RemoteVirtualNetworkAddressSpace')] };
function psNic(st, nic) {
  const c0 = nic.ipConfigurations[0];
  return obj(NETV('PSNetworkInterface'), { Name: nic.name, ResourceGroupName: nic.resourceGroup, Location: nic.location, Id: nic.id, Etag: AZ.view.etag(nic.id), ResourceGuid: AZ.guid('rguid:' + nic.id), ProvisioningState: 'Succeeded', Tags: tags(nic.tags), VirtualMachine: nic.virtualMachine ? ref(nic.virtualMachine.id) : null, IpConfigurations: nic.ipConfigurations.map(c => obj(NETV('PSNetworkInterfaceIPConfiguration'), { Name: c.name, Id: nic.id + '/ipConfigurations/' + c.name, PrivateIpAddress: c.privateIPAddress, PrivateIpAllocationMethod: c.privateIPAllocationMethod, Subnet: ref(c.subnet.id), PublicIpAddress: c.publicIPAddress ? ref(c.publicIPAddress.id) : null, Primary: true, LoadBalancerBackendAddressPools: (c.loadBalancerBackendAddressPools || []).map(p => ref(p.id)) }, { str: o => o.Id })), DnsSettings: { DnsServers: (nic.dnsSettings.dnsServers || []).slice(), AppliedDnsServers: [], InternalDomainNameSuffix: AZ.hex('dns:' + nic.resourceGroup, 26) + '.ax.internal.cloudapp.net' }, TapConfigurations: [], NetworkSecurityGroup: nic.networkSecurityGroup ? ref(nic.networkSecurityGroup.id) : null, PrivateEndpoint: nic.privateEndpoint ? ref(nic.privateEndpoint.id) : null, Primary: nic.virtualMachine ? true : null, EnableAcceleratedNetworking: nic.enableAcceleratedNetworking, EnableIPForwarding: nic.enableIPForwarding, MacAddress: nic.macAddress }, { str: o => o.Id });
}
VIEWS[NETV('PSNetworkInterface')] = { kind: 'list', props: ['Name', 'ResourceGroupName', 'Location', 'Id', 'Etag', 'ResourceGuid', 'ProvisioningState', 'Tags', J('VirtualMachine'), { h: 'IpConfigurations', p: 'IpConfigurations', fmt: v => jsonText(toArr(v || []).map(c => ({ Name: getProp(c, 'Name'), PrivateIpAddress: getProp(c, 'PrivateIpAddress'), PrivateIpAllocationMethod: getProp(c, 'PrivateIpAllocationMethod'), Subnet: getProp(c, 'Subnet'), PublicIpAddress: getProp(c, 'PublicIpAddress'), Primary: true }))) }, J('DnsSettings'), J('TapConfigurations'), J('NetworkSecurityGroup'), J('PrivateEndpoint'), 'Primary', 'EnableAcceleratedNetworking', 'EnableIPForwarding', 'MacAddress'] };
function psPip(st, p) { return obj(NETV('PSPublicIpAddress'), { Name: p.name, ResourceGroupName: p.resourceGroup, Location: p.location, Id: p.id, Etag: AZ.view.etag(p.id), ResourceGuid: AZ.guid('rguid:' + p.id), ProvisioningState: 'Succeeded', Tags: tags(p.tags), PublicIpAllocationMethod: 'Static', IpAddress: p.ipAddress, PublicIpAddressVersion: 'IPv4', IdleTimeoutInMinutes: 4, IpConfiguration: p.ipConfiguration ? ref(p.ipConfiguration.id) : null, DnsSettings: p.dnsSettings ? { DomainNameLabel: p.dnsSettings.domainNameLabel, Fqdn: p.dnsSettings.fqdn } : null, Zones: p.zones || [], Sku: { Name: p.sku.name, Tier: p.sku.tier } }, { str: o => o.Id }); }
VIEWS[NETV('PSPublicIpAddress')] = { kind: 'list', props: ['Name', 'ResourceGroupName', 'Location', 'Id', 'Etag', 'ResourceGuid', 'ProvisioningState', 'Tags', 'PublicIpAllocationMethod', 'IpAddress', 'PublicIpAddressVersion', 'IdleTimeoutInMinutes', J('IpConfiguration'), J('DnsSettings'), 'Zones', J('Sku')] };
function psRoute(st, rt, r) { return obj(NETV('PSRoute'), { Name: r.name, Id: rt.id + '/routes/' + r.name, Etag: AZ.view.etag(rt.id + r.name), ProvisioningState: 'Succeeded', AddressPrefix: r.addressPrefix, NextHopType: r.nextHopType, NextHopIpAddress: r.nextHopIpAddress || null }, { str: o => o.Name }); }
VIEWS[NETV('PSRoute')] = { kind: 'list', props: ['Name', 'Id', 'Etag', 'ProvisioningState', 'AddressPrefix', 'NextHopType', 'NextHopIpAddress'] };
function psRouteTable(st, rt) { return obj(NETV('PSRouteTable'), { Name: rt.name, ResourceGroupName: rt.resourceGroup, Location: rt.location, Id: rt.id, Etag: AZ.view.etag(rt.id), ProvisioningState: 'Succeeded', Tags: tags(rt.tags), Routes: rt.routes.map(r => psRoute(st, rt, r)), Subnets: AZ.rtAssociations(st, rt).map(ref), DisableBgpRoutePropagation: rt.disableBgpRoutePropagation }, { str: o => o.Id }); }
VIEWS[NETV('PSRouteTable')] = { kind: 'list', props: ['Name', 'ResourceGroupName', 'Location', 'Id', 'Etag', 'ProvisioningState', 'Tags', { h: 'Routes', p: 'Routes', fmt: v => jsonText(toArr(v || []).map(r => ({ Name: getProp(r, 'Name'), AddressPrefix: getProp(r, 'AddressPrefix'), NextHopType: getProp(r, 'NextHopType'), NextHopIpAddress: getProp(r, 'NextHopIpAddress'), ProvisioningState: 'Succeeded' }))) }, J('Subnets'), 'DisableBgpRoutePropagation'] };
const psEffRoute = r => obj(NETV('PSEffectiveRoute'), { Name: r.name || null, DisableBgpRoutePropagation: false, State: r.state, Source: r.source, AddressPrefix: [r.prefix], NextHopType: r.nextHopType, NextHopIpAddress: r.nextHopIp ? [r.nextHopIp] : [] });
VIEWS[NETV('PSEffectiveRoute')] = { kind: 'list', props: ['Name', 'DisableBgpRoutePropagation', 'State', 'Source', 'AddressPrefix', 'NextHopType', 'NextHopIpAddress'] };
function psPe(st, pe) { return obj(NETV('PSPrivateEndpoint'), { Name: pe.name, ResourceGroupName: pe.resourceGroup, Location: pe.location, Id: pe.id, Etag: AZ.view.etag(pe.id), ProvisioningState: 'Succeeded', Subnet: ref(pe.subnet.id), NetworkInterfaces: pe.networkInterfaces.map(n => ref(n.id)), PrivateLinkServiceConnections: pe.privateLinkServiceConnections.map(c => ({ Name: c.name, PrivateLinkServiceId: c.privateLinkServiceId, GroupIds: c.groupIds, PrivateLinkServiceConnectionState: { Status: c.privateLinkServiceConnectionState.status, Description: c.privateLinkServiceConnectionState.description, ActionsRequired: 'None' } })), CustomDnsConfigs: pe.customDnsConfigs.map(d => ({ Fqdn: d.fqdn, IpAddresses: d.ipAddresses })) }, { str: o => o.Id }); }
VIEWS[NETV('PSPrivateEndpoint')] = { kind: 'list', props: ['Name', 'ResourceGroupName', 'Location', 'Id', 'Etag', 'ProvisioningState', J('Subnet'), J('NetworkInterfaces'), J('PrivateLinkServiceConnections'), J('CustomDnsConfigs')] };
const PDNS = 'Microsoft.Azure.Commands.PrivateDns.Models.';
const psZone = (st, z) => obj(PDNS + 'PSPrivateDnsZone', { Name: z.name, ResourceId: z.id, ResourceGroupName: z.resourceGroup, Tags: tags(z.tags), Etag: AZ.guid('etag:' + z.id), NumberOfRecordSets: z.records.length + 1, MaxNumberOfRecordSets: 25000, NumberOfVirtualNetworkLinks: z.links.length, MaxNumberOfVirtualNetworkLinks: 1000, NumberOfVirtualNetworkLinksWithRegistration: z.links.filter(l => l.registrationEnabled).length, MaxNumberOfVirtualNetworkLinksWithRegistration: 100 }, { str: o => o.Name });
VIEWS[PDNS + 'PSPrivateDnsZone'] = { kind: 'list', props: ['Name', 'ResourceId', 'ResourceGroupName', 'Tags', 'Etag', 'NumberOfRecordSets', 'MaxNumberOfRecordSets', 'NumberOfVirtualNetworkLinks', 'MaxNumberOfVirtualNetworkLinks', 'NumberOfVirtualNetworkLinksWithRegistration', 'MaxNumberOfVirtualNetworkLinksWithRegistration'] };
const psZoneLink = (st, z, l) => obj(PDNS + 'PSPrivateDnsVirtualNetworkLink', { Name: l.name, ResourceId: z.id + '/virtualNetworkLinks/' + l.name, ResourceGroupName: z.resourceGroup, ZoneName: z.name, VirtualNetworkId: l.vnetId, Location: null, RegistrationEnabled: l.registrationEnabled, Tags: tags({}), Etag: AZ.guid('etag:' + z.id + l.name), VirtualNetworkLinkState: 'Completed', ProvisioningState: 'Succeeded' }, { str: o => o.Name });
VIEWS[PDNS + 'PSPrivateDnsVirtualNetworkLink'] = { kind: 'list', props: ['Name', 'ResourceId', 'ResourceGroupName', 'ZoneName', 'VirtualNetworkId', 'Location', 'RegistrationEnabled', 'Tags', 'Etag', 'VirtualNetworkLinkState', 'ProvisioningState'] };
const psRecordSet = (st, z, r) => obj(PDNS + 'PSPrivateDnsRecordSet', { Id: `${z.id}/A/${r.name}`, Name: r.name, ZoneName: z.name, ResourceGroupName: z.resourceGroup, Ttl: r.ttl, Etag: AZ.guid('etag:' + z.id + r.name), RecordType: 'A', Records: r.ips.map(ip => obj(PDNS + 'PSARecord', { Ipv4Address: ip }, { str: o => o.Ipv4Address })), Metadata: null, IsAutoRegistered: !!r.auto }, { str: o => o.Name });
VIEWS[PDNS + 'PSPrivateDnsRecordSet'] = { kind: 'list', props: ['Id', 'Name', 'ZoneName', 'ResourceGroupName', 'Ttl', 'Etag', 'RecordType', 'Records', 'Metadata', 'IsAutoRegistered'] };
function psProbe(st, lb, p) { return obj(NETV('PSProbe'), { Name: p.name, Id: lb.id + '/probes/' + p.name, Etag: AZ.view.etag(lb.id + p.name), ProvisioningState: 'Succeeded', Protocol: p.protocol, Port: p.port, IntervalInSeconds: p.intervalInSeconds, NumberOfProbes: p.numberOfProbes, ProbeThreshold: p.probeThreshold, RequestPath: p.requestPath, LoadBalancingRules: lb.loadBalancingRules.filter(r => r.probe && r.probe.name === p.name).map(r => ref(lb.id + '/loadBalancingRules/' + r.name)) }, { str: o => o.Name }); }
VIEWS[NETV('PSProbe')] = { kind: 'list', props: ['Name', 'Id', 'Etag', 'ProvisioningState', 'Protocol', 'Port', 'IntervalInSeconds', 'NumberOfProbes', 'ProbeThreshold', 'RequestPath', J('LoadBalancingRules')] };
function psLb(st, lb) { return obj(NETV('PSLoadBalancer'), { Name: lb.name, ResourceGroupName: lb.resourceGroup, Location: lb.location, Id: lb.id, Etag: AZ.view.etag(lb.id), ResourceGuid: AZ.guid('rguid:' + lb.id), ProvisioningState: 'Succeeded', Tags: tags(lb.tags), FrontendIpConfigurations: lb.frontendIPConfigurations.map(f => ({ Name: f.name, PrivateIpAddress: f.privateIPAddress, PublicIpAddress: f.publicIPAddress ? ref(f.publicIPAddress.id) : null })), BackendAddressPools: lb.backendAddressPools.map(p => ({ Name: p.name, Id: lb.id + '/backendAddressPools/' + p.name, BackendIpConfigurations: AZ.lbBackends(st, lb, p.name).map(n => ref(n.id + '/ipConfigurations/' + n.ipConfigurations[0].name)) })), LoadBalancingRules: lb.loadBalancingRules.map(r => ({ Name: r.name, Protocol: r.protocol, FrontendPort: r.frontendPort, BackendPort: r.backendPort, Probe: r.probe ? ref(lb.id + '/probes/' + r.probe.name) : null })), Probes: lb.probes.map(p => psProbe(st, lb, p)), InboundNatRules: [], InboundNatPools: [], Sku: { Name: lb.sku.name, Tier: lb.sku.tier } }, { str: o => o.Id }); }
VIEWS[NETV('PSLoadBalancer')] = { kind: 'list', props: ['Name', 'ResourceGroupName', 'Location', 'Id', 'Etag', 'ResourceGuid', 'ProvisioningState', 'Tags', J('FrontendIpConfigurations'), J('BackendAddressPools'), J('LoadBalancingRules'), { h: 'Probes', p: 'Probes', fmt: v => jsonText(toArr(v || []).map(p => ({ Name: getProp(p, 'Name'), Protocol: getProp(p, 'Protocol'), Port: getProp(p, 'Port'), IntervalInSeconds: getProp(p, 'IntervalInSeconds'), NumberOfProbes: getProp(p, 'NumberOfProbes'), RequestPath: getProp(p, 'RequestPath') }))) }, J('InboundNatRules'), J('InboundNatPools'), J('Sku')] };
const psWatcher = (st, nw) => obj(NETV('PSNetworkWatcher'), { Name: nw.name, ResourceGroupName: nw.resourceGroup, Id: nw.id, Etag: AZ.view.etag(nw.id), Location: nw.location, Tags: tags({}), ProvisioningState: 'Succeeded' }, { str: o => o.Id });
VIEWS[NETV('PSNetworkWatcher')] = { kind: 'list', props: ['Name', 'Id', 'Etag', 'Location', 'Tags', 'ProvisioningState'] };
VIEWS[NETV('PSIPFlowVerifyResult')] = { kind: 'list', props: ['Access', 'RuleName'] };
VIEWS[NETV('PSNextHopResult')] = { kind: 'list', props: ['NextHopType', 'NextHopIpAddress', 'RouteTableId'] };
VIEWS[NETV('PSConnectivityInformation')] = { kind: 'list', props: [J('Hops'), 'ConnectionStatus', 'AvgLatencyInMs', 'MinLatencyInMs', 'MaxLatencyInMs', 'ProbesSent', 'ProbesFailed'] };
VIEWS[NETV('PSEffectiveNetworkSecurityGroup')] = { kind: 'list', props: [J('NetworkSecurityGroup'), J('Association'), J('EffectiveSecurityRules'), 'TagMap'] };
VIEWS[NETV('PSEffectiveSecurityRule')] = { kind: 'list', props: ['Name', 'Protocol', 'SourcePortRange', 'DestinationPortRange', 'SourceAddressPrefix', 'DestinationAddressPrefix', 'ExpandedSourceAddressPrefix', 'ExpandedDestinationAddressPrefix', 'Access', 'Priority', 'Direction'] };

/* ---------- storage ---------- */
function psNetRules(sa) { const nr = sa.networkRuleSet; return obj(NS.sto + 'PSNetworkRuleSet', { Bypass: nr.bypass, DefaultAction: nr.defaultAction, IpRules: nr.ipRules.map(r => obj(NS.sto + 'PSIpRule', { Action: 'Allow', IPAddressOrRange: r.value }, { str: o => o.IPAddressOrRange })), VirtualNetworkRules: nr.virtualNetworkRules.map(r => obj(NS.sto + 'PSVirtualNetworkRule', { Action: 'Allow', VirtualNetworkResourceId: r.id, State: 'Succeeded' }, { str: o => o.VirtualNetworkResourceId })), ResourceAccessRules: [] }); }
VIEWS[NS.sto + 'PSNetworkRuleSet'] = { kind: 'list', props: ['Bypass', 'DefaultAction', { h: 'IpRules', p: 'IpRules', fmt: bracket }, { h: 'VirtualNetworkRules', p: 'VirtualNetworkRules', fmt: bracket }, { h: 'ResourceAccessRules', p: 'ResourceAccessRules', fmt: bracket }] };
function psCtx(st, sa, auth) { const ep = s => `https://${sa.name}.${s}.core.windows.net/`; return obj('Microsoft.WindowsAzure.Commands.Storage.AzureStorageContext', { StorageAccountName: sa.name, BlobEndPoint: ep('blob'), TableEndPoint: ep('table'), QueueEndPoint: ep('queue'), FileEndPoint: ep('file'), Context: 'Microsoft.WindowsAzure.Commands.Storage.AzureStorageContext', Name: '', EndPointSuffix: 'core.windows.net/' }, { str: () => 'Microsoft.WindowsAzure.Commands.Storage.AzureStorageContext', src: { kind: 'ctx', account: sa.name, auth } }); }
VIEWS['Microsoft.WindowsAzure.Commands.Storage.AzureStorageContext'] = { kind: 'list', props: ['StorageAccountName', 'BlobEndPoint', 'TableEndPoint', 'QueueEndPoint', 'FileEndPoint', 'Context', 'Name', 'EndPointSuffix'] };
function psSa(st, sa) {
  const ep = s => `https://${sa.name}.${s}.core.windows.net/`;
  return obj(NS.sto + 'PSStorageAccount', { ResourceGroupName: sa.resourceGroup, StorageAccountName: sa.name, Id: sa.id, Location: sa.location, Sku: { Name: sa.sku.name, Tier: sa.sku.tier }, Kind: sa.kind, AccessTier: sa.accessTier, CreationTime: new Date(sa.createdOn || st.start), PrimaryEndpoints: { Blob: ep('blob'), Queue: ep('queue'), Table: ep('table'), File: ep('file'), Web: `https://${sa.name}.z6.web.core.windows.net/`, Dfs: ep('dfs') }, PrimaryLocation: sa.location, ProvisioningState: 'Succeeded', SecondaryLocation: /GRS/.test(sa.sku.name) ? 'northeurope' : null, StatusOfPrimary: 'Available', Tags: tags(sa.tags), EnableHttpsTrafficOnly: sa.supportsHttpsTrafficOnly, LargeFileSharesState: null, NetworkRuleSet: psNetRules(sa), AllowBlobPublicAccess: sa.allowBlobPublicAccess, MinimumTlsVersion: sa.minimumTlsVersion, AllowSharedKeyAccess: sa.allowSharedKeyAccess, PublicNetworkAccess: sa.publicNetworkAccess, Context: psCtx(st, sa, { kind: 'key' }) }, { str: o => o.StorageAccountName });
}
VIEWS[NS.sto + 'PSStorageAccount'] = { kind: 'table', cols: [{ h: 'StorageAccountName', p: 'StorageAccountName' }, { h: 'ResourceGroupName', p: 'ResourceGroupName' }, { h: 'PrimaryLocation', p: 'PrimaryLocation' }, { h: 'SkuName', get: o => getProp(o.Sku, 'Name') }, { h: 'Kind', p: 'Kind' }, { h: 'AccessTier', p: 'AccessTier' }, { h: 'CreationTime', p: 'CreationTime' }, { h: 'ProvisioningState', p: 'ProvisioningState' }, { h: 'EnableHttpsTrafficOnly', p: 'EnableHttpsTrafficOnly' }] };

/* ---------- monitor, backup, web, key vault ---------- */
function psEvent(st, e) {
  const props = new Hashtable(); props.set('statusCode', e.statusCode || 'OK'); if (e.statusMessage) props.set('statusMessage', e.statusMessage); props.set('entity', e.resourceId);
  return obj(NS.mon + 'PSEventData', { Authorization: { Action: e.op, Scope: e.resourceId }, Caller: e.caller, CorrelationId: e.correlationId, Description: '', EventDataId: AZ.guid('ev:' + e.correlationId + e.status), EventName: e.status === 'Started' ? 'BeginRequest' : 'EndRequest', Category: e.category, EventTimestamp: new Date(e.t), Id: `${e.resourceId}/events/${AZ.guid('ev:' + e.correlationId)}`, Level: e.level, OperationId: AZ.guid('op:' + e.correlationId), OperationName: e.op, Properties: props, ResourceGroupName: e.rg || null, ResourceProviderName: AZ.parseId(e.resourceId).provider || 'Microsoft.Resources', ResourceId: e.resourceId, Status: e.status, SubStatus: e.statusCode && e.statusCode !== 'OK' ? e.statusCode : '', SubmissionTimestamp: new Date(e.t + 9000), SubscriptionId: st.sub.id }, { str: o => o.Id });
}
VIEWS[NS.mon + 'PSEventData'] = { kind: 'list', props: ['Caller', 'CorrelationId', 'EventTimestamp', 'Level', 'OperationName', 'ResourceGroupName', 'ResourceId', 'Status', 'SubStatus', { h: 'Properties', p: 'Properties', fmt: v => (v instanceof Hashtable ? v.entries().map(x => x.k.padEnd(14) + ': ' + toStr(x.v)).join('\n') : '') }] };
VIEWS[NS.mon + 'PSMetric'] = { kind: 'list', props: ['Id', { h: 'Name', p: 'Name', fmt: v => `\nLocalizedValue : ${getProp(v, 'LocalizedValue')}\nValue          : ${getProp(v, 'Value')}` }, 'Type', 'Unit', 'Data', 'Timeseries'] };
VIEWS[NS.mon + 'PSMetricValue'] = { kind: 'table', cols: [{ h: 'TimeStamp', p: 'TimeStamp' }, { h: 'Average', p: 'Average' }, { h: 'Minimum', p: 'Minimum' }, { h: 'Maximum', p: 'Maximum' }, { h: 'Total', p: 'Total' }, { h: 'Count', p: 'Count' }] };
function psAlert(st, al) { const c0 = al.criteria.allOf; return obj(NS.mon + 'Alert.PSMetricAlertRuleV2', { Criteria: c0.map((c, i) => obj(NS.mon + 'Alert.PSMetricCriteria', { Name: c.name || 'cond' + i, MetricName: c.metricName, OperatorProperty: c.operator, Threshold: c.threshold, TimeAggregation: c.timeAggregation, CriterionType: 'StaticThresholdCriterion' }, { str: o => `${o.TimeAggregation} ${o.MetricName} ${o.OperatorProperty} ${o.Threshold}` })), Actions: (al.actions || []).map(a => obj(NS.mon + 'Alert.PSActionGroup', { ActionGroupId: a.actionGroupId }, { str: o => o.ActionGroupId })), Description: al.description || '', Severity: al.severity, Enabled: al.enabled, Scopes: al.scopes.slice(), EvaluationFrequency: al.evaluationFrequency, WindowSize: al.windowSize, TargetResourceType: '', AutoMitigate: true, Id: al.id, Name: al.name, Type: 'Microsoft.Insights/metricAlerts', Location: 'global', ResourceGroup: al.resourceGroup }, { str: o => o.Id }); }
VIEWS[NS.mon + 'Alert.PSMetricAlertRuleV2'] = { kind: 'list', props: ['Criteria', 'Actions', 'Description', 'Severity', 'Enabled', 'Scopes', 'EvaluationFrequency', 'WindowSize', 'TargetResourceType', 'AutoMitigate', 'Id', 'Name', 'Type', 'Location', 'ResourceGroup'] };
function psAg(st, ag) { return obj(NS.mon + 'PSActionGroupResource', { GroupShortName: ag.groupShortName, Enabled: ag.enabled, EmailReceivers: (ag.emailReceivers || []).map(r => obj(NS.mon + 'PSEmailReceiver', { Name: r.name, EmailAddress: r.emailAddress, Status: r.status, UseCommonAlertSchema: true }, { str: o => `${o.Name} <${o.EmailAddress}> ${o.Status}` })), SmsReceivers: ag.smsReceivers || [], WebhookReceivers: [], Id: ag.id, Name: ag.name, Type: 'Microsoft.Insights/ActionGroups', Location: 'Global', ResourceGroupName: ag.resourceGroup }, { str: o => o.Id }); }
VIEWS[NS.mon + 'PSActionGroupResource'] = { kind: 'list', props: ['GroupShortName', 'Enabled', 'EmailReceivers', 'SmsReceivers', 'WebhookReceivers', 'Id', 'Name', 'Type', 'Location', 'ResourceGroupName'] };
const LAW = 'Microsoft.Azure.Commands.OperationalInsights.Models.';
const psLaw = (st, w) => obj(LAW + 'PSWorkspace', { Name: w.name, ResourceGroupName: w.resourceGroup, ResourceId: w.id, Location: w.location, Tags: tags(w.tags), Sku: 'pergb2018', CustomerId: w.customerId, PortalUrl: 'https://portal.loganalytics.io/Subscriptions/' + st.sub.id + '/workspaces/' + w.name, ProvisioningState: 'Succeeded', RetentionInDays: w.retentionInDays || 30 }, { str: o => o.ResourceId });
VIEWS[LAW + 'PSWorkspace'] = { kind: 'list', props: ['Name', 'ResourceGroupName', 'ResourceId', 'Location', 'Tags', 'Sku', 'CustomerId', 'PortalUrl', 'ProvisioningState', 'RetentionInDays'] };
VIEWS[LAW + 'Query.PSQueryResponse'] = { kind: 'list', props: ['Results', 'Render', 'Statistics', 'Error'] };
const MONDCR = 'Microsoft.Azure.PowerShell.Cmdlets.Monitor.DataCollection.Models.';
function psDcr(st, d) { return obj(MONDCR + 'DataCollectionRuleResource', { Name: d.name, ResourceGroupName: d.resourceGroup, Location: d.location, Kind: d.kind || 'Linux', DataFlow: [{ Stream: d.streams || [], Destination: ['la-dest'] }], DestinationLogAnalytic: d.destinations.map(id => { const w = AZ.get(st, id); return obj(MONDCR + 'LogAnalyticsDestination', { Name: 'la-dest', WorkspaceResourceId: id, WorkspaceId: w ? w.customerId : null }, { str: o => o.WorkspaceResourceId }); }), Description: d.description || null, Id: d.id, ImmutableId: 'dcr-' + AZ.hex(d.id, 32), ProvisioningState: 'Succeeded', Type: T.dcr }, { str: o => o.Id }); }
VIEWS[MONDCR + 'DataCollectionRuleResource'] = { kind: 'list', props: ['Name', 'ResourceGroupName', 'Location', 'Kind', J('DataFlow'), 'DestinationLogAnalytic', 'Description', 'Id', 'ImmutableId', 'ProvisioningState', 'Type'] };
const psDcrAssoc = (st, d, a) => obj(MONDCR + 'DataCollectionRuleAssociationProxyOnlyResource', { Name: a.name, DataCollectionRuleId: d.id, Description: null, Id: a.resourceId + '/providers/Microsoft.Insights/dataCollectionRuleAssociations/' + a.name, ProvisioningState: 'Succeeded', Type: 'Microsoft.Insights/dataCollectionRuleAssociations' }, { str: o => o.Id });
VIEWS[MONDCR + 'DataCollectionRuleAssociationProxyOnlyResource'] = { kind: 'list', props: ['Name', 'DataCollectionRuleId', 'Description', 'Id', 'ProvisioningState', 'Type'] };
const DIAG = 'Microsoft.Azure.PowerShell.Cmdlets.Monitor.DiagnosticSetting.Models.Api20210501Preview.DiagnosticSettingsResource';
const psDiag = (st, r, d) => obj(DIAG, { Name: d.name, Id: r.id + '/providers/microsoft.insights/diagnosticSettings/' + d.name, WorkspaceId: d.workspaceId, StorageAccountId: null, Log: d.logs.map(l => obj(DIAG + '.Log', { Category: l.category, Enabled: l.enabled }, { str: o => `${o.Category}=${o.Enabled}` })), Metric: (d.metrics || []).map(m => obj(DIAG + '.Metric', { Category: m.category, Enabled: m.enabled }, { str: o => `${o.Category}=${o.Enabled}` })) }, { str: o => o.Id });
VIEWS[DIAG] = { kind: 'list', props: ['Name', 'Id', 'WorkspaceId', 'StorageAccountId', 'Log', 'Metric'] };
const RS = 'Microsoft.Azure.Commands.RecoveryServices.Backup.Cmdlets.Models.';
const psVault = (st, v) => obj('Microsoft.Azure.Commands.RecoveryServices.ARSVault', { Name: v.name, ID: v.id, Type: T.rsv, Location: v.location, ResourceGroupName: v.resourceGroup, SubscriptionId: st.sub.id, Properties: 'Microsoft.Azure.Commands.RecoveryServices.ARSVaultProperties' }, { str: o => o.ID });
VIEWS['Microsoft.Azure.Commands.RecoveryServices.ARSVault'] = { kind: 'list', props: ['Name', 'ID', 'Type', 'Location', 'ResourceGroupName', 'SubscriptionId', 'Properties'] };
const psJob = (st, v, j) => obj(RS + 'AzureVmJob', { WorkloadName: j.entityFriendlyName, Operation: j.operation, Status: j.status, StartTime: new Date(Date.parse(j.startTime)), EndTime: j.endTime ? new Date(Date.parse(j.endTime)) : null, JobID: j.name, Duration: j.duration, ActivityId: AZ.guid('act:' + j.name), BackupManagementType: 'AzureVM', ErrorDetails: (j.errorDetails || []).map(e => obj(RS + 'AzureJobErrorInfo', { ErrorCode: e.errorCode, ErrorMessage: e.errorString, Recommendations: e.recommendations }, { str: o => o.ErrorCode })) }, { str: o => o.JobID, src: { kind: 'job', vault: v.id } });
VIEWS[RS + 'AzureVmJob'] = { kind: 'table', cols: [{ h: 'WorkloadName', p: 'WorkloadName' }, { h: 'Operation', p: 'Operation' }, { h: 'Status', p: 'Status' }, { h: 'StartTime', p: 'StartTime' }, { h: 'EndTime', p: 'EndTime' }, { h: 'JobID', p: 'JobID' }] };
VIEWS[RS + 'AzureJobErrorInfo'] = { kind: 'list', props: ['ErrorCode', 'ErrorMessage', 'Recommendations'] };
const psItem = (st, v, it) => obj(RS + 'AzureVmItem', { Name: `VM;iaasvmcontainerv2;${AZ.get(st, it.sourceResourceId) ? AZ.get(st, it.sourceResourceId).resourceGroup.toLowerCase() : 'rg'};${it.friendlyName}`, ContainerType: 'AzureVM', ContainerUniqueName: it.containerName, WorkloadType: 'AzureVM', ProtectionStatus: it.healthStatus === 'Passed' ? 'Healthy' : 'Unhealthy', HealthStatus: it.healthStatus, ProtectionState: it.protectionState, LastBackupStatus: it.lastBackupStatus, LastBackupTime: it.lastBackupTime ? new Date(Date.parse(it.lastBackupTime)) : null, PolicyId: v.id + '/backupPolicies/' + it.policyName, VirtualMachineId: it.sourceResourceId, DeleteState: 'NotDeleted' }, { str: o => o.Name, src: { kind: 'item', vault: v.id, item: it.name } });
VIEWS[RS + 'AzureVmItem'] = { kind: 'table', cols: [{ h: 'Name', p: 'Name' }, { h: 'ContainerType', p: 'ContainerType' }, { h: 'ContainerUniqueName', p: 'ContainerUniqueName' }, { h: 'WorkloadType', p: 'WorkloadType' }, { h: 'ProtectionStatus', p: 'ProtectionStatus' }, { h: 'HealthStatus', p: 'HealthStatus' }, { h: 'DeleteState', p: 'DeleteState' }] };
const WEB = 'Microsoft.Azure.Commands.WebApps.Models.';
function psSite(st, app, slot) {
  const src = slot ? app.slots[slot] : app;
  return obj(WEB + 'PSSite', { Name: slot ? `${app.name}/${slot}` : app.name, State: app.state, ResourceGroup: app.resourceGroup, DefaultHostName: slot ? `${app.name}-${slot}.azurewebsites.net` : app.defaultHostName, Location: app.location, Kind: 'app,linux', Enabled: app.state === 'Running', HttpsOnly: true, ServerFarmId: app.planId, Identity: app.identity ? { PrincipalId: app.identity.principalId, TenantId: st.tenant.id, Type: 'SystemAssigned' } : null, SiteConfig: obj(WEB + 'SiteConfig', { AppSettings: src.appSettings.map(s => obj('Microsoft.Azure.Management.WebSites.Models.NameValuePair', { Name: s.name, Value: s.value }, { str: o => o.Name })), LinuxFxVersion: app.siteConfig.linuxFxVersion, AlwaysOn: app.siteConfig.alwaysOn, HealthCheckPath: app.siteConfig.healthCheckPath || null, AppCommandLine: app.siteConfig.appCommandLine || '' }, { str: () => 'Microsoft.Azure.Management.WebSites.Models.SiteConfig' }), Id: app.id + (slot ? '/slots/' + slot : ''), Type: slot ? 'Microsoft.Web/sites/slots' : 'Microsoft.Web/sites' }, { str: o => o.Name, src: { kind: 'site', id: app.id, slot } });
}
VIEWS[WEB + 'PSSite'] = { kind: 'list', props: ['Name', 'State', 'ResourceGroup', 'DefaultHostName', 'Location', 'Kind', 'Enabled', 'HttpsOnly', 'ServerFarmId', 'Identity', 'SiteConfig', 'Id', 'Type'] };
VIEWS['Microsoft.Azure.Management.WebSites.Models.NameValuePair'] = { kind: 'table', cols: [{ h: 'Name', p: 'Name' }, { h: 'Value', p: 'Value' }] };
const KVT = 'Microsoft.Azure.Commands.KeyVault.Models.';
const psKv = (st, kv) => obj(KVT + 'PSKeyVault', { VaultName: kv.name, ResourceGroupName: kv.resourceGroup, Location: kv.location, ResourceId: kv.id, VaultUri: `https://${kv.name}.vault.azure.net/`, TenantId: st.tenant.id, Sku: 'Standard', EnableRbacAuthorization: true, EnableSoftDelete: true, SoftDeleteRetentionInDays: 90, EnablePurgeProtection: kv.purgeProtection || null, PublicNetworkAccess: 'Enabled', Tags: tags(kv.tags) }, { str: o => o.VaultName });
VIEWS[KVT + 'PSKeyVault'] = { kind: 'list', props: [{ h: 'Vault Name', p: 'VaultName' }, { h: 'Resource Group Name', p: 'ResourceGroupName' }, { h: 'Location', p: 'Location' }, { h: 'Resource ID', p: 'ResourceId' }, { h: 'Vault URI', p: 'VaultUri' }, { h: 'Tenant ID', p: 'TenantId' }, { h: 'SKU', p: 'Sku' }, { h: 'Enabled For RBAC Authorization?', p: 'EnableRbacAuthorization' }, { h: 'Soft Delete Enabled?', p: 'EnableSoftDelete' }, { h: 'Soft Delete Retention Period (days)', p: 'SoftDeleteRetentionInDays' }, { h: 'Purge Protection Enabled?', p: 'EnablePurgeProtection' }, { h: 'Public Network Access', p: 'PublicNetworkAccess' }, { h: 'Tags', p: 'Tags' }] };
VIEWS[KVT + 'PSKeyVaultSecretIdentityItem'] = { kind: 'list', props: [{ h: 'Vault Name', p: 'VaultName' }, 'Name', 'Version', 'Id', 'Enabled', 'Expires', { h: 'Not Before', p: 'NotBefore' }, 'Created', 'Updated', { h: 'Content Type', p: 'ContentType' }, 'Tags'] };

/* ================= Az.Accounts ================= */
azdef('Connect-AzAccount', 'Az.Accounts', { noLogin: true, tag: 'account', params: { UseDeviceAuthentication: P('switch'), Identity: P('switch'), Tenant: P('string'), Subscription: P('string') }, run(c, st) {
  if (st) { c.warn('Cloud Shell is already authenticated. Run Connect-AzAccount only to switch to a different account.'); return [psContext(st)]; }
  if (!AZ.envs || !AZ.envs.sandbox) throw c.fail('Connect-AzAccount is not available in this console.');
  c.env.az = AZ.envs.sandbox(); c.warn('To sign in, use a web browser to open the page https://microsoft.com/devicelogin and enter the code SIM4LAB7Q to authenticate.'); c.noteAfter('סימולציה: התחברתם לסביבת המעבדה contoso-lab. אין כאן חיבור ל-Azure אמיתי.');
  return [psContext(c.env.az)];
} });
azdef('Get-AzContext', 'Az.Accounts', { tag: 'account', params: { ListAvailable: P('switch') }, run: (c, st) => [psContext(st)] });
azdef('Set-AzContext', 'Az.Accounts', { tag: 'account', params: { Subscription: P('string', { pos: 0, alias: ['SubscriptionId', 'SubscriptionName'] }), Tenant: P('string') }, run(c, st) { const s = c.p.Subscription; if (s && ![lc(st.sub.id), lc(st.sub.name)].includes(lc(s))) throw c.fail(`Please provide a valid tenant or a valid subscription.`, { category: 'CloseError', errorId: 'Microsoft.Azure.Commands.Profile.SetAzureRMContextCommand' }); return [psContext(st)]; } });
azdef('Get-AzSubscription', 'Az.Accounts', { tag: 'account', params: { SubscriptionId: P('string'), SubscriptionName: P('string'), TenantId: P('string') }, run: (c, st) => [psSub(st)] });

/* ================= Az.Resources: groups, resources, locks ================= */
azdef('Get-AzResourceGroup', 'Az.Resources', { tag: 'rg', params: { Name: P('string', { pos: 0, alias: ['ResourceGroupName'] }), Location: P('string'), Tag: P('hashtable') }, run(c, st) {
  if (c.p.Name) { const rg = AZ.rg(st, c.p.Name); if (!rg) throw c.fail(`Provided resource group does not exist.`, { category: 'CloseError', errorId: 'ResourceGroupNotFound' }); return [psRg(st, rg)]; }
  return Object.values(st.rgs).sort((a, b) => (lc(a.name) < lc(b.name) ? -1 : 1)).map(rg => psRg(st, rg));
} });
/* resource groups and tags */
const htTags = h => { const o = {}; if (!h) return o; if (h instanceof Hashtable) { h.entries().forEach(e => { o[e.k] = e.v == null ? '' : toStr(e.v); }); return o; } for (const [k, v] of Object.entries(h)) o[k] = v == null ? '' : toStr(v); return o; };
const psTagDoc = (st, t) => obj('Microsoft.Azure.Commands.Resources.Models.Tags.PSTagResource', { Id: t.id + '/providers/Microsoft.Resources/tags/default', Name: 'default', Type: 'Microsoft.Resources/tags', Properties: obj('Microsoft.Azure.Commands.Resources.Models.Tags.PSTagsObject', { TagsProperty: tags(t.tags) }, { str: () => 'Microsoft.Azure.Commands.Resources.Models.Tags.PSTagsObject' }) });
VIEWS['Microsoft.Azure.Commands.Resources.Models.Tags.PSTagResource'] = { kind: 'custom', render: o => ['', `Id         : ${toStr(getProp(o, 'Id'))}`, `Name       : ${toStr(getProp(o, 'Name'))}`, `Type       : ${toStr(getProp(o, 'Type'))}`, 'Properties :'].concat(tagTable(getProp(getProp(o, 'Properties'), 'TagsProperty'), '             '), ['']) };
function psTagTarget(st, id) { const r = AZ.get(st, id); if (r) return r; const m = /^\/subscriptions\/[^/]+\/resourceGroups\/([^/]+)$/i.exec(String(id || '').replace(/\/+$/, '')); if (m && AZ.rg(st, m[1])) return AZ.rg(st, m[1]); throw AZ.err('ResourceNotFound', `The Resource '${id}' was not found.`); }
azdef('New-AzResourceGroup', 'Az.Resources', { tag: 'rg-create', write: true, params: { Name: P('string', { pos: 0, alias: ['ResourceGroupName'] }), Location: P('string', { pos: 1 }), Tag: P('hashtable'), Force: P('switch') }, run(c, st) { need(c, 'Name', 'Location'); const r = okOr(AZ.rgCreate(st, c.p.Name, c.p.Location, c.has('Tag') ? htTags(c.p.Tag) : null, { via: 'ps' })); return [psRg(st, r.rg)]; } });
azdef('Set-AzResourceGroup', 'Az.Resources', { tag: 'tags-set', write: true, params: { Name: P('string', { pos: 0, alias: ['ResourceGroupName'] }), Tag: P('hashtable'), Id: P('string') }, run(c, st) { const rg = c.p.Id ? psTagTarget(st, c.p.Id) : AZ.rg(st, c.p.Name || ''); if (!rg) throw c.fail('Provided resource group does not exist.', { category: 'CloseError', errorId: 'ResourceGroupNotFound' }); need(c, 'Tag'); okOr(AZ.tagsSet(st, rg, htTags(c.p.Tag), { via: 'ps' })); c.noteAfter('‎-Tag‎ ב-Set-AzResourceGroup מחליף את כל התגיות. להוספה בלי מחיקה: Update-AzTag -Operation Merge.'); return [psRg(st, rg)]; } });
azdef('Get-AzTag', 'Az.Resources', { tag: 'tags', params: { ResourceId: P('string'), Name: P('string', { pos: 0 }) }, run(c, st) { if (!c.p.ResourceId) throw c.fail('In this lab use: Get-AzTag -ResourceId <resource or resource group ID>', { category: 'InvalidArgument', errorId: 'MissingResourceId' }); return [psTagDoc(st, psTagTarget(st, c.p.ResourceId))]; } });
azdef('New-AzTag', 'Az.Resources', { tag: 'tags-set', write: true, params: { ResourceId: P('string'), Tag: P('hashtable') }, run(c, st) { need(c, 'ResourceId', 'Tag'); const t = psTagTarget(st, c.p.ResourceId); okOr(AZ.tagsSet(st, t, htTags(c.p.Tag), { via: 'ps' })); return [psTagDoc(st, t)]; } });
azdef('Update-AzTag', 'Az.Resources', { tag: 'tags-set', write: true, params: { ResourceId: P('string'), Tag: P('hashtable'), Operation: P('enum', { values: ['Merge', 'Replace', 'Delete'] }) }, run(c, st) {
  need(c, 'ResourceId', 'Tag', 'Operation'); const t = psTagTarget(st, c.p.ResourceId); const given = htTags(c.p.Tag); let tags = Object.assign({}, t.tags || {});
  if (c.p.Operation === 'Merge') Object.assign(tags, given); else if (c.p.Operation === 'Replace') tags = given; else for (const [k, v] of Object.entries(given)) { const cur = Object.keys(tags).find(x => lc(x) === lc(k)); if (cur && (v === '' || tags[cur] === v)) delete tags[cur]; }
  okOr(AZ.tagsSet(st, t, tags, { via: 'ps' })); return [psTagDoc(st, t)];
} });
azdef('Get-AzResource', 'Az.Resources', { tag: 'resource-list', params: { Name: P('string', { pos: 0 }), ResourceGroupName: P('string'), ResourceType: P('string'), ResourceId: P('string') }, run(c, st) {
  if (c.p.ResourceId) { const r = AZ.get(st, c.p.ResourceId); if (!r) throw AZ.err('ResourceNotFound', `The Resource '${c.p.ResourceId}' was not found.`); return [psRes(st, r)]; }
  checkRg(st, c.p.ResourceGroupName);
  return Object.values(st.res).filter(r => (!c.p.ResourceGroupName || lc(r.resourceGroup) === lc(c.p.ResourceGroupName)) && (!c.p.ResourceType || lc(r.type) === lc(c.p.ResourceType)) && (!c.p.Name || PSX.wild(c.p.Name).test(r.name))).sort((a, b) => (lc(a.resourceGroup + a.type + a.name) < lc(b.resourceGroup + b.type + b.name) ? -1 : 1)).map(r => psRes(st, r));
} });
azdef('Remove-AzResourceGroup', 'Az.Resources', { tag: 'rg-delete', write: true, params: { Name: P('string', { pos: 0, alias: ['ResourceGroupName'] }), Force: P('switch'), AsJob: P('switch') }, run(c, st) {
  need(c, 'Name'); const rg = AZ.rg(st, c.p.Name); if (!rg) throw c.fail('Provided resource group does not exist.', { category: 'CloseError', errorId: 'ResourceGroupNotFound' });
  if (!yes(c, `Are you sure you want to remove resource group '${rg.name}'`)) return [];
  okOr(AZ.rgDelete(st, rg, { via: 'ps' })); return [true];
} });
function lockScopeOf(c, st) {
  if (c.p.Scope) return c.p.Scope;
  if (c.p.ResourceName) { need(c, 'ResourceType', 'ResourceGroupName'); checkRg(st, c.p.ResourceGroupName); const r = Object.values(st.res).find(x => lc(x.name) === lc(c.p.ResourceName) && lc(x.type) === lc(c.p.ResourceType) && lc(x.resourceGroup) === lc(c.p.ResourceGroupName)); if (!r) throw notFound(c.p.ResourceType, c.p.ResourceName, c.p.ResourceGroupName); return r.id; }
  if (c.p.ResourceGroupName) { checkRg(st, c.p.ResourceGroupName); return AZ.rgScope(st, c.p.ResourceGroupName); }
  return AZ.subScope(st);
}
const LOCKP = { LockName: P('string', { alias: ['ExtensionResourceName', 'Name'] }), ResourceGroupName: P('string'), ResourceName: P('string'), ResourceType: P('string'), Scope: P('string'), LockId: P('string', { alias: ['Id', 'ResourceId'] }) };
azdef('Get-AzResourceLock', 'Az.Resources', { tag: 'lock-list', params: Object.assign({ AtScope: P('switch') }, LOCKP), run(c, st) {
  if (c.p.LockId) { const l = st.locks.find(x => lc(x.id) === lc(c.p.LockId)); if (!l) throw AZ.err('LockNotFound', `The lock '${c.p.LockId}' could not be found.`); return [psLock(st, l)]; }
  const scope = lockScopeOf(c, st);
  /* without -AtScope: locks at, above and below the scope; with -AtScope: at or above */
  let out = st.locks.filter(l => AZ.scopeCovers(l.scope, scope) || (!c.p.AtScope && AZ.scopeCovers(scope, l.scope)));
  if (c.p.LockName) out = out.filter(l => lc(l.name) === lc(c.p.LockName));
  return out.map(l => psLock(st, l));
} });
azdef('New-AzResourceLock', 'Az.Resources', { tag: 'lock-create', write: true, params: Object.assign({ LockLevel: P('enum', { values: ['CanNotDelete', 'ReadOnly'], alias: ['Level'], enumType: 'Microsoft.Azure.Commands.ResourceManager.Cmdlets.Entities.Locks.LockLevel' }), LockNotes: P('string', { alias: ['Notes'] }), Force: P('switch') }, LOCKP), run(c, st) {
  need(c, 'LockName', 'LockLevel'); const scope = lockScopeOf(c, st);
  if (!yes(c, `Are you sure you want to create the following lock: ${scope}/providers/Microsoft.Authorization/locks/${c.p.LockName}`)) return [];
  const r = okOr(AZ.lockCreate(st, c.p.LockName, c.p.LockLevel, scope, c.p.LockNotes || null, { via: 'ps' })); return [psLock(st, r.lock)];
} });
azdef('Remove-AzResourceLock', 'Az.Resources', { tag: 'lock-delete', write: true, params: Object.assign({ Force: P('switch') }, LOCKP), run(c, st) {
  let l;
  if (c.p.LockId) l = st.locks.find(x => lc(x.id) === lc(c.p.LockId));
  else { need(c, 'LockName'); const scope = lockScopeOf(c, st); l = st.locks.find(x => lc(x.name) === lc(c.p.LockName) && lc(x.scope) === lc(scope)); if (!l) { const any = st.locks.find(x => lc(x.name) === lc(c.p.LockName)); const e = AZ.err('LockNotFound', `The lock '${c.p.LockName}' could not be found at scope '${scope}'.`); if (any) e.noteHe = `נעילה בשם הזה קיימת ב-${any.scope}. נעילה שעוברת בירושה מוסרים ברמה שבה הוגדרה, עם ‎-Scope‎ או ‎-ResourceGroupName‎ המתאימים.`; throw e; } }
  if (!l) throw AZ.err('LockNotFound', 'The lock could not be found.');
  if (!yes(c, `Are you sure you want to delete the following lock: ${l.id}`)) return [];
  okOr(AZ.lockDelete(st, l, { via: 'ps' })); return [true];
} });

/* ================= Az.Resources: RBAC and Entra ID ================= */
function principalArg(c, st) {
  const ref = c.p.ObjectId || c.p.SignInName || c.p.ServicePrincipalName || c.p.ApplicationId; if (!ref) return null;
  const p = AZ.principal(st, ref); if (!p) throw c.fail(`Cannot find principal using the specified options`, { category: 'CloseError', errorId: 'Microsoft.Azure.Commands.Resources.RoleAssignments' }); return p;
}
function raScope(c, st, dflt) {
  if (c.p.Scope) return c.p.Scope.replace(/\/+$/, '');
  if (c.p.ResourceGroupName) { checkRg(st, c.p.ResourceGroupName); if (c.p.ResourceName) { const r = Object.values(st.res).find(x => lc(x.name) === lc(c.p.ResourceName) && lc(x.resourceGroup) === lc(c.p.ResourceGroupName) && (!c.p.ResourceType || lc(x.type) === lc(c.p.ResourceType))); if (!r) throw notFound(c.p.ResourceType || 'resource', c.p.ResourceName, c.p.ResourceGroupName); return r.id; } return AZ.rgScope(st, c.p.ResourceGroupName); }
  return dflt;
}
const RAP = { ObjectId: P('string', { alias: ['Id', 'PrincipalId'] }), SignInName: P('string', { alias: ['Email', 'UserPrincipalName'] }), ServicePrincipalName: P('string', { alias: ['SPN'] }), ApplicationId: P('string'), RoleDefinitionName: P('string'), RoleDefinitionId: P('string'), Scope: P('string'), ResourceGroupName: P('string'), ResourceName: P('string'), ResourceType: P('string') };
azdef('Get-AzRoleAssignment', 'Az.Resources', { tag: 'ra-list', params: Object.assign({ ExpandPrincipalGroups: P('switch'), IncludeClassicAdministrators: P('switch'), AtScope: P('switch') }, RAP), run(c, st) {
  const p = principalArg(c, st); let out = st.ra.slice();
  if (p) { const ids = c.p.ExpandPrincipalGroups ? [p.id].concat(AZ.groupsOf(st, p.id)) : [p.id]; out = out.filter(a => ids.includes(a.principalId)); }
  if (c.p.RoleDefinitionName) out = out.filter(a => lc(a.roleDefinitionName) === lc(c.p.RoleDefinitionName));
  const scope = raScope(c, st, null);
  if (scope) out = out.filter(a => AZ.scopeCovers(a.scope, scope) && (!c.p.AtScope || lc(a.scope) === lc(scope)));
  return out.map(a => psRa(st, a));
} });
azdef('New-AzRoleAssignment', 'Az.Resources', { tag: 'ra-create', write: true, params: Object.assign({ Description: P('string'), AllowDelegation: P('switch') }, RAP), run(c, st) {
  const p = principalArg(c, st); if (!p) throw c.fail('Cannot process command because of one or more missing mandatory parameters: ObjectId or SignInName.', { category: 'InvalidArgument', errorId: 'MissingMandatoryParameter' });
  let role = c.p.RoleDefinitionName; if (!role && c.p.RoleDefinitionId) { const rd = Object.values(st.roleDefs).find(r => lc(r.id) === lc(c.p.RoleDefinitionId)); role = rd && rd.name; } if (!role) need(c, 'RoleDefinitionName');
  /* like the real cmdlet: no scope parameters means the whole subscription */
  const scope = raScope(c, st, AZ.subScope(st));
  if (!c.p.Scope && !c.p.ResourceGroupName) c.noteAfter('לא ציינתם ‎-Scope‎ או ‎-ResourceGroupName‎, ולכן ההקצאה נוצרה ברמת המנוי כולו. זו ברירת המחדל של New-AzRoleAssignment, ובדרך כלל היא רחבה מהנדרש.');
  const r = okOr(AZ.raCreate(st, p.id, role, scope, { via: 'ps' })); return [psRa(st, r.assignment)];
} });
azdef('Remove-AzRoleAssignment', 'Az.Resources', { tag: 'ra-delete', write: true, params: Object.assign({ PassThru: P('switch') }, RAP), run(c, st) {
  const p = principalArg(c, st); need(c, 'RoleDefinitionName'); const scope = raScope(c, st, AZ.subScope(st));
  const a = st.ra.find(x => (!p || x.principalId === p.id) && lc(x.roleDefinitionName) === lc(c.p.RoleDefinitionName) && lc(x.scope) === lc(scope));
  if (!a) throw c.fail('The provided information does not map to a role assignment.', { category: 'CloseError', errorId: 'Microsoft.Azure.Commands.Resources.RemoveAzureRoleAssignmentCommand', note: 'מחיקת הקצאה דורשת את אותו Scope שבו היא הוגדרה. בדקו עם Get-AzRoleAssignment את עמודת Scope.' });
  okOr(AZ.raDelete(st, a, { via: 'ps' })); return c.p.PassThru ? [psRa(st, a)] : [];
} });
azdef('Get-AzRoleDefinition', 'Az.Resources', { tag: 'role-def', params: { Name: P('string', { pos: 0 }), Id: P('string'), Custom: P('switch'), Scope: P('string') }, run(c, st) { const out = Object.values(st.roleDefs).filter(r => (!c.p.Name || lc(r.name) === lc(c.p.Name)) && (!c.p.Id || lc(r.id) === lc(c.p.Id)) && (!c.p.Custom || r.type === 'CustomRole')); if (c.p.Name && !out.length) throw c.fail(`Cannot find role definition with name '${c.p.Name}'.`, { category: 'CloseError', errorId: 'RoleDefinitionNotFound' }); return out.map(r => psRoleDef(st, r)); } });
azdef('Get-AzADUser', 'Az.Resources', { tag: 'ad-user', params: { UserPrincipalName: P('string', { alias: ['UPN'] }), DisplayName: P('string'), ObjectId: P('string', { alias: ['Id'] }), SignedIn: P('switch'), StartsWith: P('string') }, run(c, st) {
  if (c.p.SignedIn) return [psUser(st, st.principals[st.me])];
  const want = c.p.UserPrincipalName || c.p.ObjectId;
  let out = Object.values(st.principals).filter(p => p.type === 'User');
  if (want) out = out.filter(p => lc(p.upn) === lc(want) || lc(p.id) === lc(want));
  if (c.p.DisplayName) out = out.filter(p => lc(p.displayName) === lc(c.p.DisplayName));
  if (c.p.StartsWith) out = out.filter(p => lc(p.displayName).startsWith(lc(c.p.StartsWith)));
  if (want && !out.length) throw c.fail(`Resource '${want}' does not exist or one of its queried reference-property objects are not present.`, { category: 'InvalidOperation', errorId: 'Request_ResourceNotFound' });
  return out.map(p => psUser(st, p));
} });
function groupArg(c, st, nameKey, idKey) { const ref = c.p[idKey] || c.p[nameKey]; const g = Object.values(st.principals).find(p => p.type === 'Group' && (lc(p.id) === lc(ref) || lc(p.displayName) === lc(ref))); if (!g) throw c.fail(`Group '${ref}' does not exist.`, { category: 'InvalidOperation', errorId: 'Request_ResourceNotFound' }); return g; }
azdef('Get-AzADGroup', 'Az.Resources', { tag: 'ad-group', params: { DisplayName: P('string'), ObjectId: P('string', { alias: ['Id'] }), StartsWith: P('string') }, run(c, st) { let out = Object.values(st.principals).filter(p => p.type === 'Group'); if (c.p.DisplayName) out = out.filter(g => lc(g.displayName) === lc(c.p.DisplayName)); if (c.p.ObjectId) out = out.filter(g => lc(g.id) === lc(c.p.ObjectId)); if (c.p.StartsWith) out = out.filter(g => lc(g.displayName).startsWith(lc(c.p.StartsWith))); return out.map(g => psGroup(st, g)); } });
azdef('Get-AzADGroupMember', 'Az.Resources', { tag: 'ad-group-members', params: { GroupDisplayName: P('string'), GroupObjectId: P('string', { alias: ['ObjectId'] }) }, run(c, st) { if (!c.p.GroupDisplayName && !c.p.GroupObjectId) need(c, 'GroupDisplayName'); const g = groupArg(c, st, 'GroupDisplayName', 'GroupObjectId'); return g.members.map(id => psMember(st, st.principals[id])); } });
azdef('Add-AzADGroupMember', 'Az.Resources', { tag: 'ad-group-add', write: true, params: { TargetGroupDisplayName: P('string'), TargetGroupObjectId: P('string'), MemberUserPrincipalName: P('string[]'), MemberObjectId: P('string[]') }, run(c, st) {
  if (!c.p.TargetGroupDisplayName && !c.p.TargetGroupObjectId) need(c, 'TargetGroupDisplayName'); const g = groupArg(c, st, 'TargetGroupDisplayName', 'TargetGroupObjectId');
  const refs = (c.p.MemberUserPrincipalName || []).concat(c.p.MemberObjectId || []); if (!refs.length) need(c, 'MemberUserPrincipalName');
  for (const r of refs) { const p = AZ.principal(st, r); if (!p) throw c.fail(`Resource '${r}' does not exist or one of its queried reference-property objects are not present.`, { category: 'InvalidOperation', errorId: 'Request_ResourceNotFound' }); okOr(AZ.groupAdd(st, g, p, { via: 'ps' })); }
  return [];
} });
azdef('Get-AzADServicePrincipal', 'Az.Resources', { tag: 'ad-sp', params: { DisplayName: P('string'), ObjectId: P('string', { alias: ['Id'] }), ApplicationId: P('string', { alias: ['AppId'] }) }, run(c, st) { let out = Object.values(st.principals).filter(p => p.type === 'ServicePrincipal'); if (c.p.DisplayName) out = out.filter(p => lc(p.displayName) === lc(c.p.DisplayName)); if (c.p.ObjectId) out = out.filter(p => lc(p.id) === lc(c.p.ObjectId)); if (c.p.ApplicationId) out = out.filter(p => lc(p.appId) === lc(c.p.ApplicationId)); return out.map(p => psSp(st, p)); } });
azdef('Get-AzUserAssignedIdentity', 'Az.ManagedServiceIdentity', { tag: 'uai', params: { ResourceGroupName: P('string'), Name: P('string') }, run(c, st) { checkRg(st, c.p.ResourceGroupName); return AZ.all(st, T.uai, c.p.ResourceGroupName).filter(u => !c.p.Name || lc(u.name) === lc(c.p.Name)).map(u => obj('Microsoft.Azure.PowerShell.Cmdlets.ManagedServiceIdentity.Models.Api20230131.Identity', { Name: u.name, ResourceGroupName: u.resourceGroup, Location: u.location, Id: u.id, ClientId: u.clientId, PrincipalId: u.principalId, TenantId: u.tenantId, Type: T.uai }, { str: o => o.Id })); } });
VIEWS['Microsoft.Azure.PowerShell.Cmdlets.ManagedServiceIdentity.Models.Api20230131.Identity'] = { kind: 'list', props: ['Name', 'ResourceGroupName', 'Location', 'Id', 'ClientId', 'PrincipalId', 'TenantId', 'Type'] };

/* ================= Az.Resources: Policy ================= */
function polScope(c, st) { if (c.p.Scope) return c.p.Scope; if (c.p.ResourceGroupName) { checkRg(st, c.p.ResourceGroupName); return AZ.rgScope(st, c.p.ResourceGroupName); } return null; }
function findPolicy(c, st) { if (c.p.Id) { const p = st.policies.find(x => lc(x.id) === lc(c.p.Id)); if (!p) throw AZ.err('PolicyAssignmentNotFound', `The policy assignment '${c.p.Id}' is not found.`); return p; } need(c, 'Name'); const scope = polScope(c, st) || AZ.subScope(st); const p = st.policies.find(x => lc(x.name) === lc(c.p.Name) && lc(x.scope) === lc(scope)); if (!p) throw AZ.err('PolicyAssignmentNotFound', `The policy assignment '${c.p.Name}' is not found.`); return p; }
const POLP = { Name: P('string', { pos: 0 }), Scope: P('string'), Id: P('string', { alias: ['ResourceId'] }), ResourceGroupName: P('string') };
azdef('Get-AzPolicyAssignment', 'Az.Resources', { tag: 'policy-list', params: Object.assign({ IncludeDescendent: P('switch') }, POLP), run(c, st) {
  if (c.p.Id || (c.p.Name && polScope(c, st))) return [psPolicy(st, findPolicy(c, st))];
  const scope = polScope(c, st); let out = st.policies.slice();
  if (scope) out = out.filter(p => AZ.scopeCovers(p.scope, scope) || (c.p.IncludeDescendent && AZ.scopeCovers(scope, p.scope)));
  if (c.p.Name) out = out.filter(p => lc(p.name) === lc(c.p.Name));
  return out.map(p => psPolicy(st, p));
} });
azdef('Remove-AzPolicyAssignment', 'Az.Resources', { tag: 'policy-delete', write: true, params: Object.assign({ PassThru: P('switch') }, POLP), run(c, st) { const p = findPolicy(c, st); okOr(AZ.policyDelete(st, p, { via: 'ps' })); return c.p.PassThru ? [true] : []; } });
azdef('Set-AzPolicyAssignment', 'Az.Resources', { tag: 'policy-update', write: true, params: Object.assign({ EnforcementMode: P('enum', { values: ['Default', 'DoNotEnforce'] }), DisplayName: P('string'), Description: P('string'), NotScope: P('string[]') }, POLP), run(c, st) { const p = findPolicy(c, st); const patch = {}; if (c.p.EnforcementMode) patch.enforcementMode = c.p.EnforcementMode; if (c.p.DisplayName) patch.displayName = c.p.DisplayName; if (c.p.Description) patch.description = c.p.Description; if (c.p.NotScope) patch.notScopes = c.p.NotScope; okOr(AZ.policyUpdate(st, p, patch, { via: 'ps' })); return [psPolicy(st, p)]; } });
azdef('New-AzPolicyExemption', 'Az.Resources', { tag: 'policy-exempt', write: true, params: { Name: P('string', { pos: 0 }), PolicyAssignment: P('object'), Scope: P('string'), ExemptionCategory: P('enum', { values: ['Waiver', 'Mitigated'] }), DisplayName: P('string'), Description: P('string'), ExpiresOn: P('datetime') }, run(c, st) {
  need(c, 'Name', 'PolicyAssignment', 'Scope'); const paId = idOf(c.p.PolicyAssignment); const pa = st.policies.find(p => lc(p.id) === lc(paId) || lc(p.name) === lc(paId)); if (!pa) throw AZ.err('PolicyAssignmentNotFound', `The policy assignment '${paId}' is not found.`);
  const r = okOr(AZ.exemptionCreate(st, c.p.Name, pa, c.p.Scope, c.p.ExemptionCategory || 'Waiver', { via: 'ps' })); return [psExemption(st, r.exemption)];
} });
azdef('Get-AzPolicyExemption', 'Az.Resources', { tag: 'policy-list', params: { Name: P('string'), Scope: P('string') }, run: (c, st) => st.exemptions.filter(e => (!c.p.Name || lc(e.name) === lc(c.p.Name)) && (!c.p.Scope || AZ.scopeCovers(e.scope, c.p.Scope))).map(e => psExemption(st, e)) });

/* ================= Az.Compute ================= */
const VMP = { ResourceGroupName: P('string', { pos: 0 }), Name: P('string', { pos: 1, alias: ['VMName'] }) };
azdef('Get-AzVM', 'Az.Compute', { tag: 'vm-list', params: Object.assign({ Status: P('switch'), Location: P('string'), ResourceId: P('string'), DisplayHint: P('string') }, VMP), run(c, st) {
  if (c.p.ResourceId) { const vm = AZ.get(st, c.p.ResourceId); if (!vm) throw notFound(T.vm, String(c.p.ResourceId).split('/').pop(), AZ.parseId(c.p.ResourceId).rg || '?'); return [c.p.Status ? psInstanceView(st, vm) : psVm(st, vm)]; }
  if (c.p.Name) {
    if (!c.p.ResourceGroupName) { const vms = AZ.all(st, T.vm).filter(v => PSX.wild(c.p.Name).test(v.name)); return vms.map(v => (c.p.Status ? psVm(st, v, true, true) : psVm(st, v, true))); }
    const vm = res(st, T.vm, c.p.Name, c.p.ResourceGroupName);
    if (c.p.Status) AZ.emit(st, { kind: 'cmd', cli: 'ps', path: 'Get-AzVM -Status', tag: 'vm-instance', ok: true });
    return [c.p.Status ? psInstanceView(st, vm) : psVm(st, vm)];
  }
  const out = list(st, T.vm, c.p.ResourceGroupName).filter(v => !c.p.Location || lc(v.location) === lc(c.p.Location)).map(v => psVm(st, v, true, !!c.p.Status));
  if (c.p.Status) out.forEach(o => Object.defineProperty(o, PSX.S.VIEW, { value: VM_LIST_STATUS, configurable: true }));
  return out;
} });
function vmOf(c, st) { need(c, 'ResourceGroupName', 'Name'); return res(st, T.vm, c.p.Name, c.p.ResourceGroupName); }
azdef('Start-AzVM', 'Az.Compute', { tag: 'vm-start', write: true, params: Object.assign({ NoWait: P('switch'), AsJob: P('switch') }, VMP), run(c, st) { const vm = vmOf(c, st); okOr(AZ.vmPower(st, vm, 'start', { via: 'ps' })); return [psLro(st, true)]; } });
azdef('Restart-AzVM', 'Az.Compute', { tag: 'vm-restart', write: true, params: Object.assign({ NoWait: P('switch') }, VMP), run(c, st) { const vm = vmOf(c, st); okOr(AZ.vmPower(st, vm, 'restart', { via: 'ps' })); return [psLro(st, true)]; } });
azdef('Stop-AzVM', 'Az.Compute', { tag: 'vm-stop', write: true, params: Object.assign({ Force: P('switch'), StayProvisioned: P('switch'), NoWait: P('switch'), SkipShutdown: P('switch') }, VMP), run(c, st) {
  const vm = vmOf(c, st); if (!yes(c, 'Virtual machine stopping operation\nThis cmdlet will stop the specified virtual machine. Do you want to continue?')) return [];
  okOr(AZ.vmPower(st, vm, c.p.StayProvisioned ? 'stop' : 'deallocate', { via: 'ps' }));
  if (c.p.StayProvisioned) c.warn('The virtual machine is stopped but still allocated. You continue to be charged for compute. Run Stop-AzVM without -StayProvisioned to deallocate.');
  return [psLro(st, true)];
} });
azdef('Remove-AzVM', 'Az.Compute', { tag: 'vm-delete', write: true, params: Object.assign({ Force: P('switch') }, VMP), run(c, st) { const vm = vmOf(c, st); if (!yes(c, 'Virtual machine removal operation\nThis cmdlet will remove the specified virtual machine. Do you want to continue?')) return []; okOr(AZ.vmDelete(st, vm, { via: 'ps' })); return [psResp(st)]; } });
azdef('Update-AzVM', 'Az.Compute', { tag: 'vm-update', write: true, params: { ResourceGroupName: P('string', { pos: 0 }), VM: P('object', { alias: ['VirtualMachine'] }), IdentityType: P('enum', { values: ['SystemAssigned', 'UserAssigned', 'SystemAssignedUserAssigned', 'None'] }), IdentityId: P('string[]'), Tag: P('hashtable'), NoWait: P('switch') }, run(c, st) {
  const v = c.p.VM || c.input[0]; if (!v) need(c, 'VM'); need(c, 'ResourceGroupName');
  const vm = AZ.get(st, idOf(v)) || res(st, T.vm, getProp(v, 'Name'), c.p.ResourceGroupName);
  const size = toStr(getProp(getProp(v, 'HardwareProfile'), 'VmSize') || vm.hardwareProfile.vmSize);
  if (lc(size) !== lc(vm.hardwareProfile.vmSize)) okOr(AZ.vmResize(st, vm, size, { via: 'ps' }));
  const it = c.p.IdentityType;
  if (it === 'SystemAssigned' || it === 'SystemAssignedUserAssigned') okOr(AZ.identityAssign(st, vm, null, { via: 'ps' }));
  if (it === 'UserAssigned' || it === 'SystemAssignedUserAssigned') { if (!c.p.IdentityId || !c.p.IdentityId.length) throw c.fail('The IdentityId parameter is required when IdentityType includes UserAssigned.', { category: 'InvalidArgument', errorId: 'InvalidParameter' }); for (const id of c.p.IdentityId) { const u = AZ.get(st, id) || AZ.all(st, T.uai).find(x => lc(x.name) === lc(id)); if (!u) throw AZ.err('InvalidParameter', `Resource '${id}' was not found. Pass the full resource ID of the user-assigned identity.`); okOr(AZ.identityAssign(st, vm, u, { via: 'ps' })); } }
  return [psResp(st)];
} });
azdef('Get-AzVMUsage', 'Az.Compute', { tag: 'vm-usage', params: { Location: P('string', { pos: 0 }) }, run(c, st) { need(c, 'Location'); return AZ.usageList(st, c.p.Location).map(r => obj(NS.compute + 'PSUsage', { Name: obj(NS.compute + 'PSUsageName', { Value: r.key, LocalizedValue: r.name }, { str: o => o.LocalizedValue }), CurrentValue: r.cur, Limit: r.lim, Unit: 'Count' })); } });
VIEWS[NS.compute + 'PSUsage'] = { kind: 'table', cols: [{ h: 'Name', get: o => getProp(o.Name, 'LocalizedValue'), w: 44 }, { h: 'Current Value', p: 'CurrentValue', align: 'right' }, { h: 'Limit', p: 'Limit', align: 'right' }, { h: ' Unit', get: o => ' ' + o.Unit }] };
azdef('Get-AzVMSize', 'Az.Compute', { tag: 'vm-sizes', params: { Location: P('string'), ResourceGroupName: P('string'), VMName: P('string') }, run: (c, st) => Object.entries(AZ.SIZES).map(([n, s]) => obj(NS.compute + 'PSVirtualMachineSize', { Name: n, NumberOfCores: s.vcpu, MemoryInMB: s.mem * 1024, MaxDataDiskCount: s.vcpu * 4, OSDiskSizeInMB: 1047552, ResourceDiskSizeInMB: s.burst ? 8192 : 0 })) });
VIEWS[NS.compute + 'PSVirtualMachineSize'] = { kind: 'table', cols: [{ h: 'Name', p: 'Name' }, { h: 'NumberOfCores', p: 'NumberOfCores' }, { h: 'MemoryInMB', p: 'MemoryInMB' }, { h: 'MaxDataDiskCount', p: 'MaxDataDiskCount' }, { h: 'OSDiskSizeInMB', p: 'OSDiskSizeInMB' }, { h: 'ResourceDiskSizeInMB', p: 'ResourceDiskSizeInMB' }] };
azdef('Get-AzVMExtension', 'Az.Compute', { tag: 'vm-ext', params: { ResourceGroupName: P('string', { pos: 0 }), VMName: P('string', { pos: 1 }), Name: P('string', { pos: 2, alias: ['ExtensionName'] }), Status: P('switch') }, run(c, st) { need(c, 'ResourceGroupName', 'VMName'); const vm = res(st, T.vm, c.p.VMName, c.p.ResourceGroupName); const out = vm.extensions.filter(e => !c.p.Name || lc(e.name) === lc(c.p.Name)); if (c.p.Name && !out.length) throw AZ.err('ResourceNotFound', `The Resource 'Microsoft.Compute/virtualMachines/${vm.name}/extensions/${c.p.Name}' under resource group '${vm.resourceGroup}' was not found.`); return out.map(e => psExt(st, vm, e, c.p.Status)); } });
function setExt(c, st, vm, e) { const r = AZ.extSet(st, vm, e, { via: 'ps' }); if (!r.ok) { const err = AZ.err(r.error.code || 'VMExtensionProvisioningError', r.error.message); err.noteHe = 'ההרחבה רצה בתוך ה-VM ומורידה את הקבצים משם. כשההורדה נכשלת, בודקים מה ה-VM עצמה רואה: DNS, נתיב רשת, firewall של חשבון האחסון והרשאות.'; throw err; } return [psResp(st)]; }
azdef('Set-AzVMExtension', 'Az.Compute', { tag: 'vm-ext-set', write: true, params: { ResourceGroupName: P('string', { pos: 0 }), VMName: P('string', { pos: 1 }), Name: P('string', { alias: ['ExtensionName'] }), Publisher: P('string'), ExtensionType: P('string', { alias: ['Type'] }), TypeHandlerVersion: P('string', { alias: ['HandlerVersion', 'Version'] }), Settings: P('hashtable'), SettingString: P('string'), ProtectedSettings: P('hashtable'), Location: P('string'), ForceRerun: P('string') }, run(c, st) {
  need(c, 'ResourceGroupName', 'VMName', 'Name', 'Publisher', 'ExtensionType'); const vm = res(st, T.vm, c.p.VMName, c.p.ResourceGroupName);
  let settings = c.p.Settings ? plain(c.p.Settings) : {}; if (c.p.SettingString) { try { settings = JSON.parse(c.p.SettingString); } catch (e) { throw c.fail('Unexpected character encountered while parsing value. Path \'\', line 0, position 0.', { category: 'CloseError', errorId: 'JsonReaderException' }); } }
  return setExt(c, st, vm, AZ.ext(c.p.Name, c.p.ExtensionType, c.p.Publisher, c.p.TypeHandlerVersion || '2.1', settings));
} });
azdef('Set-AzVMCustomScriptExtension', 'Az.Compute', { tag: 'vm-ext-set', write: true, params: { ResourceGroupName: P('string', { pos: 0 }), VMName: P('string', { pos: 1 }), Name: P('string'), FileUri: P('string[]'), Run: P('string'), Location: P('string'), TypeHandlerVersion: P('string') }, run(c, st) {
  need(c, 'ResourceGroupName', 'VMName', 'Name'); const vm = res(st, T.vm, c.p.VMName, c.p.ResourceGroupName);
  if (vm.guest.os === 'Linux') throw c.fail('Set-AzVMCustomScriptExtension is for Windows VMs. For Linux use Set-AzVMExtension -Publisher Microsoft.Azure.Extensions -ExtensionType CustomScript.', { category: 'InvalidOperation', errorId: 'OSTypeMismatch' });
  return setExt(c, st, vm, AZ.ext(c.p.Name, 'CustomScriptExtension', 'Microsoft.Compute', c.p.TypeHandlerVersion || '1.10', { fileUris: c.p.FileUri || [], commandToExecute: 'powershell -ExecutionPolicy Unrestricted -File ' + (c.p.Run || '') }));
} });
azdef('Remove-AzVMExtension', 'Az.Compute', { tag: 'vm-ext-delete', write: true, params: { ResourceGroupName: P('string', { pos: 0 }), VMName: P('string', { pos: 1 }), Name: P('string', { pos: 2 }), Force: P('switch') }, run(c, st) { need(c, 'ResourceGroupName', 'VMName', 'Name'); const vm = res(st, T.vm, c.p.VMName, c.p.ResourceGroupName); const i = vm.extensions.findIndex(e => lc(e.name) === lc(c.p.Name)); if (i < 0) throw AZ.err('ResourceNotFound', `Extension '${c.p.Name}' not found.`); if (!yes(c, 'Virtual machine extension removal operation\nThis cmdlet will remove the specified virtual machine extension. Do you want to continue?')) return []; okOr(AZ.mutate(st, { op: 'vm.extension.delete', target: vm.id + '/extensions/' + c.p.Name, lockOp: 'delete', via: 'ps', armOp: 'Microsoft.Compute/virtualMachines/extensions/delete', opName: 'Delete Virtual Machine Extension' }, () => { vm.extensions.splice(i, 1); return {}; })); return [psResp(st)]; } });
azdef('Get-AzVMBootDiagnosticsData', 'Az.Compute', { tag: 'boot-log', params: { ResourceGroupName: P('string', { pos: 0 }), Name: P('string', { pos: 1 }), Linux: P('switch'), Windows: P('switch'), LocalPath: P('string') }, run(c, st) { need(c, 'ResourceGroupName', 'Name'); const vm = res(st, T.vm, c.p.Name, c.p.ResourceGroupName); if (!vm.diagnosticsProfile.bootDiagnostics.enabled) throw c.fail(`Boot diagnostics is not enabled for VM '${vm.name}'.`, { category: 'CloseError', errorId: 'BootDiagnosticsNotEnabled' }); c.noteAfter('ב-Azure האמיתי הפקודה שומרת את יומן ה-Serial ל-LocalPath. כאן היומן מוצג ישירות.'); return AZ.serialLog(st, vm); } });
azdef('Invoke-AzVMRunCommand', 'Az.Compute', { tag: 'run-command', params: { ResourceGroupName: P('string', { pos: 0 }), VMName: P('string', { pos: 1, alias: ['Name'] }), CommandId: P('string'), ScriptString: P('string'), ScriptPath: P('string'), Parameter: P('hashtable') }, run(c, st) {
  need(c, 'ResourceGroupName', 'VMName', 'CommandId'); const vm = res(st, T.vm, c.p.VMName, c.p.ResourceGroupName);
  const cid = ['RunShellScript', 'RunPowerShellScript', 'ifconfig', 'IPConfig'].find(x => lc(x) === lc(c.p.CommandId)); if (!cid) throw AZ.err('NotFound', `The entity was not found in this Azure location. Command '${c.p.CommandId}' does not exist in this lab. Use RunShellScript (Linux) or RunPowerShellScript (Windows).`);
  if (vm.power !== 'running') throw AZ.err('OperationNotAllowed', `Operation 'RunCommand' is not allowed on VM '${vm.name}' since the VM is ${vm.power === 'deallocated' ? 'deallocated' : 'not running'}.`);
  if (!AZ.agentReady(vm)) { const e = AZ.err('VMAgentStatusCommunicationError', `VM '${vm.name}' has not reported status for VM agent or extensions. Verify that the OS is up and healthy, the VM has a running VM agent, and that it can establish outbound connections to Azure storage.`); e.noteHe = 'Run Command עובד דרך סוכן ה-VM. כשהסוכן לא פועל (או שמערכת ההפעלה לא עלתה) צריך Serial Console או Boot diagnostics.'; throw e; }
  if ((cid === 'RunShellScript') !== (vm.guest.os === 'Linux')) throw AZ.err('Conflict', `Run command '${cid}' is not supported for OS type '${vm.guest.os}'.`);
  if (!c.p.ScriptString && c.p.ScriptPath) throw c.fail('-ScriptPath reads a local file, and the simulated Cloud Shell drive is empty. Use -ScriptString with the commands instead.', { category: 'ObjectNotFound', errorId: 'FileNotFound' });
  const script = c.p.ScriptString || '';
  const r = vm.guest.os === 'Linux' ? AZ.guestSh(st, vm, script) : AZ.guestPs(st, vm, script);
  AZ.emit(st, { kind: 'guest', vm: vm.name, script, tags: r.tags || [] });
  const val = vm.guest.os === 'Linux' ? [{ Code: 'ProvisioningState/succeeded', Level: 'Info', DisplayStatus: 'Provisioning succeeded', Message: `Enable succeeded: \n[stdout]\n${r.stdout}\n[stderr]\n${r.stderr}` }] : [{ Code: 'ComponentStatus/StdOut/succeeded', Level: 'Info', DisplayStatus: 'Provisioning succeeded', Message: r.stdout }, { Code: 'ComponentStatus/StdErr/succeeded', Level: 'Info', DisplayStatus: 'Provisioning succeeded', Message: r.stderr }];
  return [obj(NS.compute + 'PSRunCommandResult', { Name: null, StartTime: new Date(st.clock - 20000), EndTime: new Date(st.clock), Status: 'Succeeded', Error: null, Output: null, Value: val.map(v => obj('Microsoft.Azure.Management.Compute.Models.InstanceViewStatus', v)), Capacity: 0, Count: 0 }, { str: () => 'Microsoft.Azure.Commands.Compute.Automation.Models.PSRunCommandResult' })];
} });
VIEWS[NS.compute + 'PSRunCommandResult'] = NESTED;
VIEWS['Microsoft.Azure.Management.Compute.Models.InstanceViewStatus'] = { kind: 'list', props: ['Code', 'Level', 'DisplayStatus', 'Message'] };
azdef('Get-AzDisk', 'Az.Compute', { tag: 'disk', params: { ResourceGroupName: P('string', { pos: 0 }), DiskName: P('string', { pos: 1, alias: ['Name'] }) }, run(c, st) { checkRg(st, c.p.ResourceGroupName); return AZ.all(st, T.disk, c.p.ResourceGroupName).filter(d => !c.p.DiskName || lc(d.name) === lc(c.p.DiskName)).map(d => obj(NS.compute + 'PSDisk', { ResourceGroupName: d.resourceGroup, ManagedBy: d.managedBy || null, Sku: { Name: d.sku.name, Tier: d.sku.tier }, Zones: d.zones || [], TimeCreated: new Date(d.createdOn || st.start), OsType: d.osType, DiskSizeGB: d.diskSizeGB, DiskState: d.diskState, Encryption: { Type: 'EncryptionAtRestWithPlatformKey' }, Id: d.id, Name: d.name, Type: T.disk, Location: d.location }, { str: o => o.Name })); } });
VIEWS[NS.compute + 'PSDisk'] = { kind: 'list', props: ['ResourceGroupName', 'ManagedBy', 'Sku', 'Zones', 'TimeCreated', 'OsType', 'DiskSizeGB', 'DiskState', 'Encryption', 'Id', 'Name', 'Type', 'Location'] };

/* ================= Az.Network ================= */
const NETP = { ResourceGroupName: P('string'), Name: P('string', { pos: 0 }) };
function pipeOr(c, key) { return c.has(key) ? toArr(c.p[key]) : c.input.filter(x => x != null); }
azdef('Get-AzVirtualNetwork', 'Az.Network', { tag: 'vnet', params: NETP, run(c, st) { if (c.p.Name) { need(c, 'ResourceGroupName'); return [psVnet(st, res(st, T.vnet, c.p.Name, c.p.ResourceGroupName))]; } return list(st, T.vnet, c.p.ResourceGroupName).map(v => psVnet(st, v)); } });
azdef('Get-AzVirtualNetworkSubnetConfig', 'Az.Network', { tag: 'subnet', params: { Name: P('string', { pos: 0 }), VirtualNetwork: P('object'), ResourceId: P('string') }, run(c, st) {
  if (c.p.ResourceId) { const s = AZ.subnet(st, c.p.ResourceId); if (!s) throw AZ.err('NotFound', `Subnet ${c.p.ResourceId} not found.`); return [psSubnet(st, s.vnet, s.subnet)]; }
  const v = pipeOr(c, 'VirtualNetwork')[0]; if (!v) need(c, 'VirtualNetwork');
  const subs = toArr(getProp(v, 'Subnets') || []); const out = subs.filter(s => !c.p.Name || lc(toStr(getProp(s, 'Name'))) === lc(c.p.Name));
  if (c.p.Name && !out.length) throw c.fail('Sequence contains no matching element', { category: 'NotSpecified', errorId: 'InvalidOperationException' });
  return out;
} });
azdef('Set-AzVirtualNetworkSubnetConfig', 'Az.Network', { tag: 'subnet-local', params: { Name: P('string', { pos: 0 }), VirtualNetwork: P('object'), AddressPrefix: P('string[]'), NetworkSecurityGroup: P('object'), NetworkSecurityGroupId: P('string'), RouteTable: P('object'), RouteTableId: P('string'), ServiceEndpoint: P('string[]') }, run(c, st) {
  const v = pipeOr(c, 'VirtualNetwork')[0]; if (!v) need(c, 'VirtualNetwork'); need(c, 'Name');
  const s = toArr(getProp(v, 'Subnets') || []).find(x => lc(toStr(getProp(x, 'Name'))) === lc(c.p.Name)); if (!s) throw c.fail(`Subnet with the specified name does not exist`, { category: 'InvalidArgument', errorId: 'ArgumentException' });
  if (c.p.AddressPrefix) s.AddressPrefix = c.p.AddressPrefix.slice();
  if (c.has('NetworkSecurityGroup') || c.has('NetworkSecurityGroupId')) { const id = c.p.NetworkSecurityGroupId || idOf(c.p.NetworkSecurityGroup); s.NetworkSecurityGroup = id ? wrap({ Id: id }, 'NetworkSecurityGroup') : null; }
  if (c.has('RouteTable') || c.has('RouteTableId')) { const id = c.p.RouteTableId || idOf(c.p.RouteTable); s.RouteTable = id ? wrap({ Id: id }, 'RouteTable') : null; }
  if (c.has('ServiceEndpoint')) s.ServiceEndpoints = (c.p.ServiceEndpoint || []).map(x => wrap({ ProvisioningState: 'Succeeded', Service: x, Locations: [toStr(getProp(v, 'Location'))] }, 'ServiceEndpoints'));
  c.noteAfter('השינוי נשמר רק באובייקט המקומי ב-$vnet. כדי לשמור אותו ב-Azure מריצים ‎Set-AzVirtualNetwork -VirtualNetwork $vnet‎ (או מעבירים בצינור: ‎| Set-AzVirtualNetwork‎).');
  return [v];
} });
azdef('Set-AzVirtualNetwork', 'Az.Network', { tag: 'vnet-commit', write: true, params: { VirtualNetwork: P('object') }, run(c, st) {
  const out = [];
  for (const v of pipeOr(c, 'VirtualNetwork')) {
    const vnet = AZ.get(st, idOf(v)); if (!vnet) throw notFound(T.vnet, toStr(getProp(v, 'Name')), toStr(getProp(v, 'ResourceGroupName')));
    const dns = arr(getProp(getProp(v, 'DhcpOptions'), 'DnsServers'));
    if (dns.join() !== (vnet.dhcpOptions.dnsServers || []).join()) okOr(AZ.vnetDnsSet(st, vnet, dns, { via: 'ps' }));
    for (const s of toArr(getProp(v, 'Subnets') || [])) {
      const name = toStr(getProp(s, 'Name')); const cur = vnet.subnets.find(x => lc(x.name) === lc(name)); if (!cur) continue;
      const sref = { vnet, subnet: cur, id: AZ.subnetId(vnet, cur.name) }; const patch = {};
      const nsgId = idOf(getProp(s, 'NetworkSecurityGroup')); if (lc(nsgId || '') !== lc((cur.networkSecurityGroup || {}).id || '')) { const n = nsgId ? AZ.get(st, nsgId) : null; if (nsgId && !n) throw AZ.err('InvalidResourceReference', `Resource ${nsgId} referenced by resource ${sref.id} was not found.`); patch.nsg = n; }
      const rtId = idOf(getProp(s, 'RouteTable')); if (lc(rtId || '') !== lc((cur.routeTable || {}).id || '')) { const r = rtId ? AZ.get(st, rtId) : null; if (rtId && !r) throw AZ.err('InvalidResourceReference', `Resource ${rtId} referenced by resource ${sref.id} was not found.`); patch.routeTable = r; }
      const se = toArr(getProp(s, 'ServiceEndpoints') || []).map(x => toStr(getProp(x, 'Service'))).sort(); const curSe = (cur.serviceEndpoints || []).map(x => x.service).sort(); if (se.join() !== curSe.join()) patch.serviceEndpoints = se;
      if (Object.keys(patch).length) okOr(AZ.subnetUpdate(st, sref, patch, { via: 'ps' }));
    }
    out.push(psVnet(st, vnet));
  }
  return out;
} });
azdef('Get-AzVirtualNetworkPeering', 'Az.Network', { tag: 'peering', params: { VirtualNetworkName: P('string'), ResourceGroupName: P('string'), Name: P('string', { pos: 0 }) }, run(c, st) { need(c, 'VirtualNetworkName', 'ResourceGroupName'); const v = res(st, T.vnet, c.p.VirtualNetworkName, c.p.ResourceGroupName); const out = v.virtualNetworkPeerings.filter(p => !c.p.Name || lc(p.name) === lc(c.p.Name)); if (c.p.Name && !out.length) throw AZ.err('NotFound', `Resource ${v.id}/virtualNetworkPeerings/${c.p.Name} not found.`); return out.map(p => psPeering(st, v, p)); } });
azdef('Add-AzVirtualNetworkPeering', 'Az.Network', { tag: 'peering-create', write: true, params: { Name: P('string', { pos: 0 }), VirtualNetwork: P('object'), RemoteVirtualNetworkId: P('string'), AllowForwardedTraffic: P('switch'), AllowGatewayTransit: P('switch'), UseRemoteGateways: P('switch'), BlockVirtualNetworkAccess: P('switch') }, run(c, st) {
  need(c, 'Name', 'RemoteVirtualNetworkId'); const v = pipeOr(c, 'VirtualNetwork')[0]; if (!v) need(c, 'VirtualNetwork');
  const vnet = AZ.get(st, idOf(v)); if (!vnet) throw notFound(T.vnet, toStr(getProp(v, 'Name')), '?');
  if (vnet.virtualNetworkPeerings.some(p => lc(p.name) === lc(c.p.Name))) throw c.fail('Peering with the specified name already exists', { category: 'InvalidArgument', errorId: 'ArgumentException' });
  const p = { name: c.p.Name, remoteVirtualNetwork: { id: c.p.RemoteVirtualNetworkId }, allowVirtualNetworkAccess: !c.p.BlockVirtualNetworkAccess, allowForwardedTraffic: !!c.p.AllowForwardedTraffic, allowGatewayTransit: !!c.p.AllowGatewayTransit, useRemoteGateways: !!c.p.UseRemoteGateways };
  okOr(AZ.peeringSet(st, vnet, p, { via: 'ps' })); return [psPeering(st, vnet, vnet.virtualNetworkPeerings.find(x => x.name === c.p.Name))];
} });
azdef('Set-AzVirtualNetworkPeering', 'Az.Network', { tag: 'peering-update', write: true, params: { VirtualNetworkPeering: P('object') }, run(c, st) {
  const out = [];
  for (const p of pipeOr(c, 'VirtualNetworkPeering')) {
    const vnet = res(st, T.vnet, toStr(getProp(p, 'VirtualNetworkName')), toStr(getProp(p, 'ResourceGroupName')));
    const cur = vnet.virtualNetworkPeerings.find(x => lc(x.name) === lc(toStr(getProp(p, 'Name')))); if (!cur) throw AZ.err('NotFound', 'Peering not found.');
    const next = Object.assign({}, cur, { allowVirtualNetworkAccess: !!getProp(p, 'AllowVirtualNetworkAccess'), allowForwardedTraffic: !!getProp(p, 'AllowForwardedTraffic'), allowGatewayTransit: !!getProp(p, 'AllowGatewayTransit'), useRemoteGateways: !!getProp(p, 'UseRemoteGateways') });
    okOr(AZ.peeringSet(st, vnet, next, { via: 'ps' })); out.push(psPeering(st, vnet, vnet.virtualNetworkPeerings.find(x => x.name === cur.name)));
  }
  return out;
} });
azdef('Get-AzNetworkSecurityGroup', 'Az.Network', { tag: 'nsg-rules', params: NETP, run(c, st) { if (c.p.Name) { need(c, 'ResourceGroupName'); return [psNsg(st, res(st, T.nsg, c.p.Name, c.p.ResourceGroupName))]; } return list(st, T.nsg, c.p.ResourceGroupName).map(n => psNsg(st, n)); } });
azdef('Get-AzNetworkSecurityRuleConfig', 'Az.Network', { tag: 'nsg-rules', params: { Name: P('string', { pos: 0 }), NetworkSecurityGroup: P('object'), DefaultRules: P('switch') }, run(c, st) {
  const out = [];
  for (const n of pipeOr(c, 'NetworkSecurityGroup')) { const rules = toArr(getProp(n, c.p.DefaultRules ? 'DefaultSecurityRules' : 'SecurityRules') || []); out.push(...rules.filter(r => !c.p.Name || lc(toStr(getProp(r, 'Name'))) === lc(c.p.Name))); }
  if (!c.has('NetworkSecurityGroup') && !c.input.length) need(c, 'NetworkSecurityGroup');
  if (c.p.Name && !out.length) throw c.fail('Sequence contains no matching element', { category: 'NotSpecified', errorId: 'InvalidOperationException' });
  return out;
} });
const RULEP = { Name: P('string', { pos: 0 }), NetworkSecurityGroup: P('object'), Description: P('string'), Protocol: P('enum', { values: ['Tcp', 'Udp', 'Icmp', 'Esp', 'Ah', '*'] }), SourcePortRange: P('string[]'), DestinationPortRange: P('string[]'), SourceAddressPrefix: P('string[]'), DestinationAddressPrefix: P('string[]'), Access: P('enum', { values: ['Allow', 'Deny'] }), Priority: P('int'), Direction: P('enum', { values: ['Inbound', 'Outbound'] }) };
function applyRuleArgs(c, r, st, nsgId) {
  if (c.has('Description')) r.Description = c.p.Description; if (c.has('Protocol')) r.Protocol = c.p.Protocol; if (c.has('Access')) r.Access = c.p.Access; if (c.has('Priority')) r.Priority = c.p.Priority; if (c.has('Direction')) r.Direction = c.p.Direction;
  ['SourcePortRange', 'DestinationPortRange', 'SourceAddressPrefix', 'DestinationAddressPrefix'].forEach(k => { if (c.has(k)) r[k] = c.p[k].slice(); });
}
function newRuleObj(c, st, n) { const nsg = { id: idOf(n) || '' }; const r = psRule(st, nsg, AZ.rule({ name: c.p.Name, priority: c.p.Priority, direction: c.p.Direction || 'Inbound', access: c.p.Access || 'Allow', protocol: c.p.Protocol || '*', src: '*', ports: '*', dst: '*' }), false); r.SourcePortRange = ['*']; applyRuleArgs(c, r, st); return r; }
azdef('Add-AzNetworkSecurityRuleConfig', 'Az.Network', { tag: 'nsg-local', params: RULEP, run(c, st) {
  need(c, 'Name'); const out = [];
  for (const n of pipeOr(c, 'NetworkSecurityGroup')) { const rules = toArr(getProp(n, 'SecurityRules') || []); if (rules.some(r => lc(toStr(getProp(r, 'Name'))) === lc(c.p.Name))) throw c.fail('Rule with the specified name already exists', { category: 'InvalidArgument', errorId: 'ArgumentException' }); rules.push(newRuleObj(c, st, n)); n.SecurityRules = rules; out.push(n); }
  if (!out.length) need(c, 'NetworkSecurityGroup');
  c.noteAfter('הכלל נוסף רק לאובייקט המקומי. הוא ייכנס לתוקף רק אחרי ‎| Set-AzNetworkSecurityGroup‎.');
  return out;
} });
azdef('Set-AzNetworkSecurityRuleConfig', 'Az.Network', { tag: 'nsg-local', params: RULEP, run(c, st) {
  need(c, 'Name'); const out = [];
  for (const n of pipeOr(c, 'NetworkSecurityGroup')) { const r = toArr(getProp(n, 'SecurityRules') || []).find(x => lc(toStr(getProp(x, 'Name'))) === lc(c.p.Name)); if (!r) throw c.fail('Rule with the specified name does not exist', { category: 'InvalidArgument', errorId: 'ArgumentException' }); applyRuleArgs(c, r, st); out.push(n); }
  if (!out.length) need(c, 'NetworkSecurityGroup');
  c.noteAfter('הכלל עודכן רק באובייקט המקומי. כדי לשמור: ‎| Set-AzNetworkSecurityGroup‎.');
  return out;
} });
azdef('Remove-AzNetworkSecurityRuleConfig', 'Az.Network', { tag: 'nsg-local', params: { Name: P('string', { pos: 0 }), NetworkSecurityGroup: P('object') }, run(c, st) {
  need(c, 'Name'); const out = [];
  for (const n of pipeOr(c, 'NetworkSecurityGroup')) { n.SecurityRules = toArr(getProp(n, 'SecurityRules') || []).filter(r => lc(toStr(getProp(r, 'Name'))) !== lc(c.p.Name)); out.push(n); }
  return out;
} });
function engineRule(r) {
  const a = k => arr(getProp(r, k)).map(toStr);
  const src = a('SourceAddressPrefix'), dst = a('DestinationAddressPrefix'), sp = a('SourcePortRange'), dp = a('DestinationPortRange');
  const one = (x, d) => (x.length === 1 ? x[0] : x.length ? null : d), many = x => (x.length > 1 ? x : []);
  return { name: toStr(getProp(r, 'Name')), priority: +getProp(r, 'Priority') || 0, direction: toStr(getProp(r, 'Direction') || 'Inbound'), access: toStr(getProp(r, 'Access') || 'Allow'), protocol: toStr(getProp(r, 'Protocol') || '*'), sourceAddressPrefix: one(src, '*'), sourceAddressPrefixes: many(src), sourcePortRange: one(sp, '*'), sourcePortRanges: many(sp), destinationAddressPrefix: one(dst, '*'), destinationAddressPrefixes: many(dst), destinationPortRange: one(dp, '*'), destinationPortRanges: many(dp), description: getProp(r, 'Description') || null, provisioningState: 'Succeeded' };
}
azdef('Set-AzNetworkSecurityGroup', 'Az.Network', { tag: 'nsg-commit', write: true, params: { NetworkSecurityGroup: P('object') }, run(c, st) {
  const out = [];
  for (const n of pipeOr(c, 'NetworkSecurityGroup')) {
    const nsg = AZ.get(st, idOf(n)); if (!nsg) throw notFound(T.nsg, toStr(getProp(n, 'Name')), toStr(getProp(n, 'ResourceGroupName')));
    const rules = toArr(getProp(n, 'SecurityRules') || []).map(engineRule);
    const before = nsg.securityRules.map(r => r.name);
    okOr(AZ.mutate(st, { op: 'nsg.set', target: nsg.id, lockOp: 'write', armOp: 'Microsoft.Network/networkSecurityGroups/write', opName: 'Create or Update Network Security Group', via: 'ps', detail: { rules: rules.map(r => r.name), removed: before.filter(x => !rules.some(r => r.name === x)) } }, () => {
      for (const r of rules) { if (r.priority < 100 || r.priority > 4096) throw AZ.err('SecurityRuleInvalidPriority', `Security rule has invalid Priority. Value provided: ${r.priority} Allowed range 100-4096.`); }
      for (const r of rules) { const clash = rules.find(x => x !== r && x.priority === r.priority && lc(x.direction) === lc(r.direction)); if (clash) throw AZ.err('SecurityRuleConflict', `Security rule ${r.name} conflicts with rule ${clash.name}. Rules cannot have the same Priority and Direction.`); }
      nsg.securityRules = rules; return {};
    }));
    out.push(psNsg(st, nsg));
  }
  return out;
} });
azdef('Get-AzNetworkInterface', 'Az.Network', { tag: 'nic', params: Object.assign({ ResourceId: P('string') }, NETP), run(c, st) { if (c.p.ResourceId) { const n = AZ.get(st, c.p.ResourceId); if (!n) throw notFound(T.nic, String(c.p.ResourceId).split('/').pop(), '?'); return [psNic(st, n)]; } if (c.p.Name) { need(c, 'ResourceGroupName'); return [psNic(st, res(st, T.nic, c.p.Name, c.p.ResourceGroupName))]; } return list(st, T.nic, c.p.ResourceGroupName).filter(n => !n.peNic).map(n => psNic(st, n)); } });
azdef('Set-AzNetworkInterface', 'Az.Network', { tag: 'nic-update', write: true, params: { NetworkInterface: P('object') }, run(c, st) {
  const out = [];
  for (const n of pipeOr(c, 'NetworkInterface')) {
    const nic = AZ.get(st, idOf(n)); if (!nic) throw notFound(T.nic, toStr(getProp(n, 'Name')), '?'); const patch = {};
    const nsgId = idOf(getProp(n, 'NetworkSecurityGroup')); if (lc(nsgId || '') !== lc((nic.networkSecurityGroup || {}).id || '')) { const x = nsgId ? AZ.get(st, nsgId) : null; if (nsgId && !x) throw AZ.err('InvalidResourceReference', `Resource ${nsgId} referenced by resource ${nic.id} was not found.`); patch.nsg = x; }
    const fwd = !!getProp(n, 'EnableIPForwarding'); if (fwd !== !!nic.enableIPForwarding) patch.ipForwarding = fwd;
    const dns = arr(getProp(getProp(n, 'DnsSettings'), 'DnsServers')).map(toStr); if (dns.join() !== (nic.dnsSettings.dnsServers || []).join()) patch.dnsServers = dns;
    const cfg = toArr(getProp(n, 'IpConfigurations') || [])[0]; const pipId = cfg ? idOf(getProp(cfg, 'PublicIpAddress')) : null; const curPip = nic.ipConfigurations[0].publicIPAddress ? nic.ipConfigurations[0].publicIPAddress.id : null;
    if (lc(pipId || '') !== lc(curPip || '')) { const x = pipId ? AZ.get(st, pipId) : null; if (pipId && !x) throw AZ.err('InvalidResourceReference', `Resource ${pipId} referenced by resource ${nic.id} was not found.`); patch.pip = x; }
    if (Object.keys(patch).length) okOr(AZ.nicUpdate(st, nic, patch, { via: 'ps' }));
    out.push(psNic(st, nic));
  }
  return out;
} });
function nicForVm(c, st) { need(c, 'NetworkInterfaceName', 'ResourceGroupName'); const nic = res(st, T.nic, c.p.NetworkInterfaceName, c.p.ResourceGroupName); const vm = AZ.vmOfNic(st, nic); if (!vm || vm.power !== 'running') throw AZ.err('NicNotAssociatedWithRunningVm', `Network interface ${nic.id} is not associated with a running virtual machine.`); return nic; }
azdef('Get-AzEffectiveNetworkSecurityGroup', 'Az.Network', { tag: 'effective-nsg', params: { NetworkInterfaceName: P('string'), ResourceGroupName: P('string') }, run(c, st) {
  const nic = nicForVm(c, st); const { subnetNsg, nicNsg, subnet } = AZ.nsgsOfNic(st, nic); const ctx = AZ.vnetTagPrefixes(st, subnet.vnet);
  const port = p => (String(p) === '*' ? '0-65535' : /-/.test(String(p)) ? String(p) : p + '-' + p);
  const expand = p => (lc(p) === 'virtualnetwork' ? ctx : lc(p) === 'azureloadbalancer' ? ['168.63.129.16/32'] : AZ.TAGS[Object.keys(AZ.TAGS).find(k => lc(k) === lc(p))] || []);
  const eff = (r, dflt) => { const src = (r.sourceAddressPrefixes || []).length ? r.sourceAddressPrefixes : [r.sourceAddressPrefix]; const dst = (r.destinationAddressPrefixes || []).length ? r.destinationAddressPrefixes : [r.destinationAddressPrefix]; const dp = (r.destinationPortRanges || []).length ? r.destinationPortRanges : [r.destinationPortRange]; return obj(NETV('PSEffectiveSecurityRule'), { Name: (dflt ? 'defaultSecurityRules/' : 'securityRules/') + r.name, Protocol: r.protocol === '*' ? 'All' : r.protocol, SourcePortRange: ['0-65535'], DestinationPortRange: dp.map(port), SourceAddressPrefix: src.map(p => (p === '*' ? '0.0.0.0/0' : p)), DestinationAddressPrefix: dst.map(p => (p === '*' ? '0.0.0.0/0' : p)), ExpandedSourceAddressPrefix: src.length === 1 ? expand(src[0]) : [], ExpandedDestinationAddressPrefix: dst.length === 1 ? expand(dst[0]) : [], Access: r.access, Priority: r.priority, Direction: r.direction }, { str: o => o.Name }); };
  const mkEff = (nsg, assoc) => obj(NETV('PSEffectiveNetworkSecurityGroup'), { NetworkSecurityGroup: { Id: nsg.id }, Association: assoc, EffectiveSecurityRules: nsg.securityRules.slice().sort((a, b) => a.priority - b.priority).map(r => eff(r)).concat(AZ.defaultRules().map(r => eff(r, true))), TagMap: {} });
  const out = []; if (subnetNsg) out.push(mkEff(subnetNsg, { Subnet: { Id: subnet.id } })); if (nicNsg) out.push(mkEff(nicNsg, { NetworkInterface: { Id: nic.id } }));
  return out;
} });
azdef('Get-AzEffectiveRouteTable', 'Az.Network', { tag: 'effective-routes', params: { NetworkInterfaceName: P('string'), ResourceGroupName: P('string') }, run(c, st) { const nic = nicForVm(c, st); return AZ.effectiveRoutes(st, AZ.subnetOfNic(st, nic)).map(psEffRoute); } });
azdef('Get-AzPublicIpAddress', 'Az.Network', { tag: 'pip', params: NETP, run(c, st) { if (c.p.Name) { need(c, 'ResourceGroupName'); return [psPip(st, res(st, T.pip, c.p.Name, c.p.ResourceGroupName))]; } return list(st, T.pip, c.p.ResourceGroupName).map(p => psPip(st, p)); } });
azdef('Get-AzRouteTable', 'Az.Network', { tag: 'route-table', params: NETP, run(c, st) { if (c.p.Name) { need(c, 'ResourceGroupName'); return [psRouteTable(st, res(st, T.rt, c.p.Name, c.p.ResourceGroupName))]; } return list(st, T.rt, c.p.ResourceGroupName).map(r => psRouteTable(st, r)); } });
const ROUTEP = { Name: P('string', { pos: 0 }), RouteTable: P('object'), AddressPrefix: P('string'), NextHopType: P('enum', { values: ['Internet', 'None', 'VirtualAppliance', 'VirtualNetworkGateway', 'VnetLocal'] }), NextHopIpAddress: P('string') };
azdef('Get-AzRouteConfig', 'Az.Network', { tag: 'route-table', params: { Name: P('string', { pos: 0 }), RouteTable: P('object') }, run(c, st) { const out = []; for (const t of pipeOr(c, 'RouteTable')) out.push(...toArr(getProp(t, 'Routes') || []).filter(r => !c.p.Name || lc(toStr(getProp(r, 'Name'))) === lc(c.p.Name))); if (!c.has('RouteTable') && !c.input.length) need(c, 'RouteTable'); return out; } });
function routeLocal(c, st, mode) {
  need(c, 'Name'); const out = [];
  for (const t of pipeOr(c, 'RouteTable')) {
    const routes = toArr(getProp(t, 'Routes') || []); const i = routes.findIndex(r => lc(toStr(getProp(r, 'Name'))) === lc(c.p.Name));
    if (mode === 'add' && i >= 0) throw c.fail('Route with the specified name already exists', { category: 'InvalidArgument', errorId: 'ArgumentException' });
    if (mode === 'set' && i < 0) throw c.fail('Route with the specified name does not exist', { category: 'InvalidArgument', errorId: 'ArgumentException' });
    if (mode === 'remove') { t.Routes = routes.filter((r, k) => k !== i); out.push(t); continue; }
    const base = i >= 0 ? routes[i] : psRoute(st, { id: idOf(t) || '' }, { name: c.p.Name, addressPrefix: c.p.AddressPrefix, nextHopType: c.p.NextHopType, nextHopIpAddress: c.p.NextHopIpAddress });
    if (c.has('AddressPrefix')) base.AddressPrefix = c.p.AddressPrefix; if (c.has('NextHopType')) base.NextHopType = c.p.NextHopType; if (c.has('NextHopIpAddress')) base.NextHopIpAddress = c.p.NextHopIpAddress || null;
    if (i < 0) routes.push(base); t.Routes = routes; out.push(t);
  }
  if (!out.length) need(c, 'RouteTable');
  c.noteAfter('ה-route השתנה רק באובייקט המקומי. כדי לשמור: ‎| Set-AzRouteTable‎.');
  return out;
}
azdef('Add-AzRouteConfig', 'Az.Network', { tag: 'route-local', params: ROUTEP, run: (c, st) => routeLocal(c, st, 'add') });
azdef('Set-AzRouteConfig', 'Az.Network', { tag: 'route-local', params: ROUTEP, run: (c, st) => routeLocal(c, st, 'set') });
azdef('Remove-AzRouteConfig', 'Az.Network', { tag: 'route-local', params: { Name: P('string', { pos: 0 }), RouteTable: P('object') }, run: (c, st) => routeLocal(c, st, 'remove') });
azdef('Set-AzRouteTable', 'Az.Network', { tag: 'route-commit', write: true, params: { RouteTable: P('object') }, run(c, st) {
  const out = [];
  for (const t of pipeOr(c, 'RouteTable')) {
    const rt = AZ.get(st, idOf(t)); if (!rt) throw notFound(T.rt, toStr(getProp(t, 'Name')), '?');
    const routes = toArr(getProp(t, 'Routes') || []).map(r => ({ name: toStr(getProp(r, 'Name')), addressPrefix: toStr(getProp(r, 'AddressPrefix')), nextHopType: toStr(getProp(r, 'NextHopType')), nextHopIpAddress: getProp(r, 'NextHopIpAddress') ? toStr(getProp(r, 'NextHopIpAddress')) : null, provisioningState: 'Succeeded' }));
    okOr(AZ.mutate(st, { op: 'route.table.set', target: rt.id, lockOp: 'write', armOp: 'Microsoft.Network/routeTables/write', opName: 'Create or Update Route Table', via: 'ps', detail: { routes: routes.map(r => r.name) } }, () => {
      for (const r of routes) { if (!AZ.ip.isCidr(r.addressPrefix)) throw AZ.err('InvalidRequestFormat', `Cannot parse the request. Route ${r.name}: address prefix '${r.addressPrefix}' is not valid.`); if (r.nextHopType === 'VirtualAppliance' && !r.nextHopIpAddress) throw AZ.err('InvalidRoute', 'NextHopIpAddress must be specified when NextHopType is VirtualAppliance.'); }
      rt.routes = routes; return {};
    }));
    out.push(psRouteTable(st, rt));
  }
  return out;
} });
azdef('Get-AzPrivateEndpoint', 'Az.Network', { tag: 'pe', params: NETP, run(c, st) { if (c.p.Name) { need(c, 'ResourceGroupName'); return [psPe(st, res(st, T.pe, c.p.Name, c.p.ResourceGroupName))]; } return list(st, T.pe, c.p.ResourceGroupName).map(p => psPe(st, p)); } });
azdef('Get-AzPrivateDnsZone', 'Az.PrivateDns', { tag: 'pdns', params: { ResourceGroupName: P('string'), Name: P('string', { pos: 0 }) }, run(c, st) { checkRg(st, c.p.ResourceGroupName); const out = AZ.all(st, T.pdns, c.p.ResourceGroupName).filter(z => !c.p.Name || lc(z.name) === lc(c.p.Name)); if (c.p.Name && !out.length) throw AZ.err('ResourceNotFound', `The Resource 'Microsoft.Network/privateDnsZones/${c.p.Name}' under resource group '${c.p.ResourceGroupName}' was not found.`); return out.map(z => psZone(st, z)); } });
function zoneOf(c, st) { need(c, 'ResourceGroupName', 'ZoneName'); return res(st, T.pdns, c.p.ZoneName, c.p.ResourceGroupName); }
azdef('Get-AzPrivateDnsVirtualNetworkLink', 'Az.PrivateDns', { tag: 'pdns-links', params: { ResourceGroupName: P('string'), ZoneName: P('string'), Name: P('string') }, run(c, st) { const z = zoneOf(c, st); return z.links.filter(l => !c.p.Name || lc(l.name) === lc(c.p.Name)).map(l => psZoneLink(st, z, l)); } });
azdef('New-AzPrivateDnsVirtualNetworkLink', 'Az.PrivateDns', { tag: 'pdns-link-create', write: true, params: { ResourceGroupName: P('string'), ZoneName: P('string'), Name: P('string'), VirtualNetworkId: P('string'), VirtualNetwork: P('object'), EnableRegistration: P('switch') }, run(c, st) {
  const z = zoneOf(c, st); need(c, 'Name'); const vid = c.p.VirtualNetworkId || idOf(c.p.VirtualNetwork); if (!vid) need(c, 'VirtualNetworkId');
  const v = AZ.get(st, vid); if (!v) throw AZ.err('InvalidResourceReference', `Virtual network '${vid}' not found.`);
  okOr(AZ.zoneLink(st, z, c.p.Name, v, !!c.p.EnableRegistration, { via: 'ps' })); return [psZoneLink(st, z, z.links.find(l => l.name === c.p.Name))];
} });
azdef('Get-AzPrivateDnsRecordSet', 'Az.PrivateDns', { tag: 'pdns-records', params: { ResourceGroupName: P('string'), ZoneName: P('string'), Name: P('string'), RecordType: P('enum', { values: ['A', 'AAAA', 'CNAME', 'MX', 'PTR', 'SOA', 'SRV', 'TXT'] }) }, run(c, st) { const z = zoneOf(c, st); if (c.p.RecordType && c.p.RecordType !== 'A') return []; const out = z.records.filter(r => !c.p.Name || lc(r.name) === lc(c.p.Name)); if (c.p.Name && !out.length) throw AZ.err('NotFound', `The resource record '${c.p.Name}' does not exist in resource group '${z.resourceGroup}' of subscription '${st.sub.id}'.`); return out.map(r => psRecordSet(st, z, r)); } });
azdef('New-AzPrivateDnsRecordConfig', 'Az.PrivateDns', { tag: 'pdns-local', params: { Ipv4Address: P('string') }, run(c, st) { need(c, 'Ipv4Address'); if (!AZ.ip.isIp(c.p.Ipv4Address)) throw c.fail(`Cannot validate argument on parameter 'Ipv4Address'. '${c.p.Ipv4Address}' is not a valid IPv4 address.`, { category: 'InvalidData', errorId: 'ParameterArgumentValidationError' }); return [obj(PDNS + 'PSARecord', { Ipv4Address: c.p.Ipv4Address }, { str: o => o.Ipv4Address })]; } });
azdef('New-AzPrivateDnsRecordSet', 'Az.PrivateDns', { tag: 'pdns-record-set', write: true, params: { ResourceGroupName: P('string'), ZoneName: P('string'), Name: P('string'), RecordType: P('enum', { values: ['A'] }), Ttl: P('int'), PrivateDnsRecords: P('object[]'), Overwrite: P('switch') }, run(c, st) {
  const z = zoneOf(c, st); need(c, 'Name', 'RecordType', 'Ttl'); const ips = toArr(c.p.PrivateDnsRecords || []).map(r => toStr(getProp(r, 'Ipv4Address') || r)).filter(Boolean);
  if (z.records.some(r => lc(r.name) === lc(c.p.Name)) && !c.p.Overwrite) throw AZ.err('PreconditionFailed', `The Record set ${c.p.Name} exists already and hence cannot be created again.`);
  okOr(AZ.zoneRecordSet(st, z, c.p.Name, ips, { via: 'ps' })); return [psRecordSet(st, z, z.records.find(r => lc(r.name) === lc(c.p.Name)))];
} });
azdef('Get-AzLoadBalancer', 'Az.Network', { tag: 'lb', params: NETP, run(c, st) { if (c.p.Name) { need(c, 'ResourceGroupName'); return [psLb(st, res(st, T.lb, c.p.Name, c.p.ResourceGroupName))]; } return list(st, T.lb, c.p.ResourceGroupName).map(l => psLb(st, l)); } });
azdef('Get-AzLoadBalancerProbeConfig', 'Az.Network', { tag: 'lb-probe', params: { Name: P('string', { pos: 0 }), LoadBalancer: P('object') }, run(c, st) { const out = []; for (const l of pipeOr(c, 'LoadBalancer')) out.push(...toArr(getProp(l, 'Probes') || []).filter(p => !c.p.Name || lc(toStr(getProp(p, 'Name'))) === lc(c.p.Name))); if (!c.has('LoadBalancer') && !c.input.length) need(c, 'LoadBalancer'); return out; } });
azdef('Set-AzLoadBalancerProbeConfig', 'Az.Network', { tag: 'lb-local', params: { Name: P('string', { pos: 0 }), LoadBalancer: P('object'), Protocol: P('enum', { values: ['Tcp', 'Http', 'Https'] }), Port: P('int'), IntervalInSeconds: P('int'), ProbeCount: P('int'), ProbeThreshold: P('int'), RequestPath: P('string') }, run(c, st) {
  need(c, 'Name'); const out = [];
  for (const l of pipeOr(c, 'LoadBalancer')) { const p = toArr(getProp(l, 'Probes') || []).find(x => lc(toStr(getProp(x, 'Name'))) === lc(c.p.Name)); if (!p) throw c.fail('Probe with the specified name does not exist', { category: 'InvalidArgument', errorId: 'ArgumentException' }); if (c.has('Protocol')) p.Protocol = c.p.Protocol; if (c.has('Port')) p.Port = c.p.Port; if (c.has('IntervalInSeconds')) p.IntervalInSeconds = c.p.IntervalInSeconds; if (c.has('ProbeCount')) p.NumberOfProbes = c.p.ProbeCount; if (c.has('RequestPath')) p.RequestPath = c.p.RequestPath; out.push(l); }
  if (!out.length) need(c, 'LoadBalancer');
  c.noteAfter('ה-probe עודכן רק באובייקט המקומי. כדי לשמור: ‎| Set-AzLoadBalancer‎.');
  return out;
} });
azdef('Set-AzLoadBalancer', 'Az.Network', { tag: 'lb-commit', write: true, params: { LoadBalancer: P('object') }, run(c, st) {
  const out = [];
  for (const l of pipeOr(c, 'LoadBalancer')) {
    const lb = AZ.get(st, idOf(l)); if (!lb) throw notFound(T.lb, toStr(getProp(l, 'Name')), '?');
    for (const p of toArr(getProp(l, 'Probes') || [])) {
      const cur = lb.probes.find(x => lc(x.name) === lc(toStr(getProp(p, 'Name')))); if (!cur) continue;
      const patch = {}; const proto = toStr(getProp(p, 'Protocol')), port = +getProp(p, 'Port'), path = getProp(p, 'RequestPath') ? toStr(getProp(p, 'RequestPath')) : null, iv = +getProp(p, 'IntervalInSeconds');
      if (proto !== cur.protocol) patch.protocol = proto; if (port !== cur.port) patch.port = port; if ((path || null) !== (cur.requestPath || null)) patch.requestPath = path; if (iv && iv !== cur.intervalInSeconds) patch.intervalInSeconds = iv;
      if ((patch.protocol || cur.protocol) !== 'Tcp' && !(('requestPath' in patch) ? patch.requestPath : cur.requestPath)) throw AZ.err('InvalidRequestFormat', 'RequestPath is required when Protocol is Http or Https.');
      if (Object.keys(patch).length) okOr(AZ.probeUpdate(st, lb, cur, patch, { via: 'ps' }));
    }
    out.push(psLb(st, lb));
  }
  return out;
} });
function watcherArg(c, st) { const loc = c.p.Location || (c.p.NetworkWatcher ? toStr(getProp(c.p.NetworkWatcher, 'Location')) : null) || st.location; const nw = AZ.all(st, T.nw).find(w => lc(w.location) === lc(loc)); if (!nw) throw AZ.err('NotFound', `Network Watcher is not enabled for region '${loc}'.`); return nw; }
azdef('Get-AzNetworkWatcher', 'Az.Network', { tag: 'watcher', params: { Name: P('string'), ResourceGroupName: P('string'), Location: P('string') }, run(c, st) { return AZ.all(st, T.nw).filter(w => (!c.p.Location || lc(w.location) === lc(c.p.Location)) && (!c.p.Name || lc(w.name) === lc(c.p.Name))).map(w => psWatcher(st, w)); } });
const NWP = { NetworkWatcher: P('object'), NetworkWatcherName: P('string'), ResourceGroupName: P('string'), Location: P('string') };
function vmById(st, id) { const vm = AZ.get(st, id) || AZ.all(st, T.vm).find(v => lc(v.name) === lc(id)); if (!vm) throw AZ.err('ResourceNotFound', `The Resource '${id}' was not found. Pass the VM resource ID, for example $vm.Id.`); return vm; }
azdef('Test-AzNetworkWatcherIPFlow', 'Az.Network', { tag: 'ip-flow', params: Object.assign({ TargetVirtualMachineId: P('string'), Direction: P('enum', { values: ['Inbound', 'Outbound'] }), Protocol: P('enum', { values: ['TCP', 'UDP'] }), RemoteIPAddress: P('string'), LocalIPAddress: P('string'), LocalPort: P('string'), RemotePort: P('string'), TargetNetworkInterfaceId: P('string') }, NWP), run(c, st) {
  watcherArg(c, st); need(c, 'TargetVirtualMachineId', 'Direction', 'Protocol', 'RemoteIPAddress', 'LocalIPAddress', 'LocalPort', 'RemotePort');
  const vm = vmById(st, c.p.TargetVirtualMachineId); const nic = AZ.nicOfVm(st, vm);
  if (c.p.LocalIPAddress !== AZ.nicIp(nic)) throw AZ.err('InvalidLocalIPAddress', `Local IP address ${c.p.LocalIPAddress} does not belong to the VM's NIC (${AZ.nicIp(nic)}).`);
  const proto = c.p.Protocol === 'TCP' ? 'Tcp' : 'Udp'; const pnum = s => (s === '*' ? null : +s);
  const pkt = c.p.Direction === 'Inbound' ? { src: c.p.RemoteIPAddress, dst: c.p.LocalIPAddress, dport: pnum(c.p.LocalPort), proto } : { src: c.p.LocalIPAddress, dst: c.p.RemoteIPAddress, dport: pnum(c.p.RemotePort), proto };
  const f = AZ.nicFilter(st, nic, c.p.Direction, pkt); const last = f.allowed ? f.steps.filter(s => s.nsg).pop() : f.deny;
  AZ.emit(st, { kind: 'verify', how: 'ip-flow', vm: vm.id, pkt, dir: c.p.Direction, ok: f.allowed });
  return [obj(NETV('PSIPFlowVerifyResult'), { Access: f.allowed ? 'Allow' : 'Deny', RuleName: last ? last.label : 'NoNsg' })];
} });
azdef('Get-AzNetworkWatcherNextHop', 'Az.Network', { tag: 'next-hop', params: Object.assign({ TargetVirtualMachineId: P('string'), SourceIPAddress: P('string'), DestinationIPAddress: P('string'), TargetNetworkInterfaceId: P('string') }, NWP), run(c, st) {
  watcherArg(c, st); need(c, 'TargetVirtualMachineId', 'SourceIPAddress', 'DestinationIPAddress'); const vm = vmById(st, c.p.TargetVirtualMachineId); const nic = AZ.nicOfVm(st, vm);
  if (c.p.SourceIPAddress !== AZ.nicIp(nic)) throw AZ.err('InvalidSourceIPAddress', `Source IP address ${c.p.SourceIPAddress} does not belong to VM ${vm.name}.`);
  const r = AZ.pickRoute(AZ.effectiveRoutes(st, AZ.subnetOfNic(st, nic)), c.p.DestinationIPAddress);
  return [obj(NETV('PSNextHopResult'), { NextHopType: r ? r.nextHopType : 'None', NextHopIpAddress: r && r.nextHopIp ? r.nextHopIp : null, RouteTableId: r && r.source === 'User' ? r.routeTableId : 'System Route' })];
} });
azdef('Test-AzNetworkWatcherConnectivity', 'Az.Network', { tag: 'test-connectivity', params: Object.assign({ SourceId: P('string'), DestinationId: P('string'), DestinationAddress: P('string'), DestinationPort: P('int'), ProtocolConfiguration: P('object') }, NWP), run(c, st) {
  watcherArg(c, st); need(c, 'SourceId'); const vm = vmById(st, c.p.SourceId);
  if (!vm.extensions.some(e => /NetworkWatcher/.test(e.type))) throw AZ.err('NetworkWatcherAgentNotInstalled', `Network Watcher agent extension is not installed on the source VM '${vm.name}'.`);
  let dst; if (c.p.DestinationId) dst = { vm: vmById(st, c.p.DestinationId).id }; else if (c.p.DestinationAddress) dst = AZ.ip.isIp(c.p.DestinationAddress) ? { ip: c.p.DestinationAddress } : { fqdn: c.p.DestinationAddress }; else need(c, 'DestinationAddress');
  const port = c.p.DestinationPort || 80; const r = AZ.connect(st, { vm: vm.id }, dst, port, 'Tcp');
  AZ.emit(st, { kind: 'verify', how: 'test-connectivity', src: vm.id, dst, port, ok: r.ok });
  const hops = r.hops.map((h, i) => ({ Type: h.type, Id: AZ.guid('hop:' + i + h.address), Address: h.address, ResourceId: h.resourceId || null, NextHopIds: i < r.hops.length - 1 ? [AZ.guid('hop:' + (i + 1) + r.hops[i + 1].address)] : [], Issues: (i === r.hops.length - 1 && !r.ok ? r.issues : []).map(x => ({ Origin: x.origin, Severity: x.severity, Type: x.type, Context: x.context })) }));
  if (!r.ok && hops.length && !hops[hops.length - 1].Issues.length) hops[hops.length - 1].Issues = r.issues.map(x => ({ Origin: x.origin, Severity: x.severity, Type: x.type, Context: x.context }));
  return [obj(NETV('PSConnectivityInformation'), { Hops: hops, ConnectionStatus: r.status, AvgLatencyInMs: r.ok ? 1 : null, MinLatencyInMs: r.ok ? 1 : null, MaxLatencyInMs: r.ok ? 2 : null, ProbesSent: 30, ProbesFailed: r.ok ? 0 : 30 })];
} });

/* ================= Az.Storage ================= */
const SAP = { ResourceGroupName: P('string', { pos: 0 }), Name: P('string', { pos: 1, alias: ['StorageAccountName', 'AccountName'] }) };
function saOf(c, st) { need(c, 'ResourceGroupName', 'Name'); return res(st, T.sa, c.p.Name, c.p.ResourceGroupName); }
azdef('Get-AzStorageAccount', 'Az.Storage', { tag: 'sa-show', params: SAP, run(c, st) { if (c.p.Name) return [psSa(st, saOf(c, st))]; return list(st, T.sa, c.p.ResourceGroupName).map(s => psSa(st, s)); } });
azdef('Get-AzStorageAccountNetworkRuleSet', 'Az.Storage', { tag: 'sa-netrules', params: SAP, run: (c, st) => [psNetRules(saOf(c, st))] });
azdef('Update-AzStorageAccountNetworkRuleSet', 'Az.Storage', { tag: 'sa-update', write: true, params: Object.assign({ DefaultAction: P('enum', { values: ['Allow', 'Deny'] }), Bypass: P('string[]'), IPRule: P('object[]'), VirtualNetworkRule: P('object[]') }, SAP), run(c, st) {
  const sa = saOf(c, st); const patch = {}; if (c.p.DefaultAction) patch.defaultAction = c.p.DefaultAction; if (c.p.Bypass) patch.bypass = c.p.Bypass.join(', ');
  okOr(AZ.saUpdate(st, sa, patch, { via: 'ps' })); return [psNetRules(sa)];
} });
azdef('Add-AzStorageAccountNetworkRule', 'Az.Storage', { tag: 'sa-netrule-add', write: true, params: Object.assign({ IPAddressOrRange: P('string[]'), VirtualNetworkResourceId: P('string[]') }, SAP), run(c, st) {
  const sa = saOf(c, st); if (!c.p.IPAddressOrRange && !c.p.VirtualNetworkResourceId) need(c, 'IPAddressOrRange');
  for (const ip of c.p.IPAddressOrRange || []) okOr(AZ.saNetRuleAdd(st, sa, { ip }, { via: 'ps' }));
  for (const id of c.p.VirtualNetworkResourceId || []) okOr(AZ.saNetRuleAdd(st, sa, { subnetId: id }, { via: 'ps' }));
  const nr = psNetRules(sa); return c.p.IPAddressOrRange ? toArr(nr.IpRules) : toArr(nr.VirtualNetworkRules);
} });
azdef('Remove-AzStorageAccountNetworkRule', 'Az.Storage', { tag: 'sa-netrule-remove', write: true, params: Object.assign({ IPAddressOrRange: P('string[]'), VirtualNetworkResourceId: P('string[]') }, SAP), run(c, st) { const sa = saOf(c, st); for (const ip of c.p.IPAddressOrRange || []) okOr(AZ.saNetRuleRemove(st, sa, { ip }, { via: 'ps' })); for (const id of c.p.VirtualNetworkResourceId || []) okOr(AZ.saNetRuleRemove(st, sa, { subnetId: id }, { via: 'ps' })); return []; } });
azdef('Set-AzStorageAccount', 'Az.Storage', { tag: 'sa-update', write: true, params: Object.assign({ SkuName: P('string', { alias: ['StorageAccountType', 'AccountType'] }), AllowSharedKeyAccess: P('bool'), PublicNetworkAccess: P('enum', { values: ['Enabled', 'Disabled'] }), MinimumTlsVersion: P('string'), AllowBlobPublicAccess: P('bool'), Force: P('switch') }, SAP), run(c, st) { const sa = saOf(c, st); const patch = {}; if (c.has('AllowSharedKeyAccess')) patch.allowSharedKeyAccess = c.p.AllowSharedKeyAccess; if (c.p.PublicNetworkAccess) patch.publicNetworkAccess = c.p.PublicNetworkAccess; if (c.p.MinimumTlsVersion) patch.minimumTlsVersion = c.p.MinimumTlsVersion; if (c.p.SkuName) patch.sku = c.p.SkuName; okOr(AZ.saUpdate(st, sa, patch, { via: 'ps' })); return [psSa(st, sa)]; } });
azdef('Start-AzStorageAccountMigration', 'Az.Storage', { tag: 'sa-migrate', write: true, params: { AccountName: P('string'), ResourceGroupName: P('string'), TargetSku: P('string'), Name: P('string'), Force: P('switch'), NoWait: P('switch'), AsJob: P('switch'), PassThru: P('switch') }, run(c, st) {
  need(c, 'AccountName', 'ResourceGroupName', 'TargetSku'); const sa = res(st, T.sa, c.p.AccountName, c.p.ResourceGroupName);
  if (!yes(c, `Are you sure you want to convert the redundancy of storage account '${sa.name}' to ${c.p.TargetSku}?`)) return [];
  okOr(AZ.saMigrate(st, sa, c.p.TargetSku, { via: 'ps' }));
  c.noteAfter(`הבקשה התקבלה במצב SubmittedForConversion. ב-Azure ה-conversion מתחיל בדרך כלל תוך 72 שעות ורץ ברקע, ולכן ה-SKU לא משתנה במהלך המעבדה. מעקב: Get-AzStorageAccountMigration -AccountName ${sa.name} -ResourceGroupName ${AZ.parseId(sa.id).rg}`);
  return c.p.PassThru ? [true] : [];
} });
azdef('Get-AzStorageAccountMigration', 'Az.Storage', { tag: 'sa-migrate-show', params: { AccountName: P('string'), ResourceGroupName: P('string') }, run(c, st) {
  need(c, 'AccountName', 'ResourceGroupName'); const sa = res(st, T.sa, c.p.AccountName, c.p.ResourceGroupName);
  if (!sa.migration) throw c.fail(`No account migration was found for storage account '${sa.name}'.`, { category: 'ObjectNotFound', errorId: 'ResourceNotFound', note: 'לא הוגשה בקשת conversion לחשבון הזה. מגישים אותה עם Start-AzStorageAccountMigration.' });
  const m = sa.migration;
  return [obj('Microsoft.Azure.PowerShell.Cmdlets.Storage.Models.StorageAccountMigration', { DetailMigrationFailedDetailedReason: m.failedDetail, DetailMigrationFailedReason: m.failedReason, DetailMigrationStatus: m.status, DetailTargetSkuName: m.targetSkuName, Id: sa.id + '/accountMigrations/default', Name: 'default', ResourceGroupName: AZ.parseId(sa.id).rg, Type: 'Microsoft.Storage/storageAccounts/accountMigrations' })];
} });
function keyGuard(st, sa) { const l = AZ.lockCheck(st, sa.id, 'action'); if (l) { const e = AZ.err('ScopeLocked', `The scope '${sa.id}' cannot perform write operation because following scope(s) are locked: '${l.lock.scope}'. Please remove the lock and try again.`); e.noteHe = 'נעילת ReadOnly חוסמת גם פעולות POST כמו listKeys.'; throw e; } }
const keyVal = (sa, k) => btoa(AZ.hex('key:' + sa.name + k.keyName + k.gen, 64).match(/../g).map(h => String.fromCharCode(parseInt(h, 16))).join('')).replace(/=+$/, '') + '==';
azdef('Get-AzStorageAccountKey', 'Az.Storage', { tag: 'sa-keys', params: SAP, run(c, st) { const sa = saOf(c, st); keyGuard(st, sa); return sa.keys.map(k => obj('Microsoft.Azure.Management.Storage.Models.StorageAccountKey', { KeyName: k.keyName, Value: keyVal(sa, k), Permissions: 'Full', CreationTime: new Date(k.created) })); } });
VIEWS['Microsoft.Azure.Management.Storage.Models.StorageAccountKey'] = { kind: 'table', cols: [{ h: 'KeyName', p: 'KeyName' }, { h: 'Value', p: 'Value' }, { h: 'Permissions', p: 'Permissions' }, { h: 'CreationTime', p: 'CreationTime' }] };
azdef('New-AzStorageAccountKey', 'Az.Storage', { tag: 'sa-keys-renew', write: true, params: Object.assign({ KeyName: P('enum', { values: ['key1', 'key2'] }) }, SAP), run(c, st) { const sa = saOf(c, st); need(c, 'KeyName'); okOr(AZ.keyRenew(st, sa, c.p.KeyName, { via: 'ps' })); return [obj('Microsoft.Azure.Management.Storage.Models.StorageAccountListKeysResult', { Keys: sa.keys.map(k => obj('Microsoft.Azure.Management.Storage.Models.StorageAccountKey', { KeyName: k.keyName, Value: keyVal(sa, k), Permissions: 'Full', CreationTime: new Date(k.created) })) })]; } });
azdef('Get-AzRmStorageShare', 'Az.Storage', { tag: 'share', params: { ResourceGroupName: P('string'), StorageAccountName: P('string'), Name: P('string') }, run(c, st) { need(c, 'ResourceGroupName', 'StorageAccountName'); const sa = res(st, T.sa, c.p.StorageAccountName, c.p.ResourceGroupName); return sa.shares.filter(s => !c.p.Name || lc(s.name) === lc(c.p.Name)).map(s => obj(NS.sto + 'PSShare', { Name: s.name, StorageAccountName: sa.name, ResourceGroupName: sa.resourceGroup, QuotaGiB: s.quota, EnabledProtocols: 'SMB', AccessTier: 'TransactionOptimized', Deleted: false, Version: null }, { str: o => o.Name })); } });
VIEWS[NS.sto + 'PSShare'] = { kind: 'table', cols: [{ h: 'Name', p: 'Name' }, { h: 'StorageAccountName', p: 'StorageAccountName' }, { h: 'ResourceGroupName', p: 'ResourceGroupName' }, { h: 'QuotaGiB', p: 'QuotaGiB' }, { h: 'EnabledProtocols', p: 'EnabledProtocols' }, { h: 'AccessTier', p: 'AccessTier' }, { h: 'Deleted', p: 'Deleted' }, { h: 'Version', p: 'Version' }] };
azdef('New-AzStorageContext', 'Az.Storage', { tag: 'sa-context', params: { StorageAccountName: P('string', { pos: 0 }), StorageAccountKey: P('string'), SasToken: P('string'), UseConnectedAccount: P('switch'), ConnectionString: P('string') }, run(c, st) {
  need(c, 'StorageAccountName'); const sa = AZ.find(st, T.sa, c.p.StorageAccountName); if (!sa) throw c.fail(`Can not find the storage account '${c.p.StorageAccountName}'.`, { category: 'CloseError', errorId: 'StorageAccountNotFound' });
  const auth = c.p.UseConnectedAccount ? { kind: 'oauth', principalId: st.me } : c.p.SasToken ? { kind: 'sas', sas: AZ.parseSas(st, c.p.SasToken) } : c.p.StorageAccountKey ? { kind: 'key' } : null;
  if (!auth) throw c.fail('Context is not set. Specify -StorageAccountKey, -SasToken or -UseConnectedAccount.', { category: 'InvalidArgument', errorId: 'MissingCredential', note: '‎-UseConnectedAccount‎ משתמש בזהות המחוברת (OAuth) ודורש תפקיד data על החשבון, למשל Storage Blob Data Reader.' });
  return [psCtx(st, sa, auth)];
} });
function ctxOf(c, st) { const ctx = c.p.Context; if (!ctx) throw c.fail('Could not get the storage context. Please pass in a storage context with "-Context" parameter (e.g. New-AzStorageContext -StorageAccountName <name> -UseConnectedAccount).', { category: 'CloseError', errorId: 'InvalidOperationException' }); const src = ctx[PSX.S.SRC] || {}; const sa = AZ.find(st, T.sa, src.account || toStr(getProp(ctx, 'StorageAccountName'))); if (!sa) throw c.fail('Invalid storage context.'); return { sa, auth: src.auth || { kind: 'key' } }; }
function dataFail(c, st, r) {
  const head = r.code === 'AuthorizationPermissionMismatch' ? 'This request is not authorized to perform this operation using this permission.' : r.code === 'AuthorizationFailure' ? 'This request is not authorized to perform this operation.' : r.code === 'KeyBasedAuthenticationNotPermitted' ? 'Key based authentication is not permitted on this storage account.' : String(r.message).split('\n')[0];
  const note = r.code === 'AuthorizationPermissionMismatch' ? 'בגישה עם ‎-UseConnectedAccount‎ נדרש תפקיד data (Storage Blob Data Reader/Contributor). Owner או Contributor נותנים רק ניהול.' : r.code === 'AuthorizationFailure' ? 'ה-firewall של החשבון חסם את המקור. Cloud Shell יוצא מכתובת ציבורית של Azure, לא מתוך ה-VNet.' : null;
  return c.fail(`${head} HTTP Status Code: ${r.status} - HTTP Error Message: ${head}\nErrorCode: ${r.code}\nErrorMessage: ${head}\nRequestId:${AZ.guid('rq:' + st.clock)}\nTime:${new Date(st.clock).toUTCString()}`, { category: 'CloseError', errorId: 'StorageException,Microsoft.WindowsAzure.Commands.Storage.Blob.Cmdlet.GetAzureStorageContainerCommand', note });
}
function dataCall(c, st, op, container) {
  const { sa, auth } = ctxOf(c, st);
  if (auth.kind === 'key') keyGuard(st, sa);
  const req = { account: sa, service: 'blob', from: { cloudshell: true }, auth, op, container };
  const r = AZ.storageAccess(st, req); AZ.recordStorageReq(st, req, r, auth.kind === 'oauth' ? AZ.pName(st, st.me) : null);
  if (!r.ok) { if (r.code === 'ContainerNotFound') throw c.fail(`Can not find the container '${container}'.`, { category: 'ObjectNotFound', errorId: 'ResourceNotFoundException' }); throw dataFail(c, st, r); }
  return { sa, r };
}
azdef('Get-AzStorageContainer', 'Az.Storage', { tag: 'blob-data', params: { Name: P('string', { pos: 0, alias: ['Container'] }), Context: P('object'), Prefix: P('string') }, run(c, st) { const { sa } = dataCall(c, st, 'list', null); return sa.containers.filter(x => (!c.p.Name || PSX.wild(c.p.Name).test(x.name)) && (!c.p.Prefix || x.name.startsWith(c.p.Prefix))).map(x => obj('Microsoft.WindowsAzure.Commands.Common.Storage.ResourceModel.AzureStorageContainer', { Name: x.name, PublicAccess: x.publicAccess === 'None' ? 'Off' : x.publicAccess, LastModified: new Date(st.start - 40 * 864e5), IsDeleted: false, VersionId: null, StorageAccountName: sa.name }, { str: o => o.Name })); } });
VIEWS['Microsoft.WindowsAzure.Commands.Common.Storage.ResourceModel.AzureStorageContainer'] = { kind: 'table', group: o => `   Storage Account Name: ${o.StorageAccountName}`, cols: [{ h: 'Name', p: 'Name', w: 20 }, { h: 'PublicAccess', p: 'PublicAccess', w: 20 }, { h: 'LastModified', p: 'LastModified', w: 30 }, { h: 'IsDeleted', p: 'IsDeleted', w: 10 }, { h: 'VersionId', p: 'VersionId' }] };
azdef('Get-AzStorageBlob', 'Az.Storage', { tag: 'blob-data', params: { Container: P('string', { pos: 0 }), Blob: P('string'), Context: P('object'), Prefix: P('string') }, run(c, st) { need(c, 'Container'); const { sa, r } = dataCall(c, st, 'list', c.p.Container); return r.container.blobs.filter(b => (!c.p.Blob || PSX.wild(c.p.Blob).test(b.name)) && (!c.p.Prefix || b.name.startsWith(c.p.Prefix))).map(b => obj('Microsoft.WindowsAzure.Commands.Common.Storage.ResourceModel.AzureStorageBlob', { Name: b.name, BlobType: 'BlockBlob', Length: b.size || 1024, ContentType: b.type || 'application/octet-stream', LastModified: new Date(st.start - (b.age || 20) * 864e5), AccessTier: b.tier || 'Hot', SnapshotTime: null, IsDeleted: false, VersionId: null, AccountName: sa.name, ContainerName: r.container.name }, { str: o => o.Name })); } });
VIEWS['Microsoft.WindowsAzure.Commands.Common.Storage.ResourceModel.AzureStorageBlob'] = { kind: 'table', group: o => `   AccountName: ${o.AccountName}, ContainerName: ${o.ContainerName}`, cols: [{ h: 'Name', p: 'Name', w: 22 }, { h: 'BlobType', p: 'BlobType', w: 9 }, { h: 'Length', p: 'Length', w: 10 }, { h: 'ContentType', p: 'ContentType', w: 24 }, { h: 'LastModified', p: 'LastModified', w: 22 }, { h: 'AccessTier', p: 'AccessTier', w: 10 }, { h: 'IsDeleted', p: 'IsDeleted' }] };
azdef('New-AzStorageContainerSASToken', 'Az.Storage', { tag: 'sas-generate', write: true, params: { Name: P('string', { pos: 0, alias: ['Container'] }), Permission: P('string'), ExpiryTime: P('datetime'), StartTime: P('datetime'), Protocol: P('string'), Context: P('object'), FullUri: P('switch') }, run(c, st) {
  need(c, 'Name'); const { sa, auth } = ctxOf(c, st); const asUser = auth.kind === 'oauth';
  if (!asUser) { keyGuard(st, sa); if (!sa.allowSharedKeyAccess) c.warn('This storage account does not allow Shared Key authorization. A SAS signed with the account key will be rejected; use a context created with -UseConnectedAccount for a user delegation SAS.'); }
  const exp = c.p.ExpiryTime ? new Date(c.p.ExpiryTime) : new Date(st.clock + 3600e3);
  if (asUser && exp - st.clock > 7 * 864e5) throw c.fail('The expiry of a user delegation SAS cannot be more than 7 days from the current time.', { category: 'InvalidArgument', errorId: 'ArgumentException' });
  const tok = AZ.makeSas(st, sa, { permissions: c.p.Permission || 'r', expiry: exp.toISOString().slice(0, 16) + 'Z', https: lc(c.p.Protocol || '') === 'httpsonly', asUser });
  st.ext.lastSas = { token: tok, account: sa.name, container: c.p.Name, permissions: c.p.Permission || 'r', expiry: exp.toISOString(), asUser };
  return [c.p.FullUri ? `https://${sa.name}.blob.core.windows.net/${c.p.Name}?${tok}` : '?' + tok];
} });

/* ================= Az.Monitor ================= */
function resOf(st, id) { const r = AZ.get(st, id) || AZ.get(st, String(id).replace(/\/blobServices\/default$/i, '')); if (!r) throw AZ.err('ResourceNotFound', `The Resource '${id}' was not found.`); return r; }
azdef('Get-AzActivityLog', 'Az.Monitor', { tag: 'activity-log', params: { ResourceGroupName: P('string'), ResourceId: P('string'), StartTime: P('datetime'), EndTime: P('datetime'), Status: P('string'), Caller: P('string'), MaxRecord: P('int'), DetailedOutput: P('switch'), CorrelationId: P('string') }, run(c, st) {
  checkRg(st, c.p.ResourceGroupName);
  const since = c.p.StartTime ? +new Date(c.p.StartTime) : st.clock - 7 * 864e5;
  if (c.p.StartTime && !c.p.ResourceGroupName && !c.p.ResourceId) c.warn('The output of cmdlet Get-AzActivityLog may compromise security by showing sensitive information. Use -WarningAction Ignore to suppress this message.');
  return st.activity.filter(e => e.t >= since && (!c.p.ResourceGroupName || lc(e.rg) === lc(c.p.ResourceGroupName)) && (!c.p.ResourceId || lc(e.resourceId) === lc(c.p.ResourceId)) && (!c.p.Status || lc(e.status) === lc(c.p.Status)) && (!c.p.Caller || lc(e.caller) === lc(c.p.Caller))).slice(0, c.p.MaxRecord || 50).map(e => psEvent(st, e));
} });
const AGGS = ['Average', 'Count', 'Maximum', 'Minimum', 'Total', 'None'];
azdef('Get-AzMetric', 'Az.Monitor', { tag: 'metrics', params: { ResourceId: P('string', { pos: 0 }), MetricName: P('string[]', { pos: 1 }), TimeGrain: P('timespan'), AggregationType: P('enum', { values: AGGS }), StartTime: P('datetime'), EndTime: P('datetime'), DetailedOutput: P('switch') }, run(c, st) {
  need(c, 'ResourceId'); const r = resOf(st, c.p.ResourceId); const defs = AZ.METRICS[lc(r.type)] || [];
  const names = c.p.MetricName || [defs[0] && defs[0][0]];
  const iv = c.p.TimeGrain ? Math.max(1, Math.round(c.p.TimeGrain.ms / 60000)) : 1; const minutes = c.p.StartTime ? Math.min(1440, Math.round((st.clock - +new Date(c.p.StartTime)) / 60000)) : 60;
  return names.map(m => {
    const d = defs.find(x => lc(x[0]) === lc(m) || (x[2] && lc(x[2]) === lc(m))); if (!d) throw AZ.err('BadRequest', `Failed to find metric configuration for provider: ${r.type.split('/')[0]}, resource Type: ${r.type.split('/').slice(1).join('/')}, metric: ${m}, Valid metrics: ${defs.map(x => x[0]).join(',')}`);
    const pts = AZ.metricSeries(st, r, d[0], { interval: iv, minutes });
    const agg = c.p.AggregationType || 'Average';
    const data = pts.map(p => obj(NS.mon + 'PSMetricValue', { TimeStamp: new Date(Date.parse(p.timeStamp)), Average: agg === 'Average' ? p.average : null, Minimum: agg === 'Minimum' ? p.minimum : null, Maximum: agg === 'Maximum' ? p.maximum : null, Total: agg === 'Total' ? p.total : null, Count: agg === 'Count' ? p.count : null }, { str: () => NS.mon + 'PSMetricValue' }));
    return obj(NS.mon + 'PSMetric', { Id: `${r.id}/providers/Microsoft.Insights/metrics/${d[0]}`, Name: obj('Microsoft.Azure.Management.Monitor.Models.LocalizableString', { LocalizedValue: d[2] || d[0], Value: d[0] }, { str: o => o.Value }), Type: 'Microsoft.Insights/metrics', Unit: d[1], Data: data, Timeseries: [obj('Microsoft.Azure.Management.Monitor.Models.TimeSeriesElement', {}, { str: () => 'Microsoft.Azure.Management.Monitor.Models.TimeSeriesElement' })] }, { str: o => o.Id });
  });
} });
azdef('Get-AzMetricDefinition', 'Az.Monitor', { tag: 'metrics', params: { ResourceId: P('string', { pos: 0 }) }, run(c, st) { need(c, 'ResourceId'); const r = resOf(st, c.p.ResourceId); return (AZ.METRICS[lc(r.type)] || []).map(d => obj(NS.mon + 'PSMetricDefinition', { Name: d[2] || d[0], Unit: d[1], PrimaryAggregationType: d[1] === 'Percent' ? 'Average' : 'Total', ResourceId: r.id }, { str: o => o.Name })); } });
VIEWS[NS.mon + 'PSMetricDefinition'] = { kind: 'table', cols: [{ h: 'Name', p: 'Name' }, { h: 'Unit', p: 'Unit' }, { h: 'PrimaryAggregationType', p: 'PrimaryAggregationType' }] };
azdef('Get-AzMetricAlertRuleV2', 'Az.Monitor', { tag: 'alert', params: { ResourceGroupName: P('string'), Name: P('string') }, run(c, st) { checkRg(st, c.p.ResourceGroupName); const out = AZ.all(st, T.alert, c.p.ResourceGroupName).filter(a => !c.p.Name || lc(a.name) === lc(c.p.Name)); if (c.p.Name && !out.length) throw notFound(T.alert, c.p.Name, c.p.ResourceGroupName); return out.map(a => psAlert(st, a)); } });
azdef('Get-AzActionGroup', 'Az.Monitor', { tag: 'action-group', params: { ResourceGroupName: P('string'), Name: P('string') }, run(c, st) { checkRg(st, c.p.ResourceGroupName); return AZ.all(st, T.ag, c.p.ResourceGroupName).filter(a => !c.p.Name || lc(a.name) === lc(c.p.Name)).map(a => psAg(st, a)); } });
azdef('Get-AzDiagnosticSetting', 'Az.Monitor', { tag: 'diag', params: { ResourceId: P('string'), Name: P('string') }, run(c, st) { need(c, 'ResourceId'); const r = resOf(st, c.p.ResourceId); return (r.diagSettings || []).filter(d => !c.p.Name || lc(d.name) === lc(c.p.Name)).map(d => psDiag(st, r, d)); } });
azdef('Get-AzOperationalInsightsWorkspace', 'Az.OperationalInsights', { tag: 'law', params: { ResourceGroupName: P('string'), Name: P('string') }, run(c, st) { checkRg(st, c.p.ResourceGroupName); return AZ.all(st, T.law, c.p.ResourceGroupName).filter(w => !c.p.Name || lc(w.name) === lc(c.p.Name)).map(w => psLaw(st, w)); } });
azdef('Invoke-AzOperationalInsightsQuery', 'Az.OperationalInsights', { tag: 'kql', params: { WorkspaceId: P('string'), Query: P('string'), Timespan: P('timespan'), Workspace: P('object') }, run(c, st) {
  const wid = c.p.WorkspaceId || (c.p.Workspace ? toStr(getProp(c.p.Workspace, 'CustomerId')) : null); if (!wid) need(c, 'WorkspaceId'); need(c, 'Query');
  const ws = AZ.all(st, T.law).find(w => lc(w.customerId) === lc(wid) || lc(w.name) === lc(wid)); if (!ws) throw c.fail(`Operation returned an invalid status code 'NotFound'`, { category: 'CloseError', errorId: 'Microsoft.Azure.OperationalInsights.Models.ErrorResponseException', note: '‎-WorkspaceId‎ הוא ה-CustomerId (GUID) של ה-Workspace, לא שם המשאב. ‎(Get-AzOperationalInsightsWorkspace -ResourceGroupName <rg> -Name <name>).CustomerId‎' });
  const r = AZ.kql(st, ws, c.p.Query);
  if (r.error) throw c.fail(`Operation returned an invalid status code 'BadRequest'\n${r.error}`, { category: 'CloseError', errorId: 'Microsoft.Azure.OperationalInsights.Models.ErrorResponseException' });
  const rows = r.rows.map(row => { const o = mk('System.Management.Automation.PSCustomObject', {}); r.columns.forEach(k => { o[k] = row[k] == null ? '' : String(row[k]); }); return o; });
  return [obj(LAW + 'Query.PSQueryResponse', { Results: rows, Render: null, Statistics: null, Error: null })];
} });
azdef('Get-AzDataCollectionRule', 'Az.Monitor', { tag: 'dcr', params: { ResourceGroupName: P('string'), Name: P('string', { alias: ['RuleName'] }) }, run(c, st) { checkRg(st, c.p.ResourceGroupName); return AZ.all(st, T.dcr, c.p.ResourceGroupName).filter(d => !c.p.Name || lc(d.name) === lc(c.p.Name)).map(d => psDcr(st, d)); } });
azdef('Get-AzDataCollectionRuleAssociation', 'Az.Monitor', { tag: 'dcr-assoc', params: { ResourceUri: P('string', { alias: ['TargetResourceId'] }), ResourceGroupName: P('string'), DataCollectionRuleName: P('string', { alias: ['RuleName'] }) }, run(c, st) {
  if (c.p.ResourceUri) { const r = resOf(st, c.p.ResourceUri); return AZ.dcrAssocs(st, r).map(x => psDcrAssoc(st, x.dcr, x.assoc)); }
  if (c.p.DataCollectionRuleName) { need(c, 'ResourceGroupName'); const d = res(st, T.dcr, c.p.DataCollectionRuleName, c.p.ResourceGroupName); return (d.associations || []).map(a => psDcrAssoc(st, d, a)); }
  need(c, 'ResourceUri');
} });
azdef('New-AzDataCollectionRuleAssociation', 'Az.Monitor', { tag: 'dcr-assoc-create', write: true, params: { AssociationName: P('string', { alias: ['Name'] }), ResourceUri: P('string', { alias: ['TargetResourceId'] }), DataCollectionRuleId: P('string', { alias: ['RuleId'] }), Description: P('string') }, run(c, st) {
  need(c, 'AssociationName', 'ResourceUri', 'DataCollectionRuleId'); const d = AZ.get(st, c.p.DataCollectionRuleId); if (!d) throw AZ.err('ResourceNotFound', `Data collection rule '${c.p.DataCollectionRuleId}' not found.`);
  const vm = resOf(st, c.p.ResourceUri); okOr(AZ.dcrAssociate(st, d, vm, c.p.AssociationName, { via: 'ps' })); return [psDcrAssoc(st, d, d.associations.find(a => a.name === c.p.AssociationName))];
} });

/* ================= Az.RecoveryServices ================= */
function vaultArg(c, st) { const id = c.p.VaultId; if (!id) throw c.fail('Please set vault context using Set-AzRecoveryServicesVaultContext or pass -VaultId (for example $vault.ID).', { category: 'InvalidArgument', errorId: 'VaultNotSet' }); const v = AZ.get(st, id) || AZ.all(st, T.rsv).find(x => lc(x.name) === lc(id)); if (!v) throw AZ.err('ResourceNotFound', `Vault '${id}' not found.`); return v; }
azdef('Get-AzRecoveryServicesVault', 'Az.RecoveryServices', { tag: 'backup', params: { ResourceGroupName: P('string'), Name: P('string') }, run(c, st) { checkRg(st, c.p.ResourceGroupName); return AZ.all(st, T.rsv, c.p.ResourceGroupName).filter(v => !c.p.Name || lc(v.name) === lc(c.p.Name)).map(v => psVault(st, v)); } });
azdef('Get-AzRecoveryServicesBackupJob', 'Az.RecoveryServices', { tag: 'backup-jobs', params: { VaultId: P('string'), Status: P('enum', { values: ['InProgress', 'Cancelling', 'Cancelled', 'Completed', 'CompletedWithWarnings', 'Failed'] }), Operation: P('string'), From: P('datetime'), To: P('datetime'), JobId: P('string') }, run(c, st) { const v = vaultArg(c, st); return v.jobs.filter(j => (!c.p.Status || j.status === c.p.Status) && (!c.p.Operation || lc(j.operation) === lc(c.p.Operation)) && (!c.p.JobId || lc(j.name) === lc(c.p.JobId))).map(j => psJob(st, v, j)); } });
azdef('Get-AzRecoveryServicesBackupJobDetail', 'Az.RecoveryServices', { tag: 'backup-jobs', params: { Job: P('object'), JobId: P('string'), VaultId: P('string') }, run(c, st) { const v = vaultArg(c, st); const id = c.p.JobId || toStr(getProp(c.p.Job || c.input[0], 'JobID')); const j = v.jobs.find(x => lc(x.name) === lc(id)); if (!j) throw c.fail(`Job ${id} not found.`); const o = psJob(st, v, j); Object.defineProperty(o, PSX.S.VIEW, { value: { kind: 'list', props: ['WorkloadName', 'Operation', 'Status', 'StartTime', 'EndTime', 'Duration', 'ErrorDetails', 'JobID'] }, configurable: true }); return [o]; } });
azdef('Get-AzRecoveryServicesBackupItem', 'Az.RecoveryServices', { tag: 'backup-items', params: { VaultId: P('string'), BackupManagementType: P('string'), WorkloadType: P('string'), Name: P('string'), Container: P('object') }, run(c, st) { const v = vaultArg(c, st); return v.backupItems.filter(it => !c.p.Name || lc(it.friendlyName) === lc(c.p.Name)).map(it => psItem(st, v, it)); } });
azdef('Backup-AzRecoveryServicesBackupItem', 'Az.RecoveryServices', { tag: 'backup-now', write: true, params: { Item: P('object'), VaultId: P('string'), ExpiryDateTimeUTC: P('datetime') }, run(c, st) {
  const v = vaultArg(c, st); const itObj = c.p.Item || c.input[0]; if (!itObj) need(c, 'Item'); const src = itObj[PSX.S.SRC] || {};
  const it = v.backupItems.find(x => x.name === src.item || lc(x.friendlyName) === lc(toStr(getProp(itObj, 'Name')).split(';').pop())); if (!it) throw c.fail('Item not found in this vault.');
  const r = AZ.backupNow(st, v, it, { via: 'ps' }); okOr(r); AZ.emit(st, { kind: 'verify', how: 'backup', item: it.name, ok: r.result.ok });
  const j = r.job; return [obj(RS + 'AzureVmJob', { WorkloadName: it.friendlyName, Operation: 'Backup', Status: 'InProgress', StartTime: new Date(Date.parse(j.startTime)), EndTime: null, JobID: j.name }, { str: o => o.JobID })];
} });

/* ================= Az.Websites, Az.KeyVault ================= */
function siteOf(c, st) { need(c, 'ResourceGroupName', 'Name'); return res(st, T.app, c.p.Name, c.p.ResourceGroupName); }
azdef('Get-AzWebApp', 'Az.Websites', { tag: 'webapp', params: { ResourceGroupName: P('string', { pos: 0 }), Name: P('string', { pos: 1 }) }, run(c, st) { if (c.p.Name) return [psSite(st, siteOf(c, st))]; return list(st, T.app, c.p.ResourceGroupName).map(a => psSite(st, a)); } });
azdef('Get-AzWebAppSlot', 'Az.Websites', { tag: 'webapp', params: { ResourceGroupName: P('string', { pos: 0 }), Name: P('string', { pos: 1 }), Slot: P('string', { pos: 2 }) }, run(c, st) { const app = siteOf(c, st); const slots = Object.keys(app.slots || {}).filter(s => !c.p.Slot || lc(s) === lc(c.p.Slot)); if (c.p.Slot && !slots.length) throw AZ.err('ResourceNotFound', `Slot '${c.p.Slot}' not found for web app '${app.name}'.`); return slots.map(s => psSite(st, app, s)); } });
azdef('Set-AzWebApp', 'Az.Websites', { tag: 'webapp-settings-set', write: true, params: { ResourceGroupName: P('string', { pos: 0 }), Name: P('string', { pos: 1 }), AppSettings: P('hashtable'), AssignIdentity: P('bool'), HttpsOnly: P('bool'), WebApp: P('object') }, run(c, st) {
  const app = siteOf(c, st);
  if (c.p.AppSettings) {
    const next = c.p.AppSettings.entries().map(e => ({ name: e.k, value: toStr(e.v), slotSetting: !!(app.appSettings.find(s => s.name === e.k) || {}).slotSetting }));
    const removed = app.appSettings.filter(s => !next.some(n => n.name === s.name)).map(s => s.name);
    okOr(AZ.mutate(st, { op: 'webapp.settings.replace', target: app.id, lockOp: 'write', armOp: 'Microsoft.Web/sites/config/write', opName: 'Update web app config', via: 'ps', detail: { settings: next.map(s => s.name), removed } }, () => { app.appSettings = next; return {}; }));
    if (removed.length) c.noteAfter(`Set-AzWebApp -AppSettings מחליף את כל ההגדרות. ההגדרות האלה נמחקו כי לא נכללו ב-Hashtable: ${removed.join(', ')}. כדי לשמור אותן, מתחילים מהקיימות ומוסיפים עליהן.`);
  }
  if (c.p.AssignIdentity === true && !app.identity) okOr(AZ.mutate(st, { op: 'webapp.identity', target: app.id, lockOp: 'write', armOp: 'Microsoft.Web/sites/write', opName: 'Update website', via: 'ps' }, () => { const sp = AZ.addSP(st, app.name, { mi: true, resourceId: app.id, seed: 'mi:' + app.id }); app.identity = { principalId: sp.id }; return {}; }));
  return [psSite(st, app)];
} });
azdef('Restart-AzWebApp', 'Az.Websites', { tag: 'webapp-restart', write: true, params: { ResourceGroupName: P('string', { pos: 0 }), Name: P('string', { pos: 1 }) }, run(c, st) { const app = siteOf(c, st); okOr(AZ.appRestart(st, app, { via: 'ps' })); return [psSite(st, app)]; } });
azdef('Get-AzKeyVault', 'Az.KeyVault', { tag: 'kv', params: { VaultName: P('string', { pos: 0, alias: ['Name'] }), ResourceGroupName: P('string') }, run(c, st) { checkRg(st, c.p.ResourceGroupName); return AZ.all(st, T.kv, c.p.ResourceGroupName).filter(k => !c.p.VaultName || lc(k.name) === lc(c.p.VaultName)).map(k => psKv(st, k)); } });
azdef('Get-AzKeyVaultSecret', 'Az.KeyVault', { tag: 'kv-secrets', params: { VaultName: P('string', { pos: 0 }), Name: P('string', { pos: 1 }), AsPlainText: P('switch') }, run(c, st) {
  need(c, 'VaultName'); const kv = AZ.find(st, T.kv, c.p.VaultName); if (!kv) throw c.fail(`No such host is known. (${c.p.VaultName}.vault.azure.net:443)`, { category: 'CloseError', errorId: 'HttpRequestException' });
  const action = c.p.Name ? 'Microsoft.KeyVault/vaults/secrets/getSecret/action' : 'Microsoft.KeyVault/vaults/secrets/readMetadata/action';
  if (!AZ.rbac(st, st.me, action, kv.id + '/secrets/x', true).allowed) throw c.fail(`Operation returned an invalid status code 'Forbidden'\nCode: Forbidden\nMessage: Caller is not authorized to perform action on resource.\nIf role assignments, deny assignments or role definitions were changed recently, please observe propagation time.\nCaller: appid=1950a258-227b-4e31-a9cf-717495945fc2;oid=${st.me}\nAction: '${action}'\nResource: '${lc(kv.id)}/secrets/*'\nAssignment: (not found)\nVault: ${kv.name};location=${kv.location}\nInner error: {"code":"ForbiddenByRbac"}`, { category: 'CloseError', errorId: 'Microsoft.Azure.KeyVault.Models.KeyVaultErrorException', note: 'ב-Key Vault עם הרשאות RBAC, גם Owner צריך תפקיד data (למשל Key Vault Secrets User) כדי לקרוא סודות.' });
  if (c.p.Name) { if (!kv.secrets.includes(c.p.Name)) throw c.fail(`Secret not found: ${c.p.Name}`, { category: 'ObjectNotFound' }); if (c.p.AsPlainText) return ['Server=tcp:sql-contoso-prod.database.windows.net,1433;Database=orders;Authentication=Active Directory Default;']; }
  return kv.secrets.filter(s => !c.p.Name || s === c.p.Name).map(s => obj(KVT + 'PSKeyVaultSecretIdentityItem', { VaultName: kv.name, Name: s, Version: null, Id: `https://${kv.name}.vault.azure.net:443/secrets/${s}`, Enabled: true, Expires: null, NotBefore: null, Created: new Date(st.start - 60 * 864e5), Updated: new Date(st.start - 60 * 864e5), ContentType: null, Tags: tags({}) }, { str: o => o.Id }));
} });

/* ================= help (Get-Help in Hebrew) ================= */
const h = (name, o) => { PSX.HELP[lc(name)] = o; };
h('Get-AzContext', { synopsis: 'מציג את החשבון, המנוי וה-Tenant שאליהם הפקודות מכוונות כרגע.', syntax: ['Get-AzContext'], description: 'לפני כל עבודה ב-Azure בודקים באיזה מנוי נמצאים. פקודה במנוי הלא נכון היא טעות נפוצה ויקרה.', examples: [['Get-AzContext', 'החשבון והמנוי הנוכחיים.']] });
h('Get-AzVM', { synopsis: 'מחזיר מכונות וירטואליות, ועם -Status גם את מצב ההפעלה והסוכן.', syntax: ['Get-AzVM [-ResourceGroupName <string>] [-Status]', 'Get-AzVM -ResourceGroupName <string> -Name <string> [-Status]'], description: 'בלי -Name מחזיר טבלה של כל המכונות. עם -Name מחזיר את ההגדרה המלאה. -Status מחזיר את ה-Instance View: PowerState, מצב VM Agent ומצב ההרחבות. זה הכלי הראשון כשמכונה "לא עונה": האם היא פועלת, והאם הסוכן מדווח Ready.', params: { ResourceGroupName: 'קבוצת המשאבים.', Name: 'שם המכונה.', Status: 'מצב ריצה: PowerState, VMAgent, Extensions.' }, examples: [['Get-AzVM -Status', 'כל המכונות עם PowerState.'], ['Get-AzVM -ResourceGroupName RG-APP -Name vm-app01 -Status', 'Instance View מלא של מכונה אחת.'], ['(Get-AzVM -ResourceGroupName RG-APP -Name vm-app01 -Status).VMAgent.Statuses', 'רק מצב הסוכן.']] });
h('Start-AzVM', { synopsis: 'מפעיל מכונה וירטואלית.', syntax: ['Start-AzVM -ResourceGroupName <string> -Name <string>'], description: 'מפעיל מכונה שנעצרה או שוחררה (Deallocated). הפעלה ממצב Deallocated צורכת שוב vCPU מהמכסה, ולכן יכולה להיכשל על Quota.', params: { ResourceGroupName: 'קבוצת המשאבים.', Name: 'שם המכונה.' }, examples: [['Start-AzVM -ResourceGroupName RG-APP -Name vm-app01', 'מפעיל את vm-app01.']] });
h('Stop-AzVM', { synopsis: 'עוצר מכונה וירטואלית ומשחרר את המשאבים שלה.', syntax: ['Stop-AzVM -ResourceGroupName <string> -Name <string> [-StayProvisioned] [-Force]'], description: 'ברירת המחדל היא Deallocate: החיוב על חישוב נעצר, והכתובת הציבורית הדינמית משתחררת. -StayProvisioned עוצר בלי לשחרר (ממשיכים לשלם). בלי -Force הפקודה מבקשת אישור.', params: { StayProvisioned: 'עצירה בלי שחרור משאבים.', Force: 'בלי שאלת אישור.' }, examples: [['Stop-AzVM -ResourceGroupName RG-APP -Name vm-app01 -Force', 'עוצר ומשחרר.']] });
h('Invoke-AzVMRunCommand', { synopsis: 'מריץ סקריפט בתוך מערכת ההפעלה של המכונה, דרך סוכן ה-VM.', syntax: ['Invoke-AzVMRunCommand -ResourceGroupName <string> -VMName <string> -CommandId RunShellScript -ScriptString <string>'], description: 'מאפשר לבדוק מבפנים בלי SSH או RDP: מה מאזין, לאן השם נפתר, מה מצב השירות. דורש מכונה פועלת וסוכן במצב Ready. בלינוקס CommandId הוא RunShellScript, בווינדוס RunPowerShellScript.', params: { CommandId: 'RunShellScript או RunPowerShellScript.', ScriptString: 'הפקודות להרצה.' }, examples: [["Invoke-AzVMRunCommand -ResourceGroupName RG-APP -VMName vm-app01 -CommandId RunShellScript -ScriptString 'ss -tlnp'", 'אילו פורטים מאזינים.'], ["(Invoke-AzVMRunCommand -ResourceGroupName RG-APP -VMName vm-app01 -CommandId RunShellScript -ScriptString 'nslookup stcontosodata.blob.core.windows.net').Value[0].Message", 'רק הפלט של פתרון השם.']] });
h('Get-AzNetworkSecurityGroup', { synopsis: 'מחזיר NSG עם כל הכללים והשיוכים שלו.', syntax: ['Get-AzNetworkSecurityGroup -ResourceGroupName <string> -Name <string>'], description: 'מחזיר את ה-NSG כאובייקט. כדי לשנות כללים: מעבירים בצינור ל-Add/Set/Remove-AzNetworkSecurityRuleConfig, ואז ל-Set-AzNetworkSecurityGroup ששומר. בלי השלב האחרון שום דבר לא משתנה ב-Azure.', examples: [['Get-AzNetworkSecurityGroup -ResourceGroupName RG-NET -Name nsg-web | Get-AzNetworkSecurityRuleConfig | Format-Table Name, Priority, Direction, Access, SourceAddressPrefix, DestinationPortRange', 'טבלת כללים קריאה.'], ["Get-AzNetworkSecurityGroup -ResourceGroupName RG-NET -Name nsg-web | Add-AzNetworkSecurityRuleConfig -Name Allow-SSH-Office -Priority 110 -Direction Inbound -Access Allow -Protocol Tcp -SourceAddressPrefix 198.51.100.24 -SourcePortRange * -DestinationAddressPrefix * -DestinationPortRange 22 | Set-AzNetworkSecurityGroup", 'הוספת כלל ושמירה בצינור אחד.']] });
h('Add-AzNetworkSecurityRuleConfig', { synopsis: 'מוסיף כלל ל-NSG באובייקט המקומי (לא שומר).', syntax: ['... | Add-AzNetworkSecurityRuleConfig -Name <string> -Priority <int> -Direction <Inbound|Outbound> -Access <Allow|Deny> -Protocol <Tcp|Udp|*> -SourceAddressPrefix <string[]> -SourcePortRange <string[]> -DestinationAddressPrefix <string[]> -DestinationPortRange <string[]> | Set-AzNetworkSecurityGroup'], description: 'משנה רק את האובייקט שהתקבל. השינוי נכנס לתוקף רק אחרי Set-AzNetworkSecurityGroup. עדיפות נמוכה יותר נבדקת קודם (100 לפני 200).', examples: [["$nsg = Get-AzNetworkSecurityGroup -ResourceGroupName RG-NET -Name nsg-web\n$nsg | Add-AzNetworkSecurityRuleConfig -Name Allow-HTTPS -Priority 120 -Direction Inbound -Access Allow -Protocol Tcp -SourceAddressPrefix Internet -SourcePortRange * -DestinationAddressPrefix * -DestinationPortRange 443\n$nsg | Set-AzNetworkSecurityGroup", 'בשלושה שלבים: קריאה, שינוי מקומי, שמירה.']] });
h('Set-AzNetworkSecurityGroup', { synopsis: 'שומר ב-Azure את השינויים שנעשו באובייקט ה-NSG.', syntax: ['Set-AzNetworkSecurityGroup -NetworkSecurityGroup <PSNetworkSecurityGroup>'], description: 'שולח את כל הגדרת ה-NSG כפי שהיא באובייקט. אם עבר זמן מאז הקריאה, כדאי לקרוא מחדש כדי לא לדרוס שינוי של מישהו אחר.', examples: [['$nsg | Set-AzNetworkSecurityGroup', 'שומר את האובייקט שבמשתנה.']] });
h('Get-AzEffectiveNetworkSecurityGroup', { synopsis: 'מציג את הכללים שבפועל חלים על NIC: מה-subnet ומה-NIC יחד.', syntax: ['Get-AzEffectiveNetworkSecurityGroup -NetworkInterfaceName <string> -ResourceGroupName <string>'], description: 'תעבורה נכנסת עוברת קודם את ה-NSG של ה-subnet ואחר כך את זה של ה-NIC, ושתיהן צריכות להתיר. הפקודה מראה את שתי הרשימות, כולל תגי שירות מורחבים לטווחים. עובדת רק כשהמכונה פועלת.', examples: [['(Get-AzEffectiveNetworkSecurityGroup -NetworkInterfaceName vm-web01-nic -ResourceGroupName RG-APP).EffectiveSecurityRules | Format-Table Name, Direction, Priority, Access, SourceAddressPrefix, DestinationPortRange', 'כל הכללים האפקטיביים בטבלה.']] });
h('Get-AzEffectiveRouteTable', { synopsis: 'מציג את טבלת הניתוב שבפועל חלה על NIC.', syntax: ['Get-AzEffectiveRouteTable -NetworkInterfaceName <string> -ResourceGroupName <string>'], description: 'משלב routes של המערכת, Peering, Gateway ו-UDR. כש-UDR גובר על route מערכת, ה-route הישן מסומן Invalid. ההתאמה הארוכה ביותר מנצחת.', examples: [['Get-AzEffectiveRouteTable -NetworkInterfaceName vm-app01-nic -ResourceGroupName RG-APP | Format-Table Source, State, AddressPrefix, NextHopType, NextHopIpAddress', 'טבלת ניתוב קריאה.']] });
h('Test-AzNetworkWatcherIPFlow', { synopsis: 'בודק אם NSG מתיר או חוסם חבילה מסוימת, ואיזה כלל מכריע.', syntax: ['Test-AzNetworkWatcherIPFlow -Location <string> -TargetVirtualMachineId <string> -Direction <Inbound|Outbound> -Protocol <TCP|UDP> -LocalIPAddress <ip> -LocalPort <port> -RemoteIPAddress <ip> -RemotePort <port>'], description: 'בדיקה מדויקת של NSG בלבד, בלי ניתוב ובלי מה שקורה בתוך המכונה. מחזיר Allow או Deny ואת שם הכלל.', examples: [['$vm = Get-AzVM -ResourceGroupName RG-APP -Name vm-web01\nTest-AzNetworkWatcherIPFlow -Location westeurope -TargetVirtualMachineId $vm.Id -Direction Inbound -Protocol TCP -LocalIPAddress 10.10.1.4 -LocalPort 22 -RemoteIPAddress 198.51.100.24 -RemotePort 50000', 'האם SSH מהמשרד מותר.']] });
h('Test-AzNetworkWatcherConnectivity', { synopsis: 'בודק חיבור TCP ממכונה ליעד, hop אחר hop.', syntax: ['Test-AzNetworkWatcherConnectivity -Location <string> -SourceId <vmId> (-DestinationId <vmId> | -DestinationAddress <ip|fqdn>) -DestinationPort <int>'], description: 'בודק את כל הדרך: DNS, NSG יוצא ונכנס, ניתוב ו-Peering. בתקלה מחזיר Issues עם סוג (NetworkSecurityRule, UserDefinedRoute, DnsResolution) ופרטים. דורש את הרחבת Network Watcher על מכונת המקור.', examples: [['Test-AzNetworkWatcherConnectivity -Location westeurope -SourceId $vm.Id -DestinationAddress 10.20.1.4 -DestinationPort 1433', 'האם המכונה מגיעה ל-SQL בפורט 1433.']] });
h('Get-AzRoleAssignment', { synopsis: 'מחזיר הקצאות תפקידים (RBAC).', syntax: ['Get-AzRoleAssignment [-SignInName <upn>] [-ObjectId <guid>] [-ResourceGroupName <string>] [-Scope <string>] [-ExpandPrincipalGroups]'], description: 'עם -ResourceGroupName או -Scope מחזיר את ההקצאות שחלות שם, כולל מה שעובר בירושה מהמנוי. -ExpandPrincipalGroups מוסיף הקצאות שהמשתמש מקבל דרך קבוצות. עמודת Scope מראה איפה ההקצאה הוגדרה בפועל.', examples: [['Get-AzRoleAssignment -SignInName dana@contosolab.onmicrosoft.com -ExpandPrincipalGroups | Format-Table RoleDefinitionName, Scope, DisplayName', 'כל ההרשאות של דנה, גם דרך קבוצות.'], ['Get-AzRoleAssignment -ResourceGroupName RG-APP | Format-Table DisplayName, RoleDefinitionName, Scope', 'מי מורשה על RG-APP.']] });
h('New-AzRoleAssignment', { synopsis: 'יוצר הקצאת תפקיד.', syntax: ['New-AzRoleAssignment -SignInName <upn> -RoleDefinitionName <string> -Scope <string>', 'New-AzRoleAssignment -ObjectId <guid> -RoleDefinitionName <string> -ResourceGroupName <string>'], description: 'נותנים את התפקיד המצומצם ביותר, ב-Scope הנמוך ביותר שמספיק. בלי -Scope ובלי -ResourceGroupName ההקצאה נוצרת ברמת המנוי כולו.', examples: [['New-AzRoleAssignment -SignInName dana@contosolab.onmicrosoft.com -RoleDefinitionName "Virtual Machine Contributor" -ResourceGroupName RG-APP', 'הרשאת ניהול מכונות על RG אחד בלבד.']] });
h('Get-AzResourceLock', { synopsis: 'מחזיר נעילות (CanNotDelete, ReadOnly).', syntax: ['Get-AzResourceLock [-ResourceGroupName <string>] [-ResourceName <string> -ResourceType <string>] [-AtScope]'], description: 'נעילה חלה על ה-Scope שלה ועל כל מה שמתחתיו, גם על Owner. בלי -AtScope הפקודה מחזירה נעילות ב-Scope, מעליו ומתחתיו.', examples: [['Get-AzResourceLock -ResourceGroupName RG-APP | Format-Table Name, ResourceId, Properties', 'כל הנעילות שקשורות ל-RG-APP.']] });
h('Remove-AzResourceLock', { synopsis: 'מסיר נעילה.', syntax: ['Remove-AzResourceLock -LockName <string> -ResourceGroupName <string> [-Force]', 'Remove-AzResourceLock -LockId <string> [-Force]'], description: 'מסירים נעילה ברמה שבה הוגדרה. אחרי פעולת התחזוקה מחזירים אותה עם New-AzResourceLock.', examples: [['Remove-AzResourceLock -LockName lock-prod -ResourceGroupName RG-APP -Force', 'מסיר את הנעילה מה-RG.']] });
h('Get-AzPolicyAssignment', { synopsis: 'מחזיר שיוכי Azure Policy.', syntax: ['Get-AzPolicyAssignment [-Scope <string>] [-Name <string>]'], description: 'מראה אילו מדיניות חלות על Scope, כולל ירושה. EnforcementMode=Default אוכף, DoNotEnforce רק מדווח.', examples: [['Get-AzPolicyAssignment -Scope /subscriptions/<sub>/resourceGroups/RG-APP | Format-List Name, DisplayName, Scope, EnforcementMode, Parameter', 'מה חל על RG-APP.']] });
h('Start-AzStorageAccountMigration', { synopsis: 'מגיש בקשת conversion שמשנה את יתירות החשבון ומוסיפה או מסירה zone.', syntax: ['Start-AzStorageAccountMigration -AccountName <string> -ResourceGroupName <string> -TargetSku <string> [-Force] [-NoWait] [-AsJob] [-PassThru]'], description: 'מעבר שמוסיף או מסיר zone (למשל LRS ל-ZRS) הוא conversion: Azure מקבל את הבקשה ומתחיל אותה בדרך כלל תוך 72 שעות. שינוי geo בלבד (LRS ל-GRS) נעשה עם Set-AzStorageAccount -SkuName. בלי -Force מוצגת שאלת אישור.', examples: [['Start-AzStorageAccountMigration -AccountName stcontosodata -ResourceGroupName RG-DATA -TargetSku Standard_ZRS -Force', 'מגיש בקשה להמרה ל-ZRS.']] });
h('Get-AzStorageAccountMigration', { synopsis: 'מציג את מצב בקשת ה-conversion של חשבון אחסון.', syntax: ['Get-AzStorageAccountMigration -AccountName <string> -ResourceGroupName <string>'], description: 'DetailMigrationStatus הוא אחד מ-SubmittedForConversion, InProgress, Complete או Failed.', examples: [['Get-AzStorageAccountMigration -AccountName stcontosodata -ResourceGroupName RG-DATA', 'מצב ההמרה.']] });
h('Get-AzStorageAccount', { synopsis: 'מחזיר חשבונות אחסון והגדרות הרשת והאבטחה שלהם.', syntax: ['Get-AzStorageAccount [-ResourceGroupName <string>] [-Name <string>]'], description: 'מאפיינים חשובים: NetworkRuleSet (firewall), PublicNetworkAccess, AllowSharedKeyAccess, MinimumTlsVersion.', examples: [['(Get-AzStorageAccount -ResourceGroupName RG-DATA -Name stcontosodata).NetworkRuleSet', 'ה-firewall של החשבון.']] });
h('Add-AzStorageAccountNetworkRule', { synopsis: 'מוסיף כתובת IP או subnet לרשימת ההיתרים של חשבון אחסון.', syntax: ['Add-AzStorageAccountNetworkRule -ResourceGroupName <string> -Name <string> -IPAddressOrRange <string[]>', 'Add-AzStorageAccountNetworkRule -ResourceGroupName <string> -Name <string> -VirtualNetworkResourceId <subnetId>'], description: 'כלל subnet דורש Service Endpoint מסוג Microsoft.Storage על ה-subnet. כלל IP מקבל רק כתובות ציבוריות.', examples: [['Add-AzStorageAccountNetworkRule -ResourceGroupName RG-DATA -Name stcontosodata -IPAddressOrRange 198.51.100.24', 'מתיר את כתובת המשרד.']] });
h('New-AzStorageContext', { synopsis: 'יוצר הקשר אימות לגישה לנתונים בחשבון אחסון.', syntax: ['New-AzStorageContext -StorageAccountName <string> -UseConnectedAccount', 'New-AzStorageContext -StorageAccountName <string> -SasToken <string>'], description: '-UseConnectedAccount משתמש בזהות שלכם (Entra ID) ודורש תפקיד data. ההקשר עצמו לא בודק כלום; הבדיקה קורית בפקודה שמשתמשת בו.', examples: [['$ctx = New-AzStorageContext -StorageAccountName stcontosodata -UseConnectedAccount\nGet-AzStorageContainer -Context $ctx', 'רשימת containers עם הזהות המחוברת.']] });
h('Get-AzActivityLog', { synopsis: 'מחזיר אירועי ניהול: מי שינה מה, ומה נכשל.', syntax: ['Get-AzActivityLog [-ResourceGroupName <string>] [-ResourceId <string>] [-StartTime <datetime>] [-Status <string>]'], description: 'כל פעולת כתיבה, מחיקה ופעולה (action) נרשמת כאן, כולל כישלונות עם קוד השגיאה ב-Properties.statusMessage. המקום הראשון לשאלה "מה השתנה?".', examples: [["Get-AzActivityLog -ResourceGroupName RG-APP -StartTime (Get-Date).AddHours(-6) | Select-Object EventTimestamp, Caller, OperationName, Status", 'שש השעות האחרונות.'], ["Get-AzActivityLog -ResourceGroupName RG-APP -Status Failed | Format-List EventTimestamp, Caller, OperationName, Properties", 'רק פעולות שנכשלו, עם הודעת השגיאה.']] });
h('Get-AzMetric', { synopsis: 'מחזיר ערכי מדד של משאב לאורך זמן.', syntax: ['Get-AzMetric -ResourceId <string> -MetricName <string[]> [-TimeGrain <timespan>] [-AggregationType <Average|Maximum|Minimum|Total|Count>] [-StartTime <datetime>]'], description: 'הערכים נמצאים במאפיין Data. סוג הצבירה משנה את התמונה: ממוצע מסתיר קפיצות קצרות שהמקסימום מראה.', examples: [["(Get-AzMetric -ResourceId $vm.Id -MetricName 'Percentage CPU' -TimeGrain 00:05:00 -AggregationType Maximum).Data | Format-Table TimeStamp, Maximum", 'שיאי CPU בחלונות של 5 דקות.']] });
h('Invoke-AzOperationalInsightsQuery', { synopsis: 'מריץ שאילתת KQL על Log Analytics Workspace.', syntax: ['Invoke-AzOperationalInsightsQuery -WorkspaceId <customerId> -Query <string>'], description: 'WorkspaceId הוא ה-CustomerId (GUID). התוצאות במאפיין Results.', examples: [["$ws = Get-AzOperationalInsightsWorkspace -ResourceGroupName RG-MON -Name law-contoso\n(Invoke-AzOperationalInsightsQuery -WorkspaceId $ws.CustomerId -Query 'Heartbeat | summarize LastSeen=max(TimeGenerated) by Computer').Results", 'מתי כל מכונה דיווחה לאחרונה.']] });
h('Get-AzRecoveryServicesBackupJob', { synopsis: 'מחזיר עבודות גיבוי ושחזור של Recovery Services vault.', syntax: ['Get-AzRecoveryServicesBackupJob -VaultId <string> [-Status <Failed|Completed|InProgress>]'], description: 'בעבודה שנכשלה, ErrorDetails מכיל את קוד השגיאה וההמלצות.', examples: [["$v = Get-AzRecoveryServicesVault -ResourceGroupName RG-BACKUP -Name rsv-contoso\nGet-AzRecoveryServicesBackupJob -VaultId $v.ID -Status Failed | Select-Object -First 1 -ExpandProperty ErrorDetails", 'סיבת הכישלון האחרון.']] });
h('Get-AzWebApp', { synopsis: 'מחזיר אפליקציות App Service והגדרות שלהן.', syntax: ['Get-AzWebApp [-ResourceGroupName <string>] [-Name <string>]'], description: 'ההגדרות (App settings) נמצאות ב-SiteConfig.AppSettings.', examples: [['(Get-AzWebApp -ResourceGroupName RG-WEB -Name app-orders).SiteConfig.AppSettings', 'כל ה-App settings.']] });
h('Set-AzWebApp', { synopsis: 'מעדכן הגדרות של App Service.', syntax: ['Set-AzWebApp -ResourceGroupName <string> -Name <string> -AppSettings <hashtable>'], description: 'שימו לב: -AppSettings מחליף את כל רשימת ההגדרות. הגדרה שלא נמצאת ב-Hashtable נמחקת. העדכון ממחזר את האפליקציה.', examples: [["$app = Get-AzWebApp -ResourceGroupName RG-WEB -Name app-orders\n$h = @{}; $app.SiteConfig.AppSettings | ForEach-Object { $h[$_.Name] = $_.Value }\n$h['FEATURE_X'] = 'on'\nSet-AzWebApp -ResourceGroupName RG-WEB -Name app-orders -AppSettings $h", 'מוסיפים הגדרה בלי למחוק את הקיימות.']] });
})(typeof window !== 'undefined' ? window : globalThis);
