/* ps-modules.js: cmdlets that act on the simulated environment (AD, DNS, DHCP,
   services, CIM, event log, filesystem), the native commands, help and hints. */
(function (G) {
'use strict';
const PSX = G.PSX;
const { mk, toStr, toNum, toArr, truthy, collapse, unroll, cmp, eq, wild, isWild, getProp, Hashtable, ScriptBlock, TimeSpan, PSError, fmtNum, roundEven, lc } = PSX;
const def = PSX._defCore, P = PSX._P, VIEWS = PSX.VIEWS;
const { _adUser: adUser, _adComputer: adComputer, _adGroup: adGroup, _findUser: findUser, _findComputer: findComputer, _findGroup: findGroup, _notFoundId: notFoundId, _makeFilter: makeFilter, _isO: isO, _identToName: identToName } = PSX;

function propList(p) { if (!p) return null; const flat = toArr(p).flatMap(x => toStr(x).split(',')).map(s => s.trim()).filter(Boolean); return flat.includes('*') ? 'all' : flat; }
function inSearchBase(dn, base) { if (!base) return true; return lc(dn).endsWith(lc(base)); }
function scopeOK(dn, base, scope) {
  if (!base) return true;
  if (!inSearchBase(dn, base)) return false;
  if (lc(scope) === 'base') return lc(dn) === lc(base);
  if (lc(scope) === 'onelevel') { const rest = dn.slice(0, dn.length - base.length - 1); return rest.split(',').filter(x => /^(CN|OU)=/i.test(x)).length === 1; }
  return true;
}

/* ================= Active Directory ================= */
def('Get-ADUser', {
  ns: 'Microsoft.ActiveDirectory.Management.Commands',
  params: { Identity: P('object', { pos: 0 }), Filter: P('object'), LDAPFilter: P('string'), Properties: P('object[]', { alias: ['Property', 'Prop'] }), SearchBase: P('string'), SearchScope: P('string', { values: ['Base', 'OneLevel', 'Subtree'] }), ResultSetSize: P('int'), Server: P('string') },
  run(c) {
    const props = propList(c.p.Properties);
    if (c.has('Identity')) { const u = findUser(c.env, c.p.Identity); if (!u) throw notFoundId('ADUser', c.p.Identity, 'Get-ADUser'); return [adUser(c.env, u, props)]; }
    if (!c.has('Filter') && !c.has('LDAPFilter')) throw c.fail('The cmdlet cannot run because the following parameters are not specified: Filter.', { category: 'InvalidArgument', errorId: 'MissingMandatoryParameter', note: 'חובה ‎-Identity‎ או ‎-Filter‎. לכל המשתמשים: ‎-Filter *‎' });
    const f = makeFilter(c.has('Filter') ? c.p.Filter : ('ldap'), c.I, c.scope);
    let res = c.env.users.filter(u => scopeOK(u.dn, c.p.SearchBase, c.p.SearchScope || 'Subtree')).filter(u => f(adUser(c.env, u, 'all'))).map(u => adUser(c.env, u, props));
    if (c.has('ResultSetSize')) res = res.slice(0, c.p.ResultSetSize);
    return res;
  },
});
def('Get-ADComputer', {
  ns: 'Microsoft.ActiveDirectory.Management.Commands',
  params: { Identity: P('object', { pos: 0 }), Filter: P('object'), LDAPFilter: P('string'), Properties: P('object[]', { alias: ['Property'] }), SearchBase: P('string'), SearchScope: P('string'), Server: P('string') },
  run(c) {
    const props = propList(c.p.Properties);
    if (c.has('Identity')) { const m = findComputer(c.env, c.p.Identity); if (!m) throw notFoundId('ADComputer', c.p.Identity, 'Get-ADComputer'); return [adComputer(c.env, m, props)]; }
    if (!c.has('Filter') && !c.has('LDAPFilter')) throw c.fail('The cmdlet cannot run because the following parameters are not specified: Filter.', { category: 'InvalidArgument', errorId: 'MissingMandatoryParameter', note: 'חובה ‎-Identity‎ או ‎-Filter‎.' });
    const f = makeFilter(c.p.Filter, c.I, c.scope);
    return c.env.computers.filter(m => scopeOK(m.dn, c.p.SearchBase, c.p.SearchScope || 'Subtree')).filter(m => f(adComputer(c.env, m, 'all'))).map(m => adComputer(c.env, m, props));
  },
});
def('Get-ADGroup', {
  ns: 'Microsoft.ActiveDirectory.Management.Commands',
  params: { Identity: P('object', { pos: 0 }), Filter: P('object'), LDAPFilter: P('string'), Properties: P('object[]', { alias: ['Property'] }), SearchBase: P('string'), Server: P('string') },
  run(c) {
    const props = propList(c.p.Properties);
    if (c.has('Identity')) { const g = findGroup(c.env, c.p.Identity); if (!g) throw notFoundId('ADGroup', c.p.Identity, 'Get-ADGroup'); return [adGroup(c.env, g, props)]; }
    if (!c.has('Filter') && !c.has('LDAPFilter')) throw c.fail('The cmdlet cannot run because the following parameters are not specified: Filter.', { category: 'InvalidArgument', errorId: 'MissingMandatoryParameter' });
    const f = makeFilter(c.p.Filter, c.I, c.scope);
    return c.env.groups.filter(g => inSearchBase(g.dn, c.p.SearchBase)).filter(g => f(adGroup(c.env, g, 'all'))).map(g => adGroup(c.env, g, props));
  },
});
def('Get-ADGroupMember', {
  ns: 'Microsoft.ActiveDirectory.Management.Commands',
  params: { Identity: P('object', { pos: 0 }), Recursive: P('switch'), Server: P('string') },
  run(c) {
    const g = findGroup(c.env, c.p.Identity); if (!g) throw notFoundId('ADGroup', c.p.Identity, 'Get-ADGroupMember');
    const seen = new Set(), out = [];
    const walk = grp => { for (const m of grp.members) { const u = findUser(c.env, m), cm = findComputer(c.env, m), sub = findGroup(c.env, m); if (u) { if (!seen.has(u.sam)) { seen.add(u.sam); out.push(memberObj(u, 'user')); } } else if (cm) { if (!seen.has(cm.sam)) { seen.add(cm.sam); out.push(memberObj(cm, 'computer')); } } else if (sub) { if (c.p.Recursive) walk(sub); else if (!seen.has(sub.sam)) { seen.add(sub.sam); out.push(memberObj(sub, 'group')); } } } };
    walk(g); return out;
  },
});
function memberObj(x, cls) { return mk('Microsoft.ActiveDirectory.Management.ADPrincipal', { distinguishedName: x.dn, name: x.display || x.name, objectClass: cls, SamAccountName: x.sam, SID: x.sid, objectGUID: x.guid }, { src: x, str: () => x.display || x.name }); }
VIEWS['Microsoft.ActiveDirectory.Management.ADPrincipal'] = { kind: 'list', props: ['distinguishedName', 'name', 'objectClass', 'SamAccountName', 'SID'] };
def('Get-ADPrincipalGroupMembership', { ns: 'Microsoft.ActiveDirectory.Management.Commands', params: { Identity: P('object', { pos: 0 }) }, run(c) {
  const u = findUser(c.env, c.p.Identity) || findComputer(c.env, c.p.Identity); if (!u) throw notFoundId('ADUser', c.p.Identity, 'Get-ADPrincipalGroupMembership');
  return (u.memberOf || []).map(g => { const gg = findGroup(c.env, g); return gg ? adGroup(c.env, gg) : null; }).filter(Boolean).concat([adGroup(c.env, findGroup(c.env, 'Domain Users') || { sam: 'Domain Users', name: 'Domain Users', dn: 'CN=Domain Users,CN=Users,DC=corp,DC=local', sid: 'S-1-5-21-x-513', guid: '0', scope: 'Global', category: 'Security', members: [], memberOf: [] })]);
} });
def('Search-ADAccount', {
  ns: 'Microsoft.ActiveDirectory.Management.Commands',
  params: { LockedOut: P('switch'), AccountDisabled: P('switch'), AccountInactive: P('switch'), PasswordExpired: P('switch'), PasswordNeverExpires: P('switch'), UsersOnly: P('switch'), ComputersOnly: P('switch'), TimeSpan: P('timespan'), DateTime: P('datetime'), SearchBase: P('string') },
  run(c) {
    let items = [];
    if (!c.p.ComputersOnly) items = items.concat(c.env.users.map(u => ({ x: u, cls: 'user' })));
    if (!c.p.UsersOnly) items = items.concat(c.env.computers.map(m => ({ x: m, cls: 'computer' })));
    const cutoff = c.has('DateTime') ? c.p.DateTime : c.has('TimeSpan') ? new Date(Date.now() - c.p.TimeSpan.ms) : new Date(Date.now() - 90 * 864e5);
    items = items.filter(({ x }) => {
      if (c.p.LockedOut && !x.locked) return false;
      if (c.p.AccountDisabled && x.enabled) return false;
      if (c.p.PasswordNeverExpires && !x.pwdNeverExpires) return false;
      if (c.p.AccountInactive && !(x.lastLogon && x.lastLogon < cutoff)) return false;
      if (!c.p.LockedOut && !c.p.AccountDisabled && !c.p.PasswordNeverExpires && !c.p.AccountInactive && !c.p.PasswordExpired) return false;
      return inSearchBase(x.dn, c.p.SearchBase);
    });
    return items.map(({ x, cls }) => mk('Microsoft.ActiveDirectory.Management.ADAccount', { AccountExpirationDate: null, DistinguishedName: x.dn, Enabled: x.enabled, LastLogonDate: x.lastLogon, LockedOut: x.locked, Name: x.display || x.name, ObjectClass: cls, ObjectGUID: x.guid, PasswordExpired: !!x.mustChange, PasswordNeverExpires: !!x.pwdNeverExpires, SamAccountName: x.sam, SID: x.sid, UserPrincipalName: x.upn || null }, { src: x, str: () => x.sam }));
  },
});
VIEWS['Microsoft.ActiveDirectory.Management.ADAccount'] = { kind: 'list', props: ['AccountExpirationDate', 'DistinguishedName', 'Enabled', 'LastLogonDate', 'LockedOut', 'Name', 'ObjectClass', 'PasswordExpired', 'PasswordNeverExpires', 'SamAccountName', 'SID', 'UserPrincipalName'] };

function needAdmin(c) { if (!c.env.isAdmin && c.env.enforceAdmin) throw c.fail('Insufficient access rights to perform the operation.', { category: 'PermissionDenied', errorId: 'ActiveDirectoryServer:8344', exType: 'UnauthorizedAccessException' }); }
def('Unlock-ADAccount', { ns: 'Microsoft.ActiveDirectory.Management.Commands', whatif: true, params: { Identity: P('object', { pos: 0, mandatory: true }), Server: P('string') }, run(c) {
  const u = findUser(c.env, c.p.Identity); if (!u) throw notFoundId('ADAccount', c.p.Identity, 'Unlock-ADAccount');
  if (c.whatIf('Unlock-ADAccount', u.sam)) return []; u.locked = false; u.badPwdCount = 0; return [];
} });
def('Enable-ADAccount', { ns: 'Microsoft.ActiveDirectory.Management.Commands', whatif: true, params: { Identity: P('object', { pos: 0, mandatory: true }), Server: P('string') }, run(c) { const u = findUser(c.env, c.p.Identity) || findComputer(c.env, c.p.Identity); if (!u) throw notFoundId('ADAccount', c.p.Identity, 'Enable-ADAccount'); if (c.whatIf('Enable-ADAccount', u.sam)) return []; u.enabled = true; return []; } });
def('Disable-ADAccount', { ns: 'Microsoft.ActiveDirectory.Management.Commands', whatif: true, params: { Identity: P('object', { pos: 0, mandatory: true }), Server: P('string') }, run(c) { const u = findUser(c.env, c.p.Identity) || findComputer(c.env, c.p.Identity); if (!u) throw notFoundId('ADAccount', c.p.Identity, 'Disable-ADAccount'); if (c.whatIf('Disable-ADAccount', u.sam)) return []; u.enabled = false; return []; } });
def('Set-ADAccountPassword', { ns: 'Microsoft.ActiveDirectory.Management.Commands', whatif: true, params: { Identity: P('object', { pos: 0, mandatory: true }), NewPassword: P('securestring'), Reset: P('switch'), OldPassword: P('securestring') }, run(c) { const u = findUser(c.env, c.p.Identity); if (!u) throw notFoundId('ADAccount', c.p.Identity, 'Set-ADAccountPassword'); if (c.whatIf('Set-ADAccountPassword', u.sam)) return []; u.pwdLastSet = PSX.nowOf(c.env); return []; } });
def('Set-ADUser', { ns: 'Microsoft.ActiveDirectory.Management.Commands', whatif: true, params: { Identity: P('object', { pos: 0, mandatory: true }), Enabled: P('bool'), Description: P('string'), Title: P('string'), Department: P('string'), EmailAddress: P('string'), Manager: P('string'), Replace: P('hashtable'), Clear: P('string[]'), Add: P('hashtable'), ChangePasswordAtLogon: P('bool'), Server: P('string') }, run(c) {
  const u = findUser(c.env, c.p.Identity); if (!u) throw notFoundId('ADUser', c.p.Identity, 'Set-ADUser'); if (c.whatIf('Set', u.sam)) return [];
  if (c.has('Enabled')) u.enabled = c.p.Enabled; if (c.has('Description')) u.description = c.p.Description; if (c.has('Title')) u.title = c.p.Title; if (c.has('Department')) u.department = c.p.Department; if (c.has('EmailAddress')) u.mail = c.p.EmailAddress; if (c.has('ChangePasswordAtLogon')) u.mustChange = c.p.ChangePasswordAtLogon;
  return [];
} });
def('New-ADUser', { ns: 'Microsoft.ActiveDirectory.Management.Commands', whatif: true, params: { Name: P('string', { pos: 0, mandatory: true }), SamAccountName: P('string'), GivenName: P('string'), Surname: P('string'), UserPrincipalName: P('string'), Path: P('string'), AccountPassword: P('securestring'), Enabled: P('bool'), Department: P('string'), Title: P('string'), EmailAddress: P('string'), ChangePasswordAtLogon: P('bool'), PassThru: P('switch') }, run(c) {
  if (c.whatIf('New-ADUser', c.p.Name)) return [];
  const sam = c.p.SamAccountName || c.p.Name.replace(/\s+/g, '.').toLowerCase();
  if (findUser(c.env, sam)) throw c.fail(`The specified account already exists.`, { category: 'NotSpecified', errorId: 'ActiveDirectoryServer:8305' });
  const u = { kind: 'user', sam, name: sam, display: c.p.Name, enabled: c.has('Enabled') ? c.p.Enabled : false, locked: false, pwdNeverExpires: false, pwdLastSet: PSX.nowOf(c.env), lastLogon: null, created: PSX.nowOf(c.env), badPwdCount: 0, memberOf: [], department: c.p.Department || '', title: c.p.Title || '', mail: c.p.EmailAddress || null, description: '', spn: [], mustChange: !!c.p.ChangePasswordAtLogon, admin: false, ou: (c.p.Path || 'CN=Users'), manager: null };
  u.dn = 'CN=' + c.p.Name + ',' + (c.p.Path || 'CN=Users,DC=corp,DC=local'); u.upn = c.p.UserPrincipalName || sam + '@corp.local'; u.sid = 'S-1-5-21-1835013981-4079726815-2550300455-' + (1100 + c.env.users.length); u.guid = Math.random().toString(16).slice(2);
  c.env.users.push(u);
  return c.p.PassThru ? [adUser(c.env, u, null)] : [];
} });
def('Remove-ADUser', { ns: 'Microsoft.ActiveDirectory.Management.Commands', whatif: true, params: { Identity: P('object', { pos: 0, mandatory: true }), Confirm: P('bool') }, run(c) { const u = findUser(c.env, c.p.Identity); if (!u) throw notFoundId('ADUser', c.p.Identity, 'Remove-ADUser'); if (c.whatIf('Remove-ADUser', u.sam)) return []; c.env.users.splice(c.env.users.indexOf(u), 1); return []; } });
def('Add-ADGroupMember', { ns: 'Microsoft.ActiveDirectory.Management.Commands', whatif: true, params: { Identity: P('object', { pos: 0, mandatory: true }), Members: P('object[]', { pos: 1, mandatory: true }) }, run(c) {
  const g = findGroup(c.env, c.p.Identity); if (!g) throw notFoundId('ADGroup', c.p.Identity, 'Add-ADGroupMember');
  for (const m of toArr(c.p.Members)) { const u = findUser(c.env, m) || findComputer(c.env, m) || findGroup(c.env, m); if (!u) throw notFoundId('ADPrincipal', m, 'Add-ADGroupMember'); if (c.whatIf('Add', u.sam)) continue; if (!g.members.some(x => lc(x) === lc(u.sam) || lc(x) === lc(u.name || ''))) g.members.push(u.sam); if (u.memberOf && !u.memberOf.some(x => lc(x) === lc(g.name))) u.memberOf.push(g.name); }
  return [];
} });
def('Remove-ADGroupMember', { ns: 'Microsoft.ActiveDirectory.Management.Commands', whatif: true, params: { Identity: P('object', { pos: 0, mandatory: true }), Members: P('object[]', { pos: 1, mandatory: true }), Confirm: P('bool') }, run(c) {
  const g = findGroup(c.env, c.p.Identity); if (!g) throw notFoundId('ADGroup', c.p.Identity, 'Remove-ADGroupMember');
  for (const m of toArr(c.p.Members)) { const u = findUser(c.env, m) || findGroup(c.env, m) || findComputer(c.env, m); const sam = u ? u.sam : identToName(m); if (c.whatIf('Remove', sam)) continue; g.members = g.members.filter(x => lc(x) !== lc(sam) && (!u || lc(x) !== lc(u.name || ''))); if (u && u.memberOf) u.memberOf = u.memberOf.filter(x => lc(x) !== lc(g.name)); }
  return [];
} });
def('Move-ADObject', { ns: 'Microsoft.ActiveDirectory.Management.Commands', whatif: true, params: { Identity: P('object', { pos: 0, mandatory: true }), TargetPath: P('string', { pos: 1, mandatory: true }) }, run(c) {
  const u = findUser(c.env, c.p.Identity) || findComputer(c.env, c.p.Identity) || findGroup(c.env, c.p.Identity); if (!u) throw notFoundId('ADObject', c.p.Identity, 'Move-ADObject'); if (c.whatIf('Move', u.sam)) return [];
  const cn = u.dn.split(',')[0]; u.dn = cn + ',' + c.p.TargetPath; u.ou = c.p.TargetPath; return [];
} });
def('Get-ADDefaultDomainPasswordPolicy', { ns: 'Microsoft.ActiveDirectory.Management.Commands', params: { Identity: P('object', { pos: 0 }), Server: P('string') }, run(c) {
  const p = Object.assign({ threshold: 5, duration: 15, window: 15, minLen: 12, maxAge: 90, history: 24 }, c.env.policy || {});
  return [mk('Microsoft.ActiveDirectory.Management.ADDefaultDomainPasswordPolicy', { ComplexityEnabled: true, DistinguishedName: 'DC=corp,DC=local', LockoutDuration: new TimeSpan(p.duration * 6e4), LockoutObservationWindow: new TimeSpan(p.window * 6e4), LockoutThreshold: p.threshold, MaxPasswordAge: new TimeSpan(p.maxAge * 864e5), MinPasswordAge: new TimeSpan(864e5), MinPasswordLength: p.minLen, objectClass: ['domainDNS'], objectGuid: 'a2f1c3d4-5b6e-4f70-8a9b-0c1d2e3f4a5b', PasswordHistoryCount: p.history, ReversibleEncryptionEnabled: false }, { str: () => 'DC=corp,DC=local', view: { kind: 'list', props: ['ComplexityEnabled', 'DistinguishedName', 'LockoutDuration', 'LockoutObservationWindow', 'LockoutThreshold', 'MaxPasswordAge', 'MinPasswordAge', 'MinPasswordLength', 'objectClass', 'objectGuid', 'PasswordHistoryCount', 'ReversibleEncryptionEnabled'] } })];
} });
def('Get-ADDomain', { ns: 'Microsoft.ActiveDirectory.Management.Commands', params: { Identity: P('object', { pos: 0 }), Server: P('string') }, run(c) {
  const f = c.env.fsmo;
  return [mk('Microsoft.ActiveDirectory.Management.ADDomain', { DNSRoot: 'corp.local', NetBIOSName: 'CORP', Forest: 'corp.local', DomainMode: 'Windows2016Domain', DistinguishedName: 'DC=corp,DC=local', PDCEmulator: f.PDCEmulator, RIDMaster: f.RIDMaster, InfrastructureMaster: f.InfrastructureMaster, DomainSID: 'S-1-5-21-1835013981-4079726815-2550300455', ReplicaDirectoryServers: ['DC01.corp.local', 'DC02.corp.local'], UsersContainer: 'CN=Users,DC=corp,DC=local', ComputersContainer: 'CN=Computers,DC=corp,DC=local', DomainControllersContainer: 'OU=Domain Controllers,DC=corp,DC=local' }, { str: () => 'corp.local' })];
} });
VIEWS['Microsoft.ActiveDirectory.Management.ADDomain'] = { kind: 'list', props: ['DistinguishedName', 'DNSRoot', 'NetBIOSName', 'DomainMode', 'PDCEmulator', 'RIDMaster', 'InfrastructureMaster'] };
def('Get-ADForest', { ns: 'Microsoft.ActiveDirectory.Management.Commands', params: { Identity: P('object', { pos: 0 }), Server: P('string') }, run(c) {
  const f = c.env.fsmo;
  return [mk('Microsoft.ActiveDirectory.Management.ADForest', { Name: 'corp.local', ForestMode: 'Windows2016Forest', RootDomain: 'corp.local', Domains: ['corp.local'], SchemaMaster: f.SchemaMaster, DomainNamingMaster: f.DomainNamingMaster, GlobalCatalogs: ['DC01.corp.local', 'DC02.corp.local'], Sites: ['TLV', 'JLM'], PartitionsContainer: 'CN=Partitions,CN=Configuration,DC=corp,DC=local' }, { str: () => 'corp.local' })];
} });
VIEWS['Microsoft.ActiveDirectory.Management.ADForest'] = { kind: 'list', props: ['Name', 'ForestMode', 'RootDomain', 'Domains', 'SchemaMaster', 'DomainNamingMaster', 'GlobalCatalogs', 'Sites'] };
def('Get-ADDomainController', { ns: 'Microsoft.ActiveDirectory.Management.Commands', params: { Identity: P('object', { pos: 0 }), Filter: P('object'), Server: P('string') }, run(c) {
  let dcs = c.env.dcs;
  if (c.has('Identity')) dcs = dcs.filter(d => lc(d.name) === lc(identToName(c.p.Identity)));
  return dcs.map(d => mk('Microsoft.ActiveDirectory.Management.ADDomainController', { Name: d.name, HostName: d.name + '.corp.local', Site: d.site, IPv4Address: d.ip, IsGlobalCatalog: d.gc, IsReadOnly: false, OperatingSystem: d.os, Domain: 'corp.local', Forest: 'corp.local', OperationMasterRoles: Object.entries(c.env.fsmo).filter(([k, v]) => lc(v) === lc(d.name + '.corp.local')).map(([k]) => k), Enabled: true, LdapPort: 389, SslPort: 636 }, { src: d, str: () => d.name }));
} });
VIEWS['Microsoft.ActiveDirectory.Management.ADDomainController'] = { kind: 'list', props: ['ComputerObjectDN', 'DefaultPartition', 'Domain', 'Enabled', 'Forest', 'HostName', 'InvocationId', 'IPv4Address', 'IsGlobalCatalog', 'IsReadOnly', 'LdapPort', 'Name', 'OperatingSystem', 'OperationMasterRoles', 'Site', 'SslPort'] };
def('Get-ADObject', { ns: 'Microsoft.ActiveDirectory.Management.Commands', params: { Identity: P('object', { pos: 0 }), Filter: P('object'), LDAPFilter: P('string'), SearchBase: P('string'), Properties: P('object[]'), IncludeDeletedObjects: P('switch') }, run(c) {
  const all = c.env.users.concat(c.env.computers, c.env.groups);
  if (c.has('Identity')) { const o = all.find(x => lc(x.dn) === lc(identToName(c.p.Identity)) || x.guid === identToName(c.p.Identity)); if (!o) throw notFoundId('ADObject', c.p.Identity, 'Get-ADObject'); return [adObjectGeneric(o)]; }
  const f = makeFilter(c.p.Filter, c.I, c.scope);
  return all.filter(x => inSearchBase(x.dn, c.p.SearchBase)).map(adObjectGeneric).filter(f);
} });
function adObjectGeneric(x) { return mk('Microsoft.ActiveDirectory.Management.ADObject', { DistinguishedName: x.dn, Name: x.display || x.name, ObjectClass: x.kind, ObjectGUID: x.guid }, { src: x, str: () => x.display || x.name }); }
VIEWS['Microsoft.ActiveDirectory.Management.ADObject'] = { kind: 'list', props: ['DistinguishedName', 'Name', 'ObjectClass', 'ObjectGUID'] };
def('Get-ADOrganizationalUnit', { ns: 'Microsoft.ActiveDirectory.Management.Commands', params: { Identity: P('object', { pos: 0 }), Filter: P('object'), SearchBase: P('string'), Properties: P('object[]') }, run(c) {
  const f = c.has('Filter') ? makeFilter(c.p.Filter, c.I, c.scope) : () => true;
  let ous = c.env.ous.map(o => mk('Microsoft.ActiveDirectory.Management.ADOrganizationalUnit', { DistinguishedName: o.dn, Name: o.name, ObjectClass: 'organizationalUnit', ObjectGUID: '0', City: null, ManagedBy: null }, { src: o, str: () => o.name }));
  if (c.has('Identity')) return ous.filter(o => lc(o.DistinguishedName) === lc(identToName(c.p.Identity)) || lc(o.Name) === lc(identToName(c.p.Identity)));
  return ous.filter(o => inSearchBase(o.DistinguishedName, c.p.SearchBase)).filter(f);
} });
VIEWS['Microsoft.ActiveDirectory.Management.ADOrganizationalUnit'] = { kind: 'list', props: ['City', 'DistinguishedName', 'LinkedGroupPolicyObjects', 'ManagedBy', 'Name', 'ObjectClass', 'ObjectGUID'] };

/* ================= services / process / CIM ================= */
function svcStore(c, machine) { const m = machine || c.machine; return c.env.services[m] || c.env.services[String(m).toUpperCase()] || null; }
function svcObj(s, machine) { return mk('System.ServiceProcess.ServiceController', { Name: s.Name, DisplayName: s.DisplayName, Status: s.Status, StartType: s.StartType, MachineName: machine || '.', CanStop: s.Status === 'Running', CanPauseAndContinue: false, ServiceType: 'Win32OwnProcess', DependentServices: [], ServicesDependedOn: [] }, { src: s, str: () => s.Name }); }
VIEWS['System.ServiceProcess.ServiceController'] = { kind: 'table', cols: [{ h: 'Status', p: 'Status', w: 10 }, { h: 'Name', p: 'Name', w: 22 }, { h: 'DisplayName', p: 'DisplayName' }] };
def('Get-Service', {
  params: { Name: P('string[]', { pos: 0 }), DisplayName: P('string[]'), ComputerName: P('string[]'), Include: P('string[]'), Exclude: P('string[]'), DependentServices: P('switch'), RequiredServices: P('switch') },
  run(c) {
    const machines = c.p.ComputerName || [null];
    const out = [];
    for (const mc of machines) {
      const store = svcStore(c, mc); if (!store) { c.err(`Cannot open Service Control Manager on computer '${mc}'. This operation might require other privileges.`, { category: 'NotSpecified', errorId: 'System.InvalidOperationException,Microsoft.PowerShell.Commands.GetServiceCommand', target: mc }); continue; }
      let list = Object.values(store);
      if (c.p.Name) list = list.filter(s => c.p.Name.some(n => wild(n).test(s.Name)));
      if (c.p.DisplayName) list = list.filter(s => c.p.DisplayName.some(n => wild(n).test(s.DisplayName)));
      if (c.p.Name && !list.length && !c.p.Name.some(isWild)) c.p.Name.forEach(n => c.err(`Cannot find any service with service name '${n}'.`, { category: 'ObjectNotFound', errorId: 'NoServiceFoundForGivenName,Microsoft.PowerShell.Commands.GetServiceCommand', target: n, ttype: 'String' }));
      list.sort((a, b) => a.Name.toLowerCase() < b.Name.toLowerCase() ? -1 : 1);
      out.push(...list.map(s => svcObj(s, mc)));
    }
    return out;
  },
});
function changeSvc(c, target, verb) {
  const names = c.has('Name') ? c.p.Name : c.has('DisplayName') ? null : (c.piped ? null : null);
  let items = [];
  if (c.has('InputObject')) items = toArr(c.p.InputObject);
  else if (c.piped) items = c.input;
  else if (c.p.Name) { const store = svcStore(c); items = (c.p.Name || []).map(n => { const s = store[lc(n)]; if (!s) { c.err(`Cannot find any service with service name '${n}'.`, { category: 'ObjectNotFound', errorId: `NoServiceFoundForGivenName,Microsoft.PowerShell.Commands.${verb}ServiceCommand`, target: n }); return null; } return svcObj(s, null); }).filter(Boolean); }
  const out = [];
  for (const so of items) { const s = so[PSX.S.SRC] || svcStore(c)[lc(getProp(so, 'Name'))]; if (!s) continue; if (c.whatIf(verb + '-Service', s.Name)) continue; target(s); if (c.p.PassThru) out.push(svcObj(s, null)); }
  return out;
}
def('Start-Service', { params: { Name: P('string[]', { pos: 0 }), DisplayName: P('string[]'), InputObject: P('object[]'), PassThru: P('switch') }, whatif: true, run(c) { return changeSvc(c, s => { if (s.StartType === 'Disabled') { c.err(`Service '${s.DisplayName} (${s.Name})' cannot be started due to the following error: Cannot start service ${s.Name} on computer '.'.`, { category: 'OpenError', errorId: 'CouldNotStartService', note: `השירות ${s.Name} מוגדר Disabled. קודם: Set-Service ${s.Name} -StartupType Manual` }); return; } s.Status = 'Running'; }, 'Start'); } });
def('Stop-Service', { params: { Name: P('string[]', { pos: 0 }), DisplayName: P('string[]'), InputObject: P('object[]'), Force: P('switch'), PassThru: P('switch') }, whatif: true, run(c) { return changeSvc(c, s => { s.Status = 'Stopped'; }, 'Stop'); } });
def('Restart-Service', { params: { Name: P('string[]', { pos: 0 }), DisplayName: P('string[]'), InputObject: P('object[]'), Force: P('switch'), PassThru: P('switch') }, whatif: true, run(c) { return changeSvc(c, s => { s.Status = 'Running'; }, 'Restart'); } });
def('Set-Service', { params: { Name: P('string', { pos: 0 }), StartupType: P('enum', { values: ['Automatic', 'Manual', 'Disabled', 'Boot', 'System', 'AutomaticDelayedStart'] }), Status: P('string'), DisplayName: P('string'), ComputerName: P('string'), InputObject: P('object') }, whatif: true, run(c) {
  const store = svcStore(c); const s = store[lc(c.p.Name)]; if (!s) { c.err(`Service '${c.p.Name}' cannot be found.`, { category: 'ObjectNotFound', errorId: 'NoServiceFoundForGivenName' }); return []; }
  if (c.whatIf('Set-Service', s.Name)) return []; if (c.has('StartupType')) s.StartType = c.p.StartupType.replace('AutomaticDelayedStart', 'Automatic (Delayed Start)'); if (c.has('Status')) s.Status = c.p.Status; return [];
} });
def('Get-Process', { params: { Name: P('string[]', { pos: 0 }), Id: P('int[]'), ComputerName: P('string[]') }, run(c) {
  const procs = [['svchost', 1040, 48], ['lsass', 712, 62], ['explorer', 4120, 95], ['powershell', 4812, 142], ['MsMpEng', 2104, 210], ['dns', 1520, 38], ['Microsoft.ActiveDirectory.WebServices', 1860, 88], ['dfsrs', 2240, 44], ['wininit', 620, 6], ['services', 704, 12]];
  let list = procs.map(([n, id, mb]) => mk('System.Diagnostics.Process', { Name: n, Id: id, WS: mb * 1048576, CPU: roundEven(Math.random() * 40, 2), Handles: 200 + id % 400, NPM: (10 + id % 40) * 1024, PM: mb * 700 * 1024, SI: 0, ProcessName: n }, { str: () => n }));
  if (c.p.Name) list = list.filter(p => c.p.Name.some(n => wild(n).test(p.Name)));
  if (c.p.Id) list = list.filter(p => c.p.Id.includes(p.Id));
  return list;
} });
VIEWS['System.Diagnostics.Process'] = { kind: 'table', cols: [{ h: 'Handles', p: 'Handles', align: 'right' }, { h: 'NPM(K)', get: o => Math.round(o.NPM / 1024), align: 'right' }, { h: 'PM(K)', get: o => Math.round(o.PM / 1024), align: 'right' }, { h: 'WS(K)', get: o => Math.round(o.WS / 1024), align: 'right' }, { h: 'CPU(s)', p: 'CPU', align: 'right', fmt: v => v == null ? '' : fmtNum(roundEven(v, 2)) }, { h: 'Id', p: 'Id', align: 'right' }, { h: 'SI', p: 'SI', align: 'right' }, { h: 'ProcessName', p: 'ProcessName' }] };

def('Get-CimInstance', {
  params: { ClassName: P('string', { pos: 0, alias: ['Class'] }), ComputerName: P('string[]'), Filter: P('string'), Namespace: P('string'), Property: P('string[]') },
  run(c) {
    const machines = c.p.ComputerName || [c.machine];
    const cls = lc(c.p.ClassName || '');
    const out = [];
    for (const m of machines) {
      if (cls === 'win32_logicaldisk') { for (const d of disks(m)) { if (c.p.Filter && /drivetype\s*=\s*3/i.test(c.p.Filter) && d.DriveType !== 3) continue; out.push(cimDisk(d, m)); } }
      else if (cls === 'win32_operatingsystem') out.push(cimOS(m));
      else if (cls === 'win32_computersystem') out.push(cimCS(m));
      else if (cls === 'win32_service') { const store = svcStore(c, m) || {}; for (const s of Object.values(store)) out.push(cimService(s, m, c.p.Filter)); }
      else if (cls === 'win32_bios') out.push(mk('Win32_BIOS', { SMBIOSBIOSVersion: 'Hyper-V - 1.0', Manufacturer: 'Microsoft Corporation', SerialNumber: '0000-0012-3456-' + m, Version: 'VRTUAL - 1' }, { str: () => 'Win32_BIOS' }));
      else throw c.fail(`מחלקת CIM "${c.p.ClassName}" לא ממומשת במסוף האימון. נתמכות: Win32_LogicalDisk, Win32_OperatingSystem, Win32_ComputerSystem, Win32_Service, Win32_BIOS.`, { category: 'NotImplemented', errorId: 'SimClassNotFound', noCmd: true });
    }
    let res = out;
    if (cls === 'win32_service' && c.p.Filter) res = res.filter(o => cimServiceFilter(o, c.p.Filter));
    return res;
  },
});
PSX.CMDS['Get-WmiObject'] = Object.assign({}, PSX.CMDS['Get-CimInstance'], { name: 'Get-WmiObject', params: Object.assign({}, PSX.CMDS['Get-CimInstance'].params) });
PSX.CMDS_LC['get-wmiobject'] = PSX.CMDS['Get-WmiObject'];
function disks(m) { const sets = { DC01: [['C:', 60, 22], ['D:', 120, 71]], DC02: [['C:', 60, 31]], FS01: [['C:', 80, 40], ['E:', 2048, 180]], SQL01: [['C:', 80, 33], ['F:', 500, 95]] }; return (sets[m] || sets[String(m).toUpperCase()] || [['C:', 60, 25]]).map(([id, sz, free]) => ({ DeviceID: id, Size: sz * 1073741824, FreeSpace: free * 1073741824, DriveType: 3, VolumeName: id === 'C:' ? '' : 'Data', FileSystem: 'NTFS' })); }
function cimDisk(d, m) { return mk('Microsoft.Management.Infrastructure.CimInstance#root/cimv2/Win32_LogicalDisk', { DeviceID: d.DeviceID, DriveType: d.DriveType, FreeSpace: d.FreeSpace, Size: d.Size, VolumeName: d.VolumeName, FileSystem: d.FileSystem, PSComputerName: m }, { str: () => d.DeviceID, view: { kind: 'table', cols: [{ h: 'DeviceID', p: 'DeviceID' }, { h: 'DriveType', p: 'DriveType', align: 'right' }, { h: 'ProviderName', get: () => null }, { h: 'VolumeName', p: 'VolumeName' }, { h: 'Size', p: 'Size', align: 'right' }, { h: 'FreeSpace', p: 'FreeSpace', align: 'right' }, { h: 'PSComputerName', p: 'PSComputerName' }] } }); }
function cimOS(m) { return mk('Microsoft.Management.Infrastructure.CimInstance#root/cimv2/Win32_OperatingSystem', { Caption: 'Microsoft Windows Server 2022 Standard', Version: '10.0.20348', BuildNumber: '20348', CSName: m, TotalVisibleMemorySize: 16777216, FreePhysicalMemory: 6291456, LastBootUpTime: new Date(Date.now() - 6 * 864e5), OSArchitecture: '64-bit', InstallDate: new Date(Date.now() - 400 * 864e5), PSComputerName: m }, { str: () => 'Win32_OperatingSystem', view: { kind: 'list', props: ['SystemDirectory', 'Organization', 'BuildNumber', 'RegisteredUser', 'SerialNumber', 'Version'] } }); }
function cimCS(m) { return mk('Microsoft.Management.Infrastructure.CimInstance#root/cimv2/Win32_ComputerSystem', { Name: m, Domain: 'corp.local', Manufacturer: 'Microsoft Corporation', Model: 'Virtual Machine', TotalPhysicalMemory: 17179869184, NumberOfProcessors: 4, PSComputerName: m }, { str: () => m, view: { kind: 'table', cols: [{ h: 'Name', p: 'Name' }, { h: 'PrimaryOwnerName', get: () => null }, { h: 'Domain', p: 'Domain' }, { h: 'TotalPhysicalMemory', p: 'TotalPhysicalMemory', align: 'right' }, { h: 'Model', p: 'Model' }, { h: 'Manufacturer', p: 'Manufacturer' }] } }); }
function cimService(s, m, filter) { return mk('Microsoft.Management.Infrastructure.CimInstance#root/cimv2/Win32_Service', { Name: s.Name, DisplayName: s.DisplayName, State: s.Status, Status: 'OK', StartMode: s.StartType.replace('Automatic (Delayed Start)', 'Auto').replace('Automatic', 'Auto'), StartName: svcAccount(s.Name), ProcessId: s.Status === 'Running' ? 1000 + s.Name.length : 0, PSComputerName: m }, { src: s, str: () => s.Name, view: { kind: 'table', cols: [{ h: 'ProcessId', p: 'ProcessId', align: 'right' }, { h: 'Name', p: 'Name' }, { h: 'StartMode', p: 'StartMode' }, { h: 'State', p: 'State' }, { h: 'Status', p: 'Status' }, { h: 'ExitCode', get: () => 0, align: 'right' }] } }); }
function svcAccount(n) { const map = { ntds: 'LocalSystem', dns: 'LocalSystem', dhcpserver: 'LocalSystem', certsvc: 'LocalSystem', ias: 'NT AUTHORITY\\NetworkService', winrm: 'NT AUTHORITY\\NetworkService' }; return map[lc(n)] || 'LocalSystem'; }
function cimServiceFilter(o, f) { const m = /(\w+)\s*=\s*['"]?(\w+)['"]?/i.exec(f); if (!m) return true; const v = getProp(o, m[1]); return lc(toStr(v)) === lc(m[2]); }

/* ================= event log ================= */
/* Two worlds use this cmdlet. The training domain keeps one small list of events (env.events on DC01).
   The investigation room (env.evMulti) has the logs of many hosts: SOC01 is the collector, so its
   ForwardedEvents log holds what the forwarding hosts sent; any host can also be asked directly with
   -ComputerName; collected .evtx files open with -Path. Events later than the simulated clock do not
   exist yet. Each record carries its EventData fields, in their real order, as .Properties. */
const EV_LEVEL = { Critical: 1, Error: 2, Warning: 3, Information: 4, Verbose: 5 };
function levelNum(l) { return EV_LEVEL[l] || 4; }
const EV_TASK = { 'Logon': 12544, 'Logoff': 12545, 'Special Logon': 12548, 'Process Creation': 13312, 'Kerberos Service Ticket Operations': 14337, 'Kerberos Authentication Service': 14339, 'Credential Validation': 14336, 'User Account Management': 13824, 'Security Group Management': 13826, 'File Share': 12808, 'Detailed File Share': 12811, 'Directory Service Access': 14080, 'Directory Service Changes': 14081, 'Other Object Access Events': 12804, 'File System': 12800, 'Log clear': 104, 'Execute a Remote Command': 2 };
const EV_PROVGUID = { 'Microsoft-Windows-Security-Auditing': '{54849625-5478-4994-a5ba-3e3b0328c30d}', 'Microsoft-Windows-Eventlog': '{fc65ddd8-d6ef-4962-83d5-6e5cfe9ce148}', 'Microsoft-Windows-PowerShell': '{a0c1853b-5c40-4b15-8766-3cf1c58f985a}', 'Service Control Manager': '{555908d1-a6d7-4695-8e1e-26931d2012f4}' };
const KW_SUCCESS = '0x8020000000000000', KW_FAILURE = '0x8010000000000000';
/* Security-log audits are written at level 0 ("LogAlways"), shown as Information */
const evLevelOf = e => e.log === 'Security' && e.level === 'Information' ? 0 : levelNum(e.level);
const xmlEsc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&apos;');
function evXml(e) {
  const d = e.data || {}, names = e.names || Object.keys(d);
  const prov = e.source, guid = EV_PROVGUID[prov];
  const sys = `<System><Provider Name='${xmlEsc(prov)}'${guid ? ` Guid='${guid}'` : ''}/><EventID>${e.id}</EventID><Version>${e.id === 4624 ? 2 : e.id === 4688 ? 2 : 0}</Version><Level>${evLevelOf(e)}</Level><Task>${EV_TASK[e.task] || 0}</Task><Opcode>0</Opcode><Keywords>${e.kw === 'Audit Failure' ? KW_FAILURE : e.kw === 'Audit Success' ? KW_SUCCESS : '0x8000000000000000'}</Keywords><TimeCreated SystemTime='${new Date(e.time).toISOString().replace('Z', '0000Z')}'/><EventRecordID>${e.rid}</EventRecordID><Correlation/><Execution ProcessID='${e.log === 'Security' ? 708 : 1000 + (e.rid % 7000)}' ThreadID='${2000 + (e.rid % 9000)}'/><Channel>${xmlEsc(e.log)}</Channel><Computer>${xmlEsc(e.machine)}.corp.local</Computer><Security/></System>`;
  const body = e.id === 1102 ? `<UserData><LogFileCleared xmlns='http://manifests.microsoft.com/win/2004/08/windows/eventlog'>${names.map(n => `<${n}>${xmlEsc(d[n])}</${n}>`).join('')}</LogFileCleared></UserData>` : `<EventData>${names.map(n => `<Data Name='${n}'>${xmlEsc(d[n])}</Data>`).join('')}</EventData>`;
  return `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'>${sys}${body}</Event>`;
}
function evObj(e, container) {
  const multi = !!e.data;
  const props = multi ? (e.names || Object.keys(e.data)).map(n => mk('System.Diagnostics.Eventing.Reader.EventProperty', { Value: e.data[n] }, { str: () => toStr(e.data[n]) })) : [];
  return mk('System.Diagnostics.Eventing.Reader.EventLogRecord', {
    Message: e.message, Id: e.id, Version: e.id === 4624 || e.id === 4688 ? 2 : 0, Qualifiers: null, Level: multi ? evLevelOf(e) : levelNum(e.level), Task: EV_TASK[e.task] || 0, Opcode: 0,
    Keywords: e.kw === 'Audit Failure' ? -9218868437227405312 : e.kw === 'Audit Success' ? -9214364837600034816 : null, RecordId: multi ? e.rid : 100000 + e.id, ProviderName: e.source, ProviderId: EV_PROVGUID[e.source] || null,
    LogName: e.log, ProcessId: multi ? (e.log === 'Security' ? 708 : 1000 + (e.rid % 7000)) : null, ThreadId: multi ? 2000 + (e.rid % 9000) : null, MachineName: e.machine + '.corp.local', UserId: null,
    TimeCreated: e.time, ContainerLog: container || e.log, LevelDisplayName: e.level, OpcodeDisplayName: 'Info', TaskDisplayName: e.task || null, KeywordsDisplayNames: e.kw ? [e.kw] : [], Properties: props,
  }, { src: e, evt: multi ? e : undefined, str: () => multi ? 'System.Diagnostics.Eventing.Reader.EventLogRecord' : e.message, methods: { toxml: () => evXml(e), formatdescription: () => e.message } });
}
VIEWS['System.Diagnostics.Eventing.Reader.EventLogRecord'] = { kind: 'table', group: o => '   ProviderName: ' + o.ProviderName, cols: [{ h: 'TimeCreated', p: 'TimeCreated', fmt: v => PSX.fmtDateG(v), w: 22 }, { h: 'Id', p: 'Id', align: 'right', w: 6 }, { h: 'LevelDisplayName', p: 'LevelDisplayName', w: 16 }, { h: 'Message', p: 'Message' }] };
VIEWS['System.Diagnostics.Eventing.Reader.EventProperty'] = { kind: 'table', cols: [{ h: 'Value', p: 'Value' }] };
VIEWS['System.Diagnostics.Eventing.Reader.EventLogConfiguration'] = { kind: 'table', cols: [{ h: 'LogMode', p: 'LogMode', w: 9 }, { h: 'MaximumSizeInBytes', p: 'MaximumSizeInBytes', align: 'right', w: 18 }, { h: 'RecordCount', p: 'RecordCount', align: 'right', w: 11 }, { h: 'LogName', p: 'LogName' }] };

/* --- the investigation room's many hosts --- */
const PS_OP = 'Microsoft-Windows-PowerShell/Operational';
const HOST_LOGS = ['Application', 'Security', 'System', 'Windows PowerShell', PS_OP];
const FWD_LOGS = ['Security', 'System', PS_OP];
function irHost(c, name) {
  const n = String(name).trim().replace(/\.corp\.local$/i, '').toUpperCase();
  if (n === '' || n === '.' || n === 'LOCALHOST' || n === '127.0.0.1' || n === c.env.host) return c.env.host;
  const h = Object.keys(c.env.irHosts || {}).find(k => k === n) || (c.env.computers || []).map(x => x.name).find(k => lc(k) === lc(n));
  const byIp = !h && Object.entries(c.env.irHosts || {}).find(([, v]) => v.ip === n);
  if (h) return h; if (byIp) return byIp[0];
  const cm = !h && (c.env.computers || []).find(x => x.ip === n); if (cm) return cm.name;
  return null;
}
function rpcFail(c, name) { return c.fail('The RPC server is unavailable', { category: 'NotSpecified', errorId: 'System.Diagnostics.Eventing.Reader.EventLogException,Microsoft.PowerShell.Commands.GetWinEventCommand', exType: 'EventLogException', note: `לא נמצא מחשב בשם ${name} בסביבה. המחשבים בחקירה מופיעים ב-Get-ADComputer -Filter *.` }); }
/* which events live in a log on a host, as the simulated clock stands now */
function hostLog(c, host, log) {
  const now = PSX.nowOf(c.env).getTime();
  const all = c.env.events.filter(e => e.time.getTime() <= now && e.log !== 'IIS');
  if (lc(log) === 'forwardedevents') return host === c.env.host ? all.filter(e => e.fwd && FWD_LOGS.includes(e.log)) : [];
  return all.filter(e => e.machine === host && lc(e.log) === lc(log));
}
function logsOf(c, host) { return host === c.env.host ? HOST_LOGS.concat(['ForwardedEvents']) : HOST_LOGS; }
function noLog(c, host, name) { return c.fail(`There is not an event log on the ${host === c.env.host ? 'localhost' : host} computer that matches "${name}".`, { category: 'ObjectNotFound', errorId: 'NoMatchingLogsFound,Microsoft.PowerShell.Commands.GetWinEventCommand', note: host === c.env.host ? 'ביומני השרתים שמעבירים אירועים לעמדה הזו: ForwardedEvents. לשרת מסוים: ‎-ComputerName‎.' : '' }); }
/* collected files: C:\IR\<HOST>\Security.evtx, System.evtx, Microsoft-Windows-PowerShell%4Operational.evtx */
function evtxSource(c, path) {
  const full = /^[a-z]:\\/i.test(path) ? path : (c.I.cwd.replace(/\\$/, '') + '\\' + path);
  const key = Object.keys(c.env.fs).find(k => lc(k) === lc(full));
  if (!key) throw c.fail(`The system cannot find the file specified`, { category: 'ObjectNotFound', errorId: 'System.Diagnostics.Eventing.Reader.EventLogNotFoundException,Microsoft.PowerShell.Commands.GetWinEventCommand', note: 'הקבצים שנאספו נמצאים בתיקיות C:\\IR\\<שם-שרת>. ‎Get-ChildItem C:\\IR -Recurse‎' });
  const m = /\\IR\\([^\\]+)\\([^\\]+)\.evtx$/i.exec(key); if (!m) throw c.fail('The specified file is not an event log file', { category: 'InvalidData', errorId: 'InvalidEvtx' });
  const log = { security: 'Security', system: 'System', 'microsoft-windows-powershell%4operational': PS_OP, application: 'Application' }[lc(m[2])] || m[2];
  return { host: m[1].toUpperCase(), log, container: key };
}
function xpathPred(c, xp) {
  const conds = []; let rest = xp;
  const take = re => { const out = []; rest = rest.replace(re, (...a) => { out.push(a); return ' '; }); return out; };
  const ids = take(/EventID\s*=\s*(\d+)/gi).map(a => +a[1]);
  const lvs = take(/Level\s*=\s*(\d+)/gi).map(a => +a[1]);
  const provs = take(/Provider\s*\[\s*@Name\s*=\s*['"]([^'"]+)['"]\s*\]/gi).map(a => lc(a[1]));
  const datas = take(/Data\s*\[\s*@Name\s*=\s*['"]([^'"]+)['"]\s*\]\s*=\s*['"]([^'"]*)['"]/gi).map(a => [a[1], a[2]]);
  const plain = take(/Data\s*=\s*['"]([^'"]*)['"]/gi).map(a => a[1]);
  const td = take(/TimeCreated\s*\[\s*timediff\(\s*@SystemTime\s*\)\s*<=\s*(\d+)\s*\]/gi).map(a => +a[1]);
  const left = rest.replace(/\b(and|or|System|EventData|TimeCreated)\b/gi, ' ').replace(/[*\[\]()\s]/g, '');
  const kinds = [ids, lvs, provs, datas, plain, td].filter(x => x.length).length;
  if (left || (/\bor\b/i.test(xp) && kinds > 1)) throw c.fail('The specified query is invalid', { category: 'InvalidArgument', errorId: 'System.Diagnostics.Eventing.Reader.EventLogException,Microsoft.PowerShell.Commands.GetWinEventCommand', note: 'במסוף האימון ‎-FilterXPath‎ תומך ב: EventID, Level, Provider[@Name], Data[@Name=...]=..., timediff. לשאר: ‎-FilterHashtable‎.' });
  if (ids.length) conds.push(e => ids.includes(e.id));
  if (lvs.length) conds.push(e => lvs.includes(evLevelOf(e)));
  if (provs.length) conds.push(e => provs.includes(lc(e.source)));
  const byName = {}; for (const [n, v] of datas) (byName[lc(n)] = byName[lc(n)] || []).push(lc(v));
  for (const [n, vs] of Object.entries(byName)) conds.push(e => { const k = Object.keys(e.data || {}).find(x => lc(x) === n); return k != null && vs.includes(lc(e.data[k])); });
  if (plain.length) conds.push(e => Object.values(e.data || {}).some(v => plain.some(p => lc(p) === lc(v))));
  if (td.length) { const now = PSX.nowOf(c.env).getTime(); conds.push(e => now - e.time.getTime() <= td[0]); }
  return e => conds.every(f => f(e));
}
const KW_NUM = { '9007199254740992': 'Audit Success', '4503599627370496': 'Audit Failure' };
function hashPred(c, h) {
  const conds = [];
  for (const k of h.keys()) {
    const v = h.get(k), K = lc(k), vals = toArr(v);
    if (['logname', 'path', 'suppresshashfilter'].includes(K)) continue;
    if (K === 'id') { const ids = vals.flatMap(x => String(x).split(',')).map(x => toNum(x)); conds.push(e => ids.includes(e.id)); }
    else if (K === 'level') { const lv = vals.map(x => toNum(x)); conds.push(e => lv.includes(evLevelOf(e))); }
    else if (K === 'providername') { const pn = vals.map(x => lc(x)); conds.push(e => pn.some(p => wild(p).test(lc(e.source)))); }
    else if (K === 'starttime') { const st = PSX.toDate(v); conds.push(e => e.time >= st); }
    else if (K === 'endtime') { const et = PSX.toDate(v); conds.push(e => e.time <= et); }
    else if (K === 'keywords') { const kw = vals.map(x => KW_NUM[String(toNum(x))]).filter(Boolean); conds.push(e => kw.includes(e.kw)); }
    else if (K === 'userid') { const u = vals.map(x => lc(x)); conds.push(e => u.includes(lc(e.data && (e.data.SubjectUserSid || e.data.TargetUserSid)))); }
    else if (K === 'data') { const dv = vals.map(x => lc(x)); conds.push(e => Object.values(e.data || {}).some(x => dv.includes(lc(x)))); }
    /* a field name as a key (<named-data>) came with PowerShell 6; Windows PowerShell 5.1 has only Data */
    else throw c.fail(`במסוף האימון, כמו ב-Windows PowerShell 5.1, אין ב-FilterHashtable מפתח בשם '${k}'. סינון לפי שם של שדה באירוע נוסף רק ב-PowerShell 6.`, { category: 'InvalidArgument', errorId: 'InvalidHashtableKey,Microsoft.PowerShell.Commands.GetWinEventCommand', note: `ב-5.1 עושים את זה כך: ‎Data='${String(vals[0])}'‎ (כל שדה עם הערך הזה), או ‎-FilterXPath "*[EventData[Data[@Name='${k}']='${String(vals[0])}']]"‎, או ‎Where-Object‎ על ‎$_.Properties‎.` });
  }
  return e => conds.every(f => f(e));
}
function winEventMulti(c) {
  const out = [];
  const remote = c.has('ComputerName') ? irHost(c, c.p.ComputerName) : c.env.host;
  if (remote == null) throw rpcFail(c, c.p.ComputerName);
  if (c.has('ListLog')) {
    const pats = toArr(c.p.ListLog).map(x => wild(lc(toStr(x))));
    const names = logsOf(c, remote).filter(n => pats.some(p => p.test(lc(n))));
    if (!names.length) throw noLog(c, remote, toArr(c.p.ListLog).join(', '));
    return names.map(n => mk('System.Diagnostics.Eventing.Reader.EventLogConfiguration', { LogMode: 'Circular', MaximumSizeInBytes: n === 'Security' ? 134221824 : 20971520, RecordCount: hostLog(c, remote, n).length, LogName: n, IsEnabled: true, LogType: n.includes('/') ? 'Operational' : 'Administrative', LogFilePath: '%SystemRoot%\\System32\\Winevt\\Logs\\' + n.replace('/', '%4') + '.evtx' }, { str: () => n }));
  }
  /* sources: [{events, container}] */
  const sources = [];
  const fromLogs = (names, preds) => {
    for (const raw of names) {
      const name = toStr(raw);
      const match = logsOf(c, remote).filter(n => wild(lc(name)).test(lc(n)));
      if (!match.length) throw noLog(c, remote, name);
      for (const n of match) sources.push({ events: hostLog(c, remote, n), container: n, preds });
    }
  };
  const fromPath = (paths, preds) => { for (const p of paths) { const s = evtxSource(c, toStr(p)); const now = PSX.nowOf(c.env).getTime(); sources.push({ events: c.env.events.filter(e => e.machine === s.host && e.log === s.log && e.time.getTime() <= now), container: s.container, preds }); } };
  if (c.has('FilterHashtable')) {
    for (const h of toArr(c.p.FilterHashtable)) {
      if (!(h instanceof Hashtable)) continue;
      const pred = hashPred(c, h);
      if (h.has('Path')) fromPath(toArr(h.get('Path')), [pred]);
      else if (h.has('LogName')) fromLogs(toArr(h.get('LogName')), [pred]);
      else if (h.has('ProviderName')) { const pn = toArr(h.get('ProviderName')).map(x => lc(x)); const logs = logsOf(c, remote).filter(n => hostLog(c, remote, n).some(e => pn.some(p => wild(p).test(lc(e.source))))); fromLogs(logs.length ? logs : ['Security'], [pred]); }
      else throw c.fail('No events were found that match the specified selection criteria.', { category: 'ObjectNotFound', errorId: 'NoMatchingEventsFound,Microsoft.PowerShell.Commands.GetWinEventCommand', note: 'ב-FilterHashtable צריך LogName (או Path או ProviderName).' });
    }
  } else if (c.has('Path')) fromPath(toArr(c.p.Path), [c.has('FilterXPath') ? xpathPred(c, c.p.FilterXPath) : () => true]);
  else if (c.has('LogName')) fromLogs(toArr(c.p.LogName), [c.has('FilterXPath') ? xpathPred(c, c.p.FilterXPath) : () => true]);
  else if (c.has('ProviderName')) { const pn = toArr(c.p.ProviderName).map(x => lc(x)); for (const n of logsOf(c, remote)) sources.push({ events: hostLog(c, remote, n), container: n, preds: [e => pn.some(p => wild(p).test(lc(e.source)))] }); }
  else throw c.fail('No value was provided for parameter LogName, ListLog, Path or FilterHashtable.', { category: 'InvalidArgument', errorId: 'NoLogName', note: "דוגמה: Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4625} -MaxEvents 20" });
  const seen = new Set();
  for (const s of sources) for (const e of s.events) { if (seen.has(e)) continue; if (s.preds.every(f => f(e))) { seen.add(e); out.push({ e, container: s.container }); } }
  out.sort((a, b) => c.p.Oldest ? a.e.time - b.e.time || a.e.rid - b.e.rid : b.e.time - a.e.time || b.e.rid - a.e.rid);
  let res = out; if (c.has('MaxEvents')) res = res.slice(0, c.p.MaxEvents);
  if (!res.length) { c.err('No events were found that match the specified selection criteria.', { category: 'ObjectNotFound', errorId: 'NoMatchingEventsFound,Microsoft.PowerShell.Commands.GetWinEventCommand' }); return []; }
  return res.map(x => evObj(x.e, x.container));
}
def('Get-WinEvent', {
  params: { LogName: P('string[]', { pos: 0 }), FilterHashtable: P('object'), FilterXPath: P('string'), MaxEvents: P('int'), ComputerName: P('string', { alias: ['Cn'] }), Oldest: P('switch'), ProviderName: P('string[]'), ListLog: P('string[]'), Path: P('string[]', { alias: ['PSPath'] }), Force: P('switch'), Credential: P('object') },
  run(c) {
    if (c.env.evMulti) return winEventMulti(c);
    let evs = c.env.events.slice();
    if (c.has('FilterHashtable')) {
      const h = toArr(c.p.FilterHashtable).find(x => x instanceof Hashtable);
      if (!h) throw c.fail('Cannot convert the value to type System.Collections.Hashtable.', { category: 'InvalidArgument', errorId: 'ParameterArgumentTransformationError' });
      if (h.has('LogName')) { const ln = toArr(h.get('LogName')).map(lc); evs = evs.filter(e => ln.includes(lc(e.log))); }
      if (h.has('Id')) { const ids = toArr(h.get('Id')).map(x => toNum(x)); evs = evs.filter(e => ids.includes(e.id)); }
      if (h.has('Level')) { const lv = toArr(h.get('Level')).map(x => toNum(x)); evs = evs.filter(e => lv.includes(levelNum(e.level))); }
      if (h.has('ProviderName')) { const pn = toArr(h.get('ProviderName')).map(lc); evs = evs.filter(e => pn.some(p => wild(p).test(lc(e.source)))); }
      if (h.has('StartTime')) { const st = PSX.toDate(h.get('StartTime')); evs = evs.filter(e => e.time >= st); }
      if (h.has('EndTime')) { const et = PSX.toDate(h.get('EndTime')); evs = evs.filter(e => e.time <= et); }
    } else if (c.has('LogName')) { const ln = toArr(c.p.LogName).map(lc); evs = evs.filter(e => ln.includes(lc(e.log))); }
    else throw c.fail('No value was provided for parameter LogName or FilterHashtable.', { category: 'InvalidArgument', errorId: 'NoLogName', note: 'דוגמה: Get-WinEvent -FilterHashtable @{LogName=\'Security\'; Id=4625} -MaxEvents 20' });
    evs.sort((a, b) => c.p.Oldest ? a.time - b.time : b.time - a.time);
    if (c.has('MaxEvents')) evs = evs.slice(0, c.p.MaxEvents);
    if (!evs.length) { c.err('No events were found that match the specified selection criteria.', { category: 'ObjectNotFound', errorId: 'NoMatchingEventsFound,Microsoft.PowerShell.Commands.GetWinEventCommand' }); return []; }
    return evs.map(e => evObj(e));
  },
});
def('Get-EventLog', { params: { LogName: P('string', { pos: 0 }), Newest: P('int'), EntryType: P('string[]'), InstanceId: P('int[]'), Source: P('string'), ComputerName: P('string'), After: P('datetime'), Before: P('datetime') }, run(c) {
  let evs;
  if (c.env.evMulti) {
    const host = c.has('ComputerName') ? irHost(c, c.p.ComputerName) : c.env.host; if (host == null) throw rpcFail(c, c.p.ComputerName);
    if (!['security', 'system', 'application'].includes(lc(c.p.LogName))) throw c.fail(`The event log '${c.p.LogName}' on computer '${host === c.env.host ? '.' : host}' does not exist.`, { category: 'NotSpecified', errorId: 'System.InvalidOperationException,Microsoft.PowerShell.Commands.GetEventLogCommand', note: 'Get-EventLog קורא רק יומנים קלאסיים. ל-ForwardedEvents ולשאר: Get-WinEvent.' });
    evs = hostLog(c, host, c.p.LogName);
  } else evs = c.env.events.filter(e => lc(e.log) === lc(c.p.LogName) || (lc(c.p.LogName) === 'system' && lc(e.log) === 'system'));
  if (c.p.InstanceId) evs = evs.filter(e => c.p.InstanceId.includes(e.id));
  if (c.p.EntryType) evs = evs.filter(e => c.p.EntryType.some(t => lc(t) === lc(e.level) || (lc(t) === 'error' && e.level === 'Error') || (lc(t) === 'successaudit' && e.kw === 'Audit Success') || (lc(t) === 'failureaudit' && e.kw === 'Audit Failure')));
  if (c.has('After')) evs = evs.filter(e => e.time > c.p.After);
  if (c.has('Before')) evs = evs.filter(e => e.time < c.p.Before);
  evs.sort((a, b) => b.time - a.time);
  if (c.has('Newest')) evs = evs.slice(0, c.p.Newest);
  return evs.map(e => mk('System.Diagnostics.EventLogEntry', { Index: e.rid || 100000 + e.id, Time: e.time, TimeGenerated: e.time, EntryType: e.kw === 'Audit Failure' ? 'FailureAudit' : e.kw === 'Audit Success' ? 'SuccessAudit' : e.level, Source: e.source, InstanceID: e.id, Message: e.message, EventID: e.id, MachineName: e.machine + (c.env.evMulti ? '.corp.local' : ''), ReplacementStrings: e.data ? (e.names || Object.keys(e.data)).map(n => e.data[n]) : [] }, { src: e, evt: e.data ? e : undefined, str: () => 'System.Diagnostics.EventLogEntry', view: { kind: 'table', cols: [{ h: 'Index', p: 'Index', align: 'right' }, { h: 'Time', p: 'Time', fmt: v => PSX.fmtDateCustom(v, 'MMM dd HH:mm') }, { h: 'EntryType', p: 'EntryType' }, { h: 'Source', p: 'Source' }, { h: 'InstanceID', p: 'InstanceID', align: 'right' }, { h: 'Message', p: 'Message' }] } }));
} });

/* ================= DNS ================= */
function zoneOf(env, name) { return env.dns[lc(name)] || Object.entries(env.dns).find(([k]) => lc(k) === lc(name)); }
def('Get-DnsServerZone', { params: { Name: P('string', { pos: 0 }), ComputerName: P('string') }, run(c) {
  let zones = Object.entries(c.env.dns);
  if (c.has('Name')) zones = zones.filter(([k]) => lc(k) === lc(c.p.Name));
  return zones.map(([k, z]) => mk('DnsServerZone', { ZoneName: k, ZoneType: z.type, IsAutoCreated: false, IsDsIntegrated: !!z.adInt, IsReverseLookupZone: !!z.reverse, DynamicUpdate: z.dynamic || 'None', ReplicationScope: z.adInt ? ('Domain') : 'None' }, { str: () => k }));
} });
VIEWS['DnsServerZone'] = { kind: 'table', cols: [{ h: 'ZoneName', p: 'ZoneName' }, { h: 'ZoneType', p: 'ZoneType' }, { h: 'IsAutoCreated', p: 'IsAutoCreated' }, { h: 'IsDsIntegrated', p: 'IsDsIntegrated' }, { h: 'IsReverseLookupZone', p: 'IsReverseLookupZone' }, { h: 'IsSigned', get: () => false }] };
def('Get-DnsServerResourceRecord', { params: { ZoneName: P('string', { pos: 0, mandatory: true }), Name: P('string', { pos: 1 }), RRType: P('string'), ComputerName: P('string') }, run(c) {
  const z = zoneOf(c.env, c.p.ZoneName); const zone = Array.isArray(z) ? z[1] : z; if (!zone) throw c.fail(`Zone ${c.p.ZoneName} is not a known zone name.`, { category: 'ObjectNotFound', errorId: 'ddps 9611' });
  let recs = zone.records;
  if (c.has('Name')) recs = recs.filter(r => lc(r.name) === lc(c.p.Name) || (c.p.Name === '@' && r.name === '@'));
  if (c.has('RRType')) recs = recs.filter(r => lc(r.type) === lc(c.p.RRType));
  return recs.map(dnsRec);
} });
function dnsRec(r) {
  const rd = recData(r);
  const data = mk('DnsServerResourceRecordData', rd, { str: () => rd.__disp });
  return mk('DnsServerResourceRecord', { HostName: r.name, RecordType: r.type, Timestamp: r.ts, TimeToLive: new TimeSpan(r.ttl * 1e3), RecordData: data }, { src: r, str: () => r.name, view: DNSREC_VIEW });
}
const DNSREC_VIEW = { kind: 'table', cols: [{ h: 'HostName', p: 'HostName', w: 28 }, { h: 'RecordType', p: 'RecordType', w: 10 }, { h: 'Type', get: () => 1, align: 'right', w: 5 }, { h: 'Timestamp', p: 'Timestamp', w: 10, fmt: v => v ? PSX.fmtDateShort(v) : '0' }, { h: 'TimeToLive', p: 'TimeToLive', w: 16, fmt: v => PSX.tsStr(v) }, { h: 'RecordData', get: o => { const d = getProp(o, 'RecordData'); return d && d.__disp != null ? d.__disp : toStr(d); } }] };
VIEWS['DnsServerResourceRecord'] = DNSREC_VIEW;
function recData(r) { const d = { A: { IPv4Address: r.data, __disp: r.data }, AAAA: { IPv6Address: r.data, __disp: r.data }, CNAME: { HostNameAlias: r.data, __disp: r.data }, PTR: { PtrDomainName: r.data, __disp: r.data }, NS: { NameServer: r.data, __disp: r.data }, MX: { MailExchange: r.data, Preference: r.pref || 10, __disp: '[' + (r.pref || 10) + '][' + r.data + ']' }, SOA: { PrimaryServer: 'dc01.corp.local.', __disp: '[dc01.corp.local.]' }, SRV: { DomainName: r.data, Port: r.port, Priority: r.pri || 0, Weight: r.wt || 100, __disp: '[' + (r.pri || 0) + '][' + (r.wt || 100) + '][' + r.port + '][' + r.data + ']' } }; return d[r.type] || { __disp: r.data }; }
def('Resolve-DnsName', { params: { Name: P('string', { pos: 0, mandatory: true }), Type: P('string', { pos: 1 }), Server: P('string'), DnsOnly: P('switch'), NoHostsFile: P('switch') }, run(c) {
  const name = lc(c.p.Name.replace(/\.$/, '')); const type = c.has('Type') ? c.p.Type.toUpperCase() : null;
  const results = [];
  for (const [zn, z] of Object.entries(c.env.dns)) {
    for (const r of z.records) {
      const fqdn = r.name === '@' ? zn : (r.name.includes('.') && !lc(zn).includes('arpa') ? r.name + '.' + zn : r.name + '.' + zn);
      const full = lc(fqdn.replace(/\.$/, ''));
      if (full === name && (!type || type === r.type) && (!type && ['A', 'AAAA', 'CNAME', 'SRV'].includes(r.type) || type === r.type)) results.push(resolveObj(r, fqdn));
    }
  }
  // public names resolved via forwarder
  if (!results.length && !name.endsWith('corp.local') && !name.includes('arpa') && /\./.test(name) && (!type || type === 'A')) { results.push(mk('DnsRecord_A', { Name: c.p.Name, Type: 'A', TTL: 300, Section: 'Answer', IPAddress: '203.0.113.' + (10 + name.length % 50) }, { str: () => c.p.Name, view: resolveView() })); }
  if (!results.length) throw c.fail(`${c.p.Name} : DNS name does not exist`, { category: 'ResourceUnavailable', errorId: 'DNS_ERROR_RCODE_NAME_ERROR,Microsoft.DnsClient.Commands.ResolveDnsName', target: c.p.Name, note: name.endsWith('corp.local') ? 'השם לא קיים באזור. בדקו רישום עם Get-DnsServerResourceRecord, או שה-DC לא רשם את עצמו.' : null });
  return results;
} });
function resolveView() { return { kind: 'table', cols: [{ h: 'Name', p: 'Name', w: 30 }, { h: 'Type', p: 'Type', w: 6 }, { h: 'TTL', p: 'TTL', align: 'right', w: 6 }, { h: 'Section', p: 'Section', w: 8 }, { h: 'IPAddress', get: o => o.IPAddress || o.NameHost || o.NameTarget || '' }] }; }
function resolveObj(r, fqdn) {
  const base = { Name: fqdn.replace(/\.$/, ''), Type: r.type, TTL: r.ttl, Section: 'Answer' };
  if (r.type === 'A') base.IPAddress = r.data;
  else if (r.type === 'CNAME') base.NameHost = r.data.replace(/\.$/, '');
  else if (r.type === 'SRV') { base.NameTarget = r.data.replace(/\.$/, ''); base.Port = r.port; base.Priority = r.pri || 0; base.Weight = r.wt || 100; }
  else if (r.type === 'PTR') base.NameHost = r.data.replace(/\.$/, '');
  return mk('DnsRecord', base, { src: r, str: () => base.Name, view: r.type === 'SRV' ? { kind: 'table', cols: [{ h: 'Name', p: 'Name', w: 34 }, { h: 'Type', p: 'Type', w: 6 }, { h: 'TTL', p: 'TTL', align: 'right', w: 6 }, { h: 'Section', p: 'Section', w: 8 }, { h: 'Pri', p: 'Priority', align: 'right', w: 5 }, { h: 'Wght', p: 'Weight', align: 'right', w: 5 }, { h: 'Port', p: 'Port', align: 'right', w: 6 }, { h: 'NameTarget', p: 'NameTarget' }] } : resolveView() });
}
def('Get-DnsServerForwarder', { params: { ComputerName: P('string') }, run(c) { return [mk('DnsServerForwarder', { IPAddress: c.env.forwarders, UseRootHint: true, Timeout: new TimeSpan(3000), EnableReordering: true }, { str: () => c.env.forwarders.join(', ') })]; } });
VIEWS['DnsServerForwarder'] = { kind: 'list', props: ['UseRootHint', 'Timeout', 'EnableReordering', 'IPAddress', 'ReorderedIPAddress'] };
def('Clear-DnsServerCache', { whatif: true, params: { ComputerName: P('string'), Force: P('switch') }, run(c) { return []; } });
def('Clear-DnsClientCache', { params: {}, run(c) { return []; } });
def('Get-DnsClientServerAddress', { params: { InterfaceAlias: P('string'), AddressFamily: P('string') }, run(c) { return [mk('DnsClientServerAddress', { InterfaceAlias: 'Ethernet0', InterfaceIndex: 5, AddressFamily: 'IPv4', ServerAddresses: ['192.168.20.10', '127.0.0.1'] }, { str: () => 'Ethernet0', view: { kind: 'table', cols: [{ h: 'InterfaceAlias', p: 'InterfaceAlias' }, { h: 'Interface', p: 'InterfaceIndex', align: 'right' }, { h: 'Address', get: () => 'IPv4' }, { h: 'ServerAddresses', p: 'ServerAddresses' }] } })]; } });

/* ================= DHCP ================= */
def('Get-DhcpServerv4Scope', { params: { ScopeId: P('string', { pos: 0 }), ComputerName: P('string') }, run(c) {
  let sc = c.env.dhcp.scopes;
  if (c.has('ScopeId')) sc = sc.filter(s => s.id === c.p.ScopeId);
  return sc.map(dhcpScope);
} });
function dhcpScope(s) { return mk('DhcpServerv4Scope', { ScopeId: s.id, SubnetMask: s.mask, Name: s.name, State: s.state, StartRange: s.start, EndRange: s.end, LeaseDuration: new TimeSpan(s.lease * 1e3), Description: '', Type: 'Dhcp' }, { src: s, str: () => s.id, view: { kind: 'table', cols: [{ h: 'ScopeId', p: 'ScopeId', w: 15 }, { h: 'SubnetMask', p: 'SubnetMask', w: 15 }, { h: 'Name', p: 'Name', w: 18 }, { h: 'State', p: 'State', w: 9 }, { h: 'StartRange', p: 'StartRange', w: 15 }, { h: 'EndRange', p: 'EndRange', w: 15 }, { h: 'LeaseDuration', p: 'LeaseDuration', fmt: v => PSX.tsStr(v) }] } }); }
def('Get-DhcpServerv4ScopeStatistics', { params: { ScopeId: P('string', { pos: 0 }), ComputerName: P('string') }, run(c) {
  let sc = c.env.dhcp.scopes; if (c.has('ScopeId')) sc = sc.filter(s => s.id === c.p.ScopeId);
  return sc.map(s => { const free = s.total - s.inUse; const pct = roundEven(s.inUse / s.total * 100, 1); return mk('DhcpServerv4ScopeStatistics', { ScopeId: s.id, Free: free, InUse: s.inUse, PercentageInUse: pct, Reserved: s.reservations.length, Pending: 0, Total: s.total }, { src: s, str: () => s.id, view: { kind: 'table', cols: [{ h: 'ScopeId', p: 'ScopeId' }, { h: 'Free', p: 'Free', align: 'right' }, { h: 'InUse', p: 'InUse', align: 'right' }, { h: 'PercentageInUse', p: 'PercentageInUse', align: 'right' }, { h: 'Reserved', p: 'Reserved', align: 'right' }, { h: 'Pending', p: 'Pending', align: 'right' }] } }); });
} });
def('Get-DhcpServerv4OptionValue', { params: { ScopeId: P('string', { pos: 0 }), OptionId: P('int'), ComputerName: P('string') }, run(c) {
  const s = c.env.dhcp.scopes.find(x => x.id === c.p.ScopeId); const src = s ? s.options : { '6': '192.168.10.10', '15': 'corp.local' };
  const names = { '3': 'Router', '6': 'DNS Servers', '15': 'DNS Domain Name', '44': 'WINS/NBNS Servers', '66': 'Boot Server Host Name' };
  return Object.entries(src).map(([id, val]) => mk('DhcpServerv4OptionValue', { OptionId: +id, Name: names[id] || 'Option ' + id, Type: id === '15' || id === '66' ? 'String' : 'IPv4Address', Value: val.includes(',') ? val.split(',') : [val], VendorClass: '', UserClass: '' }, { str: () => id, view: { kind: 'table', cols: [{ h: 'OptionId', p: 'OptionId', align: 'right' }, { h: 'Name', p: 'Name' }, { h: 'Type', p: 'Type' }, { h: 'Value', p: 'Value' }] } }));
} });
def('Get-DhcpServerv4Reservation', { params: { ScopeId: P('string', { pos: 0, mandatory: true }), ComputerName: P('string') }, run(c) {
  const s = c.env.dhcp.scopes.find(x => x.id === c.p.ScopeId); if (!s) return [];
  return s.reservations.map(r => mk('DhcpServerv4Reservation', { IPAddress: r.ip, ScopeId: s.id, ClientId: r.mac, Name: r.name, Type: 'Dhcp', Description: '' }, { str: () => r.ip, view: { kind: 'table', cols: [{ h: 'IPAddress', p: 'IPAddress' }, { h: 'ScopeId', p: 'ScopeId' }, { h: 'ClientId', p: 'ClientId' }, { h: 'Name', p: 'Name' }, { h: 'Type', p: 'Type' }] } }));
} });
def('Get-DhcpServerv4Lease', { params: { ScopeId: P('string', { pos: 0, mandatory: true }), ComputerName: P('string') }, run(c) {
  const s = c.env.dhcp.scopes.find(x => x.id === c.p.ScopeId); if (!s) return [];
  const out = []; const base = s.start.split('.'); for (let i = 0; i < Math.min(8, s.inUse); i++) { const ip = base.slice(0, 3).join('.') + '.' + (+base[3] + i); out.push(mk('DhcpServerv4Lease', { IPAddress: ip, ScopeId: s.id, ClientId: '00-15-5d-01-' + (10 + i).toString(16).padStart(2, '0') + '-aa', HostName: 'WS-' + (100 + i) + '.corp.local', AddressState: 'Active', LeaseExpiryTime: new Date(Date.now() + s.lease * 1e3) }, { str: () => ip, view: { kind: 'table', cols: [{ h: 'IPAddress', p: 'IPAddress' }, { h: 'ScopeId', p: 'ScopeId' }, { h: 'ClientId', p: 'ClientId' }, { h: 'HostName', p: 'HostName' }, { h: 'AddressState', p: 'AddressState' }] } })); }
  return out;
} });
def('Get-DhcpServerInDC', { params: {}, run(c) { return [mk('DhcpServerInDC', { IPAddress: c.env.dhcp.serverIp, DnsName: c.env.dhcp.server }, { str: () => c.env.dhcp.server, view: { kind: 'table', cols: [{ h: 'IPAddress', p: 'IPAddress' }, { h: 'DnsName', p: 'DnsName' }] } })]; } });
def('Get-DhcpServerv4Failover', { params: { ComputerName: P('string'), Name: P('string') }, run(c) { if (!c.env.dhcp.failover) return []; return [mk('DhcpServerv4Failover', c.env.dhcp.failover, { str: () => c.env.dhcp.failover.Name })]; } });

/* ================= filesystem / content ================= */
def('Get-Content', { params: { Path: P('string[]', { pos: 0, mandatory: true, alias: ['PSPath'] }), Raw: P('switch'), TotalCount: P('int', { alias: ['First', 'Head'] }), Tail: P('int', { alias: ['Last'] }), Encoding: P('string') }, run(c) {
  const out = [];
  for (const pth of c.p.Path) { const ps = PSX.fs.glob(c.I, pth); if (!ps.length) { c.err(`Cannot find path '${PSX.fs.resolve(c.I, pth)}' because it does not exist.`, { category: 'ObjectNotFound', errorId: 'PathNotFound,Microsoft.PowerShell.Commands.GetContentCommand' }); continue; }
    for (const p of ps) { const txt = PSX.fs.readText(c.env, p); if (txt == null) { c.err(`Cannot find path '${p}' because it does not exist.`, { category: 'ObjectNotFound', errorId: 'PathNotFound,Microsoft.PowerShell.Commands.GetContentCommand', target: p }); continue; }
    if (c.p.Raw) { out.push(txt); continue; }
    let lines = txt.replace(/\r?\n$/, '').split(/\r?\n/); if (c.has('TotalCount')) lines = lines.slice(0, c.p.TotalCount); if (c.has('Tail')) lines = lines.slice(-c.p.Tail); out.push(...lines); } }
  return out;
} });
def('Set-Content', { whatif: true, params: { Path: P('string[]', { pos: 0, mandatory: true }), Value: P('object', { pos: 1 }), Encoding: P('string'), Force: P('switch') }, run(c) { for (const p of c.p.Path) { if (c.whatIf('Set-Content', p)) continue; PSX.fs.writeText(c.I, p, toArr(c.p.Value).map(toStr).join('\n')); } return []; } });
def('Add-Content', { whatif: true, params: { Path: P('string[]', { pos: 0, mandatory: true }), Value: P('object', { pos: 1 }), Encoding: P('string') }, run(c) { const v = c.has('Value') ? c.p.Value : c.input; for (const p of c.p.Path) PSX.fs.writeText(c.I, p, toArr(v).map(toStr).join('\n'), true); return []; } });
def('Out-File', { params: { FilePath: P('string', { pos: 0, alias: ['Path'] }), Append: P('switch'), Encoding: P('string'), InputObject: P('object'), Width: P('int') }, run(c) { PSX.fs.writeText(c.I, c.p.FilePath, PSX.renderText(c.input), c.p.Append); return []; } });
def('Test-Path', { params: { Path: P('string[]', { pos: 0, mandatory: true, alias: ['PSPath'] }), PathType: P('string') }, run(c) { return c.p.Path.map(pth => { const p = PSX.fs.resolve(c.I, pth); return PSX.fs.exists(c.env, p); }); } });
def('Get-ChildItem', { params: { Path: P('string[]', { pos: 0, alias: ['PSPath'] }), Filter: P('string', { pos: 1 }), Recurse: P('switch'), File: P('switch'), Directory: P('switch'), Force: P('switch'), Include: P('string[]'), Exclude: P('string[]'), Name: P('switch'), Depth: P('int') }, run(c) {
  const base = c.p.Path && c.p.Path.length ? PSX.fs.resolve(c.I, c.p.Path[0]) : c.I.cwd;
  let items = PSX.fs.list(c.env, base, c.p.Recurse);
  if (c.p.File) items = items.filter(i => !i.dir); if (c.p.Directory) items = items.filter(i => i.dir);
  if (c.p.Filter) items = items.filter(i => wild(c.p.Filter).test(i.name));
  if (c.p.Include) items = items.filter(i => c.p.Include.some(g => wild(g).test(i.name)));
  if (!items.length && c.p.Path && !PSX.fs.exists(c.env, base)) { c.err(`Cannot find path '${base}' because it does not exist.`, { category: 'ObjectNotFound', errorId: 'PathNotFound,Microsoft.PowerShell.Commands.GetChildItemCommand', target: base }); return []; }
  if (c.p.Name) return items.map(i => i.name);
  return items.map(fsItem);
} });
function fsItem(i) { return mk(i.dir ? 'System.IO.DirectoryInfo' : 'System.IO.FileInfo', { Name: i.name, FullName: i.path, Length: i.dir ? null : (i.size || 0), LastWriteTime: i.mtime || new Date(Date.now() - 864e5), Mode: i.dir ? 'd-----' : '-a----', Directory: i.path.split('\\').slice(0, -1).join('\\'), Extension: i.dir ? '' : (i.name.includes('.') ? '.' + i.name.split('.').pop() : ''), PSIsContainer: !!i.dir, BaseName: i.dir ? i.name : i.name.replace(/\.[^.]*$/, '') }, { src: i, str: () => i.name, view: fsView() }); }
function fsView() { return { kind: 'table', group: o => '    Directory: ' + (o.Directory || 'C:\\'), cols: [{ h: 'Mode', p: 'Mode', w: 7 }, { h: 'LastWriteTime', p: 'LastWriteTime', fmt: v => PSX.fmtDateCustom(v, 'dd/MM/yyyy') + '     ' + PSX.fmtDateCustom(v, 'HH:mm'), w: 22, align: 'right' }, { h: 'Length', p: 'Length', align: 'right', w: 12, fmt: v => v == null ? '' : String(v) }, { h: 'Name', p: 'Name' }] }; }
VIEWS['System.IO.FileInfo'] = fsView(); VIEWS['System.IO.DirectoryInfo'] = fsView();
def('New-Item', { whatif: true, params: { Path: P('string', { pos: 0, mandatory: true }), ItemType: P('string', { alias: ['Type'] }), Value: P('object'), Force: P('switch') }, run(c) { const p = PSX.fs.resolve(c.I, c.p.Path); if (c.whatIf('New-Item', p)) return []; const dir = lc(c.p.ItemType || 'file') === 'directory'; if (dir) c.env.fs[p] = { dir: true }; else c.env.fs[p] = { content: c.p.Value != null ? toStr(c.p.Value) : '' }; return [fsItem({ name: p.split('\\').pop(), path: p, dir, size: 0 })]; } });
def('Remove-Item', { whatif: true, params: { Path: P('string[]', { pos: 0, mandatory: true, alias: ['PSPath'] }), Recurse: P('switch'), Force: P('switch'), Confirm: P('bool') }, run(c) { for (const pth of c.p.Path) { const p = PSX.fs.resolve(c.I, pth); if (!PSX.fs.exists(c.env, p)) { c.err(`Cannot find path '${p}' because it does not exist.`, { category: 'ObjectNotFound', errorId: 'PathNotFound' }); continue; } if (c.whatIf('Remove-Item', p)) continue; for (const k of Object.keys(c.env.fs)) if (lc(k) === lc(p) || lc(k).startsWith(lc(p) + '\\')) delete c.env.fs[k]; } return []; } });
def('Copy-Item', { whatif: true, params: { Path: P('string', { pos: 0, mandatory: true }), Destination: P('string', { pos: 1 }), Recurse: P('switch'), Force: P('switch') }, run(c) { const src = PSX.fs.resolve(c.I, c.p.Path), dst = PSX.fs.resolve(c.I, c.p.Destination); const f = c.env.fs[Object.keys(c.env.fs).find(k => lc(k) === lc(src))]; if (!f) { c.err(`Cannot find path '${src}' because it does not exist.`, { category: 'ObjectNotFound', errorId: 'PathNotFound' }); return []; } if (c.whatIf('Copy-Item', src)) return []; c.env.fs[dst] = Object.assign({}, f); return []; } });
def('Get-Location', { params: {}, run(c) { return [mk('System.Management.Automation.PathInfo', { Path: c.I.cwd, Drive: 'C' }, { str: o => o.Path, view: { kind: 'table', cols: [{ h: 'Path', p: 'Path' }] } })]; } });
def('Set-Location', { params: { Path: P('string', { pos: 0, alias: ['PSPath'] }) }, run(c) { if (!c.has('Path') || c.p.Path === '~') { c.I.cwd = 'C:\\Users\\Administrator'; return []; } const p = PSX.fs.resolve(c.I, c.p.Path); if (!PSX.fs.exists(c.env, p) || !PSX.fs.isDir(c.env, p)) { c.err(`Cannot find path '${p}' because it does not exist.`, { category: 'ObjectNotFound', errorId: 'PathNotFound,Microsoft.PowerShell.Commands.SetLocationCommand', target: p }); return []; } c.I.cwd = p; return []; } });
def('Push-Location', { params: { Path: P('string', { pos: 0 }) }, run(c) { (c.I.locStack = c.I.locStack || []).push(c.I.cwd); if (c.has('Path')) { const p = PSX.fs.resolve(c.I, c.p.Path); if (PSX.fs.isDir(c.env, p)) c.I.cwd = p; } return []; } });
def('Pop-Location', { params: {}, run(c) { if (c.I.locStack && c.I.locStack.length) c.I.cwd = c.I.locStack.pop(); return []; } });

/* ================= CSV / JSON ================= */
def('Export-Csv', { params: { Path: P('string', { pos: 0, alias: ['LiteralPath'] }), InputObject: P('object'), NoTypeInformation: P('switch'), Delimiter: P('string'), Encoding: P('string'), Append: P('switch'), Force: P('switch') }, run(c) {
  const rows = c.has('InputObject') ? toArr(c.p.InputObject) : c.input; if (!rows.length) { c.warn('Export-Csv: no input'); return []; }
  if (rows.some(r => isO(r) && r[PSX.S.FMTD])) {
    // Real behaviour: Format-* emitted formatting records, and those are what gets written.
    const L = []; if (!c.p.NoTypeInformation) L.push('#TYPE Microsoft.PowerShell.Commands.Internal.Format.FormatStartData');
    L.push('"ClassId2e4f51ef21dd47e99d3c952918aff9cd","pageHeaderEntry","pageFooterEntry","autosizeInfo","shapeInfo","groupingEntry"');
    L.push('"033ecb2bc07a4d43b5ef94ed5a35d280",,,,"Microsoft.PowerShell.Commands.Internal.Format.TableHeaderInfo",');
    L.push('"9e210fe47d09416682b841769c78b8a3",,,,,');
    for (let i = 0; i < rows.length; i++) L.push('"27c87ef9bbda4f709f6b4002fa4af63c",,,,,');
    L.push('"4ec4f0187cb04f4cb6973460dfe252df",,,,,'); L.push('"cf522b78d86c486691226b40aa69e95c",,,,,');
    PSX.fs.writeText(c.I, c.p.Path, L.join('\r\n') + '\r\n', c.p.Append, c.p.Encoding);
    c.note('הקובץ נכתב, אבל הוא מכיל נתוני תצוגה ולא את הנתונים. Format-Table הפך את האובייקטים לאובייקטי עיצוב. בוחרים עמודות עם Select-Object, ו-Format-* שמים רק בסוף. בדקו עם Get-Content.');
    return [];
  }
  const delim = c.p.Delimiter || ','; const cols = []; for (const r of rows) for (const k of (isO(r) ? Object.keys(r) : r instanceof Hashtable ? r.keys() : ['Value'])) if (!cols.includes(k)) cols.push(k);
  const esc = v => '"' + toStr(v).replace(/"/g, '""') + '"'; // Windows PowerShell 5.1 quotes every field
  const lines = []; if (!c.p.NoTypeInformation) lines.push('#TYPE ' + (isO(rows[0]) ? rows[0][PSX.S.T] : 'System.Object'));
  lines.push(cols.map(esc).join(delim));
  for (const r of rows) lines.push(cols.map(cc => esc(getProp(r, cc))).join(delim));
  PSX.fs.writeText(c.I, c.p.Path, lines.join('\r\n') + '\r\n', c.p.Append, c.p.Encoding);
  return [];
} });
def('ConvertTo-Csv', { params: { InputObject: P('object'), NoTypeInformation: P('switch'), Delimiter: P('string') }, run(c) { const rows = c.input; if (!rows.length) return []; const cols = []; for (const r of rows) for (const k of (isO(r) ? Object.keys(r) : ['Value'])) if (!cols.includes(k)) cols.push(k); const out = []; if (!c.p.NoTypeInformation) out.push('#TYPE ' + (isO(rows[0]) ? rows[0][PSX.S.T] : 'System.Object')); out.push(cols.map(x => '"' + x + '"').join(',')); for (const r of rows) out.push(cols.map(cc => '"' + toStr(getProp(r, cc)).replace(/"/g, '""') + '"').join(',')); return out; } });
def('Import-Csv', { params: { Path: P('string[]', { pos: 0, mandatory: true, alias: ['LiteralPath'] }), Delimiter: P('string'), Header: P('string[]'), Encoding: P('string') }, run(c) {
  const out = [];
  for (const pth of c.p.Path) { const p = PSX.fs.resolve(c.I, pth); const txt = PSX.fs.readText(c.env, p); if (txt == null) { c.err(`Could not find file '${p}'.`, { category: 'ObjectNotFound', errorId: 'FileNotFound,Microsoft.PowerShell.Commands.ImportCsvCommand', target: p }); continue; }
    let lines = txt.replace(/\r/g, '').replace(/\n$/, '').split('\n').filter(l => !l.startsWith('#TYPE')); const delim = c.p.Delimiter || ',';
    let header = c.p.Header; if (!header) { header = parseCsvLine(lines.shift(), delim); }
    for (const ln of lines) { if (ln === '') continue; const vals = parseCsvLine(ln, delim); const o = mk('System.Management.Automation.PSCustomObject', {}); header.forEach((h, i) => o[h] = vals[i] !== undefined ? vals[i] : null); out.push(o); } }
  return out;
} });
function parseCsvLine(line, delim) { const out = []; let cur = '', q = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === delim) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }
def('ConvertTo-Json', { params: { InputObject: P('object', { pos: 0 }), Depth: P('int'), Compress: P('switch') }, run(c) { return [jsonStr(c.has('InputObject') ? c.p.InputObject : collapse(c.input), c.p.Compress ? null : 0, c.has('Depth') ? c.p.Depth : 2)]; } });
function jsonStr(v, indent, depth) {
  const nl = indent === null ? '' : '\n'; const pad = indent === null ? '' : '  '.repeat(indent + 1); const pad0 = indent === null ? '' : '  '.repeat(indent);
  if (v == null) return 'null'; if (typeof v === 'boolean') return v ? 'true' : 'false'; if (typeof v === 'number') return fmtNum(v);
  if (v instanceof Date) return '"' + v.toISOString().replace('Z', '') + '"'; if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) { if (!v.length) return '[]'; return '[' + nl + v.map(x => pad + jsonStr(x, indent === null ? null : indent + 1, depth - 1)).join(',' + nl) + nl + pad0 + ']'; }
  if (v instanceof Hashtable) { const e = v.entries(); if (!e.length) return '{}'; return '{' + nl + e.map(x => pad + JSON.stringify(x.k) + ': ' + jsonStr(x.v, indent === null ? null : indent + 1, depth - 1)).join(',' + nl) + nl + pad0 + '}'; }
  if (isO(v)) { const ks = Object.keys(v); if (depth < 0) return JSON.stringify(toStr(v)); return '{' + nl + ks.map(k => pad + JSON.stringify(k) + ': ' + jsonStr(v[k], indent === null ? null : indent + 1, depth - 1)).join(',' + nl) + nl + pad0 + '}'; }
  return JSON.stringify(toStr(v));
}
def('ConvertFrom-Json', { params: { InputObject: P('string', { pos: 0 }) }, run(c) { try { const j = JSON.parse(toArr(c.input).map(toStr).join('\n') || toStr(c.p.InputObject)); return [j2ps(j)]; } catch (e) { throw c.fail('Conversion from JSON failed with error: ' + e.message, { category: 'NotSpecified', errorId: 'System.ArgumentException' }); } } });
function j2ps(j) { if (Array.isArray(j)) return j.map(j2ps); if (j && typeof j === 'object') { const o = mk('System.Management.Automation.PSCustomObject', {}); for (const k in j) o[k] = j2ps(j[k]); return o; } return j; }

/* ================= remoting / jobs ================= */
def('Invoke-Command', {
  params: { ScriptBlock: P('scriptblock', { pos: 0 }), ComputerName: P('string[]', { alias: ['Cn'] }), ArgumentList: P('object[]', { alias: ['Args'] }), Session: P('object'), AsJob: P('switch'), FilePath: P('string'), Credential: P('object'), ThrottleLimit: P('int') }, whatif: true,
  run(c) {
    let block = c.p.ScriptBlock;
    if (c.p.FilePath) { const txt = PSX.fs.readText(c.env, PSX.fs.resolve(c.I, c.p.FilePath)); if (txt == null) throw c.fail(`The argument to FilePath is not valid: cannot find '${c.p.FilePath}'.`, { category: 'InvalidArgument', errorId: 'BadFileArg' }); block = new ScriptBlock(new PSX.Parser(txt).parseProgram(), txt); }
    if (!block) throw c.fail('Cannot bind argument, ScriptBlock is required.', { category: 'InvalidArgument', errorId: 'MissingScriptBlock' });
    const machines = c.p.ComputerName || (c.p.Session ? toArr(c.p.Session).map(s => getProp(s, 'ComputerName')) : [null]);
    const out = [];
    for (const m of machines) {
      c.I.remote.push(m || c.machine);
      try { const r = c.I.invokeSB(block, c.scope, undefined, { newScope: true, args: toArr(c.p.ArgumentList) }); for (const v of r) { if (m) tagRemote(v, m); out.push(v); } }
      finally { c.I.remote.pop(); }
    }
    return out;
  },
});
function tagRemote(v, m) { if (isO(v)) { try { v.PSComputerName = m; if (!v[PSX.S.T].startsWith('Deserialized.')) Object.defineProperty(v, PSX.S.T, { value: 'Deserialized.' + v[PSX.S.T], writable: true, configurable: true }); } catch (e) {} } }
def('Enter-PSSession', { params: { ComputerName: P('string', { pos: 0 }), Credential: P('object') }, run(c) { if (c.p.ComputerName) { c.I.session = c.p.ComputerName; c.note(`נכנסת לסשן על ${c.p.ComputerName}. ה-Prompt משתנה. יציאה: Exit-PSSession`); } return []; } });
def('Exit-PSSession', { params: {}, run(c) { c.I.session = null; return []; } });
def('New-PSSession', { params: { ComputerName: P('string[]', { pos: 0 }), Credential: P('object') }, run(c) { return (c.p.ComputerName || []).map((m, i) => mk('System.Management.Automation.Runspaces.PSSession', { Id: i + 1, Name: 'Session' + (i + 1), ComputerName: m, State: 'Opened', Availability: 'Available', ConfigurationName: 'Microsoft.PowerShell' }, { str: () => m, view: { kind: 'table', cols: [{ h: 'Id', p: 'Id', align: 'right' }, { h: 'Name', p: 'Name' }, { h: 'ComputerName', p: 'ComputerName' }, { h: 'State', p: 'State' }, { h: 'Availability', p: 'Availability' }] } })); } });
def('Get-PSSession', { params: {}, run(c) { return []; } });
def('Remove-PSSession', { params: { Session: P('object', { pos: 0 }) }, run(c) { return []; } });
def('Test-Connection', { params: { ComputerName: P('string[]', { pos: 0, mandatory: true, alias: ['Cn'] }), Count: P('int'), Quiet: P('switch'), TimeoutSeconds: P('int') }, run(c) {
  const out = [];
  for (const m of c.p.ComputerName) { const ok = !!(findComputer(c.env, m) || lc(m) === 'localhost' || /^127\./.test(m) || c.env.dcs.some(d => lc(d.name) === lc(m))); if (c.p.Quiet) { out.push(ok); continue; } if (!ok) { c.err(`Testing connection to computer '${m}' failed: No such host is known.`, { category: 'ResourceUnavailable', errorId: 'TestConnectionException' }); continue; } const n = c.has('Count') ? c.p.Count : 4; for (let i = 0; i < n; i++) out.push(mk('System.Net.NetworkInformation.PingReply', { Source: c.machine, Destination: m, Address: resolveIp(c.env, m), Latency: 1 + i % 3, Status: 'Success', BufferSize: 32 }, { str: () => m, view: { kind: 'table', cols: [{ h: 'Source', p: 'Source' }, { h: 'Destination', p: 'Destination' }, { h: 'IPV4Address', get: o => o.Address }, { h: 'Bytes', get: () => 32, align: 'right' }, { h: 'Time(ms)', p: 'Latency', align: 'right' }] } })); }
  return out;
} });
function resolveIp(env, m) { const c = findComputer(env, m); if (c && c.ip) return c.ip; const d = env.dcs.find(x => lc(x.name) === lc(m)); return d ? d.ip : '192.168.10.' + (50 + String(m).length); }
def('Test-NetConnection', { params: { ComputerName: P('string', { pos: 0 }), Port: P('int'), CommonTCPPort: P('string'), InformationLevel: P('string') }, run(c) {
  const ip = resolveIp(c.env, c.p.ComputerName || 'internetbeacon'); const open = c.has('Port') ? [53, 88, 389, 445, 636, 3268, 3389, 5985, 25, 443].includes(c.p.Port) : true;
  return [mk('TestNetConnectionResult', { ComputerName: c.p.ComputerName, RemoteAddress: ip, RemotePort: c.get('Port', null), PingSucceeded: true, PingReplyDetails: '1ms', TcpTestSucceeded: open }, { str: () => c.p.ComputerName, view: { kind: 'list', props: ['ComputerName', 'RemoteAddress', 'RemotePort', 'PingSucceeded', 'TcpTestSucceeded'] } })];
} });

/* ================= commands discovery / help / history ================= */
def('Get-Command', { params: { Name: P('string[]', { pos: 0 }), Module: P('string[]'), Verb: P('string[]'), Noun: P('string[]'), CommandType: P('string') }, run(c) {
  let names = Object.values(PSX.CMDS).filter((v, i, a) => a.indexOf(v) === i).filter(d => !c.env.cmdFilter || c.env.cmdFilter(d));
  const seen = new Set(); let list = [];
  for (const d of names) { if (seen.has(d.name)) continue; seen.add(d.name); list.push({ name: d.name, type: 'Cmdlet', module: moduleOf(d), verb: d.name.split('-')[0], noun: d.name.split('-')[1] || '' }); }
  for (const [a, t] of Object.entries(PSX.ALIASES)) if (/^[a-z?%]+$/i.test(a) && a.length <= 6) list.push({ name: a, type: 'Alias', module: '', verb: '', noun: '', def: t });
  for (const [k, fn] of c.I.funcs) list.push({ name: fn.name, type: 'Function', module: '', verb: fn.name.split('-')[0], noun: fn.name.split('-')[1] || '' });
  if (c.p.Name) list = list.filter(d => c.p.Name.some(n => wild(n).test(d.name)));
  if (c.p.Module) list = list.filter(d => c.p.Module.some(m => lc(m) === lc(d.module)));
  if (c.p.Verb) list = list.filter(d => c.p.Verb.some(v => lc(v) === lc(d.verb)));
  if (c.p.Noun) list = list.filter(d => c.p.Noun.some(n => wild(n).test(d.noun)));
  if (c.p.CommandType) list = list.filter(d => lc(d.type) === lc(c.p.CommandType));
  if (c.p.Name && !list.length && !c.p.Name.some(isWild)) { c.err(`The term '${c.p.Name[0]}' is not recognized as the name of a cmdlet, function, script file, or operable program.`, { category: 'ObjectNotFound', errorId: 'CommandNotFoundException,Microsoft.PowerShell.Commands.GetCommandCommand', target: c.p.Name[0] }); return []; }
  list.sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1);
  return list.map(d => mk('System.Management.Automation.CommandInfo', { CommandType: d.type, Name: d.name, Version: d.type === 'Cmdlet' ? '1.0.0.0' : '', Source: d.module, ModuleName: d.module, Definition: d.def || d.name }, { str: () => d.name }));
} });
function moduleOf(d) { if (d.module) return d.module; const n = d.ns || ''; if (n.includes('ActiveDirectory')) return 'ActiveDirectory'; if (/Dns/.test(d.name)) return 'DnsServer'; if (/Dhcp/.test(d.name)) return 'DhcpServer'; if (/ADSync/.test(d.name)) return 'ADSync'; if (/GPO|GPInheritance|GPRegistry/.test(d.name)) return 'GroupPolicy'; if (/Mailbox|TransportService|DatabaseCopy/.test(d.name)) return ''; return 'Microsoft.PowerShell.' + (/-(Item|Content|Location|Path|ChildItem)/.test(d.name) ? 'Management' : /Csv|Json|Format|Object|String|Host|Output|Variable|Member/.test(d.name) ? 'Utility' : 'Management'); }
VIEWS['System.Management.Automation.CommandInfo'] = { kind: 'table', cols: [{ h: 'CommandType', p: 'CommandType', w: 11 }, { h: 'Name', p: 'Name', w: 40 }, { h: 'Version', p: 'Version', w: 10 }, { h: 'Source', p: 'Source' }] };
def('Get-Help', { rawPositional: false, params: { Name: P('string', { pos: 0 }), Full: P('switch'), Examples: P('switch'), Detailed: P('switch'), Parameter: P('string'), Online: P('switch'), ShowWindow: P('switch') }, run(c) {
  const name = c.p.Name; if (!name) { return [PSX.HELP_ABOUT()]; }
  const d = PSX.CMDS_LC[lc(name)] || (PSX.ALIASES[lc(name)] && PSX.CMDS_LC[lc(PSX.ALIASES[lc(name)])]);
  const h = PSX.HELP[lc(name)] || (d && PSX.HELP[lc(d.name)]);
  if (!d && !h) { if (/^about_/i.test(name)) { const a = PSX.HELP_TOPIC(name); if (a) return [a]; } c.err(`Get-Help could not find ${name} in a help file in this session.`, { category: 'ResourceUnavailable', errorId: 'HelpNotFound,Microsoft.PowerShell.Commands.GetHelpCommand', target: name, note: 'במסוף האימון יש עזרה לפקודות שבמשימות. לרשימה: Get-Command' }); return []; }
  c.I.display.push({ k: 'help', cmd: d ? d.name : name, help: h || {}, mode: c.p.Full ? 'full' : c.p.Examples ? 'examples' : c.p.Parameter ? 'param' : c.p.Detailed ? 'detailed' : 'default', param: c.p.Parameter, def: d });
  return [];
} });
def('Get-History', { params: { Count: P('int', { pos: 0 }), Id: P('int') }, run(c) { let h = c.I.history.slice(); if (c.has('Count')) h = h.slice(-c.p.Count); return h.map((cmd, i) => mk('Microsoft.PowerShell.Commands.HistoryInfo', { Id: i + 1, CommandLine: cmd, ExecutionStatus: 'Completed', StartExecutionTime: new Date() }, { str: () => cmd, view: { kind: 'table', cols: [{ h: 'Id', p: 'Id', align: 'right', w: 5 }, { h: 'CommandLine', p: 'CommandLine' }] } })); } });
def('Get-Alias', { params: { Name: P('string[]', { pos: 0 }), Definition: P('string[]') }, run(c) {
  let al = Object.entries(PSX.ALIASES).filter(([a]) => /^[a-z?%]+$/i.test(a) && a.length <= 6);
  if (c.p.Name) al = al.filter(([a]) => c.p.Name.some(n => wild(n).test(a)));
  if (c.p.Definition) al = al.filter(([a, t]) => c.p.Definition.some(n => wild(n).test(t)));
  return al.map(([a, t]) => mk('System.Management.Automation.AliasInfo', { CommandType: 'Alias', Name: a, Definition: t, Options: 'None' }, { str: () => a, view: { kind: 'table', cols: [{ h: 'CommandType', p: 'CommandType', w: 11 }, { h: 'Name', get: o => o.Name + ' -> ' + o.Definition, w: 30 }, { h: 'Version', get: () => '' }, { h: 'Source', get: () => '' }] } }));
} });
def('Get-Module', { params: { Name: P('string[]', { pos: 0 }), ListAvailable: P('switch') }, run(c) { const mods = c.env.modules || ['ActiveDirectory', 'DnsServer', 'DhcpServer', 'GroupPolicy', 'Microsoft.PowerShell.Management', 'Microsoft.PowerShell.Utility']; return mods.map(m => mk('System.Management.Automation.PSModuleInfo', { Name: m, Version: '2.0.0.0', ModuleType: 'Manifest', ExportedCommands: '{...}' }, { str: () => m, view: { kind: 'table', cols: [{ h: 'ModuleType', p: 'ModuleType' }, { h: 'Version', p: 'Version' }, { h: 'Name', p: 'Name' }, { h: 'ExportedCommands', p: 'ExportedCommands' }] } })); } });
def('Import-Module', { params: { Name: P('string[]', { pos: 0 }) }, run(c) { return []; } });
def('Get-Random', { params: { Maximum: P('int', { pos: 0 }), Minimum: P('int'), InputObject: P('object[]'), Count: P('int') }, run(c) { if (c.has('InputObject')) { const a = toArr(c.p.InputObject); return [a[Math.floor(Math.random() * a.length)]]; } const min = c.get('Minimum', 0), max = c.has('Maximum') ? c.p.Maximum : 2147483647; return [Math.floor(Math.random() * (max - min) + min)]; } });

PSX._moduleReady = true;
})(typeof window !== 'undefined' ? window : globalThis);
