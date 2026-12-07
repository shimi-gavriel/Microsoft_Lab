/* ps-tasks.js: the training missions. Each is checked by its own verify()
   against the result/environment, so any correct solution passes. */
(function (G) {
'use strict';
const PSX = G.PSX;
const lc = PSX.lc;
function outText(r) { return PSX.render(r.display.filter(d => d.k === 'obj')).map(l => l.text).join('\n'); }
function allText(r) { return PSX.render(r.display).map(l => l.text).join('\n'); }
function flat(r) { const out = []; const walk = v => { if (Array.isArray(v)) v.forEach(walk); else out.push(v); }; r.outputs.forEach(walk); return out; }
function hasName(r, name) { return flat(r).some(v => { const s = PSX.isObj && PSX.isObj(v) ? (PSX.getProp(v, 'SamAccountName') || PSX.getProp(v, 'Name')) : v; return lc(PSX.toStr(s)).includes(lc(name)); }) || lc(allText(r)).includes(lc(name)); }
function countLike(r, pred) { return flat(r).filter(pred).length; }

/* kinds: 'task' (do it in the console), 'gui' (GUI path + do it), 'script' (read + answer MCQ) */
const TASKS = [
/* ===== DAILY TASKS ===== */
{ id: 'who-locked', stage: 0, kind: 'task', cat: 'daily', title: 'מי נעול עכשיו?',
  scenario: 'בוקר שלישי, הטלפון מצלצל: ״אני לא מצליח להיכנס״. לפני שמטפלים במשתמש אחד, כדאי לראות את כל החשבונות הנעולים בדומיין. הציגו אותם.',
  hints: ['יש פקודה ייעודית שמחפשת חשבונות לפי מצב, בלי לכתוב -Filter. השם שלה מתחיל ב-Search.', 'Search-ADAccount עם דגל שמסמן ״נעול״. הוסיפו -UsersOnly כדי לא לקבל מחשבים.', 'Search-ADAccount -LockedOut -UsersOnly'],
  verify(r) { if (r.ok === false && !flat(r).length) return false; return hasName(r, 'yossi.cohen') && flat(r).some(v => PSX.getProp && PSX.getProp(v, 'LockedOut') === true); },
  success: 'מצאתם את yossi.cohen נעול. בסביבה אמיתית ייתכנו כמה חשבונות, ו-Search-ADAccount מראה את כולם במכה אחת.',
  gui: null },

{ id: 'unlock-user', stage: 0, kind: 'task', cat: 'daily', title: 'שחררו את החשבון הנעול',
  scenario: 'אותו yossi.cohen נעול. שחררו את החשבון שלו. שימו לב: שחרור נעילה הוא לא איפוס סיסמה.',
  hints: ['הפועל הוא Unlock, ושם העצם הוא ADAccount.', 'Unlock-ADAccount מקבל -Identity עם שם המשתמש.', 'Unlock-ADAccount -Identity yossi.cohen'],
  verify(r, env) { const u = env.users.find(x => x.sam === 'yossi.cohen'); return u && u.locked === false; },
  success: 'yossi.cohen משוחרר. טיפ: אפשר לשחרר את כל הנעולים בבת אחת עם ‎Search-ADAccount -LockedOut -UsersOnly | Unlock-ADAccount‎.',
  gui: null },

{ id: 'count-disabled', stage: 0, kind: 'task', cat: 'daily', title: 'כמה חשבונות מושבתים יש?',
  scenario: 'מבקר אבטחה שואל כמה חשבונות משתמש מושבתים יש בדומיין. החזירו מספר.',
  hints: ['למשתמש יש מאפיין Enabled. מסננים ‎Enabled -eq $false‎ וסופרים.', 'אפשר ‎(Get-ADUser -Filter ...).Count‎ או ‎| Measure-Object‎.', "(Get-ADUser -Filter 'Enabled -eq $false').Count"],
  verify(r, env) { const want = env.users.filter(u => !u.enabled).length; return flat(r).some(v => PSX.toNum(v) === want) || lc(allText(r)).includes('count             : ' + want); },
  success: 'הסינון נעשה ב--Filter, בשרת, ולכן מהיר גם בדומיין עם עשרות אלפי משתמשים.',
  gui: null },

{ id: 'who-added-helpdesk', stage: 1, kind: 'task', cat: 'daily', title: 'מי הוסיף חבר ל-Helpdesk?',
  scenario: 'הבחנתם שהקבוצה Helpdesk קיבלה חבר חדש. ביומן האבטחה, הוספת חבר לקבוצה גלובלית היא אירוע 4728. מצאו את האירוע.',
  hints: ['Get-WinEvent עם -FilterHashtable יעיל יותר מסינון ידני. המפתחות: LogName ו-Id.', '@{LogName="Security"; Id=4728}', 'Get-WinEvent -FilterHashtable @{LogName="Security"; Id=4728}'],
  verify(r) { return flat(r).some(v => PSX.toNum(PSX.getProp(v, 'Id')) === 4728) || lc(allText(r)).includes('4728'); },
  success: 'האירוע מראה ש-shimi.admin הוסיף את eli.katz ל-Helpdesk. אירוע 4728 הוא אחד החשובים למעקב אחר הסלמות הרשאה.',
  gui: null },

{ id: 'dhcp-filling', stage: 1, kind: 'task', cat: 'daily', title: 'איזה Scope קרוב להתמלא?',
  scenario: 'משתמשים מתלוננים שלפעמים אין רשת. בדקו אילו Scopes ב-DHCP מעל 80% ניצול, והציגו את מזהה ה-Scope ואחוז הניצול.',
  hints: ['Get-DhcpServerv4ScopeStatistics מחזיר מאפיין PercentageInUse.', 'סננו עם ‎Where-Object PercentageInUse -gt 80‎.', 'Get-DhcpServerv4ScopeStatistics | Where-Object PercentageInUse -gt 80 | Select-Object ScopeId, PercentageInUse'],
  verify(r) { return flat(r).some(v => PSX.toStr(PSX.getProp(v, 'ScopeId')) === '192.168.40.0') && !flat(r).some(v => PSX.toStr(PSX.getProp(v, 'ScopeId')) === '192.168.30.0'); },
  success: 'ה-Scope של אורחים (192.168.40.0) מעל 96%. אורחים באים והולכים, ולכן הפתרון הוא Lease קצר, לא טווח גדול יותר.',
  gui: null },

{ id: 'srv-records', stage: 1, kind: 'task', cat: 'daily', title: 'רשומות ה-SRV של ה-DC תקינות?',
  scenario: 'לקוחות חדשים לא מצליחים להצטרף לדומיין. השלב הראשון: לוודא שרשומות ה-SRV שבעזרתן מאתרים DC קיימות. שלפו את רשומות ה-SRV של ‎_ldap._tcp.dc._msdcs.corp.local‎.',
  hints: ['אפשר Resolve-DnsName עם ‎-Type SRV‎, או Get-DnsServerResourceRecord על האזור.', 'Resolve-DnsName -Type SRV _ldap._tcp.dc._msdcs.corp.local', 'Resolve-DnsName -Type SRV _ldap._tcp.dc._msdcs.corp.local'],
  verify(r) { return lc(allText(r)).includes('dc01.corp.local') && lc(allText(r)).includes('srv'); },
  success: 'שתי הרשומות קיימות (DC01 ו-DC02). אם הן היו חסרות, ‎Restart-Service Netlogon‎ על ה-DC היה רושם אותן מחדש.',
  gui: null },

{ id: 'inactive-report', stage: 2, kind: 'task', cat: 'daily', title: 'דוח משתמשים לא פעילים ל-CSV',
  scenario: 'צרו קובץ ‎C:\\Temp\\inactive.csv‎ של משתמשים פעילים שלא התחברו 90 יום, עם השם, שם המשתמש ותאריך הכניסה האחרון. סדרו מהוותיק לחדש.',
  hints: ['חשבו את התאריך מראש: ‎$cutoff = (Get-Date).AddDays(-90)‎.', 'סננו ב--Filter עם LastLogonDate, בחרו עמודות, מיינו, וייצאו עם Export-Csv ו--Encoding UTF8.', '$cutoff=(Get-Date).AddDays(-90)\nGet-ADUser -Filter "LastLogonDate -lt $cutoff -and Enabled -eq $true" -Properties LastLogonDate |\n  Select-Object Name, SamAccountName, LastLogonDate |\n  Sort-Object LastLogonDate |\n  Export-Csv C:\\Temp\\inactive.csv -NoTypeInformation -Encoding UTF8'],
  verify(r, env, I) { const f = env.fs[Object.keys(env.fs).find(k => lc(k) === 'c:\\temp\\inactive.csv')]; if (!f || !f.content) return false; const c = f.content; return lc(c).includes('avi.friedman') && lc(c).includes('samaccountname') && !lc(c).includes('shimi,') && c.split('\n').length > 3; },
  success: 'הקובץ נוצר. LastLogonDate מסתנכרן בין ה-DC באיחור של עד כ-14 יום, ולכן מתאים לדוח של 90 יום אבל לא לבדיקה מדויקת לרגע.',
  gui: null },

{ id: 'dns-all-dc', stage: 2, kind: 'task', cat: 'daily', title: 'בדיקת DNS בכל ה-DC',
  scenario: 'לכל DC בדומיין, בדקו שהוא עונה לפינג, והציגו טבלה עם שם ה-DC ותוצאת הבדיקה. בנו אובייקט משלכם לכל שורה.',
  hints: ['Get-ADDomainController -Filter * מחזיר את כל ה-DC. עברו עליהם עם ForEach-Object.', 'בתוך הלולאה בנו ‎[pscustomobject]@{ DC = $_.Name; Ping = ... }‎ עם Test-Connection -Quiet.', 'Get-ADDomainController -Filter * | ForEach-Object {\n  [pscustomobject]@{ DC = $_.Name; Online = (Test-Connection $_.HostName -Count 1 -Quiet) }\n}'],
  verify(r) { const rows = flat(r).filter(v => PSX.isObj(v) && PSX.getProp(v, 'DC') != null); return rows.length >= 2 && rows.some(v => lc(PSX.toStr(PSX.getProp(v, 'DC'))) === 'dc01'); },
  success: '[pscustomobject] הוא הדרך לבנות דוחות משלכם: כל מפתח הופך לעמודה, ואפשר להמשיך ל-Export-Csv.',
  gui: null },

/* ===== GUI -> COMMAND ===== */
{ id: 'gui-disable', stage: 0, kind: 'gui', cat: 'gui', title: 'להשבית חשבון עובד שעזב',
  scenario: 'omer.tal ממכירות עזב את החברה אתמול. השביתו את החשבון שלו.',
  gui: { tool: 'Active Directory Users and Computers (dsa.msc)', steps: ['פותחים ADUC ומנווטים ל-OU שבו המשתמש', 'לחיצה ימנית על omer.tal → Disable Account', 'מאשרים בחלון שקופץ'] },
  hints: ['הפועל Disable, שם העצם ADAccount.', 'Disable-ADAccount מקבל -Identity.', 'Disable-ADAccount -Identity omer.tal'],
  verify(r, env) { const u = env.users.find(x => x.sam === 'omer.tal'); return u && u.enabled === false; },
  success: 'בממשק זו לחיצה ימנית; בפקודה זו שורה אחת, שאפשר להריץ על 100 משתמשים מתוך קובץ.' },

{ id: 'gui-addgroup', stage: 0, kind: 'gui', cat: 'gui', title: 'להוסיף משתמש לקבוצת VPN',
  scenario: 'eli.katz צריך גישת VPN. הוסיפו אותו לקבוצה VPN-Users.',
  gui: { tool: 'Active Directory Users and Computers', steps: ['מאתרים את הקבוצה VPN-Users', 'לחיצה כפולה → לשונית Members → Add', 'מקלידים eli.katz → Check Names → OK'] },
  hints: ['הפועל Add, שם העצם ADGroupMember.', 'הפרמטרים: -Identity (הקבוצה) ו--Members (מי להוסיף).', 'Add-ADGroupMember -Identity VPN-Users -Members eli.katz'],
  verify(r, env) { const g = env.groups.find(x => lc(x.name) === 'vpn-users'); return g && g.members.some(m => lc(m) === 'eli.katz'); },
  success: 'לבדיקה: ‎Get-ADGroupMember VPN-Users‎. בממשק אין דרך פשוטה להוסיף 50 משתמשים בבת אחת; בפקודה זה ‎Add-ADGroupMember VPN-Users -Members (Get-Content list.txt)‎.' },

{ id: 'gui-move-ou', stage: 1, kind: 'gui', cat: 'gui', title: 'להעביר חשבון מושבת ל-OU של מושבתים',
  scenario: 'נוהל הארגון: חשבונות מושבתים עוברים ל-OU בשם Disabled. החשבון של tom.gold הושבת בשבוע שעבר אבל נשאר ב-OU של Sales. העבירו אותו לשם.',
  gui: { tool: 'Active Directory Users and Computers', steps: ['גוררים את המשתמש ל-OU היעד, או לחיצה ימנית → Move', 'בוחרים את ה-OU בשם Disabled → OK'] },
  hints: ['הפועל Move, שם העצם ADObject. צריך את ה-DistinguishedName של המשתמש.', 'הפרמטרים: -Identity ו--TargetPath (ה-DN של ה-OU).', "Move-ADObject -Identity (Get-ADUser tom.gold).DistinguishedName -TargetPath 'OU=Disabled,DC=corp,DC=local'"],
  verify(r, env) { const u = env.users.find(x => x.sam === 'tom.gold'); return u && lc(u.dn).includes('ou=disabled'); },
  success: 'שימו לב שה-DN של המשתמש השתנה. פעולות על אובייקט לפי DN הן בסיס לאוטומציה של עזיבות עובדים.' },

{ id: 'gui-restart-svc', stage: 1, kind: 'gui', cat: 'gui', title: 'להפעיל מחדש שירות תקוע',
  scenario: 'שירות ה-Print Spooler על DC02 צריך הפעלה מחדש אחרי עדכון. בצעו זאת על DC02.',
  gui: { tool: 'services.msc', steps: ['פותחים services.msc (מקומית או מרחוק דרך Computer Management)', 'מאתרים Print Spooler', 'לחיצה ימנית → Restart'] },
  hints: ['הפועל Restart, שם העצם Service.', 'כדי לפעול על שרת מרוחק: -ComputerName. שם השירות הוא Spooler.', 'Restart-Service -Name Spooler -ComputerName DC02\n# או:  Get-Service Spooler -ComputerName DC02 | Restart-Service'],
  verify(r, env, I, src) { return /restart-service/i.test(src) && /spooler/i.test(src) && (/dc02/i.test(src)); },
  success: 'מהממשק הגרפי קשה לפעול על עשרה שרתים; ‎Restart-Service Spooler -ComputerName (Get-Content servers.txt)‎ עושה זאת על כולם.' },

{ id: 'gui-fsmo', stage: 1, kind: 'gui', cat: 'gui', title: 'למצוא מי מחזיק את תפקידי ה-FSMO',
  scenario: 'לפני תחזוקה מתוכננת ל-DC01, צריך לדעt אילו תפקידי FSMO הוא מחזיק. הציגו את חמשת התפקידים.',
  gui: { tool: 'שלושה snap-ins שונים', steps: ['Schema Master: regsvr32 schmmgmt.dll ואז Active Directory Schema → Operations Masters', 'Domain Naming: AD Domains and Trusts → Operations Master', 'RID/PDC/Infrastructure: ADUC → Operations Masters', 'או פשוט: netdom query fsmo'] },
  hints: ['שלושה תפקידים ב-Get-ADDomain ושניים ב-Get-ADForest. או פקודה אחת: netdom query fsmo.', 'Get-ADDomain מחזיר PDCEmulator, RIDMaster, InfrastructureMaster.', 'netdom query fsmo\n# או:\nGet-ADDomain | Select-Object PDCEmulator, RIDMaster, InfrastructureMaster\nGet-ADForest | Select-Object SchemaMaster, DomainNamingMaster'],
  verify(r) { const t = lc(allText(r)); return (t.includes('pdc') || t.includes('schema master')) && t.includes('dc01'); },
  success: 'בממשק זה שלושה snap-ins נפרדים; ‎netdom query fsmo‎ נותן את כל החמישה בשורה אחת.' },

{ id: 'gui-resetpw', stage: 2, kind: 'gui', cat: 'gui', title: 'איפוס סיסמה עם חיוב החלפה',
  scenario: 'yossi.cohen שכח סיסמה. אפסו לו סיסמה זמנית וחייבו אותו להחליף אותה בכניסה הבאה.',
  gui: { tool: 'Active Directory Users and Computers', steps: ['לחיצה ימנית על המשתמש → Reset Password', 'מקלידים סיסמה זמנית', 'מסמנים ✓ User must change password at next logon'] },
  hints: ['שני שלבים: Set-ADAccountPassword עם -Reset, ואז Set-ADUser עם -ChangePasswordAtLogon $true.', 'הסיסמה היא SecureString: ‎(ConvertTo-SecureString \'Temp!2026\' -AsPlainText -Force)‎.', "Set-ADAccountPassword -Identity yossi.cohen -Reset -NewPassword (ConvertTo-SecureString 'Temp!2026' -AsPlainText -Force)\nSet-ADUser -Identity yossi.cohen -ChangePasswordAtLogon $true"],
  verify(r, env) { const u = env.users.find(x => x.sam === 'yossi.cohen'); return u && u.mustChange === true; },
  success: 'שימו לב שהסיסמה עוברת כ-SecureString ולא כטקסט. זה ההבדל שחוסם הדבקה של סיסמאות בטקסט גלוי לסקריפטים.' },

/* ===== SCRIPT READING (MCQ) ===== */
{ id: 'script-disk', stage: 0, kind: 'script', cat: 'script', title: 'מה הסקריפט הזה עושה?', file: 'C:\\Scripts\\Get-DiskReport.ps1',
  scenario: 'מצאתם את הסקריפט הבא בתיקיית הסקריפטים. קראו אותו וענו: מה הוא עושה? (אפשר להריץ ‎Get-Content C:\\Scripts\\Get-DiskReport.ps1‎ במסוף למטה.)',
  question: 'מה מחזיר הסקריפט?',
  options: ['מוחק קבצים זמניים מכל השרתים', 'דוח ניצול דיסקים לכל שרת: מקום פנוי, גודל ואחוז פנוי', 'מפעיל מחדש שרתים עם דיסק מלא', 'מגבה את הדיסקים לרשת'],
  answer: 1,
  explain: 'הסקריפט עובר על רשימת שרתים, שולף עם Get-CimInstance את הדיסקים הקשיחים (DriveType=3), ומחשב לכל אחד מקום פנוי, גודל ואחוז פנוי. הוא רק קורא מידע, לא משנה כלום. שימו לב למאפיינים המחושבים עם ‎@{n=...;e={...}}‎.' },

{ id: 'script-whatif', stage: 1, kind: 'script', cat: 'script', title: 'הדגל שמציל מטעויות', file: 'C:\\Scripts\\Disable-StaleUsers.ps1',
  scenario: 'הסקריפט הזה משבית משתמשים לא פעילים ומעביר אותם ל-OU. לפני שמריצים אותו על הייצור, קראו אותו.',
  question: 'איזו יכולת מאפשרת לבדוק מה הסקריפט יעשה, בלי לבצע בפועל?',
  options: ['הרצה עם -Verbose', 'הרצה עם -WhatIf, בזכות השורה [CmdletBinding(SupportsShouldProcess=$true)]', 'הסרת ה-param', 'הרצה כ-Administrator'],
  answer: 1,
  explain: 'השורה ‎[CmdletBinding(SupportsShouldProcess=$true)]‎ מוסיפה לסקריפט אוטומטית את ‎-WhatIf‎ ו-‎-Confirm‎. הרצה עם ‎-WhatIf‎ תדפיס מה היה קורה (אילו משתמשים היו מושבתים) בלי לשנות דבר. זו הדרך הבטוחה לבדוק סקריפט הרסני לפני ייצור. ‎-Verbose‎ רק מוסיף הודעות, אבל כן מבצע.' },

{ id: 'script-mystery', stage: 1, kind: 'script', cat: 'script', title: 'לפענח סקריפט לא מוכר', file: 'C:\\Scripts\\mystery.ps1',
  scenario: 'עמית השאיר סקריפט בשם mystery.ps1 בלי הסבר. קראו אותו והבינו מה הוא מחפש.',
  question: 'מה הסקריפט מוצא?',
  options: ['את כל הקבצים שהשתנו היום', 'את 10 הקבצים הגדולים ביותר (מעל 100MB), ממוינים מהגדול', 'תיקיות ריקות', 'קבצים כפולים'],
  answer: 1,
  explain: 'הסקריפט עובר רקורסיבית על הנתיב, מסנן קבצים (לא תיקיות) שגדולים מ-100MB, ממיין מהגדול לקטן ולוקח את 10 הראשונים. ‎-ErrorAction SilentlyContinue‎ מתעלם מתיקיות שאין אליהן גישה. מאפיין מחושב ‎@{n=\'MB\';e={...}}‎ ממיר בייטים ל-MB.' },

{ id: 'script-pipeline-filter', stage: 2, kind: 'script', cat: 'script', title: 'למה הסקריפט איטי?', file: null,
  code: "Get-ADUser -Filter * -Properties LastLogonDate, Department |\n    Where-Object { $_.Department -eq 'Sales' } |\n    Where-Object { $_.LastLogonDate -lt (Get-Date).AddDays(-30) } |\n    Select-Object Name, LastLogonDate",
  scenario: 'הסקריפט הבא עובד, אבל בדומיין עם 50,000 משתמשים הוא איטי מאוד. קראו אותו.',
  question: 'מה הבעיה המרכזית בביצועים?',
  options: ['Select-Object בסוף', 'שולף את כל המשתמשים מהשרת ואז מסנן במחשב המקומי, במקום לסנן ב--Filter בשרת', 'Get-Date מחושב מחדש כל פעם', 'חסר -ResultSetSize'],
  answer: 1,
  explain: "‎Get-ADUser -Filter *‎ מחזיר את כל 50,000 המשתמשים דרך הרשת, ורק אז Where-Object מסנן. עדיף לסנן בשרת: ‎Get-ADUser -Filter \"Department -eq 'Sales'\" -Properties LastLogonDate‎. ה-Department נבדק בשרת, והרשת מעבירה רק את אנשי Sales. את תנאי התאריך אפשר להשאיר ב-Where-Object כי LastLogonDate הוא מאפיין מחושב." },

{ id: 'script-encoding', stage: 2, kind: 'script', cat: 'script', title: 'למה העברית נשברת ב-Excel?', file: null,
  code: "Get-ADUser -Filter * -Properties Department |\n    Select-Object Name, Department |\n    Export-Csv C:\\Temp\\staff.csv -NoTypeInformation",
  scenario: 'עובד הריץ את הסקריפט, וכשפתח את הקובץ ב-Excel השמות בעברית הופיעו כ-??? או ג\'יבריש. קראו אותו.',
  question: 'מה חסר כדי שהעברית תוצג נכון?',
  options: ['-Delimiter ";"', '-Encoding UTF8 (ב-PowerShell 5.1), או utf8BOM ב-PowerShell 7', 'להוסיף BOM ידנית', 'לשמור עם סיומת .xlsx'],
  answer: 1,
  explain: 'ב-PowerShell 5.1 ברירת המחדל של Export-Csv היא ASCII, שלא מכיל עברית, ולכן התווים נשברים. ‎-Encoding UTF8‎ כותב UTF-8 עם BOM ש-Excel מזהה. ב-PowerShell 7 ברירת המחדל היא UTF-8 בלי BOM, ואז משתמשים ב-‎-Encoding utf8BOM‎ כדי ש-Excel יזהה את הקידוד.' },
];

TASKS.forEach((t, i) => t.order = i);
PSX.TASKS = TASKS;
PSX.taskStages = [['שלב א׳', 'יומיום'], ['שלב ב׳', 'תפעול'], ['שלב ג׳', 'מתקדם']];
PSX.taskCats = { daily: 'משימות יומיום', gui: 'מהממשק לפקודה', script: 'קריאת סקריפט' };
})(typeof window !== 'undefined' ? window : globalThis);
