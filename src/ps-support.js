/* ps-support.js: virtual filesystem, native commands (ipconfig, dcdiag, ...),
   Get-Help content, and "did you mean" suggestions for the training console. */
(function (G) {
'use strict';
const PSX = G.PSX;
const { toStr, toArr, lc } = PSX;

/* ================= virtual filesystem ================= */
PSX.fs = {
  resolve(I, path) {
    let p = toStr(path).replace(/\//g, '\\').replace(/"/g, '');
    if (/^[a-z]:\\/i.test(p)) { }
    else if (p === '~' || p.startsWith('~\\')) p = 'C:\\Users\\Administrator' + p.slice(1);
    else if (p.startsWith('.\\')) p = I.cwd + '\\' + p.slice(2);
    else if (p === '.') p = I.cwd;
    else if (p === '..') p = I.cwd.split('\\').slice(0, -1).join('\\') || 'C:\\';
    else if (!/^[a-z]:\\/i.test(p) && !p.startsWith('\\\\')) p = I.cwd + '\\' + p;
    p = p.replace(/\\+/g, '\\').replace(/\\$/, '') || 'C:\\';
    return p;
  },
  key(env, p) { return Object.keys(env.fs).find(k => lc(k) === lc(p)); },
  /* a path with * or ? in its last part matches the files next to it */
  glob(I, path) {
    const p = this.resolve(I, path); const name = p.split('\\').pop();
    if (!/[*?]/.test(name)) return [p];
    const dir = p.split('\\').slice(0, -1).join('\\'); const re = new RegExp('^' + name.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
    return Object.keys(I.env.fs).filter(k => !I.env.fs[k].dir && lc(k.split('\\').slice(0, -1).join('\\')) === lc(dir) && re.test(k.split('\\').pop())).sort();
  },
  exists(env, p) { if (/^[a-z]:\\?$/i.test(p)) return true; return !!this.key(env, p); },
  isFile(env, p) { const k = this.key(env, p); return !!k && !env.fs[k].dir; },
  isDir(env, p) { if (/^[a-z]:\\?$/i.test(p)) return true; const k = this.key(env, p); return !!k && !!env.fs[k].dir; },
  readText(env, p) { const k = this.key(env, p); if (!k || env.fs[k].dir) return null; return env.fs[k].content || ''; },
  writeText(I, path, text, append, enc) { const p = this.resolve(I, path); const env = I.env; const k = this.key(env, p) || p; if (append && env.fs[k] && !env.fs[k].dir) env.fs[k].content = (env.fs[k].content || '') + text; else env.fs[k] = { content: text, mtime: new Date() }; I.lastWrite = { path: p, content: env.fs[k].content }; return p; },
  list(env, base, recurse) {
    const out = []; const b = base.replace(/\\$/, '');
    for (const k of Object.keys(env.fs)) {
      if (lc(k) === lc(b)) continue;
      const parent = k.split('\\').slice(0, -1).join('\\');
      if (recurse ? lc(k).startsWith(lc(b) + '\\') : lc(parent) === lc(b)) out.push(Object.assign({ name: k.split('\\').pop(), path: k }, env.fs[k]));
    }
    out.sort((a, b2) => (a.dir === b2.dir ? 0 : a.dir ? -1 : 1) || (a.name.toLowerCase() < b2.name.toLowerCase() ? -1 : 1));
    return out;
  },
};

/* ================= native commands ================= */
const NATIVE = PSX.NATIVE = {};
function nat(name, run) { NATIVE[name] = { run }; }
function lines(ctx, arr) { return arr; }

nat('ipconfig', ({ args, machine, env }) => {
  const all = args.some(a => /\/all/i.test(a));
  if (args.some(a => /\/flushdns/i.test(a))) return ['', 'Windows IP Configuration', '', 'Successfully flushed the DNS Resolver Cache.'];
  if (args.some(a => /\/registerdns/i.test(a))) return ['', 'Windows IP Configuration', '', 'Registration of the DNS resource records for all adapters of this computer has been initiated. Any errors will be reported in the Event Viewer in 15 minutes.'];
  if (args.some(a => /\/release/i.test(a))) return ['', 'Windows IP Configuration', '', 'No operation can be performed on Ethernet0 while it has its media disconnected.'];
  const ip = ipOf(env, machine); const gw = ip.split('.').slice(0, 3).join('.') + '.1';
  const out = ['', 'Windows IP Configuration', '', 'Ethernet adapter Ethernet0:', '', '   Connection-specific DNS Suffix  . : corp.local'];
  if (all) out.push('   Description . . . . . . . . . . . : Microsoft Hyper-V Network Adapter', '   Physical Address. . . . . . . . . : 00-15-5D-01-0A-' + (10 + machine.length).toString(16).padStart(2, '0'), '   DHCP Enabled. . . . . . . . . . . : No', '   IPv4 Address. . . . . . . . . . . : ' + ip + '(Preferred)');
  else out.push('   IPv4 Address. . . . . . . . . . . : ' + ip);
  out.push('   Subnet Mask . . . . . . . . . . . : 255.255.255.0', '   Default Gateway . . . . . . . . . : ' + gw);
  if (all) out.push('   DNS Servers . . . . . . . . . . . : ' + (lc(machine) === 'dc01' ? '192.168.20.10\n                                       127.0.0.1' : '192.168.10.10'), '   NetBIOS over Tcpip. . . . . . . . : Enabled');
  out.push('');
  return out;
});
function ipOf(env, m) { const c = (env.computers || []).find(x => lc(x.name) === lc(m)); if (c && c.ip) return c.ip; const d = (env.dcs || []).find(x => lc(x.name) === lc(m)); return d ? d.ip : '192.168.10.10'; }

nat('hostname', ({ machine }) => [machine]);
nat('whoami', ({ args }) => args.some(a => /\/groups/i.test(a)) ? ['', 'GROUP INFORMATION', '-----------------', '', 'Group Name                                 Type', 'CORP\\Domain Admins                         Group', 'CORP\\Domain Users                          Group', 'BUILTIN\\Administrators                      Alias'] : ['corp\\administrator']);
nat('cls', ({ I }) => { I.display.push({ k: 'clear' }); return []; });
nat('clear', ({ I }) => { I.display.push({ k: 'clear' }); return []; });
nat('echo', ({ args }) => [args.join(' ')]);
nat('nltest', ({ args, env }) => {
  const dsg = args.find(a => /\/dsgetdc:/i.test(a));
  if (dsg) { return ['', '           DC: \\\\DC01.corp.local', '      Address: \\\\192.168.10.10', '     Dom Guid: 8a7f...', '     Dom Name: corp.local', '  Forest Name: corp.local', 'Dc Site Name: TLV', 'Our Site Name: TLV', '        Flags: PDC GC DS LDAP KDC TIMESERV WRITABLE DNS_DC DNS_DOMAIN DNS_FOREST CLOSE_SITE FULL_SECRET WS 0x4000', 'The command completed successfully']; }
  if (args.some(a => /\/sc_query/i.test(a))) return ['Flags: 30 HAS_IP  IS_RUNNING', 'Trusted DC Name \\\\DC01.corp.local', 'Trusted DC Connection Status Status = 0 0x0 NERR_Success', 'The command completed successfully'];
  if (args.some(a => /\/dclist/i.test(a))) return ['Get list of DCs in domain \'corp\' from \'\\\\DC01\'.', '    DC01.corp.local [PDC]  [DS] Site: TLV', '    DC02.corp.local        [DS] Site: JLM', 'The command completed successfully'];
  return ['Usage: nltest [/dsgetdc:<domain>] [/sc_query:<domain>] [/dclist:<domain>]'];
});
nat('netdom', ({ args, env }) => {
  if (args.some(a => /query/i.test(a)) && args.some(a => /fsmo/i.test(a))) { const f = env.fsmo; return ['Schema master               ' + f.SchemaMaster, 'Domain naming master        ' + f.DomainNamingMaster, 'PDC                         ' + f.PDCEmulator, 'RID pool manager            ' + f.RIDMaster, 'Infrastructure master       ' + f.InfrastructureMaster, 'The command completed successfully.']; }
  return ['The command completed successfully.'];
});
nat('dcdiag', ({ args, env, I }) => {
  const full = args.some(a => /\/v/i.test(a));
  const tests = [['Connectivity', true], ['Advertising', true], ['FrsEvent', true], ['DFSREvent', true], ['SysVolCheck', true], ['KccEvent', true], ['KnowsOfRoleHolders', true], ['MachineAccount', true], ['NCSecDesc', true], ['NetLogons', true], ['ObjectsReplicated', true], ['Replications', true], ['RidManager', true], ['Services', true], ['SystemLog', env.dcdiagSystemLog !== false], ['VerifyReferences', true], ['CheckSDRefDom', true], ['CrossRefValidation', true]];
  const out = ['', 'Directory Server Diagnosis', '', 'Performing initial setup:', '   Trying to find home server...', '   Home Server = DC01', '   * Identified AD Forest. ', '   Done gathering initial info.', ''];
  if (args.some(a => /\/q/i.test(a))) {
    const fails = tests.filter(t => !t[1]);
    if (!fails.length) return [];
    return fails.map(t => `         ......................... DC01 failed test ${t[0]}`);
  }
  out.push('Doing primary tests', '', '   Testing server: TLV\\DC01');
  for (const [t, ok] of tests) { out.push(`      Starting test: ${t}`); if (!ok) out.push(`         [DC01] A warning event occurred.`, `         ......................... DC01 failed test ${t}`); else out.push(`         ......................... DC01 passed test ${t}`); }
  out.push('', '   Running partition tests on : corp', '      Starting test: CheckSDRefDom', '         ......................... corp passed test CheckSDRefDom', '', '   Running enterprise tests on : corp.local', '      Starting test: LocatorCheck', '         ......................... corp.local passed test LocatorCheck', '');
  return out;
});
nat('repadmin', ({ args, env }) => {
  if (args.some(a => /replsummary/i.test(a))) {
    const fails = env.replication.filter(r => r.fails > 0);
    return ['', 'Replication Summary Start Time: ' + PSX.fmtDateG(new Date()), '', 'Beginning data collection for replication summary, this may take awhile:', '  .....', '', 'Source DSA          largest delta    fails/total %%   error', '  DC01                       :18m    0 /   5    0  ', '  DC02                       :22m    ' + (fails.length ? '1' : '0') + ' /   5    ' + (fails.length ? '20' : '0') + '  ' + (fails.length ? '(1256) The remote system is not available.' : ''), '', 'Destination DSA     largest delta    fails/total %%   error', '  DC01                       :18m    0 /   5    0  ', '  DC02                       :22m    0 /   5    0  ', ''];
  }
  if (args.some(a => /showrepl/i.test(a))) {
    return ['', 'Repadmin: running command /showrepl against full DC localhost', '', 'TLV\\DC01', 'DSA Options: IS_GC', 'Site Options: (none)', 'DSA object GUID: 8a7f3c2e-...', '', 'CN=Configuration,DC=corp,DC=local', '    JLM\\DC02 via RPC', '        DSA object GUID: 2b4c...', '        Last attempt @ ' + PSX.fmtDateG(new Date()) + ' was successful.', '', 'DC=corp,DC=local', '    JLM\\DC02 via RPC', '        Last attempt @ ' + PSX.fmtDateG(new Date()) + ' was successful.', ''];
  }
  return ['Repadmin: valid commands include /replsummary, /showrepl, /syncall, /kcc, /queue'];
});
nat('gpupdate', ({ args }) => ['Updating policy...', '', 'Computer Policy update has completed successfully.', 'User Policy update has completed successfully.', '']);
nat('gpresult', ({ args }) => {
  if (args.some(a => /\/r/i.test(a))) return ['', 'Microsoft (R) Windows (R) Operating System Group Policy Result tool v2.0', '', 'RSOP data for CORP\\Administrator on DC01 : Logging Mode', '---------------------------------------------------------', '', 'COMPUTER SETTINGS', '    CN=DC01,OU=Domain Controllers,DC=corp,DC=local', '    Applied Group Policy Objects', '        Default Domain Controllers Policy', '        Default Domain Policy', '        Security - Audit Policy', '', 'USER SETTINGS', '    CN=Administrator,CN=Users,DC=corp,DC=local', '    Applied Group Policy Objects', '        Default Domain Policy', ''];
  return ['gpresult /r  — summary RSOP', 'gpresult /h report.html — full HTML report'];
});
nat('klist', ({ args }) => {
  if (args.some(a => /purge/i.test(a))) return ['', 'Current LogonId is 0:0x3e7', '\tDeleting all tickets:', '\tTicket(s) purged!'];
  return ['', 'Current LogonId is 0:0x3e7', '', 'Cached Tickets: (2)', '', '#0>\tClient: administrator @ CORP.LOCAL', '\tServer: krbtgt/CORP.LOCAL @ CORP.LOCAL', '\tKerbTicket Encryption Type: AES-256-CTS-HMAC-SHA1-96', '\tStart Time: ' + PSX.fmtDateG(new Date()), '', '#1>\tClient: administrator @ CORP.LOCAL', '\tServer: LDAP/DC01.corp.local @ CORP.LOCAL', '\tKerbTicket Encryption Type: AES-256-CTS-HMAC-SHA1-96'];
});
nat('nslookup', ({ args, env }) => {
  const q = args.find(a => !a.startsWith('-') && !/^\d+\.\d+\.\d+\.\d+$/.test(a) && a !== 'nslookup');
  const server = 'dc01.corp.local'; const sip = ipOf(env, 'DC01');
  if (!q) return ['Default Server:  ' + server, 'Address:  ' + sip, ''];
  const found = findDns(env, q);
  const head = ['Server:  ' + server, 'Address:  ' + sip, ''];
  if (!found) return head.concat(['*** ' + server + " can't find " + q + ': Non-existent domain']);
  return head.concat(['Name:    ' + found.name, 'Address:  ' + found.ip, '']);
});
function findDns(env, q) { q = lc(q.replace(/\.$/, '')); for (const [zn, z] of Object.entries(env.dns)) for (const r of z.records) { const fqdn = r.name === '@' ? zn : r.name + '.' + zn; if (lc(fqdn) === q && r.type === 'A') return { name: fqdn, ip: r.data }; } if (/\./.test(q) && !q.endsWith('corp.local')) return { name: q, ip: '203.0.113.' + (10 + q.length % 50) }; return null; }
nat('ping', ({ args, env }) => {
  const t = args.find(a => !a.startsWith('-')); if (!t) return ['Usage: ping [-n count] target_name'];
  const c = (env.computers || []).find(x => lc(x.name) === lc(t)) || (env.dcs || []).find(x => lc(x.name) === lc(t)); const ip = c ? (c.ip) : (/\./.test(t) ? ipOf(env, t) : null);
  if (!ip && !findDns(env, t)) return [`Ping request could not find host ${t}. Please check the name and try again.`];
  const addr = ip || (findDns(env, t) || {}).ip;
  const out = ['', `Pinging ${t} [${addr}] with 32 bytes of data:`];
  for (let i = 0; i < 4; i++) out.push(`Reply from ${addr}: bytes=32 time<1ms TTL=128`);
  out.push('', `Ping statistics for ${addr}:`, '    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss),', 'Approximate round trip times in milli-seconds:', '    Minimum = 0ms, Maximum = 1ms, Average = 0ms');
  return out;
});
nat('net', ({ args, env }) => {
  if (lc(args[0] || '') === 'user' && args[1]) { const u = (env.users || []).find(x => lc(x.sam) === lc(args[1])); if (!u) return ['The user name could not be found.', '', 'More help is available by typing NET HELPMSG 2221.']; return ['User name                    ' + u.sam, 'Full Name                    ' + u.display, 'Account active               ' + (u.enabled ? 'Yes' : 'No'), 'Account locked               ' + (u.locked ? 'Yes' : 'No'), 'Password last set            ' + (u.pwdLastSet ? PSX.fmtDateG(u.pwdLastSet) : ''), 'The command completed successfully.']; }
  if (lc(args[0] || '') === 'accounts') return ['Force user logoff how long after time expires?:       Never', 'Minimum password age (days):                          1', 'Maximum password age (days):                          90', 'Minimum password length:                              14', 'Length of password history maintained:                24', 'Lockout threshold:                                    10', 'The command completed successfully.'];
  if (lc(args[0] || '') === 'group') return ['The command completed successfully.'];
  return ['The command completed successfully.'];
});
nat('w32tm', ({ args }) => { if (args.some(a => /\/query/i.test(a))) return ['Leap Indicator: 0(no warning)', 'Stratum: 2 (secondary reference - syncd by (S)NTP)', 'Precision: -23', 'Source: ntp1.corp.local', 'Last Successful Sync Time: ' + PSX.fmtDateG(new Date())]; return ['The command completed successfully.']; });
nat('systeminfo', ({ machine }) => ['', 'Host Name:                 ' + machine, 'OS Name:                   Microsoft Windows Server 2022 Standard', 'OS Version:                10.0.20348 N/A Build 20348', 'System Boot Time:          ' + PSX.fmtDateG(new Date(Date.now() - 6 * 864e5)), 'System Type:               x64-based PC', 'Total Physical Memory:     16,384 MB', 'Domain:                    corp.local']);
nat('setspn', ({ args, env }) => { if (args.some(a => /-l/i.test(a))) { const t = args[args.length - 1]; const u = (env.users || []).find(x => lc(x.sam) === lc(t)); if (u && u.spn && u.spn.length) return ['Registered ServicePrincipalNames for ' + (u.dn) + ':'].concat(u.spn.map(s => '\t' + s)); return ['Registered ServicePrincipalNames for CN=' + t + ':']; } if (args.some(a => /-q/i.test(a))) return ['Checking domain DC=corp,DC=local', 'CN=svc-sql,OU=Service Accounts,DC=corp,DC=local', '\tMSSQLSvc/sql01.corp.local:1433', '', 'Existing SPN found!']; return ['Usage: setspn [-L] accountname']; });

/* ================= suggestions ================= */
const ALLNAMES = () => Object.values(PSX.CMDS).map(d => d.name).filter((v, i, a) => a.indexOf(v) === i);
function editDist(a, b) { a = lc(a); b = lc(b); const m = a.length, n = b.length; const dp = Array.from({ length: m + 1 }, (_, i) => [i].concat(Array(n).fill(0))); for (let j = 0; j <= n; j++) dp[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]); return dp[m][n]; }
PSX.suggestCommand = function (name) {
  const n = lc(name); if (/[\\/]|\.exe$|\.bat$|\.cmd$/.test(n)) return null;
  const cands = ALLNAMES().concat(Object.keys(PSX.ALIASES)).concat(Object.keys(PSX.NATIVE));
  let best = null, bestD = 99;
  for (const c of cands) { const d = editDist(n, c); if (d < bestD) { bestD = d; best = c; } }
  if (best && bestD <= Math.max(2, Math.ceil(n.length / 3))) { const real = PSX.ALIASES[lc(best)] || best; return `האם התכוונת ל-${real}? (${best}). לחיפוש פקודות: Get-Command *${n.split('-').pop().slice(0, 4)}*`; }
  if (/^(ls|ll|grep|cat|rm|cp|mv|pwd|clear|man|ps|kill|ifconfig|ssh|curl|wget|sudo|apt|cd)$/.test(n)) { const map = { ls: 'Get-ChildItem (או dir)', ll: 'Get-ChildItem', grep: 'Select-String', cat: 'Get-Content', rm: 'Remove-Item', cp: 'Copy-Item', mv: 'Move-Item', clear: 'Clear-Host (או cls)', man: 'Get-Help', kill: 'Stop-Process', ifconfig: 'ipconfig', curl: 'Invoke-WebRequest', wget: 'Invoke-WebRequest', apt: '— אין ב-Windows', cd: 'Set-Location (או cd)', ps: 'Get-Process', ssh: '— במסוף האימון: Enter-PSSession' }; return `זו פקודת לינוקס. המקבילה ב-PowerShell: ${map[n] || '?'}`; }
  return null;
};
PSX.suggestParam = function (def, given) {
  const g = lc(given); const names = Object.keys(def.params || {}); let best = null, bd = 99;
  for (const p of names) { const d = editDist(g, p); if (d < bd) { bd = d; best = p; } }
  if (best && bd <= Math.max(2, Math.ceil(g.length / 3))) return `האם התכוונת ל--${best}? לרשימת הפרמטרים: Get-Help ${def.name} -Parameter *`;
  const common = names.slice(0, 6).map(x => '-' + x).join(', ');
  return `הפרמטרים של ${def.name} כוללים: ${common}${names.length > 6 ? ', ...' : ''}`;
};
PSX.positionalHint = function (def, pos, k) {
  const posSpecs = Object.entries(def.params || {}).filter(([n, s]) => s.pos != null).sort((a, b) => a[1].pos - b[1].pos);
  if (!posSpecs.length) return `הפקודה ${def.name} לא מקבלת ערכים לפי מיקום. ציינו שם פרמטר, למשל -${Object.keys(def.params)[0]}.`;
  return `${def.name} מקבלת לפי מיקום: ${posSpecs.map(p => '-' + p[0]).join(', ')}. ייתכן שחסרים מרכאות סביב ערך עם רווח, או פסיק מיותר.`;
};

PSX._supportReady = true;
})(typeof window !== 'undefined' ? window : globalThis);
