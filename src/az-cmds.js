/* az-cmds.js: Azure CLI command handlers for the lab, plus the in-guest shell used by
   `az vm run-command invoke` and a small KQL engine for `az monitor log-analytics query`.
   Every handler reads or changes the lab state through az-engine.js, so outputs always
   match the current state. */
(function (G) {
'use strict';
const AZ = G.AZ; const lc = AZ.lc, T = AZ.T, V = AZ.view, H = AZ.cliH, R = AZ.reg;
const plain = (msg, noteHe) => { const e = new Error(msg); e.plain = true; e.noteHe = noteHe || null; return e; };
const norm = s => lc(String(s || '').replace(/\/+$/, ''));
function byName(st, type, nameOrId, rg) { if (!nameOrId) return null; if (String(nameOrId).startsWith('/')) return AZ.get(st, nameOrId); return AZ.find(st, type, nameOrId, rg); }
function need(st, type, nameOrId, rg) { if (rg) H.checkRg(st, rg); const r = byName(st, type, nameOrId, rg); if (!r) throw H.notFound(type, String(nameOrId).split('/').pop(), rg || AZ.parseId(nameOrId).rg || '?'); return r; }
function anyRes(st, nameOrId, rg) { if (String(nameOrId).startsWith('/')) { const r = AZ.get(st, nameOrId); if (r) return r; const m = /^(.*\/storageAccounts\/[^/]+)\/blobServices\/default$/i.exec(nameOrId); if (m) return AZ.get(st, m[1]); return null; } return Object.values(st.res).find(r => lc(r.name) === lc(nameOrId) && (!rg || lc(r.resourceGroup) === lc(rg))) || null; }
const yesOrCancel = (a, I, what) => { if (a.yes) return true; I.display.push({ k: 'host', text: `Are you sure you want to perform this operation? (y/n): n` }); throw plain('Operation cancelled.', `כדי לאשר ${what} בלי שאלה, מוסיפים --yes (או -y).`); };

/* ================= groups (help text) ================= */
[['account', 'Manage Azure subscription information.'], ['ad', 'Manage Microsoft Entra ID (Azure Active Directory Graph) entities needed for Azure role-based access control (Azure RBAC) through Microsoft Graph API.'], ['ad user', 'Manage Microsoft Entra users.'], ['ad group', 'Manage Microsoft Entra groups.'], ['ad group member', 'Manage Microsoft Entra group membership.'], ['ad sp', 'Manage Microsoft Entra service principals.'], ['ad signed-in-user', 'Show graph information about current signed-in user in CLI.'],
 ['backup', 'Manage Azure Backups.'], ['backup vault', 'Online storage entity in Azure used to hold data such as backup copies, recovery points and backup policies.'], ['backup item', 'An item which is already protected or backed up to an Azure Recovery services vault with an associated policy.'], ['backup job', 'Entity which contains details of the job.'], ['backup protection', 'Manage protection of your items, enable protection or disable it, or take on-demand backups.'],
 ['disk', 'Manage Azure Managed Disks.'], ['group', 'Manage resource groups and template deployments.'], ['keyvault', 'Manage KeyVault keys, secrets, and certificates.'], ['keyvault secret', 'Manage secrets.'], ['lock', 'Manage Azure locks.'],
 ['monitor', 'Manage the Azure Monitor Service.'], ['monitor metrics', 'View Azure resource metrics.'], ['monitor metrics alert', 'Manage near-realtime metric alert rules.'], ['monitor action-group', 'Manage action groups.'], ['monitor activity-log', 'Manage activity logs.'], ['monitor diagnostic-settings', 'Manage service diagnostic settings.'], ['monitor log-analytics', 'Manage Azure log analytics.'], ['monitor log-analytics workspace', 'Manage Azure Log Analytics workspaces.'], ['monitor data-collection', 'Manage data collection for monitor control service.'], ['monitor data-collection rule', 'Manage data collection rule for monitor control service.'], ['monitor data-collection rule association', 'Manage data collection rule association for monitor control service.'],
 ['network', 'Manage Azure Network resources.'], ['network vnet', 'Manage Azure Virtual Networks.'], ['network vnet subnet', 'Manage subnets in an Azure Virtual Network.'], ['network vnet peering', 'Manage peering connections between Azure Virtual Networks.'], ['network nic', 'Manage network interfaces.'], ['network nic ip-config', 'Manage IP configurations of a network interface.'], ['network nsg', 'Manage Azure Network Security Groups (NSGs).'], ['network nsg rule', 'Manage network security group rules.'], ['network public-ip', 'Manage public IP addresses.'], ['network route-table', 'Manage route tables.'], ['network route-table route', 'Manage routes in a route table.'], ['network private-endpoint', 'Manage private endpoints.'], ['network private-dns', 'Manage Private DNS domains in Azure.'], ['network private-dns zone', 'Manage Private DNS zones.'], ['network private-dns link', 'Manage Private DNS links.'], ['network private-dns link vnet', 'Manage virtual network links to the specified Private DNS zone.'], ['network private-dns record-set', 'Manage Private DNS records and record sets.'], ['network private-dns record-set a', 'Manage Private DNS A records.'], ['network lb', 'Manage and configure load balancers.'], ['network lb probe', 'Evaluate probe information and define routing rules.'], ['network lb rule', 'Manage load balancing rules.'], ['network lb address-pool', 'Manage address pools of a load balancer.'], ['network watcher', 'Manage the Azure Network Watcher.'],
 ['policy', 'Manage resource policies.'], ['policy assignment', 'Manage resource policy assignments.'], ['policy exemption', 'Manage resource policy exemptions.'], ['resource', 'Manage Azure resources.'], ['role', 'Manage Azure role-based access control (Azure RBAC).'], ['role assignment', 'Manage role assignments.'], ['role definition', 'Manage role definitions.'],
 ['storage', 'Manage Azure Cloud Storage resources.'], ['storage account', 'Manage storage accounts.'], ['storage account keys', 'Manage storage account keys.'], ['storage account migration', 'Manage storage account migration.'], ['storage account network-rule', 'Manage network rules.'], ['storage container', 'Manage blob storage containers.'], ['storage blob', 'Manage object storage for unstructured data (blobs).'], ['storage share-rm', 'Manage Azure file shares using the Microsoft.Storage resource provider.'],
 ['vm', 'Manage Linux or Windows virtual machines.'], ['vm extension', 'Manage extensions on VMs.'], ['vm run-command', 'Manage run commands on a Virtual Machine.'], ['vm boot-diagnostics', 'Troubleshoot the startup of an Azure Virtual Machine.'], ['vm identity', 'Manage service identities of a VM.'],
 ['webapp', 'Manage web apps.'], ['webapp config', 'Configure a web app.'], ['webapp config appsettings', 'Configure web app settings. Updating or removing application settings will cause an app recycle.'], ['webapp log', 'Manage web app logs.'], ['webapp identity', 'Manage web app\'s managed identity.'], ['webapp deployment', 'Manage web app deployments.'], ['webapp deployment slot', 'Manage web app deployment slots.'],
].forEach(([g, h]) => AZ.group(g, h));

/* ================= account / login ================= */
R('login', { noLogin: true, args: 'use-device-code? tenant identity? u|username', help: 'Log in to Azure.', tag: 'account', run(a, { st, env, out }) {
  if (st) { out.warn('Cloud Shell is automatically authenticated under the initial account signed-in with. Run \'az login\' only if you need to use a different account'); return [V.account(st)]; }
  if (!AZ.envs || !AZ.envs.sandbox) throw plain('Login is not available in this console.');
  env.az = AZ.envs.sandbox();
  out.warn('To sign in, use a web browser to open the page https://microsoft.com/devicelogin and enter the code SIM4LAB7Q to authenticate.');
  out.note('סימולציה: התחברתם לסביבת המעבדה contoso-lab (המנוי Contoso-Prod). אין כאן חיבור ל-Azure אמיתי.');
  return [V.account(env.az)];
} });
R('version', { noLogin: true, help: 'Show the versions of Azure CLI modules and extensions in JSON format by default or format configured by --output.', run: () => ({ 'azure-cli': '2.67.0', 'azure-cli-core': '2.67.0', 'azure-cli-telemetry': '1.1.0', extensions: { 'monitor-control-service': '1.2.0', 'serial-console': '1.0.0b1' } }) });
R('account show', { args: 'n|name', help: 'Get the details of a subscription.', tag: 'account', run: (a, { st }) => V.account(st) });
R('account list', { args: 'all? refresh?', help: 'Get a list of subscriptions for the logged in account.', tag: 'account', table: [['Name', 'name'], ['CloudName', () => 'AzureCloud'], ['SubscriptionId', 'id'], ['TenantId', 'tenantId'], ['State', 'state'], ['IsDefault', 'isDefault']], run: (a, { st }) => [V.account(st)] });
R('account set', { args: 's|subscription! n|name', help: 'Set a subscription to be the current active subscription.', run(a, { st }) { if (![lc(st.sub.id), lc(st.sub.name)].includes(lc(a.subscription))) throw plain(`The subscription of '${a.subscription}' doesn't exist in cloud 'AzureCloud'.`); return undefined; } });

/* ================= groups and resources ================= */
const tagMatch = (tags, f) => { if (!f) return true; const i = String(f).indexOf('='); const k = i < 0 ? f : f.slice(0, i), v = i < 0 ? null : f.slice(i + 1); return Object.entries(tags || {}).some(([tk, tv]) => lc(tk) === lc(k) && (v == null || String(tv) === v)); };
const kvTags = list => { const o = {}; (list || []).forEach(x => { if (x === '' || x === '""') return; const i = String(x).indexOf('='); if (i < 0) o[x] = ''; else o[x.slice(0, i)] = x.slice(i + 1); }); return o; };
const tagsDoc = (st, target) => ({ id: target.id + '/providers/Microsoft.Resources/tags/default', name: 'default', properties: { tags: Object.assign({}, target.tags || {}) }, resourceGroup: target.resourceGroup || target.name, type: 'Microsoft.Resources/tags' });
function tagTarget(st, id) { const r = AZ.get(st, id); if (r) return r; const m = /^\/subscriptions\/[^/]+\/resourceGroups\/([^/]+)$/i.exec(String(id || '').replace(/\/+$/, '')); if (m && AZ.rg(st, m[1])) return AZ.rg(st, m[1]); throw AZ.err('ResourceNotFound', `The Resource '${id}' was not found.`); }
R('group list', { args: 'tag', help: 'List resource groups.', tag: 'rg', table: [['Name', 'name'], ['Location', 'location'], ['Status', 'properties.provisioningState']], run: (a, { st }) => Object.values(st.rgs).filter(rg => tagMatch(rg.tags, a.tag)).sort((x, y) => lc(x.name) < lc(y.name) ? -1 : 1).map(rg => V.group(st, rg)) });
R('group create', { args: 'n|name! l|location! tags* managed-by', help: 'Create a new resource group.', tag: 'rg-create', write: true, example: '-n RG-TEST -l westeurope --tags CostCenter=IT-1001 Owner=dana', run(a, { st }) { const r = H.ok(AZ.rgCreate(st, a.name, a.location, a.tags ? kvTags(a.tags) : null, { via: 'cli' })); return V.group(st, r.rg); } });
R('group update', { args: 'n|name! tags* set* remove*', help: 'Update a resource group.', tag: 'tags-set', write: true, example: '-n RG-MON --tags CostCenter=IT-1001 Owner=avi', run(a, { st, out }) {
  const rg = AZ.rg(st, a.name); if (!rg) throw H.rgNotFound(a.name);
  let tags = Object.assign({}, rg.tags || {});
  if (a.tags) tags = kvTags(a.tags);
  (a.set || []).forEach(x => { const m = /^tags\.([^=]+)=(.*)$/i.exec(x); if (!m) throw plain(`In this lab --set supports tags only: --set tags.NAME=VALUE`); tags[m[1]] = m[2]; });
  (a.remove || []).forEach(x => { const m = /^tags\.(.+)$/i.exec(x); if (m) delete tags[m[1]]; });
  if (a.tags && out) out.note('‎--tags‎ מחליף את כל התגיות. כדי להוסיף בלי למחוק: ‎--set tags.NAME=VALUE‎ או az tag update --operation Merge.');
  H.ok(AZ.tagsSet(st, rg, tags, { via: 'cli' })); return V.group(st, rg);
} });
R('tag list', { args: 'resource-id', help: 'List the tags on a resource, resource group or subscription.', tag: 'tags', run(a, { st }) { if (!a['resource-id']) throw plain('In this lab use: az tag list --resource-id <resource or resource group ID>'); return tagsDoc(st, tagTarget(st, a['resource-id'])); } });
R('tag create', { args: 'resource-id! tags*', help: 'Create or replace the entire set of tags on a resource, resource group or subscription.', tag: 'tags-set', write: true, run(a, { st }) { const t = tagTarget(st, a['resource-id']); H.ok(AZ.tagsSet(st, t, kvTags(a.tags), { via: 'cli' })); return tagsDoc(st, t); } });
R('tag update', { args: 'resource-id! operation! tags*', help: 'Selectively update the set of tags on a resource, resource group or subscription.', tag: 'tags-set', write: true, example: '--resource-id <id> --operation Merge --tags CostCenter=IT-1001', run(a, { st }) {
  const t = tagTarget(st, a['resource-id']); const op = ['Merge', 'Replace', 'Delete'].find(x => lc(x) === lc(a.operation)); if (!op) throw plain(`argument --operation: invalid choice: '${a.operation}' (choose from 'Delete', 'Merge', 'Replace')`);
  const given = kvTags(a.tags); let tags = Object.assign({}, t.tags || {});
  if (op === 'Merge') Object.assign(tags, given); else if (op === 'Replace') tags = given; else for (const [k, v] of Object.entries(given)) { const cur = Object.keys(tags).find(x => lc(x) === lc(k)); if (cur && (v === '' || tags[cur] === v)) delete tags[cur]; }
  H.ok(AZ.tagsSet(st, t, tags, { via: 'cli' })); return tagsDoc(st, t);
} });
R('group show', { args: 'n|name!', help: 'Gets a resource group.', tag: 'rg', run: (a, { st }) => { const rg = AZ.rg(st, a.name); if (!rg) throw H.rgNotFound(a.name); return V.group(st, rg); } });
R('group delete', { args: 'n|name! y|yes? no-wait? f|force-deletion-types', help: 'Delete a resource group.', tag: 'rg-delete', write: true, run(a, { st, I }) { const rg = AZ.rg(st, a.name); if (!rg) throw H.rgNotFound(a.name); yesOrCancel(a, I, 'מחיקת resource group'); H.ok(AZ.rgDelete(st, rg, { via: 'cli' })); return undefined; } });
R('resource list', { args: 'g|resource-group resource-type n|name tag', help: 'List resources.', tag: 'resource-list', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['Location', 'location'], ['Type', 'type'], ['Status', () => '']], run(a, { st }) {
  H.checkRg(st, a['resource-group']);
  return Object.values(st.res).filter(r => (!a['resource-group'] || lc(r.resourceGroup) === lc(a['resource-group'])) && (!a['resource-type'] || lc(r.type) === lc(a['resource-type'])) && (!a.name || lc(r.name) === lc(a.name)) && tagMatch(r.tags, a.tag)).sort((x, y) => lc(x.resourceGroup + x.type + x.name) < lc(y.resourceGroup + y.type + y.name) ? -1 : 1).map(r => V.resource(st, r));
} });

/* ================= locks ================= */
function lockScope(st, a) {
  if (a.resource) {
    H.checkRg(st, a['resource-group']);
    if (String(a.resource).startsWith('/')) return a.resource;
    const type = a['resource-type'] ? (a.namespace && !a['resource-type'].includes('/') ? a.namespace + '/' + a['resource-type'] : a['resource-type']) : null;
    const r = Object.values(st.res).find(x => lc(x.name) === lc(a.resource) && (!a['resource-group'] || lc(x.resourceGroup) === lc(a['resource-group'])) && (!type || lc(x.type) === lc(type)));
    if (!r) throw H.notFound(type || 'resource', a.resource, a['resource-group'] || '?');
    return r.id;
  }
  if (a['resource-group']) { H.checkRg(st, a['resource-group']); return AZ.rgScope(st, a['resource-group']); }
  return AZ.subScope(st);
}
const LOCK_ARGS = 'g|resource-group resource resource-type namespace parent';
R('lock list', { args: LOCK_ARGS + ' filter-string', help: 'List lock information.', tag: 'lock-list', run(a, { st }) { const scope = (a.resource || a['resource-group']) ? lockScope(st, a) : null; return st.locks.filter(l => !scope || AZ.scopeCovers(scope, l.scope)).map(l => V.lock(st, l)); } });
R('lock show', { args: 'n|name! ' + LOCK_ARGS, help: 'Show the properties of a lock.', tag: 'lock-list', run(a, { st }) { const scope = lockScope(st, a); const l = st.locks.find(x => lc(x.name) === lc(a.name) && norm(x.scope) === norm(scope)); if (!l) throw AZ.err('LockNotFound', `The lock '${a.name}' could not be found.`); return V.lock(st, l); } });
R('lock create', { args: 'n|name! t|lock-type! notes ' + LOCK_ARGS, help: 'Create a lock.', tag: 'lock-create', write: true, run(a, { st }) {
  const level = ['CanNotDelete', 'ReadOnly'].find(x => lc(x) === lc(a['lock-type'])); if (!level) throw plain(`argument --lock-type -t: invalid choice: '${a['lock-type']}' (choose from 'CanNotDelete', 'ReadOnly')`);
  const r = H.ok(AZ.lockCreate(st, a.name, level, lockScope(st, a), a.notes || null, { via: 'cli' })); return V.lock(st, r.lock);
} });
R('lock delete', { args: 'n|name ids+ ' + LOCK_ARGS, help: 'Delete a lock.', tag: 'lock-delete', write: true, run(a, { st }) {
  let l;
  if (a.ids) l = st.locks.find(x => norm(x.id) === norm(a.ids[0]));
  else { if (!a.name) throw plain('the following arguments are required: --name/-n'); const scope = lockScope(st, a); l = st.locks.find(x => lc(x.name) === lc(a.name) && norm(x.scope) === norm(scope)); if (!l) { const inh = st.locks.find(x => lc(x.name) === lc(a.name)); throw AZ.err('LockNotFound', `The lock '${a.name}' could not be found at scope '${scope}'.${inh ? '' : ''}`); } }
  if (!l) throw AZ.err('LockNotFound', 'The lock could not be found.');
  H.ok(AZ.lockDelete(st, l, { via: 'cli' })); return undefined;
} });

/* ================= RBAC ================= */
R('role assignment list', { args: 'assignee all? g|resource-group scope include-inherited? include-groups? role include-classic-administrators? fill-principal-name fill-role-definition-name', help: 'List role assignments.', tag: 'ra-list', example: '--assignee dana@contosolab.onmicrosoft.com --all -o table', table: [['Principal', 'principalName'], ['Role', 'roleDefinitionName'], ['Scope', 'scope']], run(a, { st }) {
  let list = st.ra.slice();
  if (a.assignee) { const p = AZ.principal(st, a.assignee); if (!p) throw plain(`Cannot find user or service principal in graph database for '${a.assignee}'. If the assignee is an appId, make sure the corresponding service principal is created with 'az ad sp create --id ${a.assignee}'.`); const ids = a['include-groups'] ? [p.id].concat(AZ.groupsOf(st, p.id)) : [p.id]; list = list.filter(x => ids.includes(x.principalId)); }
  if (a.role) list = list.filter(x => lc(x.roleDefinitionName) === lc(a.role));
  if (a.all) { if (a['resource-group'] || a.scope) throw plain('group or scope are not required when --all is used'); }
  else {
    if (a['resource-group']) H.checkRg(st, a['resource-group']);
    const target = a.scope || (a['resource-group'] ? AZ.rgScope(st, a['resource-group']) : AZ.subScope(st));
    list = list.filter(x => norm(x.scope) === norm(target) || (a['include-inherited'] && AZ.scopeCovers(x.scope, target)));
  }
  return list.map(x => V.ra(st, x));
} });
R('role assignment create', { args: 'assignee assignee-object-id assignee-principal-type role! scope g|resource-group description condition', help: 'Create a new role assignment for a user, group, or service principal.', tag: 'ra-create', write: true, example: '--assignee dana@contosolab.onmicrosoft.com --role "Reader" --scope /subscriptions/<sub>/resourceGroups/RG-APP', run(a, { st }) {
  const who = a['assignee-object-id'] || a.assignee; if (!who) throw plain('usage error: --assignee STRING | --assignee-object-id GUID');
  let scope = a.scope; if (!scope && a['resource-group']) { H.checkRg(st, a['resource-group']); scope = AZ.rgScope(st, a['resource-group']); }
  if (!scope) throw plain('--scope is required when creating a role assignment. Use --scope /subscriptions/<id>[/resourceGroups/<rg>[/providers/...]].', 'בגרסאות החדשות של Azure CLI חובה לציין --scope. כך לא נוצרת בטעות הקצאה ברמת המנוי.');
  const p = AZ.principal(st, who); if (!p) throw plain(`Cannot find user or service principal in graph database for '${who}'. If the assignee is an appId, make sure the corresponding service principal is created with 'az ad sp create --id ${who}'.`);
  const r = H.ok(AZ.raCreate(st, p.id, a.role, scope, { via: 'cli' })); return V.ra(st, r.assignment);
} });
R('role assignment delete', { args: 'assignee role scope g|resource-group ids+ y|yes? include-inherited?', help: 'Delete role assignments.', tag: 'ra-delete', write: true, run(a, { st }) {
  let list = st.ra.slice();
  if (a.ids) list = list.filter(x => a.ids.some(i => norm(i) === norm(x.id)));
  else {
    if (a.assignee) { const p = AZ.principal(st, a.assignee); if (!p) throw plain(`Cannot find user or service principal in graph database for '${a.assignee}'.`); list = list.filter(x => x.principalId === p.id); }
    if (a.role) list = list.filter(x => lc(x.roleDefinitionName) === lc(a.role));
    const scope = a.scope || (a['resource-group'] ? AZ.rgScope(st, a['resource-group']) : AZ.subScope(st)); list = list.filter(x => norm(x.scope) === norm(scope));
  }
  if (!list.length) throw plain('No matched assignments were found to delete');
  list.forEach(x => H.ok(AZ.raDelete(st, x, { via: 'cli' }))); return undefined;
} });
R('role definition list', { args: 'n|name custom-role-only? scope', help: 'List role definitions.', tag: 'role-def', table: [['Name', 'roleName'], ['Type', 'roleType'], ['Description', 'description']], run(a, { st }) { return Object.values(st.roleDefs).filter(r => (!a.name || lc(r.name) === lc(a.name) || lc(r.id) === lc(a.name)) && (!a['custom-role-only'] || r.type === 'CustomRole')).map(r => V.roleDef(st, r)); } });

R('role definition update', { args: 'role-definition!', help: 'Update a role definition.', tag: 'role-def-update', write: true, example: '--role-definition \'{"Name":"Contoso VM Operator","Actions":["Microsoft.Compute/virtualMachines/read","Microsoft.Compute/virtualMachines/start/action","Microsoft.Compute/virtualMachines/restart/action"]}\'', run(a, { st }) {
  let def; try { def = JSON.parse(a['role-definition']); } catch (e) { throw plain(`Failed to parse string as JSON:\n${a['role-definition']}\nError detail: ${e.message}`, 'ב-PowerShell עוטפים JSON במירכאות בודדות. אפשר גם לשמור לקובץ ולהעביר ‎@role.json‎ (בסימולציה רק JSON בשורה).'); }
  const name = def.Name || def.roleName || def.name; const rd = Object.values(st.roleDefs).find(r => lc(r.name) === lc(name) || lc(r.id) === lc(def.Id || def.id || ''));
  if (!rd) throw AZ.err('RoleDefinitionDoesNotExist', `The specified role definition with ID '${def.Id || name}' does not exist.`);
  const patch = {}; if (def.Actions || def.actions) patch.actions = def.Actions || def.actions; if (def.NotActions || def.notActions) patch.notActions = def.NotActions || def.notActions; if (def.DataActions || def.dataActions) patch.dataActions = def.DataActions || def.dataActions; if (def.Description != null) patch.description = def.Description;
  H.ok(AZ.roleUpdate(st, rd, patch, { via: 'cli' })); return V.roleDef(st, rd);
} });

/* ================= Entra ID ================= */
function userOf(st, id) { const p = AZ.principal(st, id); if (!p || p.type !== 'User') throw AZ.err('Request_ResourceNotFound', `Resource '${id}' does not exist or one of its queried reference-property objects are not present.`); return p; }
function groupOf(st, id) { const g = AZ.principal(st, id); if (!g || g.type !== 'Group') throw plain(`Group '${id}' doesn't exist`); return g; }
R('ad user show', { args: 'id!', help: 'Get the details of a user.', tag: 'ad-user', run: (a, { st }) => V.user(st, userOf(st, a.id)) });
R('ad user list', { args: 'display-name upn filter', help: 'List Microsoft Entra users.', tag: 'ad-user', table: [['DisplayName', 'displayName'], ['UserPrincipalName', 'userPrincipalName'], ['Id', 'id']], run: (a, { st }) => Object.values(st.principals).filter(p => p.type === 'User' && (!a['display-name'] || lc(p.displayName).startsWith(lc(a['display-name']))) && (!a.upn || lc(p.upn) === lc(a.upn))).map(p => V.user(st, p)) });
R('ad signed-in-user show', { help: 'Get the details for the currently logged-in user.', tag: 'ad-user', run: (a, { st }) => V.user(st, st.principals[st.me]) });
R('ad group list', { args: 'display-name filter', help: 'List groups in the directory.', tag: 'ad-group', table: [['DisplayName', 'displayName'], ['Id', 'id'], ['Description', 'description']], run: (a, { st }) => Object.values(st.principals).filter(p => p.type === 'Group' && (!a['display-name'] || lc(p.displayName).startsWith(lc(a['display-name'])))).map(g => V.groupObj(st, g)) });
R('ad group show', { args: 'g|group!', help: 'Get the details of a group.', tag: 'ad-group', run: (a, { st }) => V.groupObj(st, groupOf(st, a.group)) });
R('ad group member list', { args: 'g|group!', help: 'Get the members of a group.', tag: 'ad-group-members', table: [['DisplayName', 'displayName'], ['UserPrincipalName', 'userPrincipalName'], ['Id', 'id']], run: (a, { st }) => groupOf(st, a.group).members.map(id => V.member(st, st.principals[id])) });
R('ad group member check', { args: 'g|group! member-id!', help: 'Check if a member is in a group.', tag: 'ad-group-members', run(a, { st }) { const g = groupOf(st, a.group); const p = AZ.principal(st, a['member-id']); return { value: !!p && (g.members.includes(p.id) || AZ.groupsOf(st, p.id).includes(g.id)) }; } });
R('ad group member add', { args: 'g|group! member-id!', help: 'Add a member to a group.', tag: 'ad-group-add', write: true, run(a, { st }) { const g = groupOf(st, a.group); const p = AZ.principal(st, a['member-id']); if (!p) throw AZ.err('Request_ResourceNotFound', `Resource '${a['member-id']}' does not exist or one of its queried reference-property objects are not present.`); H.ok(AZ.groupAdd(st, g, p, { via: 'cli' })); return undefined; } });
R('ad sp show', { args: 'id!', help: 'Get the details of a service principal.', tag: 'ad-sp', run(a, { st }) { const p = AZ.principal(st, a.id); if (!p || p.type !== 'ServicePrincipal') throw AZ.err('Request_ResourceNotFound', `Service principal '${a.id}' doesn't exist`); return V.sp(st, p); } });
R('ad sp list', { args: 'display-name filter all?', help: 'List service principals.', tag: 'ad-sp', table: [['DisplayName', 'displayName'], ['Id', 'id'], ['AppId', 'appId'], ['Type', 'servicePrincipalType']], run: (a, { st }) => Object.values(st.principals).filter(p => p.type === 'ServicePrincipal' && (!a['display-name'] || lc(p.displayName).startsWith(lc(a['display-name'])))).map(p => V.sp(st, p)) });

/* ================= Policy ================= */
function policyScope(st, a) { if (a.scope) return a.scope; if (a['resource-group']) { H.checkRg(st, a['resource-group']); return AZ.rgScope(st, a['resource-group']); } return AZ.subScope(st); }
R('policy assignment list', { args: 'g|resource-group scope disable-scope-strict-match?', help: 'List resource policy assignments.', tag: 'policy-list', table: [['Name', 'name'], ['DisplayName', 'displayName'], ['EnforcementMode', 'enforcementMode'], ['Scope', 'scope']], run(a, { st }) {
  const scope = policyScope(st, a);
  return st.policies.filter(p => norm(p.scope) === norm(scope) || (a['disable-scope-strict-match'] && (AZ.scopeCovers(p.scope, scope) || AZ.scopeCovers(scope, p.scope)))).map(p => V.policy(st, p));
} });
function findPolicy(st, a) { const scope = policyScope(st, a); const p = st.policies.find(x => lc(x.name) === lc(a.name) && norm(x.scope) === norm(scope)); if (!p) throw AZ.err('PolicyAssignmentNotFound', `The policy assignment '${a.name}' is not found.`); return p; }
R('policy assignment show', { args: 'n|name! g|resource-group scope', help: 'Show a resource policy assignment.', tag: 'policy-list', run: (a, { st }) => V.policy(st, findPolicy(st, a)) });
R('policy assignment delete', { args: 'n|name! g|resource-group scope', help: 'Delete a resource policy assignment.', tag: 'policy-delete', write: true, run(a, { st }) { H.ok(AZ.policyDelete(st, findPolicy(st, a), { via: 'cli' })); return undefined; } });
R('policy assignment update', { args: 'n|name! g|resource-group scope enforcement-mode display-name description', help: 'Update a resource policy assignment.', tag: 'policy-update', write: true, run(a, { st }) {
  const p = findPolicy(st, a); const patch = {};
  if (a['enforcement-mode']) { const m = ['Default', 'DoNotEnforce'].find(x => lc(x) === lc(a['enforcement-mode'])); if (!m) throw plain(`argument --enforcement-mode -e: invalid choice: '${a['enforcement-mode']}' (choose from 'Default', 'DoNotEnforce')`); patch.enforcementMode = m; }
  if (a['display-name']) patch.displayName = a['display-name']; if (a.description) patch.description = a.description;
  H.ok(AZ.policyUpdate(st, p, patch, { via: 'cli' })); return V.policy(st, p);
} });
R('policy exemption create', { args: 'n|name! policy-assignment! e|exemption-category! g|resource-group scope display-name description expires-on', help: 'Create a policy exemption.', tag: 'policy-exempt', write: true, run(a, { st }) {
  const scope = policyScope(st, a);
  const pa = st.policies.find(p => norm(p.id) === norm(a['policy-assignment']) || lc(p.name) === lc(a['policy-assignment'])); if (!pa) throw AZ.err('PolicyAssignmentNotFound', `The policy assignment '${a['policy-assignment']}' is not found.`);
  const cat = ['Waiver', 'Mitigated'].find(x => lc(x) === lc(a['exemption-category'])); if (!cat) throw plain(`argument --exemption-category -e: invalid choice: '${a['exemption-category']}' (choose from 'Waiver', 'Mitigated')`);
  const r = H.ok(AZ.exemptionCreate(st, a.name, pa, scope, cat, { via: 'cli' })); return V.exemption(st, r.exemption);
} });
R('policy exemption list', { args: 'g|resource-group scope disable-scope-strict-match?', help: 'List policy exemptions.', tag: 'policy-list', run: (a, { st }) => st.exemptions.map(e => V.exemption(st, e)) });

/* ================= VMs ================= */
const vmTable = [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['Location', 'location'], ['Zones', x => (x.zones || []).join(',')]];
const vmTableD = [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['PowerState', 'powerState'], ['PublicIps', 'publicIps'], ['Fqdns', 'fqdns'], ['Location', 'location'], ['Zones', x => (x.zones || []).join(',')]];
R('vm list', { args: 'g|resource-group d|show-details? vmss', help: 'List details of Virtual Machines.', tag: 'vm-list', example: '-g MyResourceGroup -d -o table', table: null, run(a, { st }) { H.checkRg(st, a['resource-group']); return H.list(st, T.vm, a['resource-group']).map(vm => V.vm(st, vm, a['show-details'])); } });
CMDS_TABLE('vm list', a => a['show-details'] ? vmTableD : vmTable);
R('vm show', { args: 'g|resource-group! n|name! d|show-details?', help: 'Get the details of a VM.', tag: 'vm-show', run: (a, { st }) => V.vm(st, need(st, T.vm, a.name, a['resource-group']), a['show-details']) });
R('vm get-instance-view', { args: 'g|resource-group! n|name!', help: 'Get instance information about a VM.', tag: 'vm-instance', example: '-g MyResourceGroup -n MyVm --query instanceView.statuses', run(a, { st }) { const vm = need(st, T.vm, a.name, a['resource-group']); return Object.assign(V.vm(st, vm), { instanceView: V.instanceView(st, vm) }); } });
['start', 'stop', 'deallocate', 'restart'].forEach(op => R('vm ' + op, { args: 'g|resource-group! n|name! no-wait? skip-shutdown?', help: { start: 'Start a stopped VM.', stop: 'Power off (stop) a running VM.', deallocate: 'Deallocate a VM so that computing resources are no longer allocated (charges no longer apply). The status will change from \'Stopped\' to \'Stopped (Deallocated)\'.', restart: 'Restart VMs.' }[op], tag: 'vm-' + op, write: true, run(a, { st, out }) {
  const vm = need(st, T.vm, a.name, a['resource-group']);
  if (op === 'stop') out.warn('Virtual machine is stopped but still charged. Run \'az vm deallocate\' to release compute resources and stop charging.');
  H.ok(AZ.vmPower(st, vm, op, { via: 'cli' })); return undefined;
} }));
R('vm resize', { args: 'g|resource-group! n|name! size! no-wait?', help: 'Update a VM\'s size.', tag: 'vm-resize', write: true, run(a, { st }) { const vm = need(st, T.vm, a.name, a['resource-group']); H.ok(AZ.vmResize(st, vm, a.size, { via: 'cli' })); return V.vm(st, vm); } });
R('vm delete', { args: 'g|resource-group! n|name! y|yes? no-wait? force-deletion?', help: 'Delete a VM.', tag: 'vm-delete', write: true, run(a, { st, I }) { const vm = need(st, T.vm, a.name, a['resource-group']); yesOrCancel(a, I, 'מחיקת מכונה'); H.ok(AZ.vmDelete(st, vm, { via: 'cli' })); return undefined; } });
const IMAGES = { ubuntu2204: 'Linux', ubuntu2404: 'Linux', debian11: 'Linux', debian12: 'Linux', 'canonical:0001-com-ubuntu-server-jammy:22_04-lts-gen2:latest': 'Linux', win2022datacenter: 'Windows', win2022azureeditioncore: 'Windows', win2019datacenter: 'Windows', rhel: 'Linux' };
R('vm create', { args: 'g|resource-group! n|name! image size l|location vnet-name subnet subnet-address-prefix vnet-address-prefix public-ip-address public-ip-sku nsg nsg-rule tags* admin-username admin-password authentication-type generate-ssh-keys? ssh-key-values* zone assign-identity* os-disk-size-gb storage-sku no-wait? security-type enable-secure-boot enable-vtpm', help: 'Create an Azure Virtual Machine.', tag: 'vm-create', write: true, example: '-g MyResourceGroup -n MyVm --image Ubuntu2204 --size Standard_D2s_v5 --vnet-name MyVnet --subnet MySubnet --public-ip-address "" --tags CostCenter=1234', run(a, { st, out }) {
  H.checkRg(st, a['resource-group']);
  const rg = a['resource-group'];
  if (!a.image) throw plain('usage error: --image IMAGE | --attach-os-disk DISK', 'חובה --image, למשל Ubuntu2204 או Win2022Datacenter.');
  const os = IMAGES[lc(a.image)]; if (!os) throw plain(`Invalid image "${a.image}". Use a valid image URN, custom image name, custom image id, VHD blob URI, or pick an image from ['CentOS85Gen2', 'Debian11', 'OpenSuseLeap154Gen2', 'RHELRaw8LVMGen2', 'SuseSles15SP5', 'Ubuntu2204', 'Ubuntu2404', 'FlatcarLinuxFreeGen2', 'Win2022Datacenter', 'Win2022AzureEditionCore', 'Win2019Datacenter', 'Win2016Datacenter', 'Win2012R2Datacenter', 'Win2012Datacenter'].\nSee vm create -h for more information on specifying an image.`);
  const size = a.size || 'Standard_DS1_v2'; const sz = AZ.sizeOf(size); if (!sz) throw AZ.err('InvalidParameter', `The value ${size} provided for the VM size is not valid in this lab. Lab sizes: ${Object.keys(AZ.SIZES).join(', ')}.`);
  const loc = a.location || AZ.rg(st, rg).location;
  const tags = H.tags(a.tags);
  let subnetId = null, newVnet = null;
  if (a.subnet && String(a.subnet).startsWith('/')) { if (!AZ.subnet(st, a.subnet)) throw AZ.err('InvalidResourceReference', `Resource ${a.subnet} referenced by resource ${a.name}VMNic was not found.`); subnetId = a.subnet; }
  else if (a['vnet-name'] || a.subnet) { const v = AZ.find(st, T.vnet, a['vnet-name'] || '', rg); if (!v) throw AZ.err('InvalidResourceReference', `Resource /subscriptions/${st.sub.id}/resourceGroups/${rg}/providers/Microsoft.Network/virtualNetworks/${a['vnet-name']} referenced by resource ${a.name}VMNic was not found. Please make sure that the referenced resource exists, and that both resources are in the same region.`, ); if (!v.subnets.some(s => lc(s.name) === lc(a.subnet))) throw AZ.err('InvalidResourceReference', `Subnet ${a.subnet} not found in ${v.name}.`); subnetId = AZ.subnetId(v, v.subnets.find(s => lc(s.name) === lc(a.subnet)).name); }
  else newVnet = { name: a.name + 'VNET', subnet: a.name + 'Subnet' };
  const wantPip = a['public-ip-address'] !== '' && a['public-ip-address'] !== '""';
  const wantNsg = a.nsg !== '' && a.nsg !== '""';
  const pol = r => AZ.policyCheck(st, r);
  for (const r of [newVnet ? { id: AZ.rgScope(st, rg) + '/providers/' + T.vnet + '/' + newVnet.name, type: T.vnet, name: newVnet.name, location: loc, tags } : null, wantNsg ? { id: AZ.rgScope(st, rg) + '/providers/' + T.nsg + '/' + a.name + 'NSG', type: T.nsg, name: a.name + 'NSG', location: loc, tags } : null].filter(Boolean)) { const p = pol(r); if (!p.ok) { const pe = AZ.policyError(st, r, p.assignment); const err = AZ.err('InvalidTemplateDeployment', `The template deployment 'vm_deploy_${AZ.hex(a.name, 32)}' is not valid according to the validation procedure. The tracking id is '${AZ.guid('trk:' + a.name)}'. See inner errors for details.`); err.details = [{ code: pe.code, message: pe.message }]; AZ.emit(st, { kind: 'fail', op: 'vm.create', target: r.id, error: err, via: 'cli' }); throw err; } }
  const req = { rg, name: a.name, size: sz.name, location: loc, tags, os, subnetId: subnetId || '(new)', publicIp: wantPip ? '20.71.' + (50 + (AZ.rng(a.name)() * 150 | 0)) + '.' + (10 + (AZ.rng(a.name + 'x')() * 200 | 0)) : null, zone: a.zone };
  const dry = AZ.vmCreate(st, Object.assign({}, req, { subnetId: subnetId || null }), { via: 'cli', dryRun: true }); if (!dry.ok) { const e = AZ.err(dry.error.code, dry.error.message); if (dry.error.details) e.details = dry.error.details; throw e; }
  if (newVnet) { const v = AZ.mkVnet(st, rg, newVnet.name, ['10.0.0.0/16'], [{ name: newVnet.subnet, prefix: '10.0.0.0/24' }], { location: loc, tags }); subnetId = AZ.subnetId(v, newVnet.subnet); }
  req.subnetId = subnetId;
  const r = AZ.vmCreate(st, req, { via: 'cli' }); if (!r.ok) { const e = AZ.err(r.error.code, r.error.message); if (r.error.details) e.details = r.error.details; throw e; }
  if (wantNsg) { const nsg = AZ.mkNsg(st, rg, a.name + 'NSG', os === 'Linux' ? [{ name: 'default-allow-ssh', priority: 1000, direction: 'Inbound', access: 'Allow', protocol: 'Tcp', src: '*', ports: '22' }] : [{ name: 'rdp', priority: 1000, direction: 'Inbound', access: 'Allow', protocol: 'Tcp', src: '*', ports: '3389' }], { location: loc, tags }); AZ.nicOfVm(st, r.vm).networkSecurityGroup = { id: nsg.id }; if (wantPip) out.warn(`No NSG rule was specified; the default rule opens ${os === 'Linux' ? 'SSH (22)' : 'RDP (3389)'} to all sources ('*'). Consider restricting access or using Azure Bastion.`); }
  const nic = AZ.nicOfVm(st, r.vm); const pip = AZ.pipOfNic(st, nic);
  return { fqdns: '', id: r.vm.id, location: loc, macAddress: nic.macAddress, powerState: 'VM running', privateIpAddress: AZ.nicIp(nic), publicIpAddress: pip ? pip.ipAddress : '', resourceGroup: rg, zones: a.zone || '' };
} });
R('vm open-port', { args: 'g|resource-group! n|name! port! priority nsg-name apply-to-subnet?', help: 'Opens a VM to inbound traffic on specified ports.', tag: 'vm-open-port', write: true, run(a, { st, out }) {
  const vm = need(st, T.vm, a.name, a['resource-group']); const nic = AZ.nicOfVm(st, vm);
  let nsg = nic.networkSecurityGroup ? AZ.get(st, nic.networkSecurityGroup.id) : null;
  if (!nsg) { nsg = AZ.mkNsg(st, vm.resourceGroup, vm.name + 'NSG', [], { location: vm.location }); H.ok(AZ.nicUpdate(st, nic, { nsg }, { via: 'cli' })); }
  const port = String(a.port); const name = port === '*' ? 'open-port-all' : 'open-port-' + port.replace(/,/g, '_');
  H.ok(AZ.nsgRuleSet(st, nsg, AZ.rule({ name, priority: +(a.priority || 900), direction: 'Inbound', access: 'Allow', protocol: '*', src: '*', ports: port.split(',') }), { via: 'cli' }));
  out.note('az vm open-port פותח את הפורט לכל מקור (*). בסביבת ייצור מגבילים את המקור לכתובות ידועות, או משתמשים ב-Azure Bastion לגישת ניהול.');
  return V.nsg(st, nsg);
} });
R('vm list-usage', { args: 'l|location!', help: 'List available usage resources for VMs.', tag: 'vm-usage', example: '--location westeurope -o table', table: [['CurrentValue', 'currentValue'], ['Limit', 'limit'], ['LocalName', 'localName']], run: (a, { st }) => AZ.usageList(st, a.location).map(r => ({ currentValue: String(r.cur), limit: String(r.lim), localName: r.name, name: { localizedValue: r.name, value: r.key } })) });
R('vm list-sizes', { args: 'l|location!', help: 'List available sizes for VMs.', tag: 'vm-sizes', table: [['MaxDataDiskCount', 'maxDataDiskCount'], ['MemoryInMB', 'memoryInMB'], ['Name', 'name'], ['NumberOfCores', 'numberOfCores'], ['OsDiskSizeInMB', 'osDiskSizeInMB'], ['ResourceDiskSizeInMB', 'resourceDiskSizeInMB']], run: () => Object.entries(AZ.SIZES).map(([n, s]) => ({ maxDataDiskCount: s.vcpu * 4, memoryInMB: s.mem * 1024, name: n, numberOfCores: s.vcpu, osDiskSizeInMB: 1047552, resourceDiskSizeInMB: s.burst ? 8192 : 0 })) });
R('vm boot-diagnostics get-boot-log', { args: 'g|resource-group! n|name!', help: 'Get the boot diagnostics log from a VM.', tag: 'boot-log', run(a, { st }) { const vm = need(st, T.vm, a.name, a['resource-group']); if (!vm.diagnosticsProfile.bootDiagnostics.enabled) throw plain('Boot diagnostics is not enabled for VM \'' + vm.name + '\'. Run \'az vm boot-diagnostics enable\' first.'); return H.raw(AZ.serialLog(st, vm)); } });
R('vm run-command invoke', { args: 'g|resource-group! n|name! command-id! scripts* parameters*', help: 'Execute a specific run command on a vm.', tag: 'run-command', example: '-g MyResourceGroup -n MyVm --command-id RunShellScript --scripts "ss -tlnp"', run(a, { st, I }) {
  const vm = need(st, T.vm, a.name, a['resource-group']);
  const cid = ['RunShellScript', 'RunPowerShellScript', 'ifconfig', 'IPConfig'].find(x => lc(x) === lc(a['command-id']));
  if (!cid) throw AZ.err('NotFound', `The entity was not found in this Azure location. Command '${a['command-id']}' does not exist in this lab. Use RunShellScript (Linux) or RunPowerShellScript (Windows).`);
  if (vm.power !== 'running') throw AZ.err('OperationNotAllowed', `Operation 'RunCommand' is not allowed on VM '${vm.name}' since the VM is ${vm.power === 'deallocated' ? 'deallocated' : 'not running'}.`);
  if (!AZ.agentReady(vm)) { const e = AZ.err('VMAgentStatusCommunicationError', `VM '${vm.name}' has not reported status for VM agent or extensions. Verify that the OS is up and healthy, the VM has a running VM agent, and that it can establish outbound connections to Azure storage.`); e.noteHe = 'Run Command עובד דרך סוכן ה-VM. כשהסוכן לא פועל (או שמערכת ההפעלה לא עלתה) צריך Serial Console או Boot diagnostics.'; throw e; }
  if ((cid === 'RunShellScript') !== (vm.guest.os === 'Linux')) throw AZ.err('Conflict', `Run command '${cid}' is not supported for OS type '${vm.guest.os}'.`);
  const script = (a.scripts || []).join('\n');
  const r = vm.guest.os === 'Linux' ? AZ.guestSh(st, vm, script) : AZ.guestPs(st, vm, script);
  AZ.emit(st, { kind: 'guest', vm: vm.name, script, tags: r.tags || [] });
  if (vm.guest.os === 'Linux') return { value: [{ code: 'ProvisioningState/succeeded', displayStatus: 'Provisioning succeeded', level: 'Info', message: `Enable succeeded: \n[stdout]\n${r.stdout}\n[stderr]\n${r.stderr}`, time: null }] };
  return { value: [{ code: 'ComponentStatus/StdOut/succeeded', displayStatus: 'Provisioning succeeded', level: 'Info', message: r.stdout, time: null }, { code: 'ComponentStatus/StdErr/succeeded', displayStatus: 'Provisioning succeeded', level: 'Info', message: r.stderr, time: null }] };
} });
R('vm extension list', { args: 'g|resource-group! vm-name!', help: 'List the extensions attached to a VM.', tag: 'vm-ext', table: [['Name', 'name'], ['ProvisioningState', 'provisioningState'], ['Publisher', 'publisher'], ['Version', 'typeHandlerVersion'], ['AutoUpgradeMinorVersion', 'autoUpgradeMinorVersion']], run(a, { st }) { const vm = need(st, T.vm, a['vm-name'], a['resource-group']); return vm.extensions.map(e => V.ext(st, vm, e)); } });
R('vm extension show', { args: 'g|resource-group! vm-name! n|name! instance-view?', help: 'Display information about extensions attached to a VM.', tag: 'vm-ext', run(a, { st }) { const vm = need(st, T.vm, a['vm-name'], a['resource-group']); const e = vm.extensions.find(x => lc(x.name) === lc(a.name)); if (!e) throw AZ.err('NotFound', `The entity was not found in this Azure location.`); const o = V.ext(st, vm, e); if (a['instance-view']) o.instanceView = { name: e.name, statuses: [V.extStatus(st, vm, e)], substatuses: null, type: `${e.publisher}.${e.type}`, typeHandlerVersion: e.typeHandlerVersion }; return o; } });
R('vm extension set', { args: 'g|resource-group! vm-name! n|name! publisher! version settings protected-settings force-update? no-auto-upgrade? enable-auto-upgrade', help: 'Set extensions for a VM.', tag: 'vm-ext-set', write: true, example: '-g MyResourceGroup --vm-name MyVm -n CustomScript --publisher Microsoft.Azure.Extensions --settings \'{"fileUris":["https://.../install.sh"],"commandToExecute":"bash install.sh"}\'', run(a, { st }) {
  const vm = need(st, T.vm, a['vm-name'], a['resource-group']);
  let settings = {}; if (a.settings) { try { settings = JSON.parse(a.settings); } catch (e) { throw plain(`Failed to parse string as JSON:\n${a.settings}\nError detail: ${e.message}`, 'ב-PowerShell עוטפים JSON במירכאות בודדות: \'{"fileUris":["..."]}\''); } }
  const prev = vm.extensions.find(x => lc(x.name) === lc(a.name));
  const e = AZ.ext(a.name, prev ? prev.type : a.name, a.publisher, a.version || (prev ? prev.typeHandlerVersion : '2.1'), settings);
  const r = AZ.extSet(st, vm, e, { via: 'cli' });
  if (!r.ok) { const err = AZ.err(r.error.code, r.error.message); throw err; }
  return V.ext(st, vm, e);
} });
R('vm extension delete', { args: 'g|resource-group! vm-name! n|name!', help: 'Remove an extension attached to a VM.', tag: 'vm-ext-delete', write: true, run(a, { st }) { const vm = need(st, T.vm, a['vm-name'], a['resource-group']); const i = vm.extensions.findIndex(x => lc(x.name) === lc(a.name)); if (i < 0) throw AZ.err('NotFound', 'The entity was not found.'); H.ok(AZ.mutate(st, { op: 'vm.extension.delete', target: vm.id + '/extensions/' + a.name, lockOp: 'delete', via: 'cli', armOp: 'Microsoft.Compute/virtualMachines/extensions/delete', opName: 'Delete Virtual Machine Extension' }, () => { vm.extensions.splice(i, 1); return {}; })); return undefined; } });
R('vm identity show', { args: 'g|resource-group! n|name!', help: 'Display VM\'s managed identity info.', tag: 'vm-identity', run(a, { st }) { const vm = need(st, T.vm, a.name, a['resource-group']); const v = V.vm(st, vm).identity; return v || undefined; } });
R('vm identity assign', { args: 'g|resource-group! n|name! identities* role scope', help: 'Enable managed service identity on a VM.', tag: 'vm-identity-assign', write: true, run(a, { st }) {
  const vm = need(st, T.vm, a.name, a['resource-group']);
  const ids = a.identities && a.identities.length ? a.identities : ['[system]'];
  for (const id of ids) { if (id === '[system]') H.ok(AZ.identityAssign(st, vm, null, { via: 'cli' })); else { const u = byName(st, T.uai, id) || Object.values(st.res).find(r => lc(r.type) === lc(T.uai) && lc(r.name) === lc(id)); if (!u) throw AZ.err('ResourceNotFound', `The Resource 'Microsoft.ManagedIdentity/userAssignedIdentities/${id}' was not found.`); H.ok(AZ.identityAssign(st, vm, u, { via: 'cli' })); } }
  const v = V.vm(st, vm).identity; return { systemAssignedIdentity: v.principalId || '', userAssignedIdentities: v.userAssignedIdentities || {} };
} });
R('disk list', { args: 'g|resource-group', help: 'List managed disks.', tag: 'disk', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['Location', 'location'], ['Zones', x => (x.zones || []).join(',')], ['Sku', 'sku.name'], ['SizeGb', 'diskSizeGb'], ['ProvisioningState', 'provisioningState']], run: (a, { st }) => H.list(st, T.disk, a['resource-group']).map(d => V.disk(st, d)) });

/* ================= network: vnets, subnets, peering ================= */
R('network vnet list', { args: 'g|resource-group', help: 'List virtual networks.', tag: 'vnet', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['Location', 'location'], ['NumSubnets', x => x.subnets.length], ['Prefixes', x => x.addressSpace.addressPrefixes.join(', ')], ['DnsServers', x => (x.dhcpOptions.dnsServers || []).join(', ')], ['DDOSProtection', () => 'False']], run: (a, { st }) => H.list(st, T.vnet, a['resource-group']).map(v => V.vnet(st, v)) });
R('network vnet show', { args: 'g|resource-group! n|name!', help: 'Get the details of a virtual network.', tag: 'vnet', run: (a, { st }) => V.vnet(st, need(st, T.vnet, a.name, a['resource-group'])) });
R('network vnet update', { args: 'g|resource-group! n|name! dns-servers* address-prefixes*', help: 'Update a virtual network.', tag: 'vnet-update', write: true, example: '-g MyResourceGroup -n MyVnet --dns-servers 10.0.0.4 10.0.0.5', run(a, { st }) { const v = need(st, T.vnet, a.name, a['resource-group']); if (a['dns-servers']) H.ok(AZ.vnetDnsSet(st, v, a['dns-servers'].filter(x => x !== '""' && x !== ''), { via: 'cli' })); return V.vnet(st, v); } });
R('network vnet subnet list', { args: 'g|resource-group! vnet-name!', help: 'List the subnets in a virtual network.', tag: 'subnet', table: [['AddressPrefix', 'addressPrefix'], ['Name', 'name'], ['NetworkSecurityGroup', x => x.networkSecurityGroup ? x.networkSecurityGroup.id.split('/').pop() : ''], ['RouteTable', x => x.routeTable ? x.routeTable.id.split('/').pop() : ''], ['ServiceEndpoints', x => (x.serviceEndpoints || []).map(s => s.service).join(', ')], ['ProvisioningState', 'provisioningState'], ['ResourceGroup', 'resourceGroup']], run(a, { st }) { const v = need(st, T.vnet, a['vnet-name'], a['resource-group']); return v.subnets.map(s => V.subnet(st, v, s)); } });
function subnetRef(st, a, nameKey) { const v = need(st, T.vnet, a['vnet-name'], a['resource-group']); const s = v.subnets.find(x => lc(x.name) === lc(a[nameKey || 'name'])); if (!s) throw AZ.err('NotFound', `Resource /subscriptions/${st.sub.id}/resourceGroups/${a['resource-group']}/providers/Microsoft.Network/virtualNetworks/${v.name}/subnets/${a[nameKey || 'name']} not found.`); return { vnet: v, subnet: s, id: AZ.subnetId(v, s.name) }; }
R('network vnet subnet show', { args: 'g|resource-group! vnet-name! n|name!', help: 'Show details of a subnet.', tag: 'subnet', run(a, { st }) { const r = subnetRef(st, a); return V.subnet(st, r.vnet, r.subnet); } });
R('network vnet subnet update', { args: 'g|resource-group! vnet-name! n|name! network-security-group route-table service-endpoints* address-prefixes*', help: 'Update a subnet.', tag: 'subnet-update', write: true, run(a, { st }) {
  const r = subnetRef(st, a); const patch = {};
  if ('network-security-group' in a) { const v = a['network-security-group']; patch.nsg = v === '' || v === '""' ? null : (byName(st, T.nsg, v, String(v).startsWith('/') ? null : a['resource-group']) || byName(st, T.nsg, v)); if (v && v !== '""' && !patch.nsg) throw AZ.err('InvalidResourceReference', `Resource ${v} referenced by resource ${r.id} was not found.`); }
  if ('route-table' in a) { const v = a['route-table']; patch.routeTable = v === '' || v === '""' ? null : (byName(st, T.rt, v, String(v).startsWith('/') ? null : a['resource-group']) || byName(st, T.rt, v)); if (v && v !== '""' && !patch.routeTable) throw AZ.err('InvalidResourceReference', `Resource ${v} referenced by resource ${r.id} was not found.`); }
  if (a['service-endpoints']) patch.serviceEndpoints = a['service-endpoints'].filter(x => x !== '""' && x !== '');
  H.ok(AZ.subnetUpdate(st, r, patch, { via: 'cli' })); return V.subnet(st, r.vnet, r.subnet);
} });
R('network vnet peering list', { args: 'g|resource-group! vnet-name!', help: 'List peerings.', tag: 'peering', table: [['Name', 'name'], ['PeeringState', 'peeringState'], ['PeeringSyncLevel', 'peeringSyncLevel'], ['AllowVirtualNetworkAccess', 'allowVirtualNetworkAccess'], ['AllowForwardedTraffic', 'allowForwardedTraffic'], ['AllowGatewayTransit', 'allowGatewayTransit'], ['UseRemoteGateways', 'useRemoteGateways'], ['ResourceGroup', 'resourceGroup']], run(a, { st }) { const v = need(st, T.vnet, a['vnet-name'], a['resource-group']); return v.virtualNetworkPeerings.map(p => V.peering(st, v, p)); } });
R('network vnet peering show', { args: 'g|resource-group! vnet-name! n|name!', help: 'Show details of a peering.', tag: 'peering', run(a, { st }) { const v = need(st, T.vnet, a['vnet-name'], a['resource-group']); const p = v.virtualNetworkPeerings.find(x => lc(x.name) === lc(a.name)); if (!p) throw AZ.err('NotFound', `Resource ${v.id}/virtualNetworkPeerings/${a.name} not found.`); return V.peering(st, v, p); } });
const PEER_FLAGS = 'allow-vnet-access? allow-forwarded-traffic? allow-gateway-transit? use-remote-gateways?';
function applyPeerFlags(p, a) {
  if ('allow-vnet-access' in a) p.allowVirtualNetworkAccess = !!a['allow-vnet-access'];
  if ('allow-forwarded-traffic' in a) p.allowForwardedTraffic = !!a['allow-forwarded-traffic'];
  if ('allow-gateway-transit' in a) p.allowGatewayTransit = !!a['allow-gateway-transit'];
  if ('use-remote-gateways' in a) p.useRemoteGateways = !!a['use-remote-gateways'];
  (a.set || []).forEach(kv => { const [k, v] = String(kv).split('='); const key = ['allowVirtualNetworkAccess', 'allowForwardedTraffic', 'allowGatewayTransit', 'useRemoteGateways'].find(x => lc(x) === lc(k.replace(/^properties\./, ''))); if (!key) throw plain(`Couldn't find '${k}' in ''. Available options: ['allowForwardedTraffic', 'allowGatewayTransit', 'allowVirtualNetworkAccess', 'useRemoteGateways']`); p[key] = /^true$/i.test(v); });
}
R('network vnet peering create', { args: 'g|resource-group! n|name! vnet-name! remote-vnet! ' + PEER_FLAGS, help: 'Create a virtual network peering connection.', tag: 'peering-create', write: true, example: '-g MyResourceGroup -n VNet1ToVNet2 --vnet-name VNet1 --remote-vnet /subscriptions/<sub>/resourceGroups/RG/providers/Microsoft.Network/virtualNetworks/VNet2 --allow-vnet-access', run(a, { st }) {
  const v = need(st, T.vnet, a['vnet-name'], a['resource-group']); const remote = byName(st, T.vnet, a['remote-vnet'], String(a['remote-vnet']).startsWith('/') ? null : a['resource-group']) || byName(st, T.vnet, a['remote-vnet']);
  if (!remote) throw AZ.err('InvalidResourceReference', `Resource ${a['remote-vnet']} referenced by resource ${v.id}/virtualNetworkPeerings/${a.name} was not found.`);
  if (v.virtualNetworkPeerings.some(p => lc(p.name) === lc(a.name))) throw AZ.err('Conflict', `Peering ${a.name} already exists.`);
  const p = { name: a.name, remoteVirtualNetwork: { id: remote.id }, allowVirtualNetworkAccess: true, allowForwardedTraffic: false, allowGatewayTransit: false, useRemoteGateways: false }; applyPeerFlags(p, a);
  H.ok(AZ.peeringSet(st, v, p, { via: 'cli' })); return V.peering(st, v, v.virtualNetworkPeerings.find(x => x.name === a.name));
} });
R('network vnet peering update', { args: 'g|resource-group! n|name! vnet-name! set* ' + PEER_FLAGS, help: 'Update a peering.', tag: 'peering-update', write: true, example: '-g MyResourceGroup -n VNet1ToVNet2 --vnet-name VNet1 --set allowForwardedTraffic=true', run(a, { st }) {
  const v = need(st, T.vnet, a['vnet-name'], a['resource-group']); const cur = v.virtualNetworkPeerings.find(x => lc(x.name) === lc(a.name)); if (!cur) throw AZ.err('NotFound', `Peering ${a.name} not found.`);
  const p = AZ.clone(cur); applyPeerFlags(p, a); H.ok(AZ.peeringSet(st, v, p, { via: 'cli' })); return V.peering(st, v, v.virtualNetworkPeerings.find(x => x.name === cur.name));
} });

/* ================= network: NICs, effective rules and routes ================= */
R('network nic list', { args: 'g|resource-group', help: 'List network interfaces.', tag: 'nic', run: (a, { st }) => H.list(st, T.nic, a['resource-group']).map(n => V.nic(st, n)) });
R('network nic show', { args: 'g|resource-group! n|name!', help: 'Get the details of a network interface.', tag: 'nic', run: (a, { st }) => V.nic(st, need(st, T.nic, a.name, a['resource-group'])) });
R('network nic update', { args: 'g|resource-group! n|name! network-security-group ip-forwarding? dns-servers* accelerated-networking?', help: 'Update a network interface.', tag: 'nic-update', write: true, run(a, { st }) {
  const nic = need(st, T.nic, a.name, a['resource-group']); const patch = {};
  if ('network-security-group' in a) { const v = a['network-security-group']; patch.nsg = v === '' || v === '""' ? null : (byName(st, T.nsg, v, String(v).startsWith('/') ? null : a['resource-group']) || byName(st, T.nsg, v)); if (v && v !== '""' && !patch.nsg) throw AZ.err('InvalidResourceReference', `Resource ${v} was not found.`); }
  if ('ip-forwarding' in a) patch.ipForwarding = !!a['ip-forwarding'];
  if (a['dns-servers']) patch.dnsServers = a['dns-servers'].filter(x => x !== '""' && x !== '');
  H.ok(AZ.nicUpdate(st, nic, patch, { via: 'cli' })); return V.nic(st, nic);
} });
R('network nic ip-config update', { args: 'g|resource-group! nic-name! n|name! public-ip-address private-ip-address', help: 'Update an IP configuration.', tag: 'nic-update', write: true, run(a, { st }) {
  const nic = need(st, T.nic, a['nic-name'], a['resource-group']); const c = nic.ipConfigurations.find(x => lc(x.name) === lc(a.name)); if (!c) throw AZ.err('NotFound', `IP configuration ${a.name} not found.`);
  if ('public-ip-address' in a) { const v = a['public-ip-address']; const pip = v === '' || v === '""' ? null : (byName(st, T.pip, v, String(v).startsWith('/') ? null : a['resource-group']) || byName(st, T.pip, v)); if (v && v !== '""' && !pip) throw AZ.err('InvalidResourceReference', `Resource ${v} was not found.`); H.ok(AZ.nicUpdate(st, nic, { pip }, { via: 'cli' })); }
  return V.ipConfig(st, nic, c);
} });
R('network nic list-effective-nsg', { args: 'g|resource-group! n|name!', help: 'List all effective network security groups applied to a network interface.', tag: 'effective-nsg', example: '-g MyResourceGroup -n MyNic', table: d => { const rows = []; for (const it of d.value) { const nic = it.association.networkInterface ? it.association.networkInterface.id.split('/').pop() : '-'; const sub = it.association.subnet ? it.association.subnet.id.split('/').pop() : '-'; const nsg = it.networkSecurityGroup.id.split('/').pop(); for (const r of it.effectiveSecurityRules) rows.push({ NIC: nic, Subnet: sub, NSG: nsg, 'Rule Name': r.name, Protocol: r.protocol, Direction: r.direction, Priority: r.priority, Access: r.access, Source: (r.sourceAddressPrefixes || []).join(','), Destination: ((l) => l.length > 2 ? l.slice(0, 2).join(',') + ',…' : l.join(','))(r.destinationAddressPrefixes || []), DestPort: (r.destinationPortRanges || []).join(',') }); } return rows; }, run(a, { st }) {
  const nic = need(st, T.nic, a.name, a['resource-group']); const vm = AZ.vmOfNic(st, nic);
  if (!vm || vm.power !== 'running') throw AZ.err('NicNotAssociatedWithRunningVm', `Network interface ${nic.id} is not associated with a running virtual machine. Effective security rules can be calculated only for a NIC attached to a running VM.`);
  const { subnetNsg, nicNsg, subnet } = AZ.nsgsOfNic(st, nic); const ctx = AZ.vnetTagPrefixes(st, subnet.vnet);
  const expand = p => { const l = String(p); if (lc(l) === 'virtualnetwork') return ctx; if (lc(l) === 'azureloadbalancer') return ['168.63.129.16/32']; if (lc(l) === 'internet') return null; const t = AZ.TAGS[Object.keys(AZ.TAGS).find(k => lc(k) === lc(l))]; return t || null; };
  const port = p => (String(p) === '*' ? '0-65535' : /-/.test(String(p)) ? String(p) : p + '-' + p);
  const pref = p => (p === '*' ? '0.0.0.0/0' : p);
  const eff = (nsg, r, dflt) => { const src = (r.sourceAddressPrefixes || []).length ? r.sourceAddressPrefixes : [r.sourceAddressPrefix]; const dst = (r.destinationAddressPrefixes || []).length ? r.destinationAddressPrefixes : [r.destinationAddressPrefix]; const dp = (r.destinationPortRanges || []).length ? r.destinationPortRanges : [r.destinationPortRange]; const xs = src.length === 1 ? expand(src[0]) : null, xd = dst.length === 1 ? expand(dst[0]) : null; return { access: r.access, destinationAddressPrefix: dst.length === 1 ? pref(dst[0]) : null, destinationAddressPrefixes: dst.map(pref), destinationPortRange: dp.length === 1 ? port(dp[0]) : null, destinationPortRanges: dp.map(port), direction: r.direction, expandedDestinationAddressPrefix: xd, expandedSourceAddressPrefix: xs, name: (dflt ? 'defaultSecurityRules/' : 'securityRules/') + r.name, priority: r.priority, protocol: r.protocol === '*' ? 'All' : r.protocol, sourceAddressPrefix: src.length === 1 ? pref(src[0]) : null, sourceAddressPrefixes: src.map(pref), sourcePortRange: '0-65535', sourcePortRanges: ['0-65535'] }; };
  const val = [];
  if (subnetNsg) val.push({ association: { networkInterface: null, subnet: { id: subnet.id, resourceGroup: subnet.vnet.resourceGroup } }, effectiveSecurityRules: subnetNsg.securityRules.slice().sort((x, y) => x.priority - y.priority).map(r => eff(subnetNsg, r)).concat(AZ.defaultRules().map(r => eff(subnetNsg, r, true))), networkSecurityGroup: { id: subnetNsg.id, resourceGroup: subnetNsg.resourceGroup }, tagMap: {} });
  if (nicNsg) val.push({ association: { networkInterface: { id: nic.id, resourceGroup: nic.resourceGroup }, subnet: null }, effectiveSecurityRules: nicNsg.securityRules.slice().sort((x, y) => x.priority - y.priority).map(r => eff(nicNsg, r)).concat(AZ.defaultRules().map(r => eff(nicNsg, r, true))), networkSecurityGroup: { id: nicNsg.id, resourceGroup: nicNsg.resourceGroup }, tagMap: {} });
  return { value: val };
} });
R('network nic show-effective-route-table', { args: 'g|resource-group! n|name!', help: 'Show the effective route table applied to a network interface.', tag: 'effective-routes', example: '-g MyResourceGroup -n MyNic -o table', table: d => d.value.map(r => ({ Source: r.source, State: r.state, 'Address Prefix': r.addressPrefix.join(', '), 'Next Hop Type': r.nextHopType, 'Next Hop IP': (r.nextHopIpAddress || []).join(', ') })), run(a, { st }) {
  const nic = need(st, T.nic, a.name, a['resource-group']); const vm = AZ.vmOfNic(st, nic);
  if (!vm || vm.power !== 'running') throw AZ.err('NicNotAssociatedWithRunningVm', `Network interface ${nic.id} is not associated with a running virtual machine. Effective routes can be calculated only for a NIC attached to a running VM.`);
  const routes = AZ.effectiveRoutes(st, AZ.subnetOfNic(st, nic));
  return { nextLink: null, value: routes.map(r => ({ addressPrefix: [r.prefix], disableBgpRoutePropagation: false, name: r.name || null, nextHopIpAddress: r.nextHopIp ? [r.nextHopIp] : [], nextHopType: r.nextHopType, source: r.source, state: r.state })) };
} });

/* ================= network: NSGs ================= */
R('network nsg list', { args: 'g|resource-group', help: 'List network security groups.', tag: 'nsg', table: [['Location', 'location'], ['Name', 'name'], ['ProvisioningState', 'provisioningState'], ['ResourceGroup', 'resourceGroup'], ['ResourceGuid', 'resourceGuid']], run: (a, { st }) => H.list(st, T.nsg, a['resource-group']).map(n => V.nsg(st, n)) });
R('network nsg show', { args: 'g|resource-group! n|name!', help: 'Get information about a network security group.', tag: 'nsg-rules', run: (a, { st }) => V.nsg(st, need(st, T.nsg, a.name, a['resource-group'])) });
const ruleTable = [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['Priority', 'priority'], ['SourcePortRanges', x => x.sourcePortRange || (x.sourcePortRanges || []).join(' ')], ['SourceAddressPrefixes', x => x.sourceAddressPrefix || (x.sourceAddressPrefixes || []).join(' ')], ['SourceASG', () => 'None'], ['Access', 'access'], ['Protocol', 'protocol'], ['Direction', 'direction'], ['DestinationPortRanges', x => x.destinationPortRange || (x.destinationPortRanges || []).join(' ')], ['DestinationAddressPrefixes', x => x.destinationAddressPrefix || (x.destinationAddressPrefixes || []).join(' ')], ['DestinationASG', () => 'None']];
R('network nsg rule list', { args: 'g|resource-group! nsg-name! include-default?', help: 'List all rules in a network security group.', tag: 'nsg-rules', example: '-g MyResourceGroup --nsg-name MyNsg --include-default -o table', table: ruleTable, run(a, { st }) { const nsg = need(st, T.nsg, a['nsg-name'], a['resource-group']); const custom = nsg.securityRules.slice().sort((x, y) => x.priority - y.priority).map(r => V.rule(st, nsg, r, false)); return a['include-default'] ? custom.concat(AZ.defaultRules().map(r => V.rule(st, nsg, r, true))) : custom; } });
R('network nsg rule show', { args: 'g|resource-group! nsg-name! n|name!', help: 'Get the details of a network security group rule.', tag: 'nsg-rules', table: ruleTable, run(a, { st }) { const nsg = need(st, T.nsg, a['nsg-name'], a['resource-group']); const r = nsg.securityRules.find(x => lc(x.name) === lc(a.name)); if (!r) { const d = AZ.defaultRules().find(x => lc(x.name) === lc(a.name)); if (d) return V.rule(st, nsg, d, true); throw AZ.err('NotFound', `Resource ${nsg.id}/securityRules/${a.name} not found.`); } return V.rule(st, nsg, r, false); } });
const RULE_ARGS = 'access direction protocol source-address-prefixes* source-port-ranges* destination-address-prefixes* destination-port-ranges* description';
function ruleFrom(a, base) {
  const r = base ? AZ.clone(base) : AZ.rule({ name: a.name, priority: +a.priority, direction: 'Inbound', access: 'Allow', protocol: '*', src: '*', ports: '80', dst: '*' });
  const pick = (v, list, n) => { const x = list.find(y => lc(y) === lc(v)); if (!x) throw plain(`argument --${n}: invalid choice: '${v}' (choose from ${list.map(y => "'" + y + "'").join(', ')})`); return x; };
  if (a.name) r.name = a.name; if (a.priority != null) r.priority = +a.priority;
  if (a.access) r.access = pick(a.access, ['Allow', 'Deny'], 'access');
  if (a.direction) r.direction = pick(a.direction, ['Inbound', 'Outbound'], 'direction');
  if (a.protocol) r.protocol = pick(a.protocol, ['*', 'Tcp', 'Udp', 'Icmp', 'Ah', 'Esp'], 'protocol');
  const setPair = (key, vals) => { if (!vals) return; vals = vals.filter(x => x !== ''); if (vals.length === 1) { r[key] = vals[0]; r[key + 'es'] = []; } else { r[key] = null; r[key + 'es'] = vals; } };
  setPair('sourceAddressPrefix', a['source-address-prefixes']); setPair('destinationAddressPrefix', a['destination-address-prefixes']);
  if (a['source-port-ranges']) { const v = a['source-port-ranges']; if (v.length === 1) { r.sourcePortRange = v[0]; r.sourcePortRanges = []; } else { r.sourcePortRange = null; r.sourcePortRanges = v; } }
  if (a['destination-port-ranges']) { const v = a['destination-port-ranges']; if (v.length === 1) { r.destinationPortRange = v[0]; r.destinationPortRanges = []; } else { r.destinationPortRange = null; r.destinationPortRanges = v; } }
  if (a.description) r.description = a.description;
  return r;
}
R('network nsg rule create', { args: 'g|resource-group! nsg-name! n|name! priority! ' + RULE_ARGS, help: 'Create a network security group rule.', tag: 'nsg-rule-set', write: true, example: '-g MyResourceGroup --nsg-name MyNsg -n Allow-SSH-Office --priority 100 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes 198.51.100.24 --destination-port-ranges 22', run(a, { st }) { const nsg = need(st, T.nsg, a['nsg-name'], a['resource-group']); if (nsg.securityRules.some(r => lc(r.name) === lc(a.name))) throw AZ.err('Conflict', `Security rule ${a.name} already exists. Use 'az network nsg rule update' to change it.`); const r = ruleFrom(a); H.ok(AZ.nsgRuleSet(st, nsg, r, { via: 'cli' })); return V.rule(st, nsg, r, false); } });
R('network nsg rule update', { args: 'g|resource-group! nsg-name! n|name! priority set* ' + RULE_ARGS, help: 'Update a network security group rule.', tag: 'nsg-rule-set', write: true, run(a, { st }) { const nsg = need(st, T.nsg, a['nsg-name'], a['resource-group']); const cur = nsg.securityRules.find(r => lc(r.name) === lc(a.name)); if (!cur) throw AZ.err('NotFound', `Resource ${nsg.id}/securityRules/${a.name} not found.`); const r = ruleFrom(a, cur); H.ok(AZ.nsgRuleSet(st, nsg, r, { via: 'cli' })); return V.rule(st, nsg, r, false); } });
R('network nsg rule delete', { args: 'g|resource-group! nsg-name! n|name!', help: 'Delete a network security group rule.', tag: 'nsg-rule-delete', write: true, run(a, { st }) { const nsg = need(st, T.nsg, a['nsg-name'], a['resource-group']); H.ok(AZ.nsgRuleDelete(st, nsg, a.name, { via: 'cli' })); return undefined; } });

/* ================= network: public IPs, routes ================= */
R('network public-ip list', { args: 'g|resource-group', help: 'List public IP addresses.', tag: 'pip', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['Location', 'location'], ['Zones', x => (x.zones || []).join(',')], ['Address', 'ipAddress'], ['IdleTimeoutInMinutes', 'idleTimeoutInMinutes'], ['ProvisioningState', 'provisioningState']], run: (a, { st }) => H.list(st, T.pip, a['resource-group']).map(p => V.pip(st, p)) });
R('network public-ip show', { args: 'g|resource-group! n|name!', help: 'Get the details of a public IP address.', tag: 'pip', run: (a, { st }) => V.pip(st, need(st, T.pip, a.name, a['resource-group'])) });
R('network public-ip delete', { args: 'g|resource-group! n|name!', help: 'Delete a public IP address.', tag: 'pip-delete', write: true, run(a, { st }) { const p = need(st, T.pip, a.name, a['resource-group']); if (p.ipConfiguration) throw AZ.err('PublicIPAddressCannotBeDeleted', `Public IP address ${p.id} can not be deleted since it is still allocated to resource ${p.ipConfiguration.id}. In order to delete the public IP, disassociate/detach the Public IP address from the resource.`); H.ok(AZ.resDelete(st, p, { via: 'cli' })); return undefined; } });
R('network route-table list', { args: 'g|resource-group', help: 'List route tables.', tag: 'route-table', table: [['DisableBgpRoutePropagation', 'disableBgpRoutePropagation'], ['Location', 'location'], ['Name', 'name'], ['ProvisioningState', 'provisioningState'], ['ResourceGroup', 'resourceGroup']], run: (a, { st }) => H.list(st, T.rt, a['resource-group']).map(r => V.routeTable(st, r)) });
R('network route-table show', { args: 'g|resource-group! n|name!', help: 'Get the details of a route table.', tag: 'route-table', run: (a, { st }) => V.routeTable(st, need(st, T.rt, a.name, a['resource-group'])) });
R('network route-table route list', { args: 'g|resource-group! route-table-name!', help: 'List routes in a route table.', tag: 'route-table', table: [['AddressPrefix', 'addressPrefix'], ['HasBgpOverride', 'hasBgpOverride'], ['Name', 'name'], ['NextHopIpAddress', 'nextHopIpAddress'], ['NextHopType', 'nextHopType'], ['ProvisioningState', 'provisioningState'], ['ResourceGroup', 'resourceGroup']], run(a, { st }) { const rt = need(st, T.rt, a['route-table-name'], a['resource-group']); return rt.routes.map(r => V.route(st, rt, r)); } });
R('network route-table route show', { args: 'g|resource-group! route-table-name! n|name!', help: 'Get the details of a route.', tag: 'route-table', run(a, { st }) { const rt = need(st, T.rt, a['route-table-name'], a['resource-group']); const r = rt.routes.find(x => lc(x.name) === lc(a.name)); if (!r) throw AZ.err('NotFound', `Route ${a.name} not found.`); return V.route(st, rt, r); } });
const HOPS = ['Internet', 'None', 'VirtualAppliance', 'VirtualNetworkGateway', 'VnetLocal'];
function routeFromArgs(a, base) { const r = base ? AZ.clone(base) : { name: a.name }; if (a['address-prefix']) r.addressPrefix = a['address-prefix']; if (a['next-hop-type']) { const t = HOPS.find(x => lc(x) === lc(a['next-hop-type'])); if (!t) throw plain(`argument --next-hop-type: invalid choice: '${a['next-hop-type']}' (choose from ${HOPS.map(x => "'" + x + "'").join(', ')})`); r.nextHopType = t; if (t !== 'VirtualAppliance') r.nextHopIpAddress = null; } if ('next-hop-ip-address' in a) r.nextHopIpAddress = a['next-hop-ip-address'] || null; return r; }
R('network route-table route create', { args: 'g|resource-group! route-table-name! n|name! address-prefix! next-hop-type! next-hop-ip-address', help: 'Create a route in a route table.', tag: 'route-set', write: true, run(a, { st }) { const rt = need(st, T.rt, a['route-table-name'], a['resource-group']); if (rt.routes.some(r => lc(r.name) === lc(a.name))) throw AZ.err('Conflict', `Route ${a.name} already exists.`); const r = routeFromArgs(a); H.ok(AZ.routeSet(st, rt, r, { via: 'cli' })); return V.route(st, rt, rt.routes.find(x => x.name === r.name)); } });
R('network route-table route update', { args: 'g|resource-group! route-table-name! n|name! address-prefix next-hop-type next-hop-ip-address', help: 'Update a route in a route table.', tag: 'route-set', write: true, run(a, { st }) { const rt = need(st, T.rt, a['route-table-name'], a['resource-group']); const cur = rt.routes.find(r => lc(r.name) === lc(a.name)); if (!cur) throw AZ.err('NotFound', `Route ${a.name} not found.`); const r = routeFromArgs(a, cur); H.ok(AZ.routeSet(st, rt, r, { via: 'cli' })); return V.route(st, rt, rt.routes.find(x => x.name === r.name)); } });
R('network route-table route delete', { args: 'g|resource-group! route-table-name! n|name!', help: 'Delete a route from a route table.', tag: 'route-delete', write: true, run(a, { st }) { const rt = need(st, T.rt, a['route-table-name'], a['resource-group']); H.ok(AZ.routeDelete(st, rt, a.name, { via: 'cli' })); return undefined; } });

/* ================= network: private endpoints and Private DNS ================= */
R('network private-endpoint list', { args: 'g|resource-group', help: 'List private endpoints.', tag: 'pe', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['Location', 'location'], ['Subnet', x => x.subnet.id.split('/').pop()], ['Fqdn', x => (x.customDnsConfigs[0] || {}).fqdn], ['IpAddress', x => ((x.customDnsConfigs[0] || {}).ipAddresses || []).join(',')]], run: (a, { st }) => H.list(st, T.pe, a['resource-group']).map(p => V.pe(st, p)) });
R('network private-endpoint show', { args: 'g|resource-group! n|name!', help: 'Get the details of a private endpoint.', tag: 'pe', run: (a, { st }) => V.pe(st, need(st, T.pe, a.name, a['resource-group'])) });
R('network private-dns zone list', { args: 'g|resource-group', help: 'List Private DNS zones.', tag: 'pdns', table: [['ZoneName', 'name'], ['ResourceGroup', 'resourceGroup'], ['RecordSets', 'numberOfRecordSets'], ['VirtualNetworkLinks', 'numberOfVirtualNetworkLinks'], ['VirtualNetworkLinksWithRegistration', 'numberOfVirtualNetworkLinksWithRegistration']], run: (a, { st }) => H.list(st, T.pdns, a['resource-group']).map(z => V.zone(st, z)) });
R('network private-dns zone show', { args: 'g|resource-group! n|name!', help: 'Get a Private DNS zone.', tag: 'pdns', run: (a, { st }) => V.zone(st, need(st, T.pdns, a.name, a['resource-group'])) });
R('network private-dns link vnet list', { args: 'g|resource-group! z|zone-name!', help: 'List the virtual network links to the specified Private DNS zone.', tag: 'pdns-links', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['RegistrationEnabled', 'registrationEnabled'], ['VirtualNetwork', x => x.virtualNetwork.id], ['ProvisioningState', 'provisioningState'], ['VirtualNetworkLinkState', 'virtualNetworkLinkState']], run(a, { st }) { const z = need(st, T.pdns, a['zone-name'], a['resource-group']); return z.links.map(l => V.zoneLink(st, z, l)); } });
R('network private-dns link vnet create', { args: 'g|resource-group! z|zone-name! n|name! v|virtual-network! e|registration-enabled!', help: 'Create a virtual network link to the specified Private DNS zone.', tag: 'pdns-link-create', write: true, example: '-g MyResourceGroup -z privatelink.blob.core.windows.net -n MyLink -v /subscriptions/<sub>/resourceGroups/RG/providers/Microsoft.Network/virtualNetworks/MyVnet -e false', run(a, { st }) {
  const z = need(st, T.pdns, a['zone-name'], a['resource-group']); const v = byName(st, T.vnet, a['virtual-network'], String(a['virtual-network']).startsWith('/') ? null : a['resource-group']) || byName(st, T.vnet, a['virtual-network']);
  if (!v) throw AZ.err('InvalidResourceReference', `Virtual network '${a['virtual-network']}' not found. When the network is in another resource group, pass its full resource ID.`);
  if (z.links.some(l => lc(l.name) === lc(a.name))) throw AZ.err('Conflict', `A link named ${a.name} already exists.`);
  H.ok(AZ.zoneLink(st, z, a.name, v, H.bool(a['registration-enabled']), { via: 'cli' })); return V.zoneLink(st, z, z.links.find(l => l.name === a.name));
} });
R('network private-dns record-set a list', { args: 'g|resource-group! z|zone-name!', help: 'List all A record sets in a zone.', tag: 'pdns-records', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['Ttl', 'ttl'], ['Type', () => 'A'], ['AutoRegistered', 'isAutoRegistered'], ['Metadata', () => '']], run(a, { st }) { const z = need(st, T.pdns, a['zone-name'], a['resource-group']); return z.records.filter(r => r.type === 'A').map(r => V.recordSet(st, z, r)); } });
R('network private-dns record-set a show', { args: 'g|resource-group! z|zone-name! n|name!', help: 'Get the details of an A record set.', tag: 'pdns-records', run(a, { st }) { const z = need(st, T.pdns, a['zone-name'], a['resource-group']); const r = z.records.find(x => lc(x.name) === lc(a.name)); if (!r) throw AZ.err('NotFound', `The resource record '${a.name}' does not exist in resource group '${a['resource-group']}' of subscription '${st.sub.id}'.`); return V.recordSet(st, z, r); } });
R('network private-dns record-set a add-record', { args: 'g|resource-group! z|zone-name! n|record-set-name! a|ipv4-address!', help: 'Add an A record.', tag: 'pdns-record-set', write: true, run(a, { st }) { const z = need(st, T.pdns, a['zone-name'], a['resource-group']); if (!AZ.ip.isIp(a['ipv4-address'])) throw plain(`argument --ipv4-address/-a: invalid IPv4 address: '${a['ipv4-address']}'`); H.ok(AZ.zoneRecordAdd(st, z, a['record-set-name'], a['ipv4-address'], { via: 'cli' })); return V.recordSet(st, z, z.records.find(r => lc(r.name) === lc(a['record-set-name']))); } });
R('network private-dns record-set a remove-record', { args: 'g|resource-group! z|zone-name! n|record-set-name! a|ipv4-address! keep-empty-record-set?', help: 'Remove an A record from its record set.', tag: 'pdns-record-set', write: true, run(a, { st }) { const z = need(st, T.pdns, a['zone-name'], a['resource-group']); const r = z.records.find(x => lc(x.name) === lc(a['record-set-name'])); if (!r || !r.ips.includes(a['ipv4-address'])) throw AZ.err('NotFound', 'The record does not exist.'); H.ok(AZ.mutate(st, { op: 'pdns.record', target: z.id + '/A/' + r.name, lockOp: 'write', via: 'cli', armOp: 'Microsoft.Network/privateDnsZones/A/write', opName: 'Create or Update Private DNS Zone A Record Set' }, () => { r.ips = r.ips.filter(x => x !== a['ipv4-address']); if (!r.ips.length && !a['keep-empty-record-set']) z.records = z.records.filter(x => x !== r); return {}; })); return undefined; } });

/* ================= network: load balancer ================= */
R('network lb list', { args: 'g|resource-group', help: 'List load balancers.', tag: 'lb', table: [['Location', 'location'], ['Name', 'name'], ['ProvisioningState', 'provisioningState'], ['ResourceGroup', 'resourceGroup'], ['ResourceGuid', 'resourceGuid']], run: (a, { st }) => H.list(st, T.lb, a['resource-group']).map(l => V.lb(st, l)) });
R('network lb show', { args: 'g|resource-group! n|name!', help: 'Get the details of a load balancer.', tag: 'lb', run: (a, { st }) => V.lb(st, need(st, T.lb, a.name, a['resource-group'])) });
R('network lb probe list', { args: 'g|resource-group! lb-name!', help: 'List probes.', tag: 'lb-probe', table: [['IntervalInSeconds', 'intervalInSeconds'], ['Name', 'name'], ['NumberOfProbes', 'numberOfProbes'], ['Port', 'port'], ['ProbeThreshold', 'probeThreshold'], ['Protocol', 'protocol'], ['ProvisioningState', 'provisioningState'], ['RequestPath', 'requestPath'], ['ResourceGroup', 'resourceGroup']], run(a, { st }) { const lb = need(st, T.lb, a['lb-name'], a['resource-group']); return lb.probes.map(p => V.probe(st, lb, p)); } });
R('network lb probe show', { args: 'g|resource-group! lb-name! n|name!', help: 'Get the details of a probe.', tag: 'lb-probe', run(a, { st }) { const lb = need(st, T.lb, a['lb-name'], a['resource-group']); const p = lb.probes.find(x => lc(x.name) === lc(a.name)); if (!p) throw AZ.err('NotFound', `Probe ${a.name} not found.`); return V.probe(st, lb, p); } });
R('network lb probe update', { args: 'g|resource-group! lb-name! n|name! port protocol path interval number-of-probes probe-threshold', help: 'Update a probe.', tag: 'lb-probe-update', write: true, run(a, { st }) {
  const lb = need(st, T.lb, a['lb-name'], a['resource-group']); const p = lb.probes.find(x => lc(x.name) === lc(a.name)); if (!p) throw AZ.err('NotFound', `Probe ${a.name} not found.`);
  const patch = {}; if (a.port) patch.port = +a.port; if (a.protocol) { const pr = ['Tcp', 'Http', 'Https'].find(x => lc(x) === lc(a.protocol)); if (!pr) throw plain(`argument --protocol: invalid choice: '${a.protocol}' (choose from 'Http', 'Https', 'Tcp')`); patch.protocol = pr; } if (a.path) patch.requestPath = a.path; if (a.interval) patch.intervalInSeconds = +a.interval;
  if ((patch.protocol || p.protocol) !== 'Tcp' && !(patch.requestPath || p.requestPath)) throw AZ.err('InvalidRequestFormat', 'RequestPath is required when Protocol is Http or Https.');
  H.ok(AZ.probeUpdate(st, lb, p, patch, { via: 'cli' })); return V.probe(st, lb, p);
} });
R('network lb rule list', { args: 'g|resource-group! lb-name!', help: 'List load balancing rules.', tag: 'lb', table: [['BackendPort', 'backendPort'], ['EnableFloatingIP', 'enableFloatingIP'], ['FrontendPort', 'frontendPort'], ['IdleTimeoutInMinutes', 'idleTimeoutInMinutes'], ['LoadDistribution', 'loadDistribution'], ['Name', 'name'], ['Protocol', 'protocol'], ['ProvisioningState', 'provisioningState'], ['ResourceGroup', 'resourceGroup']], run(a, { st }) { const lb = need(st, T.lb, a['lb-name'], a['resource-group']); return lb.loadBalancingRules.map(r => V.lbRule(st, lb, r)); } });
R('network lb address-pool list', { args: 'g|resource-group! lb-name!', help: 'List address pools.', tag: 'lb', run(a, { st }) { const lb = need(st, T.lb, a['lb-name'], a['resource-group']); return lb.backendAddressPools.map(p => V.pool(st, lb, p)); } });

/* ================= network watcher ================= */
function vmRef(st, a, key) { const v = a[key]; const vm = String(v).startsWith('/') ? AZ.get(st, v) : AZ.find(st, T.vm, v, a['resource-group']) || AZ.find(st, T.vm, v); if (!vm) throw AZ.err('ResourceNotFound', `The Resource 'Microsoft.Compute/virtualMachines/${String(v).split('/').pop()}' under resource group '${a['resource-group'] || '?'}' was not found.`); return vm; }
R('network watcher test-connectivity', { args: 'g|resource-group source-resource! dest-resource dest-address dest-port protocol source-port valid-status-codes* method headers* preferred-ip-version', help: 'Test if a connection can be established between a Virtual Machine and a given endpoint.', tag: 'test-connectivity', example: '-g MyResourceGroup --source-resource MyVmA --dest-resource MyVmB --dest-port 22', run(a, { st, I }) {
  const vm = vmRef(st, a, 'source-resource');
  if (!vm.extensions.some(e => /NetworkWatcher/.test(e.type))) throw AZ.err('NetworkWatcherAgentNotInstalled', `Network Watcher agent extension is not installed on the source VM '${vm.name}'.`);
  let dst; if (a['dest-resource']) dst = { vm: vmRef(st, a, 'dest-resource').id }; else if (a['dest-address']) dst = AZ.ip.isIp(a['dest-address']) ? { ip: a['dest-address'] } : { fqdn: a['dest-address'] }; else throw plain('usage error: --dest-resource ID | --dest-address ADDRESS');
  const proto = lc(a.protocol || 'tcp') === 'icmp' ? 'Icmp' : 'Tcp'; const port = a['dest-port'] ? +a['dest-port'] : (proto === 'Icmp' ? null : 80);
  const r = AZ.connect(st, { vm: vm.id }, dst, port, proto);
  AZ.emit(st, { kind: 'verify', how: 'test-connectivity', src: vm.id, dst, port, ok: r.ok });
  const hops = r.hops.map((h, i) => ({ address: h.address, id: AZ.guid('hop:' + i + h.address), issues: i === r.hops.length - 1 && !r.ok ? r.issues : [], links: [], nextHopIds: i < r.hops.length - 1 ? [AZ.guid('hop:' + (i + 1) + r.hops[i + 1].address)] : [], previousHopIds: [], previousLinks: [], resourceId: h.resourceId || null, type: h.type }));
  if (!r.ok && !hops.length) hops.push({ address: null, id: AZ.guid('hop:x'), issues: r.issues, links: [], nextHopIds: [], resourceId: vm.id, type: 'Source' });
  if (!r.ok && hops.length && !hops[hops.length - 1].issues.length) hops[hops.length - 1].issues = r.issues;
  return { avgLatencyInMs: r.ok ? 1 : null, connectionStatus: r.status, hops, maxLatencyInMs: r.ok ? 2 : null, minLatencyInMs: r.ok ? 1 : null, probesFailed: r.ok ? 0 : 30, probesSent: 30 };
} });
R('network watcher test-ip-flow', { args: 'g|resource-group vm! direction! protocol! local! remote! nic', help: 'Test IP flow to/from a VM given the currently configured network security group rules.', tag: 'ip-flow', example: '-g MyResourceGroup --vm MyVm --direction Inbound --protocol TCP --local 10.0.0.4:22 --remote 203.0.113.25:60000', table: [['Access', 'access'], ['RuleName', 'ruleName']], run(a, { st }) {
  const vm = vmRef(st, a, 'vm'); const nic = AZ.nicOfVm(st, vm);
  const dir = ['Inbound', 'Outbound'].find(x => lc(x) === lc(a.direction)); if (!dir) throw plain(`argument --direction: invalid choice: '${a.direction}' (choose from 'Inbound', 'Outbound')`);
  const proto = ['TCP', 'UDP'].find(x => lc(x) === lc(a.protocol)); if (!proto) throw plain(`argument --protocol: invalid choice: '${a.protocol}' (choose from 'TCP', 'UDP')`);
  const [lip, lport] = String(a.local).split(':'); const [rip, rport] = String(a.remote).split(':');
  if (lip !== AZ.nicIp(nic)) throw AZ.err('InvalidLocalIPAddress', `Local IP address ${lip} does not belong to the VM's NIC (${AZ.nicIp(nic)}).`);
  const pkt = dir === 'Inbound' ? { src: rip, dst: lip, dport: lport === '*' ? null : +lport, proto: proto === 'TCP' ? 'Tcp' : 'Udp' } : { src: lip, dst: rip, dport: rport === '*' ? null : +rport, proto: proto === 'TCP' ? 'Tcp' : 'Udp' };
  const f = AZ.nicFilter(st, nic, dir, pkt);
  const last = f.allowed ? f.steps.filter(s => s.nsg).pop() : f.deny;
  AZ.emit(st, { kind: 'verify', how: 'ip-flow', vm: vm.id, pkt, dir, ok: f.allowed });
  return { access: f.allowed ? 'Allow' : 'Deny', ruleName: last ? last.label : 'NoNsg' };
} });
R('network watcher show-next-hop', { args: 'g|resource-group vm! source-ip! dest-ip! nic', help: 'Get information on the \'next hop\' of a VM.', tag: 'next-hop', table: [['NextHopIpAddress', 'nextHopIpAddress'], ['NextHopType', 'nextHopType'], ['RouteTableId', 'routeTableId']], run(a, { st }) {
  const vm = vmRef(st, a, 'vm'); const nic = AZ.nicOfVm(st, vm);
  if (a['source-ip'] !== AZ.nicIp(nic)) throw AZ.err('InvalidSourceIPAddress', `Source IP address ${a['source-ip']} does not belong to VM ${vm.name}.`);
  const r = AZ.pickRoute(AZ.effectiveRoutes(st, AZ.subnetOfNic(st, nic)), a['dest-ip']);
  return { nextHopIpAddress: r && r.nextHopIp ? r.nextHopIp : null, nextHopType: r ? (r.nextHopType === 'VNetPeering' ? 'VNetPeering' : r.nextHopType) : 'None', routeTableId: r && r.source === 'User' ? r.routeTableId : 'System Route' };
} });

/* ================= storage ================= */
const saTable = null;
R('storage account list', { args: 'g|resource-group', help: 'List storage accounts.', tag: 'sa-show', run: (a, { st }) => H.list(st, T.sa, a['resource-group']).map(s => V.storage(st, s)) });
R('storage account show', { args: 'g|resource-group n|name!', help: 'Show storage account properties.', tag: 'sa-show', example: '-n mystorageaccount --query networkRuleSet', run: (a, { st }) => V.storage(st, need(st, T.sa, a.name, a['resource-group'])) });
R('storage account update', { args: 'g|resource-group n|name! sku default-action public-network-access allow-shared-key-access allow-blob-public-access bypass* min-tls-version https-only', help: 'Update the properties of a storage account.', tag: 'sa-update', write: true, run(a, { st }) {
  const sa = need(st, T.sa, a.name, a['resource-group']); const patch = {};
  const pick = (v, list, n) => { const x = list.find(y => lc(y) === lc(v)); if (!x) throw plain(`argument --${n}: invalid choice: '${v}' (choose from ${list.map(y => "'" + y + "'").join(', ')})`); return x; };
  if (a['default-action']) patch.defaultAction = pick(a['default-action'], ['Allow', 'Deny'], 'default-action');
  if (a['public-network-access']) patch.publicNetworkAccess = pick(a['public-network-access'], ['Disabled', 'Enabled', 'SecuredByPerimeter'], 'public-network-access');
  if ('allow-shared-key-access' in a) patch.allowSharedKeyAccess = H.bool(a['allow-shared-key-access']);
  if (a.bypass) patch.bypass = a.bypass.join(', ');
  if (a['min-tls-version']) patch.minimumTlsVersion = a['min-tls-version'];
  if (a.sku) patch.sku = a.sku;
  H.ok(AZ.saUpdate(st, sa, patch, { via: 'cli' })); return V.storage(st, sa);
} });
R('storage account migration start', { args: 'account-name! g|resource-group sku! name type no-wait? y|yes?', help: 'Account Migration request can be triggered for a storage account to change its redundancy level.', tag: 'sa-migrate', write: true, example: '--account-name stcontosodata -g RG-DATA --sku Standard_ZRS --no-wait', run(a, { st, out }) {
  const sa = need(st, T.sa, a['account-name'], a['resource-group']);
  if (a.name && lc(a.name) !== 'default') throw plain(`argument --name: the name of a customer initiated migration is always 'default'.`);
  H.ok(AZ.saMigrate(st, sa, a.sku, { via: 'cli' }));
  if (out) out.note(`הבקשה התקבלה במצב SubmittedForConversion. ב-Azure ה-conversion מתחיל בדרך כלל תוך 72 שעות ורץ ברקע, ולכן ה-SKU לא משתנה במהלך המעבדה. מעקב: ‎az storage account migration show --account-name ${sa.name} -g ${AZ.parseId(sa.id).rg}‎`);
  return undefined;
} });
R('storage account migration show', { args: 'account-name! g|resource-group n|name', help: 'Get the status of the ongoing migration for the specified storage account.', tag: 'sa-migrate-show', example: '--account-name stcontosodata -g RG-DATA', run(a, { st }) {
  const sa = need(st, T.sa, a['account-name'], a['resource-group']);
  if (a.name && lc(a.name) !== 'default') throw plain(`argument --migration-name/--name/-n: invalid choice: '${a.name}' (choose from 'default')`);
  if (!sa.migration) throw plain(`(ResourceNotFound) No account migration was found for storage account '${sa.name}'.`, 'לא הוגשה בקשת conversion לחשבון הזה. מגישים אותה עם az storage account migration start.');
  return V.saMigration(st, sa);
} });
R('storage account delete', { args: 'g|resource-group n|name! y|yes?', help: 'Delete a storage account.', tag: 'sa-delete', write: true, run(a, { st, I }) { const sa = need(st, T.sa, a.name, a['resource-group']); yesOrCancel(a, I, 'מחיקת חשבון אחסון'); H.ok(AZ.resDelete(st, sa, { via: 'cli' })); return undefined; } });
function keysCheck(st, sa) { const l = AZ.lockCheck(st, sa.id, 'action'); if (l) { const e = AZ.err('ScopeLocked', `The scope '${sa.id}' cannot perform write operation because following scope(s) are locked: '${l.lock.scope}'. Please remove the lock and try again.`); e.noteHe = 'נעילת ReadOnly חוסמת גם פעולות POST כמו listKeys. לכן גישה לנתונים במפתח (וכלים שמשתמשים בו) נכשלת, בזמן ש-OAuth עם תפקיד data ממשיך לעבוד.'; throw e; } }
const fakeKey = (sa, k) => btoa(AZ.hex('key:' + sa.name + k.keyName + k.gen, 64).match(/../g).map(h => String.fromCharCode(parseInt(h, 16))).join('')).replace(/=+$/, '') + '==';
R('storage account keys list', { args: 'g|resource-group n|account-name! expand-key-type', help: 'List the access keys or Kerberos keys (if active directory enabled) for a storage account.', tag: 'sa-keys', run(a, { st }) { const sa = need(st, T.sa, a['account-name'], a['resource-group']); keysCheck(st, sa); return sa.keys.map(k => ({ creationTime: AZ.iso(k.created), keyName: k.keyName, permissions: 'FULL', value: fakeKey(sa, k) })); } });
R('storage account keys renew', { args: 'g|resource-group n|account-name! key!', help: 'Regenerate one of the access keys or Kerberos keys (if active directory enabled) for a storage account.', tag: 'sa-keys-renew', write: true, run(a, { st }) { const sa = need(st, T.sa, a['account-name'], a['resource-group']); const k = { primary: 'key1', secondary: 'key2', key1: 'key1', key2: 'key2' }[lc(a.key)]; if (!k) throw plain(`argument --key: invalid choice: '${a.key}' (choose from 'primary', 'secondary')`); H.ok(AZ.keyRenew(st, sa, k, { via: 'cli' })); return sa.keys.map(x => ({ creationTime: AZ.iso(x.created), keyName: x.keyName, permissions: 'FULL', value: fakeKey(sa, x) })); } });
R('storage account network-rule list', { args: 'g|resource-group n|account-name!', help: 'List network rules.', tag: 'sa-netrules', run(a, { st }) { const sa = need(st, T.sa, a['account-name'], a['resource-group']); const r = V.netRules(sa); return { ipRules: r.ipRules, ipv6Rules: [], resourceAccessRules: [], virtualNetworkRules: r.virtualNetworkRules }; } });
function subnetArg(st, a) { if (!a.subnet) return null; if (String(a.subnet).startsWith('/')) return a.subnet; if (!a['vnet-name']) throw plain('usage error: --subnet ID | --subnet NAME --vnet-name NAME'); const v = AZ.find(st, T.vnet, a['vnet-name'], a['resource-group']); if (!v) throw AZ.err('ResourceNotFound', `The Resource 'Microsoft.Network/virtualNetworks/${a['vnet-name']}' under resource group '${a['resource-group']}' was not found. When the network is in another resource group, pass the full subnet resource ID to --subnet.`); return AZ.subnetId(v, a.subnet); }
R('storage account network-rule add', { args: 'g|resource-group n|account-name! ip-address* subnet vnet-name action resource-id tenant-id', help: 'Add a network rule.', tag: 'sa-netrule-add', write: true, run(a, { st }) { const sa = need(st, T.sa, a['account-name'], a['resource-group']); const sid = subnetArg(st, a); if (!sid && !(a['ip-address'] || []).length) throw plain('usage error: --ip-address ADDRESS | --subnet ID'); for (const ip of a['ip-address'] || []) H.ok(AZ.saNetRuleAdd(st, sa, { ip }, { via: 'cli' })); if (sid) H.ok(AZ.saNetRuleAdd(st, sa, { subnetId: sid }, { via: 'cli' })); const r = V.netRules(sa); return { bypass: r.bypass, defaultAction: r.defaultAction, ipRules: r.ipRules, ipv6Rules: [], resourceAccessRules: [], virtualNetworkRules: r.virtualNetworkRules }; } });
R('storage account network-rule remove', { args: 'g|resource-group n|account-name! ip-address* subnet vnet-name', help: 'Remove a network rule.', tag: 'sa-netrule-remove', write: true, run(a, { st }) { const sa = need(st, T.sa, a['account-name'], a['resource-group']); const sid = subnetArg(st, a); for (const ip of a['ip-address'] || []) H.ok(AZ.saNetRuleRemove(st, sa, { ip }, { via: 'cli' })); if (sid) H.ok(AZ.saNetRuleRemove(st, sa, { subnetId: sid }, { via: 'cli' })); return V.netRules(sa); } });
/* data plane from Cloud Shell, as the signed-in admin */
function dataAuth(st, a, out, sa) {
  if (a['sas-token']) return { kind: 'sas', sas: AZ.parseSas(st, a['sas-token']) };
  if (a['account-key']) return { kind: 'key' };
  if (lc(a['auth-mode']) === 'login') return { kind: 'oauth', principalId: st.me };
  out.warn('\nThere are no credentials provided in your command and environment, we will query for account key for your storage account.\nIt is recommended to provide --connection-string, --account-key or --sas-token in your command as credentials.\n\nYou also can add `--auth-mode login` in your command to use Azure Active Directory (Azure AD) for authorization if your login account is assigned required RBAC roles.\nFor more information about RBAC roles in storage, visit https://docs.microsoft.com/azure/storage/common/storage-auth-aad-rbac-cli.\n\nIn addition, setting the corresponding environment variables can avoid inputting credentials in your command. Please use --help to get more information about environment variable usage.');
  keysCheck(st, sa); return { kind: 'key' };
}
function dataError(res) {
  if (res.code === 'AuthorizationPermissionMismatch') return plain('\nYou do not have the required permissions needed to perform this operation.\nDepending on your operation, you may need to be assigned one of the following roles:\n    "Storage Blob Data Owner"\n    "Storage Blob Data Contributor"\n    "Storage Blob Data Reader"\n    "Storage Queue Data Contributor"\n    "Storage Queue Data Reader"\n    "Storage Table Data Contributor"\n    "Storage Table Data Reader"\n\nIf you want to use the old authentication method and allow querying for the right account key, please use the "--auth-mode" parameter and "key" value.', 'תפקיד ניהול כמו Owner או Contributor לא נותן גישה לנתונים דרך Entra ID. לנתונים צריך תפקיד data, למשל Storage Blob Data Reader.');
  if (res.code === 'AuthorizationFailure') return plain("The request may be blocked by network rules of storage account. Please check network rule set using 'az storage account show -n accountname --query networkRuleSet'.\nIf you want to change the default action to apply when no rule matches, please use 'az storage account update'.", 'Cloud Shell יוצא לאינטרנט מכתובת ציבורית של Azure, ולא מתוך הרשת הווירטואלית של הארגון. כשה-firewall של החשבון פתוח רק לרשתות מסוימות, גם Cloud Shell נחסם.');
  if (res.code === 'KeyBasedAuthenticationNotPermitted') return plain('Key based authentication is not permitted on this storage account.\nErrorCode:KeyBasedAuthenticationNotPermitted', 'בחשבון הזה אימות במפתח כבוי. משתמשים ב---auth-mode login עם תפקיד data מתאים.');
  return plain(`${String(res.message).split('\n')[0]}\nErrorCode:${res.code}`);
}
R('storage container list', { args: 'account-name! auth-mode account-key sas-token connection-string prefix num-results', help: 'List containers in a storage account.', tag: 'blob-data', table: [['Name', 'name'], ['Lease Status', 'properties.lease.status'], ['Last Modified', 'properties.lastModified']], run(a, { st, out }) {
  const sa = need(st, T.sa, a['account-name']); const auth = dataAuth(st, a, out, sa);
  const req = { account: sa, service: 'blob', from: { cloudshell: true }, auth, op: 'list', container: null };
  const res = AZ.storageAccess(st, req); AZ.recordStorageReq(st, req, res, auth.kind === 'oauth' ? AZ.pName(st, st.me) : null);
  if (!res.ok) throw dataError(res);
  return sa.containers.map(c => ({ deleted: null, encryptionScope: { defaultEncryptionScope: '$account-encryption-key', preventEncryptionScopeOverride: false }, immutableStorageWithVersioningEnabled: false, metadata: null, name: c.name, properties: { etag: '"0x8DCF' + AZ.hex(c.name, 11).toUpperCase() + '"', hasImmutabilityPolicy: false, hasLegalHold: false, lastModified: AZ.iso(st.start - 40 * 864e5), lease: { duration: null, state: 'available', status: 'unlocked' }, publicAccess: c.publicAccess === 'None' ? null : c.publicAccess }, version: null }));
} });
R('storage blob list', { args: 'account-name! c|container-name! auth-mode account-key sas-token connection-string prefix num-results', help: 'List blobs in a given container.', tag: 'blob-data', table: [['Name', 'name'], ['Blob Type', 'properties.blobType'], ['Blob Tier', 'properties.blobTier'], ['Length', 'properties.contentLength'], ['Content Type', 'properties.contentSettings.contentType'], ['Last Modified', 'properties.lastModified'], ['Snapshot', 'snapshot']], run(a, { st, out }) {
  const sa = need(st, T.sa, a['account-name']); const auth = dataAuth(st, a, out, sa);
  const req = { account: sa, service: 'blob', from: { cloudshell: true }, auth, op: 'list', container: a['container-name'] };
  const res = AZ.storageAccess(st, req); AZ.recordStorageReq(st, req, res, auth.kind === 'oauth' ? AZ.pName(st, st.me) : null);
  if (!res.ok) { if (res.code === 'ContainerNotFound') throw plain('The specified container does not exist.\nErrorCode:ContainerNotFound'); throw dataError(res); }
  return res.container.blobs.filter(b => !a.prefix || b.name.startsWith(a.prefix)).map(b => ({ container: res.container.name, content: '', deleted: null, encryptedMetadata: null, encryptionKeySha256: null, encryptionScope: null, hasLegalHold: null, hasVersionsOnly: null, immutabilityPolicy: { expiryTime: null, policyMode: null }, isAppendBlobSealed: null, isCurrentVersion: null, lastAccessedOn: null, metadata: {}, name: b.name, objectReplicationDestinationPolicy: null, objectReplicationSourceProperties: [], properties: { appendBlobCommittedBlockCount: null, blobTier: b.tier || 'Hot', blobTierChangeTime: null, blobTierInferred: true, blobType: 'BlockBlob', contentLength: b.size || 1024, contentRange: null, contentSettings: { cacheControl: null, contentDisposition: null, contentEncoding: null, contentLanguage: null, contentMd5: null, contentType: b.type || 'application/octet-stream' }, copy: { completionTime: null, destinationSnapshot: null, id: null, incrementalCopy: null, progress: null, source: null, status: null, statusDescription: null }, creationTime: AZ.iso(st.start - (b.age || 20) * 864e5), deletedTime: null, etag: '0x8DCF' + AZ.hex(b.name, 11).toUpperCase(), lastModified: AZ.iso(st.start - (b.age || 20) * 864e5), lease: { duration: null, state: 'available', status: 'unlocked' }, pageBlobSequenceNumber: null, pageRanges: null, rehydrationStatus: null, remainingRetentionDays: null, serverEncrypted: true }, rehydratePriority: null, requestServerEncrypted: true, snapshot: null, tagCount: null, tags: null, versionId: null }));
} });
R('storage container generate-sas', { args: 'account-name! n|name! permissions expiry! start https-only? as-user? auth-mode account-key ip', help: 'Generate a SAS token for a storage container.', tag: 'sas-generate', write: true, example: '--account-name mystorageaccount -n reports --permissions rl --expiry 2026-11-01T00:00Z --https-only --as-user --auth-mode login', run(a, { st, out }) {
  const sa = need(st, T.sa, a['account-name']);
  if (!sa.containers.some(c => lc(c.name) === lc(a.name))) out.warn(`Container '${a.name}' was not checked for existence when generating the token.`);
  if (a['as-user'] && lc(a['auth-mode']) !== 'login') throw plain('incorrect usage: --as-user requires --auth-mode login');
  if (!a['as-user']) { keysCheck(st, sa); if (!sa.allowSharedKeyAccess) out.warn('This storage account does not allow Shared Key authorization. A SAS signed with an account key will be rejected; use --as-user --auth-mode login for a user delegation SAS.'); }
  const exp = String(a.expiry); if (isNaN(Date.parse(exp))) throw plain(`argument --expiry: invalid datetime value: '${exp}'`);
  if (a['as-user'] && Date.parse(exp) - st.clock > 7 * 864e5) throw plain('The expiry of a user delegation SAS cannot be more than 7 days from the current time.', 'SAS בהאצלת משתמש (user delegation) מוגבל לשבעה ימים לכל היותר.');
  const tok = AZ.makeSas(st, sa, { permissions: a.permissions || 'r', expiry: exp.length <= 16 ? exp.replace(/Z?$/, 'Z') : exp, https: !!a['https-only'], asUser: !!a['as-user'] });
  st.ext.lastSas = { token: tok, account: sa.name, container: a.name, permissions: a.permissions || 'r', expiry: exp, asUser: !!a['as-user'] };
  return tok;
} });
R('storage container-rm list', { args: 'storage-account! g|resource-group include-deleted?', help: 'List all containers under the specified storage account (management plane).', tag: 'sa-containers', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['PublicAccess', 'publicAccess'], ['LastModifiedTime', 'lastModifiedTime']], run(a, { st }) { const sa = need(st, T.sa, a['storage-account'], a['resource-group']); return sa.containers.map(c => ({ defaultEncryptionScope: '$account-encryption-key', deleted: false, etag: '"0x8DC' + AZ.hex(c.name, 12).toUpperCase() + '"', id: sa.id + '/blobServices/default/containers/' + c.name, lastModifiedTime: AZ.iso(st.start - 40 * 864e5), name: c.name, publicAccess: c.publicAccess || 'None', resourceGroup: sa.resourceGroup, type: 'Microsoft.Storage/storageAccounts/blobServices/containers' })); } });
R('storage share-rm list', { args: 'g|resource-group storage-account!', help: 'List the Azure file shares under the specified storage account.', tag: 'share', table: [['Name', 'name'], ['QuotaGiB', 'shareQuota'], ['EnabledProtocols', 'enabledProtocols'], ['AccessTier', 'accessTier'], ['LastModifiedTime', 'lastModifiedTime']], run(a, { st }) { const sa = need(st, T.sa, a['storage-account'], a['resource-group']); return sa.shares.map(s => ({ accessTier: 'TransactionOptimized', enabledProtocols: 'SMB', etag: '"0x8DC' + AZ.hex(s.name, 12).toUpperCase() + '"', id: sa.id + '/fileServices/default/shares/' + s.name, lastModifiedTime: AZ.iso(st.start - 50 * 864e5), name: s.name, resourceGroup: sa.resourceGroup, shareQuota: s.quota, type: 'Microsoft.Storage/storageAccounts/fileServices/shares' })); } });

/* ================= monitor ================= */
function offsetMs(s) { const m = /^(\d+)\s*([dhm])$/i.exec(String(s || '6h')); if (!m) return 6 * 3600e3; return +m[1] * ({ d: 864e5, h: 3600e3, m: 60e3 })[lc(m[2])]; }
R('monitor activity-log list', { args: 'g|resource-group resource-id status caller offset max-events start-time end-time correlation-id namespace', help: 'List and query activity log events.', tag: 'activity-log', example: '-g MyResourceGroup --offset 1d --query "[].{time:eventTimestamp, op:operationName.localizedValue, status:status.value, caller:caller}" -o table', run(a, { st }) {
  if (a['resource-group']) H.checkRg(st, a['resource-group']);
  const since = st.clock - offsetMs(a.offset);
  return st.activity.filter(e => e.t >= since && (!a['resource-group'] || lc(e.rg) === lc(a['resource-group'])) && (!a['resource-id'] || norm(e.resourceId) === norm(a['resource-id'])) && (!a.status || lc(e.status) === lc(a.status)) && (!a.caller || lc(e.caller) === lc(a.caller))).slice(0, +(a['max-events'] || 50)).map(e => V.activity(st, e));
} });
const AGGS = ['Average', 'Count', 'Maximum', 'Minimum', 'Total'];
function metricRes(st, a) { const r = anyRes(st, a.resource, a['resource-group']); if (!r) throw AZ.err('ResourceNotFound', `The Resource '${a.resource}' was not found.`); return r; }
R('monitor metrics list', { args: 'resource! metric+ interval aggregation* offset start-time end-time g|resource-group resource-type namespace filter dimension*', help: 'List the metric values for a resource.', tag: 'metrics', example: '--resource <vm-id> --metric "Percentage CPU" --interval PT5M --aggregation Average Maximum -o table', table: d => { const rows = []; for (const v of d.value) for (const ts of v.timeseries) for (const p of ts.data) { const row = { Timestamp: p.timeStamp, Name: v.name.localizedValue }; for (const k of d._aggs) row[k] = p[lc(k)]; rows.push(row); } return rows; }, run(a, { st }) {
  const res = metricRes(st, a);
  const defs = AZ.METRICS[lc(res.type)] || [];
  const iv = { PT1M: 1, PT5M: 5, PT15M: 15, PT30M: 30, PT1H: 60 }[String(a.interval || 'PT1M').toUpperCase()]; if (!iv) throw plain(`argument --interval: invalid value '${a.interval}'. Use ISO 8601 durations like PT1M, PT5M, PT15M, PT1H.`);
  const aggs = (a.aggregation && a.aggregation.length ? a.aggregation : ['Average']).map(x => { const y = AGGS.find(z => lc(z) === lc(x)); if (!y) throw plain(`argument --aggregation: invalid choice: '${x}' (choose from ${AGGS.map(z => "'" + z + "'").join(', ')})`); return y; });
  const minutes = Math.min(1440, offsetMs(a.offset || '1h') / 60000);
  const value = [];
  for (const m of a.metric) {
    const d = defs.find(x => lc(x[0]) === lc(m) || (x[2] && lc(x[2]) === lc(m)));
    if (!d) throw AZ.err('BadRequest', `Failed to find metric configuration for provider: ${res.type.split('/')[0]}, resource Type: ${res.type.split('/').slice(1).join('/')}, metric: ${m}, Valid metrics: ${defs.map(x => x[0]).join(',')}`);
    const pts = AZ.metricSeries(st, res, d[0], { interval: iv, minutes });
    value.push({ displayDescription: d[2] || d[0], errorCode: 'Success', id: `${res.id}/providers/Microsoft.Insights/metrics/${d[0]}`, name: { localizedValue: d[2] || d[0], value: d[0] }, resourceGroup: res.resourceGroup, timeseries: [{ data: pts.map(p => { const o = { timeStamp: p.timeStamp }; aggs.forEach(k => { o[lc(k)] = p[lc(k)]; }); return o; }), metadatavalues: [] }], type: 'Microsoft.Insights/metrics', unit: d[1] });
  }
  const out = { cost: minutes, interval: 'PT' + (iv === 60 ? '1H' : iv + 'M'), namespace: res.type, resourceregion: res.location, timespan: `${new Date(st.clock - minutes * 60000).toISOString().slice(0, 19)}Z/${new Date(st.clock).toISOString().slice(0, 19)}Z`, value };
  Object.defineProperty(out, '_aggs', { value: aggs, enumerable: false });
  return out;
} });
R('monitor metrics list-definitions', { args: 'resource! g|resource-group resource-type namespace', help: 'List the metric definitions for the resource.', tag: 'metrics', table: [['Display Name', 'name.localizedValue'], ['Metric Name', 'name.value'], ['Unit', 'unit'], ['Type', 'primaryAggregationType']], run(a, { st }) { const res = metricRes(st, a); return (AZ.METRICS[lc(res.type)] || []).map(d => ({ category: 'Basic', dimensionRequired: false, displayDescription: d[2] || d[0], isDimensionRequired: false, metricAvailabilities: [{ retention: 'P93D', timeGrain: 'PT1M' }], name: { localizedValue: d[2] || d[0], value: d[0] }, namespace: res.type, primaryAggregationType: d[1] === 'Percent' ? 'Average' : 'Total', resourceId: res.id, supportedAggregationTypes: AGGS, unit: d[1] })); } });
R('monitor metrics alert list', { args: 'g|resource-group', help: 'List metric alert rules.', tag: 'alert', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['Enabled', 'enabled'], ['Severity', 'severity'], ['WindowSize', 'windowSize'], ['EvaluationFrequency', 'evaluationFrequency']], run: (a, { st }) => H.list(st, T.alert, a['resource-group']).map(x => V.alert(st, x)) });
R('monitor metrics alert show', { args: 'g|resource-group! n|name!', help: 'Show a metrics-based alert rule.', tag: 'alert', run: (a, { st }) => V.alert(st, need(st, T.alert, a.name, a['resource-group'])) });
const OPMAP = { '>': 'GreaterThan', '>=': 'GreaterThanOrEqual', '<': 'LessThan', '<=': 'LessThanOrEqual' };
const AGGMAP = { avg: 'Average', average: 'Average', max: 'Maximum', maximum: 'Maximum', min: 'Minimum', minimum: 'Minimum', total: 'Total', count: 'Count' };
function parseCondition(s) { const m = /^\s*(avg|average|max|maximum|min|minimum|total|count)\s+(.+?)\s*(>=|<=|>|<)\s*([\d.]+)\s*$/i.exec(String(s)); if (!m) throw plain(`usage error: --condition {avg,min,max,total,count} METRIC {=,!=,>,>=,<,<=} THRESHOLD\nGot: ${s}`); return { metricName: m[2].replace(/^"|"$/g, ''), operator: OPMAP[m[3]], threshold: +m[4], timeAggregation: AGGMAP[lc(m[1])] }; }
R('monitor metrics alert update', { args: 'g|resource-group! n|name! enabled add-action* remove-actions* add-condition* remove-conditions* evaluation-frequency window-size severity description auto-mitigate scopes*', help: 'Update a metric-based alert rule.', tag: 'alert-update', write: true, example: '-g MyResourceGroup -n MyAlert --add-condition "max Percentage CPU > 90" --remove-conditions cond0', run(a, { st }) {
  const al = need(st, T.alert, a.name, a['resource-group']); const patch = {};
  if ('enabled' in a) patch.enabled = H.bool(a.enabled);
  if (a['window-size']) patch.windowSize = String(a['window-size']).toUpperCase().startsWith('PT') ? String(a['window-size']).toUpperCase() : 'PT' + String(a['window-size']).toUpperCase();
  if (a['evaluation-frequency']) patch.evaluationFrequency = String(a['evaluation-frequency']).toUpperCase().startsWith('PT') ? String(a['evaluation-frequency']).toUpperCase() : 'PT' + String(a['evaluation-frequency']).toUpperCase();
  if (a.severity != null) patch.severity = +a.severity;
  if (a.scopes) { const ids = a.scopes.map(s => { const r = anyRes(st, s); if (!r) throw AZ.err('ResourceNotFound', `Scope ${s} not found.`); return r.id; }); patch.scopes = ids; }
  let crit = AZ.clone(al.criteria);
  if (a['remove-conditions']) crit.allOf = crit.allOf.filter((c, i) => !a['remove-conditions'].map(lc).includes(lc(c.name || 'cond' + i)));
  if (a['add-condition']) a['add-condition'].forEach(cs => { const c = parseCondition(cs); c.name = 'cond' + crit.allOf.length; c.metricNamespace = 'Microsoft.Compute/virtualMachines'; crit.allOf.push(c); });
  if (!crit.allOf.length) throw AZ.err('BadRequest', 'Alert rule must have at least one condition.');
  if (a['add-condition'] || a['remove-conditions']) patch.criteria = crit;
  if (a['add-action']) { const ag = byName(st, T.ag, a['add-action'][0], a['resource-group']) || byName(st, T.ag, a['add-action'][0]); if (!ag) throw AZ.err('ResourceNotFound', `Action group ${a['add-action'][0]} not found.`); patch.addAction = ag.id; }
  H.ok(AZ.alertUpdate(st, al, patch, { via: 'cli' })); return V.alert(st, al);
} });
R('monitor action-group list', { args: 'g|resource-group', help: 'List action groups.', tag: 'action-group', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['GroupShortName', 'groupShortName'], ['Enabled', 'enabled'], ['Location', 'location']], run: (a, { st }) => H.list(st, T.ag, a['resource-group']).map(x => V.ag(st, x)) });
R('monitor action-group show', { args: 'g|resource-group! n|name!', help: 'Show the details of an action group.', tag: 'action-group', run: (a, { st }) => V.ag(st, need(st, T.ag, a.name, a['resource-group'])) });
R('monitor action-group update', { args: 'g|resource-group! n|name! add-action* remove-action* short-name', help: 'Update an action group.', tag: 'action-group-update', write: true, example: '-g MyResourceGroup -n MyActionGroup --add-action email ops-team ops@contoso.co.il', run(a, { st }) {
  const ag = need(st, T.ag, a.name, a['resource-group']);
  if (a['add-action']) { const [kind, name, addr] = a['add-action']; if (lc(kind) !== 'email' || !name || !addr) throw plain('usage error: --add-action TYPE NAME [ARG ...]\nIn this lab: --add-action email NAME ADDRESS'); H.ok(AZ.agReceiver(st, ag, { addEmail: { name, address: addr } }, { via: 'cli' })); }
  return V.ag(st, ag);
} });
R('monitor action-group enable-receiver', { args: 'g|resource-group! action-group! n|name!', help: 'Enable a receiver in an action group.', tag: 'action-group-update', write: true, run(a, { st }) { const ag = need(st, T.ag, a['action-group'], a['resource-group']); H.ok(AZ.agReceiver(st, ag, { enable: a.name }, { via: 'cli' })); return undefined; } });
R('monitor diagnostic-settings list', { args: 'resource! g|resource-group resource-type resource-namespace', help: 'List diagnostic settings for the specified resource.', tag: 'diag', run(a, { st }) { const r = anyRes(st, a.resource, a['resource-group']); if (!r) throw AZ.err('ResourceNotFound', `The Resource '${a.resource}' was not found.`); return (r.diagSettings || []).map(d => V.diag(st, r, d)); } });
R('monitor diagnostic-settings create', { args: 'n|name! resource! workspace logs metrics storage-account event-hub g|resource-group', help: 'Create diagnostic settings for the specified resource.', tag: 'diag-create', write: true, example: '--name to-law --resource <storage-id>/blobServices/default --workspace <workspace-id> --logs \'[{"category":"StorageRead","enabled":true},{"category":"StorageWrite","enabled":true}]\'', run(a, { st }) {
  const r = anyRes(st, a.resource, a['resource-group']); if (!r) throw AZ.err('ResourceNotFound', `The Resource '${a.resource}' was not found.`);
  if (!a.workspace) throw plain('usage error: --workspace ID (this lab supports Log Analytics destinations)');
  const ws = byName(st, T.law, a.workspace) || AZ.all(st, T.law).find(w => lc(w.customerId) === lc(a.workspace)); if (!ws) throw AZ.err('ResourceNotFound', `Workspace ${a.workspace} not found.`);
  let logs = []; let metrics = [];
  try { logs = a.logs ? JSON.parse(a.logs) : []; metrics = a.metrics ? JSON.parse(a.metrics) : []; } catch (e) { throw plain(`Failed to parse string as JSON. Error detail: ${e.message}`, 'ב-PowerShell עוטפים JSON במירכאות בודדות.'); }
  if (!logs.length && !metrics.length) throw AZ.err('BadRequest', 'At least one log or metric category must be enabled.');
  const isBlob = /blobServices\/default$/i.test(a.resource);
  if (lc(r.type) === lc(T.sa) && !isBlob && logs.length) throw AZ.err('BadRequest', `Category '${logs[0].category}' is not supported on the storage account resource. Storage logs are configured on the service resource, e.g. ${r.id}/blobServices/default.`);
  H.ok(AZ.diagCreate(st, r, { name: a.name, workspaceId: ws.id, logs, metrics }, { via: 'cli' })); return V.diag(st, r, r.diagSettings.find(d => d.name === a.name));
} });
R('monitor log-analytics workspace list', { args: 'g|resource-group', help: 'Get a list of workspaces under a resource group or a subscription.', tag: 'law', table: [['CustomerId', 'customerId'], ['Location', 'location'], ['Name', 'name'], ['ProvisioningState', 'provisioningState'], ['ResourceGroup', 'resourceGroup'], ['RetentionInDays', 'retentionInDays']], run: (a, { st }) => H.list(st, T.law, a['resource-group']).map(w => V.law(st, w)) });
R('monitor log-analytics workspace show', { args: 'g|resource-group! n|workspace-name!', help: 'Show a workspace instance.', tag: 'law', run: (a, { st }) => V.law(st, need(st, T.law, a['workspace-name'], a['resource-group'])) });
R('monitor log-analytics query', { args: 'w|workspace! analytics-query! t|timespan workspaces*', help: 'Query a Log Analytics workspace.', tag: 'kql', example: '-w <workspace-customer-id> --analytics-query "Heartbeat | summarize LastSeen = max(TimeGenerated) by Computer" -o table', run(a, { st }) {
  const ws = AZ.all(st, T.law).find(w => lc(w.customerId) === lc(a.workspace) || lc(w.name) === lc(a.workspace)); if (!ws) throw AZ.err('PathNotFoundError', `The requested path does not exist. Workspace '${a.workspace}' not found. Pass the workspace customerId (GUID).`);
  const r = AZ.kql(st, ws, a['analytics-query']);
  if (r.error) { const e = AZ.err('BadArgumentError', 'The request had some invalid properties'); e.details = [{ code: 'SemanticError', message: r.error }]; throw e; }
  return r.rows.map(row => { const o = {}; r.columns.forEach(c => { o[c] = row[c] == null ? '' : String(row[c]); }); o.TableName = 'PrimaryResult'; Object.defineProperty(o, '__ordered', { value: true, enumerable: false }); return o; });
} });
R('monitor data-collection rule list', { args: 'g|resource-group', help: 'List data collection rules.', tag: 'dcr', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['Location', 'location'], ['Kind', 'kind'], ['ProvisioningState', 'provisioningState']], run: (a, { st }) => H.list(st, T.dcr, a['resource-group']).map(d => V.dcr(st, d)) });
R('monitor data-collection rule show', { args: 'g|resource-group! n|name!', help: 'Get the specified data collection rule.', tag: 'dcr', run: (a, { st }) => V.dcr(st, need(st, T.dcr, a.name, a['resource-group'])) });
R('monitor data-collection rule update', { args: 'g|resource-group! n|name! log-analytics* data-flows description', help: 'Update a data collection rule.', tag: 'dcr-update', write: true, example: '-g MyResourceGroup -n MyDcr --log-analytics name=la-dest resource-id=<workspace-id>', run(a, { st }) {
  const d = need(st, T.dcr, a.name, a['resource-group']);
  if (!a['log-analytics']) throw plain('usage error: --log-analytics name=NAME resource-id=WORKSPACE_ID');
  const kv = {}; a['log-analytics'].forEach(x => { const i = String(x).indexOf('='); if (i > 0) kv[lc(x.slice(0, i))] = x.slice(i + 1); });
  const wid = kv['resource-id'] || kv['workspace-resource-id']; const ws = wid && (AZ.get(st, wid) || byName(st, T.law, wid)); if (!ws) throw AZ.err('ResourceNotFound', `Workspace ${wid || '(missing resource-id=)'} not found.`);
  H.ok(AZ.dcrDestination(st, d, ws.id, { via: 'cli' })); return V.dcr(st, d);
} });
R('monitor data-collection rule association list', { args: 'resource rule-name g|resource-group', help: 'List associations for the specified data collection rule or resource.', tag: 'dcr-assoc', table: [['Name', 'name'], ['DataCollectionRuleId', x => (x.dataCollectionRuleId || '').split('/').pop()], ['ProvisioningState', 'provisioningState']], run(a, { st }) {
  if (a.resource) { const r = anyRes(st, a.resource, a['resource-group']); if (!r) throw AZ.err('ResourceNotFound', `The Resource '${a.resource}' was not found.`); return AZ.dcrAssocs(st, r).map(x => V.dcrAssoc(st, x.dcr, x.assoc)); }
  if (a['rule-name']) { const d = need(st, T.dcr, a['rule-name'], a['resource-group']); return (d.associations || []).map(x => V.dcrAssoc(st, d, x)); }
  throw plain('usage error: --resource ID | --rule-name NAME -g RESOURCE_GROUP');
} });
R('monitor data-collection rule association create', { args: 'n|name! rule-id! resource! description', help: 'Create an association between a data collection rule and a resource.', tag: 'dcr-assoc-create', write: true, example: '--name vm1-dcr --rule-id <dcr-id> --resource <vm-id>', run(a, { st }) {
  const d = AZ.get(st, a['rule-id']) || byName(st, T.dcr, a['rule-id']); if (!d) throw AZ.err('ResourceNotFound', `Data collection rule '${a['rule-id']}' not found.`);
  const r = anyRes(st, a.resource); if (!r || lc(r.type) !== lc(T.vm)) throw AZ.err('ResourceNotFound', `The Resource '${a.resource}' was not found.`);
  H.ok(AZ.dcrAssociate(st, d, r, a.name, { via: 'cli' })); return V.dcrAssoc(st, d, d.associations.find(x => x.name === a.name));
} });

/* ================= backup ================= */
function vaultOf(st, a) { return need(st, T.rsv, a['vault-name'], a['resource-group']); }
function itemOf(st, v, a) { const want = lc(a['item-name'] || a.name); const it = v.backupItems.find(x => lc(x.name) === want || lc(x.friendlyName) === want); if (!it) throw AZ.err('BMSUserErrorObjectLocked', `Item not found: ${a['item-name'] || a.name}`); return it; }
R('backup vault list', { args: 'g|resource-group', help: 'List Recovery services vaults within a subscription.', tag: 'backup', table: [['Location', 'location'], ['Name', 'name'], ['ResourceGroup', 'resourceGroup']], run: (a, { st }) => H.list(st, T.rsv, a['resource-group']).map(v => V.vault(st, v)) });
R('backup item list', { args: 'g|resource-group! v|vault-name! backup-management-type workload-type container-name', help: 'List all backed up items within a container.', tag: 'backup-items', table: [['Name', 'name'], ['Friendly Name', 'properties.friendlyName'], ['Resource Group', 'resourceGroup'], ['Type', 'properties.backupManagementType'], ['Last Backup Status', 'properties.lastBackupStatus'], ['Protection Status', 'properties.protectionStatus'], ['Health Status', 'properties.healthStatus'], ['Policy Name', 'properties.policyName']], run(a, { st }) { const v = vaultOf(st, a); return v.backupItems.map(it => V.backupItem(st, v, it)); } });
R('backup job list', { args: 'g|resource-group! v|vault-name! status operation backup-management-type start-date end-date', help: 'List all backup jobs of a Recovery Services vault.', tag: 'backup-jobs', table: [['Name', 'name'], ['Operation', 'properties.operation'], ['Status', 'properties.status'], ['Item Name', 'properties.entityFriendlyName'], ['Backup Management Type', 'properties.backupManagementType'], ['Start Time UTC', 'properties.startTime'], ['Duration', 'properties.duration']], run(a, { st }) { const v = vaultOf(st, a); return v.jobs.filter(j => (!a.status || lc(j.status) === lc(a.status)) && (!a.operation || lc(j.operation) === lc(a.operation))).map(j => V.backupJob(st, v, j)); } });
R('backup job show', { args: 'g|resource-group! v|vault-name! n|name!', help: 'Show details of a particular job.', tag: 'backup-jobs', run(a, { st }) { const v = vaultOf(st, a); const j = v.jobs.find(x => lc(x.name) === lc(a.name)); if (!j) throw AZ.err('BMSUserErrorJobNotFound', `Job ${a.name} not found.`); return V.backupJob(st, v, j); } });
R('backup protection backup-now', { args: 'g|resource-group! v|vault-name! c|container-name! i|item-name! retain-until backup-management-type workload-type backup-type', help: 'Perform an on-demand backup of a backed up item.', tag: 'backup-now', write: true, example: '-g MyResourceGroup -v MyVault -c MyVm -i MyVm --backup-management-type AzureIaasVM', run(a, { st }) {
  const v = vaultOf(st, a); const it = itemOf(st, v, a);
  const r = AZ.backupNow(st, v, it, { via: 'cli' }); if (!r.ok) H.ok(r);
  AZ.emit(st, { kind: 'verify', how: 'backup', item: it.name, ok: r.result.ok });
  const j = r.job; return { eTag: null, id: `${v.id}/backupJobs/${j.name}`, location: null, name: j.name, properties: { activityId: AZ.guid('act:' + j.name), backupManagementType: 'AzureIaasVM', duration: '0:00:01', endTime: null, entityFriendlyName: it.friendlyName, errorDetails: null, jobType: 'AzureIaaSVMJob', operation: 'Backup', startTime: j.startTime, status: 'InProgress', virtualMachineVersion: 'Compute' }, resourceGroup: v.resourceGroup, type: 'Microsoft.RecoveryServices/vaults/backupJobs' };
} });

/* ================= App Service ================= */
function appOf(st, a) { return need(st, T.app, a.name, a['resource-group']); }
R('webapp list', { args: 'g|resource-group', help: 'List web apps.', tag: 'webapp', table: [['Name', 'name'], ['Location', 'location'], ['State', 'state'], ['ResourceGroup', 'resourceGroup'], ['DefaultHostName', 'defaultHostName'], ['AppServicePlan', x => (x.appServicePlanId || '').split('/').pop()]], run: (a, { st }) => H.list(st, T.app, a['resource-group']).map(x => V.webapp(st, x)) });
R('webapp show', { args: 'g|resource-group! n|name! slot', help: 'Get the details of a web app.', tag: 'webapp', run: (a, { st }) => V.webapp(st, appOf(st, a)) });
R('webapp restart', { args: 'g|resource-group! n|name! slot', help: 'Restart a web app.', tag: 'webapp-restart', write: true, run(a, { st }) { H.ok(AZ.appRestart(st, appOf(st, a), { via: 'cli' })); return undefined; } });
R('webapp log tail', { args: 'g|resource-group! n|name! slot provider', help: 'Start live log tracing for a web app.', tag: 'webapp-logs', run(a, { st }) { const app = appOf(st, a); const r = AZ.appEval(st, app); return H.raw([`${new Date(st.clock).toISOString().slice(0, 19)}  Welcome, you are now connected to log-streaming service.`, `Starting Log Tail -n 10 of existing logs ----`, '', ...r.logs.map(l => `/home/LogFiles/${new Date(st.clock).toISOString().slice(0, 10).replace(/-/g, '_')}_lw0sdlwk0003A7_default_docker.log  (https://${app.name}.scm.azurewebsites.net/api/vfs/LogFiles/${new Date(st.clock).toISOString().slice(0, 10).replace(/-/g, '_')}_lw0sdlwk0003A7_default_docker.log)`).slice(0, 1), ...r.logs, '', 'Ending Log Tail of existing logs ---', 'Starting Live Log Stream ---', '(בסימולציה הזרם נעצר כאן)']); } });
R('webapp config show', { args: 'g|resource-group! n|name! slot', help: 'Get the details of a web app\'s configuration.', tag: 'webapp-config', run: (a, { st }) => V.siteConfig(st, appOf(st, a)) });
R('webapp config set', { args: 'g|resource-group! n|name! linux-fx-version startup-file always-on http20-enabled min-tls-version slot', help: 'Set a web app\'s configuration.', tag: 'webapp-config-set', write: true, run(a, { st }) { const app = appOf(st, a); const patch = {}; if (a['linux-fx-version']) patch.linuxFxVersion = a['linux-fx-version']; if ('startup-file' in a) patch.appCommandLine = a['startup-file']; if ('always-on' in a) patch.alwaysOn = H.bool(a['always-on']); H.ok(AZ.appConfigSet(st, app, patch, { via: 'cli' })); return V.siteConfig(st, app); } });
R('webapp config appsettings list', { args: 'g|resource-group! n|name! slot', help: 'Get the details of a web app\'s settings.', tag: 'webapp-settings', table: [['Name', 'name'], ['SlotSetting', 'slotSetting'], ['Value', 'value']], run(a, { st }) { const app = appOf(st, a); if (a.slot) { const s = app.slots && app.slots[a.slot]; if (!s) throw AZ.err('ResourceNotFound', `Slot '${a.slot}' not found for web app '${app.name}'.`); return V.appSettings(s.appSettings); } return V.appSettings(app.appSettings); } });
R('webapp config appsettings set', { args: 'g|resource-group! n|name! settings* slot-settings* slot', help: 'Set a web app\'s settings.', tag: 'webapp-settings-set', write: true, example: '-g MyResourceGroup -n MyUniqueApp --settings WEBSITE_NODE_DEFAULT_VERSION=~20', run(a, { st }) {
  const app = appOf(st, a); const list = [];
  const parse = (arr, sticky) => (arr || []).forEach(x => { const i = String(x).indexOf('='); if (i <= 0) throw plain(`usage error: --settings KEY=VALUE [KEY=VALUE ...]  (got '${x}')`); list.push({ name: x.slice(0, i), value: x.slice(i + 1), slotSetting: sticky }); });
  parse(a.settings, false); parse(a['slot-settings'], true);
  if (!list.length) throw plain('usage error: --settings KEY=VALUE | --slot-settings KEY=VALUE');
  if (a.slot && !(app.slots && app.slots[a.slot])) throw AZ.err('ResourceNotFound', `Slot '${a.slot}' not found.`);
  H.ok(AZ.appSettingsSet(st, app, list, { via: 'cli', slot: a.slot }));
  return V.appSettings(a.slot ? app.slots[a.slot].appSettings : app.appSettings);
} });
R('webapp config appsettings delete', { args: 'g|resource-group! n|name! setting-names+ slot', help: 'Delete web app settings.', tag: 'webapp-settings-set', write: true, run(a, { st }) { const app = appOf(st, a); H.ok(AZ.appSettingsDelete(st, app, a['setting-names'], { via: 'cli' })); return V.appSettings(app.appSettings); } });
R('webapp identity show', { args: 'g|resource-group! n|name! slot', help: 'Display web app\'s managed identity.', tag: 'webapp-identity', run(a, { st }) { const app = appOf(st, a); return app.identity ? { principalId: app.identity.principalId, tenantId: st.tenant.id, type: 'SystemAssigned', userAssignedIdentities: null } : undefined; } });
R('webapp deployment slot list', { args: 'g|resource-group! n|name!', help: 'List all deployment slots.', tag: 'webapp', table: [['Name', 'name'], ['ResourceGroup', 'resourceGroup'], ['State', 'state']], run(a, { st }) { const app = appOf(st, a); return Object.keys(app.slots || {}).map(s => ({ id: app.id + '/slots/' + s, name: s, resourceGroup: app.resourceGroup, state: 'Running', defaultHostName: `${app.name}-${s}.azurewebsites.net`, type: 'Microsoft.Web/sites/slots' })); } });

/* ================= Key Vault ================= */
R('keyvault list', { args: 'g|resource-group', help: 'List Key Vaults.', tag: 'kv', table: [['Location', 'location'], ['Name', 'name'], ['ResourceGroup', 'resourceGroup']], run: (a, { st }) => H.list(st, T.kv, a['resource-group']).map(k => V.kv(st, k)) });
R('keyvault show', { args: 'n|name! g|resource-group', help: 'Show details of a Key Vault.', tag: 'kv', run: (a, { st }) => V.kv(st, need(st, T.kv, a.name, a['resource-group'])) });
function kvData(st, kv, action) {
  const r = AZ.rbac(st, st.me, action, kv.id + '/secrets/x', true);
  if (!r.allowed) { const e = AZ.err('Forbidden', `Caller is not authorized to perform action on resource.\nIf role assignments, deny assignments or role definitions were changed recently, please observe propagation time.\nCaller: appid=04b07795-8ddb-461a-bbee-02f9e1bf7b46;oid=${st.me};iss=https://sts.windows.net/${st.tenant.id}/\nAction: '${action}'\nResource: '${lc(kv.id)}/secrets/*'\nAssignment: (not found)\nDenyAssignmentId: null\nDecisionReason: null \nVault: ${kv.name};location=${kv.location}`); e.details = [{ code: 'ForbiddenByRbac', message: 'Inner error' }]; e.noteHe = 'ב-Key Vault עם הרשאות RBAC, גם Owner צריך תפקיד data (למשל Key Vault Secrets User) כדי לקרוא סודות.'; throw e; }
}
R('keyvault secret list', { args: 'vault-name! id maxresults include-managed?', help: 'List secrets in a specified key vault.', tag: 'kv-secrets', table: [['Name', 'name'], ['Enabled', 'attributes.enabled'], ['ContentType', 'contentType']], run(a, { st }) { const kv = need(st, T.kv, a['vault-name']); kvData(st, kv, 'Microsoft.KeyVault/vaults/secrets/readMetadata/action'); return kv.secrets.map(s => ({ attributes: { created: AZ.iso(st.start - 60 * 864e5), enabled: true, expires: null, notBefore: null, recoverableDays: 90, recoveryLevel: 'Recoverable+Purgeable', updated: AZ.iso(st.start - 60 * 864e5) }, contentType: null, id: `https://${kv.name}.vault.azure.net/secrets/${s}`, managed: null, name: s, tags: null })); } });
R('keyvault secret show', { args: 'vault-name! n|name! version', help: 'Get a specified secret from a given key vault.', tag: 'kv-secrets', run(a, { st }) { const kv = need(st, T.kv, a['vault-name']); kvData(st, kv, 'Microsoft.KeyVault/vaults/secrets/getSecret/action'); if (!kv.secrets.includes(a.name)) throw AZ.err('SecretNotFound', `A secret with (name/id) ${a.name} was not found in this key vault.`); return { attributes: { enabled: true, recoverableDays: 90 }, contentType: null, id: `https://${kv.name}.vault.azure.net/secrets/${a.name}/${AZ.hex(a.name, 32)}`, kid: null, managed: null, name: a.name, tags: {}, value: 'Server=tcp:sql-contoso-prod.database.windows.net,1433;Database=orders;Authentication=Active Directory Default;' }; } });

/* small helper used above: a command can choose its table layout from its arguments */
function CMDS_TABLE(path, pick) { const spec = AZ.CMDS[path]; const run = spec.run; spec.run = function (a, ctx) { spec.table = pick(a); return run.call(this, a, ctx); }; }

/* ================= in-guest shell for Run Command (Linux) ================= */
const SVC_NAME = { sshd: ['ssh.service', 'OpenBSD Secure Shell server'], walinuxagent: ['walinuxagent.service', 'Azure Linux Agent'], nginx: ['nginx.service', 'A high performance web server and a reverse proxy server'], 'log-shipper': ['log-shipper.service', 'Log shipping agent'], 'orders-api': ['orders-api.service', 'Orders API (Node.js)'], 'azuremonitoragent': ['azuremonitoragent.service', 'Azure Monitor Agent'] };
function svcKey(vm, name) { const n = lc(name).replace(/\.service$/, ''); const keys = Object.keys(vm.guest.services); return keys.find(k => lc(k) === n || (SVC_NAME[k] && lc(SVC_NAME[k][0]).replace(/\.service$/, '') === n)) || null; }
function splitPipes(line) { const out = []; let cur = '', q = null; for (const ch of line) { if (q) { if (ch === q) q = null; cur += ch; continue; } if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; } if (ch === '|') { out.push(cur.trim()); cur = ''; continue; } cur += ch; } out.push(cur.trim()); return out.filter(Boolean); }
function words(s) { const out = []; let cur = '', q = null; for (const ch of s) { if (q) { if (ch === q) { q = null; continue; } cur += ch; continue; } if (ch === '"' || ch === "'") { q = ch; continue; } if (/\s/.test(ch)) { if (cur) out.push(cur); cur = ''; continue; } cur += ch; } if (cur) out.push(cur); return out; }
function nslookupLinux(st, vm, name) {
  const nic = AZ.nicOfVm(st, vm); const r = AZ.resolve(st, nic, name); const srv = r.server;
  const out = [`Server:\t\t${srv === '168.63.129.16' ? '127.0.0.53' : srv}`, `Address:\t${srv === '168.63.129.16' ? '127.0.0.53' : srv}#53`, ''];
  if (r.rcode === 'TIMEOUT') return { out: [';; connection timed out; no servers could be reached', ''], err: [] };
  if (!r.answer) return { out: out.concat(r.chain.length ? ['Non-authoritative answer:'].concat(r.chain.map(c => `${c.name}\tcanonical name = ${c.cname}.`)) : [], [`** server can't find ${r.q}: ${r.rcode}`, '']), err: [] };
  return { out: out.concat(['Non-authoritative answer:'], r.chain.map(c => `${c.name}\tcanonical name = ${c.cname}.`), [`Name:\t${r.q}`, `Address: ${r.answer}`, '']), err: [] };
}
function curlLinux(st, vm, args) {
  let url = args.find(x => /^https?:\/\//i.test(x)); const hdrs = []; for (let i = 0; i < args.length; i++) if (args[i] === '-H') hdrs.push(args[i + 1] || '');
  const writeOut = args.includes('-w') ? args[args.indexOf('-w') + 1] : null; const head = args.includes('-I') || args.includes('-sI') || args.includes('--head');
  if (!url) return { out: [], err: ['curl: try \'curl --help\' or \'curl --manual\' for more information'] };
  if (/^http:\/\/169\.254\.169\.254\/metadata\/identity\/oauth2\/token/i.test(url)) {
    if (!hdrs.some(h => /metadata:\s*true/i.test(h))) return { out: ['{"error":"bad_request_102","error_description":"Required metadata header not specified"}'], err: [] };
    const cid = /[?&]client_id=([^&]+)/.exec(url); let ids;
    if (cid) { const uai = Object.values((vm.identity && vm.identity.userAssignedIdentities) || {}).find(u => lc(u.clientId) === lc(decodeURIComponent(cid[1]))); ids = uai ? [uai.principalId] : []; }
    else ids = vm.identity && vm.identity.principalId ? [vm.identity.principalId] : AZ.vmPrincipals(vm).length === 1 ? AZ.vmPrincipals(vm) : [];
    if (!ids.length) return { out: ['{"error":"invalid_request","error_description":"Identity not found"}'], err: [] };
    const res = /resource=([^&]+)/.exec(url); return { out: [JSON.stringify({ access_token: 'eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiIsIng1dCI6Ik...simulated', client_id: (Object.values(st.principals).find(p => p.id === ids[0]) || {}).appId, expires_in: '86399', expires_on: String(Math.floor(st.clock / 1000) + 86399), ext_expires_in: '86399', not_before: String(Math.floor(st.clock / 1000) - 300), resource: res ? decodeURIComponent(res[1]) : 'https://management.azure.com/', token_type: 'Bearer' })], err: [] };
  }
  const m = /^https:\/\/([a-z0-9]+)\.(blob|file)\.core\.windows\.net(\/([^/?]+))?(\/([^?]*))?(\?(.*))?$/i.exec(url);
  if (m) {
    const bearer = hdrs.some(h => /^authorization:\s*bearer\s+/i.test(h));
    const sas = m[8] && /sig=/.test(m[8]) ? AZ.parseSas(st, m[8]) : null;
    const pid = bearer ? AZ.vmPrincipals(vm)[0] : null;
    if (bearer && !pid) return { out: [], err: ['curl: (22) The requested URL returned error: 401'] };
    const req = { account: m[1], service: m[2], from: { vm: vm.id }, auth: sas ? { kind: 'sas', sas } : bearer ? { kind: 'oauth', principalId: pid } : { kind: 'anon' }, op: m[6] ? 'read' : 'list', container: m[4] };
    const res = AZ.storageAccess(st, req); AZ.recordStorageReq(st, req, res, bearer ? AZ.pName(st, pid) : null);
    AZ.emit(st, { kind: 'verify', how: 'curl-storage', vm: vm.id, account: m[1], ok: res.ok });
    if (res.code === 'DnsResolution') return { out: [], err: [`curl: (6) Could not resolve host: ${m[1]}.${m[2]}.core.windows.net`] };
    if (res.timeout) return { out: writeOut ? ['000'] : [], err: [`curl: (28) Failed to connect to ${m[1]}.${m[2]}.core.windows.net port 443 after 21004 ms: Timed out`] };
    let status = res.ok ? 200 : res.status; if (res.ok && m[6] && res.container && !res.container.blobs.some(b => b.name === decodeURIComponent(m[6]))) status = 404;
    if (writeOut) return { out: [String(status)], err: [] };
    if (head) return { out: [`HTTP/1.1 ${status} ${status === 200 ? 'OK' : status === 403 ? (res.code === 'AuthorizationPermissionMismatch' ? 'This request is not authorized to perform this operation using this permission.' : res.code === 'AuthorizationFailure' ? 'This request is not authorized to perform this operation.' : 'Server failed to authenticate the request.') : 'The specified resource does not exist.'}`, 'Server: Windows-Azure-Blob/1.0 Microsoft-HTTPAPI/2.0', `x-ms-request-id: ${AZ.guid('rq:' + st.clock)}`, 'x-ms-version: 2020-04-08', res.ok ? 'Content-Type: application/xml' : `x-ms-error-code: ${res.code}`, `Date: ${new Date(st.clock).toUTCString()}`, ''], err: [] };
    if (!res.ok) return { out: [AZ.storageErrorXml(res)], err: [] };
    if (status === 404) return { out: [AZ.storageErrorXml({ code: 'BlobNotFound', message: 'The specified blob does not exist.' })], err: [] };
    return { out: m[6] ? ['#!/bin/bash', 'echo "report generated"'] : [`<?xml version="1.0" encoding="utf-8"?><EnumerationResults ServiceEndpoint="https://${m[1]}.blob.core.windows.net/" ContainerName="${m[4]}"><Blobs>${(res.container ? res.container.blobs : []).map(b => `<Blob><Name>${b.name}</Name></Blob>`).join('')}</Blobs><NextMarker /></EnumerationResults>`], err: [] };
  }
  const hm = /^https?:\/\/([^/:]+)(:(\d+))?(\/[^?]*)?/i.exec(url); const host = hm[1]; const https = /^https/i.test(url);
  if (['localhost', '127.0.0.1', AZ.nicIp(AZ.nicOfVm(st, vm))].includes(lc(host))) {
    const port = hm[3] ? +hm[3] : https ? 443 : 80; const path = hm[4] || '/';
    if (!(vm.guest.listen || {})[port]) return { out: writeOut ? ['000'] : [], err: [`curl: (7) Failed to connect to ${host} port ${port} after 0 ms: Connection refused`] };
    const code = ((vm.guest.http || {})[port] || { paths: { '/': 200 } }).paths[path] || 404;
    if (writeOut) return { out: [String(code)], err: [] };
    if (head) return { out: [`HTTP/1.1 ${code} ${code === 200 ? 'OK' : 'Not Found'}`, 'Server: nginx/1.18.0 (Ubuntu)', ''], err: [] };
    return { out: [code === 200 ? 'OK' : '<html><head><title>404 Not Found</title></head><body><center><h1>404 Not Found</h1></center><hr><center>nginx/1.18.0 (Ubuntu)</center></body></html>'], err: [] };
  }
  const r = AZ.connect(st, { vm: vm.id }, AZ.ip.isIp(host) ? { ip: host } : { fqdn: host }, https ? 443 : 80, 'Tcp');
  if (!r.ok && r.issues.some(i => i.type === 'DnsResolution')) return { out: [], err: [`curl: (6) Could not resolve host: ${host}`] };
  if (!r.ok) return { out: writeOut ? ['000'] : [], err: [r.refused ? `curl: (7) Failed to connect to ${host} port ${https ? 443 : 80} after 2 ms: Connection refused` : `curl: (28) Failed to connect to ${host} port ${https ? 443 : 80} after 21003 ms: Timed out`] };
  if (writeOut) return { out: ['200'], err: [] };
  return { out: head ? ['HTTP/1.1 200 OK', 'Content-Type: text/html', ''] : ['<!doctype html><html><head><title>OK</title></head><body>OK</body></html>'], err: [] };
}
function ncLinux(st, vm, args) {
  const nonflag = args.filter(x => !/^-/.test(x)); const host = nonflag[0], port = +nonflag[1];
  if (!host || !port) return { out: [], err: ['usage: nc [-46CDdFhklNnrStUuvZz] [-I length] [-i interval] [-M ttl] [destination] [port]'] };
  const r = AZ.connect(st, { vm: vm.id }, AZ.ip.isIp(host) ? { ip: host } : { fqdn: host }, port, 'Tcp');
  AZ.emit(st, { kind: 'verify', how: 'nc', vm: vm.id, host, port, ok: r.ok });
  const ip = r.dstIp || host;
  if (!r.ok && r.issues.some(i => i.type === 'DnsResolution')) return { out: [], err: [`nc: getaddrinfo for host "${host}" port ${port}: Name or service not known`] };
  if (r.ok) return { out: [], err: [`Connection to ${host} (${ip}) ${port} port [tcp/*] succeeded!`] };
  if (r.refused) return { out: [], err: [`nc: connect to ${host} (${ip}) port ${port} (tcp) failed: Connection refused`] };
  return { out: [], err: [`nc: connect to ${host} (${ip}) port ${port} (tcp) timed out: Operation now in progress`] };
}
function mountLinux(st, vm, args) {
  const src = args.find(x => /^\/\/[a-z0-9]+\.file\.core\.windows\.net\//i.test(x));
  if (!src) return { out: [], err: ['mount: bad usage'] };
  const m = /^\/\/([a-z0-9]+)\.file\.core\.windows\.net\/([^/\s]+)/i.exec(src);
  const sa = AZ.find(st, T.sa, m[1]);
  const opt = (args[args.indexOf('-o') + 1] || ''); const userKey = /password=/.test(opt);
  const req = { account: m[1], service: 'file', from: { vm: vm.id }, auth: userKey ? { kind: 'key' } : { kind: 'key' }, op: 'mount', share: m[2] };
  const res = AZ.storageAccess(st, req); AZ.recordStorageReq(st, req, res, null);
  AZ.emit(st, { kind: 'verify', how: 'mount', vm: vm.id, account: m[1], share: m[2], ok: res.ok && !!(sa && sa.shares.some(s => lc(s.name) === lc(m[2]))) });
  if (res.code === 'DnsResolution') return { out: [], err: [`mount error: could not resolve address for ${m[1]}.file.core.windows.net: Unknown error`] };
  if (res.timeout) return { out: [], err: ['mount error(115): Operation now in progress', 'Refer to the mount.cifs(8) manual page (e.g. man mount.cifs) and kernel log messages (dmesg)'] };
  if (!res.ok) return { out: [], err: ['mount error(13): Permission denied', 'Refer to the mount.cifs(8) manual page (e.g. man mount.cifs) and kernel log messages (dmesg)'] };
  if (!sa.shares.some(s => lc(s.name) === lc(m[2]))) return { out: [], err: ['mount error(2): No such file or directory', 'Refer to the mount.cifs(8) manual page (e.g. man mount.cifs) and kernel log messages (dmesg)'] };
  vm.guest.mounted = (vm.guest.mounted || []).concat([src]);
  return { out: [], err: [] };
}
/* What the guest's process table looks like right now, derived from the VM's CPU history:
   a runaway service burns CPU until it is restarted; a throttled B-series VM gets only its
   baseline and the rest of the demand shows up as steal time. */
function guestProcs(st, vm) {
  const g = vm.guest; const size = AZ.sizeOf(vm.hardwareProfile.vmSize) || { vcpu: 2, mem: 4 };
  if (vm.power !== 'running') return { procs: [], steal: 0, size, load: 0 };
  const segs = g.cpu || []; const last = segs[segs.length - 1] || { pattern: 'steady' };
  const up = p => !p.svc || (g.services[p.svc] || 'running') === 'running';
  const procs = (g.procs || []).filter(up).map(p => {
    const hot = last.pattern === 'runaway' && !!p.svc && !!g.runawayService && lc(p.svc) === lc(g.runawayService);
    const n = ((g.restarts || {})[p.svc] || 0) + (g.boots || 0);
    return Object.assign({}, p, { cpu: hot ? (last.single ? 99.7 : (p.hot != null ? p.hot : 96 * size.vcpu)) : p.cpu, pid: p.pid + 37 * n, hot, fresh: n > 0 });
  });
  let steal = 0;
  if (last.pattern === 'credits' && size.burst) {
    const cap = size.baseline / size.vcpu, have = cap * size.vcpu * 0.97, want = procs.reduce((a, p) => a + p.cpu, 0);
    if (want > have) procs.forEach(p => { p.cpu = +(p.cpu * have / want).toFixed(1); });
    steal = +(100 - cap - 1.2).toFixed(1);
  }
  procs.sort((a, b) => b.cpu - a.cpu);
  const busy = procs.reduce((a, p) => a + p.cpu, 0) / 100;
  return { procs, steal, size, load: steal ? busy + size.vcpu * 1.4 : busy };
}
/* cumulative CPU time: about three days of normal use, two hours of a runaway, or a minute since a restart */
function cpuTime(p, hundredths) { const min = p.fresh ? p.cpu / 100 : p.hot ? p.cpu / 100 * 110 + 60 : Math.max(0.05, p.cpu / 100 * 4320); const m = Math.floor(min), sec = Math.floor((min - m) * 60), hs = Math.floor(((min - m) * 60 - sec) * 100); return `${m}:${String(sec).padStart(2, '0')}${hundredths ? '.' + String(hs).padStart(2, '0') : ''}`; }
function top(vm, st) {
  const { procs, steal, size, load } = guestProcs(st, vm);
  const total = procs.reduce((a, p) => a + p.cpu, 0);
  const us = Math.min(99.9, total / size.vcpu); const sy = Math.max(0, Math.min(1.2, 100 - us - steal)); const id = Math.max(0, 100 - us - sy - steal);
  const lines = [`top - ${new Date(st.clock).toISOString().slice(11, 19)} up 3 days,  4:12,  0 users,  load average: ${load.toFixed(2)}, ${(load * 0.93).toFixed(2)}, ${(load * 0.86).toFixed(2)}`, `Tasks: 142 total,   ${procs.filter(p => p.cpu > 5).length || 1} running, 141 sleeping,   0 stopped,   0 zombie`, `%Cpu(s): ${us.toFixed(1).padStart(4)} us,  ${sy.toFixed(1)} sy,  0.0 ni, ${id.toFixed(1).padStart(4)} id,  0.0 wa,  0.0 hi,  0.1 si, ${steal.toFixed(1).padStart(4)} st`, `MiB Mem :   ${(size.mem * 1024).toFixed(1)} total,   ${(size.mem * 410).toFixed(1)} free,   ${(size.mem * 380).toFixed(1)} used,    ${(size.mem * 234).toFixed(1)} buff/cache`, '', '    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND'];
  const rows = procs.concat([{ pid: 1, user: 'root', cpu: 0, mem: 0.3, cmd: 'systemd' }, { pid: 812, user: 'root', cpu: 0, mem: 0.2, cmd: 'sshd' }, { pid: 903, user: 'root', cpu: 0.3, mem: 1.1, cmd: 'python3 -u bin/WALinuxAgent' }]);
  rows.forEach(p => lines.push(`${String(p.pid).padStart(7)} ${(p.user || 'root').padEnd(9)} 20   0 ${String(Math.round(800000 + p.mem * 30000)).padStart(7)} ${String(Math.round(40000 + p.mem * 20000)).padStart(6)}  12844 ${p.cpu > 5 ? 'R' : 'S'} ${p.cpu.toFixed(1).padStart(5)} ${p.mem.toFixed(1).padStart(5)} ${cpuTime(p, true).padStart(9)} ${p.cmd}`));
  return lines;
}
AZ.guestSh = function (st, vm, script) {
  const out = [], err = [], tags = [];
  const lines = String(script).split(/\n|;|&&/).map(x => x.trim()).filter(Boolean);
  for (const raw of lines) {
    const pipes = splitPipes(raw); let cur = runOne(pipes[0].replace(/^sudo\s+/, ''));
    for (const p of pipes.slice(1)) cur = { out: filter(cur.out, words(p)), err: cur.err };
    out.push(...cur.out); err.push(...cur.err);
  }
  return { stdout: out.join('\n'), stderr: err.join('\n'), tags };
  function filter(ls, w) {
    const c = w[0];
    if (c === 'grep') { const flags = w.filter(x => /^-/.test(x)); const pat = w.filter(x => !/^-/.test(x))[1] || ''; const re = new RegExp(pat.replace(/[.+?^${}()[\]\\]/g, '\\$&').replace(/\*/g, '.*'), flags.includes('-i') ? 'i' : ''); return ls.filter(l => flags.includes('-v') ? !re.test(l) : re.test(l)); }
    if (c === 'head') { const n = +(w.find(x => /^-?\d+$/.test(x)) || '-10').replace('-', ''); return ls.slice(0, n); }
    if (c === 'tail') { const n = +(w.find(x => /^-?\d+$/.test(x)) || '-10').replace('-', ''); return ls.slice(-n); }
    if (c === 'wc') return [String(ls.length)];
    if (c === 'sort') return ls.slice().sort();
    return ls;
  }
  function runOne(cmd) {
    const w = words(cmd); const c = w[0]; const g = vm.guest;
    switch (c) {
      case 'echo': return { out: [w.slice(1).join(' ')], err: [] };
      case 'hostname': if (w[1] === '-I') return { out: [AZ.nicIp(AZ.nicOfVm(st, vm)) + ' '], err: [] }; return { out: [vm.name], err: [] };
      case 'whoami': return { out: ['root'], err: [] };
      case 'uptime': return { out: [` ${new Date(st.clock).toISOString().slice(11, 19)} up 3 days,  4:12,  0 users,  load average: 0.21, 0.18, 0.15`], err: [] };
      case 'date': return { out: [new Date(st.clock).toUTCString()], err: [] };
      case 'nslookup': tags.push('guest-dns'); return nslookupLinux(st, vm, w.filter(x => !/^-/.test(x))[1] || '');
      case 'dig': { tags.push('guest-dns'); const name = w.filter(x => !/^[-+]/.test(x))[1]; const r = AZ.resolve(st, AZ.nicOfVm(st, vm), name || ''); if (w.includes('+short')) return { out: r.chain.map(x => x.cname + '.').concat(r.answer ? [r.answer] : []), err: [] }; return { out: [`; <<>> DiG 9.18.28-0ubuntu0.22.04.1-Ubuntu <<>> ${name}`, `;; ->>HEADER<<- opcode: QUERY, status: ${r.rcode === 'TIMEOUT' ? 'SERVFAIL' : r.rcode}, id: 41721`, '', ';; ANSWER SECTION:'].concat(r.chain.map(x => `${x.name}.\t60\tIN\tCNAME\t${x.cname}.`), r.answer ? [`${r.q}.\t10\tIN\tA\t${r.answer}`] : [], ['', `;; SERVER: ${r.server === '168.63.129.16' ? '127.0.0.53#53(127.0.0.53)' : r.server + '#53(' + r.server + ')'} (UDP)`]), err: [] }; }
      case 'resolvectl': tags.push('guest-dns'); return { out: [`Global:`, `Link 2 (eth0): ${AZ.dnsServersFor(st, AZ.nicOfVm(st, vm)).join(' ')}`], err: [] };
      case 'cat': case 'grep': {
        const file = w[w.length - 1]; let content;
        if (file === '/etc/fstab') { tags.push('guest-fstab'); content = ['# /etc/fstab: static file system information.', 'PARTUUID=1d2a9f3c-01\t/\text4\tdefaults,discard\t0 1', 'UUID=4B1C-9E2D\t/boot/efi\tvfat\tumask=0077\t0 1'].concat(g.fstabBad ? ['UUID=7f3d1c6e-2b9a-4e1f-9c3d-5a8b2e4f6d01\t/datadrive\text4\tdefaults\t0 2'] : g.fstabFixed ? ['UUID=7f3d1c6e-2b9a-4e1f-9c3d-5a8b2e4f6d01\t/datadrive\text4\tdefaults,nofail\t0 2'] : []); }
        else if (file === '/etc/resolv.conf') { tags.push('guest-dns'); content = ['# This is /run/systemd/resolve/stub-resolv.conf managed by man:systemd-resolved(8).', 'nameserver 127.0.0.53', 'options edns0 trust-ad', `search ${AZ.hex('dns:' + vm.resourceGroup, 26)}.ax.internal.cloudapp.net`]; }
        else if (file === '/etc/ssh/sshd_config') { tags.push('guest-ssh'); const cfgPort = g.sshConfigPort != null ? g.sshConfigPort : g.sshPort; content = ['Include /etc/ssh/sshd_config.d/*.conf', cfgPort && +cfgPort !== 22 ? `Port ${cfgPort}` : '#Port 22', '#AddressFamily any', 'PasswordAuthentication no', 'KbdInteractiveAuthentication no', 'UsePAM yes', 'X11Forwarding yes', 'Subsystem sftp /usr/lib/openssh/sftp-server', 'ClientAliveInterval 120']; }
        else if (g.files && g.files[file]) content = g.files[file].slice();
        else if (file === '/etc/os-release') content = ['PRETTY_NAME="Ubuntu 22.04.4 LTS"', 'NAME="Ubuntu"', 'VERSION_ID="22.04"'];
        else if (file === '/etc/hosts') content = ['127.0.0.1 localhost', '::1 ip6-localhost ip6-loopback'];
        else return { out: [], err: [`${c}: ${file}: No such file or directory`] };
        if (c === 'grep') { const pat = w.filter(x => !/^-/.test(x))[1] || ''; const re = new RegExp(pat.replace(/[.+?^${}()[\]\\]/g, '\\$&'), w.includes('-i') ? 'i' : ''); return { out: content.filter(l => re.test(l)), err: [] }; }
        return { out: content, err: [] };
      }
      case 'ss': case 'netstat': {
        tags.push('guest-ports');
        const rows = Object.entries(g.listen || {}).map(([p, proc]) => c === 'ss' ? `LISTEN 0      128          0.0.0.0:${p}        0.0.0.0:*    users:(("${proc}",pid=${800 + +p % 100},fd=3))` : `tcp        0      0 0.0.0.0:${p}            0.0.0.0:*               LISTEN      ${800 + +p % 100}/${proc}`);
        return { out: (c === 'ss' ? ['State  Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess'] : ['Active Internet connections (only servers)', 'Proto Recv-Q Send-Q Local Address           Foreign Address         State       PID/Program name']).concat(rows, [c === 'ss' ? 'LISTEN 0      4096   127.0.0.53%lo:53         0.0.0.0:*    users:(("systemd-resolve",pid=561,fd=14))' : 'tcp        0      0 127.0.0.53:53           0.0.0.0:*               LISTEN      561/systemd-resolve']), err: [] };
      }
      case 'systemctl': case 'service': {
        tags.push('guest-services');
        let verb, name; if (c === 'service') { name = w[1]; verb = w[2]; } else { verb = w.filter(x => !/^-/.test(x))[1]; name = w.filter(x => !/^-/.test(x))[2]; }
        const k = name ? svcKey(vm, name) : null;
        if (!k) return { out: [], err: [`Unit ${name || ''}${name && !/\.service$/.test(name) ? '.service' : ''} could not be found.`] };
        const meta = SVC_NAME[k] || [k + '.service', k];
        if (verb === 'status' || verb === 'is-active') { const s = g.services[k]; if (verb === 'is-active') return { out: [s === 'running' ? 'active' : 'inactive'], err: [] }; const p = guestProcs(st, vm).procs.find(x => (x.svc && lc(x.svc) === lc(k)) || lc(x.cmd).includes(lc(k))); return { out: [`● ${meta[0]} - ${meta[1]}`, `     Loaded: loaded (/lib/systemd/system/${meta[0]}; ${(k === 'walinuxagent' && g.agentDisabled) || (g.disabled || {})[k] ? 'disabled' : 'enabled'}; vendor preset: enabled)`, s === 'running' ? (p && p.fresh ? `     Active: active (running) since ${new Date(st.clock - 60000).toUTCString()}; 1min ago` : `     Active: active (running) since ${new Date(st.clock - 3 * 864e5).toUTCString()}; 3 days ago`) : `     Active: inactive (dead) since ${new Date(st.clock - 7 * 3600e3).toUTCString()}; 7h ago`, `   Main PID: ${s === 'running' ? (p ? p.pid : 812) : '—'} (${k})`].concat(p && p.hot ? [`        CPU: 3h 41min 12.880s`] : []), err: [] }; }
        if (verb === 'restart' || verb === 'start') {
          if (k === 'sshd' && g.sshConfigPort != null) { const want = g.sshConfigPort; g.sshConfigPort = null; const cur = Object.keys(g.listen).find(p => g.listen[p] === 'sshd'); if (+cur !== +want) { AZ.guestAction(st, vm, 'sshd-port', want, { via: 'run-command' }); return { out: [], err: [] }; } }
          const r = AZ.guestAction(st, vm, 'service-' + verb, k, { via: 'run-command' }); if (!r.ok) return { out: [], err: [r.error.message] }; return { out: [], err: [] };
        }
        if (verb === 'stop') { AZ.guestAction(st, vm, 'service-stop', k, { via: 'run-command' }); return { out: [], err: [] }; }
        return { out: [], err: [`Unknown command verb ${verb}.`] };
      }
      case 'sed': {
        const file = w[w.length - 1]; const expr = w.find(x => /^s(.).*\1.*\1[gi]*$/.test(x));
        if (!expr) return { out: [], err: ["sed: -e expression #1, char 0: no previous regular expression"] };
        const sep = expr[1]; const parts = expr.slice(2).split(sep); const to = parts[1] || '';
        if (file === '/etc/ssh/sshd_config') { const m = /Port\s+(\d+)/i.exec(to); if (m && w.includes('-i')) { g.sshConfigPort = +m[1]; tags.push('guest-ssh-edit'); } return { out: [], err: [] }; }
        if (file === '/etc/fstab') { if (w.includes('-i') && /nofail|^#/.test(to + (parts[0] || ''))) { tags.push('guest-fstab-edit'); } return { out: [], err: [] }; }
        return { out: [], err: [`sed: can't read ${file}: No such file or directory`] };
      }
      case 'tail': case 'head': {
        const file = w[w.length - 1]; const n = +(w.find(x => /^-?\d+$/.test(x)) || '-10').replace('-', '');
        if (g.files && g.files[file]) return { out: c === 'tail' ? g.files[file].slice(-n) : g.files[file].slice(0, n), err: [] };
        return { out: [], err: [`${c}: cannot open '${file}' for reading: No such file or directory`] };
      }
      case 'journalctl': { const u = w[w.indexOf('-u') + 1]; const k = u ? svcKey(vm, u) : null; return { out: k && g.journal && g.journal[k] ? g.journal[k] : ['-- No entries --'], err: [] }; }
      case 'top': tags.push('guest-top'); return { out: top(vm, st), err: [] };
      case 'ps': { tags.push('guest-top'); const procs = guestProcs(st, vm).procs; const started = new Date(st.clock - 60000).toISOString().slice(11, 16); return { out: ['USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND'].concat(procs.map(p => `${(p.user || 'root').padEnd(10)} ${String(p.pid).padStart(5)} ${p.cpu.toFixed(1).padStart(4)} ${p.mem.toFixed(1).padStart(4)} 812344 48212 ?        ${p.cpu > 5 ? 'Rsl' : 'Ssl'}  ${p.fresh ? started : 'Oct22'} ${cpuTime(p).padStart(7)} ${p.cmd}`), ['root           1  0.0  0.3 167892 12804 ?        Ss   Oct22   0:09 /sbin/init']), err: [] }; }
      case 'df': return { out: ['Filesystem      Size  Used Avail Use% Mounted on', '/dev/root        29G  6.1G   23G  22% /', '/dev/sda15      105M  6.1M   99M   6% /boot/efi'], err: [] };
      case 'free': { const s = AZ.sizeOf(vm.hardwareProfile.vmSize); return { out: ['               total        used        free      shared  buff/cache   available', `Mem:           ${s.mem * 1024}        ${Math.round(s.mem * 380)}        ${Math.round(s.mem * 410)}           2         ${Math.round(s.mem * 234)}        ${Math.round(s.mem * 600)}`], err: [] }; }
      case 'ip': return { out: ['2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc mq state UP group default qlen 1000', `    inet ${AZ.nicIp(AZ.nicOfVm(st, vm))}/24 metric 100 brd ${AZ.nicIp(AZ.nicOfVm(st, vm)).replace(/\.\d+$/, '.255')} scope global eth0`], err: [] };
      case 'curl': tags.push('guest-curl'); return curlLinux(st, vm, w.slice(1));
      case 'nc': case 'netcat': tags.push('guest-nc'); return ncLinux(st, vm, w.slice(1));
      case 'telnet': tags.push('guest-nc'); { const r = ncLinux(st, vm, ['-zv', w[1], w[2]]); return { out: r.err.some(x => /succeeded/.test(x)) ? [`Trying ${w[1]}...`, `Connected to ${w[1]}.`] : [`Trying ${w[1]}...`], err: r.err.some(x => /succeeded/.test(x)) ? [] : ['telnet: Unable to connect to remote host: Connection timed out'] }; }
      case 'ping': { tags.push('guest-ping'); const host = w.filter(x => !/^-/.test(x) && !/^\d+$/.test(x))[1]; const r = AZ.connect(st, { vm: vm.id }, AZ.ip.isIp(host) ? { ip: host } : { fqdn: host }, null, 'Icmp'); const ip = r.dstIp || host; const okp = r.ok && AZ.ip.isPrivateIp(ip); return { out: [`PING ${host} (${ip}) 56(84) bytes of data.`].concat(okp ? [1, 2, 3].map(i => `64 bytes from ${ip}: icmp_seq=${i} ttl=64 time=1.${i}2 ms`) : []).concat(['', `--- ${host} ping statistics ---`, `3 packets transmitted, ${okp ? 3 : 0} received, ${okp ? 0 : 100}% packet loss, time 2031ms`]), err: [] }; }
      case 'mount': tags.push('guest-mount'); return mountLinux(st, vm, w.slice(1));
      case 'waagent': return { out: [`WALinuxAgent - ${vm.agent.version}`, 'Python: 3.10.12', 'Goal state agent: 2.11.1.12'], err: [] };
      case 'kill': case 'pkill': { tags.push('guest-kill'); const name = w[w.length - 1]; const k = svcKey(vm, name) || (g.runawayService && lc(name).includes(lc(g.runawayService)) ? g.runawayService : null); if (k) { AZ.guestAction(st, vm, 'service-restart', k, { via: 'run-command' }); return { out: [], err: [] }; } return { out: [], err: [] }; }
      default: return { out: [], err: [`/var/lib/waagent/run-command/download/0/script.sh: line 1: ${c}: command not found`] };
    }
  }
};
/* ================= in-guest PowerShell for Run Command (Windows) ================= */
AZ.guestPs = function (st, vm, script) {
  const out = [], err = [], tags = []; const g = vm.guest;
  for (const raw of String(script).split(/\n|;/).map(x => x.trim()).filter(Boolean)) {
    const w = words(raw); const c = lc(w[0]);
    const arg = (n) => { const i = w.findIndex(x => lc(x) === '-' + lc(n)); return i >= 0 ? w[i + 1] : null; };
    if (c === 'test-netconnection' || c === 'tnc') { tags.push('guest-nc'); const host = w.find((x, i) => i > 0 && !/^-/.test(x) && lc(w[i - 1]) !== '-port'); const port = +(arg('Port') || 80); const r = AZ.connect(st, { vm: vm.id }, AZ.ip.isIp(host) ? { ip: host } : { fqdn: host }, port, 'Tcp'); AZ.emit(st, { kind: 'verify', how: 'tnc', vm: vm.id, host, port, ok: r.ok }); out.push('', `ComputerName     : ${host}`, `RemoteAddress    : ${r.dstIp || ''}`, `RemotePort       : ${port}`, 'InterfaceAlias   : Ethernet', `SourceAddress    : ${AZ.nicIp(AZ.nicOfVm(st, vm))}`, `TcpTestSucceeded : ${r.ok ? 'True' : 'False'}`, ''); if (!r.ok) err.push(`WARNING: TCP connect to (${r.dstIp || host} : ${port}) failed`); continue; }
    if (c === 'resolve-dnsname' || c === 'nslookup') {
      tags.push('guest-dns'); const name = w.find((x, i) => i > 0 && !/^-/.test(x) && !['-server', '-type'].includes(lc(w[i - 1]))); const r = AZ.resolve(st, AZ.nicOfVm(st, vm), name || '');
      if (c === 'nslookup') { out.push(`Server:  ${r.server === '168.63.129.16' ? 'UnKnown' : r.server}`, `Address:  ${r.server}`, ''); if (r.answer) out.push('Non-authoritative answer:', `Name:    ${r.q}`, `Address:  ${r.answer}`, r.chain.length ? `Aliases:  ${r.chain.map(x => x.name).join('\n          ')}` : ''); else err.push(`*** ${r.server} can't find ${name}: Non-existent domain`); continue; }
      if (!r.answer) { err.push(`Resolve-DnsName : ${name} : DNS name does not exist`); continue; }
      out.push('', 'Name                           Type   TTL   Section    NameHost', '----                           ----   ---   -------    --------'); r.chain.forEach(x => out.push(`${x.name.padEnd(30)} CNAME  60    Answer     ${x.cname}`)); out.push('', 'Name       : ' + r.q, 'QueryType  : A', 'TTL        : 10', 'Section    : Answer', 'IP4Address : ' + r.answer, ''); continue;
    }
    if (c === 'get-service') { tags.push('guest-services'); const n = w[1]; const k = Object.keys(g.services).find(x => lc(x) === lc(n)); if (!k) { err.push(`Get-Service : Cannot find any service with service name '${n}'.`); continue; } out.push('', 'Status   Name               DisplayName', '------   ----               -----------', `${g.services[k] === 'running' ? 'Running' : 'Stopped'}  ${k.padEnd(18)} ${k}`, ''); continue; }
    if (c === 'start-service' || c === 'restart-service') { const n = w[1]; const k = Object.keys(g.services).find(x => lc(x) === lc(n)); if (!k) { err.push(`${w[0]} : Cannot find any service with service name '${n}'.`); continue; } AZ.guestAction(st, vm, 'service-restart', k, { via: 'run-command' }); continue; }
    if (c === 'set-dnsserverforwarder' || c === 'add-dnsserverforwarder') { const ip = arg('IPAddress'); if (!ip) { err.push(`${w[0]} : Missing an argument for parameter 'IPAddress'.`); continue; } const r = AZ.mutate(st, { op: 'guest.dns-forwarders', target: vm.id, via: 'run-command', detail: { ip } }, () => { g.dns = g.dns || { forwarders: [] }; g.dns.forwarders = c === 'add-dnsserverforwarder' ? (g.dns.forwarders || []).concat([ip]) : [ip]; return {}; }); if (!r.ok) err.push(r.error.message); tags.push('guest-dns-fix'); continue; }
    if (c === 'get-dnsserverforwarder') { tags.push('guest-dns-server'); out.push('', 'UseRootHint        : True', 'Timeout(s)         : 3', 'EnableReordering   : True', `IPAddress          : ${((g.dns && g.dns.forwarders) || []).join(', ')}`, 'ReorderedIPAddress : ' + ((g.dns && g.dns.forwarders) || []).join(', '), ''); continue; }
    if (c === 'get-dnsserverzone') { tags.push('guest-dns-server'); out.push('', 'ZoneName                            ZoneType        IsAutoCreated   IsDsIntegrated  IsReverseLookupZone  IsSigned', '--------                            --------        -------------   --------------  -------------------  --------'); Object.keys((g.dns && g.dns.zones) || {}).forEach(z => out.push(`${z.padEnd(35)} Primary         False           True            False                False`)); Object.keys((g.dns && g.dns.conditional) || {}).forEach(z => out.push(`${z.padEnd(35)} Forwarder       False           True            False`)); out.push(''); continue; }
    if (c === 'add-dnsserverconditionalforwarderzone') { const name = arg('Name'); const ms = arg('MasterServers'); if (!name || !ms) { err.push('Add-DnsServerConditionalForwarderZone : Missing an argument for parameter \'Name\' or \'MasterServers\'.'); continue; } const r = AZ.guestAction(st, vm, 'dns-forwarder', { zone: name, server: ms }, { via: 'run-command' }); if (!r.ok) err.push(r.error.message); tags.push('guest-dns-fix'); continue; }
    if (c === 'ipconfig') { out.push('', 'Windows IP Configuration', '', 'Ethernet adapter Ethernet:', '', `   IPv4 Address. . . . . . . . . . . : ${AZ.nicIp(AZ.nicOfVm(st, vm))}`, `   DNS Servers . . . . . . . . . . . : ${AZ.dnsServersFor(st, AZ.nicOfVm(st, vm)).join(', ')}`, ''); continue; }
    if (c === 'hostname') { out.push(vm.name); continue; }
    err.push(`${w[0]} : The term '${w[0]}' is not recognized as the name of a cmdlet, function, script file, or operable program.`);
  }
  return { stdout: out.join('\n'), stderr: err.join('\n'), tags };
};

/* ================= mini KQL ================= */
AZ.kql = function (st, ws, q) {
  const parts = splitPipes(String(q).replace(/\n/g, ' '));
  const table = (parts[0] || '').trim();
  const known = ['Heartbeat', 'Perf', 'Syslog', 'StorageBlobLogs', 'AzureActivity'];
  const tname = known.find(t => lc(t) === lc(table));
  if (!tname) return { error: `'${table}' operator: Failed to resolve table or column expression named '${table}'. Tables in this lab: ${known.join(', ')}.` };
  let rows = AZ.laRows(st, ws, tname); let cols = rows.length ? Object.keys(rows[0]) : defaultCols(tname);
  for (const raw of parts.slice(1)) {
    const op = lc(raw.split(/\s+/)[0]); const rest = raw.slice(raw.indexOf(' ') + 1).trim();
    if (op === 'where') { const pred = whereFn(rest); if (pred.error) return pred; rows = rows.filter(pred.fn); continue; }
    if (op === 'take' || op === 'limit') { rows = rows.slice(0, +rest || 10); continue; }
    if (op === 'project') { const c2 = rest.split(',').map(x => x.trim()).filter(Boolean); for (const c of c2) if (!cols.includes(c)) return { error: `'project' operator: Failed to resolve scalar expression named '${c}'` }; rows = rows.map(r => { const o = {}; c2.forEach(c => { o[c] = r[c]; }); return o; }); cols = c2; continue; }
    if (op === 'count') { rows = [{ Count: rows.length }]; cols = ['Count']; continue; }
    if (op === 'order' || op === 'sort') { const m = /by\s+(\w+)(\s+(asc|desc))?/i.exec(rest); if (!m) return { error: 'Syntax error in sort' }; const k = m[1], desc = !m[3] || lc(m[3]) === 'desc'; rows = rows.slice().sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * (desc ? -1 : 1)); continue; }
    if (op === 'top') { const m = /^(\d+)\s+by\s+(\w+)(\s+(asc|desc))?/i.exec(rest); if (!m) return { error: 'Syntax error in top' }; const k = m[2], desc = !m[4] || lc(m[4]) === 'desc'; rows = rows.slice().sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * (desc ? -1 : 1)).slice(0, +m[1]); continue; }
    if (op === 'distinct') { const k = rest.trim(); const seen = new Set(); rows = rows.filter(r => !seen.has(r[k]) && seen.add(r[k])).map(r => ({ [k]: r[k] })); cols = [k]; continue; }
    if (op === 'summarize') {
      const m = /^(.*?)(\s+by\s+(.*))?$/i.exec(rest); const aggs = splitTop(m[1]); const by = m[3] ? splitTop(m[3]) : [];
      const groups = new Map();
      for (const r of rows) { const key = by.map(b => keyOf(b, r)).join('\u0001'); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(r); }
      if (!by.length && !groups.size) groups.set('', []);
      const out = [];
      for (const [, grp] of groups) {
        const o = {}; by.forEach(b => { o[colName(b)] = keyOf(b, grp[0] || {}); });
        for (const ag of aggs) { const mm = /^(?:(\w+)\s*=\s*)?(\w+)\(([^)]*)\)$/.exec(ag.trim()); if (!mm) return { error: `Syntax error in summarize: '${ag}'` }; const name = mm[1] || (mm[2] === 'count' ? 'count_' : `${mm[2]}_${mm[3]}`); const col = mm[3].trim(); const vals = grp.map(r => r[col]); o[name] = mm[2] === 'count' ? grp.length : mm[2] === 'max' ? vals.reduce((a, b) => (b > a ? b : a), vals[0]) : mm[2] === 'min' ? vals.reduce((a, b) => (b < a ? b : a), vals[0]) : mm[2] === 'avg' ? +(vals.reduce((a, b) => a + +b, 0) / (vals.length || 1)).toFixed(2) : mm[2] === 'sum' ? vals.reduce((a, b) => a + +b, 0) : mm[2] === 'dcount' ? new Set(vals).size : null; }
        out.push(o);
      }
      rows = out; cols = out.length ? Object.keys(out[0]) : by.map(colName).concat(aggs.map(a => a.split('=')[0].trim())); continue;
    }
    if (op === 'extend') continue;
    return { error: `Query could not be parsed at '${op}'. Supported operators in this lab: where, take, limit, project, summarize, order by, top, distinct, count.` };
  }
  return { columns: cols, rows };
  function defaultCols(t) { return { Heartbeat: ['TimeGenerated', 'Computer', 'Category', 'OSType', 'Version', 'ResourceGroup', '_ResourceId'], Perf: ['TimeGenerated', 'Computer', 'ObjectName', 'CounterName', 'InstanceName', 'CounterValue', '_ResourceId'], Syslog: ['TimeGenerated', 'Computer', 'Facility', 'SeverityLevel', 'ProcessName', 'SyslogMessage'], StorageBlobLogs: ['TimeGenerated', 'AccountName', 'OperationName', 'StatusCode', 'StatusText', 'AuthenticationType', 'CallerIpAddress', 'RequesterUpn', 'Uri'], AzureActivity: ['TimeGenerated', 'OperationNameValue', 'ActivityStatusValue', 'Caller', 'ResourceGroup', '_ResourceId'] }[t]; }
  function splitTop(s) { const out = []; let depth = 0, cur = ''; for (const ch of s) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { out.push(cur.trim()); cur = ''; continue; } cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; }
  function keyOf(b, r) { const m = /^bin\((\w+),\s*(\d+)([mh])\)$/i.exec(b.trim()); if (m) { const t = Date.parse(r[m[1]]); const span = +m[2] * (lc(m[3]) === 'h' ? 3600e3 : 60e3); return new Date(Math.floor(t / span) * span).toISOString(); } return r[b.trim()]; }
  function colName(b) { const m = /^bin\((\w+)/i.exec(b.trim()); return m ? m[1] : b.trim(); }
  function whereFn(expr) {
    const ors = expr.split(/\s+or\s+/i).map(x => x.split(/\s+and\s+/i));
    const preds = [];
    for (const group of ors) {
      const ands = [];
      for (const c of group) {
        let m;
        if ((m = /^(\w+)\s*(==|!=|=~|!~|>=|<=|>|<|contains|has|startswith|endswith|!contains)\s*(.+)$/i.exec(c.trim()))) {
          const col = m[1], op = lc(m[2]); let val = m[3].trim();
          if (!cols.includes(col)) return { error: `'where' operator: Failed to resolve column or scalar expression named '${col}'` };
          let v;
          const ago = /^ago\((\d+)([dhm])\)$/i.exec(val);
          if (ago) v = new Date(st.clock - +ago[1] * ({ d: 864e5, h: 3600e3, m: 60e3 })[lc(ago[2])]).toISOString();
          else if (/^["'].*["']$/.test(val)) v = val.slice(1, -1); else if (!isNaN(+val)) v = +val; else v = val;
          ands.push(r => { const x = r[col]; const xs = String(x == null ? '' : x), vs = String(v);
            switch (op) { case '==': return typeof v === 'number' ? +x === v : xs === vs; case '!=': return xs !== vs; case '=~': return lc(xs) === lc(vs); case '!~': return lc(xs) !== lc(vs); case 'contains': case 'has': return lc(xs).includes(lc(vs)); case '!contains': return !lc(xs).includes(lc(vs)); case 'startswith': return lc(xs).startsWith(lc(vs)); case 'endswith': return lc(xs).endsWith(lc(vs)); case '>': return typeof v === 'number' ? +x > v : xs > vs; case '<': return typeof v === 'number' ? +x < v : xs < vs; case '>=': return typeof v === 'number' ? +x >= v : xs >= vs; case '<=': return typeof v === 'number' ? +x <= v : xs <= vs; } return false; });
        } else if ((m = /^isnotempty\((\w+)\)$/i.exec(c.trim()))) { const col = m[1]; ands.push(r => r[col] != null && r[col] !== ''); }
        else return { error: `Syntax error in where clause: '${c}'` };
      }
      preds.push(ands);
    }
    return { fn: r => preds.some(g => g.every(f => f(r))) };
  }
};
})(typeof window !== 'undefined' ? window : globalThis);
