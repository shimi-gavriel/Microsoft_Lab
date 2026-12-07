/* ir-engine.js: the incident investigation room ("חדר חקירות").
   A case (ir-cases.js) describes an attack, or a false alarm, as data. This engine turns it into a
   world: event logs from several hosts (with ordinary daily activity around the attack), the AD
   state, and files the IR kit collected. It then keeps track of the investigation:
     - evidence: a clue is a set of tagged events, log lines or an AD fact. It counts as found when
       those reach a focused result: a short list (up to FOCUS rows), a group, or an opened event
     - the simulated clock: every query and action costs time, and a case can have a deadline
     - findings, response actions, the attacker coming back, and the score.
   Nothing here runs anything real: events are generated text, actions change the simulation only. */
(function (G) {
'use strict';
const PSX = G.PSX;
if (!PSX) return;
const IR = G.IR = G.IR || {};
const lc = s => String(s == null ? '' : s).toLowerCase();

/* ---------- deterministic randomness: a case replayed with the same seed is the same case ---------- */
function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) {
  let a = typeof seed === 'number' ? seed >>> 0 : hash(seed);
  const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.int = (a1, b) => a1 + Math.floor(r() * (b - a1 + 1));
  r.pick = arr => arr[Math.floor(r() * arr.length)];
  r.chance = p => r() < p;
  r.shuffle = arr => { const x = arr.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
  return r;
}
IR.rng = rng; IR.hash = hash;

/* ---------- the world shared by every case ---------- */
const DOMAIN = 'CORP', SIDP = 'S-1-5-21-1835013981-4079726815-2550300455-';
/* hosts, their address, and whether they forward their logs to the collector (SOC01) */
const HOSTS = {
  DC01: { ip: '192.168.10.10', role: 'בקר תחום (PDC)', fwd: true },
  DC02: { ip: '192.168.20.10', role: 'בקר תחום, סניף ירושלים', fwd: true },
  FS01: { ip: '192.168.10.20', role: 'שרת קבצים', fwd: true },
  SQL01: { ip: '192.168.10.21', role: 'SQL Server', fwd: false },
  BKP01: { ip: '192.168.10.25', role: 'שרת גיבוי', fwd: false },
  WEB01: { ip: '192.168.10.30', role: 'IIS: פורטל ספקים', fwd: false },
  MBX2: { ip: '192.168.10.31', role: 'Exchange 2019', fwd: true },
  MBX3: { ip: '192.168.10.32', role: 'Exchange 2019', fwd: true },
  RDS01: { ip: '192.168.10.40', role: 'שרת Remote Desktop', fwd: true },
  AADC01: { ip: '192.168.10.45', role: 'Entra Connect', fwd: false },
  SOC01: { ip: '192.168.10.5', role: 'עמדת החקירה (Event Collector)', fwd: false },
};
/* active staff and the workstation each one uses; the daily activity is built from them */
const STAFF = [
  ['shimi', 'WS-IT-01', '192.168.30.54'], ['dana.levi', 'WS-IT-03', '192.168.30.58'], ['eli.katz', 'WS-IT-02', '192.168.30.56'],
  ['yossi.cohen', 'WS-FIN-02', '192.168.30.51'], ['noa.mizrahi', 'WS-FIN-01', '192.168.30.50'], ['maya.bar', 'WS-SALES-01', '192.168.30.52'],
  ['rivka.stern', 'WS-HR-01', '192.168.30.57'], ['shira.aviv', 'WS-SALES-02', '192.168.30.53'], ['lior.ben', 'WS-OPS-04', '192.168.30.110'],
  ['tal.vardi', 'WS-FIN-03', '192.168.30.101'], ['michal.sasson', 'WS-FIN-04', '192.168.30.102'], ['erez.golan', 'WS-SALES-03', '192.168.30.103'],
  ['hila.peled', 'WS-SALES-04', '192.168.30.104'], ['yael.harari', 'WS-HR-02', '192.168.30.105'], ['oren.shalev', 'WS-OPS-01', '192.168.30.106'],
  ['roni.kaplan', 'WS-OPS-02', '192.168.30.107'], ['adi.levin', 'WS-OPS-03', '192.168.30.108'], ['itai.bendavid', 'WS-SALES-05', '192.168.30.109'],
];
const EXTRA_STAFF = { 'tal.vardi': ['Tal Vardi', 'Finance'], 'michal.sasson': ['Michal Sasson', 'Finance'], 'erez.golan': ['Erez Golan', 'Sales'], 'hila.peled': ['Hila Peled', 'Sales'], 'yael.harari': ['Yael Harari', 'HR'], 'oren.shalev': ['Oren Shalev', 'Operations'], 'roni.kaplan': ['Roni Kaplan', 'Operations'], 'adi.levin': ['Adi Levin', 'Operations'], 'itai.bendavid': ['Itai Ben David', 'Sales'] };
const SHARES = { Finance: ['\\\\*\\Finance', 'E:\\Shares\\Finance'], Sales: ['\\\\*\\Sales', 'E:\\Shares\\Sales'], HR: ['\\\\*\\HR', 'E:\\Shares\\HR'], IT: ['\\\\*\\IT', 'E:\\Shares\\IT'], Operations: ['\\\\*\\Ops', 'E:\\Shares\\Ops'], Public: ['\\\\*\\Public', 'E:\\Shares\\Public'] };
/* the analyst: you, working on SOC01 with your admin account */
const ANALYST = { sam: 'shimi.admin', host: 'SOC01', ip: '192.168.10.5' };
const MSOL = 'MSOL_8f2c41d07b3e';
IR.HOSTS = HOSTS; IR.STAFF = STAFF; IR.ANALYST = ANALYST; IR.MSOL = MSOL; IR.SHARES = SHARES;

/* ---------- event definitions: field order (= Properties[i]) and the message text ---------- */
const SEC = 'Microsoft-Windows-Security-Auditing';
const F4624 = ['SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'TargetUserSid', 'TargetUserName', 'TargetDomainName', 'TargetLogonId', 'LogonType', 'LogonProcessName', 'AuthenticationPackageName', 'WorkstationName', 'LogonGuid', 'TransmittedServices', 'LmPackageName', 'KeyLength', 'ProcessId', 'ProcessName', 'IpAddress', 'IpPort', 'ImpersonationLevel', 'RestrictedAdminMode', 'TargetOutboundUserName', 'TargetOutboundDomainName', 'VirtualAccount', 'TargetLinkedLogonId', 'ElevatedToken'];
const F4625 = ['SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'TargetUserSid', 'TargetUserName', 'TargetDomainName', 'Status', 'FailureReason', 'SubStatus', 'LogonType', 'LogonProcessName', 'AuthenticationPackageName', 'WorkstationName', 'TransmittedServices', 'LmPackageName', 'KeyLength', 'ProcessId', 'ProcessName', 'IpAddress', 'IpPort'];
const F4688 = ['SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'NewProcessId', 'NewProcessName', 'TokenElevationType', 'ProcessId', 'CommandLine', 'TargetUserSid', 'TargetUserName', 'TargetDomainName', 'TargetLogonId', 'ParentProcessName', 'MandatoryLabel'];
const FUSERMGMT = ['TargetUserName', 'TargetDomainName', 'TargetSid', 'SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId'];
const FGROUP = ['MemberName', 'MemberSid', 'TargetUserName', 'TargetDomainName', 'TargetSid', 'SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'PrivilegeList'];
const GROUP_IDS = [4728, 4729, 4732, 4733, 4756, 4757];
const SUB = d => `Subject:\n\tSecurity ID:\t\t${d.SubjectUserSid}\n\tAccount Name:\t\t${d.SubjectUserName}\n\tAccount Domain:\t\t${d.SubjectDomainName}\n\tLogon ID:\t\t${d.SubjectLogonId}`;
const STATUS_TEXT = { '0xc000006a': 'Unknown user name or bad password.', '0xc0000064': 'Unknown user name or bad password.', '0xc0000234': 'Account locked out.', '0xc0000072': 'Account currently disabled.', '0xc000006d': 'Unknown user name or bad password.' };
const userMsg = (verb, label) => d => `${verb}\n\n${SUB(d)}\n\n${label}:\n\tSecurity ID:\t\t${d.TargetSid}\n\tAccount Name:\t\t${d.TargetUserName}\n\tAccount Domain:\t\t${d.TargetDomainName}`;
const groupMsg = verb => d => `${verb}\n\n${SUB(d)}\n\nMember:\n\tSecurity ID:\t\t${d.MemberSid}\n\tAccount Name:\t\t${d.MemberName}\n\nGroup:\n\tSecurity ID:\t\t${d.TargetSid}\n\tGroup Name:\t\t${d.TargetUserName}\n\tGroup Domain:\t\t${d.TargetDomainName}`;
const DEFS = {
  4624: { task: 'Logon', ok: true, f: F4624, msg: d => `An account was successfully logged on.\n\n${SUB(d)}\n\nLogon Information:\n\tLogon Type:\t\t${d.LogonType}\n\tRestricted Admin Mode:\t-\n\tVirtual Account:\t\tNo\n\tElevated Token:\t\t${d.ElevatedToken === '%%1842' ? 'Yes' : 'No'}\n\nImpersonation Level:\t\tImpersonation\n\nNew Logon:\n\tSecurity ID:\t\t${d.TargetUserSid}\n\tAccount Name:\t\t${d.TargetUserName}\n\tAccount Domain:\t\t${d.TargetDomainName}\n\tLogon ID:\t\t${d.TargetLogonId}\n\tLogon GUID:\t\t${d.LogonGuid}\n\nProcess Information:\n\tProcess ID:\t\t${d.ProcessId}\n\tProcess Name:\t\t${d.ProcessName}\n\nNetwork Information:\n\tWorkstation Name:\t${d.WorkstationName}\n\tSource Network Address:\t${d.IpAddress}\n\tSource Port:\t\t${d.IpPort}\n\nDetailed Authentication Information:\n\tLogon Process:\t\t${d.LogonProcessName}\n\tAuthentication Package:\t${d.AuthenticationPackageName}\n\tTransited Services:\t-\n\tPackage Name (NTLM only):\t${d.LmPackageName}\n\tKey Length:\t\t${d.KeyLength}` },
  4625: { task: 'Logon', ok: false, f: F4625, msg: d => `An account failed to log on.\n\n${SUB(d)}\n\nLogon Type:\t\t\t${d.LogonType}\n\nAccount For Which Logon Failed:\n\tSecurity ID:\t\t${d.TargetUserSid}\n\tAccount Name:\t\t${d.TargetUserName}\n\tAccount Domain:\t\t${d.TargetDomainName}\n\nFailure Information:\n\tFailure Reason:\t\t${STATUS_TEXT[lc(d.SubStatus)] || STATUS_TEXT[lc(d.Status)] || 'Unknown user name or bad password.'}\n\tStatus:\t\t\t${d.Status}\n\tSub Status:\t\t${d.SubStatus}\n\nProcess Information:\n\tCaller Process ID:\t${d.ProcessId}\n\tCaller Process Name:\t${d.ProcessName}\n\nNetwork Information:\n\tWorkstation Name:\t${d.WorkstationName}\n\tSource Network Address:\t${d.IpAddress}\n\tSource Port:\t\t${d.IpPort}\n\nDetailed Authentication Information:\n\tLogon Process:\t\t${d.LogonProcessName}\n\tAuthentication Package:\t${d.AuthenticationPackageName}\n\tPackage Name (NTLM only):\t${d.LmPackageName}\n\tKey Length:\t\t${d.KeyLength}` },
  4634: { task: 'Logoff', ok: true, f: ['TargetUserSid', 'TargetUserName', 'TargetDomainName', 'TargetLogonId', 'LogonType'], msg: d => `An account was logged off.\n\nSubject:\n\tSecurity ID:\t\t${d.TargetUserSid}\n\tAccount Name:\t\t${d.TargetUserName}\n\tAccount Domain:\t\t${d.TargetDomainName}\n\tLogon ID:\t\t${d.TargetLogonId}\n\nLogon Type:\t\t\t${d.LogonType}` },
  4672: { task: 'Special Logon', ok: true, f: ['SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'PrivilegeList'], msg: d => `Special privileges assigned to new logon.\n\n${SUB(d)}\n\nPrivileges:\t\t${String(d.PrivilegeList).split(' ').join('\n\t\t\t')}` },
  4688: { task: 'Process Creation', ok: true, f: F4688, msg: d => `A new process has been created.\n\nCreator ${SUB(d)}\n\nTarget Subject:\n\tSecurity ID:\t\t${d.TargetUserSid}\n\tAccount Name:\t\t${d.TargetUserName}\n\tAccount Domain:\t\t${d.TargetDomainName}\n\tLogon ID:\t\t${d.TargetLogonId}\n\nProcess Information:\n\tNew Process ID:\t\t${d.NewProcessId}\n\tNew Process Name:\t${d.NewProcessName}\n\tToken Elevation Type:\t${d.TokenElevationType}\n\tMandatory Label:\t\t${d.MandatoryLabel}\n\tCreator Process ID:\t${d.ProcessId}\n\tCreator Process Name:\t${d.ParentProcessName}\n\tProcess Command Line:\t${d.CommandLine}` },
  4698: { task: 'Other Object Access Events', ok: true, f: ['SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'TaskName', 'TaskContent'], msg: d => `A scheduled task was created.\n\n${SUB(d)}\n\nTask Information:\n\tTask Name:\t\t${d.TaskName}\n\tTask Content:\t\t${d.TaskContent}` },
  4699: { task: 'Other Object Access Events', ok: true, f: ['SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'TaskName', 'TaskContent'], msg: d => `A scheduled task was deleted.\n\n${SUB(d)}\n\nTask Information:\n\tTask Name:\t\t${d.TaskName}\n\tTask Content:\t\t${d.TaskContent}` },
  4720: { task: 'User Account Management', ok: true, f: FUSERMGMT.concat(['PrivilegeList', 'SamAccountName', 'DisplayName', 'UserPrincipalName']), msg: d => `A user account was created.\n\n${SUB(d)}\n\nNew Account:\n\tSecurity ID:\t\t${d.TargetSid}\n\tAccount Name:\t\t${d.TargetUserName}\n\tAccount Domain:\t\t${d.TargetDomainName}\n\nAttributes:\n\tSAM Account Name:\t${d.SamAccountName}\n\tDisplay Name:\t\t${d.DisplayName}\n\tUser Principal Name:\t${d.UserPrincipalName}` },
  4722: { task: 'User Account Management', ok: true, f: FUSERMGMT, msg: userMsg('A user account was enabled.', 'Target Account') },
  4723: { task: 'User Account Management', ok: true, f: FUSERMGMT.concat(['PrivilegeList']), msg: userMsg("An attempt was made to change an account's password.", 'Target Account') },
  4724: { task: 'User Account Management', ok: true, f: FUSERMGMT, msg: userMsg("An attempt was made to reset an account's password.", 'Target Account') },
  4725: { task: 'User Account Management', ok: true, f: FUSERMGMT, msg: userMsg('A user account was disabled.', 'Target Account') },
  4726: { task: 'User Account Management', ok: true, f: FUSERMGMT.concat(['PrivilegeList']), msg: userMsg('A user account was deleted.', 'Target Account') },
  4728: { task: 'Security Group Management', ok: true, f: FGROUP, msg: groupMsg('A member was added to a security-enabled global group.') },
  4729: { task: 'Security Group Management', ok: true, f: FGROUP, msg: groupMsg('A member was removed from a security-enabled global group.') },
  4732: { task: 'Security Group Management', ok: true, f: FGROUP, msg: groupMsg('A member was added to a security-enabled local group.') },
  4733: { task: 'Security Group Management', ok: true, f: FGROUP, msg: groupMsg('A member was removed from a security-enabled local group.') },
  4756: { task: 'Security Group Management', ok: true, f: FGROUP, msg: groupMsg('A member was added to a security-enabled universal group.') },
  4757: { task: 'Security Group Management', ok: true, f: FGROUP, msg: groupMsg('A member was removed from a security-enabled universal group.') },
  4740: { task: 'User Account Management', ok: true, f: FUSERMGMT, msg: d => `A user account was locked out.\n\n${SUB(d)}\n\nAccount That Was Locked Out:\n\tSecurity ID:\t\t${d.TargetSid}\n\tAccount Name:\t\t${d.TargetUserName}\n\nAdditional Information:\n\tCaller Computer Name:\t${d.TargetDomainName}` },
  4767: { task: 'User Account Management', ok: true, f: FUSERMGMT, msg: userMsg('A user account was unlocked.', 'Target Account') },
  4768: { task: 'Kerberos Authentication Service', ok: true, f: ['TargetUserName', 'TargetDomainName', 'TargetSid', 'ServiceName', 'ServiceSid', 'TicketOptions', 'Status', 'TicketEncryptionType', 'PreAuthType', 'IpAddress', 'IpPort'], msg: d => `A Kerberos authentication ticket (TGT) was requested.\n\nAccount Information:\n\tAccount Name:\t\t${d.TargetUserName}\n\tSupplied Realm Name:\t${d.TargetDomainName}\n\tUser ID:\t\t\t${d.TargetSid}\n\nService Information:\n\tService Name:\t\t${d.ServiceName}\n\tService ID:\t\t${d.ServiceSid}\n\nNetwork Information:\n\tClient Address:\t\t${d.IpAddress}\n\tClient Port:\t\t${d.IpPort}\n\nAdditional Information:\n\tTicket Options:\t\t${d.TicketOptions}\n\tResult Code:\t\t${d.Status}\n\tTicket Encryption Type:\t${d.TicketEncryptionType}\n\tPre-Authentication Type:\t${d.PreAuthType}` },
  4769: { task: 'Kerberos Service Ticket Operations', ok: true, f: ['TargetUserName', 'TargetDomainName', 'ServiceName', 'ServiceSid', 'TicketOptions', 'TicketEncryptionType', 'IpAddress', 'IpPort', 'Status', 'LogonGuid', 'TransmittedServices'], msg: d => `A Kerberos service ticket was requested.\n\nAccount Information:\n\tAccount Name:\t\t${d.TargetUserName}\n\tAccount Domain:\t\t${d.TargetDomainName}\n\tLogon GUID:\t\t${d.LogonGuid}\n\nService Information:\n\tService Name:\t\t${d.ServiceName}\n\tService ID:\t\t${d.ServiceSid}\n\nNetwork Information:\n\tClient Address:\t\t${d.IpAddress}\n\tClient Port:\t\t${d.IpPort}\n\nAdditional Information:\n\tTicket Options:\t\t${d.TicketOptions}\n\tTicket Encryption Type:\t${d.TicketEncryptionType}\n\tFailure Code:\t\t${d.Status}\n\tTransited Services:\t${d.TransmittedServices}` },
  4771: { task: 'Kerberos Authentication Service', ok: false, f: ['TargetUserName', 'TargetSid', 'ServiceName', 'TicketOptions', 'Status', 'PreAuthType', 'IpAddress', 'IpPort', 'CertIssuerName', 'CertSerialNumber', 'CertThumbprint'], msg: d => `Kerberos pre-authentication failed.\n\nAccount Information:\n\tSecurity ID:\t\t${d.TargetSid}\n\tAccount Name:\t\t${d.TargetUserName}\n\nService Information:\n\tService Name:\t\t${d.ServiceName}\n\nNetwork Information:\n\tClient Address:\t\t${d.IpAddress}\n\tClient Port:\t\t${d.IpPort}\n\nAdditional Information:\n\tTicket Options:\t\t${d.TicketOptions}\n\tFailure Code:\t\t${d.Status}\n\tPre-Authentication Type:\t${d.PreAuthType}\n\nCertificate Information:\n\tCertificate Issuer Name:\t\t${d.CertIssuerName}\n\tCertificate Serial Number:\t${d.CertSerialNumber}\n\tCertificate Thumbprint:\t\t${d.CertThumbprint}` },
  4776: { task: 'Credential Validation', ok: true, f: ['PackageName', 'TargetUserName', 'Workstation', 'Status'], msg: d => `The computer attempted to validate the credentials for an account.\n\nAuthentication Package:\t${d.PackageName}\nLogon Account:\t${d.TargetUserName}\nSource Workstation:\t${d.Workstation}\nError Code:\t${d.Status}` },
  5140: { task: 'File Share', ok: true, f: ['SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'ObjectType', 'IpAddress', 'IpPort', 'ShareName', 'ShareLocalPath', 'AccessMask', 'AccessList'], msg: d => `A network share object was accessed.\n\n${SUB(d)}\n\nNetwork Information:\n\tObject Type:\t\t${d.ObjectType}\n\tSource Address:\t\t${d.IpAddress}\n\tSource Port:\t\t${d.IpPort}\n\nShare Information:\n\tShare Name:\t\t${d.ShareName}\n\tShare Path:\t\t${d.ShareLocalPath}\n\nAccess Request Information:\n\tAccess Mask:\t\t${d.AccessMask}\n\tAccesses:\t\t${d.AccessList}` },
  5145: { task: 'Detailed File Share', ok: true, f: ['SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'ObjectType', 'IpAddress', 'IpPort', 'ShareName', 'ShareLocalPath', 'RelativeTargetName', 'AccessMask', 'AccessList', 'AccessReason'], msg: d => `A network share object was checked to see whether client can be granted desired access.\n\n${SUB(d)}\n\nNetwork Information:\n\tObject Type:\t\t${d.ObjectType}\n\tSource Address:\t\t${d.IpAddress}\n\tSource Port:\t\t${d.IpPort}\n\nShare Information:\n\tShare Name:\t\t${d.ShareName}\n\tShare Path:\t\t${d.ShareLocalPath}\n\tRelative Target Name:\t${d.RelativeTargetName}\n\nAccess Request Information:\n\tAccess Mask:\t\t${d.AccessMask}\n\tAccesses:\t\t${d.AccessList}\n\tAccess Check Results:\t${d.AccessReason}` },
  4662: { task: 'Directory Service Access', ok: true, f: ['SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'ObjectServer', 'ObjectType', 'ObjectName', 'OperationType', 'HandleId', 'AccessList', 'AccessMask', 'Properties', 'AdditionalInfo', 'AdditionalInfo2'], msg: d => `An operation was performed on an object.\n\n${SUB(d)}\n\nObject:\n\tObject Server:\t\t${d.ObjectServer}\n\tObject Type:\t\t${d.ObjectType}\n\tObject Name:\t\t${d.ObjectName}\n\tHandle ID:\t\t${d.HandleId}\n\nOperation:\n\tOperation Type:\t\t${d.OperationType}\n\tAccesses:\t\t${d.AccessList}\n\tAccess Mask:\t\t${d.AccessMask}\n\tProperties:\t\t${d.Properties}\n\nAdditional Information:\n\tParameter 1:\t\t${d.AdditionalInfo}\n\tParameter 2:\t\t${d.AdditionalInfo2}` },
  5136: { task: 'Directory Service Changes', ok: true, f: ['OpCorrelationID', 'AppCorrelationID', 'SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'DSName', 'DSType', 'ObjectDN', 'ObjectGUID', 'ObjectClass', 'AttributeLDAPDisplayName', 'AttributeSyntaxOID', 'AttributeValue', 'OperationType'], msg: d => `A directory service object was modified.\n\nSubject:\n\tSecurity ID:\t\t${d.SubjectUserSid}\n\tAccount Name:\t\t${d.SubjectUserName}\n\tAccount Domain:\t\t${d.SubjectDomainName}\n\tLogon ID:\t\t${d.SubjectLogonId}\n\nDirectory Service:\n\tName:\t${d.DSName}\n\tType:\t${d.DSType}\n\nObject:\n\tDN:\t${d.ObjectDN}\n\tGUID:\t${d.ObjectGUID}\n\tClass:\t${d.ObjectClass}\n\nAttribute:\n\tLDAP Display Name:\t${d.AttributeLDAPDisplayName}\n\tSyntax (OID):\t${d.AttributeSyntaxOID}\n\tValue:\t${d.AttributeValue}\n\nOperation:\n\tType:\t${d.OperationType === '%%14674' ? 'Value Added' : 'Value Deleted'}\n\tCorrelation ID:\t${d.OpCorrelationID}\n\tApplication Correlation ID:\t${d.AppCorrelationID}` },
  4663: { task: 'File System', ok: true, f: ['SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId', 'ObjectServer', 'ObjectType', 'ObjectName', 'HandleId', 'AccessList', 'AccessMask', 'ProcessId', 'ProcessName'], msg: d => `An attempt was made to access an object.\n\n${SUB(d)}\n\nObject:\n\tObject Server:\t\t${d.ObjectServer}\n\tObject Type:\t\t${d.ObjectType}\n\tObject Name:\t\t${d.ObjectName}\n\tHandle ID:\t\t${d.HandleId}\n\nProcess Information:\n\tProcess ID:\t\t${d.ProcessId}\n\tProcess Name:\t\t${d.ProcessName}\n\nAccess Request Information:\n\tAccesses:\t\t${d.AccessList}\n\tAccess Mask:\t\t${d.AccessMask}` },
  1102: { task: 'Log clear', ok: true, src: 'Microsoft-Windows-Eventlog', f: ['SubjectUserSid', 'SubjectUserName', 'SubjectDomainName', 'SubjectLogonId'], msg: d => `The audit log was cleared.\nSubject:\n\tSecurity ID:\t${d.SubjectUserSid}\n\tAccount Name:\t${d.SubjectUserName}\n\tDomain Name:\t${d.SubjectDomainName}\n\tLogon ID:\t${d.SubjectLogonId}` },
  7045: { log: 'System', src: 'Service Control Manager', task: 'None', f: ['ServiceName', 'ImagePath', 'ServiceType', 'StartType', 'AccountName'], msg: d => `A service was installed in the system.\n\nService Name:  ${d.ServiceName}\nService File Name:  ${d.ImagePath}\nService Type:  ${d.ServiceType}\nService Start Type:  ${d.StartType}\nService Account:  ${d.AccountName}` },
  7036: { log: 'System', src: 'Service Control Manager', task: 'None', f: ['param1', 'param2'], msg: d => `The ${d.param1} service entered the ${d.param2} state.` },
  4104: { log: 'Microsoft-Windows-PowerShell/Operational', src: 'Microsoft-Windows-PowerShell', task: 'Execute a Remote Command', f: ['MessageNumber', 'MessageTotal', 'ScriptBlockText', 'ScriptBlockId', 'Path'], msg: d => `Creating Scriptblock text (${d.MessageNumber} of ${d.MessageTotal}):\n${d.ScriptBlockText}\n\nScriptBlock ID: ${d.ScriptBlockId}\nPath: ${d.Path}` },
};
IR.DEFS = DEFS;
/* the fields that matter, per event, for the detail view's highlight */
IR.KEYFIELDS = {
  4624: ['TargetUserName', 'TargetDomainName', 'LogonType', 'AuthenticationPackageName', 'WorkstationName', 'IpAddress'], 4625: ['TargetUserName', 'Status', 'SubStatus', 'LogonType', 'WorkstationName', 'ProcessName', 'IpAddress'],
  4634: ['TargetUserName', 'LogonType'], 4672: ['SubjectUserName'], 4688: ['SubjectUserName', 'NewProcessName', 'CommandLine', 'ParentProcessName'],
  4698: ['SubjectUserName', 'TaskName', 'TaskContent'], 4699: ['SubjectUserName', 'TaskName'], 4720: ['TargetUserName', 'SubjectUserName'], 4722: ['TargetUserName', 'SubjectUserName'], 4723: ['TargetUserName', 'SubjectUserName'], 4724: ['TargetUserName', 'SubjectUserName'], 4725: ['TargetUserName', 'SubjectUserName'], 4726: ['TargetUserName', 'SubjectUserName'],
  4728: ['MemberName', 'TargetUserName', 'SubjectUserName'], 4729: ['MemberName', 'TargetUserName', 'SubjectUserName'], 4732: ['MemberName', 'TargetUserName', 'SubjectUserName'], 4733: ['MemberName', 'TargetUserName', 'SubjectUserName'], 4756: ['MemberName', 'TargetUserName', 'SubjectUserName'], 4757: ['MemberName', 'TargetUserName', 'SubjectUserName'], 4740: ['TargetUserName', 'TargetDomainName'], 4767: ['TargetUserName', 'SubjectUserName'],
  4768: ['TargetUserName', 'IpAddress', 'TicketEncryptionType', 'Status'], 4771: ['TargetUserName', 'IpAddress', 'Status'], 4769: ['TargetUserName', 'ServiceName', 'TicketEncryptionType', 'IpAddress'], 4776: ['TargetUserName', 'Workstation', 'Status'],
  5140: ['SubjectUserName', 'ShareName', 'IpAddress'], 5145: ['SubjectUserName', 'ShareName', 'RelativeTargetName', 'IpAddress'], 4662: ['SubjectUserName', 'ObjectName', 'Properties'], 5136: ['SubjectUserName', 'ObjectDN', 'AttributeLDAPDisplayName', 'AttributeValue'],
  4663: ['SubjectUserName', 'ObjectName', 'ProcessName'], 1102: ['SubjectUserName'], 7045: ['ServiceName', 'ImagePath', 'AccountName'], 7036: ['param1', 'param2'], 4104: ['ScriptBlockText'],
};
/* Hebrew one-liners for the viewer's list */
const short = s => String(s == null ? '' : s).replace(/\s+/g, ' ');
const cnOf = s => String(s || '').replace(/^CN=([^,]+).*/i, '$1');
const ip4 = s => String(s == null ? '' : s).replace(/^::ffff:/i, '');
IR.ip4 = ip4;
IR.summary = e => {
  const d = e.data || {};
  switch (e.id) {
    case 4624: return `כניסה (סוג ${d.LogonType}) של ${d.TargetUserName} מ-${d.IpAddress}`;
    case 4625: return `כניסה נכשלה (סוג ${d.LogonType}) ל-${d.TargetUserName} מ-${d.IpAddress} · ${d.SubStatus}`;
    case 4634: return `יציאה של ${d.TargetUserName}`;
    case 4672: return `הרשאות מיוחדות ל-${d.SubjectUserName}`;
    case 4688: return `${d.SubjectUserName} הריץ ${String(d.NewProcessName).split('\\').pop()}: ${short(d.CommandLine).slice(0, 120)}`;
    case 4698: return `${d.SubjectUserName} יצר משימה מתוזמנת ${d.TaskName}`;
    case 4699: return `${d.SubjectUserName} מחק את המשימה ${d.TaskName}`;
    case 4720: return `${d.SubjectUserName} יצר משתמש ${d.TargetUserName}`;
    case 4722: return `${d.SubjectUserName} הפעיל את ${d.TargetUserName}`;
    case 4723: return `${d.TargetUserName} החליף/ה סיסמה`;
    case 4724: return `${d.SubjectUserName} איפס סיסמה ל-${d.TargetUserName}`;
    case 4725: return `${d.SubjectUserName} השבית את ${d.TargetUserName}`;
    case 4726: return `${d.SubjectUserName} מחק את המשתמש ${d.TargetUserName}`;
    case 4728: case 4732: case 4756: return `${d.SubjectUserName} הוסיף את ${cnOf(d.MemberName)} לקבוצה ${d.TargetUserName}`;
    case 4729: case 4733: case 4757: return `${d.SubjectUserName} הסיר את ${cnOf(d.MemberName)} מהקבוצה ${d.TargetUserName}`;
    case 4740: return `החשבון ${d.TargetUserName} ננעל · מקור: ${d.TargetDomainName}`;
    case 4767: return `${d.SubjectUserName} שחרר את הנעילה של ${d.TargetUserName}`;
    case 4768: return `בקשת TGT של ${d.TargetUserName} מ-${ip4(d.IpAddress)} · הצפנה ${d.TicketEncryptionType}`;
    case 4769: return `כרטיס שירות ל-${d.ServiceName} עבור ${String(d.TargetUserName).split('@')[0]} מ-${ip4(d.IpAddress)} · הצפנה ${d.TicketEncryptionType}`;
    case 4771: return `אימות Kerberos נכשל ל-${d.TargetUserName} מ-${ip4(d.IpAddress)} · ${d.Status}`;
    case 4776: return `אימות NTLM ל-${d.TargetUserName} מתחנה ${d.Workstation} · ${d.Status}`;
    case 5140: return `${d.SubjectUserName} ניגש לשיתוף ${d.ShareName} מ-${d.IpAddress}`;
    case 5145: return `${d.SubjectUserName}: ${d.ShareName}\\${d.RelativeTargetName} מ-${d.IpAddress}`;
    case 4662: { const p = String(d.Properties); const right = /1131f6ad/i.test(p) ? 'DS-Replication-Get-Changes-All' : /1131f6aa/i.test(p) ? 'DS-Replication-Get-Changes' : 'Control Access'; return `${d.SubjectUserName}: גישה לאובייקט ב-AD עם הזכות ${right}`; }
    case 5136: return `${d.SubjectUserName} שינה ${d.AttributeLDAPDisplayName} של ${d.ObjectDN}`;
    case 4663: return `${String(d.ProcessName).split('\\').pop()}: ${d.AccessList === '%%4417' ? 'כתיבה ל-' : 'גישה ל-'}${String(d.ObjectName).split('\\').pop()}`;
    case 1102: return `יומן Security נמחק ע״י ${d.SubjectUserName}`;
    case 7045: return `שירות הותקן: ${d.ServiceName} · ${d.ImagePath}`;
    case 7036: return `${d.param1}: ${d.param2}`;
    case 4104: return `סקריפט PowerShell: ${short(d.ScriptBlockText).slice(0, 110)}`;
    case 0: return `${d['cs-method']} ${d['cs-uri-stem']}${d['cs-uri-query'] && d['cs-uri-query'] !== '-' ? '?' + d['cs-uri-query'] : ''} · ${d['sc-status']} · ${d['c-ip']}`;
  }
  return String(e.message || '').split('\n')[0];
};

/* ---------- small helpers for case scripts ---------- */
const hex = (r, n) => '0x' + Array.from({ length: n }, () => r.int(0, 15).toString(16)).join('').replace(/^0+(?=.)/, '');
const guid = r => { const h = n => Array.from({ length: n }, () => r.int(0, 15).toString(16)).join(''); return `{${h(8)}-${h(4)}-${h(4)}-${h(4)}-${h(12)}}`; };
IR.guid = guid; IR.hex = hex; IR.cnOf = cnOf;
const DATE_FIELDS = ['pwdLastSet', 'lastLogon', 'created'];
const IIS_FIELDS = ['date', 'time', 's-ip', 'cs-method', 'cs-uri-stem', 'cs-uri-query', 's-port', 'cs-username', 'c-ip', 'cs(User-Agent)', 'cs(Referer)', 'sc-status', 'sc-substatus', 'sc-win32-status', 'time-taken'];

/* The world for one run: time helpers, the env for the console, and the event list. */
class World {
  constructor(caseDef, seed, day0) {
    this.c = caseDef; this.seed = seed; this.r = rng(seed + ':' + caseDef.id);
    this.day0 = day0; // midnight of the case day, local time
    this.events = []; this.rid = 3800000 + this.r.int(1000, 9000) * 10;
    this.docs = [];   // tagged lines in collected files: { rid, path, line, tag }
    this.iisFiles = {};
    const env = this.env = PSX.buildEnv();
    env.host = 'SOC01'; env.evMulti = true; env.events = this.events; env.irHosts = HOSTS; env.isAdmin = true;
    env.policy = { threshold: 5, duration: 15, window: 15 };
    this.alignDates();
    this.addStaff();
  }
  /* t(h, m, s, dayOffset): a time on the case day */
  t(h, m, s, dayOffset) { const d = new Date(this.day0); d.setDate(d.getDate() + (dayOffset || 0)); d.setHours(h, m || 0, s || 0, 0); return d; }
  at(base, minutes, seconds) { return new Date(base.getTime() + (minutes || 0) * 6e4 + (seconds || 0) * 1e3); }
  user(sam) { return this.env.users.find(u => lc(u.sam) === lc(sam)) || null; }
  group(name) { return this.env.groups.find(g => lc(g.name) === lc(name)) || null; }
  sid(sam) { const u = this.user(sam); if (u) return u.sid; const c = this.env.computers.find(x => lc(x.sam) === lc(sam)); return c ? c.sid : 'S-1-0-0'; }
  ip(host) { return (HOSTS[host] || {}).ip || (STAFF.find(s => s[1] === host) || [])[2] || (this.env.computers.find(c => c.name === host) || {}).ip || '-'; }
  /* the training domain's dates are relative to today; move them so they are relative to the case day */
  alignDates() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const delta = this.day0 - today.getTime(); if (!delta) return;
    for (const list of [this.env.users, this.env.computers]) for (const o of list) for (const f of DATE_FIELDS) if (o[f] instanceof Date) o[f] = new Date(o[f].getTime() + delta);
  }
  addStaff() {
    const env = this.env, r = this.r;
    for (const [sam, [display, dept]] of Object.entries(EXTRA_STAFF)) {
      if (this.user(sam)) continue;
      const groups = (dept === 'Operations' ? [] : [dept + '-Users']).concat(['All-Staff']);
      env.users.push({ kind: 'user', sam, name: sam, display, ou: `OU=${dept},OU=Staff,DC=corp,DC=local`, enabled: true, locked: false, pwdNeverExpires: false, pwdLastSet: new Date(this.day0 - r.int(10, 80) * 864e5), lastLogon: null, created: new Date(this.day0 - r.int(200, 900) * 864e5), badPwdCount: 0, memberOf: groups, mustChange: false, description: '', title: '', department: dept, manager: null, mail: sam + '@corp.local', admin: false, spn: [], enc: null });
    }
    if (!this.user(MSOL)) env.users.push({ kind: 'user', sam: MSOL, name: MSOL, display: MSOL, ou: 'CN=Users', enabled: true, locked: false, pwdNeverExpires: true, pwdLastSet: new Date(this.day0 - 300 * 864e5), lastLogon: new Date(this.day0), created: new Date(this.day0 - 700 * 864e5), badPwdCount: 0, memberOf: [], mustChange: false, description: 'Account created by Microsoft Azure Active Directory Connect with installation identifier 8f2c41d07b3e4a6b9d1e2f3a4b5c6d7e running on computer AADC01 configured to synchronize to tenant corp.onmicrosoft.com. This account must have directory replication permissions in the local Active Directory and write permission on certain attributes to enable Hybrid Deployment.', title: '', department: '', manager: null, mail: null, admin: false, spn: [], enc: null });
    env.users.forEach((u, i) => { if (!u.dn) u.dn = 'CN=' + u.display + ',' + (u.ou.startsWith('CN=') ? u.ou + ',DC=corp,DC=local' : u.ou); if (!u.upn) u.upn = u.sam + '@corp.local'; if (!u.sid) u.sid = SIDP + (1300 + i); if (!u.guid) u.guid = guid(r).slice(1, -1); });
    /* staff log on every working day; nobody is locked out when the case opens */
    for (const [sam] of STAFF) { const u = this.user(sam); if (u) { u.lastLogon = new Date(this.day0 - 864e5 + 8 * 36e5 + r.int(0, 3600) * 1e3); u.locked = false; u.badPwdCount = 0; } }
    /* group membership is kept on both sides */
    for (const g of env.groups) for (const m of g.members) { const u = this.user(m); if (u && !u.memberOf.some(x => lc(x) === lc(g.name))) u.memberOf.push(g.name); }
    for (const u of env.users) for (const gname of u.memberOf) { const g = this.group(gname); if (g && !g.members.some(m => lc(m) === lc(u.sam))) g.members.push(u.sam); }
    /* every host the cases mention exists in AD, with the address the logs use */
    const have = new Set(env.computers.map(c => c.name));
    const add = (name, ip, os, ou, desc) => { if (have.has(name)) return; have.add(name); env.computers.push({ kind: 'computer', sam: name + '$', name, enabled: true, os, osVer: /Server/.test(os) ? '10.0 (20348)' : '10.0 (22631)', lastLogon: new Date(this.day0), pwdLastSet: new Date(this.day0 - 20 * 864e5), memberOf: [], dns: name + '.corp.local', ip, created: new Date(this.day0 - 500 * 864e5), description: desc || '', ou, dn: `CN=${name},${ou}`, sid: SIDP + (1500 + env.computers.length), guid: guid(r).slice(1, -1) }); };
    for (const [n, h] of Object.entries(HOSTS)) add(n, h.ip, 'Windows Server 2022 Standard', /^DC/.test(n) ? 'OU=Domain Controllers,DC=corp,DC=local' : 'OU=Servers,DC=corp,DC=local', h.role);
    for (const [, ws, ip] of STAFF) add(ws, ip, 'Windows 11 Enterprise', 'OU=Workstations,DC=corp,DC=local', '');
    for (const [, ws, ip] of STAFF) { const c = env.computers.find(x => x.name === ws); if (c) c.ip = ip; }
    this.file('C:\\IR\\README.txt', 'IR kit: logs and files collected for this investigation.\r\nForwarded logs:  Get-WinEvent -LogName ForwardedEvents\r\nOther hosts:     Get-WinEvent -ComputerName <host> -LogName Security\r\nCollected files: Get-ChildItem C:\\IR -Recurse\r\n');
  }
  /* emit(id, host, time, fields, tag): one event. Missing common fields are filled in. */
  emit(id, host, time, fields, tag, opts) {
    const def = DEFS[id]; if (!def) throw new Error('no event definition for ' + id);
    const d = {}, r = this.r;
    for (const f of def.f) d[f] = '-';
    if ('SubjectDomainName' in d) d.SubjectDomainName = DOMAIN;
    if ('TargetDomainName' in d) d.TargetDomainName = DOMAIN;
    if (id === 4688) Object.assign(d, { TargetUserSid: 'S-1-0-0', TargetUserName: '-', TargetDomainName: '-', TargetLogonId: '0x0', TokenElevationType: '%%1938', MandatoryLabel: 'S-1-16-8192' });
    if (id === 4625) d.TargetUserSid = 'S-1-0-0'; // failed logons name no account SID
    if (id === 4771) Object.assign(d, { ServiceName: 'krbtgt/CORP', TicketOptions: '0x40810010', PreAuthType: '2', CertIssuerName: '', CertSerialNumber: '', CertThumbprint: '' });
    Object.assign(d, fields || {});
    if (d.SubjectUserSid === '-' && d.SubjectUserName && d.SubjectUserName !== '-') d.SubjectUserSid = this.sid(d.SubjectUserName);
    if ('TargetUserSid' in d && d.TargetUserSid === '-' && d.TargetUserName && d.TargetUserName !== '-') d.TargetUserSid = this.sid(String(d.TargetUserName).split('@')[0]);
    if ('TargetSid' in d && d.TargetSid === '-') d.TargetSid = GROUP_IDS.includes(id) ? (this.group(d.TargetUserName) || {}).sid || 'S-1-0-0' : this.sid(d.TargetUserName);
    if ('MemberSid' in d && d.MemberSid === '-') { const u = this.env.users.find(x => x.dn === d.MemberName) || this.user(cnOf(d.MemberName)); d.MemberSid = u ? u.sid : 'S-1-0-0'; }
    if ('SubjectLogonId' in d && d.SubjectLogonId === '-') d.SubjectLogonId = hex(r, 7);
    if ('TargetLogonId' in d && d.TargetLogonId === '-') d.TargetLogonId = hex(r, 7);
    if ((id === 4768 || id === 4769 || id === 4771) && /^\d+\.\d+\.\d+\.\d+$/.test(d.IpAddress)) d.IpAddress = '::ffff:' + d.IpAddress;
    if ('IpPort' in d && d.IpPort === '-' && d.IpAddress && d.IpAddress !== '-') d.IpPort = String(r.int(49152, 65000));
    if (id === 4624 || id === 4625) { if (d.KeyLength === '-') d.KeyLength = '0'; if (d.ProcessId === '-') d.ProcessId = '0x0'; if (d.LmPackageName === '-' && d.AuthenticationPackageName === 'NTLM') d.LmPackageName = 'NTLM V2'; }
    if (id === 4624) { if (d.LogonGuid === '-') d.LogonGuid = d.AuthenticationPackageName === 'Kerberos' ? guid(r) : '{00000000-0000-0000-0000-000000000000}'; if (d.ElevatedToken === '-') d.ElevatedToken = '%%1843'; if (d.ImpersonationLevel === '-') d.ImpersonationLevel = '%%1833'; if (d.VirtualAccount === '-') d.VirtualAccount = '%%1843'; if (d.TargetLinkedLogonId === '-') d.TargetLinkedLogonId = '0x0'; if (d.RestrictedAdminMode === '-' && d.LogonType === '10') d.RestrictedAdminMode = '%%1843'; }
    if (id === 4688) { if (d.NewProcessId === '-') d.NewProcessId = hex(r, 4); if (d.ProcessId === '-') d.ProcessId = hex(r, 4); }
    if (id === 4776 && d.PackageName === '-') d.PackageName = 'MICROSOFT_AUTHENTICATION_PACKAGE_V1_0';
    const log = def.log || 'Security';
    const fwd = opts && opts.fwd != null ? opts.fwd : !!(HOSTS[host] && HOSTS[host].fwd);
    const e = { rid: this.rid++, log, id, level: (opts && opts.level) || (id === 4104 && tag ? 'Warning' : id === 4104 ? 'Verbose' : 'Information'), source: def.src || SEC, task: def.task, kw: log === 'Security' && id !== 1102 ? (def.ok === false ? 'Audit Failure' : 'Audit Success') : null, time, machine: host, fwd, data: d, names: def.f, tag: tag || null };
    e.message = def.msg(d);
    this.events.push(e);
    return e;
  }
  /* an IIS W3C log line (IIS writes times in UTC) */
  iis(host, time, f, tag) {
    const iso = new Date(time.getTime()).toISOString();
    const d = Object.assign({ date: iso.slice(0, 10), time: iso.slice(11, 19), 's-ip': this.ip(host), 'cs-method': 'GET', 'cs-uri-stem': '/', 'cs-uri-query': '-', 's-port': '443', 'cs-username': '-', 'c-ip': '-', 'cs(User-Agent)': 'Mozilla/5.0+(Windows+NT+10.0;+Win64;+x64)', 'cs(Referer)': '-', 'sc-status': '200', 'sc-substatus': '0', 'sc-win32-status': '0', 'time-taken': String(this.r.int(15, 400)) }, f);
    const line = IIS_FIELDS.map(k => d[k]).join(' ');
    const e = { rid: this.rid++, log: 'IIS', id: 0, level: 'Information', source: 'W3SVC1', task: 'HTTP', kw: null, time, machine: host, fwd: false, data: d, names: IIS_FIELDS, tag: tag || null, line, message: line };
    this.events.push(e);
    return e;
  }
  /* files the IR kit copied to C:\IR\... */
  file(path, text) {
    const env = this.env, parts = path.split('\\');
    for (let i = 1; i < parts.length; i++) { const dir = parts.slice(0, i).join('\\'); const key = /^[A-Z]:$/i.test(dir) ? dir + '\\' : dir; if (!env.fs[key]) env.fs[key] = { dir: true }; }
    env.fs[path] = { content: text, mtime: new Date(this.day0), size: text.length };
  }
  /* a collected text file whose lines may carry clue tags: lines = [text | [text, tag]] */
  doc(path, lines) {
    const out = [];
    for (const l of lines) { const [text, tag] = Array.isArray(l) ? l : [l, null]; out.push(text); if (tag) this.docs.push({ rid: this.rid++, path, line: text, tag }); }
    this.file(path, out.join('\r\n') + '\r\n');
  }
  /* IIS writes one log a day (by UTC date): C:\IR\<host>\u_exYYMMDD.log */
  iisFile(host, on) {
    if (on) this.iisFiles[host] = true; if (!this.iisFiles[host]) return;
    const byDate = new Map();
    for (const e of this.events.filter(x => x.log === 'IIS' && x.machine === host).sort((a, b) => a.time - b.time || a.rid - b.rid)) { if (!byDate.has(e.data.date)) byDate.set(e.data.date, []); byDate.get(e.data.date).push(e); }
    for (const [date, lines] of byDate) {
      const head = `#Software: Microsoft Internet Information Services 10.0\r\n#Version: 1.0\r\n#Date: ${date} 00:00:00\r\n#Fields: ${IIS_FIELDS.join(' ')}\r\n`;
      this.file(`C:\\IR\\${host}\\u_ex${date.slice(2, 4)}${date.slice(5, 7)}${date.slice(8, 10)}.log`, head + lines.map(e => e.line).join('\r\n') + '\r\n');
    }
  }
  /* collected .evtx copies, readable with Get-WinEvent -Path */
  evtx(host) { for (const n of ['Security', 'System', 'Microsoft-Windows-PowerShell%4Operational']) this.file(`C:\\IR\\${host}\\${n}.evtx`, '[EVTX: Get-WinEvent -Path]'); }
  addMember(group, sam) { const g = this.group(group), u = this.user(sam); if (g && !g.members.some(m => lc(m) === lc(sam))) g.members.push(u ? u.sam : sam); if (u && !u.memberOf.some(m => lc(m) === lc(group))) u.memberOf.push(g ? g.name : group); }
  addUser(o) {
    const u = Object.assign({ kind: 'user', enabled: true, locked: false, pwdNeverExpires: false, pwdLastSet: new Date(this.day0), lastLogon: null, created: new Date(this.day0), badPwdCount: 0, memberOf: [], mustChange: false, description: '', title: '', department: '', manager: null, mail: null, admin: false, spn: [], enc: null, ou: 'CN=Users' }, o);
    u.name = u.name || u.sam; u.display = u.display || u.sam; u.dn = u.dn || 'CN=' + u.display + ',' + (u.ou.startsWith('CN=') ? u.ou + ',DC=corp,DC=local' : u.ou); u.upn = u.sam + '@corp.local'; u.sid = u.sid || SIDP + (1400 + this.env.users.length); u.guid = u.guid || guid(this.r).slice(1, -1);
    this.env.users.push(u); for (const g of u.memberOf) { const gg = this.group(g); if (gg && !gg.members.includes(u.sam)) gg.members.push(u.sam); }
    return u;
  }

  /* ----- normal activity: what an ordinary day in corp.local looks like in the logs ----- */
  noise(fromDay, toTime, opts) {
    opts = opts || {}; const r = this.r, skip = new Set((opts.skipUsers || []).map(lc));
    const end = toTime.getTime();
    for (let day = fromDay; ; day++) {
      const dayDate = this.t(0, 0, 0, day); if (dayDate.getTime() > end) break;
      const dow = dayDate.getDay(), workday = dow !== 5 && dow !== 6; // Israel: Friday-Saturday weekend
      for (const [sam, ws, ip] of STAFF) {
        const u = this.user(sam);
        if (skip.has(sam) || !u || !u.enabled) continue;
        if (!workday && !r.chance(0.08)) continue;
        const startMin = r.int(7 * 60 + 30, 9 * 60 + 40), endMin = r.int(16 * 60 + 15, 19 * 60);
        const T = m => this.t(Math.floor(m / 60), m % 60, r.int(0, 59), day);
        if (T(startMin).getTime() > end) continue;
        const dept = u.department || 'Public';
        if (r.chance(0.07)) this.emit(4625, ws, T(startMin - 1), { SubjectUserSid: 'S-1-5-18', SubjectUserName: ws + '$', TargetUserName: sam, Status: '0xc000006d', FailureReason: '%%2313', SubStatus: '0xc000006a', LogonType: '2', LogonProcessName: 'User32', AuthenticationPackageName: 'Negotiate', WorkstationName: ws, ProcessName: 'C:\\Windows\\System32\\svchost.exe', IpAddress: '127.0.0.1', IpPort: '0' });
        this.emit(4768, 'DC01', T(startMin), { TargetUserName: sam, ServiceName: 'krbtgt', ServiceSid: this.sid('krbtgt'), TicketOptions: '0x40810010', Status: '0x0', TicketEncryptionType: '0x12', PreAuthType: '2', IpAddress: ip });
        let m = startMin + r.int(1, 4);
        for (const svc of ['DC01', 'FS01', 'MBX2', 'WEB01']) {
          if (svc === 'WEB01' && !r.chance(0.3)) continue;
          if (T(m).getTime() > end) break;
          this.emit(4769, 'DC01', T(m), { TargetUserName: sam + '@CORP.LOCAL', TargetDomainName: 'CORP.LOCAL', ServiceName: svc + '$', ServiceSid: this.sid(svc + '$'), TicketOptions: '0x40810000', TicketEncryptionType: '0x12', IpAddress: ip, Status: '0x0', LogonGuid: guid(r), TransmittedServices: '-' });
          m += r.int(0, 2);
        }
        /* file server sessions through the day */
        for (let k = 0, n = r.int(2, 4); k < n; k++) {
          const at = startMin + 5 + Math.floor((endMin - startMin - 10) * k / 4) + r.int(0, 20); if (T(at).getTime() > end) break;
          const lid = hex(r, 7), sh = r.chance(0.8) ? (SHARES[dept] || SHARES.Public) : SHARES.Public;
          this.emit(4624, 'FS01', T(at), { SubjectUserSid: 'S-1-0-0', SubjectUserName: '-', SubjectDomainName: '-', SubjectLogonId: '0x0', TargetUserName: sam, TargetLogonId: lid, LogonType: '3', LogonProcessName: 'Kerberos', AuthenticationPackageName: 'Kerberos', WorkstationName: '-', IpAddress: ip });
          this.emit(5140, 'FS01', T(at), { SubjectUserName: sam, SubjectLogonId: lid, ObjectType: 'File', IpAddress: ip, ShareName: sh[0], ShareLocalPath: '\\??\\' + sh[1], AccessMask: '0x1', AccessList: '%%4416' });
          const off = T(at + r.int(20, 90)); if (off.getTime() <= end) this.emit(4634, 'FS01', off, { TargetUserName: sam, TargetLogonId: lid, LogonType: '3' });
        }
        /* Outlook on the workstation talks to Exchange */
        if (T(startMin + 3).getTime() <= end) this.emit(4624, 'MBX2', T(startMin + 3), { SubjectUserSid: 'S-1-0-0', SubjectUserName: '-', SubjectDomainName: '-', SubjectLogonId: '0x0', TargetUserName: sam, LogonType: '3', LogonProcessName: 'Kerberos', AuthenticationPackageName: 'Kerberos', WorkstationName: '-', IpAddress: ip });
      }
      /* the admin's daily check on DC01 */
      const adm = this.t(10, r.int(0, 50), r.int(0, 59), day);
      if (workday && adm.getTime() <= end && !opts.noAdmin) {
        this.emit(4624, 'DC01', adm, { SubjectUserSid: 'S-1-0-0', SubjectUserName: '-', SubjectDomainName: '-', SubjectLogonId: '0x0', TargetUserName: 'shimi.admin', LogonType: '10', LogonProcessName: 'User32', AuthenticationPackageName: 'Negotiate', WorkstationName: 'WS-IT-01', IpAddress: '192.168.30.54', ElevatedToken: '%%1842' });
        this.emit(4672, 'DC01', adm, { SubjectUserName: 'shimi.admin', PrivilegeList: 'SeSecurityPrivilege SeBackupPrivilege SeRestorePrivilege SeTakeOwnershipPrivilege SeDebugPrivilege SeSystemEnvironmentPrivilege SeLoadDriverPrivilege SeImpersonatePrivilege SeDelegateSessionUserImpersonatePrivilege SeEnableDelegationPrivilege' });
        const sb = this.at(adm, 4); if (sb.getTime() <= end) this.emit(4104, 'DC01', sb, { MessageNumber: '1', MessageTotal: '1', ScriptBlockText: r.pick(['Get-ADUser -Filter {Enabled -eq $false} -SearchBase "OU=Staff,DC=corp,DC=local" | Select Name,LastLogonDate', 'Get-Service | Where-Object Status -eq Stopped', 'repadmin /replsummary', 'Get-ADReplicationFailure -Target DC02', 'Get-DhcpServerv4ScopeStatistics -ComputerName DC01']), ScriptBlockId: guid(r).slice(1, -1), Path: '' });
      }
      /* service accounts: SQL renews its ticket from SQL01, the backup runs at night */
      for (const h of [2, 12, 22]) { const tt = this.t(h, r.int(0, 10), r.int(0, 59), day); if (tt.getTime() <= end) this.emit(4768, 'DC01', tt, { TargetUserName: 'svc-sql', ServiceName: 'krbtgt', ServiceSid: this.sid('krbtgt'), TicketOptions: '0x40810010', Status: '0x0', TicketEncryptionType: '0x12', PreAuthType: '2', IpAddress: HOSTS.SQL01.ip }); }
      const bk = this.t(1, r.int(0, 8), r.int(0, 59), day);
      if (bk.getTime() <= end && !opts.noBackup) {
        const lid = hex(r, 7);
        this.emit(4768, 'DC01', bk, { TargetUserName: 'svc-backup', ServiceName: 'krbtgt', ServiceSid: this.sid('krbtgt'), TicketOptions: '0x40810010', Status: '0x0', TicketEncryptionType: '0x12', PreAuthType: '2', IpAddress: HOSTS.BKP01.ip });
        this.emit(4624, 'FS01', this.at(bk, 0, 20), { SubjectUserSid: 'S-1-0-0', SubjectUserName: '-', SubjectDomainName: '-', SubjectLogonId: '0x0', TargetUserName: 'svc-backup', TargetLogonId: lid, LogonType: '3', LogonProcessName: 'Kerberos', AuthenticationPackageName: 'Kerberos', WorkstationName: '-', IpAddress: HOSTS.BKP01.ip });
        this.emit(5140, 'FS01', this.at(bk, 0, 21), { SubjectUserName: 'svc-backup', SubjectLogonId: lid, ObjectType: 'File', IpAddress: HOSTS.BKP01.ip, ShareName: '\\\\*\\E$', ShareLocalPath: '\\??\\E:\\', AccessMask: '0x1', AccessList: '%%4416' });
        const bkEnd = this.at(bk, r.int(70, 110)); if (bkEnd.getTime() <= end) this.emit(4634, 'FS01', bkEnd, { TargetUserName: 'svc-backup', TargetLogonId: lid, LogonType: '3' });
      }
      /* Entra Connect password hash sync: the MSOL_ account replicates from DC01 every 30 minutes (normal) */
      for (let mm = 0; mm < 24 * 60; mm += 30) {
        const tt = this.t(Math.floor(mm / 60), mm % 60 + r.int(0, 2), r.int(0, 59), day); if (tt.getTime() > end) break;
        this.emit(4662, 'DC01', tt, { SubjectUserName: MSOL, ObjectServer: 'DS', ObjectType: '%{19195a5b-6da0-11d0-afd3-00c04fd930c9}', ObjectName: '%{5e8b4a52-6f1c-4b8e-9d55-1c7e0a6b8f21}', OperationType: 'Object Access', HandleId: '0x0', AccessList: '%%7688', AccessMask: '0x100', Properties: '%%7688\n\t\t{1131f6ad-9c07-11d1-f79f-00c04fc2dcd2}\n\t{19195a5b-6da0-11d0-afd3-00c04fd930c9}', AdditionalInfo: '-', AdditionalInfo2: '' });
      }
      /* DC02 replicates from DC01 (normal) */
      for (let hh = 0; hh < 24; hh += 3) { const tt = this.t(hh, r.int(0, 59), r.int(0, 59), day); if (tt.getTime() > end) break; this.emit(4662, 'DC01', tt, { SubjectUserName: 'DC02$', ObjectServer: 'DS', ObjectType: '%{19195a5b-6da0-11d0-afd3-00c04fd930c9}', ObjectName: '%{5e8b4a52-6f1c-4b8e-9d55-1c7e0a6b8f21}', OperationType: 'Object Access', HandleId: '0x0', AccessList: '%%7688', AccessMask: '0x100', Properties: '%%7688\n\t\t{1131f6aa-9c07-11d1-f79f-00c04fc2dcd2}\n\t{19195a5b-6da0-11d0-afd3-00c04fd930c9}', AdditionalInfo: '-', AdditionalInfo2: '' }); }
      /* System log chatter */
      for (const h of ['DC01', 'FS01', 'MBX2', 'RDS01']) { const tt = this.t(3, r.int(0, 50), r.int(0, 59), day); if (tt.getTime() <= end) { this.emit(7036, h, tt, { param1: 'Windows Update', param2: 'running' }); const t2 = this.at(tt, r.int(5, 20)); if (t2.getTime() <= end) this.emit(7036, h, t2, { param1: 'Windows Update', param2: 'stopped' }); } }
    }
  }
  /* the analyst signs in to SOC01 when the case opens */
  analystLogon(time) {
    const lid = hex(this.r, 7);
    this.emit(4624, 'SOC01', time, { SubjectUserSid: 'S-1-5-18', SubjectUserName: 'SOC01$', SubjectLogonId: '0x3e7', TargetUserName: ANALYST.sam, TargetLogonId: lid, LogonType: '2', LogonProcessName: 'User32', AuthenticationPackageName: 'Negotiate', WorkstationName: 'SOC01', ProcessName: 'C:\\Windows\\System32\\svchost.exe', IpAddress: '127.0.0.1', IpPort: '0', ElevatedToken: '%%1842' });
    this.emit(4672, 'SOC01', time, { SubjectUserName: ANALYST.sam, SubjectLogonId: lid, PrivilegeList: 'SeSecurityPrivilege SeBackupPrivilege SeRestorePrivilege SeDebugPrivilege' });
  }
  sortEvents() { this.events.sort((a, b) => a.time - b.time || a.rid - b.rid); }
}
IR.World = World;

/* ---------- one investigation ---------- */
const FOCUS = 60; // a result of up to this many rows counts as "looked at"
IR.FOCUS = FOCUS;
const isO = v => v !== null && typeof v === 'object';
const snapUser = u => { const o = {}; for (const [k, v] of Object.entries(u)) o[k] = v instanceof Date ? { $d: v.toISOString() } : v; return o; };
const reviveUser = o => { const u = {}; for (const [k, v] of Object.entries(o)) u[k] = v && typeof v === 'object' && !Array.isArray(v) && v.$d ? new Date(v.$d) : v; return u; };

class Run {
  /* state: what to restore (from toJSON); otherwise a new run with a fresh seed */
  constructor(caseDef, state, now) {
    this.c = caseDef; now = now || Date.now();
    const s = state || {};
    this.seed = s.seed || ('s' + (Math.floor(now % 1e9) + Math.floor(Math.random() * 1e6)).toString(36));
    if (s.day0) this.day0 = s.day0;
    else { const [ah, am] = caseDef.alertAt; const d = new Date(now); d.setHours(ah, am, 0, 0); if (d.getTime() > now) d.setDate(d.getDate() - 1); d.setHours(0, 0, 0, 0); this.day0 = d.getTime(); }
    const w = this.w = new World(caseDef, this.seed, this.day0);
    this.alertTime = w.t(caseDef.alertAt[0], caseDef.alertAt[1], 0).getTime();
    this.v = caseDef.vars ? caseDef.vars(w.r, w) : {};
    caseDef.build(w, this.v);
    w.analystLogon(new Date(this.alertTime + 2 * 6e4));
    w.sortEvents();
    this.initAD = { users: new Map(w.env.users.map(u => [lc(u.sam), JSON.stringify(snapUser(u))])), groups: new Map(w.env.groups.map(g => [g.name, g.members.join('|')])) };
    /* state */
    this.minutes = s.minutes || 0;
    this.seen = s.seen || {};              // clue key -> [rid, ...]
    this.found = s.found || {};            // clue key -> { m, via }
    this.hints = s.hints || {};            // clue key -> level used (1 or 2)
    this.findings = s.findings || null;    // { answers, result, right, total }
    this.actions = s.actions || [];        // [{ id, m }] for the button actions
    this.flags = s.flags || {};            // facts set during the run (password resets, phone updated...)
    this.round = s.round || 1;
    this.returned = s.returned || [];      // keys of the attacker's returns
    this.impact = s.impact || null;        // the deadline's outcome
    this.phase = s.phase || 'investigate'; // investigate -> respond -> done
    this.startedAt = s.startedAt || now; this.finishedAt = s.finishedAt || null;
    this.log = s.log || [];                // response journal
    this.result = s.result || null;
    this.cmds = s.cmds || 0; this.queries = s.queries || 0;
    this.skipped = s.skipped || 0;         // minutes that passed without the analyst (waiting for the attacker, the deadline)
    this.extra = [];
    w.env.now = () => new Date(this.simNow());
    /* re-apply what happened after the start: new events, then the AD as it was saved */
    for (const e of s.extra || []) this.addEvent(e);
    if (s.ad) this.restoreAD(s.ad);
    if (s.rid && s.rid > w.rid) w.rid = s.rid;
    this.prevAD = this.adState();
    if (!state) for (const k of caseDef.autoFound || []) this.found[k] = { m: 0, via: 'alert' };
  }
  get env() { return this.w.env; }
  get events() { return this.w.events; }
  simNow() { return this.alertTime + (3 + this.minutes) * 6e4; }
  clue(key) { return this.c.clues.find(k => k.key === key); }
  /* ---- time ---- */
  tick(n) {
    if (this.phase === 'done') return;
    this.minutes += n;
    if (this.c.deadline && !this.impact && this.minutes >= this.c.deadline.minutes) this.resolveDeadline();
  }
  resolveDeadline() {
    const dl = this.c.deadline, prevented = !!dl.prevented(this);
    this.impact = { prevented, at: dl.minutes };
    if (!prevented) { const back = this.minutes; this.minutes = dl.minutes - 3; for (const e of dl.impact(this) || []) this.addEvent(e); this.minutes = back; this.journal('impact', dl.impactText); }
    else this.journal('ok', dl.savedText);
  }
  minutesLeft() { return this.c.deadline && !this.impact ? Math.max(0, this.c.deadline.minutes - this.minutes) : null; }
  journal(kind, text, title) { this.log.push(title ? { m: this.minutes, kind, text, title } : { m: this.minutes, kind, text }); }
  /* an event produced during the run (attacker returns, impact, the analyst's own changes), as a saved spec */
  /* minutesFromNow 0 is "just now" (the analyst's own change): a few seconds before the clock, so it is already visible */
  evTime(minutesFromNow) { const r = this.w.r; return new Date(this.simNow() + minutesFromNow * 6e4 + (minutesFromNow > 0 ? r.int(0, 50) : -r.int(3, 40)) * 1e3); }
  ev(id, host, minutesFromNow, fields, tag, opts) {
    const w = this.w; const t = this.evTime(minutesFromNow);
    const e = w.emit(id, host, t, fields, tag, opts); w.events.splice(w.events.indexOf(e), 1);
    return { rid: e.rid, log: e.log, id: e.id, level: e.level, source: e.source, task: e.task, kw: e.kw, time: e.time.toISOString(), machine: e.machine, fwd: e.fwd, data: e.data, tag: e.tag };
  }
  iisEv(host, minutesFromNow, f, tag) {
    const w = this.w; const t = this.evTime(minutesFromNow);
    const e = w.iis(host, t, f, tag); w.events.splice(w.events.indexOf(e), 1);
    return { rid: e.rid, log: 'IIS', id: 0, level: e.level, source: e.source, task: e.task, kw: null, time: e.time.toISOString(), machine: host, fwd: false, data: e.data, tag: e.tag, line: e.line };
  }
  addEvent(spec) {
    const w = this.w;
    if (w.events.some(x => x.rid === spec.rid)) return;
    const e = Object.assign({}, spec, { time: new Date(spec.time) });
    e.names = e.log === 'IIS' ? IIS_FIELDS : (DEFS[e.id] || {}).f || Object.keys(e.data || {});
    e.message = e.log === 'IIS' ? e.line : DEFS[e.id].msg(e.data);
    w.events.push(e); w.sortEvents();
    if (e.rid >= w.rid) w.rid = e.rid + 1;
    if (e.log === 'IIS') w.iisFile(e.machine);
    this.extra.push(Object.assign({}, spec, { time: e.time.toISOString() }));
  }
  /* ---- the AD, and the analyst's changes to it as events in DC01's log ---- */
  adState() {
    const users = {}; for (const u of this.env.users) users[lc(u.sam)] = { sam: u.sam, enabled: u.enabled, locked: !!u.locked, pwd: u.pwdLastSet ? new Date(u.pwdLastSet).getTime() : 0, dn: u.dn, sid: u.sid };
    const groups = {}; for (const g of this.env.groups) groups[g.name] = { scope: g.scope, members: g.members.map(lc) };
    return { users, groups };
  }
  /* after each console command: whatever changed in AD is written to DC01's Security log */
  syncAD() {
    const before = this.prevAD, after = this.adState(), A = ANALYST.sam, changes = [];
    const ev = (id, f) => { this.addEvent(this.ev(id, 'DC01', 0, Object.assign({ SubjectUserName: A }, f))); changes.push(id); };
    for (const [k, u] of Object.entries(after.users)) {
      const b = before.users[k];
      if (!b) { ev(4720, { TargetUserName: u.sam, SamAccountName: u.sam, DisplayName: u.sam, UserPrincipalName: u.sam + '@corp.local', PrivilegeList: '-' }); continue; }
      if (b.enabled && !u.enabled) ev(4725, { TargetUserName: u.sam });
      if (!b.enabled && u.enabled) ev(4722, { TargetUserName: u.sam });
      if (b.locked && !u.locked) ev(4767, { TargetUserName: u.sam });
      if (u.pwd !== b.pwd) { ev(4724, { TargetUserName: u.sam }); this.flags['pwd:' + k] = (this.flags['pwd:' + k] || 0) + 1; this.flags['pwdAt:' + k] = this.minutes; }
    }
    for (const [k, b] of Object.entries(before.users)) if (!after.users[k]) { ev(4726, { TargetUserName: b.sam, TargetSid: b.sid, PrivilegeList: '-' }); this.flags['del:' + k] = true; }
    for (const [name, g] of Object.entries(after.groups)) {
      const b = before.groups[name]; if (!b) continue;
      const kind = g.scope === 'DomainLocal' ? [4732, 4733] : g.scope === 'Universal' ? [4756, 4757] : [4728, 4729];
      const dn = m => (this.env.users.find(u => lc(u.sam) === m) || {}).dn || (before.users[m] || {}).dn || 'CN=' + m;
      for (const m of g.members) if (!b.members.includes(m)) ev(kind[0], { MemberName: dn(m), TargetUserName: name });
      for (const m of b.members) if (!g.members.includes(m)) ev(kind[1], { MemberName: dn(m), TargetUserName: name });
    }
    this.prevAD = after;
    return changes;
  }
  /* ---- evidence ---- */
  markSeen(items, via, groupMode) {
    const newly = [];
    for (const e of items) {
      if (!e || !e.tag) continue;
      for (const key of String(e.tag).split(' ')) {
        const k = this.clue(key); if (!k || this.found[key]) continue;
        if (groupMode && !k.agg) continue;
        const arr = this.seen[key] = this.seen[key] || [];
        if (!arr.includes(e.rid)) arr.push(e.rid);
        if (arr.length >= (k.need || 1)) { this.found[key] = { m: this.minutes, via }; newly.push(key); }
      }
    }
    return newly;
  }
  /* AD facts, e.g. "svc-sql is a member of Domain Admins" or "the password is 200 days old" */
  markAD(sam, has, via) {
    const newly = [];
    for (const k of this.c.clues) {
      if (!k.ad || !k.ad.props || this.found[k.key] || lc(k.ad.sam) !== lc(sam)) continue;
      if (k.ad.props.some(p => has(p))) { this.found[k.key] = { m: this.minutes, via }; newly.push(k.key); }
    }
    return newly;
  }
  markGroup(sam, group, via) {
    const newly = [];
    for (const k of this.c.clues) if (k.ad && k.ad.group && !this.found[k.key] && lc(k.ad.sam) === lc(sam) && lc(k.ad.group) === lc(group)) { this.found[k.key] = { m: this.minutes, via }; newly.push(k.key); }
    return newly;
  }
  markObj(typeName, via) {
    const newly = [];
    for (const k of this.c.clues) if (k.obj && !this.found[k.key] && k.obj.test(String(typeName))) { this.found[k.key] = { m: this.minutes, via }; newly.push(k.key); }
    return newly;
  }
  /* lines of collected files (and IIS lines) that reached the screen */
  markLines(lines, via) {
    const set = new Set(lines.map(s => String(s).trim()).filter(Boolean)); if (!set.size) return [];
    const hits = this.w.events.filter(e => e.line && e.tag && set.has(e.line.trim())).concat(this.w.docs.filter(d => set.has(d.line.trim())));
    return this.markSeen(hits, via);
  }
  /* ---- the event viewer ---- */
  visible() { const now = this.simNow(); return this.w.events.filter(e => e.time.getTime() <= now); }
  query(f) {
    f = f || {};
    const ids = String(f.ids || '').split(/[\s,]+/).filter(Boolean).map(Number);
    const words = String(f.text || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const from = f.from ? new Date(f.from).getTime() : null, to = f.to ? new Date(f.to).getTime() : null;
    return this.visible().filter(e =>
      (!f.host || e.machine === f.host) && (!f.log || e.log === f.log) && (!ids.length || ids.includes(e.id)) &&
      (from == null || e.time.getTime() >= from) && (to == null || e.time.getTime() <= to) &&
      (!words.length || words.every(wd => (e.machine + ' ' + e.id + ' ' + (e.line || '') + ' ' + Object.values(e.data || {}).join(' ')).toLowerCase().includes(wd)))).reverse();
  }
  static groupKey(e, field) {
    if (field === 'machine') return e.machine; if (field === 'id') return String(e.id); if (field === 'log') return e.log;
    if (field === 'hour') { const d = e.time; return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:00`; }
    const d = e.data || {}; const k = Object.keys(d).find(x => lc(x) === lc(field)); return k ? ip4(d[k]) : '(אין שדה כזה)';
  }
  group(list, field) {
    const map = new Map();
    for (const e of list) { const k = Run.groupKey(e, field); if (!map.has(k)) map.set(k, []); map.get(k).push(e); }
    return [...map.entries()].map(([name, items]) => ({ name, items, count: items.length })).sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1));
  }
  viewerList(list) { return list.length <= FOCUS ? this.markSeen(list, 'viewer') : []; }
  viewerOpen(e) { return this.markSeen([e], 'viewer'); }
  viewerGroups(groups) { if (groups.length > FOCUS) return []; const out = []; for (const g of groups) out.push(...this.markSeen(g.items, 'viewer', true)); return out; }
  viewerFile(lines) { return lines.length <= FOCUS ? this.markLines(lines, 'viewer') : []; }
  /* the account card shows every property and the groups of one account */
  viewerAccount(sam) {
    const u = this.w.user(sam); if (!u) return [];
    const out = this.markAD(u.sam, () => true, 'viewer');
    for (const g of u.memberOf) out.push(...this.markGroup(u.sam, g, 'viewer'));
    return out;
  }
  viewerGroup(name) { const g = this.w.group(name); if (!g) return []; const out = []; for (const m of g.members) out.push(...this.markGroup(m, g.name, 'viewer')); return out; }
  viewerPolicy() { return this.markObj('Microsoft.ActiveDirectory.Management.ADDefaultDomainPasswordPolicy', 'viewer'); }
  /* ---- the console: what reached the screen ---- */
  consoleOutput(display, src) {
    const S = PSX.S, objs = [];
    for (const d of display || []) { if (d.k === 'obj') objs.push(d.v); else if (d.k === 'gridview') objs.push(...(d.rows || [])); }
    if (!objs.length) return [];
    const newly = [];
    for (const o of objs) if (isO(o) && o[S.T]) newly.push(...this.markObj(o[S.T], 'console'));
    const evOf = o => isO(o) && o[S.EVT] && !Array.isArray(o[S.EVT]) ? o[S.EVT] : null;
    const groups = objs.filter(o => isO(o) && /^Microsoft\.PowerShell\.Commands\.GroupInfo(NoElement)?$/.test(o[S.T]));
    if (groups.length && groups.length <= FOCUS) for (const g of groups) newly.push(...this.markSeen(Array.isArray(g[S.EVT]) ? g[S.EVT] : [], 'console', true));
    if (objs.length <= FOCUS) {
      newly.push(...this.markSeen(objs.map(evOf).filter(Boolean), 'console'));
      const lines = objs.map(o => typeof o === 'string' ? o : isO(o) && o[S.T] === 'Microsoft.PowerShell.Commands.MatchInfo' ? o.Line : null).filter(x => x != null).flatMap(l => String(l).split(/\r?\n/));
      if (lines.length && lines.length <= FOCUS) newly.push(...this.markLines(lines, 'console'));
      /* AD objects: an account and the properties shown for it */
      const cmd = String(src || '');
      for (const o of objs) {
        if (!isO(o)) continue;
        const t = String(o[S.T] || '');
        if (!/ActiveDirectory\.Management\.AD(User|Account|Principal|Group)\b/.test(t)) continue;
        const so = o[S.SRC], sam = (so && so.sam) || o.SamAccountName;
        if (/ADGroup$/.test(t) || (so && so.kind === 'group')) {
          /* Get-ADPrincipalGroupMembership <user> lists that user's groups */
          const m = /Get-ADPrincipalGroupMembership\s+(?:-Identity\s+)?['"]?([\w.$-]+)/i.exec(cmd);
          if (m) newly.push(...this.markGroup(m[1], so ? so.name : o.Name, 'console'));
          continue;
        }
        if (!sam) continue;
        const keys = Object.keys(o).map(lc);
        newly.push(...this.markAD(sam, p => keys.includes(lc(p)), 'console'));
        const mo = o.MemberOf; if (mo) for (const dn of [].concat(mo)) newly.push(...this.markGroup(sam, cnOf(dn), 'console'));
        /* Get-ADGroupMember <group> lists that group's members */
        const gm = /Get-ADGroupMember\s+(?:-Identity\s+)?(?:'([^']+)'|"([^"]+)"|([\w.$-]+))/i.exec(cmd);
        if (gm) newly.push(...this.markGroup(sam, gm[1] || gm[2] || gm[3], 'console'));
      }
    }
    return [...new Set(newly)];
  }
  hint(key) { const lv = Math.min(2, (this.hints[key] || 0) + 1); this.hints[key] = lv; return lv; }
  /* ---- findings ---- */
  foundCount(manualOnly) { return Object.values(this.found).filter(f => !manualOnly || f.via !== 'alert').length; }
  findingsUnlocked() { return this.foundCount(true) >= Math.min(2, this.c.clues.length - (this.c.autoFound || []).length); }
  questions() { return this.c.findings(this.v); }
  submitFindings(answers) {
    if (this.findings) return this.findings;
    const res = {}; let right = 0; const qs = this.questions();
    for (const q of qs) {
      const a = answers[q.id];
      const ok = q.multi ? Array.isArray(a) && a.length === q.ans.length && q.ans.every(x => a.includes(x)) : a === q.ans;
      res[q.id] = ok; if (ok) right++;
    }
    this.findings = { answers, result: res, right, total: qs.length };
    if (this.phase === 'investigate') this.phase = 'respond';
    return this.findings;
  }
  respondOpen() { return this.phase === 'respond' || (!!this.c.urgent && this.phase !== 'done'); }
  /* ---- response ---- */
  /* an action marked onlyAfter appears only once that return happened (e.g. disabling the account the attacker created) */
  actionDefs() { return this.c.actions(this.v, this).filter(a => !a.onlyAfter || this.returned.includes(a.onlyAfter)); }
  didAction(id) { return this.actions.some(a => a.id === id); }
  /* EDR, network and communication actions are buttons; PowerShell actions are judged by the AD itself */
  doAction(id) {
    const a = this.actionDefs().find(x => x.id === id); if (!a || this.didAction(id) || a.cmd || this.phase === 'done') return null;
    this.actions.push({ id, m: this.minutes });
    this.journal(a.grade === 'harmful' ? 'bad' : 'act', a.label);
    if (a.apply) a.apply(this);
    if (a.reply) this.journal('info', typeof a.reply === 'function' ? a.reply(this) : a.reply);
    this.tick(a.cost || 2);
    return a;
  }
  actionDone(a) { return a.cmd ? !!(a.check && a.check(this)) : this.didAction(a.id); }
  pwdResets(sam) { return this.flags['pwd:' + lc(sam)] || 0; }
  /* "the response is complete": the case decides whether the attacker comes back through what was left open */
  finishResponse() {
    if (this.phase === 'done') return { done: true, result: this.result };
    if (this.c.deadline && !this.impact) { const to = Math.max(this.minutes, this.c.deadline.minutes); this.skipped += to - this.minutes; this.minutes = to; this.resolveDeadline(); }
    if (this.round === 1 && this.c.after) {
      const back = (this.c.after(this) || []).filter(Boolean);
      if (back.length) {
        this.round = 2;
        for (const b of back) { this.returned.push(b.key); for (const e of b.events || []) this.addEvent(e); if (b.apply) b.apply(this); this.journal('back', b.text, b.title); }
        this.minutes += 25; this.skipped += 25; this.prevAD = this.adState();
        return { done: false, returned: back };
      }
    }
    this.phase = 'done'; this.finishedAt = Date.now();
    this.result = this.score();
    return { done: true, result: this.result };
  }
  /* ---- score ---- */
  score() {
    const c = this.c, clues = c.clues;
    const foundN = clues.filter(k => this.found[k.key]).length;
    const evidence = Math.round(30 * foundN / clues.length);
    const findings = this.findings ? Math.round(30 * this.findings.right / this.findings.total) : 0;
    const acts = this.actionDefs();
    const req = acts.filter(a => a.grade === 'required'), good = acts.filter(a => a.grade === 'good'), bad = acts.filter(a => a.grade === 'harmful');
    const reqDone = req.filter(a => this.actionDone(a)).length, goodDone = good.filter(a => this.actionDone(a)).length, badDone = bad.filter(a => this.actionDone(a));
    const response = (req.length ? Math.round(26 * reqDone / req.length) : 26) + (good.length ? Math.round(4 * goodDone / good.length) : 4);
    const harm = Math.min(15, badDone.length * 5);
    const back = Math.min(16, this.returned.length * 8);
    const impact = this.impact && !this.impact.prevented ? (c.deadline.penalty || 15) : 0;
    const par = c.par || 25, work = this.minutes - this.skipped;
    const efficiency = work <= par ? 10 : Math.max(0, Math.round(10 - 10 * (work - par) / (par * 2)));
    const hintCost = c.freeHints ? 0 : Math.min(25, Object.values(this.hints).reduce((s, lv) => s + (lv >= 2 ? 8 : 3), 0));
    const total = Math.max(0, Math.min(100, evidence + findings + response + efficiency - harm - back - impact - hintCost));
    const stars = total >= 90 ? 3 : total >= 70 ? 2 : total >= 50 ? 1 : 0;
    return { total, stars, evidence, foundN, clueN: clues.length, findings, fRight: this.findings ? this.findings.right : 0, fTotal: this.findings ? this.findings.total : c.findings(this.v).length, response, reqDone, reqN: req.length, goodDone, goodN: good.length, harm, harmful: badDone.map(a => a.id), back, impact, efficiency, minutes: work, par, hintCost };
  }
  /* ---- saving ---- */
  toJSON() {
    return { v: 1, id: this.c.id, seed: this.seed, day0: this.day0, minutes: this.minutes, seen: this.seen, found: this.found, hints: this.hints, findings: this.findings, actions: this.actions, flags: this.flags, round: this.round, returned: this.returned, impact: this.impact, phase: this.phase, startedAt: this.startedAt, finishedAt: this.finishedAt, log: this.log, result: this.result, cmds: this.cmds, queries: this.queries, skipped: this.skipped, extra: this.extra, rid: this.w.rid, ad: this.adDiff() };
  }
  /* only what changed in AD since the case was built: the world itself is rebuilt from the seed */
  adDiff() {
    const changed = [], now = new Set();
    for (const u of this.env.users) { const k = lc(u.sam), j = JSON.stringify(snapUser(u)); now.add(k); if (this.initAD.users.get(k) !== j) changed.push(JSON.parse(j)); }
    const removed = [...this.initAD.users.keys()].filter(k => !now.has(k));
    const groups = this.env.groups.filter(g => this.initAD.groups.get(g.name) !== g.members.join('|')).map(g => ({ name: g.name, members: g.members.slice() }));
    return { changed, removed, groups };
  }
  restoreAD(ad) {
    const users = this.env.users;
    for (const o of ad.changed || []) { const u = reviveUser(o), i = users.findIndex(x => lc(x.sam) === lc(u.sam)); if (i >= 0) users[i] = u; else users.push(u); }
    for (const k of ad.removed || []) { const i = users.findIndex(x => lc(x.sam) === k); if (i >= 0) users.splice(i, 1); }
    for (const s of ad.groups || []) { const g = this.env.groups.find(x => x.name === s.name); if (g) g.members = s.members.slice(); }
  }
}
IR.Run = Run;
IR.CASES = IR.CASES || [];
/* the board's lanes: ATT&CK tactics, plus the lanes of a non-attack (symptom, source, cause) */
IR.TACTICS = [
  ['initial-access', 'גישה ראשונית', 'TA0001'], ['execution', 'הרצה', 'TA0002'], ['persistence', 'התמדה', 'TA0003'], ['privilege-escalation', 'הסלמת הרשאות', 'TA0004'],
  ['defense-evasion', 'התחמקות', 'TA0005'], ['credential-access', 'גניבת הרשאות', 'TA0006'], ['discovery', 'סיור', 'TA0007'], ['lateral-movement', 'תנועה רוחבית', 'TA0008'],
  ['collection', 'איסוף', 'TA0009'], ['command-and-control', 'שליטה ובקרה', 'TA0011'], ['exfiltration', 'הוצאת מידע', 'TA0010'], ['impact', 'השפעה', 'TA0040'],
  ['symptom', 'התסמין', ''], ['source', 'המקור', ''], ['cause', 'הסיבה', ''],
];
})(typeof window !== 'undefined' ? window : globalThis);
