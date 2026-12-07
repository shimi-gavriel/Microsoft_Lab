/* az-env.js: builders shared by the labs, the base "Contoso" organization, the free sandbox
   environment, and the Cloud Shell console (PowerShell 7 with az and the Az modules). */
(function (G) {
'use strict';
const AZ = G.AZ, PSX = G.PSX; if (!AZ) return;
const lc = AZ.lc, T = AZ.T;

/* ================= builders for services the engine core does not build ================= */
AZ.mkWatcher = st => { AZ.ensureRg(st, 'NetworkWatcherRG'); return AZ.find(st, T.nw, 'NetworkWatcher_' + st.location) || AZ.put(st, T.nw, 'NetworkWatcherRG', 'NetworkWatcher_' + st.location, { createdOn: st.start - 400 * 864e5 }); };
AZ.mkPlan = (st, rg, name, sku) => AZ.put(st, T.plan, rg, name, { sku: { name: sku || 'P1v3', tier: 'PremiumV3' }, kind: 'linux' });
AZ.mkApp = function (st, rg, name, o) {
  o = o || {};
  const plan = o.plan || AZ.mkPlan(st, rg, 'asp-' + name.replace(/^app-/, ''), 'P1v3');
  const app = AZ.put(st, T.app, rg, name, { kind: 'app,linux', planId: plan.id, state: o.state || 'Running', defaultHostName: name + '.azurewebsites.net', identity: null, appSettings: (o.settings || []).map(s => Object.assign({ slotSetting: false }, s)), slots: {}, siteConfig: Object.assign({ linuxFxVersion: o.runtime || 'NODE|20-lts', alwaysOn: true, healthCheckPath: '/health', appCommandLine: '' }, o.siteConfig || {}), app: { requires: o.requires || [], runtime: o.runtime || 'NODE|20-lts' }, tags: o.tags || {} });
  if (o.identity) { const sp = AZ.addSP(st, name, { mi: true, resourceId: app.id, seed: 'mi:' + app.id }); app.identity = { principalId: sp.id }; }
  (o.slots || []).forEach(s => { app.slots[s.name] = { appSettings: (s.settings || []).map(x => Object.assign({ slotSetting: false }, x)) }; });
  return app;
};
AZ.mkKv = (st, rg, name, secrets, o) => AZ.put(st, T.kv, rg, name, { secrets: secrets || [], purgeProtection: !!(o && o.purge), tags: {} });
AZ.mkLaw = (st, rg, name) => AZ.put(st, T.law, rg, name, { customerId: AZ.guid('law:' + name), retentionInDays: 30 });
AZ.mkDcr = (st, rg, name, o) => AZ.put(st, T.dcr, rg, name, { kind: o.kind || 'Linux', streams: o.streams || ['Microsoft-Perf', 'Microsoft-Syslog'], destinations: [o.workspace.id], associations: (o.vms || []).map(vm => ({ name: vm.name + '-dcra', resourceId: vm.id, createdOn: st.start - 20 * 864e5 })), description: o.description || null });
AZ.mkAg = (st, rg, name, short, receivers, o) => AZ.put(st, T.ag, rg, name, { location: 'Global', groupShortName: short, enabled: !(o && o.disabled), emailReceivers: receivers.map(r => ({ name: r.name, emailAddress: r.email, status: r.status || 'Enabled', useCommonAlertSchema: true })), smsReceivers: [] });
AZ.mkAlert = (st, rg, name, o) => AZ.put(st, T.alert, rg, name, { location: 'global', enabled: o.enabled !== false, severity: o.severity == null ? 2 : o.severity, scopes: o.scopes.map(r => r.id || r), windowSize: o.window || 'PT5M', evaluationFrequency: o.freq || 'PT1M', criteria: { allOf: [{ name: 'cond0', metricName: o.metric || 'Percentage CPU', metricNamespace: 'Microsoft.Compute/virtualMachines', operator: o.op || 'GreaterThan', threshold: o.threshold == null ? 85 : o.threshold, timeAggregation: o.agg || 'Average' }] }, actions: (o.actions || []).map(a => ({ actionGroupId: a.id || a })), description: o.description || '' });
AZ.mkVault = (st, rg, name, vms, o) => AZ.put(st, T.rsv, rg, name, { backupItems: vms.map(vm => ({ name: `VM;iaasvmcontainerv2;${lc(vm.resourceGroup)};${vm.name}`, friendlyName: vm.name, containerName: `iaasvmcontainerv2;${lc(vm.resourceGroup)};${vm.name}`, sourceResourceId: vm.id, policyName: (o && o.policy) || 'DailyPolicy-30d', healthStatus: 'Passed', protectionState: 'Protected', lastBackupStatus: 'Completed', lastBackupTime: AZ.iso(st.start - 22 * 3600e3) })), jobs: [], redundancy: 'GeoRedundant' });
AZ.mkVgw = (st, rg, name, vnet, o) => AZ.put(st, T.vgw, rg, name, { vnetId: vnet.id, bgpIp: (o && o.bgpIp) || '10.0.255.30', connected: true, sku: { name: 'VpnGw1' } });
AZ.amaExt = os => AZ.ext(os === 'Windows' ? 'AzureMonitorWindowsAgent' : 'AzureMonitorLinuxAgent', os === 'Windows' ? 'AzureMonitorWindowsAgent' : 'AzureMonitorLinuxAgent', 'Microsoft.Azure.Monitor', '1.29');
/* scheduled backups over the last days. Past results are computed from the state the lab starts in. */
AZ.backupHistory = function (st, vault, vm, days, failingDays) {
  const it = vault.backupItems.find(x => lc(x.sourceResourceId) === lc(vm.id)); const out = [];
  /* nightly runs at 02:00 UTC that finished before the lab started; the last `failingDays` of them fail */
  const midnight = st.start - (st.start % 864e5); const runs = [];
  for (let d = days; d >= 0; d--) { const t = midnight - d * 864e5 + 2 * 3600e3; if (t + 20 * 60000 <= st.start) runs.push(t); }
  const keep = runs.slice(-days);
  for (let i = 0; i < keep.length; i++) {
    const t = keep[i], fromEnd = keep.length - i;
    const fail = fromEnd <= (failingDays || 0); const r = fail ? AZ.backupEval(st, vault, it) : { ok: true };
    const failed = fail && !r.ok;
    out.push({ name: AZ.guid('job:' + vault.name + vm.name + t), operation: 'Backup', status: failed ? 'Failed' : 'Completed', entityFriendlyName: vm.name, backupManagementType: 'AzureIaasVM', startTime: AZ.iso(t), endTime: AZ.iso(t + (failed ? 3 : 19) * 60000), duration: failed ? '0:03:05.1172334' : '0:19:12.4471110', errorDetails: failed ? [{ errorCode: r.code, errorString: r.msg, recommendations: r.recs || [] }] : null });
  }
  vault.jobs = out.reverse().concat(vault.jobs);
  const last = vault.jobs[0];
  if (last && last.status === 'Failed') { it.lastBackupStatus = 'Failed'; it.healthStatus = 'ActionRequired'; it.protectionState = 'ProtectionError'; const ok = vault.jobs.find(j => j.status === 'Completed'); it.lastBackupTime = ok ? ok.endTime : null; }
  else if (last) { it.lastBackupTime = last.endTime; }
};
/* past Activity Log entries: [minutesAgo, op, opName, resourceId, caller, status, statusCode, message] */
AZ.history = function (st, rows) { rows.forEach(r => AZ.act(st, { minutesAgo: r[0], op: r[1], opName: r[2], resourceId: r[3], caller: r[4], status: r[5] || 'Succeeded', statusCode: r[6], statusMessage: r[7] })); };

/* ================= the base organization every lab starts from ================= */
AZ.OFFICE_IP = '198.51.100.24';
AZ.baseOrg = function (st) {
  const u = {
    dana: AZ.addUser(st, 'dana', 'Dana Levi', { jobTitle: 'DevOps Engineer', department: 'R&D' }),
    yossi: AZ.addUser(st, 'yossi', 'Yossi Cohen', { jobTitle: 'Application Support', department: 'IT' }),
    noa: AZ.addUser(st, 'noa', 'Noa Mizrahi', { jobTitle: 'Security Analyst', department: 'Security' }),
    avi: AZ.addUser(st, 'avi', 'Avi Peretz', { jobTitle: 'NOC Operator', department: 'IT' }),
    omer: AZ.addUser(st, 'omer', 'Omer Ben-David', { jobTitle: 'Network Administrator', department: 'IT' }),
    maya: AZ.addUser(st, 'maya', 'Maya Shapiro', { jobTitle: 'BI Analyst', department: 'Finance' }),
  };
  AZ.mkWatcher(st);
  st.ext.officeIp = AZ.OFFICE_IP;
  st.ext.hosts['ops.contoso.co.il'] = { ip: '198.51.100.30' };
  return u;
};

/* ================= the free sandbox: a healthy environment to explore ================= */
AZ.envs = AZ.envs || {};
AZ.envs.sandbox = function (opts) {
  const st = AZ.newState({ seed: 'sandbox', now: (opts && opts.now) || Date.now() });
  const u = AZ.baseOrg(st);
  AZ.ensureRg(st, 'RG-NETWORK', 'westeurope', { CostCenter: 'IT-1001' }); AZ.ensureRg(st, 'RG-APP', 'westeurope', { CostCenter: 'RD-2040' }); AZ.ensureRg(st, 'RG-DATA', 'westeurope', { CostCenter: 'FIN-3100' }); AZ.ensureRg(st, 'RG-MON', 'westeurope'); AZ.ensureRg(st, 'RG-BACKUP', 'westeurope'); AZ.ensureRg(st, 'RG-WEB', 'westeurope', { CostCenter: 'RD-2040' });
  const grpDev = AZ.addGroup(st, 'grp-app-devops', ['dana'], { description: 'App team engineers' });
  AZ.addGroup(st, 'grp-noc', ['avi'], { description: 'NOC operators' });
  const nsgWeb = AZ.mkNsg(st, 'RG-NETWORK', 'nsg-web', [['Allow-HTTPS-Internet', 100, 'Inbound', 'Allow', 'Tcp', 'Internet', '443', '*'], ['Allow-SSH-Office', 110, 'Inbound', 'Allow', 'Tcp', AZ.OFFICE_IP + '/32', '22', '*']]);
  const nsgApp = AZ.mkNsg(st, 'RG-NETWORK', 'nsg-app', [['Allow-8080-From-Web', 100, 'Inbound', 'Allow', 'Tcp', '10.10.1.0/24', '8080', '*'], ['Allow-SSH-Office', 110, 'Inbound', 'Allow', 'Tcp', AZ.OFFICE_IP + '/32', '22', '*']]);
  const hub = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-hub', ['10.0.0.0/16'], [{ name: 'GatewaySubnet', prefix: '10.0.255.0/27' }, { name: 'snet-shared', prefix: '10.0.1.0/24' }]);
  const spoke = AZ.mkVnet(st, 'RG-NETWORK', 'vnet-spoke-app', ['10.10.0.0/16'], [{ name: 'snet-web', prefix: '10.10.1.0/24', nsg: nsgWeb }, { name: 'snet-app', prefix: '10.10.2.0/24', nsg: nsgApp, se: ['Microsoft.Storage'] }, { name: 'snet-pe', prefix: '10.10.3.0/24' }]);
  AZ.mkPeering(st, hub, spoke, { name: 'hub-to-spoke-app', gatewayTransit: true, forwarded: true }, { name: 'spoke-app-to-hub', remoteGateways: true, forwarded: true });
  AZ.mkVgw(st, 'RG-NETWORK', 'vgw-hub', hub);
  st.onprem = { prefixes: ['192.168.0.0/16'], hosts: { '192.168.10.10': { name: 'DC01', ports: [53, 88, 389, 445, 3389] }, '192.168.20.15': { name: 'ERP01', ports: [443, 1433] } } };
  const web1 = AZ.mkVm(st, 'RG-APP', 'vm-web01', { subnet: AZ.subnetId(spoke, 'snet-web'), ip: '10.10.1.4', pip: '20.71.52.18', size: 'Standard_B2s', guest: { listen: { 22: 'sshd', 443: 'nginx' }, services: { sshd: 'running', walinuxagent: 'running', nginx: 'running' }, http: { 443: { paths: { '/': 200, '/health': 200 } } } } });
  const web2 = AZ.mkVm(st, 'RG-APP', 'vm-web02', { subnet: AZ.subnetId(spoke, 'snet-web'), ip: '10.10.1.5', size: 'Standard_B2s', guest: { listen: { 22: 'sshd', 443: 'nginx' }, services: { sshd: 'running', walinuxagent: 'running', nginx: 'running' }, http: { 443: { paths: { '/': 200, '/health': 200 } } } } });
  const app1 = AZ.mkVm(st, 'RG-APP', 'vm-app01', { subnet: AZ.subnetId(spoke, 'snet-app'), ip: '10.10.2.4', size: 'Standard_D2s_v5', identity: 'system', guest: { listen: { 22: 'sshd', 8080: 'node' }, services: { sshd: 'running', walinuxagent: 'running', 'orders-api': 'running', azuremonitoragent: 'running' }, procs: [{ pid: 2211, user: 'svc-orders', cpu: 11.2, mem: 6.4, cmd: 'node /opt/orders-api/server.js' }] }, extensions: [AZ.amaExt('Linux')] });
  const lbPip = AZ.mkPip(st, 'RG-APP', 'pip-lb-web', '20.71.60.9');
  AZ.mkLb(st, 'RG-APP', 'lb-web', { frontPip: lbPip, probes: [{ name: 'probe-https', protocol: 'Https', port: 443, path: '/health' }], rules: [{ name: 'rule-https', front: 443, back: 443, probe: 'probe-https' }], backends: [AZ.nicOfVm(st, web1), AZ.nicOfVm(st, web2)] });
  const sa = AZ.mkStorage(st, 'RG-DATA', 'stcontosodata', { defaultAction: 'Deny', ipRules: [AZ.OFFICE_IP], vnetRules: [AZ.subnetId(spoke, 'snet-app')], containers: [{ name: 'reports', blobs: [{ name: 'q3-summary.csv', size: 48213, type: 'text/csv' }, { name: 'q3-details.parquet', size: 9811230 }] }, { name: 'scripts', blobs: [{ name: 'install.sh', size: 2210, type: 'text/x-sh' }] }], shares: [{ name: 'finance', quota: 200 }], tags: { CostCenter: 'FIN-3100' } });
  AZ.mkPe(st, 'RG-DATA', 'pe-stcontosodata-blob', AZ.subnetId(spoke, 'snet-pe'), sa, 'blob', '10.10.3.4');
  AZ.mkZone(st, 'RG-NETWORK', 'privatelink.blob.core.windows.net', { records: [{ name: 'stcontosodata', ip: '10.10.3.4' }], links: [{ name: 'link-spoke-app', vnet: spoke }, { name: 'link-hub', vnet: hub }] });
  AZ.assign(st, app1.identity.principalId, 'Storage Blob Data Reader', sa.id);
  AZ.assign(st, grpDev.id, 'Virtual Machine Contributor', AZ.rgScope(st, 'RG-APP'));
  AZ.assign(st, 'yossi', 'Reader', AZ.rgScope(st, 'RG-APP'));
  AZ.assign(st, 'omer', 'Network Contributor', AZ.rgScope(st, 'RG-NETWORK'));
  AZ.assign(st, 'avi', 'Monitoring Reader', AZ.subScope(st));
  AZ.assign(st, 'maya', 'Storage Blob Data Reader', sa.id + '/blobServices/default/containers/reports');
  const law = AZ.mkLaw(st, 'RG-MON', 'law-contoso');
  AZ.mkDcr(st, 'RG-MON', 'dcr-linux-perf', { workspace: law, vms: [app1] });
  const ag = AZ.mkAg(st, 'RG-MON', 'ag-ops', 'ops', [{ name: 'ops-team', email: 'ops@contoso.co.il' }]);
  AZ.mkAlert(st, 'RG-MON', 'alert-cpu-vm-app01', { scopes: [app1], threshold: 85, actions: [ag], description: 'CPU high on orders API' });
  const vault = AZ.mkVault(st, 'RG-BACKUP', 'rsv-contoso', [app1]); AZ.backupHistory(st, vault, app1, 5, 0);
  const kv = AZ.mkKv(st, 'RG-WEB', 'kv-contoso-prod', ['SqlConnectionString', 'PaymentsApiKey']);
  const app = AZ.mkApp(st, 'RG-WEB', 'app-orders', { identity: true, requires: ['SQL_CONNECTION'], settings: [{ name: 'SQL_CONNECTION', value: '@Microsoft.KeyVault(SecretUri=https://kv-contoso-prod.vault.azure.net/secrets/SqlConnectionString/)' }, { name: 'WEBSITE_NODE_DEFAULT_VERSION', value: '~20' }], slots: [{ name: 'staging', settings: [{ name: 'SQL_CONNECTION', value: '@Microsoft.KeyVault(SecretUri=https://kv-contoso-prod.vault.azure.net/secrets/SqlConnectionString/)' }] }] });
  AZ.assign(st, app.identity.principalId, 'Key Vault Secrets User', kv.id);
  AZ.addPolicy(st, { name: 'allowed-locations', kind: 'allowedLocations', scope: AZ.subScope(st), params: { listOfAllowedLocations: ['westeurope', 'northeurope'] }, description: 'Contoso data residency: EU regions only' });
  AZ.addPolicy(st, { name: 'require-costcenter-tag', kind: 'requireTag', scope: AZ.rgScope(st, 'RG-APP'), params: { tagName: 'CostCenter' }, displayName: 'Require CostCenter tag on resources' });
  AZ.addLock(st, 'lock-data-nodelete', 'CanNotDelete', AZ.rgScope(st, 'RG-DATA'), 'Finance data. Ticket CHG-2231.', { createdOn: st.start - 90 * 864e5, createdBy: 'noa@contosolab.onmicrosoft.com' });
  AZ.history(st, [[60 * 26, 'Microsoft.Compute/virtualMachines/write', 'Create or Update Virtual Machine', web2.id, 'dana@contosolab.onmicrosoft.com'], [60 * 5, 'Microsoft.Network/networkSecurityGroups/securityRules/write', 'Create or Update Security Rule', nsgWeb.id + '/securityRules/Allow-HTTPS-Internet', 'omer@contosolab.onmicrosoft.com'], [45, 'Microsoft.Compute/virtualMachines/restart/action', 'Restart Virtual Machine', app1.id, 'dana@contosolab.onmicrosoft.com']]);
  /* the RG-APP policy requires CostCenter; resources there carry it, as in a compliant org */
  Object.values(st.res).filter(r => r.resourceGroup === 'RG-APP').forEach(r => { r.tags = Object.assign({ CostCenter: 'RD-2040' }, r.tags || {}); });
  st.label = 'sandbox';
  return st;
};

/* ================= Cloud Shell ================= */
const CORE = new Set(('Where-Object ForEach-Object Select-Object Sort-Object Group-Object Measure-Object Format-Table Format-List Format-Wide Select-String Write-Output Write-Host Write-Warning Write-Error Write-Verbose Write-Debug Write-Progress Out-Null Out-Default Out-Host Out-String Tee-Object Clear-Host Get-Member Get-Variable Set-Variable Clear-Variable New-Variable Remove-Variable Get-Date New-TimeSpan Start-Sleep Measure-Command ConvertTo-SecureString ConvertFrom-SecureString Get-Credential New-Object Compare-Object Invoke-Expression Get-Process Get-Content Set-Content Add-Content Out-File Test-Path Get-ChildItem New-Item Remove-Item Copy-Item Get-Location Set-Location Push-Location Pop-Location Export-Csv ConvertTo-Csv Import-Csv ConvertTo-Json ConvertFrom-Json Get-Command Get-Help Get-History Get-Alias Get-Module Import-Module Get-Random').split(' ').map(lc));
const err = (I, lines) => { I.display.push({ k: 'err', lines: [].concat(lines) }); I.lastOk = false; return []; };
const hostOf = s => String(s || '').replace(/^.*@/, '');
function connectFromShell(st, host, port) { return AZ.connect(st, { ip: st.ext.cloudShellIp }, AZ.ip.isIp(host) ? { ip: host } : { fqdn: host }, port, 'Tcp'); }
const SHELL_NOTE = st => `הבדיקה יצאה מ-Cloud Shell, מכתובת ${st.ext.cloudShellIp}. זו כתובת ציבורית של Azure, לא כתובת המשרד ולא כתובת בתוך ה-VNet.`;
const NATIVES = {
  whoami: { run: () => ['shimi'] },
  hostname: { run: () => ['SandboxHost-638655432'] },
  uname: { run: ({ args }) => [args.includes('-a') ? 'Linux SandboxHost-638655432 5.15.167.1-1.cm2 #1 SMP Thu Oct 10 21:55:46 UTC 2026 x86_64 x86_64 x86_64 GNU/Linux' : 'Linux'] },
  ls: { run: ({ args }) => (args.some(a => /^-.*l/.test(a)) ? ['total 4', 'lrwxrwxrwx 1 shimi shimi   22 Oct 25 06:58 clouddrive -> /usr/csuser/clouddrive'] : ['clouddrive']) },
  cat: { run: ({ I, args }) => err(I, args.filter(a => !a.startsWith('-')).map(f => `/usr/bin/cat: ${f}: No such file or directory`)) },
  bash: { run: ({ I }) => { I.note('בסימולציה זמין רק מצב PowerShell של Cloud Shell. כל פקודות az עובדות כאן כמו ב-Bash.'); return []; } },
  code: { run: ({ I }) => { I.note('עורך הקבצים של Cloud Shell לא זמין בסימולציה.'); return []; } },
  ping: { run: ({ I, args }) => { const host = args.filter(a => !a.startsWith('-') && !/^\d+$/.test(a))[0] || ''; I.noteAfter('Cloud Shell חוסם ICMP יוצא, ולכן ping לא עובד ממנו. לבדיקת פורט: nc -zv <host> <port>.'); return [`PING ${host} 56(84) bytes of data.`, '', `--- ${host} ping statistics ---`, '4 packets transmitted, 0 received, 100% packet loss, time 3070ms']; } },
  nslookup: { run({ env, args, I }) {
    const st = env.az; const name = args.filter(a => !a.startsWith('-'))[0]; if (!name) return err(I, ['*** interactive mode is not supported in this console. Usage: nslookup <name>']);
    const r = AZ.resolvePublic(st, name); const out = ['Server:\t\t127.0.0.11', 'Address:\t127.0.0.11#53', ''];
    if (r.answer) { out.push('Non-authoritative answer:'); r.chain.forEach(x => out.push(`${x.name}\tcanonical name = ${x.cname}.`)); out.push(`Name:\t${r.q}`, `Address: ${r.answer}`, ''); }
    else { r.chain.forEach(x => out.push(`${x.name}\tcanonical name = ${x.cname}.`)); out.push(`** server can't find ${name}: NXDOMAIN`, ''); }
    if (r.chain.some(x => /privatelink/.test(x.cname))) I.noteAfter('Cloud Shell נמצא מחוץ ל-VNet, ולכן מקבל את הכתובת הציבורית. לבדוק מה ה-VM רואה: az vm run-command invoke ... --scripts "nslookup <name>".');
    AZ.emit(st, { kind: 'shell', how: 'nslookup', name });
    return out;
  } },
  dig: { run({ env, args }) { const st = env.az; const name = args.filter(a => !/^[-+]/.test(a))[0] || ''; const r = AZ.resolvePublic(st, name); if (args.includes('+short')) return r.chain.map(x => x.cname + '.').concat(r.answer ? [r.answer] : []); return [`; <<>> DiG 9.18.28 <<>> ${name}`, `;; ->>HEADER<<- opcode: QUERY, status: ${r.answer ? 'NOERROR' : 'NXDOMAIN'}, id: 1882`, '', ';; ANSWER SECTION:'].concat(r.chain.map(x => `${x.name}.\t60\tIN\tCNAME\t${x.cname}.`), r.answer ? [`${r.q}.\t10\tIN\tA\t${r.answer}`] : [], ['', ';; SERVER: 127.0.0.11#53(127.0.0.11) (UDP)']); } },
  nc: { run({ env, args, I }) {
    const st = env.az; const rest = args.filter(a => !a.startsWith('-')); const host = rest[0], port = +rest[1];
    if (!host || !port) return err(I, ['usage: nc [-46CDdFhklNnrStUuvZz] [-I length] [-i interval] [-M ttl] [destination] [port]']);
    const r = connectFromShell(st, host, port); AZ.emit(st, { kind: 'verify', how: 'nc', from: 'cloudshell', host, port, ok: r.ok });
    I.noteAfter(SHELL_NOTE(st));
    if (r.issues && r.issues.some(i => i.type === 'DnsResolution')) return err(I, [`nc: getaddrinfo for host "${host}" port ${port}: Name or service not known`]);
    if (r.ok) return [`Connection to ${host} ${port} port [tcp/*] succeeded!`];
    return err(I, [r.refused ? `nc: connect to ${host} port ${port} (tcp) failed: Connection refused` : `nc: connect to ${host} port ${port} (tcp) timed out: Operation now in progress`]);
  } },
  ssh: { run({ env, args, I }) {
    const st = env.az; let port = 22; const pi = args.indexOf('-p'); if (pi >= 0) port = +args[pi + 1];
    const target = args.filter((a, i) => !a.startsWith('-') && args[i - 1] !== '-p' && args[i - 1] !== '-i')[0]; if (!target) return err(I, ['usage: ssh [-p port] [user@]hostname']);
    const host = hostOf(target); const r = connectFromShell(st, host, port);
    AZ.emit(st, { kind: 'verify', how: 'ssh', from: 'cloudshell', host, port, ok: r.ok });
    I.noteAfter(SHELL_NOTE(st));
    if (r.ok) return [`Welcome to Ubuntu 22.04.4 LTS (GNU/Linux 6.5.0-1025-azure x86_64)`, '', `Last login: ${new Date(st.clock - 86400e3).toUTCString()} from ${AZ.OFFICE_IP}`, '(בסימולציה אין session SSH אינטראקטיבי: החיבור נבדק ונסגר.)', `Connection to ${host} closed.`];
    if (r.issues && r.issues.some(i => i.type === 'DnsResolution')) return err(I, [`ssh: Could not resolve hostname ${host}: Name or service not known`]);
    return err(I, [r.refused ? `ssh: connect to host ${host} port ${port}: Connection refused` : `ssh: connect to host ${host} port ${port}: Connection timed out`]);
  } },
  curl: { run({ env, args, I }) {
    const st = env.az; const url = args.find(a => /^https?:\/\//i.test(a)); if (!url) return err(I, ["curl: try 'curl --help' or 'curl --manual' for more information"]);
    const wi = args.indexOf('-w'); const writeOut = wi >= 0 ? args[wi + 1] : null; const head = args.some(a => /^-[a-z]*I/.test(a) || a === '--head');
    const statusLine = s => ({ 200: 'OK', 403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error', 503: 'Service Unavailable' })[s] || '';
    let m = /^https:\/\/([a-z0-9]+)\.(blob|file)\.core\.windows\.net(\/([^/?]+))?(\/([^?]*))?(\?(.*))?$/i.exec(url);
    if (m) {
      const sas = m[8] && /sig=/.test(m[8]) ? AZ.parseSas(st, m[8]) : null;
      const req = { account: m[1], service: m[2], from: { cloudshell: true }, auth: sas ? { kind: 'sas', sas } : { kind: 'anon' }, op: m[6] ? 'read' : 'list', container: m[4] };
      const r = AZ.storageAccess(st, req); AZ.recordStorageReq(st, req, r, null); AZ.emit(st, { kind: 'verify', how: 'curl-storage', from: 'cloudshell', account: m[1], ok: r.ok });
      let status = r.ok ? 200 : r.status; if (r.ok && m[6] && r.container && !r.container.blobs.some(b => b.name === decodeURIComponent(m[6]))) status = 404;
      if (writeOut) return [String(status)];
      if (head) return [`HTTP/1.1 ${status} ${statusLine(status)}`, r.ok ? 'Content-Type: application/xml' : `x-ms-error-code: ${r.code}`, ''];
      if (!r.ok) return [AZ.storageErrorXml(r)];
      return status === 404 ? [AZ.storageErrorXml({ code: 'BlobNotFound', message: 'The specified blob does not exist.' })] : ['(blob content)'];
    }
    m = /^https?:\/\/([^/:]+)(:(\d+))?(\/[^?]*)?/i.exec(url); const host = m[1]; const path = m[4] || '/';
    const app = AZ.all(st, T.app).find(a => lc(a.defaultHostName) === lc(host));
    if (app) {
      const ev = AZ.appEval(st, app); const status = /^\/health/.test(path) && ev.status === 500 ? 200 : ev.status;
      AZ.emit(st, { kind: 'verify', how: 'curl-app', app: app.name, path, ok: status === 200 });
      if (writeOut) return [String(status)];
      if (head) return [`HTTP/1.1 ${status} ${statusLine(status)}`, 'Content-Type: text/html; charset=utf-8', `x-ms-request-id: ${AZ.guid('rq:' + st.clock)}`, ''];
      return status === 200 ? ['{"status":"ok","orders":42}'] : status === 403 ? ['<h1>Error 403 - This web app is stopped.</h1>'] : [`<!DOCTYPE html><html><head><title>${status === 503 ? 'Service Unavailable' : 'Internal Server Error'}</title></head><body><h1>${status} - ${statusLine(status)}</h1></body></html>`];
    }
    const https = /^https/i.test(url); const port = m[3] ? +m[3] : https ? 443 : 80;
    const r = connectFromShell(st, host, port); AZ.emit(st, { kind: 'verify', how: 'curl', from: 'cloudshell', host, port, ok: r.ok });
    if (r.issues && r.issues.some(i => i.type === 'DnsResolution')) return err(I, [`curl: (6) Could not resolve host: ${host}`]);
    if (!r.ok) { I.noteAfter(SHELL_NOTE(st)); if (writeOut) return ['000']; return err(I, [r.refused ? `curl: (7) Failed to connect to ${host} port ${port} after 3 ms: Couldn't connect to server` : `curl: (28) Failed to connect to ${host} port ${port} after 21002 ms: Timeout was reached`]); }
    if (writeOut) return ['200'];
    return head ? ['HTTP/1.1 200 OK', 'Server: nginx/1.18.0 (Ubuntu)', ''] : ['<!doctype html><html><head><title>Contoso</title></head><body>OK</body></html>'];
  } },
};
AZ.shell = {
  cmdFilter: d => !!((d.module && /^Az\./.test(d.module)) || CORE.has(lc(d.name))),
  natives: NATIVES,
  makeEnv(st) {
    const env = PSX.buildEnv();
    Object.assign(env, { az: st, concise: true, cloudShell: true, cmdFilter: AZ.shell.cmdFilter, natives: NATIVES, nativeAllow: ['az'], noAlias: ['ls', 'cat', 'sort', 'ps', 'man', 'mount', 'sleep', 'tee', 'cp', 'mv', 'rm', 'rmdir', 'kill', 'write', 'diff', 'compare'], home: '/home/shimi', host: 'SandboxHost-638655432', modules: ['Az.Accounts', 'Az.Compute', 'Az.KeyVault', 'Az.ManagedServiceIdentity', 'Az.Monitor', 'Az.Network', 'Az.OperationalInsights', 'Az.PrivateDns', 'Az.RecoveryServices', 'Az.Resources', 'Az.Storage', 'Az.Websites', 'Microsoft.PowerShell.Management', 'Microsoft.PowerShell.Utility', 'PSReadLine'] });
    env.fs = env.fs || {}; env.fs['/home/shimi\\clouddrive'] = { dir: true, mtime: new Date(st.start) };
    /* Get-Date follows the simulation clock, so (Get-Date).AddDays(-1) lines up with the activity log and metrics */
    env.now = () => st.clock;
    return env;
  },
  setup(I) {
    const pv = new PSX.Hashtable();
    [['PSVersion', '7.4.6'], ['PSEdition', 'Core'], ['GitCommitId', '7.4.6'], ['OS', 'Linux 5.15.167.1-1.cm2 #1 SMP Thu Oct 10 21:55:46 UTC 2026'], ['Platform', 'Unix'], ['PSCompatibleVersions', ['1.0', '2.0', '3.0', '4.0', '5.0', '5.1', '6.0', '7.0']], ['PSRemotingProtocolVersion', '2.3'], ['SerializationVersion', '1.1.0.1'], ['WSManStackVersion', '3.0']].forEach(([k, v]) => pv.set(k, v));
    I.global.set('PSVersionTable', pv); I.global.set('HOME', '/home/shimi'); I.global.set('IsLinux', true); I.global.set('IsWindows', false);
  },
  banner() {
    return '<span class="t-dim">Requesting a Cloud Shell.Succeeded.\nConnecting terminal...\n\nWelcome to Azure Cloud Shell\n\nType "az" to use Azure CLI\nType "help" to learn about Cloud Shell\n\nMOTD: Az PowerShell and Azure CLI are both available in this shell\n\nVERBOSE: Authenticating to Azure ...\nVERBOSE: Building your Azure drive ...</span>\n<span class="t-note" dir="rtl"><span class="t-note-badge">i</span> סימולציה לימודית: הפקודות רצות על סביבת מעבדה מדומה בדפדפן. שום דבר לא נשלח ל-Azure אמיתי.</span>\n';
  },
};
})(typeof window !== 'undefined' ? window : globalThis);
