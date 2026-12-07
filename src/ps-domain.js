/* ps-domain.js: the simulated corp.local environment — AD objects, DNS, DHCP,
   services, event log and a tiny in-memory filesystem. Rebuildable per session. */
(function (G) {
'use strict';
const PSX = G.PSX;
const { mk } = PSX;

function daysAgo(n) { const d = new Date(); d.setHours(9, 12, 0, 0); d.setDate(d.getDate() - n); return d; }
function hoursAgo(n) { return new Date(Date.now() - n * 36e5); }
function minsAgo(n) { return new Date(Date.now() - n * 6e4); }

function buildEnv() {
  const env = { host: 'DC01', users: [], computers: [], groups: [], ous: [], dns: {}, dhcp: null, services: {}, events: [], fs: {}, gpos: [], now: new Date() };

  env.ous = [
    { name: 'Domain Controllers', dn: 'OU=Domain Controllers,DC=corp,DC=local' },
    { name: 'Staff', dn: 'OU=Staff,DC=corp,DC=local' },
    { name: 'IT', dn: 'OU=IT,OU=Staff,DC=corp,DC=local' },
    { name: 'Finance', dn: 'OU=Finance,OU=Staff,DC=corp,DC=local' },
    { name: 'Sales', dn: 'OU=Sales,OU=Staff,DC=corp,DC=local' },
    { name: 'Servers', dn: 'OU=Servers,DC=corp,DC=local' },
    { name: 'Workstations', dn: 'OU=Workstations,DC=corp,DC=local' },
    { name: 'Service Accounts', dn: 'OU=Service Accounts,DC=corp,DC=local' },
    { name: 'Disabled', dn: 'OU=Disabled,DC=corp,DC=local' },
  ];

  const mkUser = (o) => Object.assign({
    kind: 'user', enabled: true, locked: false, pwdNeverExpires: false, pwdLastSet: daysAgo(40),
    lastLogon: daysAgo(1), created: daysAgo(400), badPwdCount: 0, memberOf: [], mustChange: false,
    description: '', title: '', department: '', manager: null, mail: null, admin: false, spn: [], enc: null,
  }, o);
  const U = [
    mkUser({ sam: 'Administrator', name: 'Administrator', display: 'Administrator', ou: 'CN=Users', department: 'IT', title: 'Domain Admin', memberOf: ['Domain Admins', 'Administrators', 'Enterprise Admins', 'Schema Admins', 'Group Policy Creator Owners'], created: daysAgo(400), pwdLastSet: daysAgo(120), admin: true, description: 'Built-in account for administering the computer/domain' }),
    mkUser({ sam: 'krbtgt', name: 'krbtgt', display: 'krbtgt', ou: 'CN=Users', enabled: false, department: '', title: '', memberOf: ['Denied RODC Password Replication Group'], pwdLastSet: daysAgo(400), description: 'Key Distribution Center Service Account' }),
    mkUser({ sam: 'shimi.admin', name: 'shimi.admin', display: 'Shimi (Admin)', ou: 'OU=IT,OU=Staff,DC=corp,DC=local', department: 'IT', title: 'Systems Administrator', memberOf: ['Domain Admins', 'IT-Admins'], admin: true, pwdLastSet: daysAgo(15), mail: 'shimi@corp.local' }),
    mkUser({ sam: 'shimi', name: 'shimi', display: 'Shimi Gavriel', ou: 'OU=IT,OU=Staff,DC=corp,DC=local', department: 'IT', title: 'Systems Administrator', memberOf: ['IT-Staff', 'VPN-Users', 'All-Staff'], mail: 'shimi@corp.local', manager: 'CN=Dana Levi,OU=IT,OU=Staff,DC=corp,DC=local' }),
    mkUser({ sam: 'dana.levi', name: 'dana.levi', display: 'Dana Levi', ou: 'OU=IT,OU=Staff,DC=corp,DC=local', department: 'IT', title: 'IT Manager', memberOf: ['IT-Staff', 'IT-Admins', 'All-Staff'], mail: 'dana.levi@corp.local' }),
    mkUser({ sam: 'yossi.cohen', name: 'yossi.cohen', display: 'Yossi Cohen', ou: 'OU=Finance,OU=Staff,DC=corp,DC=local', department: 'Finance', title: 'Accountant', memberOf: ['Finance-Users', 'All-Staff'], mail: 'yossi.cohen@corp.local', locked: true, badPwdCount: 9, lastLogon: hoursAgo(2) }),
    mkUser({ sam: 'noa.mizrahi', name: 'noa.mizrahi', display: 'Noa Mizrahi', ou: 'OU=Finance,OU=Staff,DC=corp,DC=local', department: 'Finance', title: 'CFO', memberOf: ['Finance-Users', 'Finance-Managers', 'All-Staff', 'VPN-Users'], mail: 'noa.mizrahi@corp.local' }),
    mkUser({ sam: 'avi.friedman', name: 'avi.friedman', display: 'Avi Friedman', ou: 'OU=Sales,OU=Staff,DC=corp,DC=local', department: 'Sales', title: 'Sales Rep', memberOf: ['Sales-Users', 'All-Staff'], mail: 'avi.friedman@corp.local', lastLogon: daysAgo(140), pwdLastSet: daysAgo(200) }),
    mkUser({ sam: 'maya.bar', name: 'maya.bar', display: 'Maya Bar', ou: 'OU=Sales,OU=Staff,DC=corp,DC=local', department: 'Sales', title: 'Sales Manager', memberOf: ['Sales-Users', 'Sales-Managers', 'All-Staff'], mail: 'maya.bar@corp.local' }),
    mkUser({ sam: 'tom.gold', name: 'tom.gold', display: 'Tom Gold', ou: 'OU=Sales,OU=Staff,DC=corp,DC=local', department: 'Sales', title: 'Sales Rep', memberOf: ['Sales-Users', 'All-Staff'], mail: 'tom.gold@corp.local', enabled: false, ou2: 'disabled', lastLogon: daysAgo(210) }),
    mkUser({ sam: 'rivka.stern', name: 'rivka.stern', display: 'Rivka Stern', ou: 'OU=Staff,DC=corp,DC=local', department: 'HR', title: 'HR Lead', memberOf: ['HR-Users', 'All-Staff'], mail: 'rivka.stern@corp.local' }),
    mkUser({ sam: 'eli.katz', name: 'eli.katz', display: 'Eli Katz', ou: 'OU=IT,OU=Staff,DC=corp,DC=local', department: 'IT', title: 'Helpdesk', memberOf: ['IT-Staff', 'Helpdesk', 'All-Staff'], mail: 'eli.katz@corp.local', lastLogon: minsAgo(30) }),
    mkUser({ sam: 'guest.wifi', name: 'guest.wifi', display: 'Guest WiFi', ou: 'OU=Staff,DC=corp,DC=local', department: '', memberOf: [], enabled: false, lastLogon: null, pwdLastSet: daysAgo(400) }),
    mkUser({ sam: 'svc-sql', name: 'svc-sql', display: 'SQL Service Account', ou: 'OU=Service Accounts,DC=corp,DC=local', department: 'IT', title: 'Service Account', memberOf: ['Service-Accounts'], pwdNeverExpires: true, pwdLastSet: daysAgo(380), spn: ['MSSQLSvc/sql01.corp.local:1433'], enc: 'RC4', description: 'SQL Server service account' }),
    mkUser({ sam: 'svc-backup', name: 'svc-backup', display: 'Backup Service', ou: 'OU=Service Accounts,DC=corp,DC=local', department: 'IT', title: 'Service Account', memberOf: ['Service-Accounts', 'Backup Operators'], pwdNeverExpires: true, pwdLastSet: daysAgo(300), description: 'Veeam backup service account' }),
    mkUser({ sam: 'svc-web', name: 'svc-web', display: 'Web App Pool', ou: 'OU=Service Accounts,DC=corp,DC=local', department: 'IT', title: 'Service Account', memberOf: ['Service-Accounts'], pwdNeverExpires: true, pwdLastSet: daysAgo(250), spn: ['HTTP/intranet.corp.local'], description: 'IIS intranet app pool identity' }),
  ];
  // add some bulk staff who never logged on / stale
  ['dan.peretz', 'gili.shani', 'omer.tal', 'lior.ben', 'shira.aviv'].forEach((s, i) => U.push(mkUser({ sam: s, name: s, display: s.split('.').map(x => x[0].toUpperCase() + x.slice(1)).join(' '), ou: 'OU=Sales,OU=Staff,DC=corp,DC=local', department: 'Sales', title: 'Sales Rep', memberOf: ['Sales-Users', 'All-Staff'], mail: s + '@corp.local', lastLogon: i < 2 ? null : daysAgo(120 + i * 15), pwdLastSet: daysAgo(150), created: daysAgo(100 + i * 10) })));
  U.forEach(u => { u.dn = (u.ou.startsWith('CN=') ? u.ou + ',DC=corp,DC=local' : 'CN=' + u.display + ',' + u.ou); u.upn = u.sam + '@corp.local'; u.sid = 'S-1-5-21-1835013981-4079726815-2550300455-' + (1100 + U.indexOf(u)); u.guid = fakeGuid(u.sam); });
  env.users = U;

  const mkComp = (o) => Object.assign({ kind: 'computer', enabled: true, os: 'Windows 10 Enterprise', osVer: '10.0 (19045)', lastLogon: daysAgo(1), pwdLastSet: daysAgo(20), memberOf: [], dns: null, ip: null, created: daysAgo(300), description: '' }, o);
  const C = [
    mkComp({ sam: 'DC01$', name: 'DC01', ou: 'OU=Domain Controllers,DC=corp,DC=local', os: 'Windows Server 2022 Standard', osVer: '10.0 (20348)', ip: '192.168.10.10', dns: 'DC01.corp.local', memberOf: ['Domain Controllers'], description: 'Primary DC - TLV' }),
    mkComp({ sam: 'DC02$', name: 'DC02', ou: 'OU=Domain Controllers,DC=corp,DC=local', os: 'Windows Server 2022 Standard', osVer: '10.0 (20348)', ip: '192.168.20.10', dns: 'DC02.corp.local', memberOf: ['Domain Controllers'], description: 'Secondary DC - JLM' }),
    mkComp({ sam: 'FS01$', name: 'FS01', ou: 'OU=Servers,DC=corp,DC=local', os: 'Windows Server 2022 Standard', osVer: '10.0 (20348)', ip: '192.168.10.20', dns: 'FS01.corp.local', description: 'File server' }),
    mkComp({ sam: 'SQL01$', name: 'SQL01', ou: 'OU=Servers,DC=corp,DC=local', os: 'Windows Server 2019 Standard', osVer: '10.0 (17763)', ip: '192.168.10.21', dns: 'SQL01.corp.local', description: 'SQL Server' }),
    mkComp({ sam: 'MBX2$', name: 'MBX2', ou: 'OU=Servers,DC=corp,DC=local', os: 'Windows Server 2019 Standard', osVer: '10.0 (17763)', ip: '192.168.10.31', dns: 'MBX2.corp.local', description: 'Exchange 2019 mailbox (DAG)' }),
    mkComp({ sam: 'MBX3$', name: 'MBX3', ou: 'OU=Servers,DC=corp,DC=local', os: 'Windows Server 2019 Standard', osVer: '10.0 (17763)', ip: '192.168.10.32', dns: 'MBX3.corp.local', description: 'Exchange 2019 mailbox (DAG)' }),
  ];
  ['WS-FIN-01', 'WS-FIN-02', 'WS-SALES-01', 'WS-SALES-02', 'WS-IT-01', 'LT-SALES-07'].forEach((n, i) => C.push(mkComp({ sam: n + '$', name: n, ou: 'OU=Workstations,DC=corp,DC=local', ip: '192.168.30.' + (50 + i), dns: n + '.corp.local', lastLogon: i === 5 ? daysAgo(95) : daysAgo(1), osVer: i % 2 ? '10.0 (19045)' : '10.0 (22631)', os: i % 2 ? 'Windows 10 Enterprise' : 'Windows 11 Enterprise' })));
  C.forEach(c => { c.dn = 'CN=' + c.name + ',' + c.ou; c.sid = 'S-1-5-21-1835013981-4079726815-2550300455-' + (1200 + C.indexOf(c)); c.upn = null; c.guid = fakeGuid(c.name); });
  env.computers = C;

  const mkGroup = (o) => Object.assign({ kind: 'group', scope: 'Global', category: 'Security', members: [], memberOf: [], description: '', ou: 'OU=Groups,DC=corp,DC=local' }, o);
  const G2 = [
    mkGroup({ sam: 'Domain Admins', name: 'Domain Admins', ou: 'CN=Users', scope: 'Global', members: ['Administrator', 'shimi.admin', 'dana.levi'], description: 'Designated administrators of the domain' }),
    mkGroup({ sam: 'Enterprise Admins', name: 'Enterprise Admins', ou: 'CN=Users', scope: 'Universal', members: ['Administrator'], description: 'Designated administrators of the enterprise' }),
    mkGroup({ sam: 'Schema Admins', name: 'Schema Admins', ou: 'CN=Users', scope: 'Universal', members: ['Administrator'] }),
    mkGroup({ sam: 'Administrators', name: 'Administrators', ou: 'CN=Builtin', scope: 'DomainLocal', members: ['Administrator', 'Domain Admins', 'Enterprise Admins'], description: 'Administrators have complete and unrestricted access' }),
    mkGroup({ sam: 'Backup Operators', name: 'Backup Operators', ou: 'CN=Builtin', scope: 'DomainLocal', members: ['svc-backup'] }),
    mkGroup({ sam: 'Group Policy Creator Owners', name: 'Group Policy Creator Owners', ou: 'CN=Users', members: ['Administrator'] }),
    mkGroup({ sam: 'IT-Admins', name: 'IT-Admins', members: ['shimi.admin', 'dana.levi'], description: 'IT administrative staff', ou: 'OU=Groups,DC=corp,DC=local' }),
    mkGroup({ sam: 'IT-Staff', name: 'IT-Staff', members: ['shimi', 'dana.levi', 'eli.katz'], description: 'All IT department' }),
    mkGroup({ sam: 'Helpdesk', name: 'Helpdesk', members: ['eli.katz'], description: 'Delegated password reset on Staff OU' }),
    mkGroup({ sam: 'Finance-Users', name: 'Finance-Users', members: ['yossi.cohen', 'noa.mizrahi'], description: 'Finance department' }),
    mkGroup({ sam: 'Finance-Managers', name: 'Finance-Managers', members: ['noa.mizrahi'] }),
    mkGroup({ sam: 'Sales-Users', name: 'Sales-Users', members: ['avi.friedman', 'maya.bar', 'tom.gold', 'dan.peretz', 'gili.shani', 'omer.tal', 'lior.ben', 'shira.aviv'] }),
    mkGroup({ sam: 'Sales-Managers', name: 'Sales-Managers', members: ['maya.bar'] }),
    mkGroup({ sam: 'HR-Users', name: 'HR-Users', members: ['rivka.stern'] }),
    mkGroup({ sam: 'All-Staff', name: 'All-Staff', scope: 'Global', members: ['shimi', 'dana.levi', 'eli.katz', 'yossi.cohen', 'noa.mizrahi', 'avi.friedman', 'maya.bar', 'rivka.stern'], description: 'Distribution of all employees' }),
    mkGroup({ sam: 'VPN-Users', name: 'VPN-Users', members: ['shimi', 'noa.mizrahi'], description: 'Allowed remote access via NPS' }),
    mkGroup({ sam: 'Service-Accounts', name: 'Service-Accounts', ou: 'OU=Service Accounts,DC=corp,DC=local', members: ['svc-sql', 'svc-backup', 'svc-web'] }),
    mkGroup({ sam: 'FS-Finance-RW', name: 'FS-Finance-RW', scope: 'DomainLocal', members: ['Finance-Users'], description: 'Modify on \\\\FS01\\Finance' }),
    mkGroup({ sam: 'FS-Finance-RO', name: 'FS-Finance-RO', scope: 'DomainLocal', members: ['noa.mizrahi'], description: 'Read on \\\\FS01\\Finance' }),
    mkGroup({ sam: 'Protected Users', name: 'Protected Users', ou: 'CN=Users', scope: 'Global', members: [], description: 'Members are afforded additional protections against credential theft' }),
  ];
  G2.forEach(g => { g.dn = (g.ou.startsWith('CN=') ? 'CN=' + g.name + ',' + g.ou + ',DC=corp,DC=local' : 'CN=' + g.name + ',' + g.ou); g.sid = 'S-1-5-21-1835013981-4079726815-2550300455-' + (512 + G2.indexOf(g)); g.guid = fakeGuid(g.name); });
  env.groups = G2;

  // DNS
  env.dns = {
    'corp.local': { type: 'Primary', adInt: true, dynamic: 'Secure', scope: 'Domain', records: [
      rec('@', 'SOA', 'dc01.corp.local. hostmaster.corp.local.', 3600), rec('@', 'NS', 'dc01.corp.local.', 3600), rec('@', 'NS', 'dc02.corp.local.', 3600),
      rec('@', 'A', '192.168.10.10', 600), rec('@', 'A', '192.168.20.10', 600),
      rec('dc01', 'A', '192.168.10.10', 3600), rec('dc02', 'A', '192.168.20.10', 3600),
      rec('fs01', 'A', '192.168.10.20', 3600), rec('sql01', 'A', '192.168.10.21', 3600),
      rec('mbx2', 'A', '192.168.10.31', 3600), rec('mbx3', 'A', '192.168.10.32', 3600),
      rec('mail', 'A', '192.168.10.30', 3600), rec('intranet', 'A', '192.168.10.20', 3600),
      rec('autodiscover', 'CNAME', 'mail.corp.local.', 3600), rec('www', 'CNAME', 'intranet.corp.local.', 3600),
      rec('@', 'MX', 'mail.corp.local.', 3600, { pref: 10 }),
      rec('_ldap._tcp.dc._msdcs', 'SRV', 'dc01.corp.local.', 600, { port: 389, pri: 0, wt: 100 }),
      rec('_ldap._tcp.dc._msdcs', 'SRV', 'dc02.corp.local.', 600, { port: 389, pri: 0, wt: 100 }),
      rec('_kerberos._tcp.dc._msdcs', 'SRV', 'dc01.corp.local.', 600, { port: 88, pri: 0, wt: 100 }),
      rec('_gc._tcp', 'SRV', 'dc01.corp.local.', 600, { port: 3268, pri: 0, wt: 100 }),
    ] },
    '10.168.192.in-addr.arpa': { type: 'Primary', adInt: true, reverse: true, scope: 'Domain', records: [
      rec('10', 'PTR', 'dc01.corp.local.', 3600), rec('20', 'PTR', 'fs01.corp.local.', 3600), rec('21', 'PTR', 'sql01.corp.local.', 3600),
    ] },
  };
  env.forwarders = ['1.1.1.1', '9.9.9.9'];

  // DHCP
  env.dhcp = { authorized: true, server: 'DC01.corp.local', serverIp: '192.168.10.10', scopes: [
    { id: '192.168.30.0', name: 'LAN-Workstations', start: '192.168.30.50', end: '192.168.30.250', mask: '255.255.255.0', state: 'Active', lease: 691200, total: 201, inUse: 143, options: { '3': '192.168.30.1', '6': '192.168.10.10,192.168.20.10', '15': 'corp.local' }, reservations: [{ ip: '192.168.30.240', mac: '00-15-5D-01-02-03', name: 'Printer-3F' }] },
    { id: '192.168.40.0', name: 'Guest-WiFi', start: '192.168.40.10', end: '192.168.40.60', mask: '255.255.255.0', state: 'Active', lease: 14400, total: 51, inUse: 49, options: { '3': '192.168.40.1', '6': '1.1.1.1', '15': 'guest.local' }, reservations: [] },
    { id: '192.168.50.0', name: 'VoIP', start: '192.168.50.20', end: '192.168.50.200', mask: '255.255.255.0', state: 'Active', lease: 691200, total: 181, inUse: 72, options: { '3': '192.168.50.1', '6': '192.168.10.10', '66': '192.168.10.25' }, reservations: [] },
  ], failover: null };

  // Services on DC01
  env.services = { DC01: svcSet([
    ['ADWS', 'Active Directory Web Services', 'Running', 'Automatic'], ['DNS', 'DNS Server', 'Running', 'Automatic'],
    ['DHCPServer', 'DHCP Server', 'Running', 'Automatic'], ['Netlogon', 'Netlogon', 'Running', 'Automatic'],
    ['NTDS', 'Active Directory Domain Services', 'Running', 'Automatic'], ['kdc', 'Kerberos Key Distribution Center', 'Running', 'Automatic'],
    ['W32Time', 'Windows Time', 'Running', 'Automatic'], ['DFSR', 'DFS Replication', 'Running', 'Automatic'],
    ['Dnscache', 'DNS Client', 'Running', 'Automatic'], ['LanmanServer', 'Server', 'Running', 'Automatic'],
    ['LanmanWorkstation', 'Workstation', 'Running', 'Automatic'], ['Spooler', 'Print Spooler', 'Stopped', 'Disabled'],
    ['wuauserv', 'Windows Update', 'Stopped', 'Manual'], ['WinRM', 'Windows Remote Management (WS-Management)', 'Running', 'Automatic'],
    ['EventLog', 'Windows Event Log', 'Running', 'Automatic'], ['Schedule', 'Task Scheduler', 'Running', 'Automatic'],
    ['BITS', 'Background Intelligent Transfer Service', 'Running', 'Automatic (Delayed Start)'], ['gpsvc', 'Group Policy Client', 'Running', 'Automatic'],
    ['NlaSvc', 'Network Location Awareness', 'Running', 'Automatic'], ['LSM', 'Local Session Manager', 'Running', 'Automatic'],
    ['CertSvc', 'Active Directory Certificate Services', 'Running', 'Automatic'], ['IAS', 'Network Policy Server', 'Running', 'Automatic'],
  ]) };
  env.services.DC02 = svcSet([['DNS', 'DNS Server', 'Running', 'Automatic'], ['NTDS', 'Active Directory Domain Services', 'Running', 'Automatic'], ['Netlogon', 'Netlogon', 'Running', 'Automatic'], ['W32Time', 'Windows Time', 'Running', 'Automatic'], ['DFSR', 'DFS Replication', 'Running', 'Automatic'], ['WinRM', 'Windows Remote Management (WS-Management)', 'Running', 'Automatic'], ['Spooler', 'Print Spooler', 'Running', 'Automatic']]);

  // GPOs
  env.gpos = [
    gpo('Default Domain Policy', '31B2F340-016D-11D2-945F-00C04FB984F9', 'corp.local', { pwdLen: 7, lockout: 0 }),
    gpo('Default Domain Controllers Policy', '6AC1786C-016F-11D2-945F-00C04FB984F9', 'OU=Domain Controllers,DC=corp,DC=local'),
    gpo('Baseline - Password Policy', fakeGuid('pw'), 'corp.local', { pwdLen: 14, lockout: 10 }),
    gpo('IT - Admin Workstations', fakeGuid('itadmin'), 'OU=IT,OU=Staff,DC=corp,DC=local'),
    gpo('Finance - Drive Mapping', fakeGuid('findrv'), 'OU=Finance,OU=Staff,DC=corp,DC=local'),
    gpo('Security - LAPS', fakeGuid('laps'), 'OU=Workstations,DC=corp,DC=local'),
    gpo('Security - Audit Policy', fakeGuid('audit'), 'corp.local'),
    gpo('Disable Removable Storage', fakeGuid('usb'), 'OU=Staff,DC=corp,DC=local', null, false),
  ];

  // Filesystem (used by Get-Content / scripts / Export-Csv etc.)
  env.fs = {
    'C:\\': { dir: true }, 'C:\\Temp': { dir: true }, 'C:\\Scripts': { dir: true }, 'C:\\Users': { dir: true }, 'C:\\Users\\Administrator': { dir: true }, 'C:\\Users\\Administrator\\Documents': { dir: true }, 'C:\\Windows': { dir: true }, 'C:\\Windows\\System32': { dir: true },
    'C:\\Scripts\\Get-DiskReport.ps1': { content: scriptDisk() },
    'C:\\Scripts\\Disable-StaleUsers.ps1': { content: scriptStale() },
    'C:\\Scripts\\mystery.ps1': { content: scriptMystery() },
    'C:\\Temp\\servers.txt': { content: 'DC01\nDC02\nFS01\nSQL01\n' },
    'C:\\Temp\\new-users.csv': { content: 'Name,SamAccountName,Department,Title\nRon Azoulay,ron.azoulay,Sales,Sales Rep\nTal Vardi,tal.vardi,Finance,Analyst\n' },
  };

  seedEvents(env);
  env.replication = [
    { from: 'DC02', to: 'DC01', partition: 'DC=corp,DC=local', last: minsAgo(18), result: 0, fails: 0 },
    { from: 'DC01', to: 'DC02', partition: 'DC=corp,DC=local', last: minsAgo(22), result: 0, fails: 0 },
    { from: 'DC02', to: 'DC01', partition: 'CN=Configuration,DC=corp,DC=local', last: minsAgo(40), result: 0, fails: 0 },
  ];
  env.fsmo = { SchemaMaster: 'DC01.corp.local', DomainNamingMaster: 'DC01.corp.local', PDCEmulator: 'DC01.corp.local', RIDMaster: 'DC01.corp.local', InfrastructureMaster: 'DC01.corp.local' };
  env.recycleBin = true;
  env.dcs = [
    { name: 'DC01', site: 'TLV', ip: '192.168.10.10', gc: true, os: 'Windows Server 2022 Standard' },
    { name: 'DC02', site: 'JLM', ip: '192.168.20.10', gc: true, os: 'Windows Server 2022 Standard' },
  ];
  return env;
}

function rec(name, type, data, ttl, extra) { return Object.assign({ name, type, data, ttl: ttl || 3600, ts: null }, extra || {}); }
function svcSet(arr) { const o = {}; arr.forEach(([n, d, s, st]) => o[PSX.lc(n)] = { Name: n, DisplayName: d, Status: s, StartType: st }); return o; }
function gpo(name, id, link, settings, enabled) { return { name, id: '{' + id + '}', links: [link], settings: settings || null, enabled: enabled !== false, created: daysAgo(200), modified: daysAgo(30), wmi: null, status: 'AllSettingsEnabled' }; }
function fakeGuid(seed) { let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0; const r = () => { h = (h * 1103515245 + 12345) >>> 0; return (h >>> 8).toString(16).padStart(4, '0').slice(0, 4); }; return `${r()}${r()}-${r()}-4${r().slice(1)}-a${r().slice(1)}-${r()}${r()}${r()}`; }

function seedEvents(env) {
  const E = env.events;
  const add = (log, id, lvl, src, time, msg, data) => E.push({ log, id, level: lvl, source: src, time, message: msg, machine: 'DC01', data: data || {} });
  // Security: failed logons for yossi (lockout), a 4740 lockout, admin logon, group change
  for (let i = 0; i < 9; i++) add('Security', 4625, 'Information', 'Microsoft-Windows-Security-Auditing', minsAgo(130 - i * 2), `An account failed to log on.\n\nAccount For Which Logon Failed:\n\tAccount Name:\t\tyossi.cohen\n\tAccount Domain:\t\tCORP\nFailure Information:\n\tStatus:\t\t\t0xC000006A\n\tSub Status:\t\t0xC000006A\nNetwork Information:\n\tWorkstation Name:\tWS-FIN-02\n\tSource Network Address:\t192.168.30.51`, { account: 'yossi.cohen', status: 'Bad password', ws: 'WS-FIN-02' });
  add('Security', 4740, 'Information', 'Microsoft-Windows-Security-Auditing', minsAgo(112), `A user account was locked out.\n\nAccount That Was Locked Out:\n\tAccount Name:\tyossi.cohen\nCaller Computer Name:\tWS-FIN-02`, { account: 'yossi.cohen', caller: 'WS-FIN-02' });
  add('Security', 4624, 'Information', 'Microsoft-Windows-Security-Auditing', minsAgo(45), `An account was successfully logged on.\n\tAccount Name:\tshimi.admin\n\tLogon Type:\t10\n\tSource Network Address:\t192.168.30.54`, { account: 'shimi.admin', logonType: 10 });
  add('Security', 4728, 'Information', 'Microsoft-Windows-Security-Auditing', minsAgo(300), `A member was added to a security-enabled global group.\n\tMember:\tCN=eli.katz,OU=IT,OU=Staff,DC=corp,DC=local\n\tGroup Name:\tHelpdesk\n\tSubject Account:\tshimi.admin`, { group: 'Helpdesk', member: 'eli.katz' });
  add('Security', 4768, 'Information', 'Microsoft-Windows-Security-Auditing', minsAgo(50), `A Kerberos authentication ticket (TGT) was requested.\n\tAccount Name:\tshimi\n\tTicket Encryption Type:\t0x12`, { account: 'shimi', enc: 'AES256' });
  add('Security', 4769, 'Information', 'Microsoft-Windows-Security-Auditing', minsAgo(20), `A Kerberos service ticket was requested.\n\tAccount Name:\tmaya.bar@CORP.LOCAL\n\tService Name:\tMSSQLSvc\n\tTicket Encryption Type:\t0x17`, { account: 'maya.bar', service: 'MSSQLSvc', enc: 'RC4' });
  // System: time sync, DFSR, NTDS healthy, netlogon, a warning for DNS
  add('System', 35, 'Information', 'Microsoft-Windows-Time-Service', hoursAgo(5), 'The time service is now synchronizing the system time with the time source ntp1.corp.local.', {});
  add('System', 1394, 'Information', 'Microsoft-Windows-ActiveDirectory_DomainService', hoursAgo(12), 'All problems preventing updates to the Active Directory Domain Services database have been cleared.', {});
  add('System', 5774, 'Warning', 'Microsoft-Windows-DNS-Client', hoursAgo(3), 'The dynamic registration of the DNS record for DC02 failed on one DNS server.', {});
  add('System', 5137, 'Information', 'Microsoft-Windows-DFSR', hoursAgo(8), 'The DFS Replication service successfully processed SYSVOL replication.', {});
  // Directory Service
  add('Directory Service', 1644, 'Information', 'NTDS General', hoursAgo(1), 'Internal event: an expensive LDAP search completed.', {});
  // Application: Exchange, CertSvc
  add('Application', 1, 'Information', 'MSExchange ADAccess', hoursAgo(2), 'Process STORE.EXE: Exchange Active Directory Provider connected to DC01.corp.local.', {});
  add('Application', 4868, 'Warning', 'Microsoft-Windows-CertificationAuthority', daysAgo(12), 'The CRL for CORP-Issuing-CA will expire in 5 days.', {});
  E.sort((a, b) => b.time - a.time);
}
function scriptDisk() { return `# Get-DiskReport.ps1 — דוח ניצול דיסקים בכל השרתים\nparam([string[]]$ComputerName = @('DC01','DC02','FS01','SQL01'))\n\nforeach ($c in $ComputerName) {\n    Get-CimInstance Win32_LogicalDisk -ComputerName $c -Filter "DriveType=3" |\n        Select-Object @{n='Server';e={$c}}, DeviceID,\n            @{n='FreeGB';e={[math]::Round($_.FreeSpace/1GB,1)}},\n            @{n='SizeGB';e={[math]::Round($_.Size/1GB,1)}},\n            @{n='Free%';e={[math]::Round($_.FreeSpace/$_.Size*100,0)}}\n}\n`; }
function scriptStale() { return `# Disable-StaleUsers.ps1 — משבית משתמשים שלא התחברו 90 יום\n[CmdletBinding(SupportsShouldProcess=$true)]\nparam([int]$Days = 90, [string]$TargetOU = 'OU=Staff,DC=corp,DC=local')\n\n$cutoff = (Get-Date).AddDays(-$Days)\n$stale = Get-ADUser -Filter 'Enabled -eq $true' -SearchBase $TargetOU -Properties LastLogonDate |\n    Where-Object { $_.LastLogonDate -and $_.LastLogonDate -lt $cutoff }\n\nforeach ($u in $stale) {\n    Write-Verbose "Disabling $($u.SamAccountName) (last logon: $($u.LastLogonDate))"\n    Disable-ADAccount -Identity $u.SamAccountName\n    Move-ADObject -Identity $u.DistinguishedName -TargetPath 'OU=Disabled,DC=corp,DC=local'\n}\n"$($stale.Count) accounts processed"\n`; }
function scriptMystery() { return `# mystery.ps1\nparam([string]$Path = 'C:\\')\nGet-ChildItem $Path -Recurse -ErrorAction SilentlyContinue |\n    Where-Object { -not $_.PSIsContainer -and $_.Length -gt 100MB } |\n    Sort-Object Length -Descending |\n    Select-Object -First 10 FullName, @{n='MB';e={[math]::Round($_.Length/1MB,0)}}\n`; }

PSX.buildEnv = buildEnv;
})(typeof window !== 'undefined' ? window : globalThis);
