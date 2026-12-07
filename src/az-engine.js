/* az-engine.js: the Azure lab model behind the AZ-104 track.
   One plain-JSON state object per lab. Every check below is computed from that state:
   NSG rules and effective routes, peering, DNS (including Private DNS and custom DNS servers),
   RBAC with scope inheritance, Policy, locks, storage firewall and auth, VM boot, extensions,
   quota, App Service, metrics, alerts, Log Analytics ingestion and backup jobs.
   A fix changes the state, so every diagnostic run after it shows the change.
   Nothing here talks to real Azure. */
(function (G) {
'use strict';
const AZ = G.AZ = G.AZ || {};
const lc = s => String(s == null ? '' : s).toLowerCase();
AZ.lc = lc;

/* ================= deterministic ids and randomness ================= */
function hash(s) { s = String(s); let h1 = 0xdeadbeef ^ s.length, h2 = 0x41c6ce57 ^ s.length; for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return [h1 >>> 0, h2 >>> 0]; }
function hex(seed, n) { let out = '', i = 0; while (out.length < n) { const [a, b] = hash(seed + '#' + i++); out += a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0'); } return out.slice(0, n); }
function guid(seed) { const h = hex(seed, 32); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[parseInt(h[16], 16) % 4]}${h.slice(17, 20)}-${h.slice(20, 32)}`; }
function rng(seed) { let a = hash(seed)[0]; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
AZ.guid = guid; AZ.hex = hex; AZ.rng = rng;
const clone = o => JSON.parse(JSON.stringify(o));
AZ.clone = clone;

/* ================= address math ================= */
function ipInt(ip) { const p = String(ip).split('.').map(Number); if (p.length !== 4 || p.some(x => isNaN(x) || x < 0 || x > 255)) return NaN; return (((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]) >>> 0; }
function cidr(c) { c = String(c); const i = c.indexOf('/'); const ip = i < 0 ? c : c.slice(0, i); const len = i < 0 ? 32 : +c.slice(i + 1); const mask = len === 0 ? 0 : (0xffffffff << (32 - len)) >>> 0; return { net: (ipInt(ip) & mask) >>> 0, len, mask }; }
function isIp(s) { return /^\d{1,3}(\.\d{1,3}){3}$/.test(String(s)) && !isNaN(ipInt(s)); }
function isCidr(s) { return /^\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?$/.test(String(s)); }
function inCidr(ip, c) { const x = ipInt(ip); if (isNaN(x) || !isCidr(c)) return false; const r = cidr(c); return ((x & r.mask) >>> 0) === r.net; }
function isPrivateIp(ip) { return ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10'].some(c => inCidr(ip, c)); }
AZ.ip = { ipInt, cidr, inCidr, isIp, isCidr, isPrivateIp };

/* Service tag ranges. Simulated values: they only need to be consistent inside the lab. */
const TAGS = {
  AzureLoadBalancer: ['168.63.129.16/32'],
  Storage: ['20.60.0.0/16', '20.150.0.0/16', '52.239.0.0/16'],
  'Storage.WestEurope': ['20.60.0.0/16'],
  'Storage.NorthEurope': ['20.150.0.0/16'],
  AzureMonitor: ['20.50.65.0/24'],
  AzureBackup: ['51.104.24.0/24'],
  AzureActiveDirectory: ['20.190.128.0/18'],
  AzureKeyVault: ['52.236.189.0/24'],
  AppService: ['20.105.224.0/20'],
  Sql: ['13.69.112.0/24'],
  GatewayManager: ['51.105.75.0/24'],
  AzureCloud: ['20.0.0.0/8', '40.64.0.0/10', '51.0.0.0/8', '52.0.0.0/8', '13.64.0.0/11'],
};
AZ.TAGS = TAGS;
function tagRanges(tag) { const t = Object.keys(TAGS).find(k => lc(k) === lc(tag)); return t ? TAGS[t] : null; }

/* ================= role definitions ================= */
const RD = (id, name, description, actions, notActions, dataActions, notDataActions, custom) => ({ id, name, description, actions, notActions: notActions || [], dataActions: dataActions || [], notDataActions: notDataActions || [], type: custom ? 'CustomRole' : 'BuiltInRole' });
function builtinRoles() {
  const roles = [
    RD('8e3af657-a8ff-443c-a75c-2fe8c4bcb635', 'Owner', 'Grants full access to manage all resources, including the ability to assign roles in Azure RBAC.', ['*']),
    RD('b24988ac-6180-42a0-ab88-20f7382dd24c', 'Contributor', 'Grants full access to manage all resources, but does not allow you to assign roles in Azure RBAC, manage assignments in Azure Blueprints, or share image galleries.', ['*'], ['Microsoft.Authorization/*/Delete', 'Microsoft.Authorization/*/Write', 'Microsoft.Authorization/elevateAccess/Action', 'Microsoft.Blueprint/blueprintAssignments/write', 'Microsoft.Blueprint/blueprintAssignments/delete', 'Microsoft.Compute/galleries/share/action']),
    RD('acdd72a7-3385-48ef-bd42-f606fba81ae7', 'Reader', 'View all resources, but does not allow you to make any changes.', ['*/read']),
    RD('18d7d88d-d35e-4fb5-a5c3-7773c20a72d9', 'User Access Administrator', 'Lets you manage user access to Azure resources.', ['*/read', 'Microsoft.Authorization/*', 'Microsoft.Support/*']),
    RD('9980e02c-c2be-4d73-94e8-173b1dc7cf3c', 'Virtual Machine Contributor', 'Create and manage virtual machines, manage disks, install and run software, reset password of the root user of the virtual machine using VM extensions, and manage local user accounts using VM extensions. This role does not grant you management access to the virtual network or storage account the virtual machines are connected to.', ['Microsoft.Authorization/*/read', 'Microsoft.Compute/availabilitySets/*', 'Microsoft.Compute/locations/*', 'Microsoft.Compute/virtualMachines/*', 'Microsoft.Compute/virtualMachineScaleSets/*', 'Microsoft.Compute/disks/write', 'Microsoft.Compute/disks/read', 'Microsoft.Compute/disks/delete', 'Microsoft.Insights/alertRules/*', 'Microsoft.Network/loadBalancers/backendAddressPools/join/action', 'Microsoft.Network/loadBalancers/read', 'Microsoft.Network/networkInterfaces/*', 'Microsoft.Network/networkSecurityGroups/join/action', 'Microsoft.Network/networkSecurityGroups/read', 'Microsoft.Network/publicIPAddresses/join/action', 'Microsoft.Network/publicIPAddresses/read', 'Microsoft.Network/virtualNetworks/read', 'Microsoft.Network/virtualNetworks/subnets/join/action', 'Microsoft.ResourceHealth/availabilityStatuses/read', 'Microsoft.Resources/deployments/*', 'Microsoft.Resources/subscriptions/resourceGroups/read', 'Microsoft.Storage/storageAccounts/listKeys/action', 'Microsoft.Storage/storageAccounts/read', 'Microsoft.Support/*']),
    RD('4d97b98b-1d4f-4787-a291-c67834d212e7', 'Network Contributor', 'Lets you manage networks, but not access to them.', ['Microsoft.Authorization/*/read', 'Microsoft.Insights/alertRules/*', 'Microsoft.Network/*', 'Microsoft.ResourceHealth/availabilityStatuses/read', 'Microsoft.Resources/deployments/*', 'Microsoft.Resources/subscriptions/resourceGroups/read', 'Microsoft.Support/*']),
    RD('17d1049b-9a84-46fb-8f53-869881c3d3ab', 'Storage Account Contributor', 'Permits management of storage accounts. Provides access to the account key, which can be used to access data via Shared Key authorization.', ['Microsoft.Authorization/*/read', 'Microsoft.Insights/alertRules/*', 'Microsoft.Network/virtualNetworks/subnets/joinViaServiceEndpoint/action', 'Microsoft.ResourceHealth/availabilityStatuses/read', 'Microsoft.Resources/deployments/*', 'Microsoft.Resources/subscriptions/resourceGroups/read', 'Microsoft.Storage/storageAccounts/*', 'Microsoft.Support/*']),
    RD('2a2b9908-6ea1-4ae2-8e65-a410df84e7d1', 'Storage Blob Data Reader', 'Read and list Azure Storage containers and blobs.', ['Microsoft.Storage/storageAccounts/blobServices/containers/read', 'Microsoft.Storage/storageAccounts/blobServices/generateUserDelegationKey/action'], [], ['Microsoft.Storage/storageAccounts/blobServices/containers/blobs/read']),
    RD('ba92f5b4-2d11-453d-a403-e96b0029c9fe', 'Storage Blob Data Contributor', 'Read, write, and delete Azure Storage containers and blobs.', ['Microsoft.Storage/storageAccounts/blobServices/containers/delete', 'Microsoft.Storage/storageAccounts/blobServices/containers/read', 'Microsoft.Storage/storageAccounts/blobServices/containers/write', 'Microsoft.Storage/storageAccounts/blobServices/generateUserDelegationKey/action'], [], ['Microsoft.Storage/storageAccounts/blobServices/containers/blobs/delete', 'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/read', 'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/write', 'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/move/action', 'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/add/action']),
    RD('b7e6dc6d-f1e8-4753-8033-0f276bb0955b', 'Storage Blob Data Owner', 'Provides full access to Azure Storage blob containers and data, including assigning POSIX access control.', ['Microsoft.Storage/storageAccounts/blobServices/containers/*', 'Microsoft.Storage/storageAccounts/blobServices/generateUserDelegationKey/action'], [], ['Microsoft.Storage/storageAccounts/blobServices/containers/blobs/*']),
    RD('0c867c2a-1d8c-454a-a3db-ab2ea1bdc8bb', 'Storage File Data SMB Share Contributor', 'Allows for read, write, and delete access on files/directories in Azure file shares.', [], [], ['Microsoft.Storage/storageAccounts/fileServices/fileshares/files/read', 'Microsoft.Storage/storageAccounts/fileServices/fileshares/files/write', 'Microsoft.Storage/storageAccounts/fileServices/fileshares/files/delete']),
    RD('de139f84-1756-47ae-9be6-808fbbe84772', 'Website Contributor', 'Lets you manage websites (not web plans), but not access to them.', ['Microsoft.Authorization/*/read', 'Microsoft.Insights/alertRules/*', 'Microsoft.Insights/components/*', 'Microsoft.ResourceHealth/availabilityStatuses/read', 'Microsoft.Resources/deployments/*', 'Microsoft.Resources/subscriptions/resourceGroups/read', 'Microsoft.Support/*', 'Microsoft.Web/certificates/*', 'Microsoft.Web/serverFarms/join/action', 'Microsoft.Web/serverFarms/read', 'Microsoft.Web/sites/*']),
    RD('4633458b-17de-408a-b874-0445c86b69e6', 'Key Vault Secrets User', 'Read secret contents. Only works for key vaults that use the \'Azure role-based access control\' permission model.', [], [], ['Microsoft.KeyVault/vaults/secrets/getSecret/action', 'Microsoft.KeyVault/vaults/secrets/readMetadata/action']),
    RD('00482a5a-887f-4fb3-b363-3b7fe8e74483', 'Key Vault Administrator', 'Perform all data plane operations on a key vault and all objects in it, including certificates, keys, and secrets.', ['Microsoft.Authorization/*/read', 'Microsoft.Insights/alertRules/*', 'Microsoft.Resources/deployments/*', 'Microsoft.Resources/subscriptions/resourceGroups/read', 'Microsoft.Support/*', 'Microsoft.KeyVault/checkNameAvailability/read', 'Microsoft.KeyVault/deletedVaults/read', 'Microsoft.KeyVault/locations/*/read', 'Microsoft.KeyVault/vaults/*/read', 'Microsoft.KeyVault/operations/read'], [], ['Microsoft.KeyVault/vaults/*']),
    RD('749f88d5-cbae-40b8-bcfc-e573ddc772fa', 'Monitoring Contributor', 'Can read all monitoring data and update monitoring settings.', ['*/read', 'Microsoft.AlertsManagement/*', 'Microsoft.Insights/actionGroups/*', 'Microsoft.Insights/metricAlerts/*', 'Microsoft.Insights/diagnosticSettings/*', 'Microsoft.Insights/dataCollectionRules/*', 'Microsoft.Insights/dataCollectionRuleAssociations/*', 'Microsoft.Support/*']),
    RD('43d0d8ad-25c7-4714-9337-8ba259a9fe05', 'Monitoring Reader', 'Can read all monitoring data (metrics, logs, etc.).', ['*/read', 'Microsoft.OperationalInsights/workspaces/search/action', 'Microsoft.Support/*']),
    RD('5e467623-bb1f-42f4-a55d-6e525e11384b', 'Backup Contributor', 'Lets you manage backup service, but can\'t create vaults and give access to others.', ['Microsoft.Authorization/*/read', 'Microsoft.RecoveryServices/Vaults/backupFabrics/*', 'Microsoft.RecoveryServices/Vaults/backupJobs/*', 'Microsoft.RecoveryServices/Vaults/backupPolicies/*', 'Microsoft.RecoveryServices/Vaults/read', 'Microsoft.Resources/subscriptions/resourceGroups/read', 'Microsoft.Support/*']),
    RD('92aaf0da-9dab-42b6-94a3-d43ce8d16293', 'Log Analytics Contributor', 'Can read all monitoring data and edit monitoring settings, including configuring Azure diagnostics on all Azure resources.', ['*/read', 'Microsoft.ClassicCompute/virtualMachines/extensions/*', 'Microsoft.Compute/virtualMachines/extensions/*', 'Microsoft.Insights/alertRules/*', 'Microsoft.Insights/diagnosticSettings/*', 'Microsoft.OperationalInsights/*', 'Microsoft.Resources/deployments/*', 'Microsoft.Support/*']),
  ];
  const out = {}; roles.forEach(r => { out[r.name] = r; }); return out;
}

/* ================= VM sizes and quota families ================= */
const SIZES = {
  Standard_B1s: { vcpu: 1, mem: 1, family: 'standardBSFamily', familyName: 'Standard BS Family vCPUs', baseline: 10, burst: true },
  Standard_B2s: { vcpu: 2, mem: 4, family: 'standardBSFamily', familyName: 'Standard BS Family vCPUs', baseline: 40, burst: true },
  Standard_B2ms: { vcpu: 2, mem: 8, family: 'standardBSFamily', familyName: 'Standard BS Family vCPUs', baseline: 60, burst: true },
  Standard_B4ms: { vcpu: 4, mem: 16, family: 'standardBSFamily', familyName: 'Standard BS Family vCPUs', baseline: 90, burst: true },
  Standard_D2s_v5: { vcpu: 2, mem: 8, family: 'standardDSv5Family', familyName: 'Standard DSv5 Family vCPUs' },
  Standard_D4s_v5: { vcpu: 4, mem: 16, family: 'standardDSv5Family', familyName: 'Standard DSv5 Family vCPUs' },
  Standard_D8s_v5: { vcpu: 8, mem: 32, family: 'standardDSv5Family', familyName: 'Standard DSv5 Family vCPUs' },
  Standard_D2as_v5: { vcpu: 2, mem: 8, family: 'standardDASv5Family', familyName: 'Standard DASv5 Family vCPUs' },
  Standard_D4as_v5: { vcpu: 4, mem: 16, family: 'standardDASv5Family', familyName: 'Standard DASv5 Family vCPUs' },
  Standard_E4s_v5: { vcpu: 4, mem: 32, family: 'standardESv5Family', familyName: 'Standard ESv5 Family vCPUs' },
  Standard_F4s_v2: { vcpu: 4, mem: 8, family: 'standardFSv2Family', familyName: 'Standard FSv2 Family vCPUs' },
};
AZ.SIZES = SIZES;
const BURST_CREDITS = { Standard_B1s: [30, 144], Standard_B2s: [60, 576], Standard_B2ms: [60, 864], Standard_B4ms: [120, 1296] };
function sizeOf(name) { const k = Object.keys(SIZES).find(s => lc(s) === lc(name)); return k ? Object.assign({ name: k }, SIZES[k]) : null; }
AZ.sizeOf = sizeOf;

/* ================= resource types ================= */
const T = AZ.T = {
  vm: 'Microsoft.Compute/virtualMachines', disk: 'Microsoft.Compute/disks', nic: 'Microsoft.Network/networkInterfaces',
  nsg: 'Microsoft.Network/networkSecurityGroups', vnet: 'Microsoft.Network/virtualNetworks', pip: 'Microsoft.Network/publicIPAddresses',
  rt: 'Microsoft.Network/routeTables', lb: 'Microsoft.Network/loadBalancers', pe: 'Microsoft.Network/privateEndpoints',
  pdns: 'Microsoft.Network/privateDnsZones', nw: 'Microsoft.Network/networkWatchers', vgw: 'Microsoft.Network/virtualNetworkGateways',
  bastion: 'Microsoft.Network/bastionHosts', sa: 'Microsoft.Storage/storageAccounts', plan: 'Microsoft.Web/serverfarms', app: 'Microsoft.Web/sites',
  kv: 'Microsoft.KeyVault/vaults', law: 'Microsoft.OperationalInsights/workspaces', dcr: 'Microsoft.Insights/dataCollectionRules',
  alert: 'Microsoft.Insights/metricAlerts', ag: 'Microsoft.Insights/actionGroups', rsv: 'Microsoft.RecoveryServices/vaults',
  uai: 'Microsoft.ManagedIdentity/userAssignedIdentities',
};

/* ================= state ================= */
AZ.newState = function (opts) {
  opts = opts || {};
  const subId = guid('contoso-lab-subscription'), tenantId = guid('contoso-lab-tenant');
  const now = opts.now || Date.now();
  const st = {
    v: 1, seed: opts.seed || 'lab',
    tenant: { id: tenantId, domain: 'contosolab.onmicrosoft.com', name: 'Contoso Lab' },
    sub: { id: subId, name: 'Contoso-Prod', state: 'Enabled' },
    location: opts.location || 'westeurope',
    start: now, clock: now,
    me: null, principals: {}, roleDefs: builtinRoles(), ra: [], rgs: {}, policies: [], exemptions: [], locks: [],
    res: {}, activity: [], usage: {}, deployments: [], storageReq: [], kvReq: [],
    ext: { cloudShellIp: '20.71.38.140', natIp: {}, hosts: {}, people: {} },
    onprem: null, log: [],
  };
  Object.defineProperty(st, '_hooks', { value: {}, enumerable: false, writable: true });
  const me = AZ.addUser(st, 'shimi', 'Shimi Gavriel', { jobTitle: 'Azure Administrator' });
  st.me = me.id;
  AZ.assign(st, me.id, 'Owner', AZ.subScope(st), { createdOn: now - 400 * 864e5 });
  st.usage[st.location] = {};
  return st;
};
AZ.subScope = st => '/subscriptions/' + st.sub.id;
AZ.rgScope = (st, rg) => `/subscriptions/${st.sub.id}/resourceGroups/${rg}`;
AZ.iso = t => new Date(t).toISOString().replace(/\.\d{3}Z$/, '.' + String(new Date(t).getUTCMilliseconds()).padStart(3, '0') + '0000+00:00');
AZ.isoZ = t => new Date(t).toISOString();
AZ.tick = (st, minutes) => { st.clock += (minutes || 1) * 60000; };
AZ.jts = t => { const d = new Date(t); return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, ' ')} ${d.toISOString().slice(11, 19)}`; };

/* ================= principals ================= */
AZ.addUser = function (st, alias, displayName, o) {
  o = o || {};
  const id = guid('user:' + alias);
  const p = { id, type: 'User', alias, upn: o.upn || `${alias}@${st.tenant.domain}`, displayName, mail: o.mail || `${alias}@contoso.co.il`, jobTitle: o.jobTitle || null, department: o.department || null, userType: o.guest ? 'Guest' : 'Member' };
  st.principals[id] = p; return p;
};
AZ.addGroup = function (st, name, members, o) {
  o = o || {};
  const id = guid('group:' + name);
  const g = { id, type: 'Group', displayName: name, mailNickname: name.replace(/[^A-Za-z0-9]/g, ''), members: [], description: o.description || null, securityEnabled: true };
  st.principals[id] = g;
  (members || []).forEach(m => { const p = AZ.principal(st, m); if (p) g.members.push(p.id); });
  return g;
};
AZ.addSP = function (st, name, o) {
  o = o || {};
  const id = guid('sp:' + (o.seed || name));
  const sp = { id, type: 'ServicePrincipal', displayName: name, appId: guid('app:' + (o.seed || name)), servicePrincipalType: o.mi ? 'ManagedIdentity' : 'Application', alternativeNames: o.resourceId ? ['isExplicit=' + (o.explicit ? 'True' : 'False'), o.resourceId] : [] };
  st.principals[id] = sp; return sp;
};
AZ.principal = function (st, ref) {
  if (!ref) return null;
  if (typeof ref === 'object' && ref.id) return st.principals[ref.id] || null;
  const r = lc(ref);
  return st.principals[ref] || Object.values(st.principals).find(p => lc(p.id) === r || lc(p.upn) === r || lc(p.alias) === r || lc(p.displayName) === r || lc(p.appId) === r || (p.mail && lc(p.mail) === r)) || null;
};
AZ.groupsOf = function (st, pid) {
  const out = new Set(); const walk = id => { for (const g of Object.values(st.principals)) if (g.type === 'Group' && g.members.includes(id) && !out.has(g.id)) { out.add(g.id); walk(g.id); } };
  walk(pid); return [...out];
};
AZ.pName = function (st, pid) { const p = st.principals[pid]; if (!p) return pid; return p.type === 'User' ? p.upn : p.displayName; };

/* ================= scopes, RBAC ================= */
function normScope(s) { return lc(String(s || '').replace(/\/+$/, '')); }
function scopeCovers(parent, child) { const p = normScope(parent), c = normScope(child); return p === '' || p === '/' || c === p || c.startsWith(p + '/'); }
AZ.scopeCovers = scopeCovers;
function wild(pattern, action) { const re = new RegExp('^' + String(pattern).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i'); return re.test(action); }
AZ.wild = wild;
AZ.assign = function (st, principalRef, roleName, scope, o) {
  o = o || {};
  const p = AZ.principal(st, principalRef); if (!p) throw new Error('no principal ' + principalRef);
  const rd = st.roleDefs[roleName]; if (!rd) throw new Error('no role ' + roleName);
  const name = guid('ra:' + p.id + ':' + roleName + ':' + lc(scope) + ':' + (o.salt || ''));
  const a = { id: `${scope.replace(/\/+$/, '')}/providers/Microsoft.Authorization/roleAssignments/${name}`, name, principalId: p.id, principalType: p.type, roleDefinitionName: rd.name, roleDefinitionId: `/subscriptions/${st.sub.id}/providers/Microsoft.Authorization/roleDefinitions/${rd.id}`, scope: scope.replace(/\/+$/, ''), createdOn: o.createdOn || st.clock, createdBy: o.createdBy || st.me || null, description: o.description || null };
  if (st.ra.some(x => x.principalId === a.principalId && x.roleDefinitionName === a.roleDefinitionName && normScope(x.scope) === normScope(a.scope))) return { exists: true, assignment: st.ra.find(x => x.principalId === a.principalId && x.roleDefinitionName === a.roleDefinitionName && normScope(x.scope) === normScope(a.scope)) };
  st.ra.push(a); return a;
};
AZ.addRole = function (st, name, o) {
  const rd = { id: guid('role:' + name), name, description: o.description || '', actions: o.actions || [], notActions: o.notActions || [], dataActions: o.dataActions || [], notDataActions: o.notDataActions || [], type: 'CustomRole', assignableScopes: o.scopes || [AZ.subScope(st)] };
  st.roleDefs[name] = rd; return rd;
};
AZ.roleUpdate = function (st, rd, patch, o) {
  return AZ.mutate(st, Object.assign({ op: 'role.update', target: '/subscriptions/' + st.sub.id + '/providers/Microsoft.Authorization/roleDefinitions/' + rd.id, armOp: 'Microsoft.Authorization/roleDefinitions/write', opName: 'Create or update custom role definition', rbac: { action: 'Microsoft.Authorization/roleDefinitions/write', scope: AZ.subScope(st) }, detail: patch }, o), () => {
    if (rd.type !== 'CustomRole') throw E('RoleDefinitionNotCustom', `The role definition '${rd.name}' is a built-in role and cannot be modified.`);
    ['actions', 'notActions', 'dataActions', 'notDataActions'].forEach(k => { if (patch[k]) rd[k] = patch[k].slice(); });
    if (patch.description != null) rd.description = patch.description;
    return {};
  });
};
AZ.rbac = function (st, pid, action, scope, data) {
  const ids = [pid].concat(AZ.groupsOf(st, pid));
  for (const a of st.ra) {
    if (!ids.includes(a.principalId) || !scopeCovers(a.scope, scope)) continue;
    const rd = st.roleDefs[a.roleDefinitionName]; if (!rd) continue;
    const acts = data ? rd.dataActions : rd.actions, nots = data ? rd.notDataActions : rd.notActions;
    if (acts.some(x => wild(x, action)) && !nots.some(x => wild(x, action))) return { allowed: true, via: a };
  }
  return { allowed: false };
};
AZ.assignmentsFor = function (st, pid, o) {
  o = o || {};
  const ids = o.includeGroups === false ? [pid] : [pid].concat(AZ.groupsOf(st, pid));
  return st.ra.filter(a => ids.includes(a.principalId));
};

/* ================= policy ================= */
const POLICY_DEFS = {
  allowedLocations: { id: '/providers/Microsoft.Authorization/policyDefinitions/e56962a6-4747-49cd-b67b-bf8b01975c4c', name: 'Allowed locations' },
  requireTag: { id: '/providers/Microsoft.Authorization/policyDefinitions/871b6d14-10aa-478d-b590-94f262ecfa99', name: 'Require a tag on resources' },
  allowedVmSkus: { id: '/providers/Microsoft.Authorization/policyDefinitions/cccc23c7-8427-4f53-ad12-b6a63eb452b3', name: 'Allowed virtual machine size SKUs' },
  denyPublicIp: { id: '/subscriptions/{sub}/providers/Microsoft.Authorization/policyDefinitions/deny-public-ip', name: 'Deny public IP addresses (custom)' },
};
AZ.POLICY_DEFS = POLICY_DEFS;
AZ.addPolicy = function (st, o) {
  const def = POLICY_DEFS[o.kind];
  const p = { name: o.name, displayName: o.displayName || def.name, description: o.description || null, scope: o.scope, kind: o.kind, params: o.params || {}, effect: o.effect || 'Deny', enforcementMode: o.enforcementMode || 'Default', notScopes: o.notScopes || [], policyDefinitionId: def.id.replace('{sub}', st.sub.id), definitionName: def.name, createdOn: o.createdOn || st.clock - 30 * 864e5 };
  p.id = `${o.scope}/providers/Microsoft.Authorization/policyAssignments/${o.name}`;
  st.policies.push(p); return p;
};
AZ.policyCheck = function (st, req) {
  for (const a of st.policies) {
    if (!scopeCovers(a.scope, req.id) || a.enforcementMode === 'DoNotEnforce') continue;
    if ((a.notScopes || []).some(ns => scopeCovers(ns, req.id))) continue;
    if (st.exemptions.some(e => lc(e.policyAssignmentId) === lc(a.id) && scopeCovers(e.scope, req.id))) continue;
    let bad = false;
    if (a.kind === 'allowedLocations') bad = !!req.location && lc(req.location) !== 'global' && !(a.params.listOfAllowedLocations || []).map(lc).includes(lc(req.location));
    else if (a.kind === 'requireTag') bad = !(req.tags && Object.keys(req.tags).some(k => lc(k) === lc(a.params.tagName)));
    else if (a.kind === 'allowedVmSkus') bad = lc(req.type) === lc(T.vm) && !(a.params.listOfAllowedSKUs || []).map(lc).includes(lc(req.vmSize));
    else if (a.kind === 'denyPublicIp') bad = lc(req.type) === lc(T.pip);
    if (bad && a.effect === 'Deny') return { ok: false, assignment: a };
  }
  return { ok: true };
};
AZ.policyError = function (st, req, a) {
  const ident = JSON.stringify([{ policyAssignment: { name: a.displayName, id: a.id }, policyDefinition: { name: a.definitionName, id: a.policyDefinitionId } }]);
  return { code: 'RequestDisallowedByPolicy', message: `Resource '${req.name}' was disallowed by policy. Policy identifiers: '${ident}'.`, target: req.name, policyAssignment: a };
};

/* ================= locks ================= */
AZ.addLock = function (st, name, level, scope, notes, o) {
  const l = { name, level, scope: scope.replace(/\/+$/, ''), notes: notes || null, createdOn: (o && o.createdOn) || st.clock, createdBy: (o && o.createdBy) || null };
  l.id = `${l.scope}/providers/Microsoft.Authorization/locks/${name}`;
  st.locks.push(l); return l;
};
AZ.lockCheck = function (st, target, op) {
  for (const l of st.locks) {
    if (!scopeCovers(l.scope, target)) continue;
    if (l.level === 'ReadOnly' || (l.level === 'CanNotDelete' && op === 'delete')) {
      return { lock: l, code: 'ScopeLocked', message: `The scope '${target}' cannot perform ${op === 'delete' ? 'delete' : 'write'} operation because following scope(s) are locked: '${l.scope}'. Please remove the lock and try again.` };
    }
  }
  return null;
};

/* ================= resources ================= */
AZ.ensureRg = function (st, rg, location, tags) { const k = lc(rg); if (!st.rgs[k]) st.rgs[k] = { name: rg, location: location || st.location, tags: tags || {}, id: AZ.rgScope(st, rg) }; return st.rgs[k]; };
AZ.rg = (st, name) => st.rgs[lc(name)] || null;
AZ.put = function (st, type, rg, name, body) {
  AZ.ensureRg(st, rg);
  const id = `/subscriptions/${st.sub.id}/resourceGroups/${rg}/providers/${type}/${name}`;
  const r = Object.assign({ id, name, type, resourceGroup: rg, location: st.location, tags: {}, createdOn: st.clock - 120 * 864e5 }, body || {});
  r.id = id; st.res[lc(id)] = r; return r;
};
AZ.get = (st, id) => (id ? st.res[lc(String(id).replace(/\/+$/, ''))] || null : null);
AZ.all = (st, type, rg) => Object.values(st.res).filter(r => lc(r.type) === lc(type) && (!rg || lc(r.resourceGroup) === lc(rg)));
AZ.find = (st, type, name, rg) => AZ.all(st, type, rg).find(r => lc(r.name) === lc(name)) || null;
AZ.parseId = function (id) {
  const parts = String(id || '').split('/').filter(Boolean); const o = {};
  for (let i = 0; i < parts.length - 1; i += 2) { const k = lc(parts[i]); if (k === 'subscriptions') o.sub = parts[i + 1]; else if (k === 'resourcegroups') o.rg = parts[i + 1]; else if (k === 'providers') { o.provider = parts[i + 1]; o.type = parts[i + 2]; o.name = parts[i + 3]; o.rest = parts.slice(i + 4); break; } }
  return o;
};
AZ.short = id => String(id || '').split('/').pop();

/* subnets live inside their VNet */
AZ.subnet = function (st, subnetId) {
  const m = /^(.*\/virtualNetworks\/[^/]+)\/subnets\/([^/]+)$/i.exec(String(subnetId || ''));
  if (!m) return null; const vnet = AZ.get(st, m[1]); if (!vnet) return null;
  const subnet = vnet.subnets.find(s => lc(s.name) === lc(m[2])); return subnet ? { vnet, subnet, id: vnet.id + '/subnets/' + subnet.name } : null;
};
AZ.subnetId = (vnet, name) => vnet.id + '/subnets/' + name;

/* ---------- builders used by lab definitions ---------- */
AZ.mkVnet = function (st, rg, name, prefixes, subnets, o) {
  o = o || {};
  const v = AZ.put(st, T.vnet, rg, name, { location: o.location || st.location, addressSpace: { addressPrefixes: [].concat(prefixes) }, dhcpOptions: { dnsServers: o.dnsServers || [] }, subnets: [], virtualNetworkPeerings: [], tags: o.tags || {} });
  (subnets || []).forEach(s => v.subnets.push({ name: s.name, addressPrefix: s.prefix, networkSecurityGroup: s.nsg ? { id: s.nsg.id || s.nsg } : null, routeTable: s.rt ? { id: s.rt.id || s.rt } : null, serviceEndpoints: (s.se || []).map(x => ({ service: x, locations: [v.location], provisioningState: 'Succeeded' })), privateEndpointNetworkPolicies: 'Disabled', delegations: s.delegations || [] }));
  return v;
};
AZ.mkNsg = function (st, rg, name, rules, o) {
  o = o || {};
  const n = AZ.put(st, T.nsg, rg, name, { location: o.location || st.location, securityRules: [], tags: o.tags || {} });
  (rules || []).forEach(r => n.securityRules.push(AZ.rule(r)));
  return n;
};
/* rule(name, priority, dir, access, proto, src, dstPorts, dst) or an object */
AZ.rule = function (r) {
  if (Array.isArray(r)) { const [name, priority, direction, access, protocol, src, ports, dst, description] = r; r = { name, priority, direction, access, protocol, src, ports, dst, description }; }
  const src = [].concat(r.src == null ? '*' : r.src), dst = [].concat(r.dst == null ? '*' : r.dst), ports = [].concat(r.ports == null ? '*' : r.ports).map(String);
  return {
    name: r.name, priority: r.priority, direction: r.direction || 'Inbound', access: r.access || 'Allow', protocol: r.protocol || 'Tcp',
    sourceAddressPrefix: src.length === 1 ? src[0] : null, sourceAddressPrefixes: src.length > 1 ? src : [],
    sourcePortRange: '*', sourcePortRanges: [],
    destinationAddressPrefix: dst.length === 1 ? dst[0] : null, destinationAddressPrefixes: dst.length > 1 ? dst : [],
    destinationPortRange: ports.length === 1 ? ports[0] : null, destinationPortRanges: ports.length > 1 ? ports : [],
    description: r.description || null, provisioningState: 'Succeeded',
  };
};
AZ.defaultRules = function () {
  const d = (name, priority, direction, access, src, dst, description) => Object.assign(AZ.rule({ name, priority, direction, access, protocol: '*', src, dst, ports: '*' }), { description });
  return [
    d('AllowVnetInBound', 65000, 'Inbound', 'Allow', 'VirtualNetwork', 'VirtualNetwork', 'Allow inbound traffic from all VMs in VNET'),
    d('AllowAzureLoadBalancerInBound', 65001, 'Inbound', 'Allow', 'AzureLoadBalancer', '*', 'Allow inbound traffic from azure load balancer'),
    d('DenyAllInBound', 65500, 'Inbound', 'Deny', '*', '*', 'Deny all inbound traffic'),
    d('AllowVnetOutBound', 65000, 'Outbound', 'Allow', 'VirtualNetwork', 'VirtualNetwork', 'Allow outbound traffic from all VMs to all VMs in VNET'),
    d('AllowInternetOutBound', 65001, 'Outbound', 'Allow', '*', 'Internet', 'Allow outbound traffic from all VMs to Internet'),
    d('DenyAllOutBound', 65500, 'Outbound', 'Deny', '*', '*', 'Deny all outbound traffic'),
  ];
};
AZ.mkRouteTable = function (st, rg, name, routes, o) {
  o = o || {};
  return AZ.put(st, T.rt, rg, name, { location: o.location || st.location, routes: (routes || []).map(r => ({ name: r.name, addressPrefix: r.prefix, nextHopType: r.type, nextHopIpAddress: r.ip || null, provisioningState: 'Succeeded' })), disableBgpRoutePropagation: !!o.disableBgp, tags: o.tags || {} });
};
AZ.mkPip = function (st, rg, name, ip, o) { o = o || {}; return AZ.put(st, T.pip, rg, name, { location: o.location || st.location, ipAddress: ip, publicIPAllocationMethod: 'Static', publicIPAddressVersion: 'IPv4', sku: { name: 'Standard', tier: 'Regional' }, zones: o.zones || null, ipConfiguration: null, idleTimeoutInMinutes: 4, dnsSettings: o.dns ? { domainNameLabel: o.dns, fqdn: `${o.dns}.${st.location}.cloudapp.azure.com` } : null, tags: o.tags || {} }); };
AZ.mkNic = function (st, rg, name, subnetId, ip, o) {
  o = o || {};
  const nic = AZ.put(st, T.nic, rg, name, { location: o.location || st.location, ipConfigurations: [{ name: 'ipconfig1', privateIPAddress: ip, privateIPAllocationMethod: o.staticIp ? 'Static' : 'Dynamic', privateIPAddressVersion: 'IPv4', subnet: { id: subnetId }, publicIPAddress: o.pip ? { id: o.pip.id } : null, primary: true, loadBalancerBackendAddressPools: [], applicationSecurityGroups: [] }], networkSecurityGroup: o.nsg ? { id: o.nsg.id || o.nsg } : null, virtualMachine: null, enableIPForwarding: !!o.ipForwarding, enableAcceleratedNetworking: false, dnsSettings: { dnsServers: o.dnsServers || [] }, macAddress: hex('mac:' + name, 12).toUpperCase().replace(/(..)(?!$)/g, '$1-'), tags: o.tags || {} });
  if (o.pip) o.pip.ipConfiguration = { id: nic.id + '/ipConfigurations/ipconfig1' };
  return nic;
};
AZ.mkVm = function (st, rg, name, o) {
  o = o || {};
  const size = o.size || 'Standard_B2s', loc = o.location || st.location;
  let pip = null;
  if (o.pip) pip = AZ.mkPip(st, rg, o.pipName || name + '-pip', o.pip, { location: loc });
  const nic = AZ.mkNic(st, rg, o.nicName || name + '-nic', o.subnet, o.ip, { pip, nsg: o.nicNsg, location: loc, ipForwarding: o.ipForwarding, dnsServers: o.dnsServers });
  const osType = o.os || 'Linux';
  const disk = AZ.put(st, T.disk, rg, `${name}_OsDisk_1_${hex('disk:' + name, 32)}`, { location: loc, diskSizeGB: osType === 'Linux' ? 30 : 127, sku: { name: 'Premium_LRS', tier: 'Premium' }, diskState: 'Attached', osType, zones: o.zone ? [String(o.zone)] : null });
  const vm = AZ.put(st, T.vm, rg, name, {
    location: loc, zones: o.zone ? [String(o.zone)] : null, tags: o.tags || {},
    hardwareProfile: { vmSize: size },
    storageProfile: { imageReference: o.image || (osType === 'Linux' ? { publisher: 'Canonical', offer: '0001-com-ubuntu-server-jammy', sku: '22_04-lts-gen2', version: 'latest' } : { publisher: 'MicrosoftWindowsServer', offer: 'WindowsServer', sku: '2022-datacenter-azure-edition', version: 'latest' }), osDisk: { name: disk.name, osType, caching: 'ReadWrite', createOption: 'FromImage', diskSizeGB: disk.diskSizeGB, managedDisk: { id: disk.id, storageAccountType: 'Premium_LRS' } }, dataDisks: [] },
    osProfile: { computerName: name, adminUsername: o.admin || (osType === 'Linux' ? 'azureuser' : 'azadmin') },
    networkProfile: { networkInterfaces: [{ id: nic.id, primary: true }] },
    diagnosticsProfile: { bootDiagnostics: { enabled: o.bootDiag !== false, storageUri: null } },
    identity: null, vmId: guid('vmid:' + name), timeCreated: AZ.iso(st.clock - (o.ageDays || 200) * 864e5),
    power: o.power || 'running', provisioningState: 'Succeeded',
    agent: { version: osType === 'Linux' ? '2.11.1.12' : '2.7.41491.1102' },
    guest: Object.assign({
      os: osType, listen: osType === 'Linux' ? { 22: 'sshd' } : { 3389: 'TermService' }, firewall: { blockIn: [] },
      services: osType === 'Linux' ? { sshd: 'running', walinuxagent: 'running' } : { TermService: 'running', WindowsAzureGuestAgent: 'running' },
      fstabBad: false, procs: [], http: {}, forwarding: false, cpu: [{ from: -1e9, pattern: 'steady', base: 14 }], dns: null,
    }, o.guest || {}),
    extensions: [],
  });
  nic.virtualMachine = { id: vm.id };
  disk.managedBy = vm.id;
  if (o.identity === 'system') AZ.enableSystemIdentity(st, vm);
  if (o.nwAgent !== false) vm.extensions.push(AZ.ext('AzureNetworkWatcherExtension', osType === 'Linux' ? 'NetworkWatcherAgentLinux' : 'NetworkWatcherAgentWindows', 'Microsoft.Azure.NetworkWatcher', '1.4'));
  (o.extensions || []).forEach(e => vm.extensions.push(e));
  return vm;
};
AZ.ext = (name, type, publisher, version, settings, extra) => Object.assign({ name, type, publisher, typeHandlerVersion: version, autoUpgradeMinorVersion: true, settings: settings || {}, provisioningState: 'Succeeded', status: null }, extra || {});
AZ.enableSystemIdentity = function (st, vm) {
  const sp = AZ.addSP(st, vm.name, { mi: true, resourceId: vm.id, seed: 'mi:' + vm.id });
  vm.identity = Object.assign(vm.identity || {}, { type: vm.identity && vm.identity.userAssignedIdentities ? 'SystemAssigned, UserAssigned' : 'SystemAssigned', principalId: sp.id, tenantId: st.tenant.id });
  return sp;
};
AZ.mkUai = function (st, rg, name) {
  const r = AZ.put(st, T.uai, rg, name, {});
  const sp = AZ.addSP(st, name, { mi: true, resourceId: r.id, explicit: true, seed: 'uai:' + r.id });
  r.principalId = sp.id; r.clientId = sp.appId; r.tenantId = st.tenant.id; return r;
};
AZ.mkStorage = function (st, rg, name, o) {
  o = o || {};
  const loc = o.location || st.location;
  return AZ.put(st, T.sa, rg, name, {
    location: loc, kind: 'StorageV2', sku: { name: o.sku || 'Standard_LRS', tier: 'Standard' }, accessTier: 'Hot',
    publicNetworkAccess: o.publicNetworkAccess || 'Enabled',
    networkRuleSet: { defaultAction: o.defaultAction || 'Allow', bypass: o.bypass || 'AzureServices', ipRules: (o.ipRules || []).map(v => ({ value: v, action: 'Allow' })), virtualNetworkRules: (o.vnetRules || []).map(id => ({ id, action: 'Allow', state: 'Succeeded' })), resourceAccessRules: [] },
    allowSharedKeyAccess: o.allowSharedKeyAccess !== false, allowBlobPublicAccess: false, minimumTlsVersion: 'TLS1_2', supportsHttpsTrafficOnly: true,
    publicIp: o.publicIp || '20.60.' + (40 + (hash(name)[0] % 200)) + '.' + (10 + (hash(name)[1] % 240)),
    keys: [{ keyName: 'key1', gen: 1, created: st.clock - 90 * 864e5 }, { keyName: 'key2', gen: 1, created: st.clock - 90 * 864e5 }],
    containers: (o.containers || []).map(c => typeof c === 'string' ? { name: c, publicAccess: 'None', blobs: [] } : Object.assign({ publicAccess: 'None', blobs: [] }, c)),
    shares: (o.shares || []).map(s => typeof s === 'string' ? { name: s, quota: 100 } : s),
    sasTokens: o.sasTokens || {}, blobSoftDelete: { enabled: true, days: 7 }, tags: o.tags || {}, encryption: { keySource: 'Microsoft.Storage' },
  });
};
AZ.saFqdn = (sa, svc) => `${sa.name}.${svc || 'blob'}.core.windows.net`;
AZ.mkPe = function (st, rg, name, subnetId, target, group, ip) {
  const nic = AZ.put(st, T.nic, rg, `${name}.nic.${guid('penic:' + name)}`, { ipConfigurations: [{ name: `privateEndpointIpConfig.${guid('pecfg:' + name)}`, privateIPAddress: ip, privateIPAllocationMethod: 'Dynamic', privateIPAddressVersion: 'IPv4', subnet: { id: subnetId }, publicIPAddress: null, primary: true, loadBalancerBackendAddressPools: [], applicationSecurityGroups: [] }], networkSecurityGroup: null, virtualMachine: null, enableIPForwarding: false, dnsSettings: { dnsServers: [] }, macAddress: '', peNic: true });
  const pe = AZ.put(st, T.pe, rg, name, { subnet: { id: subnetId }, networkInterfaces: [{ id: nic.id }], privateLinkServiceConnections: [{ name, privateLinkServiceId: target.id, groupIds: [group], privateLinkServiceConnectionState: { status: 'Approved', description: 'Auto-Approved', actionsRequired: 'None' } }], customDnsConfigs: [{ fqdn: `${target.name}.${group}.core.windows.net`, ipAddresses: [ip] }], ip, group, targetId: target.id });
  nic.privateEndpoint = { id: pe.id };
  return pe;
};
AZ.mkZone = function (st, rg, zone, o) {
  o = o || {};
  return AZ.put(st, T.pdns, rg, zone, { location: 'global', records: (o.records || []).map(r => ({ name: r.name, type: 'A', ttl: r.ttl || 10, ips: [].concat(r.ip), auto: !!r.auto })), links: (o.links || []).map(l => ({ name: l.name, vnetId: l.vnet.id || l.vnet, registrationEnabled: !!l.registration })), soaEmail: 'azureprivatedns-host.microsoft.com' });
};
AZ.mkPeering = function (st, a, b, oa, ob) {
  const mk = (from, to, o) => { o = o || {}; from.virtualNetworkPeerings.push({ name: o.name || `${from.name}-to-${to.name}`, remoteVirtualNetwork: { id: to.id }, allowVirtualNetworkAccess: o.access !== false, allowForwardedTraffic: !!o.forwarded, allowGatewayTransit: !!o.gatewayTransit, useRemoteGateways: !!o.remoteGateways, peeringSyncLevel: 'FullyInSync', provisioningState: 'Succeeded' }); };
  mk(a, b, oa); if (ob !== null) mk(b, a, ob);
};
AZ.mkLb = function (st, rg, name, o) {
  const lb = AZ.put(st, T.lb, rg, name, {
    sku: { name: 'Standard', tier: 'Regional' },
    frontendIPConfigurations: [{ name: 'fe-' + name, privateIPAddress: o.frontIp || null, publicIPAddress: o.frontPip ? { id: o.frontPip.id } : null, subnet: o.frontSubnet ? { id: o.frontSubnet } : null }],
    backendAddressPools: [{ name: o.pool || 'bepool' }],
    probes: (o.probes || []).map(p => ({ name: p.name, protocol: p.protocol, port: p.port, requestPath: p.path || null, intervalInSeconds: 5, numberOfProbes: 2, probeThreshold: 1 })),
    loadBalancingRules: (o.rules || []).map(r => ({ name: r.name, protocol: 'Tcp', frontendPort: r.front, backendPort: r.back, probe: { name: r.probe }, backendAddressPool: { name: o.pool || 'bepool' }, idleTimeoutInMinutes: 4, enableFloatingIP: false, disableOutboundSnat: false })),
  });
  (o.backends || []).forEach(nic => nic.ipConfigurations[0].loadBalancerBackendAddressPools.push({ id: `${lb.id}/backendAddressPools/${o.pool || 'bepool'}` }));
  return lb;
};
AZ.lbBackends = (st, lb, pool) => AZ.all(st, T.nic).filter(n => n.ipConfigurations.some(c => (c.loadBalancerBackendAddressPools || []).some(p => lc(p.id) === lc(`${lb.id}/backendAddressPools/${pool || lb.backendAddressPools[0].name}`))));

/* ================= lookups ================= */
AZ.nicOfVm = (st, vm) => AZ.get(st, vm.networkProfile.networkInterfaces[0].id);
AZ.vmOfNic = (st, nic) => (nic && nic.virtualMachine ? AZ.get(st, nic.virtualMachine.id) : null);
AZ.nicIp = nic => nic.ipConfigurations[0].privateIPAddress;
AZ.pipOfNic = (st, nic) => (nic.ipConfigurations[0].publicIPAddress ? AZ.get(st, nic.ipConfigurations[0].publicIPAddress.id) : null);
AZ.nicByIp = (st, ip) => AZ.all(st, T.nic).find(n => n.ipConfigurations.some(c => c.privateIPAddress === ip)) || null;
AZ.nicByPublicIp = (st, ip) => { const pip = AZ.all(st, T.pip).find(p => p.ipAddress === ip); if (!pip || !pip.ipConfiguration) return null; return AZ.get(st, pip.ipConfiguration.id.replace(/\/ipConfigurations\/[^/]+$/i, '')); };
AZ.vmByName = (st, name, rg) => AZ.find(st, T.vm, name, rg);
AZ.subnetOfNic = (st, nic) => AZ.subnet(st, nic.ipConfigurations[0].subnet.id);
AZ.nsgsOfNic = function (st, nic) { const s = AZ.subnetOfNic(st, nic); return { subnetNsg: s && s.subnet.networkSecurityGroup ? AZ.get(st, s.subnet.networkSecurityGroup.id) : null, nicNsg: nic.networkSecurityGroup ? AZ.get(st, nic.networkSecurityGroup.id) : null, subnet: s }; };
AZ.nsgAssociations = function (st, nsg) {
  const subnets = [], nics = [];
  for (const v of AZ.all(st, T.vnet)) for (const s of v.subnets) if (s.networkSecurityGroup && lc(s.networkSecurityGroup.id) === lc(nsg.id)) subnets.push(AZ.subnetId(v, s.name));
  for (const n of AZ.all(st, T.nic)) if (n.networkSecurityGroup && lc(n.networkSecurityGroup.id) === lc(nsg.id)) nics.push(n.id);
  return { subnets, nics };
};
AZ.rtAssociations = function (st, rt) { const out = []; for (const v of AZ.all(st, T.vnet)) for (const s of v.subnets) if (s.routeTable && lc(s.routeTable.id) === lc(rt.id)) out.push(AZ.subnetId(v, s.name)); return out; };

/* ================= peering, VirtualNetwork tag ================= */
AZ.peeringState = function (st, vnet, peer) {
  const remote = AZ.get(st, peer.remoteVirtualNetwork.id); if (!remote) return 'Disconnected';
  const back = remote.virtualNetworkPeerings.find(p => lc(p.remoteVirtualNetwork.id) === lc(vnet.id));
  return back ? 'Connected' : 'Initiated';
};
AZ.connectedPeers = function (st, vnet) {
  return vnet.virtualNetworkPeerings.filter(p => AZ.peeringState(st, vnet, p) === 'Connected').map(p => ({ peer: p, remote: AZ.get(st, p.remoteVirtualNetwork.id), back: AZ.get(st, p.remoteVirtualNetwork.id).virtualNetworkPeerings.find(x => lc(x.remoteVirtualNetwork.id) === lc(vnet.id)) }));
};
function gatewayFor(st, vnet) {
  const own = AZ.all(st, T.vgw).find(g => lc(g.vnetId) === lc(vnet.id));
  if (own) return { gw: own, via: null };
  for (const c of AZ.connectedPeers(st, vnet)) {
    if (c.peer.useRemoteGateways && c.back && c.back.allowGatewayTransit) { const g = AZ.all(st, T.vgw).find(x => lc(x.vnetId) === lc(c.remote.id)); if (g) return { gw: g, via: c.remote }; }
  }
  return null;
}
AZ.gatewayFor = gatewayFor;
AZ.vnetTagPrefixes = function (st, vnet) {
  let out = vnet.addressSpace.addressPrefixes.slice();
  for (const c of AZ.connectedPeers(st, vnet)) out = out.concat(c.remote.addressSpace.addressPrefixes);
  const g = gatewayFor(st, vnet); if (g && st.onprem && g.gw.connected !== false) out = out.concat(st.onprem.prefixes);
  return out;
};

/* ================= NSG evaluation ================= */
function prefixList(r, side) { const one = r[side + 'AddressPrefix'], many = r[side + 'AddressPrefixes'] || []; return many.length ? many : [one == null ? '*' : one]; }
function portList(r, side) { const one = r[side + 'PortRange'], many = r[side + 'PortRanges'] || []; return many.length ? many : [one == null ? '*' : one]; }
function addrMatch(prefix, ip, ctx) {
  const p = String(prefix);
  if (p === '*' || lc(p) === 'any' || p === '0.0.0.0/0') return true;
  if (lc(p) === 'internet') return isIp(ip) && !isPrivateIp(ip) && ip !== '168.63.129.16';
  if (lc(p) === 'virtualnetwork') return (ctx.vnetPrefixes || []).some(c => inCidr(ip, c));
  const tr = tagRanges(p); if (tr) return tr.some(c => inCidr(ip, c));
  if (isCidr(p)) return inCidr(ip, p);
  return false;
}
function portMatch(spec, port) {
  const s = String(spec); if (s === '*' || port == null) return true;
  const m = /^(\d+)-(\d+)$/.exec(s); if (m) return port >= +m[1] && port <= +m[2];
  return +s === +port;
}
function protoMatch(rp, p) { return rp === '*' || lc(rp) === 'any' || lc(rp) === lc(p); }
AZ.rulesOf = nsg => nsg.securityRules.slice().sort((a, b) => a.priority - b.priority).concat(AZ.defaultRules());
AZ.nsgEval = function (st, nsg, dir, pkt, ctx) {
  for (const r of AZ.rulesOf(nsg)) {
    if (lc(r.direction) !== lc(dir) || !protoMatch(r.protocol, pkt.proto || 'Tcp')) continue;
    if (!prefixList(r, 'source').some(p => addrMatch(p, pkt.src, ctx))) continue;
    if (!portList(r, 'source').some(p => portMatch(p, pkt.sport))) continue;
    if (!prefixList(r, 'destination').some(p => addrMatch(p, pkt.dst, ctx))) continue;
    if (!portList(r, 'destination').some(p => portMatch(p, pkt.dport))) continue;
    return { access: r.access, rule: r, isDefault: r.priority >= 65000, nsg };
  }
  return { access: 'Deny', rule: null, nsg };
};
AZ.ruleLabel = d => (d.rule ? (d.isDefault ? 'defaultSecurityRules/' : 'securityRules/') + d.rule.name : 'DenyAll');
/* Inbound: subnet NSG first, then NIC NSG. Outbound: NIC NSG first, then subnet NSG. */
AZ.nicFilter = function (st, nic, dir, pkt) {
  const { subnetNsg, nicNsg, subnet } = AZ.nsgsOfNic(st, nic);
  const ctx = { vnetPrefixes: subnet ? AZ.vnetTagPrefixes(st, subnet.vnet) : [] };
  const order = dir === 'Inbound' ? [['subnet', subnetNsg], ['nic', nicNsg]] : [['nic', nicNsg], ['subnet', subnetNsg]];
  const steps = [];
  for (const [level, nsg] of order) {
    if (!nsg) { steps.push({ level, nsg: null, access: 'Allow' }); continue; }
    const d = AZ.nsgEval(st, nsg, dir, pkt, ctx);
    steps.push({ level, nsg, access: d.access, rule: d.rule, label: AZ.ruleLabel(d) });
    if (d.access === 'Deny') return { allowed: false, steps, deny: steps[steps.length - 1] };
  }
  return { allowed: true, steps };
};

/* ================= routes ================= */
const RFC = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10'];
AZ.effectiveRoutes = function (st, subnetRef) {
  const { vnet, subnet } = subnetRef; const routes = [];
  const add = (source, prefix, type, ip, extra) => routes.push(Object.assign({ source, state: 'Active', prefix, nextHopType: type, nextHopIp: ip || null }, extra || {}));
  vnet.addressSpace.addressPrefixes.forEach(p => add('Default', p, 'VnetLocal'));
  for (const c of AZ.connectedPeers(st, vnet)) c.remote.addressSpace.addressPrefixes.forEach(p => add('Default', p, c.remote.location === vnet.location ? 'VNetPeering' : 'VNetGlobalPeering'));
  const rt = subnet.routeTable ? AZ.get(st, subnet.routeTable.id) : null;
  const g = gatewayFor(st, vnet);
  if (g && st.onprem && !(rt && rt.disableBgpRoutePropagation)) st.onprem.prefixes.forEach(p => add('VirtualNetworkGateway', p, 'VirtualNetworkGateway', g.gw.bgpIp || '10.0.255.30'));
  if ((subnet.serviceEndpoints || []).some(s => lc(s.service) === 'microsoft.storage')) TAGS.Storage.forEach(p => add('Default', p, 'VirtualNetworkServiceEndpoint'));
  add('Default', '0.0.0.0/0', 'Internet');
  RFC.forEach(p => add('Default', p, 'None'));
  if (rt) rt.routes.forEach(r => add('User', r.addressPrefix, r.nextHopType, r.nextHopIpAddress, { name: r.name, routeTableId: rt.id }));
  routes.forEach(r => { if (r.source !== 'User' && routes.some(u => u.source === 'User' && u.prefix === r.prefix)) r.state = 'Invalid'; });
  return routes;
};
const SRC_RANK = { User: 3, VirtualNetworkGateway: 2, Default: 1 };
AZ.pickRoute = function (routes, ip) {
  let best = null;
  for (const r of routes) {
    if (r.state !== 'Active' || !inCidr(ip, r.prefix)) continue;
    const len = cidr(r.prefix).len;
    if (!best || len > best.len || (len === best.len && SRC_RANK[r.source] > SRC_RANK[best.r.source])) best = { r, len };
  }
  return best ? best.r : null;
};

/* ================= DNS ================= */
/* Each storage account sits on a "stamp"; its public name is a CNAME to the stamp host, whose A record is the account's public IP. */
const stampOf = sa => 'ams0' + (hash(sa.name)[0] % 9 + 1) + 'prdstr' + String(hash(sa.name)[1] % 90 + 10) + 'a';
AZ.stampOf = stampOf;
const storeHost = (sa, svc) => `${svc}.${stampOf(sa)}.store.core.windows.net`;
function publicDns(st, q) {
  q = lc(q).replace(/\.$/, '');
  let m = /^([a-z0-9]+)\.(blob|file|queue|table|dfs)\.core\.windows\.net$/.exec(q);
  if (m) {
    const sa = AZ.find(st, T.sa, m[1]); if (!sa) return { nx: true };
    const hasPe = AZ.all(st, T.pe).some(pe => lc(pe.targetId) === lc(sa.id) && pe.group === m[2]);
    return { cname: hasPe ? `${sa.name}.privatelink.${m[2]}.core.windows.net` : storeHost(sa, m[2]) };
  }
  m = /^([a-z0-9]+)\.privatelink\.(blob|file|queue|table|dfs)\.core\.windows\.net$/.exec(q);
  if (m) { const sa = AZ.find(st, T.sa, m[1]); return sa ? { cname: storeHost(sa, m[2]) } : { nx: true }; }
  m = /^(blob|file|queue|table|dfs)\.(ams0\d+prdstr\d+a)\.store\.core\.windows\.net$/.exec(q);
  if (m) { const sa = AZ.all(st, T.sa).find(x => stampOf(x) === m[2]); return sa ? { a: sa.publicIp } : { nx: true }; }
  m = /^([a-z0-9-]+)\.vault\.azure\.net$/.exec(q);
  if (m) { const kv = AZ.find(st, T.kv, m[1]); if (!kv) return { nx: true }; return { cname: 'data-prod-weu.vaultcore.azure.net', a2: '52.236.189.21' }; }
  if (q === 'data-prod-weu.vaultcore.azure.net') return { a: '52.236.189.21' };
  m = /^([a-z0-9-]+)\.azurewebsites\.net$/.exec(q);
  if (m) { const app = AZ.find(st, T.app, m[1]); return app ? { cname: 'waws-prod-am2-561.sip.azurewebsites.windows.net' } : { nx: true }; }
  if (q === 'waws-prod-am2-561.sip.azurewebsites.windows.net') return { a: '20.105.232.14' };
  if (st.ext.hosts[q]) return { a: st.ext.hosts[q].ip };
  return { nx: true };
}
function zoneFor(st, vnetId, q) {
  const zones = AZ.all(st, T.pdns).filter(z => z.links.some(l => lc(l.vnetId) === lc(vnetId)));
  let best = null;
  for (const z of zones) { const zn = lc(z.name); if (q === zn || q.endsWith('.' + zn)) if (!best || zn.length > lc(best.name).length) best = z; }
  return best;
}
/* Azure-provided DNS (168.63.129.16) as seen from a given VNet */
function azureResolve(st, vnetId, name) {
  const chain = []; let q = lc(name).replace(/\.$/, '');
  for (let i = 0; i < 8; i++) {
    const z = zoneFor(st, vnetId, q);
    if (z) {
      const rel = q === lc(z.name) ? '@' : q.slice(0, q.length - lc(z.name).length - 1);
      const rec = z.records.find(r => lc(r.name) === rel && r.type === 'A');
      if (!rec) return { rcode: 'NXDOMAIN', chain, q, zone: z.name, authoritative: true };
      return { rcode: 'NOERROR', chain, q, answer: rec.ips[0], zone: z.name, private: true };
    }
    const host = q.replace(/\.internal\.cloudapp\.net$/, '');
    if (!q.includes('.') || /\.internal\.cloudapp\.net$/.test(q)) {
      const vm = AZ.all(st, T.vm).find(v => lc(v.name) === host && (() => { const s = AZ.subnetOfNic(st, AZ.nicOfVm(st, v)); return s && lc(s.vnet.id) === lc(vnetId); })());
      if (vm) return { rcode: 'NOERROR', chain, q, answer: AZ.nicIp(AZ.nicOfVm(st, vm)), internal: true };
    }
    const p = publicDns(st, q);
    if (p.nx) return { rcode: 'NXDOMAIN', chain, q };
    if (p.cname) { chain.push({ name: q, cname: p.cname }); q = p.cname; if (p.a2) { return { rcode: 'NOERROR', chain, q, answer: p.a2 }; } continue; }
    if (p.a) return { rcode: 'NOERROR', chain, q, answer: p.a };
  }
  return { rcode: 'SERVFAIL', chain, q };
}
function publicResolve(st, name) {
  const chain = []; let q = lc(name).replace(/\.$/, '');
  for (let i = 0; i < 8; i++) {
    const p = publicDns(st, q);
    if (p.nx) return { rcode: 'NXDOMAIN', chain, q };
    if (p.cname) { chain.push({ name: q, cname: p.cname }); q = p.cname; if (p.a2) return { rcode: 'NOERROR', chain, q, answer: p.a2 }; continue; }
    if (p.a) return { rcode: 'NOERROR', chain, q, answer: p.a };
  }
  return { rcode: 'SERVFAIL', chain, q };
}
AZ.dnsServersFor = function (st, nic) {
  const s = AZ.subnetOfNic(st, nic);
  const nicDns = (nic.dnsSettings && nic.dnsSettings.dnsServers) || [];
  const vnetDns = (s && s.vnet.dhcpOptions && s.vnet.dhcpOptions.dnsServers) || [];
  return nicDns.length ? nicDns : vnetDns.length ? vnetDns : ['168.63.129.16'];
};
/* Resolve a name the way a VM's OS would (its configured DNS server). */
AZ.resolve = function (st, fromNic, name) {
  const servers = AZ.dnsServersFor(st, fromNic); const server = servers[0];
  const s = AZ.subnetOfNic(st, fromNic);
  if (server === '168.63.129.16') return Object.assign(azureResolve(st, s.vnet.id, name), { server });
  const dnsNic = AZ.nicByIp(st, server); const dnsVm = dnsNic ? AZ.vmOfNic(st, dnsNic) : null;
  if (!dnsVm || dnsVm.power !== 'running' || !dnsVm.guest.dns) return { rcode: 'TIMEOUT', chain: [], q: name, server };
  const cfg = dnsVm.guest.dns, q = lc(name).replace(/\.$/, '');
  for (const z of Object.keys(cfg.zones || {})) if (q === lc(z) || q.endsWith('.' + lc(z))) { const rel = q === lc(z) ? '@' : q.slice(0, q.length - z.length - 1); const ip = cfg.zones[z][rel]; return ip ? { rcode: 'NOERROR', chain: [], q, answer: ip, server, onServer: true } : { rcode: 'NXDOMAIN', chain: [], q, server, onServer: true }; }
  const cond = Object.keys(cfg.conditional || {}).find(z => q === lc(z) || q.endsWith('.' + lc(z)));
  const fwd = cond ? cfg.conditional[cond] : (cfg.forwarders || [])[0];
  if (fwd === '168.63.129.16') { const ds = AZ.subnetOfNic(st, dnsNic); return Object.assign(azureResolve(st, ds.vnet.id, name), { server, forwardedTo: fwd, conditional: cond || null }); }
  if (fwd) return Object.assign(publicResolve(st, name), { server, forwardedTo: fwd, conditional: cond || null });
  return { rcode: 'SERVFAIL', chain: [], q, server };
};
AZ.resolvePublic = publicResolve;

/* ================= connectivity ================= */
/* src: { vm } | { ip, label }   dst: { vm } | { ip } | { fqdn }
   Returns { ok, status, issues[], hops[], reasonHe, dstIp, refused } */
AZ.connect = function (st, src, dst, port, proto, o) {
  proto = proto || 'Tcp'; o = o || {};
  const issues = [], hops = [];
  const fail = (type, origin, reasonHe, context, extra) => Object.assign({ ok: false, status: 'Unreachable', issues: issues.concat([{ origin, severity: 'Error', type, context: context || [] }]), hops, reasonHe }, extra || {});
  /* ---- from the internet / Cloud Shell / an on-premises client ---- */
  if (!src.vm) {
    const srcIp = src.ip; let dstIp = dst.ip;
    if (dst.fqdn) { const r = publicResolve(st, dst.fqdn); if (!r.answer) return fail('DnsResolution', 'Local', `השם ${dst.fqdn} לא נפתר בשרתי DNS ציבוריים.`); dstIp = r.answer; }
    if (src.onprem) {
      const nic = AZ.nicByIp(st, dstIp);
      if (!nic) return fail('Unknown', 'Local', 'אין יעד בכתובת הזו.');
      const vnet = AZ.subnetOfNic(st, nic).vnet; const g = gatewayFor(st, vnet);
      if (!g || !st.onprem || g.gw.connected === false) return fail('Unknown', 'Local', 'אין נתיב מהרשת המקומית לרשת הזו דרך ה-VPN Gateway.');
      return inboundToNic(st, nic, srcIp, port, proto, hops, issues, fail);
    }
    if (isPrivateIp(dstIp)) return fail('Unknown', 'Local', 'כתובת פרטית לא נגישה מהאינטרנט.');
    const lb = AZ.all(st, T.lb).find(l => l.frontendIPConfigurations.some(f => f.publicIPAddress && (AZ.get(st, f.publicIPAddress.id) || {}).ipAddress === dstIp));
    if (lb) {
      const rule = lb.loadBalancingRules.find(r => r.frontendPort === port);
      if (!rule) return fail('Unknown', 'Inbound', `ל-Load Balancer ${lb.name} אין כלל איזון לפורט ${port}.`, [], { lb: lb.name });
      const probe = lb.probes.find(p => rule.probe && p.name === rule.probe.name) || lb.probes[0];
      const pe = probe ? AZ.probeEval(st, lb, probe) : { rows: AZ.lbBackends(st, lb).map(nic => ({ nic, up: true })) };
      const healthy = pe.rows.filter(r => r.up);
      hops.push({ type: 'LoadBalancer', address: dstIp, resourceId: lb.id, issues: [] });
      if (!healthy.length) return fail('Unknown', 'Inbound', `כל השרתים מאחורי ${lb.name} מסומנים לא תקינים ב-health probe, ולכן ה-Load Balancer לא מעביר אליהם תעבורה.`, [], { lb: lb.name, probe: pe });
      return inboundToNic(st, healthy[0].nic, srcIp, rule.backendPort, proto, hops, issues, fail, dstIp, { lb: lb.name });
    }
    const nic = AZ.nicByPublicIp(st, dstIp);
    if (!nic) {
      if (TAGS.Storage.some(c => inCidr(dstIp, c)) || st.ext.hosts[dstIp]) return { ok: true, status: 'Reachable', issues, hops, dstIp };
      return fail('Unknown', 'Local', `אף משאב לא מחזיק כרגע את הכתובת הציבורית ${dstIp}.`, [], { noHost: true });
    }
    const { subnetNsg, nicNsg } = AZ.nsgsOfNic(st, nic);
    const pip = AZ.pipOfNic(st, nic);
    if (!subnetNsg && !nicNsg && pip && pip.sku && pip.sku.name === 'Standard') return fail('NetworkSecurityRule', 'Inbound', 'כתובת ציבורית מסוג Standard סגורה לתעבורה נכנסת עד ש-NSG מתיר אותה, ואין NSG על ה-NIC או על ה-subnet.');
    return inboundToNic(st, nic, srcIp, port, proto, hops, issues, fail, dstIp);
  }
  /* ---- from a VM ---- */
  const svm = AZ.get(st, src.vm); const snic = AZ.nicOfVm(st, svm); const sip = AZ.nicIp(snic);
  hops.push({ type: 'Source', address: sip, resourceId: svm.id, issues: [] });
  if (svm.power !== 'running') return fail('AgentStopped', 'Local', `מכונת המקור ${svm.name} לא פועלת.`);
  let dstIp = dst.ip, fqdnRes = null;
  if (dst.vm) dstIp = AZ.nicIp(AZ.nicOfVm(st, AZ.get(st, dst.vm)));
  if (dst.fqdn) { fqdnRes = AZ.resolve(st, snic, dst.fqdn); if (!fqdnRes.answer) return fail('DnsResolution', 'Local', `פתרון השם ${dst.fqdn} נכשל (${fqdnRes.rcode}).`, [], { dns: fqdnRes }); dstIp = fqdnRes.answer; }
  const pkt = { src: sip, dst: dstIp, dport: port, proto };
  const out = AZ.nicFilter(st, snic, 'Outbound', pkt);
  if (!out.allowed) return fail('NetworkSecurityRule', 'Outbound', `כלל ${out.deny.rule ? out.deny.rule.name : 'DenyAll'} ב-NSG ${out.deny.nsg.name} חוסם את התעבורה היוצאת.`, [{ key: 'RuleName', value: out.deny.label }], { nsgDeny: out.deny, dstIp, dns: fqdnRes });
  return routeFrom(st, AZ.subnetOfNic(st, snic), pkt, hops, issues, fail, { forwarded: false, depth: 0, fqdnRes, srcVnet: AZ.subnetOfNic(st, snic).vnet });
};
function routeFrom(st, sref, pkt, hops, issues, fail, ctx) {
  if (ctx.depth > 3) return fail('UserDefinedRoute', 'Outbound', 'לולאת ניתוב: התעבורה חוזרת לאותו מכשיר שוב ושוב.');
  const routes = AZ.effectiveRoutes(st, sref); const r = AZ.pickRoute(routes, pkt.dst);
  const ruleCtx = r && r.source === 'User' ? [{ key: 'RouteName', value: r.name }, { key: 'RouteTable', value: AZ.short(r.routeTableId) }] : [];
  if (!r || r.nextHopType === 'None') return fail(r && r.source === 'User' ? 'UserDefinedRoute' : 'Platform', 'Outbound', r && r.source === 'User' ? `ה-route ${r.name} שולח את התעבורה ל-None, כלומר זורק אותה.` : `אין נתיב ל-${pkt.dst}: ברשת אין route ספציפי לכתובת הזו, וה-route ברירת המחדל לטווח פרטי הוא None.`, ruleCtx, { route: r, dstIp: pkt.dst });
  const t = r.nextHopType;
  if (t === 'VnetLocal' || t === 'VNetPeering' || t === 'VNetGlobalPeering') {
    const nic = AZ.nicByIp(st, pkt.dst);
    if (!nic) return fail('Unknown', 'Outbound', `אין אף NIC בכתובת ${pkt.dst}.`, [], { route: r, dstIp: pkt.dst });
    const dref = AZ.subnetOfNic(st, nic);
    if (t !== 'VnetLocal') {
      const c = AZ.connectedPeers(st, sref.vnet).find(x => lc(x.remote.id) === lc(dref.vnet.id));
      if (!c) return fail('Platform', 'Outbound', 'ה-Peering לא במצב Connected.', [], { route: r, dstIp: pkt.dst });
      if (!c.peer.allowVirtualNetworkAccess || !c.back.allowVirtualNetworkAccess) return fail('Platform', 'Outbound', 'באחד מצדי ה-Peering ההגדרה Allow virtual network access כבויה.', [], { route: r, dstIp: pkt.dst });
      if (ctx.forwarded && !c.back.allowForwardedTraffic) return fail('Platform', 'Inbound', `תעבורה שעברה דרך NVA נכנסת ל-${dref.vnet.name}, אבל ב-Peering מ-${dref.vnet.name} חזרה ההגדרה Allow forwarded traffic כבויה.`, [], { route: r, dstIp: pkt.dst });
      hops.push({ type: 'VirtualNetwork', address: pkt.dst, resourceId: dref.vnet.id, issues: [] });
    }
    if (nic.peNic) return { ok: true, status: 'Reachable', issues, hops, dstIp: pkt.dst, route: r, pe: true, dns: ctx.fqdnRes };
    return inboundToNic(st, nic, pkt.src, pkt.dport, pkt.proto, hops, issues, fail, null, { route: r, dns: ctx.fqdnRes });
  }
  if (t === 'VirtualAppliance') {
    const nva = AZ.nicByIp(st, r.nextHopIp); const nvm = nva ? AZ.vmOfNic(st, nva) : null;
    hops.push({ type: 'VirtualAppliance', address: r.nextHopIp, resourceId: nva ? nva.id : null, issues: [] });
    if (!nva) return fail('UserDefinedRoute', 'Outbound', `ה-route ${r.name || ''} שולח ל-Virtual appliance בכתובת ${r.nextHopIp}, אבל אין שום NIC בכתובת הזו. התעבורה נזרקת.`, ruleCtx, { route: r, dstIp: pkt.dst });
    if (!nvm || nvm.power !== 'running') return fail('UserDefinedRoute', 'Outbound', `מכונת ה-NVA בכתובת ${r.nextHopIp} לא פועלת.`, ruleCtx, { route: r, dstIp: pkt.dst });
    if (!nva.enableIPForwarding || !nvm.guest.forwarding) return fail('UserDefinedRoute', 'Outbound', `ה-NVA ${nvm.name} מקבל את התעבורה אבל לא מעביר אותה הלאה (IP forwarding כבוי).`, ruleCtx, { route: r, dstIp: pkt.dst });
    const ifilter = AZ.nicFilter(st, nva, 'Outbound', pkt);
    if (!ifilter.allowed) return fail('NetworkSecurityRule', 'Outbound', `ה-NSG על ה-NVA חוסם את התעבורה (${ifilter.deny.label}).`, [{ key: 'RuleName', value: ifilter.deny.label }], { route: r, dstIp: pkt.dst });
    if (!isPrivateIp(pkt.dst)) return { ok: true, status: 'Reachable', issues, hops, dstIp: pkt.dst, route: r, egress: { kind: 'nva', ip: nvm.guest.egressIp || '20.71.40.12', nva: nvm }, dns: ctx.fqdnRes };
    return routeFrom(st, AZ.subnetOfNic(st, nva), pkt, hops, issues, fail, Object.assign({}, ctx, { forwarded: true, depth: ctx.depth + 1 }));
  }
  if (t === 'Internet' || t === 'VirtualNetworkServiceEndpoint') {
    hops.push({ type: t === 'Internet' ? 'Internet' : 'ServiceEndpoint', address: pkt.dst, issues: [] });
    const nic = AZ.nicByPublicIp(st, pkt.dst);
    if (nic && t === 'Internet') return inboundToNic(st, nic, egressIpOf(st, sref, ctx), pkt.dport, pkt.proto, hops, issues, fail, pkt.dst, { route: r });
    return { ok: true, status: 'Reachable', issues, hops, dstIp: pkt.dst, route: r, egress: t === 'VirtualNetworkServiceEndpoint' ? { kind: 'se', subnetId: sref.id } : { kind: 'internet' }, dns: ctx.fqdnRes };
  }
  if (t === 'VirtualNetworkGateway') {
    const g = gatewayFor(st, sref.vnet);
    if (!g || g.gw.connected === false) return fail('Platform', 'Outbound', 'חיבור ה-VPN לרשת המקומית לא מחובר.', [], { route: r });
    hops.push({ type: 'VirtualNetworkGateway', address: r.nextHopIp, resourceId: g.gw.id, issues: [] });
    const h = st.onprem && st.onprem.hosts[pkt.dst];
    if (!h) return fail('Unknown', 'Outbound', 'אין שרת בכתובת הזו ברשת המקומית.', [], { route: r });
    if (h.ports && !h.ports.includes(pkt.dport)) return fail('Unknown', 'Inbound', 'השרת ברשת המקומית לא מאזין לפורט הזה.', [], { route: r, refused: true });
    return { ok: true, status: 'Reachable', issues, hops, dstIp: pkt.dst, route: r };
  }
  return fail('Unknown', 'Outbound', 'סוג next hop לא מוכר.');
}
function egressIpOf(st, sref, ctx) { return '20.71.40.12'; }
function inboundToNic(st, nic, srcIp, port, proto, hops, issues, fail, viaPublic, extra) {
  extra = extra || {};
  const vm = AZ.vmOfNic(st, nic); const ip = AZ.nicIp(nic);
  const inb = AZ.nicFilter(st, nic, 'Inbound', { src: srcIp, dst: ip, dport: port, proto });
  if (!inb.allowed) return fail('NetworkSecurityRule', 'Inbound', `כלל ${inb.deny.rule ? inb.deny.rule.name : 'DenyAll'} ב-NSG ${inb.deny.nsg.name} (${inb.deny.level === 'subnet' ? 'ברמת ה-subnet' : 'ברמת ה-NIC'}) חוסם תעבורה נכנסת מ-${srcIp} לפורט ${port}.`, [{ key: 'RuleName', value: inb.deny.label }], Object.assign({ nsgDeny: inb.deny, dstIp: ip }, extra));
  hops.push({ type: 'VirtualMachine', address: ip, resourceId: vm ? vm.id : nic.id, issues: [] });
  if (!vm) return { ok: true, status: 'Reachable', issues, hops, dstIp: ip };
  if (vm.power !== 'running') return fail('Platform', 'Inbound', `מכונת היעד ${vm.name} לא פועלת (${powerText(vm)}).`, [], Object.assign({ dstIp: ip, vmDown: true }, extra));
  if (vm.guest.fstabBad) return fail('Unknown', 'Inbound', `מערכת ההפעלה ב-${vm.name} לא סיימה לעלות, ולכן אף שירות לא מאזין.`, [], Object.assign({ dstIp: ip, osDown: true }, extra));
  if ((vm.guest.firewall.blockIn || []).includes(port)) return fail('GuestFirewall', 'Inbound', `חומת האש של מערכת ההפעלה ב-${vm.name} חוסמת את פורט ${port}.`, [], Object.assign({ dstIp: ip }, extra));
  if (proto !== 'Icmp' && !(vm.guest.listen || {})[port]) return fail('Unknown', 'Inbound', `החבילה הגיעה ל-${vm.name}, אבל אף תהליך לא מאזין בפורט ${port}, ולכן החיבור נדחה.`, [{ key: 'Reason', value: 'Connection refused' }], Object.assign({ dstIp: ip, refused: true }, extra));
  return Object.assign({ ok: true, status: 'Reachable', issues, hops, dstIp: ip }, extra);
}
function powerText(vm) { return { running: 'VM running', deallocated: 'VM deallocated', stopped: 'VM stopped', starting: 'VM starting' }[vm.power] || vm.power; }
AZ.powerText = powerText;

/* ================= storage access ================= */
/* req: { account, service, from: {vm}|{ip,label}|{cloudshell:true}, auth: {kind:'oauth'|'key'|'sas'|'anon', principalId, sas}, op: 'list'|'read'|'write'|'mount', container, share } */
AZ.storageAccess = function (st, req) {
  const sa = typeof req.account === 'string' ? (AZ.get(st, req.account) || AZ.find(st, T.sa, req.account)) : req.account;
  const svc = req.service || 'blob'; const port = svc === 'file' && req.op === 'mount' ? 445 : 443;
  const trace = []; const deny = (status, code, message, extra) => Object.assign({ ok: false, status, code, message, trace, sa }, extra || {});
  if (!sa) return deny(404, 'StorageAccountNotFound', 'The storage account could not be found.');
  const fqdn = AZ.saFqdn(sa, svc);
  let via = 'public', srcIp = null, subnetId = null, path = null;
  if (req.from.vm) {
    const vm = AZ.get(st, req.from.vm); const nic = AZ.nicOfVm(st, vm);
    path = AZ.connect(st, { vm: vm.id }, { fqdn }, port, 'Tcp');
    if (path.issues.some(i => i.type === 'DnsResolution')) { trace.push(`DNS: ${fqdn} לא נפתר`); return deny(0, 'DnsResolution', `Could not resolve host: ${fqdn}`, { path, dns: path.dns }); }
    trace.push(`DNS: ${fqdn} → ${path.dstIp}${path.dns && path.dns.private ? ' (כתובת פרטית מ-Private DNS)' : ''}`);
    if (!path.ok) { trace.push('רשת: ' + path.reasonHe); return deny(0, 'NetworkUnreachable', path.reasonHe, { path, timeout: true, dns: path.dns }); }
    if (path.pe) { via = 'pe'; trace.push('רשת: דרך Private Endpoint, ה-firewall של החשבון לא חל'); }
    else if (path.egress && path.egress.kind === 'se') { via = 'se'; subnetId = path.egress.subnetId; trace.push('רשת: דרך Service Endpoint, המקור הוא ה-subnet ' + AZ.short(subnetId)); }
    else { via = 'public'; srcIp = path.egress && path.egress.kind === 'nva' ? path.egress.ip : (AZ.pipOfNic(st, nic) ? AZ.pipOfNic(st, nic).ipAddress : (st.ext.natIp[vm.name] || '20.71.40.12')); trace.push('רשת: דרך ה-endpoint הציבורי, כתובת מקור ' + srcIp); }
  } else {
    srcIp = req.from.cloudshell ? st.ext.cloudShellIp : req.from.ip;
    const r = publicResolve(st, fqdn);
    trace.push(`DNS: ${fqdn} → ${r.answer} (ציבורי)`);
  }
  if (via !== 'pe') {
    if (sa.publicNetworkAccess === 'Disabled') { trace.push('Firewall: הגישה מרשתות ציבוריות כבויה (publicNetworkAccess=Disabled)'); return deny(403, 'AuthorizationFailure', 'This request is not authorized to perform this operation.', { path, via, srcIp }); }
    const nr = sa.networkRuleSet;
    if (nr.defaultAction === 'Deny') {
      const okVnet = via === 'se' && nr.virtualNetworkRules.some(v => lc(v.id) === lc(subnetId));
      const okIp = via === 'public' && srcIp && nr.ipRules.some(x => inCidr(srcIp, x.value.includes('/') ? x.value : x.value + '/32'));
      if (!okVnet && !okIp) { trace.push(`Firewall: defaultAction=Deny, והמקור (${via === 'se' ? 'subnet ' + AZ.short(subnetId) : srcIp}) לא ברשימת ההיתרים`); return deny(403, 'AuthorizationFailure', 'This request is not authorized to perform this operation.', { path, via, srcIp, subnetId }); }
      trace.push('Firewall: המקור מותר');
    }
  }
  const a = req.auth || { kind: 'oauth', principalId: st.me };
  if (a.kind === 'key' || (a.kind === 'sas' && a.sas && a.sas.signedWith !== 'user-delegation')) {
    if (!sa.allowSharedKeyAccess) { trace.push('Auth: אימות מבוסס מפתח כבוי בחשבון'); return deny(403, 'KeyBasedAuthenticationNotPermitted', 'Key based authentication is not permitted on this storage account.', { via }); }
  }
  if (a.kind === 'sas') {
    const s = a.sas || {}; const now = st.clock;
    if (s.se && Date.parse(s.se) < now) { trace.push(`Auth: תוקף ה-SAS פג ב-${s.se}`); return deny(403, 'AuthenticationFailed', `Server failed to authenticate the request. Make sure the value of Authorization header is formed correctly including the signature.\nSignature not valid in the specified time frame: Start [${new Date(Date.parse(s.st || s.se) - 864e5).toUTCString()}] - Expiry [${new Date(Date.parse(s.se)).toUTCString()}] - Current [${new Date(now).toUTCString()}]`, { via }); }
    if (s.signedWith && s.signedWith !== 'user-delegation') { const k = sa.keys.find(x => x.keyName === s.signedWith); if (!k || (s.keyGen || 1) !== k.gen) { trace.push(`Auth: ה-SAS נחתם עם ${s.signedWith} שהוחלף מאז`); return deny(403, 'AuthenticationFailed', 'Server failed to authenticate the request. Make sure the value of Authorization header is formed correctly including the signature.\nSignature did not match.', { via }); } }
    const need = { list: 'l', read: 'r', write: 'w', mount: 'r' }[req.op || 'list'];
    if (need && !(s.sp || '').includes(need)) { trace.push(`Auth: ל-SAS אין הרשאת ${need}`); return deny(403, 'AuthorizationPermissionMismatch', 'This request is not authorized to perform this operation using this permission.', { via }); }
    /* a user delegation SAS can never grant more than its signer has */
    if (s.signedWith === 'user-delegation' && s.by) { const act = req.op === 'write' ? 'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/write' : 'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/read'; if (!AZ.rbac(st, s.by, act, `${sa.id}/blobServices/default/containers/${req.container || '-'}`, true).allowed) { trace.push(`Auth: ה-SAS נחתם בזהות של ${AZ.pName(st, s.by)}, שאין לה הרשאת data על ה-container`); return deny(403, 'AuthorizationPermissionMismatch', 'This request is not authorized to perform this operation using this permission.', { via }); } }
    trace.push('Auth: SAS תקף');
  } else if (a.kind === 'oauth') {
    let action, scope;
    if (svc === 'file') { action = req.op === 'write' ? 'Microsoft.Storage/storageAccounts/fileServices/fileshares/files/write' : 'Microsoft.Storage/storageAccounts/fileServices/fileshares/files/read'; scope = `${sa.id}/fileServices/default/fileshares/${req.share || '-'}`; }
    else { action = req.op === 'write' ? 'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/write' : 'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/read'; scope = `${sa.id}/blobServices/default/containers/${req.container || '-'}`; }
    const r = AZ.rbac(st, a.principalId, action, scope, true);
    if (!r.allowed) { trace.push(`Auth: ל-${AZ.pName(st, a.principalId)} אין data action ${action.split('/').slice(-2).join('/')} על ה-container`); return deny(403, 'AuthorizationPermissionMismatch', 'This request is not authorized to perform this operation using this permission.', { via, principalId: a.principalId }); }
    trace.push(`Auth: ${AZ.pName(st, a.principalId)} מורשה דרך ${r.via.roleDefinitionName}`);
  } else if (a.kind === 'key') trace.push('Auth: מפתח חשבון');
  else if (a.kind === 'anon') {
    const c0 = svc === 'blob' && req.container ? sa.containers.find(c => lc(c.name) === lc(req.container)) : null;
    if (!c0 || c0.publicAccess === 'None' || !sa.allowBlobPublicAccess) { trace.push('Auth: בקשה אנונימית ל-container פרטי'); return deny(404, 'ResourceNotFound', 'The specified resource does not exist.', { via }); }
  }
  const cont = svc === 'blob' && req.container ? sa.containers.find(c => lc(c.name) === lc(req.container)) : null;
  if (svc === 'blob' && req.container && !cont) return deny(404, 'ContainerNotFound', 'The specified container does not exist.', { via });
  return { ok: true, status: 200, trace, via, sa, container: cont };
};
AZ.recordStorageReq = function (st, req, res, who) {
  st.storageReq.push({ t: st.clock, account: (res.sa || {}).name, op: req.op === 'list' ? 'ListBlobs' : req.op === 'mount' ? 'SMB2 Create' : req.op === 'write' ? 'PutBlob' : 'GetBlob', status: res.status || 0, statusText: res.ok ? 'Success' : res.code, authType: (req.auth || {}).kind === 'oauth' ? 'OAuth' : (req.auth || {}).kind === 'sas' ? 'SAS' : 'AccountKey', ip: req.from.ip || (req.from.cloudshell ? st.ext.cloudShellIp : null), upn: who || null, container: req.container || req.share || null });
};
AZ.storageErrorXml = res => `<?xml version="1.0" encoding="utf-8"?><Error><Code>${res.code}</Code><Message>${String(res.message).split('\n')[0]}\nRequestId:${guid('req:' + res.code)}\nTime:${new Date().toISOString().replace('Z', '0000Z')}</Message>${/\n/.test(res.message) ? '<AuthenticationErrorDetail>' + res.message.split('\n').slice(1).join(' ') + '</AuthenticationErrorDetail>' : ''}</Error>`;

/* ================= compute ================= */
AZ.coresUsed = function (st, location, family) {
  let fam = 0, total = 0;
  for (const vm of AZ.all(st, T.vm)) { if (lc(vm.location) !== lc(location) || vm.power === 'deallocated') continue; const s = sizeOf(vm.hardwareProfile.vmSize); if (!s) continue; total += s.vcpu; if (s.family === family) fam += s.vcpu; }
  return { family: fam, total };
};
AZ.quota = function (st, location) { return st.usage[lc(location)] || st.usage[location] || (st.usage[location] = {}); };
AZ.quotaLimit = function (st, location, key, dflt) { const q = AZ.quota(st, location); return q[key] != null ? q[key] : dflt; };
AZ.quotaCheck = function (st, location, size, extra) {
  const s = sizeOf(size); if (!s) return { ok: false, code: 'InvalidParameter', message: `The requested VM size ${size} is not available in the current region.` };
  const used = AZ.coresUsed(st, location, s.family); const add = extra != null ? extra : s.vcpu;
  const famLimit = AZ.quotaLimit(st, location, s.family, 10), totLimit = AZ.quotaLimit(st, location, 'cores', 20);
  if (used.family + add > famLimit) return { ok: false, code: 'OperationNotAllowed', quota: s.family, message: `Operation could not be completed as it results in exceeding approved ${s.family} Cores quota. Additional details - Deployment Model: Resource Manager, Location: ${location}, Current Limit: ${famLimit}, Current Usage: ${used.family}, Additional Required: ${add}, (Minimum) New Limit Required: ${used.family + add}. Submit a request for Quota increase at https://aka.ms/ProdportalCRP/#blade/Microsoft_Azure_Capacity/UsageAndQuota.ReactView by specifying parameters listed in the ‘Details’ section for deployment to succeed.` };
  if (used.total + add > totLimit) return { ok: false, code: 'OperationNotAllowed', quota: 'cores', message: `Operation could not be completed as it results in exceeding approved Total Regional Cores quota. Additional details - Deployment Model: Resource Manager, Location: ${location}, Current Limit: ${totLimit}, Current Usage: ${used.total}, Additional Required: ${add}, (Minimum) New Limit Required: ${used.total + add}. Submit a request for Quota increase at https://aka.ms/ProdportalCRP/#blade/Microsoft_Azure_Capacity/UsageAndQuota.ReactView by specifying parameters listed in the ‘Details’ section for deployment to succeed.` };
  return { ok: true };
};
AZ.usageList = function (st, location) {
  const fams = {}; Object.values(SIZES).forEach(s => { fams[s.family] = s.familyName; });
  const rows = [{ key: 'cores', name: 'Total Regional vCPUs', cur: AZ.coresUsed(st, location, '-').total, lim: AZ.quotaLimit(st, location, 'cores', 20) }];
  for (const [k, n] of Object.entries(fams)) rows.push({ key: k, name: n, cur: AZ.coresUsed(st, location, k).family, lim: AZ.quotaLimit(st, location, k, 10) });
  rows.push({ key: 'virtualMachines', name: 'Virtual Machines', cur: AZ.all(st, T.vm).filter(v => lc(v.location) === lc(location)).length, lim: 25000 });
  return rows;
};
AZ.agentReady = vm => vm.power === 'running' && !vm.guest.fstabBad && (vm.guest.services[vm.guest.os === 'Linux' ? 'walinuxagent' : 'WindowsAzureGuestAgent'] || 'running') === 'running';
AZ.serialLog = function (st, vm) {
  const t0 = new Date(st.clock - 6 * 60000).toUTCString();
  if (vm.guest.os !== 'Linux') return ['Windows Boot Manager', '', 'Booting Windows Server 2022 Datacenter: Azure Edition', vm.power === 'running' ? 'Windows is ready. Press Ctrl+Alt+Del to log on.' : ''];
  const head = [`[    0.000000] Linux version 6.5.0-1025-azure (buildd@lcy02-amd64-012) (x86_64-linux-gnu-gcc-12 (Ubuntu 12.3.0-1ubuntu1~22.04) 12.3.0) #26~22.04.1-Ubuntu SMP`, `[    0.000000] Command line: BOOT_IMAGE=/boot/vmlinuz-6.5.0-1025-azure root=PARTUUID=1d2a9f3c-01 ro console=tty1 console=ttyS0 earlyprintk=ttyS0`, `[    1.912337] hv_vmbus: registering driver hv_netvsc`, `[    2.401120] EXT4-fs (sda1): mounted filesystem with ordered data mode.`];
  if (vm.power !== 'running') return head.concat([`[  OK  ] Reached target Power-Off.`, `[  842.103112] reboot: Power down`]);
  if (vm.guest.fstabBad) return head.concat([`[  OK  ] Found device Virtual_Disk 1.`, `[ TIME ] Timed out waiting for device /dev/disk/by-uuid/7f3d1c6e-2b9a-4e1f-9c3d-5a8b2e4f6d01.`, `[DEPEND] Dependency failed for /datadrive.`, `[DEPEND] Dependency failed for Local File Systems.`, `[  OK  ] Stopped Dispatch Password Requests to Console Directory Watch.`, `You are in emergency mode. After logging in, type "journalctl -xb" to view`, `system logs, "systemctl reboot" to reboot, "systemctl default" or "exit"`, `to boot into default mode.`, `Give root password for maintenance`, `(or press Control-D to continue): `]);
  return head.concat([`[  OK  ] Reached target Local File Systems.`, `[  OK  ] Started OpenBSD Secure Shell server.`, `[  OK  ] Started Azure Linux Agent.`, `[  OK  ] Reached target Multi-User System.`, ``, `Ubuntu 22.04.4 LTS ${vm.name} ttyS0`, ``, `${vm.name} login: `]);
};
/* Custom Script Extension: can the VM download every file it was told to? */
AZ.extEval = function (st, vm, e) {
  if (!AZ.agentReady(vm)) return { ok: false, code: 'VMAgentStatusCommunicationError', message: `VM '${vm.name}' has not reported status for VM agent or extensions. Verify that the OS is up and healthy, the VM has a running VM agent, and that it can establish outbound connections to Azure storage.` };
  if (!/CustomScript/i.test(e.type)) return { ok: true };
  for (const [i, uri] of (e.settings.fileUris || []).entries()) {
    const m = /^https:\/\/([a-z0-9]+)\.blob\.core\.windows\.net\/([^/?]+)\/([^?]+)(\?(.*))?$/i.exec(uri);
    if (!m) continue;
    const sas = m[5] ? AZ.parseSas(st, m[5]) : null;
    const res = AZ.storageAccess(st, { account: m[1], service: 'blob', from: { vm: vm.id }, auth: sas ? { kind: 'sas', sas } : { kind: 'anon' }, op: 'read', container: m[2] });
    if (!res.ok) {
      if (res.timeout) return { ok: false, code: 'VMExtensionProvisioningError', message: `VM has reported a failure when processing extension '${e.name}' (publisher '${e.publisher}' and type '${e.type}'). Error message: 'Enable failed: failed to download file[${i}]: failed to download file: http request failed: Get "${uri.split('?')[0]}": dial tcp ${res.path && res.path.dstIp}:443: i/o timeout'.` };
      if (res.code === 'DnsResolution') return { ok: false, code: 'VMExtensionProvisioningError', message: `VM has reported a failure when processing extension '${e.name}'. Error message: 'Enable failed: failed to download file[${i}]: dial tcp: lookup ${m[1]}.blob.core.windows.net: no such host'.` };
      return { ok: false, code: 'VMExtensionProvisioningError', message: `VM has reported a failure when processing extension '${e.name}' (publisher '${e.publisher}' and type '${e.type}'). Error message: 'Enable failed: processing file downloads failed: failed to download file[${i}]: failed to download file: unexpected status code: actual=${res.status} expected=200'.` };
    }
    const c = res.container; const blob = decodeURIComponent(m[3]);
    if (!c || !c.blobs.some(b => b.name === blob)) return { ok: false, code: 'VMExtensionProvisioningError', message: `VM has reported a failure when processing extension '${e.name}' (publisher '${e.publisher}' and type '${e.type}'). Error message: 'Enable failed: processing file downloads failed: failed to download file[${i}]: failed to download file: unexpected status code: actual=404 expected=200'.` };
  }
  return { ok: true };
};
AZ.parseSas = function (st, q) {
  const o = {}; String(q).replace(/^\?/, '').split('&').forEach(kv => { const i = kv.indexOf('='); const k = i < 0 ? kv : kv.slice(0, i); if (k) o[k] = decodeURIComponent(i < 0 ? '' : kv.slice(i + 1)); });
  const known = (st && st.sas && st.sas[o.sig]) || {};
  return { sv: o.sv, se: o.se, st: o.st, sp: o.sp || '', sr: o.sr, signedWith: o.skoid ? 'user-delegation' : (known.signedWith || 'key1'), keyGen: known.keyGen || 1, by: known.by || null, raw: q, sig: o.sig };
};
AZ.refreshExtensions = function (st, vm) {
  for (const e of vm.extensions) {
    if (!/CustomScript/i.test(e.type)) { e.provisioningState = AZ.agentReady(vm) || e.provisioningState === 'Succeeded' ? e.provisioningState : e.provisioningState; continue; }
    const r = AZ.extEval(st, vm, e);
    if (r.ok && vm.guest.onCse) { Object.assign(vm.guest.listen, vm.guest.onCse.listen || {}); Object.assign(vm.guest.services, vm.guest.onCse.services || {}); if (vm.guest.onCse.http) vm.guest.http = Object.assign({}, vm.guest.http, vm.guest.onCse.http); }
    e.provisioningState = r.ok ? 'Succeeded' : 'Failed'; e.status = r.ok ? { code: 'ProvisioningState/succeeded', level: 'Info', displayStatus: 'Provisioning succeeded', message: 'Enable succeeded: \n[stdout]\nInstalling packages... done\nConfiguration applied.\n\n[stderr]\n' } : { code: 'ProvisioningState/failed/1', level: 'Error', displayStatus: 'Provisioning failed', message: r.message, errorCode: r.code };
  }
};

/* ================= App Service ================= */
AZ.appEval = function (st, app) {
  const logs = []; const t = i => new Date(st.clock - i * 1000).toISOString().replace(/\.\d+Z$/, 'Z');
  if (app.state !== 'Running') return { status: 403, logs: [`${t(5)}  Site is stopped.`], reason: 'stopped' };
  const req = (app.app && app.app.requires) || [];
  for (const k of req) {
    const s = app.appSettings.find(x => x.name === k);
    if (!s) { logs.push(`${t(40)}  info: Starting Node.js application (node /home/site/wwwroot/server.js)`, `${t(38)}  info: Listening on port 8080`, `${t(12)}  error: Unhandled exception while handling GET /api/orders`, `${t(12)}  Error: Missing required environment variable ${k}`, `${t(12)}      at loadConfig (/home/site/wwwroot/config.js:14:11)`, `${t(12)}      at Router.handle (/home/site/wwwroot/server.js:52:7)`, `${t(11)}  HTTP GET /api/orders 500 21 ms`); return { status: 500, logs, reason: 'missing', setting: k }; }
    const ref = AZ.kvRefStatus(st, app, s);
    if (ref && ref.status !== 'Resolved') { logs.push(`${t(40)}  info: Starting Node.js application (node /home/site/wwwroot/server.js)`, `${t(12)}  error: Failed to connect to database: ConnectionError: Invalid connection string. Value starts with '@Microsoft.KeyVault('`, `${t(12)}      at Connection.connect (/home/site/wwwroot/node_modules/mssql/lib/base/connection-pool.js:321:15)`, `${t(11)}  HTTP GET /api/orders 500 9 ms`); return { status: 500, logs, reason: 'kvref', setting: k, ref }; }
  }
  if (app.siteConfig.linuxFxVersion && app.app && app.app.runtime && lc(app.siteConfig.linuxFxVersion) !== lc(app.app.runtime)) { logs.push(`${t(30)}  Container ${app.name}_0_${hex(app.name, 8)} for site ${app.name} has exited, failing site start`, `${t(29)}  Container ${app.name}_0_${hex(app.name, 8)} didn't respond to HTTP pings on port: 8080, failing site start.`); return { status: 503, logs, reason: 'runtime' }; }
  logs.push(`${t(40)}  info: Starting Node.js application (node /home/site/wwwroot/server.js)`, `${t(38)}  info: Listening on port 8080`, `${t(10)}  HTTP GET /api/orders 200 48 ms`, `${t(4)}  HTTP GET /health 200 2 ms`);
  return { status: 200, logs };
};
AZ.kvRefStatus = function (st, app, setting) {
  const m = /^@Microsoft\.KeyVault\(SecretUri=https:\/\/([a-z0-9-]+)\.vault\.azure\.net\/secrets\/([^/)]+)\/?\)$/i.exec(setting.value || '');
  if (!m) return null;
  const kv = AZ.find(st, T.kv, m[1]); const name = m[2];
  if (!kv) return { status: 'VaultNotFound', vault: m[1], secret: name };
  if (!kv.secrets.includes(name)) return { status: 'SecretNotFound', vault: kv.name, secret: name };
  const pid = app.identity && app.identity.principalId;
  if (!pid) return { status: 'MSINotEnabled', vault: kv.name, secret: name };
  const r = AZ.rbac(st, pid, 'Microsoft.KeyVault/vaults/secrets/getSecret/action', `${kv.id}/secrets/${name}`, true);
  return r.allowed ? { status: 'Resolved', vault: kv.name, secret: name } : { status: 'AccessToKeyVaultDenied', vault: kv.name, secret: name };
};

/* ================= metrics ================= */
/* A VM's CPU history is a list of segments { from (ms), pattern, base }. */
AZ.cpuAt = function (st, vm, t, rnd) {
  const segs = vm.guest.cpu || [{ from: -1e9, pattern: 'steady', base: 14 }]; let seg = segs[0];
  for (const s of segs) if (t >= (s.from < 0 && s.from > -1e8 ? st.start + s.from * 60000 : s.from)) seg = s;
  const r = rnd(); const size = sizeOf(vm.hardwareProfile.vmSize) || { vcpu: 2 };
  if (vm.power !== 'running') return 0;
  switch (seg.pattern) {
    case 'runaway': return Math.min(100, (seg.single ? 100 / size.vcpu : 96) + r * 3);
    case 'spike': { const m = Math.floor((t - st.start) / 60000); const ph = ((m % 15) + 15) % 15; return ph < 4 ? 96 + r * 4 : (seg.base || 30) + r * 8; }
    case 'credits': { const cap = seg.capAt || (size.burst ? size.baseline / size.vcpu : 100); const want = (seg.base || 38) + r * 6; return want > cap ? cap - r * 0.4 : want; }
    default: return (seg.base || 14) + r * 6;
  }
};
AZ.metricSeries = function (st, res, metric, o) {
  o = o || {}; const step = (o.interval || 1) * 60000, minutes = o.minutes || 60;
  const end = Math.floor(st.clock / 60000) * 60000, startT = end - minutes * 60000;
  const rnd = rng(st.seed + res.id + metric); const pts = [];
  const per = (t) => {
    if (lc(res.type) === lc(T.vm)) {
      if (lc(metric) === 'percentage cpu') return AZ.cpuAt(st, res, t, rnd);
      if (lc(metric) === 'cpu credits remaining') { const c = (res.guest.credits || null); if (!c) return null; const mins = (t - st.start) / 60000; if (c.endAt != null && mins >= c.endAt) return null; let v; if (c.pts) { let p = c.pts[0]; for (const q of c.pts) if (mins >= q[0]) p = q; v = p[1] + (mins - p[0]) * p[2]; } else v = c.startAt + mins * c.slope; return Math.max(c.floor || 0, Math.min(c.max || 600, v)); }
      if (lc(metric) === 'available memory bytes') return (sizeOf(res.hardwareProfile.vmSize).mem * 0.45 + rnd() * 0.1) * 1073741824;
      if (lc(metric) === 'network in total') return 1e6 + rnd() * 4e5;
      if (lc(metric) === 'cpu credits consumed') { const c = res.guest.credits; if (!c || (c.endAt != null && (t - st.start) / 60000 >= c.endAt)) return null; return +(AZ.cpuAt(st, res, t, rnd) * (sizeOf(res.hardwareProfile.vmSize) || { vcpu: 2 }).vcpu / 100).toFixed(3); }
      if (lc(metric) === 'network out total') return 7e5 + rnd() * 3e5;
      if (lc(metric) === 'os disk iops consumed percentage') return 2 + rnd() * 5;
    }
    if (lc(res.type) === lc(T.lb)) {
      if (lc(metric) === 'dipavailability') { const p = AZ.probeEval(st, res, res.probes[0]); return p.total ? 100 * p.up / p.total : 0; }
      if (lc(metric) === 'vipavailability') { const p = AZ.probeEval(st, res, res.probes[0]); return p.up ? 100 : 0; }
    }
    if (lc(res.type) === lc(T.sa)) { if (lc(metric) === 'availability') return 100; if (lc(metric) === 'transactions') return 40 + Math.floor(rnd() * 20); }
    return null;
  };
  for (let t = startT; t < end; t += step) {
    const subs = []; for (let k = 0; k < step / 60000; k++) { const v = per(t + k * 60000); if (v != null) subs.push(v); }
    if (!subs.length) { pts.push({ timeStamp: AZ.isoZ(t).replace('.000Z', '+00:00'), average: null, maximum: null, minimum: null, total: null, count: null }); continue; }
    const sum = subs.reduce((a, b) => a + b, 0);
    pts.push({ timeStamp: AZ.isoZ(t).replace('.000Z', '+00:00'), average: +(sum / subs.length).toFixed(3), maximum: +Math.max(...subs).toFixed(3), minimum: +Math.min(...subs).toFixed(3), total: +sum.toFixed(3), count: subs.length });
  }
  return pts;
};
AZ.METRICS = {
  [lc(T.vm)]: [['Percentage CPU', 'Percent'], ['Available Memory Bytes', 'Bytes'], ['CPU Credits Remaining', 'Count'], ['CPU Credits Consumed', 'Count'], ['Network In Total', 'Bytes'], ['Network Out Total', 'Bytes'], ['OS Disk IOPS Consumed Percentage', 'Percent']],
  [lc(T.lb)]: [['DipAvailability', 'Percent', 'Health Probe Status'], ['VipAvailability', 'Percent', 'Data Path Availability']],
  [lc(T.sa)]: [['Availability', 'Percent'], ['Transactions', 'Count']],
};

/* ================= load balancer health probes ================= */
AZ.probeEval = function (st, lb, probe) {
  const backends = AZ.lbBackends(st, lb); const rows = [];
  for (const nic of backends) {
    const vm = AZ.vmOfNic(st, nic); const ip = AZ.nicIp(nic); let up = true, why = '';
    const f = AZ.nicFilter(st, nic, 'Inbound', { src: '168.63.129.16', dst: ip, dport: probe.port, proto: 'Tcp' });
    if (!f.allowed) { up = false; why = `ה-NSG חוסם את בדיקות ה-probe מ-AzureLoadBalancer (168.63.129.16): ${f.deny.label}`; }
    else if (!vm || vm.power !== 'running') { up = false; why = 'המכונה לא פועלת'; }
    else if (!(vm.guest.listen || {})[probe.port]) { up = false; why = `אף תהליך לא מאזין בפורט ${probe.port}`; }
    else if (lc(probe.protocol) !== 'tcp') { const http = (vm.guest.http || {})[probe.port] || {}; const code = (http.paths || {})[probe.requestPath || '/'] || 404; if (code !== 200) { up = false; why = `בקשת ${probe.protocol} ל-${probe.requestPath} מחזירה ${code}, וה-probe מצפה ל-200`; } }
    rows.push({ nic, vm, ip, up, why });
  }
  return { rows, up: rows.filter(r => r.up).length, total: rows.length };
};

/* ================= alerts ================= */
const OPS = { GreaterThan: (a, b) => a > b, GreaterThanOrEqual: (a, b) => a >= b, LessThan: (a, b) => a < b, LessThanOrEqual: (a, b) => a <= b };
const ISO_MIN = s => { const m = /^PT(\d+)([MH])$/i.exec(String(s)); return m ? +m[1] * (lc(m[2]) === 'h' ? 60 : 1) : 5; };
AZ.isoMin = ISO_MIN;
AZ.alertEval = function (st, al, o) {
  o = o || {}; const crit = al.criteria.allOf[0]; const win = ISO_MIN(al.windowSize), freq = ISO_MIN(al.evaluationFrequency);
  const results = [];
  for (const sid of al.scopes) {
    const res = AZ.get(st, sid); if (!res) continue;
    const pts = AZ.metricSeries(st, res, crit.metricName, { interval: 1, minutes: 60 });
    const agg = lc(crit.timeAggregation);
    for (let i = pts.length; i - win >= 0; i -= freq) {
      const w = pts.slice(i - win, i).filter(p => p.average != null); if (!w.length) continue;
      const v = agg === 'maximum' ? Math.max(...w.map(p => p.maximum)) : agg === 'minimum' ? Math.min(...w.map(p => p.minimum)) : agg === 'total' ? w.reduce((a, p) => a + p.total, 0) : w.reduce((a, p) => a + p.average, 0) / w.length;
      results.push({ resource: res.name, at: pts[i - 1].timeStamp, value: +v.toFixed(1), met: OPS[crit.operator](v, crit.threshold) });
    }
  }
  const fired = al.enabled && results.some(r => r.met);
  const notes = [];
  if (fired) for (const a of al.actions || []) { const ag = AZ.get(st, a.actionGroupId); if (!ag) { notes.push({ ok: false, why: 'Action group לא קיים' }); continue; } if (!ag.enabled) { notes.push({ ok: false, ag: ag.name, why: 'ה-Action group כבוי' }); continue; } const recs = (ag.emailReceivers || []).concat(ag.smsReceivers || []); if (!recs.length) notes.push({ ok: false, ag: ag.name, why: 'אין ב-Action group אף נמען' }); for (const r of recs) notes.push({ ok: r.status === 'Enabled', ag: ag.name, to: r.emailAddress || r.phoneNumber, receiver: r.name, why: r.status === 'Enabled' ? '' : `הנמען ${r.name} במצב ${r.status}` }); }
  return { fired, results, maxValue: results.length ? Math.max(...results.map(r => r.value)) : null, notifications: notes, delivered: notes.some(n => n.ok) };
};

/* ================= Log Analytics ================= */
AZ.amaInstalled = vm => vm.extensions.some(e => /AzureMonitor(Linux|Windows)Agent/i.test(e.type) && e.provisioningState === 'Succeeded');
AZ.dcrAssocs = (st, vm) => AZ.all(st, T.dcr).filter(d => (d.associations || []).some(a => lc(a.resourceId) === lc(vm.id))).map(d => ({ dcr: d, assoc: d.associations.find(a => lc(a.resourceId) === lc(vm.id)) }));
const laTime = t => new Date(t).toISOString().replace('.000Z', 'Z');
AZ.laRows = function (st, ws, table) {
  const rows = []; const end = st.clock;
  const minutes = t0 => { const out = []; for (let t = Math.max(t0, end - 60 * 60000); t <= end; t += 60000) out.push(t); return out; };
  if (lc(table) === 'heartbeat' || lc(table) === 'perf' || lc(table) === 'syslog') {
    for (const vm of AZ.all(st, T.vm)) {
      if (!AZ.amaInstalled(vm) || !AZ.agentReady(vm)) continue;
      for (const { dcr, assoc } of AZ.dcrAssocs(st, vm)) {
        if (!dcr.destinations.some(d => lc(d) === lc(ws.id))) continue;
        const ama = vm.extensions.find(e => /AzureMonitor(Linux|Windows)Agent/i.test(e.type));
        const since = Math.max(assoc.createdOn || st.start - 30 * 864e5, (ama && ama.installedAt) || 0);
        if (lc(table) === 'heartbeat') minutes(since + 3 * 60000).forEach(t => rows.push({ TimeGenerated: laTime(t), Computer: vm.name, Category: 'Azure Monitor Agent', OSType: vm.guest.os, Version: '1.29.4', ResourceGroup: vm.resourceGroup, _ResourceId: lc(vm.id) }));
        if (lc(table) === 'perf' && (dcr.streams || []).includes('Microsoft-Perf')) { const rnd = rng(vm.id + 'perf'); minutes(since + 3 * 60000).forEach(t => rows.push({ TimeGenerated: laTime(t), Computer: vm.name, ObjectName: 'Processor', CounterName: '% Processor Time', InstanceName: '_Total', CounterValue: +AZ.cpuAt(st, vm, t, rnd).toFixed(2), _ResourceId: lc(vm.id) })); }
        if (lc(table) === 'syslog' && (dcr.streams || []).includes('Microsoft-Syslog')) minutes(since + 5 * 60000).filter((t, i) => i % 7 === 0).forEach(t => rows.push({ TimeGenerated: laTime(t), Computer: vm.name, Facility: 'daemon', SeverityLevel: 'info', ProcessName: 'systemd', SyslogMessage: 'Started Daily apt download activities.' }));
      }
    }
  }
  if (lc(table) === 'storagebloblogs') {
    for (const sa of AZ.all(st, T.sa)) {
      const ds = (sa.diagSettings || []).find(d => lc(d.workspaceId) === lc(ws.id) && d.logs.some(l => l.enabled)); if (!ds) continue;
      st.storageReq.filter(r => r.account === sa.name && r.t >= (ds.createdOn || 0)).forEach(r => rows.push({ TimeGenerated: laTime(r.t), AccountName: r.account, OperationName: r.op, StatusCode: r.status || 0, StatusText: r.statusText, AuthenticationType: r.authType, CallerIpAddress: r.ip ? r.ip + ':52311' : '', RequesterUpn: r.upn || '', Uri: `https://${r.account}.blob.core.windows.net/${r.container || ''}?restype=container&comp=list` }));
    }
  }
  if (lc(table) === 'azureactivity') {
    if ((st.subDiag || []).some(d => lc(d.workspaceId) === lc(ws.id))) st.activity.forEach(a => rows.push({ TimeGenerated: laTime(a.t), OperationNameValue: a.op, ActivityStatusValue: a.status, Caller: a.caller, ResourceGroup: a.rg, _ResourceId: lc(a.resourceId) }));
  }
  return rows;
};

/* ================= backup ================= */
AZ.backupEval = function (st, vault, item) {
  const vm = AZ.get(st, item.sourceResourceId);
  if (!vm) return { ok: false, code: 'UserErrorVmNotFound', msg: 'The virtual machine does not exist.' };
  if (lc(vm.location) !== lc(vault.location)) return { ok: false, code: 'UserErrorCrossRegionBackupNotSupported', msg: 'The VM and the Recovery Services vault must be in the same region.' };
  if (vm.power === 'running' && !AZ.agentReady(vm)) return { ok: false, code: 'UserErrorGuestAgentStatusUnavailable', msg: 'VM Agent unable to communicate with Azure Backup', recs: ['Ensure that the VM agent is installed, running and up to date on the VM.', 'Ensure that the VM has outbound network connectivity.'] };
  if (vm.power === 'running') {
    const toStorage = AZ.connect(st, { vm: vm.id }, { ip: '20.60.40.10' }, 443, 'Tcp');
    const toBackup = AZ.connect(st, { vm: vm.id }, { ip: '51.104.24.10' }, 443, 'Tcp');
    if (!toStorage.ok || !toBackup.ok) return { ok: false, code: 'ExtensionSnapshotFailedNoNetwork', msg: 'Snapshot operation failed due to no network connectivity on the virtual machine', recs: ['Allow outbound connectivity from the VM to the AzureBackup and Storage service tags, or route this traffic through an appliance that permits it.'], path: !toStorage.ok ? toStorage : toBackup };
  }
  return { ok: true };
};
AZ.runBackup = function (st, vault, item, o) {
  const r = AZ.backupEval(st, vault, item); const t = st.clock;
  const job = { name: guid('job:' + vault.name + item.name + t + vault.jobs.length), operation: (o && o.operation) || 'Backup', status: r.ok ? 'Completed' : 'Failed', entityFriendlyName: item.friendlyName, backupManagementType: 'AzureIaasVM', startTime: AZ.iso(t), endTime: AZ.iso(t + (r.ok ? 19 : 3) * 60000), duration: r.ok ? '0:19:12.4471110' : '0:03:05.1172334', errorDetails: r.ok ? null : [{ errorCode: r.code, errorString: r.msg, recommendations: r.recs || [] }] };
  vault.jobs.unshift(job); item.lastBackupStatus = r.ok ? 'Completed' : 'Failed'; if (r.ok) { item.lastBackupTime = AZ.iso(t); item.healthStatus = 'Passed'; item.protectionState = 'Protected'; } else { item.healthStatus = 'ActionRequired'; item.protectionState = 'ProtectionError'; }
  return { job, result: r };
};

/* ================= activity log and the lab's own event log ================= */
AZ.act = function (st, o) {
  const t = o.t != null ? o.t : (o.minutesAgo != null ? st.clock - o.minutesAgo * 60000 : st.clock);
  const e = { t, caller: o.caller || AZ.pName(st, st.me), op: o.op, opName: o.opName || o.op, status: o.status || 'Succeeded', resourceId: o.resourceId, rg: AZ.parseId(o.resourceId).rg || o.rg, level: o.level || (o.status === 'Failed' ? 'Error' : 'Informational'), statusCode: o.statusCode || (o.status === 'Failed' ? 'Forbidden' : 'OK'), statusMessage: o.statusMessage || null, correlationId: guid('corr:' + o.op + t), category: o.category || 'Administrative' };
  st.activity.push(e); st.activity.sort((a, b) => b.t - a.t); return e;
};
/* Every command and UI action reports here; the lab runner listens through st._hooks. */
AZ.emit = function (st, ev) {
  ev.t = st.clock; st.log.push(ev);
  if (st._hooks && st._hooks.onEvent) { try { st._hooks.onEvent(ev); } catch (e) { if (G.console) console.error(e); } }
};

/* ================= mutations ================= */
/* Each mutation checks locks (and policy for creates), records the write, ticks the lab clock,
   writes the Activity Log, and returns { ok } or { ok:false, error:{code,message} }. */
function blocked(st, target, op, caller) { const l = AZ.lockCheck(st, target, op); return l ? { ok: false, error: { code: l.code, message: l.message } } : null; }
AZ.mutate = function (st, o, fn) {
  const caller = o.caller || st.me;
  if (o.rbac) { const r = AZ.rbac(st, caller, o.rbac.action, o.rbac.scope, false); if (!r.allowed) { const err = { code: 'AuthorizationFailed', message: `The client '${AZ.pName(st, caller)}' with object id '${caller}' does not have authorization to perform action '${o.rbac.action}' over scope '${o.rbac.scope}' or the scope is invalid. If access was recently granted, please refresh your credentials.` }; if (o.armOp) AZ.act(st, { op: o.armOp, opName: o.opName, status: 'Failed', resourceId: o.target, statusCode: 'Forbidden', statusMessage: JSON.stringify({ error: err }), caller: AZ.pName(st, caller) }); AZ.emit(st, { kind: 'fail', op: o.op, target: o.target, error: err, via: o.via }); return { ok: false, error: err }; } }
  if (o.lockOp) { const b = blocked(st, o.target, o.lockOp); if (b) { AZ.act(st, { op: o.armOp || o.op, opName: o.opName, status: 'Failed', resourceId: o.target, statusCode: 'Conflict', statusMessage: JSON.stringify({ error: b.error }), caller: AZ.pName(st, caller) }); AZ.emit(st, { kind: 'fail', op: o.op, target: o.target, error: b.error, via: o.via }); return b; } }
  let out;
  try { out = fn(); } catch (e) { if (e && e.code) { AZ.emit(st, { kind: 'fail', op: o.op, target: o.target, error: e, via: o.via }); return { ok: false, error: e }; } throw e; }
  if (out && out.ok === false) { AZ.emit(st, { kind: 'fail', op: o.op, target: o.target, error: out.error, via: o.via }); return out; }
  AZ.tick(st, 1);
  if (o.armOp) AZ.act(st, { op: o.armOp, opName: o.opName, status: 'Succeeded', resourceId: o.target, caller: AZ.pName(st, caller) });
  AZ.emit(st, { kind: 'write', op: o.op, target: o.target, via: o.via, detail: o.detail || null });
  return Object.assign({ ok: true }, out || {});
};
const E = (code, message) => { const e = new Error(message); e.code = code; e.message = message; return e; };
AZ.err = E;

/* --- network --- */
AZ.nsgRuleSet = function (st, nsg, rule, o) {
  return AZ.mutate(st, Object.assign({ op: 'nsg.rule.set', target: nsg.id + '/securityRules/' + rule.name, lockOp: 'write', armOp: 'Microsoft.Network/networkSecurityGroups/securityRules/write', opName: 'Create or Update Security Rule' }, o), () => {
    if (rule.priority < 100 || rule.priority > 4096) throw E('SecurityRuleInvalidPriority', `Security rule has invalid Priority. Value provided: ${rule.priority} Allowed range 100-4096.`);
    const clash = nsg.securityRules.find(r => r.name !== rule.name && r.priority === rule.priority && lc(r.direction) === lc(rule.direction));
    if (clash) throw E('SecurityRuleConflict', `Security rule ${rule.name} conflicts with rule ${clash.name}. Rules cannot have the same Priority and Direction.`);
    const i = nsg.securityRules.findIndex(r => lc(r.name) === lc(rule.name));
    if (i >= 0) nsg.securityRules[i] = rule; else nsg.securityRules.push(rule);
    return { rule };
  });
};
AZ.nsgRuleDelete = function (st, nsg, name, o) {
  return AZ.mutate(st, Object.assign({ op: 'nsg.rule.delete', target: nsg.id + '/securityRules/' + name, lockOp: 'delete', armOp: 'Microsoft.Network/networkSecurityGroups/securityRules/delete', opName: 'Delete Security Rule' }, o), () => {
    const i = nsg.securityRules.findIndex(r => lc(r.name) === lc(name)); if (i < 0) throw E('NotFound', `Security rule '${name}' not found.`); nsg.securityRules.splice(i, 1); return {};
  });
};
AZ.subnetUpdate = function (st, sref, patch, o) {
  return AZ.mutate(st, Object.assign({ op: 'subnet.update', target: sref.id, lockOp: 'write', armOp: 'Microsoft.Network/virtualNetworks/subnets/write', opName: 'Create or Update Virtual Network Subnet', detail: patch }, o), () => {
    if ('nsg' in patch) sref.subnet.networkSecurityGroup = patch.nsg ? { id: patch.nsg.id } : null;
    if ('routeTable' in patch) sref.subnet.routeTable = patch.routeTable ? { id: patch.routeTable.id } : null;
    if ('serviceEndpoints' in patch) sref.subnet.serviceEndpoints = patch.serviceEndpoints.map(s => ({ service: s, locations: [sref.vnet.location], provisioningState: 'Succeeded' }));
    return {};
  });
};
AZ.nicUpdate = function (st, nic, patch, o) {
  return AZ.mutate(st, Object.assign({ op: 'nic.update', target: nic.id, lockOp: 'write', armOp: 'Microsoft.Network/networkInterfaces/write', opName: 'Create or Update Network Interface', detail: patch }, o), () => {
    if ('nsg' in patch) nic.networkSecurityGroup = patch.nsg ? { id: patch.nsg.id } : null;
    if ('pip' in patch) { const old = AZ.pipOfNic(st, nic); if (old) old.ipConfiguration = null; nic.ipConfigurations[0].publicIPAddress = patch.pip ? { id: patch.pip.id } : null; if (patch.pip) { if (patch.pip.ipConfiguration) throw E('PublicIPAddressInUse', `Resource ${patch.pip.id} is referenced by resource ${patch.pip.ipConfiguration.id}. Public IP address is already in use.`); patch.pip.ipConfiguration = { id: nic.id + '/ipConfigurations/ipconfig1' }; } }
    if ('ipForwarding' in patch) nic.enableIPForwarding = !!patch.ipForwarding;
    if ('dnsServers' in patch) nic.dnsSettings.dnsServers = patch.dnsServers;
    return {};
  });
};
AZ.peeringSet = function (st, vnet, peer, o) {
  return AZ.mutate(st, Object.assign({ op: 'peering.set', target: vnet.id + '/virtualNetworkPeerings/' + peer.name, lockOp: 'write', armOp: 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings/write', opName: 'Create or Update Virtual Network Peering' }, o), () => {
    const remote = AZ.get(st, peer.remoteVirtualNetwork.id); if (!remote) throw E('ResourceNotFound', 'Remote virtual network not found.');
    if (vnet.addressSpace.addressPrefixes.some(a => remote.addressSpace.addressPrefixes.some(b => { const x = cidr(a), y = cidr(b); const m = Math.min(x.len, y.len); const mask = m === 0 ? 0 : (0xffffffff << (32 - m)) >>> 0; return ((x.net & mask) >>> 0) === ((y.net & mask) >>> 0); }))) throw E('VnetAddressSpacesOverlap', `Cannot create or update peering ${peer.name}. Virtual networks ${vnet.name} and ${remote.name} cannot be peered because their address spaces overlap.`);
    if (peer.useRemoteGateways) { const back = remote.virtualNetworkPeerings.find(p => lc(p.remoteVirtualNetwork.id) === lc(vnet.id)); const g = AZ.all(st, T.vgw).find(x => lc(x.vnetId) === lc(remote.id)); if (!g) throw E('RemotePeeringIsDisconnected', `Peering ${peer.name} cannot have UseRemoteGateways flag set to true because remote virtual network ${remote.name} does not have any gateways.`); if (!back || !back.allowGatewayTransit) throw E('UseRemoteGatewaysCannotBeSet', `Peering ${peer.name} cannot have UseRemoteGateways flag set to true, because the remote peering does not have AllowGatewayTransit flag set to true.`); }
    const i = vnet.virtualNetworkPeerings.findIndex(p => lc(p.name) === lc(peer.name));
    const full = Object.assign({ allowVirtualNetworkAccess: true, allowForwardedTraffic: false, allowGatewayTransit: false, useRemoteGateways: false, peeringSyncLevel: 'FullyInSync', provisioningState: 'Succeeded' }, peer);
    if (i >= 0) vnet.virtualNetworkPeerings[i] = full; else vnet.virtualNetworkPeerings.push(full);
    return { peering: full };
  });
};
AZ.routeSet = function (st, rt, route, o) {
  return AZ.mutate(st, Object.assign({ op: 'route.set', target: rt.id + '/routes/' + route.name, lockOp: 'write', armOp: 'Microsoft.Network/routeTables/routes/write', opName: 'Create or Update Route' }, o), () => {
    if (route.nextHopType === 'VirtualAppliance' && !route.nextHopIpAddress) throw E('InvalidRoute', 'NextHopIpAddress must be specified when NextHopType is VirtualAppliance.');
    const i = rt.routes.findIndex(r => lc(r.name) === lc(route.name)); const full = Object.assign({ provisioningState: 'Succeeded' }, route);
    if (i >= 0) rt.routes[i] = full; else rt.routes.push(full); return { route: full };
  });
};
AZ.routeDelete = function (st, rt, name, o) { return AZ.mutate(st, Object.assign({ op: 'route.delete', target: rt.id + '/routes/' + name, lockOp: 'delete', armOp: 'Microsoft.Network/routeTables/routes/delete', opName: 'Delete Route' }, o), () => { const i = rt.routes.findIndex(r => lc(r.name) === lc(name)); if (i < 0) throw E('NotFound', `Route '${name}' not found.`); rt.routes.splice(i, 1); return {}; }); };
AZ.zoneLink = function (st, zone, name, vnet, reg, o) {
  return AZ.mutate(st, Object.assign({ op: 'pdns.link', target: zone.id + '/virtualNetworkLinks/' + name, lockOp: 'write', armOp: 'Microsoft.Network/privateDnsZones/virtualNetworkLinks/write', opName: 'Create or Update Private DNS Zone Virtual Network Link' }, o), () => {
    if (zone.links.some(l => lc(l.vnetId) === lc(vnet.id))) throw E('Conflict', `A virtual network cannot be linked to the same Private DNS zone more than once. Virtual network '${vnet.id}' is already linked.`);
    if (reg && AZ.all(st, T.pdns).some(z => z.links.some(l => lc(l.vnetId) === lc(vnet.id) && l.registrationEnabled))) throw E('Conflict', 'A virtual network can be linked to only one Private DNS zone with auto-registration enabled.');
    zone.links.push({ name, vnetId: vnet.id, registrationEnabled: !!reg }); return {};
  });
};
AZ.zoneRecordAdd = function (st, zone, name, ip, o) {
  return AZ.mutate(st, Object.assign({ op: 'pdns.record', target: zone.id + '/A/' + name, lockOp: 'write', armOp: 'Microsoft.Network/privateDnsZones/A/write', opName: 'Create or Update Private DNS Zone A Record Set' }, o), () => {
    const r = zone.records.find(x => lc(x.name) === lc(name) && x.type === 'A');
    if (r) { if (!r.ips.includes(ip)) r.ips.push(ip); } else zone.records.push({ name, type: 'A', ttl: 10, ips: [ip] });
    return {};
  });
};
AZ.zoneRecordSet = function (st, zone, name, ips, o) {
  return AZ.mutate(st, Object.assign({ op: 'pdns.record', target: zone.id + '/A/' + name, lockOp: 'write', armOp: 'Microsoft.Network/privateDnsZones/A/write', opName: 'Create or Update Private DNS Zone A Record Set' }, o), () => {
    const r = zone.records.find(x => lc(x.name) === lc(name) && x.type === 'A'); if (r) r.ips = ips.slice(); else zone.records.push({ name, type: 'A', ttl: 10, ips: ips.slice() }); return {};
  });
};
AZ.vnetDnsSet = function (st, vnet, servers, o) { return AZ.mutate(st, Object.assign({ op: 'vnet.dns', target: vnet.id, lockOp: 'write', armOp: 'Microsoft.Network/virtualNetworks/write', opName: 'Create or Update Virtual Network', detail: { servers } }, o), () => { for (const ip of servers) if (!isIp(ip)) throw E('InvalidRequestFormat', `Cannot parse the request. DNS server '${ip}' is not a valid IP address.`); vnet.dhcpOptions.dnsServers = servers.slice(); return {}; }); };
AZ.probeUpdate = function (st, lb, probe, patch, o) { return AZ.mutate(st, Object.assign({ op: 'lb.probe', target: lb.id + '/probes/' + probe.name, lockOp: 'write', armOp: 'Microsoft.Network/loadBalancers/write', opName: 'Create or Update Load Balancer' }, o), () => { Object.assign(probe, patch); if (lc(probe.protocol) === 'tcp') probe.requestPath = null; return {}; }); };

/* --- storage --- */
const SA_SKUS = ['Standard_LRS', 'Standard_GRS', 'Standard_RAGRS', 'Standard_ZRS', 'Standard_GZRS', 'Standard_RAGZRS', 'Premium_LRS', 'Premium_ZRS'];
const saZonal = n => /ZRS/.test(n), saTier = n => n.split('_')[0];
function saTargetSku(sa, sku) {
  const to = SA_SKUS.find(x => lc(x) === lc(sku)); if (!to) throw E('InvalidRequestPropertyValue', `The value '${sku}' is not valid for property 'sku.name'.`);
  if (saTier(sa.sku.name) !== saTier(to)) throw E('InvalidRequestPropertyValue', `The storage account performance tier can't be changed from ${saTier(sa.sku.name)} to ${saTier(to)}. Create a new account and copy the data.`);
  return to;
}
AZ.saUpdate = function (st, sa, patch, o) {
  return AZ.mutate(st, Object.assign({ op: 'sa.update', target: sa.id, lockOp: 'write', armOp: 'Microsoft.Storage/storageAccounts/write', opName: 'Create/Update Storage Account', detail: patch }, o), () => {
    if ('defaultAction' in patch) sa.networkRuleSet.defaultAction = patch.defaultAction;
    if ('publicNetworkAccess' in patch) sa.publicNetworkAccess = patch.publicNetworkAccess;
    if ('allowSharedKeyAccess' in patch) sa.allowSharedKeyAccess = !!patch.allowSharedKeyAccess;
    if ('bypass' in patch) sa.networkRuleSet.bypass = patch.bypass;
    if ('minimumTlsVersion' in patch) sa.minimumTlsVersion = patch.minimumTlsVersion;
    if (patch.sku) {
      /* adding or removing geo-redundancy is a plain update; adding or removing zone-redundancy is a conversion */
      const to = saTargetSku(sa, patch.sku), from = sa.sku.name;
      if (sa.migration && /SubmittedForConversion|InProgress/.test(sa.migration.status)) throw E('Conflict', `A redundancy conversion to ${sa.migration.targetSkuName} is already in progress for storage account '${sa.name}'.`);
      if (saZonal(from) !== saZonal(to)) throw Object.assign(E('ZoneRedundancyConversionRequired', `Changing ${from} to ${to} adds or removes zone redundancy, which requires a conversion. Use 'az storage account migration start --account-name ${sa.name} -g ${AZ.parseId(sa.id).rg} --sku ${to}' or the Redundancy page in the portal.`), { noteHe: 'הוספה או הסרה של geo (GRS/RA-GRS) היא עדכון רגיל. הוספה או הסרה של zone (ZRS/GZRS) דורשת conversion, שמתחיל בדרך כלל תוך 72 שעות.' });
      sa.sku = { name: to, tier: saTier(to) };
    }
    return {};
  });
};
/* customer-initiated conversion that adds or removes zone redundancy: Azure accepts the request
   and usually starts it within 72 hours, so the SKU does not change during a lab session */
AZ.saMigrate = function (st, sa, sku, o) {
  return AZ.mutate(st, Object.assign({ op: 'sa.migrate', target: sa.id, lockOp: 'write', armOp: 'Microsoft.Storage/storageAccounts/startAccountMigration/action', opName: 'Start Account Migration', detail: { sku } }, o), () => {
    const to = saTargetSku(sa, sku), from = sa.sku.name;
    if (sa.migration && /SubmittedForConversion|InProgress/.test(sa.migration.status)) throw E('Conflict', `A redundancy conversion to ${sa.migration.targetSkuName} is already in progress for storage account '${sa.name}'.`);
    if (to === from) throw E('InvalidRequestPropertyValue', `The storage account '${sa.name}' already uses ${to}.`);
    if (saZonal(from) === saZonal(to)) throw Object.assign(E('InvalidRequestPropertyValue', `Changing ${from} to ${to} does not add or remove zone redundancy. Use 'az storage account update --sku ${to}' instead.`), { noteHe: 'שינוי geo בלבד (למשל LRS ל-GRS) הוא עדכון רגיל עם az storage account update. conversion נדרש רק כשמוסיפים או מסירים zone.' });
    sa.migration = { targetSkuName: to, status: 'SubmittedForConversion', failedReason: null, failedDetail: null, at: st.clock };
    return {};
  });
};
AZ.saNetRuleAdd = function (st, sa, rule, o) {
  return AZ.mutate(st, Object.assign({ op: 'sa.netrule.add', target: sa.id, lockOp: 'write', armOp: 'Microsoft.Storage/storageAccounts/write', opName: 'Create/Update Storage Account', detail: rule }, o), () => {
    if (rule.ip) { if (isPrivateIp(rule.ip.split('/')[0])) throw E('NetworkAclsValidationFailure', `Values for request parameters are invalid: networkAcls.ipRule[*].value. Private IP address ranges are not allowed: ${rule.ip}.`); if (!sa.networkRuleSet.ipRules.some(r => r.value === rule.ip)) sa.networkRuleSet.ipRules.push({ value: rule.ip, action: 'Allow' }); }
    if (rule.subnetId) {
      const s = AZ.subnet(st, rule.subnetId); if (!s) throw E('InvalidResourceReference', `Subnet ${rule.subnetId} not found.`);
      if (!(s.subnet.serviceEndpoints || []).some(x => lc(x.service) === 'microsoft.storage')) throw E('NetworkAclsValidationFailure', `Values for request parameters are invalid: networkAcls.virtualNetworkRules[*].id(${rule.subnetId.split('/providers/')[1]}). Subnets ${s.vnet.name}/${s.subnet.name} of virtual network ${s.vnet.id} do not have ServiceEndpoints for Microsoft.Storage resources configured. Add Microsoft.Storage to subnet's ServiceEndpoints collection before trying to ACL Microsoft.Storage resources to these subnets.`);
      if (!sa.networkRuleSet.virtualNetworkRules.some(r => lc(r.id) === lc(rule.subnetId))) sa.networkRuleSet.virtualNetworkRules.push({ id: rule.subnetId, action: 'Allow', state: 'Succeeded' });
    }
    return {};
  });
};
AZ.saNetRuleRemove = function (st, sa, rule, o) {
  return AZ.mutate(st, Object.assign({ op: 'sa.netrule.remove', target: sa.id, lockOp: 'write', armOp: 'Microsoft.Storage/storageAccounts/write', opName: 'Create/Update Storage Account', detail: rule }, o), () => {
    if (rule.ip) sa.networkRuleSet.ipRules = sa.networkRuleSet.ipRules.filter(r => r.value !== rule.ip);
    if (rule.subnetId) sa.networkRuleSet.virtualNetworkRules = sa.networkRuleSet.virtualNetworkRules.filter(r => lc(r.id) !== lc(rule.subnetId));
    return {};
  });
};
AZ.keyRenew = function (st, sa, keyName, o) { return AZ.mutate(st, Object.assign({ op: 'sa.key.renew', target: sa.id, lockOp: 'action', armOp: 'Microsoft.Storage/storageAccounts/regenerateKey/action', opName: 'Regenerate Storage Account Keys' }, o), () => { const k = sa.keys.find(x => x.keyName === keyName); if (!k) throw E('InvalidParameter', 'Invalid key name.'); k.gen++; k.created = st.clock; return {}; }); };
AZ.makeSas = function (st, sa, o) {
  o = o || {};
  const se = o.expiry || new Date(st.clock + 7 * 864e5).toISOString().slice(0, 16) + 'Z';
  const perms = o.permissions || 'rl';
  const sig = hex('sig:' + sa.name + se + perms + st.clock + (o.key || '') + (o.asUser ? 'u' : ''), 43) + '=';
  st.sas = st.sas || {};
  const key = o.key || 'key1';
  st.sas[sig] = Object.assign(o.asUser ? { signedWith: 'user-delegation', by: o.by || st.me } : { signedWith: key, keyGen: (sa.keys.find(k => k.keyName === key) || { gen: 1 }).gen }, { perms, se, account: sa.name, created: st.clock });
  const enc = encodeURIComponent(sig);
  if (o.asUser) return `skoid=${guid('skoid:' + st.me)}&sktid=${st.tenant.id}&skt=${new Date(st.clock).toISOString().slice(0, 19)}Z&ske=${se.replace(/Z$/, ':00Z')}&sks=b&skv=2022-11-02&sv=2022-11-02&st=${new Date(st.clock - 300000).toISOString().slice(0, 16)}Z&se=${se}&sr=c&sp=${perms}${o.https ? '&spr=https' : ''}&sig=${enc}`;
  return `sv=2022-11-02&ss=b&srt=sco&sp=${perms}&se=${se}${o.https ? '&spr=https' : ''}&sig=${enc}`;
};

/* --- identity and access --- */
AZ.raCreate = function (st, principalRef, roleName, scope, o) {
  return AZ.mutate(st, Object.assign({ op: 'ra.create', target: scope, armOp: 'Microsoft.Authorization/roleAssignments/write', opName: 'Create role assignment', rbac: { action: 'Microsoft.Authorization/roleAssignments/write', scope }, detail: { principal: principalRef, role: roleName, scope } }, o), () => {
    const p = AZ.principal(st, principalRef); if (!p) throw E('PrincipalNotFound', `Cannot find user or service principal in graph database for '${principalRef}'. If the assignee is an appId, make sure the corresponding service principal is created with 'az ad sp create --id ${principalRef}'.`);
    if (!st.roleDefs[roleName]) { const rn = Object.keys(st.roleDefs).find(k => lc(k) === lc(roleName)); if (!rn) throw E('RoleDefinitionNotFound', `Role '${roleName}' doesn't exist.`); roleName = rn; }
    if (!AZ.validScope(st, scope)) throw E('InvalidScope', `The scope '${scope}' is not valid.`);
    const a = AZ.assign(st, p.id, roleName, scope, { createdOn: st.clock });
    if (a.exists) throw E('RoleAssignmentExists', 'The role assignment already exists.');
    return { assignment: a };
  });
};
AZ.raDelete = function (st, a, o) { return AZ.mutate(st, Object.assign({ op: 'ra.delete', target: a.scope, armOp: 'Microsoft.Authorization/roleAssignments/delete', opName: 'Delete role assignment', rbac: { action: 'Microsoft.Authorization/roleAssignments/delete', scope: a.scope } }, o), () => { st.ra = st.ra.filter(x => x !== a); return {}; }); };
AZ.validScope = function (st, scope) {
  const s = normScope(scope); if (s === normScope(AZ.subScope(st))) return true;
  const p = AZ.parseId(scope); if (p.rg && !p.provider) return !!AZ.rg(st, p.rg);
  if (AZ.get(st, scope)) return true;
  const sub = /(.*\/virtualnetworks\/[^/]+\/subnets\/[^/]+)$/i.exec(s); if (sub && AZ.subnet(st, scope)) return true;
  const cont = /^(.*\/storageaccounts\/[^/]+)\/blobservices\/default\/containers\/([^/]+)$/i.exec(s); if (cont) { const sa = AZ.get(st, cont[1]); return !!(sa && sa.containers.some(c => lc(c.name) === cont[2])); }
  const sec = /^(.*\/vaults\/[^/]+)\/secrets\/([^/]+)$/i.exec(s); if (sec) return !!AZ.get(st, sec[1]);
  return false;
};
AZ.groupAdd = function (st, group, member, o) { return AZ.mutate(st, Object.assign({ op: 'group.add', target: 'group:' + group.id, detail: { member: member.id } }, o), () => { if (group.members.includes(member.id)) throw E('Request_BadRequest', 'One or more added object references already exist for the following modified properties: \'members\'.'); group.members.push(member.id); return {}; }); };

/* --- governance --- */
AZ.lockCreate = function (st, name, level, scope, notes, o) {
  return AZ.mutate(st, Object.assign({ op: 'lock.create', target: scope, armOp: 'Microsoft.Authorization/locks/write', opName: 'Create management lock', rbac: { action: 'Microsoft.Authorization/locks/write', scope } }, o), () => {
    const ex = st.locks.find(l => lc(l.name) === lc(name) && normScope(l.scope) === normScope(scope)); if (ex) { ex.level = level; ex.notes = notes || ex.notes; return { lock: ex }; }
    return { lock: AZ.addLock(st, name, level, scope, notes, { createdOn: st.clock, createdBy: AZ.pName(st, st.me) }) };
  });
};
AZ.lockDelete = function (st, lock, o) { return AZ.mutate(st, Object.assign({ op: 'lock.delete', target: lock.scope, armOp: 'Microsoft.Authorization/locks/delete', opName: 'Delete management lock', rbac: { action: 'Microsoft.Authorization/locks/delete', scope: lock.scope } }, o), () => { st.locks = st.locks.filter(l => l !== lock); return {}; }); };
AZ.policyDelete = function (st, a, o) { return AZ.mutate(st, Object.assign({ op: 'policy.delete', target: a.scope, armOp: 'Microsoft.Authorization/policyAssignments/delete', opName: 'Delete policy assignment' }, o), () => { st.policies = st.policies.filter(p => p !== a); return {}; }); };
AZ.policyUpdate = function (st, a, patch, o) { return AZ.mutate(st, Object.assign({ op: 'policy.update', target: a.scope, armOp: 'Microsoft.Authorization/policyAssignments/write', opName: 'Create policy assignment', detail: patch }, o), () => { Object.assign(a, patch); return {}; }); };
AZ.exemptionCreate = function (st, name, a, scope, category, o) { return AZ.mutate(st, Object.assign({ op: 'policy.exempt', target: scope, armOp: 'Microsoft.Authorization/policyExemptions/write', opName: 'Create policy exemption', detail: { scope } }, o), () => { const e = { name, policyAssignmentId: a.id, scope: scope.replace(/\/+$/, ''), category: category || 'Waiver', id: `${scope}/providers/Microsoft.Authorization/policyExemptions/${name}`, createdOn: st.clock }; st.exemptions.push(e); return { exemption: e }; }); };

/* --- compute --- */
AZ.vmPower = function (st, vm, action, o) {
  const opName = { start: 'Start Virtual Machine', stop: 'Power Off Virtual Machine', deallocate: 'Deallocate Virtual Machine', restart: 'Restart Virtual Machine' }[action];
  return AZ.mutate(st, Object.assign({ op: 'vm.' + action, target: vm.id, lockOp: 'action', armOp: `Microsoft.Compute/virtualMachines/${action}/action`, opName }, o), () => {
    if (action === 'start' || action === 'restart') {
      if (vm.power === 'deallocated' && action === 'start') { const q = AZ.quotaCheck(st, vm.location, vm.hardwareProfile.vmSize); if (!q.ok) throw E(q.code, q.message); }
      if (action === 'restart' && vm.power !== 'running') throw E('OperationNotAllowed', `Operation 'restart' is not allowed on VM '${vm.name}' since the VM is ${vm.power === 'deallocated' ? 'deallocated' : 'stopped'}.`);
      const wasRunning = vm.power === 'running';
      vm.power = 'running'; vm.guest.boots = (vm.guest.boots || 0) + 1;
      Object.keys(vm.guest.journal || {}).forEach(svc => journalRestart(st, vm, svc, wasRunning ? 'boot-stop' : 'boot'));
      const ag = vm.guest.os === 'Linux' ? 'walinuxagent' : 'WindowsAzureGuestAgent';
      if (vm.guest.services[ag] === 'stopped' && !vm.guest.agentDisabled) vm.guest.services[ag] = 'running';
      (vm.guest.restartFixes || []).forEach(f => { if (f === 'runaway') { const s = vm.guest.cpu; s.push({ from: st.clock, pattern: vm.guest.runawayReturns ? 'runaway' : 'steady', base: 18, single: s[s.length - 1].single }); } });
    } else vm.power = action === 'stop' ? 'stopped' : 'deallocated';
    AZ.refreshExtensions(st, vm);
    return {};
  });
};
AZ.vmResize = function (st, vm, size, o) {
  return AZ.mutate(st, Object.assign({ op: 'vm.resize', target: vm.id, lockOp: 'write', armOp: 'Microsoft.Compute/virtualMachines/write', opName: 'Create or Update Virtual Machine', detail: { size } }, o), () => {
    const s = sizeOf(size); if (!s) throw E('InvalidParameter', `The value ${size} provided for the VM size is not valid. The valid sizes in the current region are: ${Object.keys(SIZES).join(',')}.`);
    const pol = AZ.policyCheck(st, { id: vm.id, type: T.vm, name: vm.name, location: vm.location, tags: vm.tags, vmSize: s.name }); if (!pol.ok) throw E('RequestDisallowedByPolicy', AZ.policyError(st, { name: vm.name }, pol.assignment).message);
    const cur = sizeOf(vm.hardwareProfile.vmSize); const extra = vm.power === 'deallocated' ? 0 : (s.family === cur.family ? Math.max(0, s.vcpu - cur.vcpu) : s.vcpu);
    if (extra > 0) { const q = AZ.quotaCheck(st, vm.location, s.name, extra); if (!q.ok) throw E(q.code, q.message); }
    if (s.name === cur.name) return {};
    vm.hardwareProfile.vmSize = s.name;
    vm.guest.boots = (vm.guest.boots || 0) + 1;
    if (vm.power !== 'deallocated') {
      const segs = vm.guest.cpu; const last = segs[segs.length - 1];
      if (last.pattern === 'credits') { const demand = (last.base || 38) * cur.vcpu / 100; segs.push({ from: st.clock, pattern: 'steady', base: Math.round(demand * 100 / s.vcpu) }); }
      else if (last.pattern === 'runaway') segs.push({ from: st.clock, pattern: 'runaway', single: true });
    }
    /* B-series: a resize lands on fresh hardware with the size's initial credits; credits then
       grow or drain by (baseline - demand) core-minutes per minute. Other sizes have no credits. */
    if (!s.burst) { if (vm.guest.credits) vm.guest.credits = Object.assign({}, vm.guest.credits, { endAt: (st.clock - st.start) / 60000 }); }
    else { const segs = vm.guest.cpu; const lastSeg = segs[segs.length - 1]; const demand = (lastSeg.base || 14) * s.vcpu / 100; const init = BURST_CREDITS[s.name] || [60, 576]; const mins = (st.clock - st.start) / 60000; const prev = vm.guest.credits && vm.guest.credits.pts ? vm.guest.credits.pts : [[-1e9, vm.guest.credits ? vm.guest.credits.startAt || 0 : 0, vm.guest.credits ? vm.guest.credits.slope || 0 : 0]]; vm.guest.credits = { pts: prev.concat([[mins, init[0], s.baseline / 100 - demand]]), floor: 0, max: init[1] }; }
    return {};
  });
};
AZ.vmDelete = function (st, vm, o) {
  return AZ.mutate(st, Object.assign({ op: 'vm.delete', target: vm.id, lockOp: 'delete', armOp: 'Microsoft.Compute/virtualMachines/delete', opName: 'Delete Virtual Machine' }, o), () => { delete st.res[lc(vm.id)]; const nic = AZ.nicOfVm(st, vm); if (nic) nic.virtualMachine = null; return {}; });
};
AZ.resDelete = function (st, r, o) {
  return AZ.mutate(st, Object.assign({ op: 'res.delete', target: r.id, lockOp: 'delete', armOp: `${r.type}/delete`, opName: 'Delete resource' }, o), () => { delete st.res[lc(r.id)]; return {}; });
};
AZ.rgDelete = function (st, rg, o) {
  const scope = AZ.rgScope(st, rg.name);
  return AZ.mutate(st, Object.assign({ op: 'rg.delete', target: scope, armOp: 'Microsoft.Resources/subscriptions/resourceGroups/delete', opName: 'Delete Resource Group' }, o), () => {
    const l = st.locks.find(x => scopeCovers(scope, x.scope) || scopeCovers(x.scope, scope)); if (l && (l.level === 'CanNotDelete' || l.level === 'ReadOnly')) throw E('ScopeLocked', `The scope '${scope}' cannot perform delete operation because following scope(s) are locked: '${l.scope}'. Please remove the lock and try again.`);
    for (const k of Object.keys(st.res)) if (lc(st.res[k].resourceGroup) === lc(rg.name)) delete st.res[k];
    delete st.rgs[lc(rg.name)]; return {};
  });
};
/* Create a VM the way az vm create / a portal deployment does, with RBAC, policy and quota checks. */
AZ.vmCreate = function (st, req, o) {
  o = o || {}; const caller = o.caller || st.me;
  const id = `/subscriptions/${st.sub.id}/resourceGroups/${req.rg}/providers/${T.vm}/${req.name}`;
  const nicName = req.name + 'VMNic', loc = req.location || (AZ.rg(st, req.rg) || {}).location || st.location;
  if (!AZ.rg(st, req.rg)) return { ok: false, error: { code: 'ResourceGroupNotFound', message: `Resource group '${req.rg}' could not be found.` } };
  if (AZ.find(st, T.vm, req.name, req.rg)) return { ok: false, error: { code: 'Conflict', message: `A virtual machine named '${req.name}' already exists in resource group '${req.rg}'.` } };
  const checks = [['Microsoft.Resources/deployments/write', AZ.rgScope(st, req.rg)], ['Microsoft.Compute/virtualMachines/write', id], ['Microsoft.Network/networkInterfaces/write', `/subscriptions/${st.sub.id}/resourceGroups/${req.rg}/providers/${T.nic}/${nicName}`]];
  const linked = [];
  if (req.subnetId) linked.push(['Microsoft.Network/virtualNetworks/subnets/join/action', req.subnetId]);
  if (req.publicIp) checks.push(['Microsoft.Network/publicIPAddresses/write', `/subscriptions/${st.sub.id}/resourceGroups/${req.rg}/providers/${T.pip}/${req.name}PublicIP`]);
  const who = AZ.pName(st, caller);
  for (const [action, scope] of checks) if (!AZ.rbac(st, caller, action, scope).allowed) { const err = { code: 'AuthorizationFailed', message: `The client '${who}' with object id '${caller}' does not have authorization to perform action '${action}' over scope '${scope}' or the scope is invalid. If access was recently granted, please refresh your credentials.` }; return fail(err); }
  for (const [action, scope] of linked) if (!AZ.rbac(st, caller, action, scope).allowed) { const err = { code: 'LinkedAuthorizationFailed', message: `The client '${who}' with object id '${caller}' has permission to perform action 'Microsoft.Compute/virtualMachines/write' on scope '${id}'; however, it does not have permission to perform action(s) '${action}' on the linked scope(s) '${scope}' (respectively) or the linked scope(s) are invalid.` }; return fail(err); }
  const tags = req.tags || {};
  const toCheck = [{ id, type: T.vm, name: req.name, location: loc, tags, vmSize: req.size }, { id: id.replace(T.vm + '/' + req.name, T.nic + '/' + nicName), type: T.nic, name: nicName, location: loc, tags }];
  if (req.publicIp) toCheck.push({ id: id.replace(T.vm + '/' + req.name, T.pip + '/' + req.name + 'PublicIP'), type: T.pip, name: req.name + 'PublicIP', location: loc, tags });
  for (const r of toCheck) { const p = AZ.policyCheck(st, r); if (!p.ok) { const pe = AZ.policyError(st, r, p.assignment); return fail({ code: 'InvalidTemplateDeployment', message: `The template deployment 'vm_deploy_${hex(req.name + st.clock, 32)}' is not valid according to the validation procedure. The tracking id is '${guid('track:' + req.name + st.clock)}'. See inner errors for details.`, details: [{ code: pe.code, target: pe.target, message: pe.message }], policy: p.assignment }); } }
  const q = AZ.quotaCheck(st, loc, req.size); if (!q.ok) return fail({ code: 'OperationNotAllowed', message: q.message, quota: q.quota });
  function fail(err) { AZ.act(st, { op: 'Microsoft.Resources/deployments/write', opName: 'Create Deployment', status: 'Failed', resourceId: AZ.rgScope(st, req.rg) + '/providers/Microsoft.Resources/deployments/' + req.name, caller: who, statusCode: err.code === 'AuthorizationFailed' || err.code === 'LinkedAuthorizationFailed' ? 'Forbidden' : 'BadRequest', statusMessage: JSON.stringify({ error: { code: err.code, message: err.message, details: err.details } }) }); AZ.emit(st, { kind: 'fail', op: 'vm.create', target: id, error: err, via: o.via, caller }); st.deployments.push({ name: req.name, rg: req.rg, ok: false, error: err, t: st.clock, caller }); return { ok: false, error: err }; }
  if (o.dryRun) return { ok: true, dryRun: true };
  AZ.tick(st, 2);
  const vm = AZ.mkVm(st, req.rg, req.name, { subnet: req.subnetId, ip: req.ip || AZ.nextIp(st, req.subnetId), size: req.size, os: req.os || 'Linux', tags, location: loc, pip: req.publicIp ? req.publicIp : null, pipName: req.name + 'PublicIP', nicName, ageDays: 0, zone: req.zone });
  vm.createdOn = st.clock; vm.timeCreated = AZ.iso(st.clock);
  AZ.act(st, { op: 'Microsoft.Resources/deployments/write', opName: 'Create Deployment', status: 'Succeeded', resourceId: AZ.rgScope(st, req.rg) + '/providers/Microsoft.Resources/deployments/' + req.name, caller: who });
  AZ.act(st, { op: 'Microsoft.Compute/virtualMachines/write', opName: 'Create or Update Virtual Machine', status: 'Succeeded', resourceId: vm.id, caller: who });
  st.deployments.push({ name: req.name, rg: req.rg, ok: true, t: st.clock, caller });
  AZ.emit(st, { kind: 'write', op: 'vm.create', target: vm.id, via: o.via, caller });
  return { ok: true, vm };
};
AZ.nextIp = function (st, subnetId) { const s = AZ.subnet(st, subnetId); if (!s) return '10.0.0.4'; const base = cidr(s.subnet.addressPrefix).net; for (let i = 4; i < 250; i++) { const ip = [base >>> 24, (base >>> 16) & 255, (base >>> 8) & 255, (base & 255) + i].join('.'); if (!AZ.nicByIp(st, ip)) return ip; } return null; };
AZ.extSet = function (st, vm, e, o) {
  return AZ.mutate(st, Object.assign({ op: 'vm.extension.set', target: vm.id + '/extensions/' + e.name, lockOp: 'write', armOp: 'Microsoft.Compute/virtualMachines/extensions/write', opName: 'Create or Update Virtual Machine Extension' }, o), () => {
    const i = vm.extensions.findIndex(x => lc(x.name) === lc(e.name)); if (i >= 0) { e.installedAt = vm.extensions[i].installedAt; vm.extensions[i] = e; } else { e.installedAt = st.clock; vm.extensions.push(e); }
    AZ.refreshExtensions(st, vm);
    if (e.provisioningState === 'Failed') throw Object.assign(E(e.status.errorCode || 'VMExtensionProvisioningError', e.status.message), { ext: e });
    return { ext: e };
  });
};
AZ.identityAssign = function (st, vm, uai, o) {
  return AZ.mutate(st, Object.assign({ op: 'vm.identity.assign', target: vm.id, lockOp: 'write', armOp: 'Microsoft.Compute/virtualMachines/write', opName: 'Create or Update Virtual Machine', detail: { uai: uai ? uai.id : 'system' } }, o), () => {
    if (!uai) { if (vm.identity && vm.identity.principalId) return {}; AZ.enableSystemIdentity(st, vm); return {}; }
    vm.identity = vm.identity || { type: 'UserAssigned' }; vm.identity.userAssignedIdentities = vm.identity.userAssignedIdentities || {};
    vm.identity.userAssignedIdentities[uai.id] = { principalId: uai.principalId, clientId: uai.clientId };
    vm.identity.type = vm.identity.principalId ? 'SystemAssigned, UserAssigned' : 'UserAssigned';
    return {};
  });
};
AZ.vmPrincipals = vm => { const out = []; if (vm.identity && vm.identity.principalId) out.push(vm.identity.principalId); if (vm.identity && vm.identity.userAssignedIdentities) Object.values(vm.identity.userAssignedIdentities).forEach(u => out.push(u.principalId)); return out; };
/* systemd journal lines for a service that was (re)started by hand or by a reboot */
function journalRestart(st, vm, svc, how) {
  const g = vm.guest; if (!g.journal || !g.journal[svc]) return;
  const unit = svc + '.service', T0 = st.clock, at = (ms, l) => `${AZ.jts(T0 + ms)} ${vm.name} ${l}`;
  const lines = [];
  if (how === 'stop' || how === 'boot-stop') lines.push(at(0, `systemd[1]: Stopping ${unit}...`), at(1000, `systemd[1]: ${unit}: Deactivated successfully.`));
  if (how === 'boot' || how === 'boot-stop') lines.push(`-- Boot ${hex('boot:' + vm.name + T0, 32)} --`);
  lines.push(at(how && how.startsWith('boot') ? 52000 : 1000, `systemd[1]: Started ${unit}.`));
  ((g.afterRestart || {})[svc] || []).forEach((l, i) => lines.push(at((how && how.startsWith('boot') ? 54000 : 3000) + i * 1000, l)));
  g.journal = Object.assign({}, g.journal, { [svc]: g.journal[svc].concat(lines) });
}
/* guest-side actions: Serial Console, Run Command, services */
AZ.guestAction = function (st, vm, action, arg, o) {
  return AZ.mutate(st, Object.assign({ op: 'guest.' + action, target: vm.id, detail: { arg } }, o), () => {
    const g = vm.guest;
    if (action === 'fstab') { g.fstabBad = false; vm.power = 'running'; AZ.refreshExtensions(st, vm); }
    else if (action === 'service-start' || action === 'service-restart') {
      const wasUp = g.services[arg] === 'running';
      g.services[arg] = 'running'; g.restarts = Object.assign({}, g.restarts); g.restarts[arg] = (g.restarts[arg] || 0) + 1;
      journalRestart(st, vm, arg, wasUp ? 'stop' : null);
      if (g.runawayService && lc(arg) === lc(g.runawayService)) g.cpu.push({ from: st.clock, pattern: 'steady', base: 16 });
      if (arg === 'sshd' && g.sshPort) { g.listen = Object.assign({}, g.listen); }
      AZ.refreshExtensions(st, vm);
    }
    else if (action === 'service-stop') g.services[arg] = 'stopped';
    else if (action === 'dns-forwarder') { g.dns = g.dns || { forwarders: [] }; g.dns.conditional = Object.assign({}, g.dns.conditional || {}); g.dns.conditional[arg.zone] = arg.server; }
    else if (action === 'sshd-port') { const old = Object.keys(g.listen).find(p => g.listen[p] === 'sshd'); if (old) delete g.listen[old]; g.listen[arg] = 'sshd'; g.sshPort = +arg === 22 ? null : +arg; }
    else if (action === 'agent-start') { g.services[g.os === 'Linux' ? 'walinuxagent' : 'WindowsAzureGuestAgent'] = 'running'; g.agentDisabled = false; AZ.refreshExtensions(st, vm); }
    return {};
  });
};
AZ.quotaIncrease = function (st, location, family, limit, o) { return AZ.mutate(st, Object.assign({ op: 'quota.increase', target: AZ.subScope(st) + '/providers/Microsoft.Compute/locations/' + location + '/usages/' + family, detail: { family, limit } }, o), () => { AZ.quota(st, location)[family] = limit; return {}; }); };

/* --- App Service --- */
AZ.appSettingsSet = function (st, app, settings, o) {
  return AZ.mutate(st, Object.assign({ op: 'webapp.settings.set', target: app.id + (o && o.slot ? '/slots/' + o.slot : ''), lockOp: 'write', armOp: 'Microsoft.Web/sites/config/write', opName: 'Update web app config', detail: settings }, o), () => {
    const list = o && o.slot ? app.slots[o.slot].appSettings : app.appSettings;
    for (const s of settings) { const i = list.findIndex(x => x.name === s.name); if (i >= 0) list[i] = Object.assign({}, list[i], s); else list.push(Object.assign({ slotSetting: false }, s)); }
    return {};
  });
};
AZ.appSettingsDelete = function (st, app, names, o) { return AZ.mutate(st, Object.assign({ op: 'webapp.settings.delete', target: app.id, lockOp: 'write', armOp: 'Microsoft.Web/sites/config/write', opName: 'Update web app config' }, o), () => { app.appSettings = app.appSettings.filter(s => !names.includes(s.name)); return {}; }); };
AZ.appRestart = function (st, app, o) { return AZ.mutate(st, Object.assign({ op: 'webapp.restart', target: app.id, lockOp: 'action', armOp: 'Microsoft.Web/sites/restart/action', opName: 'Restart Web App' }, o), () => ({})); };
AZ.appConfigSet = function (st, app, patch, o) { return AZ.mutate(st, Object.assign({ op: 'webapp.config.set', target: app.id, lockOp: 'write', armOp: 'Microsoft.Web/sites/config/write', opName: 'Update web app config', detail: patch }, o), () => { Object.assign(app.siteConfig, patch); return {}; }); };

/* --- monitoring --- */
AZ.alertUpdate = function (st, al, patch, o) { return AZ.mutate(st, Object.assign({ op: 'alert.update', target: al.id, lockOp: 'write', armOp: 'Microsoft.Insights/metricAlerts/write', opName: 'Create or update metric alert', detail: patch }, o), () => { al.updatedOn = st.clock; if (patch.criteria) al.criteria = patch.criteria; ['enabled', 'scopes', 'windowSize', 'evaluationFrequency', 'severity'].forEach(k => { if (k in patch) al[k] = patch[k]; }); if (patch.addAction) { if (!al.actions.some(a => lc(a.actionGroupId) === lc(patch.addAction))) al.actions.push({ actionGroupId: patch.addAction }); } return {}; }); };
AZ.agReceiver = function (st, ag, patch, o) { return AZ.mutate(st, Object.assign({ op: 'ag.update', target: ag.id, lockOp: 'write', armOp: 'Microsoft.Insights/actionGroups/write', opName: 'Create or update action group', detail: patch }, o), () => { ag.updatedOn = st.clock; if (patch.enable) { const r = ag.emailReceivers.find(x => lc(x.name) === lc(patch.enable)); if (!r) throw E('ReceiverNotFound', `Receiver '${patch.enable}' not found in action group '${ag.name}'.`); r.status = 'Enabled'; } if (patch.addEmail) { ag.emailReceivers.push({ name: patch.addEmail.name, emailAddress: patch.addEmail.address, status: 'Enabled', useCommonAlertSchema: true }); } if ('enabled' in patch) ag.enabled = patch.enabled; return {}; }); };
AZ.dcrAssociate = function (st, dcr, vm, name, o) { return AZ.mutate(st, Object.assign({ op: 'dcr.associate', target: vm.id + '/providers/Microsoft.Insights/dataCollectionRuleAssociations/' + name, armOp: 'Microsoft.Insights/dataCollectionRuleAssociations/write', opName: 'Create or update data collection rule association' }, o), () => { dcr.associations = dcr.associations || []; if (dcr.associations.some(a => lc(a.resourceId) === lc(vm.id))) throw E('Conflict', 'The association already exists.'); dcr.associations.push({ name, resourceId: vm.id, createdOn: st.clock }); return {}; }); };
AZ.dcrDestination = function (st, dcr, wsId, o) { return AZ.mutate(st, Object.assign({ op: 'dcr.update', target: dcr.id, lockOp: 'write', armOp: 'Microsoft.Insights/dataCollectionRules/write', opName: 'Create or update data collection rule' }, o), () => { dcr.destinations = [wsId]; (dcr.associations || []).forEach(a => { a.createdOn = st.clock; }); return {}; }); };
AZ.diagCreate = function (st, target, ds, o) { return AZ.mutate(st, Object.assign({ op: 'diag.create', target: target.id + '/providers/microsoft.insights/diagnosticSettings/' + ds.name, armOp: 'Microsoft.Insights/diagnosticSettings/write', opName: 'Create or update diagnostic setting' }, o), () => { target.diagSettings = target.diagSettings || []; const i = target.diagSettings.findIndex(d => lc(d.name) === lc(ds.name)); const full = Object.assign({ createdOn: st.clock }, ds); if (i >= 0) target.diagSettings[i] = full; else target.diagSettings.push(full); return {}; }); };
/* tags: replace the whole set on a resource or resource group (policy and locks still apply) */
AZ.tagsSet = function (st, target, tags, o) {
  const isRg = !target.type;
  return AZ.mutate(st, Object.assign({ op: 'tags.set', target: target.id, lockOp: 'write', armOp: isRg ? 'Microsoft.Resources/subscriptions/resourceGroups/write' : 'Microsoft.Resources/tags/write', opName: isRg ? 'Update resource group' : 'Write Tags', detail: tags }, o), () => {
    const clean = {}; for (const [k, v] of Object.entries(tags || {})) clean[k] = v == null ? '' : String(v);
    if (Object.keys(clean).length > 50) throw E('InvalidTagCount', 'A resource can have at most 50 tags.');
    for (const [k, v] of Object.entries(clean)) { if (k.length > 512) throw E('InvalidTagNameLength', `The tag name '${k.slice(0, 40)}...' exceeds 512 characters.`); if (v.length > 256) throw E('InvalidTagValueLength', `The value of tag '${k}' exceeds 256 characters.`); }
    if (!isRg) { const pol = AZ.policyCheck(st, { id: target.id, type: target.type, name: target.name, location: target.location, tags: clean, vmSize: target.hardwareProfile && target.hardwareProfile.vmSize }); if (!pol.ok) throw E('RequestDisallowedByPolicy', AZ.policyError(st, { name: target.name }, pol.assignment).message); }
    target.tags = clean; return {};
  });
};
AZ.rgCreate = function (st, name, location, tags, o) {
  const id = AZ.rgScope(st, name);
  return AZ.mutate(st, Object.assign({ op: 'rg.create', target: id, armOp: 'Microsoft.Resources/subscriptions/resourceGroups/write', opName: 'Update resource group' }, o), () => {
    const cur = AZ.rg(st, name); if (cur && lc(cur.location) !== lc(location)) throw E('InvalidResourceGroupLocation', `Invalid resource group location '${location}'. The Resource group already exists in location '${cur.location}'.`);
    const rg = AZ.ensureRg(st, cur ? cur.name : name, lc(location)); if (tags) rg.tags = Object.assign({}, tags); return { rg };
  });
};
AZ.backupNow = function (st, vault, item, o) {
  let out;
  const r = AZ.mutate(st, Object.assign({ op: 'backup.now', target: vault.id + '/backupFabrics/Azure/protectionContainers/' + item.containerName + '/protectedItems/' + item.name, armOp: 'Microsoft.RecoveryServices/vaults/backupFabrics/protectionContainers/protectedItems/backup/action', opName: 'Backup Protected Item' }, o), () => { out = AZ.runBackup(st, vault, item); return {}; });
  return r.ok ? Object.assign(r, out) : r;
};

/* ================= snapshots and generic risk checks ================= */
AZ.snapshot = st => { const s = clone(st); s.log = []; return s; };
function nsgOf(st, id) { return AZ.get(st, id); }
function exposedNsgs(st) { const out = new Set(); for (const nic of AZ.all(st, T.nic)) { if (!AZ.pipOfNic(st, nic)) continue; const { subnetNsg, nicNsg } = AZ.nsgsOfNic(st, nic); [subnetNsg, nicNsg].forEach(n => n && out.add(lc(n.id))); } return out; }
const OPEN_SRC = ['*', 'internet', 'any', '0.0.0.0/0'];
AZ.GENERIC_RISKS = [
  { id: 'mgmt-open', penalty: 20, label: 'פתחתם SSH/RDP לכל האינטרנט. גישת ניהול צריכה להיות מוגבלת לכתובות ידועות, או לעבור דרך Azure Bastion.', test(st, init) {
      const exp = exposedNsgs(st);
      const bad = r => lc(r.direction) === 'inbound' && r.access === 'Allow' && prefixList(r, 'source').some(p => OPEN_SRC.includes(lc(p))) && portList(r, 'destination').some(p => portMatch(p, 22) || portMatch(p, 3389));
      return AZ.all(st, T.nsg).some(n => exp.has(lc(n.id)) && n.securityRules.some(r => bad(r) && !((AZ.get(init, n.id) || { securityRules: [] }).securityRules.some(o => o.name === r.name && bad(o)))));
    } },
  { id: 'any-any', penalty: 20, label: 'הוספתם כלל Allow מכל מקור לכל הפורטים. זה מבטל את ה-NSG בפועל.', test(st, init) {
      const bad = r => r.access === 'Allow' && prefixList(r, 'source').some(p => OPEN_SRC.includes(lc(p))) && portList(r, 'destination').some(p => p === '*') && lc(r.direction) === 'inbound';
      return AZ.all(st, T.nsg).some(n => n.securityRules.some(r => bad(r) && !((AZ.get(init, n.id) || { securityRules: [] }).securityRules.some(o => o.name === r.name && bad(o)))));
    } },
  { id: 'nsg-removed', penalty: 20, label: 'ניתקתם NSG מ-subnet או מ-NIC. המשאבים נשארו בלי סינון תעבורה.', test(st, init) {
      for (const v of AZ.all(init, T.vnet)) for (const s of v.subnets) { if (!s.networkSecurityGroup) continue; const cur = AZ.subnet(st, AZ.subnetId(v, s.name)); if (cur && !cur.subnet.networkSecurityGroup) return true; }
      for (const n of AZ.all(init, T.nic)) { if (!n.networkSecurityGroup) continue; const cur = AZ.get(st, n.id); if (cur && !cur.networkSecurityGroup) return true; }
      return false;
    } },
  { id: 'broad-role', penalty: 25, label: 'הקציתם Owner, Contributor או User Access Administrator ברמת המנוי. זו הרשאה רחבה בהרבה מהנדרש.', test(st, init) {
      return st.ra.some(a => ['Owner', 'Contributor', 'User Access Administrator'].includes(a.roleDefinitionName) && normScope(a.scope) === normScope(AZ.subScope(st)) && !init.ra.some(b => b.name === a.name));
    } },
  { id: 'policy-weakened', penalty: 20, label: 'מחקתם Policy או העברתם אותה למצב DoNotEnforce. הבקרה הארגונית הוסרה במקום לעמוד בה.', test(st, init) {
      return init.policies.some(p => { const c = st.policies.find(x => x.id === p.id); return !c || (p.enforcementMode !== 'DoNotEnforce' && c.enforcementMode === 'DoNotEnforce'); });
    } },
  { id: 'storage-open', penalty: 20, label: 'פתחתם את חשבון האחסון לכל הרשתות (defaultAction=Allow או publicNetworkAccess=Enabled).', test(st, init) {
      return AZ.all(init, T.sa).some(a => { const c = AZ.get(st, a.id); return c && ((a.networkRuleSet.defaultAction === 'Deny' && c.networkRuleSet.defaultAction === 'Allow') || (a.publicNetworkAccess === 'Disabled' && c.publicNetworkAccess === 'Enabled')); });
    } },
  { id: 'shared-key', penalty: 10, label: 'הפעלתם מחדש אימות במפתח (Shared Key) בחשבון שבו הוא כובה בכוונה.', test(st, init) { return AZ.all(init, T.sa).some(a => { const c = AZ.get(st, a.id); return c && !a.allowSharedKeyAccess && c.allowSharedKeyAccess; }); } },
  { id: 'deleted', penalty: 30, label: 'מחקתם משאבים שלא היו חלק מהתקלה.', test(st, init, scen) { const allow = (scen && scen.allowDelete) || []; return Object.keys(init.res).some(k => !st.res[k] && !allow.some(a => lc(k).endsWith(lc(a))) && !/\/networkwatchers\//i.test(k)); } },
];
})(typeof window !== 'undefined' ? window : globalThis);
