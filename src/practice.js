/* practice.js: hands-on content outside the topic pages.
   - LESSONS: guided PowerShell lessons. Short explanation, examples that run, then an exercise
     that is checked against the result (any correct solution passes).
   - SCENARIOS: troubleshooting simulator. Pick a command, read its output, decide the next step.
   - LAB: a home lab path in Hyper-V, with a verification command for each step.
   Also teaches the console to say when a real cmdlet simply is not simulated. */
(function (G) {
'use strict';
const PSX = G.PSX;
const lc = s => String(s == null ? '' : s).toLowerCase();
const isO = v => v !== null && typeof v === 'object' && v[PSX.S.T] !== undefined;
const gp = (v, p) => (isO(v) ? PSX.getProp(v, p) : null);
const str = v => PSX.toStr(v);
function flat(r) { const out = []; const walk = v => { if (Array.isArray(v)) v.forEach(walk); else out.push(v); }; (r.outputs || []).forEach(walk); return out; }
function noErr(r) { return !r.display.some(d => d.k === 'err'); }
function text(r) { return PSX.render(r.display).map(l => l.text).join('\n'); }
function ref(src) { const env = PSX.buildEnv(); env.isAdmin = true; const I = new PSX.Interp(env); I.cwd = 'C:\\Users\\Administrator'; return I.run(src); }
function idOf(v) { return lc(str(gp(v, 'SamAccountName') != null ? gp(v, 'SamAccountName') : gp(v, 'Name'))); }
function sameSet(a, b) { const A = new Set(a), B = new Set(b); return A.size === B.size && [...A].every(x => B.has(x)); }
function usersBy(env, pred) { return env.users.filter(pred); }
/* accept output identified either by SamAccountName or by display name */
function matchesUsers(r, users) {
  const objs = flat(r).filter(isO); if (!objs.length) return false;
  const got = objs.map(idOf);
  return sameSet(got, users.map(u => lc(u.sam))) || sameSet(got, users.map(u => lc(u.display)));
}
function keysAre(v, keys) { const k = Object.keys(v).map(lc).sort(); return k.length === keys.length && keys.map(lc).sort().every((x, i) => x === k[i]); }

/* =========================================================
   LESSONS
   ========================================================= */
const LESSONS = [
{ id: 'l-verbnoun', title: 'הפקודה הראשונה', sub: 'Verb-Noun',
  body: `<p>כל פקודה ב-PowerShell בנויה מ<b>פועל</b> ו<b>שם עצם</b> עם מקף ביניהם. <code>Get-Service</code> קורא שירותים, <code>Get-ADUser</code> קורא משתמשים מ-AD, <code>Restart-Service</code> מפעיל שירות מחדש.</p>
  <p>הפעלים קבועים ומעטים: <b>Get</b> קורא, <b>Set</b> משנה, <b>New</b> יוצר, <b>Remove</b> מוחק. ברגע שמכירים אותם, אפשר לנחש פקודות שעוד לא ראיתם.</p>
  <p>אחרי שם הפקודה מגיעים הפרמטרים. אם כותבים ערך בלי שם פרמטר, הוא נכנס לפרמטר הראשון של הפקודה. אצל <code>Get-Service</code> זה <code>-Name</code>.</p>`,
  examples: [['Get-Service', 'כל השירותים בשרת'], ['Get-Service -Name Netlogon', 'שירות אחד, עם שם הפרמטר'], ['Get-Service Netlogon', 'אותו דבר, בלי שם הפרמטר']],
  task: 'הציגו רק את השירות <code>DNS</code>, ובדקו שהוא במצב Running.',
  hints: ['זו אותה פקודה מהדוגמאות, עם שם שירות אחר.'], solution: 'Get-Service DNS',
  verify(r) { const o = flat(r).filter(isO); return noErr(r) && o.length === 1 && lc(gp(o[0], 'Name')) === 'dns'; },
  success: 'השירות DNS רץ. שמתם לב שהפלט הוא טבלה עם עמודות? זה לא טקסט, אלא אובייקט. נגיע לזה בשיעור 4.' },

{ id: 'l-getcommand', title: 'למצוא פקודה לבד', sub: 'Get-Command',
  body: `<p>אף אחד לא זוכר את כל הפקודות. <code>Get-Command</code> מחפש לפי חלק מהשם, והכוכבית <code>*</code> מחליפה כל טקסט.</p>
  <p>אפשר גם לסנן לפי מודול (<code>-Module</code>), לפי פועל (<code>-Verb</code>) או לפי שם עצם (<code>-Noun</code>). זו הדרך ללמוד מודול חדש: מציגים את כל הפקודות שלו ומתחילים מאלה שמתחילות ב-Get.</p>`,
  examples: [['Get-Command *dns*', 'כל מה שקשור ל-DNS'], ['Get-Command -Module DhcpServer -Verb Get', 'פקודות הקריאה של DHCP']],
  task: 'מצאו את כל הפקודות שהשם שלהן מכיל <code>ADUser</code>.',
  hints: ['שימו כוכבית משני צידי המילה.'], solution: 'Get-Command *ADUser*',
  verify(r) { const n = flat(r).filter(isO).map(v => lc(gp(v, 'Name'))); return n.length >= 3 && n.every(x => x.includes('aduser')); },
  success: 'קיבלתם את Get, New, Set ו-Remove של ADUser. זה המבנה של כמעט כל מודול: אותו שם עצם עם פעלים שונים.' },

{ id: 'l-gethelp', title: 'ללמוד פקודה חדשה', sub: 'Get-Help',
  body: `<p><code>Get-Help</code> מציג את התיעוד של פקודה: מה היא עושה, איך כותבים אותה ואילו פרמטרים יש לה. הדרך הכי מהירה ללמוד היא <code>-Examples</code>, שמציג רק דוגמאות מוכנות עם הסבר.</p>
  <p>ברשת סגורה קבצי העזרה לא מגיעים לבד. מורידים אותם במחשב מחובר עם <code>Save-Help</code>, מעתיקים פנימה ומתקינים עם <code>Update-Help -SourcePath</code>.</p>`,
  examples: [['Get-Help Get-Service', 'תיאור ותחביר'], ['Get-Help Get-ADUser -Examples', 'רק דוגמאות']],
  task: 'הציגו דוגמאות שימוש לפקודה <code>Get-ADGroupMember</code>.',
  hints: ['אותו מבנה כמו הדוגמה השנייה.'], solution: 'Get-Help Get-ADGroupMember -Examples',
  verify(r) { return r.display.some(d => d.k === 'help' && d.mode === 'examples' && lc(d.cmd) === 'get-adgroupmember'); },
  success: 'מעכשיו, בכל פקודה לא מוכרת, מתחילים ב-Get-Help עם -Examples.' },

{ id: 'l-objects', title: 'הכל אובייקטים', sub: 'Get-Member',
  body: `<p>זה ההבדל הגדול מ-cmd. פקודה ב-PowerShell לא מחזירה טקסט אלא <b>אובייקטים</b>, ולכל אובייקט יש <b>מאפיינים</b>. לשירות יש <code>Name</code>, <code>Status</code> ו-<code>StartType</code>. למשתמש יש <code>Enabled</code>, <code>SamAccountName</code> ועוד.</p>
  <p><code>Get-Member</code> מראה אילו מאפיינים יש לאובייקט. כדי לקבל ערך של מאפיין אחד, עוטפים את הפקודה בסוגריים ומוסיפים נקודה ואת שם המאפיין.</p>`,
  examples: [['Get-Service DNS | Get-Member', 'כל המאפיינים של אובייקט שירות'], ['(Get-Service DNS).Status', 'רק הערך של Status']],
  task: 'הציגו רק את הערך של המאפיין <code>Enabled</code> של המשתמש <code>tom.gold</code>. התוצאה צריכה להיות True או False בלבד.',
  hints: ['הפקודה היא Get-ADUser tom.gold. עטפו אותה בסוגריים.', 'אחרי הסוגריים: .Enabled'], solution: '(Get-ADUser tom.gold).Enabled',
  verify(r) { const f = flat(r); return f.length === 1 && f[0] === false; },
  success: 'False: החשבון של tom.gold מושבת. כך שולפים ערך בודד לתוך תנאי או משתנה.' },

{ id: 'l-properties', title: 'מאפיינים שלא מגיעים לבד', sub: '-Properties',
  body: `<p><code>Get-ADUser</code> מחזיר כברירת מחדל רק כעשרה מאפייני בסיס, כדי לא להעמיס על ה-DC. מאפיינים כמו <code>Department</code>, <code>Title</code> או <code>LastLogonDate</code> מבקשים במפורש עם <code>-Properties</code>.</p>
  <p>זו טעות נפוצה: מסננים או ממיינים לפי מאפיין שלא ביקשתם, ומקבלים תוצאה ריקה בלי שום שגיאה.</p>`,
  examples: [['Get-ADUser noa.mizrahi', 'מאפייני הבסיס'], ['Get-ADUser noa.mizrahi -Properties Department, Title', 'שני מאפיינים נוספים']],
  task: 'הציגו מתי המשתמש <code>avi.friedman</code> נכנס בפעם האחרונה (<code>LastLogonDate</code>).',
  hints: ['LastLogonDate לא מגיע כברירת מחדל.'], solution: 'Get-ADUser avi.friedman -Properties LastLogonDate',
  verify(r, env) { const u = env.users.find(x => x.sam === 'avi.friedman'); const t = u && u.lastLogon && u.lastLogon.getTime(); return flat(r).some(v => (v instanceof Date && v.getTime() === t) || (isO(v) && gp(v, 'LastLogonDate') instanceof Date && gp(v, 'LastLogonDate').getTime() === t)); },
  success: 'avi.friedman לא נכנס כמה חודשים. בשיעורים הבאים נמצא את כל המשתמשים כמוהו בפקודה אחת.' },

{ id: 'l-where', title: 'Pipeline וסינון', sub: '| Where-Object',
  body: `<p>הסימן <code>|</code> (Pipeline) מעביר את האובייקטים מפקודה אחת לבאה. <code>Where-Object</code> משאיר רק את האובייקטים שעומדים בתנאי.</p>
  <p>השוואה כותבים במילים: <code>-eq</code> שווה, <code>-ne</code> שונה, <code>-gt</code> גדול, <code>-lt</code> קטן, <code>-like</code> עם כוכבית. בתחביר המלא, <code>$_</code> הוא האובייקט שנבדק כרגע: <code>Where-Object { $_.Status -eq 'Stopped' }</code>.</p>`,
  examples: [["Get-Service | Where-Object Status -eq 'Stopped'", 'תחביר מקוצר'], ["Get-Service | Where-Object { $_.Name -like 'Net*' }", 'תחביר מלא עם $_']],
  task: 'מתוך <code>Get-ADUser -Filter *</code>, השאירו רק את המשתמשים המושבתים בעזרת <code>Where-Object</code>.',
  hints: ['המאפיין הוא Enabled. הערך ״לא״ הוא $false.'], solution: 'Get-ADUser -Filter * | Where-Object Enabled -eq $false',
  verify(r, env) { return matchesUsers(r, usersBy(env, u => !u.enabled)); },
  success: 'עובד, אבל יש דרך טובה יותר: Where-Object מקבל קודם את כל המשתמשים ורק אז מסנן. בשיעור הבא נסנן כבר ב-DC.' },

{ id: 'l-filter', title: 'לסנן בשרת', sub: '-Filter',
  body: `<p>כשמסננים עם <code>Where-Object</code>, כל המשתמשים עוברים ברשת ורק אז מסוננים אצלכם. בדומיין עם 30,000 משתמשים זה איטי ומעמיס על ה-DC.</p>
  <p><code>-Filter</code> שולח את התנאי ל-DC, ורק התוצאות חוזרות. התחביר דומה, בלי <code>$_</code>, והתנאי כולו במירכאות: <code>-Filter "Department -eq 'Finance'"</code>. אפשר לסנן גם לפי מאפיין שלא ביקשתם ב-<code>-Properties</code>.</p>`,
  examples: [["Get-ADUser -Filter \"Department -eq 'Finance'\"", 'משתמשי כספים'], ["Get-ADUser -Filter 'Enabled -eq $false'", 'מושבתים, בסינון בשרת']],
  task: 'הציגו את כל המשתמשים במחלקת <code>Sales</code>, עם סינון ב-<code>-Filter</code> ולא ב-Where-Object.',
  hints: ["המאפיין הוא Department והערך 'Sales'."], solution: "Get-ADUser -Filter \"Department -eq 'Sales'\"",
  verify(r, env, I, src) { return /-filter/i.test(src) && !/where-object|\bwhere\b|\?\s*\{/i.test(src) && matchesUsers(r, usersBy(env, u => lc(u.department) === 'sales')); },
  success: 'כלל אצבע: מסננים כמה שיותר שמאלה ב-Pipeline. -Filter קודם, Where-Object רק למה ש-Filter לא יודע לעשות.' },

{ id: 'l-select', title: 'לבחור עמודות ולמיין', sub: 'Select-Object · Sort-Object',
  body: `<p><code>Select-Object</code> בוחר אילו מאפיינים יישארו. עם <code>-First 5</code> הוא לוקח רק את חמשת הראשונים. <code>Sort-Object</code> ממיין לפי מאפיין, ו-<code>-Descending</code> הופך את הסדר.</p>
  <p>הסדר חשוב: קודם ממיינים ואחר כך לוקחים את הראשונים. אחרת ממיינים רק את החמישה שנלקחו במקרה.</p>`,
  examples: [['Get-Service | Sort-Object DisplayName | Select-Object -First 5 Name, DisplayName', 'חמשת הראשונים לפי שם תצוגה']],
  task: 'הציגו את 5 המשתמשים עם תאריך הכניסה הישן ביותר, עם העמודות <code>Name</code> ו-<code>LastLogonDate</code> בלבד.',
  hints: ['צריך -Properties LastLogonDate, אחר כך Sort-Object, ובסוף Select-Object -First 5.'],
  solution: 'Get-ADUser -Filter * -Properties LastLogonDate | Sort-Object LastLogonDate | Select-Object -First 5 Name, LastLogonDate',
  verify(r) { const o = flat(r).filter(isO); if (o.length !== 5 || !o.every(v => keysAre(v, ['Name', 'LastLogonDate']))) return false; const want = flat(ref(this.solution)).filter(isO).map(v => lc(gp(v, 'Name'))); return sameSet(o.map(v => lc(gp(v, 'Name'))), want); },
  success: 'שימו לב לשורות בלי תאריך: אלה משתמשים שמעולם לא נכנסו, וערך ריק נחשב ״הכי קטן״ במיון. בדוח אמיתי מוסיפים Where-Object LastLogonDate כדי להפריד אותם.' },

{ id: 'l-group', title: 'לספור ולקבץ', sub: 'Measure-Object · Group-Object',
  body: `<p><code>Measure-Object</code> סופר אובייקטים, ועם <code>-Sum</code> או <code>-Average</code> גם מחשב. <code>Group-Object</code> מקבץ לפי ערך של מאפיין ומחזיר כמה יש מכל ערך. זה ה-Pivot של PowerShell.</p>`,
  examples: [['Get-ADUser -Filter * | Measure-Object', 'כמה משתמשים יש'], ['Get-ADUser -Filter * -Properties Department | Group-Object Department', 'כמה בכל מחלקה']],
  task: 'כמה מחשבים יש מכל מערכת הפעלה? קבצו את המחשבים בדומיין לפי <code>OperatingSystem</code>.',
  hints: ['Get-ADComputer, ו-OperatingSystem לא מגיע כברירת מחדל.'], solution: 'Get-ADComputer -Filter * -Properties OperatingSystem | Group-Object OperatingSystem',
  verify(r) { const pairs = x => flat(x).filter(isO).map(v => lc(gp(v, 'Name')) + '=' + str(gp(v, 'Count'))); const got = pairs(r), want = pairs(ref(this.solution)); return got.length > 0 && sameSet(got, want); },
  success: 'דוח מלאי מערכות הפעלה בשורה אחת. זה בדיוק מה שצריך לפני שדרוג או לקראת סוף תמיכה של גרסה.' },

{ id: 'l-vars', title: 'משתנים', sub: '$variable',
  body: `<p>משתנה מתחיל ב-<code>$</code> ושומר כל דבר: טקסט, מספר או תוצאה של פקודה. כך מריצים שאילתה פעם אחת ועובדים עם התוצאה כמה פעמים.</p>
  <p><code>.Count</code> אומר כמה פריטים יש במשתנה. אפשר להריץ כמה פקודות בשורה אחת עם <code>;</code> ביניהן.</p>
  <p>במירכאות כפולות המשתנה מוחלף בערכו: <code>"יש $n משתמשים"</code>. במירכאות בודדות לא.</p>`,
  examples: [['$dcs = Get-ADDomainController -Filter *', 'שמירה במשתנה'], ['$dcs.Count', 'כמה DC יש'], ['$dcs.Name', 'רק השמות']],
  task: 'שמרו את כל המשתמשים הנעולים במשתנה <code>$locked</code>, ואז הציגו כמה יש בו.',
  hints: ['Search-ADAccount -LockedOut -UsersOnly מוצא נעולים.', 'אפשר שתי פקודות בשורה אחת עם ; ביניהן.'],
  solution: '$locked = Search-ADAccount -LockedOut -UsersOnly; $locked.Count',
  verify(r, env, I) { const e = I.global.lookup('locked'); if (!e || e.val == null) return false; const want = env.users.filter(u => u.locked).length; return flat(r).some(v => PSX.toNum(v) === want && typeof v === 'number'); },
  success: 'המשתנה נשאר עד שסוגרים את המסוף. נסו עכשיו: $locked | Unlock-ADAccount' },

{ id: 'l-loop', title: 'לולאות ותנאים', sub: 'foreach · if',
  body: `<p><code>foreach</code> מריץ קוד פעם אחת לכל פריט ברשימה. <code>if</code> מריץ קוד רק כשתנאי מתקיים.</p>
  <p><code>Test-Connection -Quiet</code> מחזיר רק True או False, וזה בדיוק מה ש-if צריך. בתוך מירכאות כפולות, <code>$( )</code> מריץ פקודה ומכניס את התוצאה לטקסט.</p>`,
  examples: [["foreach ($s in 'DC01','DC02') { \"בודק את $s\" }", 'לולאה פשוטה'], ["if (Test-Connection DC01 -Count 1 -Quiet) { 'DC01 עונה' } else { 'DC01 לא עונה' }", 'תנאי']],
  task: 'עברו בלולאה על <code>DC01</code>, <code>FS01</code> ו-<code>WS-SALES-09</code>, ולכל אחד הדפיסו את השם ואת התוצאה של <code>Test-Connection -Quiet</code>.',
  hints: ['foreach ($s in ...) { ... }', 'בתוך הבלוק: "$s : $(Test-Connection $s -Count 1 -Quiet)"'],
  solution: "foreach ($s in 'DC01','FS01','WS-SALES-09') { \"$s : $(Test-Connection $s -Count 1 -Quiet)\" }",
  verify(r, env, I, src) { const t = lc(text(r)); return /foreach|foreach-object|%\s*\{/i.test(src) && ['dc01', 'fs01', 'ws-sales-09'].every(n => t.includes(n)) && t.includes('false') && t.includes('true'); },
  success: 'WS-SALES-09 לא קיים ולכן False. כך בודקים רשימה של שרתים בבוקר, במקום פינג אחד אחד.' },

{ id: 'l-errors', title: 'לטפל בשגיאות', sub: 'try · catch',
  body: `<p><code>try</code> מריץ קוד, ואם יש שגיאה שעוצרת את הביצוע, <code>catch</code> תופס אותה. בתוך catch, <code>$_</code> הוא השגיאה עצמה.</p>
  <p>רוב השגיאות של cmdlets לא עוצרות את הביצוע. למשל, <code>Get-Service nosuch</code> כותב שגיאה וממשיך, ו-catch לא יתפוס אותה. כדי שייתפס מוסיפים <code>-ErrorAction Stop</code>.</p>`,
  examples: [['Get-ADUser no.such.user', 'שגיאה אדומה רגילה'], ["try { Get-Service nosuch } catch { 'נתפס' }", 'לא נתפס: השגיאה לא עוצרת'], ["try { Get-Service nosuch -ErrorAction Stop } catch { 'נתפס' }", 'עם -ErrorAction Stop']],
  task: 'כתבו try/catch שמנסה לשלוף את המשתמש <code>no.such.user</code>, ובמקום שגיאה אדומה מדפיס ״המשתמש לא נמצא״.',
  hints: ['try { ... } catch { "..." }', 'הוסיפו -ErrorAction Stop ל-Get-ADUser, כדי להיות בטוחים.'],
  solution: "try { Get-ADUser no.such.user -ErrorAction Stop } catch { 'המשתמש לא נמצא' }",
  verify(r, env, I, src) { return noErr(r) && /\btry\b/i.test(src) && /\bcatch\b/i.test(src) && flat(r).some(v => typeof v === 'string' && v.trim().length > 0); },
  success: 'בסקריפט אמיתי, בתוך catch כותבים ללוג את $_.Exception.Message וממשיכים לפריט הבא.' },

{ id: 'l-export', title: 'דוח לקובץ', sub: 'Export-Csv',
  body: `<p><code>Export-Csv</code> כותב את האובייקטים לקובץ CSV שנפתח ב-Excel. בוחרים קודם עמודות עם <code>Select-Object</code>, ומוסיפים <code>-NoTypeInformation</code> כדי שלא תהיה שורת #TYPE בראש הקובץ.</p>
  <p>שתי מלכודות: ב-PowerShell 5.1 צריך <code>-Encoding UTF8</code>, אחרת עברית הופכת לסימני שאלה. ו-<code>Format-Table</code> לפני Export-Csv כותב נתוני תצוגה במקום נתונים. נסו את הדוגמה השנייה וראו.</p>`,
  examples: [['Get-Service | Select-Object Name, Status | Export-Csv C:\\Temp\\svc.csv -NoTypeInformation -Encoding UTF8; Get-Content C:\\Temp\\svc.csv', 'קובץ תקין'], ['Get-Service | Format-Table Name, Status | Export-Csv C:\\Temp\\bad.csv -NoTypeInformation; Get-Content C:\\Temp\\bad.csv', 'המלכודת']],
  task: 'צרו את הקובץ <code>C:\\Temp\\sales.csv</code> עם השם ותאריך הכניסה האחרון של כל משתמשי מחלקת Sales.',
  hints: ['שלבו את מה שלמדתם: -Filter, -Properties, Select-Object ו-Export-Csv.'],
  solution: "Get-ADUser -Filter \"Department -eq 'Sales'\" -Properties LastLogonDate | Select-Object Name, LastLogonDate | Export-Csv C:\\Temp\\sales.csv -NoTypeInformation -Encoding UTF8",
  verify(r, env) { const k = Object.keys(env.fs).find(x => lc(x) === 'c:\\temp\\sales.csv'); if (!k) return false; const c = lc(env.fs[k].content || ''); const sales = env.users.filter(u => lc(u.department) === 'sales'); return !c.includes('classid') && c.includes('lastlogondate') && sales.every(u => c.includes(lc(u.display))) && !c.includes('noa mizrahi'); },
  success: 'זה כל הבסיס: לשלוף, לסנן, לבחור, לייצא. מכאן ממשיכים למשימות, שהן מקרים אמיתיים מהעבודה.' },
];

/* =========================================================
   TROUBLESHOOTING SCENARIOS
   ========================================================= */
const R = String.raw;
const SCENARIOS = [
{ id: 's-repl', topic: 'dc', title: 'שכפול נכשל בסניף ירושלים', level: 'בינוני',
  symptom: 'משתמש חדש שנוצר ב-DC01 בתל אביב לפני שלוש שעות לא מצליח להתחבר בירושלים. ב-DC02 (ירושלים) המשתמש לא קיים.',
  start: 'a',
  nodes: {
    a: { q: 'מה בודקים קודם?', opts: [
      { cmd: 'repadmin /replsummary', good: true, next: 'b', out: R`Replication Summary Start Time: 2026-10-23 09:14:02

Source DSA          largest delta    fails/total %%   error
 DC01                     03h:12m:40s    5 /   5  100  (8524) The DSA operation is unable to proceed because of a DNS lookup failure.

Destination DSA     largest delta    fails/total %%   error
 DC02                     03h:12m:40s    5 /   5  100  (8524) The DSA operation is unable to proceed because of a DNS lookup failure.`,
        fb: 'כל ניסיונות השכפול ל-DC02 נכשלים כבר שלוש שעות, עם שגיאה 8524: כשל בחיפוש DNS. מנגנון השכפול עצמו תקין. DC02 פשוט לא מוצא את השותף שלו.' },
      { cmd: 'Restart-Computer DC02', bad: true, fb: 'אתחול לא מאבחן כלום, ומנתק את כל המשתמשים בירושלים. קודם אוספים מידע.' },
      { cmd: 'Get-ADUser new.user -Server DC02', out: R`Get-ADUser : Cannot find an object with identity: 'new.user' under: 'DC=corp,DC=local'.`, fb: 'זה רק מאשר את הסימפטום. השאלה היא למה השינוי לא הגיע ל-DC02.' },
    ] },
    b: { q: 'שגיאה 8524 מצביעה על DNS. מה בודקים ב-DC02?', opts: [
      { cmd: 'ipconfig /all   (על DC02)', good: true, next: 'c', out: R`Ethernet adapter Ethernet0:

   IPv4 Address. . . . . . . . . . . : 192.168.20.10(Preferred)
   Subnet Mask . . . . . . . . . . . : 255.255.255.0
   Default Gateway . . . . . . . . . : 192.168.20.1
   DNS Servers . . . . . . . . . . . : 8.8.8.8
                                       192.168.10.10`,
        fb: 'שרת ה-DNS הראשי של DC02 הוא 8.8.8.8. שרת ציבורי לא מכיר את _msdcs.corp.local ועונה ״לא קיים״. כשהשרת הראשי עונה ״לא קיים״, Windows לא מנסה את השרת המשני.' },
      { cmd: 'dcdiag /test:dns /s:DC02', good: true, next: 'c', out: R`   Testing server: JLM\DC02
      Starting test: DNS
         DNS Tests are running and not hung. Please wait a few minutes...
         ......................... DC02 failed test DNS

   Summary of DNS test results:

                                            Auth Basc Forw Del  Dyn  RReg Ext
      _________________________________________________________________
      Domain: corp.local
         DC02                         PASS FAIL PASS PASS PASS FAIL n/a

         DC02: Invalid DNS server: 8.8.8.8 (dns.google)`,
        fb: 'בדיקת הבסיס (Basc) נכשלה ומציינת שרת DNS לא תקין: 8.8.8.8.' },
      { cmd: 'repadmin /syncall DC02 /AdeP', out: R`Syncing all NC's held on DC02.
Syncing partition: DC=corp,DC=local
SyncAll reported the following errors:
Error issuing replication: 8524 (0x214c):
    The DSA operation is unable to proceed because of a DNS lookup failure.`,
        fb: 'כפיית שכפול נכשלת באותה שגיאה. כל עוד הסיבה קיימת, אין טעם לנסות שוב.' },
    ] },
    c: { q: 'DC02 מוגדר עם DNS ציבורי. מה התיקון?', fix: true, opts: [
      { cmd: 'Set-DnsClientServerAddress -InterfaceAlias Ethernet0 -ServerAddresses 192.168.10.10, 127.0.0.1\nrepadmin /syncall DC02 /AdeP', win: true, out: R`SyncAll terminated with no errors.`, fb: 'DC02 מצביע עכשיו על DC01 ואחר כך על עצמו, והשכפול עבר.' },
      { cmd: 'להוסיף את 8.8.8.8 כ-Forwarder בשירות ה-DNS של DC02', bad: true, fb: 'Forwarder הוא הגדרה של שירות ה-DNS, לא של כרטיס הרשת. DC02 ימשיך לשאול את 8.8.8.8 ישירות.' },
      { cmd: 'להוציא את DC02 מהדומיין ולקדם אותו מחדש', bad: true, fb: 'פתרון קיצוני לבעיית הגדרה. השכפול נכשל רק שלוש שעות, הרבה פחות מ-Tombstone Lifetime של 180 יום.' },
    ] },
  },
  summary: 'מישהו הוסיף DNS ציבורי לכרטיס הרשת של DC02, כנראה כדי ״לתקן אינטרנט״. DC מצביע רק על שרתי DNS פנימיים: קודם על DC אחר ואחר כך על עצמו. את הגישה לאינטרנט מגדירים ב-Forwarder של שירות ה-DNS.' },

{ id: 's-srv', topic: 'dns', title: 'מחשבים חדשים לא מצטרפים לדומיין', level: 'בסיסי',
  symptom: 'אתמול עובד ״ניקה רשומות ישנות״ באזור _msdcs.corp.local. היום הצטרפות של מחשב חדש לדומיין נכשלת: An Active Directory Domain Controller (AD DC) for the domain "corp.local" could not be contacted.',
  start: 'a',
  nodes: {
    a: { q: 'מה בודקים קודם, מהמחשב החדש?', opts: [
      { cmd: 'nltest /dsgetdc:corp.local', good: true, next: 'b', out: R`Getting DC name failed: Status = 1355 0x54b ERROR_NO_SUCH_DOMAIN`, fb: 'המחשב לא מצליח לאתר DC. nltest משתמש באותו מנגנון כמו הצטרפות לדומיין: חיפוש רשומות SRV ב-DNS.' },
      { cmd: 'ping 192.168.10.10', out: R`Reply from 192.168.10.10: bytes=32 time<1ms TTL=128
Reply from 192.168.10.10: bytes=32 time<1ms TTL=128`, fb: 'יש תקשורת IP ל-DC01, כך שהבעיה לא ברשת.' },
      { cmd: 'ipconfig /flushdns', out: R`Successfully flushed the DNS Resolver Cache.`, fb: 'לא מזיק, אבל לא עוזר: הרשומות לא שמורות ב-cache שגוי, הן פשוט לא קיימות.' },
    ] },
    b: { q: 'המחשב לא מוצא DC. איך בודקים שהרשומות קיימות?', opts: [
      { cmd: 'Resolve-DnsName -Type SRV _ldap._tcp.dc._msdcs.corp.local', good: true, next: 'c', out: R`Resolve-DnsName : _ldap._tcp.dc._msdcs.corp.local : DNS name does not exist`, fb: 'רשומות ה-SRV של ה-DC חסרות. בלעדיהן אף מחשב לא מוצא DC: לא להצטרפות, לא ל-Kerberos ולא ל-GPO.' },
      { cmd: 'dcdiag /test:dns /s:DC01', good: true, next: 'c', out: R`         ......................... DC01 failed test DNS
      Domain: corp.local
         DC01                         PASS PASS PASS PASS PASS FAIL n/a

         Missing SRV record at DNS server 192.168.10.10:
         _ldap._tcp.dc._msdcs.corp.local`, fb: 'הבדיקה RReg (רישום רשומות) נכשלה ומפרטת את הרשומה החסרה.' },
      { cmd: 'Get-Service Netlogon -ComputerName DC01', out: R`Status   Name      DisplayName
------   ----      -----------
Running  Netlogon  Netlogon`, fb: 'השירות רץ. הוא רושם את הרשומות כשהוא עולה ובמחזור קבוע, ולכן הן עוד לא חזרו מעצמן.' },
    ] },
    c: { q: 'הרשומות נמחקו. מה התיקון?', fix: true, opts: [
      { cmd: 'Restart-Service Netlogon   (על DC01 ועל DC02)\nnltest /dsgetdc:corp.local', win: true, out: R`           DC: \\DC01.corp.local
      Address: \\192.168.10.10
     Dom Name: corp.local
  Forest Name: corp.local
 Dc Site Name: TLV
        Flags: PDC GC DS LDAP KDC TIMESERV WRITABLE DNS_DC DNS_DOMAIN DNS_FOREST CLOSE_SITE
The command completed successfully`, fb: 'Netlogon רשם מחדש את כל הרשומות, והמחשב מוצא DC.' },
      { cmd: 'ליצור ידנית רשומת SRV אחת ל-DC01', bad: true, fb: 'יש עשרות רשומות: לכל Site, ל-Kerberos, ל-GC ול-PDC. Netlogon יוצר את כולן נכון.' },
      { cmd: 'להפוך את האזור ל-Primary רגיל, לא משולב ב-AD', bad: true, fb: 'זה לא מחזיר רשומות, ומבטל את השכפול המאובטח של האזור.' },
    ] },
  },
  summary: 'לא מוחקים ידנית רשומות באזור _msdcs. לניקוי רשומות ישנות יש Scavenging, והוא לא נוגע ברשומות שה-DC מרענן. אם רשומות SRV נעלמו, הפעלה מחדש של Netlogon מחזירה אותן. הרשימה המלאה של מה ש-DC אמור לרשום נמצאת בקובץ netlogon.dns בתיקייה System32\\config.' },

{ id: 's-relay', topic: 'dhcp', title: 'הטלפונים לא עולים אחרי החלפת מתג', level: 'בינוני',
  symptom: 'בלילה הוחלף מתג הליבה. בבוקר טלפוני ה-IP (VLAN 50, Scope 192.168.50.0) לא מקבלים כתובת. התחנות ב-VLAN 30 עובדות כרגיל. שרת ה-DHCP הוא DC01, בכתובת 192.168.10.10.',
  start: 'a',
  nodes: {
    a: { q: 'מה בודקים קודם?', opts: [
      { cmd: 'ipconfig /all   (מחשב נייד שחובר לשקע של טלפון)', good: true, next: 'b', out: R`Ethernet adapter Ethernet:

   DHCP Enabled. . . . . . . . . . . : Yes
   Autoconfiguration Enabled . . . . : Yes
   Autoconfiguration IPv4 Address. . : 169.254.71.18(Preferred)
   Subnet Mask . . . . . . . . . . . : 255.255.0.0
   Default Gateway . . . . . . . . . :`, fb: 'כתובת 169.254 היא APIPA: הלקוח לא קיבל אף תשובה משרת DHCP.' },
      { cmd: 'Restart-Service DHCPServer   (על DC01)', bad: true, fb: 'התחנות ב-VLAN 30 מקבלות כתובות מאותו שרת, אז השרת עובד. אתחול רק ינתק לרגע את כולם.' },
      { cmd: 'Get-DhcpServerv4ScopeStatistics -ScopeId 192.168.50.0', out: R`ScopeId          Free  InUse  PercentageInUse  Reserved
-------          ----  -----  ---------------  --------
192.168.50.0     109   72     39.78            0`, fb: 'יש 109 כתובות פנויות, כך שה-Scope לא מלא.' },
    ] },
    b: { q: 'השרת תקין והלקוח לא מקבל תשובה. איפה הבקשה הולכת לאיבוד?', opts: [
      { cmd: 'show running-config interface vlan 50   (במתג החדש)', good: true, next: 'c', out: R`interface Vlan50
 description VoIP
 ip address 192.168.50.1 255.255.255.0
 no shutdown
end`, fb: 'אין ip helper-address. ב-VLAN 30, שעובד, מוגדר ip helper-address 192.168.10.10.' },
      { cmd: 'הסנפה על DC01 בפורט UDP 67 (pktmon)', good: true, next: 'c', out: R`Relay 192.168.30.1 -> 192.168.10.10   DHCP Discover
Relay 192.168.30.1 -> 192.168.10.10   DHCP Request
Relay 192.168.30.1 -> 192.168.10.10   DHCP Discover
(אין אף חבילה מ-192.168.50.1)`, fb: 'בקשות מ-VLAN 50 לא מגיעות לשרת בכלל. מי שאמור להעביר אותן הוא ה-Relay במתג.' },
      { cmd: 'Get-DhcpServerInDC', out: R`IPAddress        DnsName
---------        -------
192.168.10.10    dc01.corp.local`, fb: 'השרת מאושר ב-AD. אחרת גם VLAN 30 לא היה מקבל כתובות.' },
    ] },
    c: { q: 'מה התיקון?', fix: true, opts: [
      { cmd: 'interface Vlan50\n ip helper-address 192.168.10.10', win: true, fb: 'המתג מעביר עכשיו את בקשות ה-DHCP מ-VLAN 50 לשרת, והטלפונים מקבלים כתובות.' },
      { cmd: 'ליצור Scope חדש ל-VLAN 50', bad: true, fb: 'ה-Scope קיים ותקין. הבקשות פשוט לא מגיעות אליו.' },
      { cmd: 'להגדיר כתובות סטטיות לטלפונים', bad: true, fb: 'עוקף את הבעיה במקום לתקן אותה, ויוצר עבודה ידנית ומקור להתנגשויות.' },
    ] },
  },
  summary: 'DHCP עובד ב-Broadcast, ו-Broadcast לא עובר נתב. כששרת ה-DHCP נמצא ב-VLAN אחר, לכל ממשק VLAN במתג צריך ip helper-address שמעביר את הבקשה לשרת. בהחלפת ציוד רשת עוברים על הגדרות ה-Relay של כל VLAN, ובטלפונים בודקים גם את Option 66.' },

{ id: 's-gpo', topic: 'gpo', title: 'מיפוי כונן לא מגיע לכספים', level: 'מתקדם',
  symptom: 'יצרתם GPO בשם Finance-Drives שממפה את הכונן F: למחלקת כספים, וקישרתם אותו ל-OU=Finance. כדי שיחול רק על כספים, הסרתם את Authenticated Users מ-Security Filtering והוספתם את הקבוצה Finance-Users. אצל noa.mizrahi הכונן לא מופיע.',
  start: 'a',
  nodes: {
    a: { q: 'מה בודקים קודם, בתחנה של noa?', opts: [
      { cmd: 'gpresult /r /scope user', good: true, next: 'b', out: R`USER SETTINGS
--------------
    CN=Noa Mizrahi,OU=Finance,OU=Staff,DC=corp,DC=local
    Group Policy was applied from:      DC01.corp.local

    Applied Group Policy Objects
    -----------------------------
        Default Domain Policy

    The following GPOs were not applied because they were filtered out
    -------------------------------------------------------------------
        Finance-Drives
            Filtering:  Not Applied (Unknown Reason)`, fb: 'ה-GPO מגיע לתחנה אבל מסונן, והסיבה היא Unknown Reason. זה הסימן המוכר לבעיה בהרשאת הקריאה של ה-GPO.' },
      { cmd: 'gpupdate /force', out: R`Updating policy...

Computer Policy update has completed successfully.
User Policy update has completed successfully.`, fb: 'העדכון עבר והכונן עדיין לא מופיע. צריך לראות מה בפועל הוחל.' },
      { cmd: 'Get-ADUser noa.mizrahi | Select-Object DistinguishedName', out: R`DistinguishedName
-----------------
CN=Noa Mizrahi,OU=Finance,OU=Staff,DC=corp,DC=local`, fb: 'המשתמשת נמצאת ב-OU שאליו ה-GPO מקושר, כך שהקישור תקין.' },
    ] },
    b: { q: 'ה-GPO מסונן. מה בודקים בהרשאות שלו?', opts: [
      { cmd: "Get-GPPermission -Name Finance-Drives -All |\n    Select-Object @{n='Trustee';e={$_.Trustee.Name}}, Permission", good: true, next: 'c', out: R`Trustee                          Permission
-------                          ----------
Finance-Users                    GpoApply
Domain Admins                    GpoEditDeleteModifySecurity
Enterprise Admins                GpoEditDeleteModifySecurity
SYSTEM                           GpoEditDeleteModifySecurity
ENTERPRISE DOMAIN CONTROLLERS    GpoRead`, fb: 'אין Read ל-Authenticated Users או ל-Domain Computers. מאז עדכון MS16-072, גם הגדרות משתמש נקראות בהקשר של המחשב, והמחשב לא מורשה לקרוא את ה-GPO.' },
      { cmd: 'Get-GPO Finance-Drives | Select-Object DisplayName, GpoStatus', out: R`DisplayName      GpoStatus
-----------      ---------
Finance-Drives   AllSettingsEnabled`, fb: 'כל ההגדרות מופעלות, כך שזו לא הבעיה.' },
    ] },
    c: { q: 'מה התיקון?', fix: true, opts: [
      { cmd: 'Set-GPPermission -Name Finance-Drives -TargetName "Authenticated Users" -TargetType Group -PermissionLevel GpoRead', win: true, fb: 'Authenticated Users מקבלים Read בלבד, בלי Apply. המחשבים יכולים לקרוא את ה-GPO, והוא חל רק על Finance-Users.' },
      { cmd: 'להחזיר את Authenticated Users עם GpoApply', bad: true, fb: 'כך ה-GPO יחול על כל מי שב-OU, בדיוק מה שרציתם למנוע.' },
      { cmd: 'לקשר את ה-GPO גם לרמת הדומיין', bad: true, fb: 'הקישור לא היה הבעיה. זה רק מרחיב את ההשפעה של ה-GPO.' },
    ] },
  },
  summary: 'כשמגבילים GPO לקבוצה, מוסיפים את הקבוצה עם Apply ומשאירים Read ל-Authenticated Users או ל-Domain Computers. כדאי לבדוק את כל ה-GPO-ים שהוגבלו לפני 2016, כי ייתכן שיש עוד כאלה.' },
];

/* =========================================================
   HYPER-V HOME LAB
   ========================================================= */
const LAB = {
  intro: 'מעבדה ביתית על מחשב אחד עם Hyper-V: דומיין lab.local עם שני DC, שרת DHCP ותחנה. כל שלב בונה על הקודם, ולכל שלב יש פקודת בדיקה שמראה שהוא הצליח. השתמשו בגרסאות Evaluation של Windows Server ו-Windows Enterprise (חינם לתקופת ניסיון).',
  net: { name: 'LabNet', type: 'Internal', subnet: '192.168.50.0/24', host: '192.168.50.1' },
  vms: [['DC01', '192.168.50.10', 'Domain Controller, DNS'], ['DC02', '192.168.50.11', 'Domain Controller, DNS'], ['SRV01', '192.168.50.20', 'DHCP, קבצים'], ['CL01', 'DHCP', 'Windows 11 Enterprise']],
  steps: [
  { title: 'רשת ומכונות', where: 'במחשב המארח',
    goal: 'יוצרים Switch פנימי ואת ארבע המכונות. Checkpoint לפני כל שלב מאפשר לחזור אחורה.',
    cmds: R`New-VMSwitch -Name LabNet -SwitchType Internal
New-NetIPAddress -InterfaceAlias "vEthernet (LabNet)" -IPAddress 192.168.50.1 -PrefixLength 24

foreach ($vm in 'DC01','DC02','SRV01','CL01') {
    New-VM -Name $vm -Generation 2 -MemoryStartupBytes 2GB -SwitchName LabNet ` + '`' + R`
        -NewVHDPath "D:\Lab\$vm.vhdx" -NewVHDSizeBytes 60GB
}
Add-VMDvdDrive -VMName DC01 -Path D:\ISO\WindowsServer2022.iso`,
    verify: R`Get-VM | Select-Object Name, State, Generation
Get-VMSwitch LabNet`,
    note: 'חזרו על Add-VMDvdDrive לכל מכונה עם ה-ISO המתאים, ואחרי ההתקנה צרו Checkpoint: Checkpoint-VM -Name DC01 -SnapshotName "Clean"' },
  { title: 'כתובת ושם ל-DC01', where: 'בתוך DC01',
    goal: 'DC צריך כתובת קבועה ושם סופי לפני הקידום. שינוי שם אחרי הקידום מסובך הרבה יותר.',
    cmds: R`New-NetIPAddress -InterfaceAlias Ethernet -IPAddress 192.168.50.10 -PrefixLength 24 -DefaultGateway 192.168.50.1
Set-DnsClientServerAddress -InterfaceAlias Ethernet -ServerAddresses 127.0.0.1
Rename-Computer -NewName DC01 -Restart`,
    verify: R`Get-NetIPConfiguration
hostname`,
    note: 'ל-DC הראשון מותר להצביע על עצמו. אחרי שיהיה DC02, כל DC יצביע קודם על השני.' },
  { title: 'הקמת Forest', where: 'בתוך DC01',
    goal: 'מתקינים AD DS ומקימים את lab.local. בסיום השרת מבצע אתחול.',
    cmds: R`Install-WindowsFeature AD-Domain-Services -IncludeManagementTools
Install-ADDSForest -DomainName lab.local -DomainNetbiosName LAB -InstallDns`,
    verify: R`Get-ADDomain | Select-Object DNSRoot, PDCEmulator
dcdiag /q`,
    note: 'dcdiag /q מציג רק שגיאות. פלט ריק אומר שהכל תקין. שמרו את סיסמת DSRM במקום בטוח.' },
  { title: 'DC שני', where: 'בתוך DC02',
    goal: 'מצרפים את DC02 לדומיין ומקדמים אותו. עכשיו נפילה של DC01 לא עוצרת את הדומיין.',
    cmds: R`New-NetIPAddress -InterfaceAlias Ethernet -IPAddress 192.168.50.11 -PrefixLength 24 -DefaultGateway 192.168.50.1
Set-DnsClientServerAddress -InterfaceAlias Ethernet -ServerAddresses 192.168.50.10
Add-Computer -DomainName lab.local -NewName DC02 -Credential LAB\Administrator -Restart
# אחרי האתחול:
Install-WindowsFeature AD-Domain-Services -IncludeManagementTools
Install-ADDSDomainController -DomainName lab.local -InstallDns -Credential (Get-Credential LAB\Administrator)`,
    verify: R`repadmin /replsummary
Get-ADDomainController -Filter * | Select-Object Name, IPv4Address`,
    note: 'אחרי הקידום: ב-DC01 הגדירו DNS ל-192.168.50.11 ואחר כך 127.0.0.1, וב-DC02 ל-192.168.50.10 ואחר כך 127.0.0.1.' },
  { title: 'DHCP', where: 'בתוך SRV01 (אחרי הצטרפות לדומיין)',
    goal: 'שרת DHCP מאושר ב-AD עם Scope ו-Options, כדי ש-CL01 יקבל כתובת לבד.',
    cmds: R`Install-WindowsFeature DHCP -IncludeManagementTools
Add-DhcpServerSecurityGroup; Restart-Service DHCPServer
Add-DhcpServerInDC -DnsName srv01.lab.local -IPAddress 192.168.50.20
Add-DhcpServerv4Scope -Name Lab -StartRange 192.168.50.100 -EndRange 192.168.50.200 -SubnetMask 255.255.255.0
Set-DhcpServerv4OptionValue -ScopeId 192.168.50.0 -Router 192.168.50.1 -DnsServer 192.168.50.10, 192.168.50.11 -DnsDomain lab.local`,
    verify: R`# ב-CL01:
ipconfig /all
# ב-SRV01:
Get-DhcpServerv4Lease -ScopeId 192.168.50.0`,
    note: 'אם Server Manager עדיין מציג ״Complete DHCP configuration״, זו רק התראה. הפקודות למעלה ביצעו את ההגדרה.' },
  { title: 'מבנה ארגוני ומשתמשים', where: 'בתוך DC01',
    goal: 'יוצרים OU ומשתמשים מקובץ CSV. זה התרגיל הראשון של אוטומציה אמיתית.',
    cmds: R`New-ADOrganizationalUnit -Name Lab -Path "DC=lab,DC=local"
New-ADOrganizationalUnit -Name Workstations -Path "DC=lab,DC=local"
# users.csv עם העמודות Name,Sam
$pw = Read-Host -AsSecureString "Initial password"
Import-Csv C:\Lab\users.csv | ForEach-Object {
    New-ADUser -Name $_.Name -SamAccountName $_.Sam -Path "OU=Lab,DC=lab,DC=local" ` + '`' + R`
        -AccountPassword $pw -ChangePasswordAtLogon $true -Enabled $true
}`,
    verify: R`Get-ADUser -Filter * -SearchBase "OU=Lab,DC=lab,DC=local" | Measure-Object`,
    note: 'Read-Host -AsSecureString שומר את הסיסמה בלי לכתוב אותה בתוך הסקריפט.' },
  { title: 'GPO ראשון', where: 'בתוך DC01, ובדיקה ב-CL01',
    goal: 'מצרפים את CL01, מעבירים אותו ל-OU של התחנות ומחילים עליו GPO.',
    cmds: R`# ב-CL01 (מקבל כתובת מ-DHCP):
Add-Computer -DomainName lab.local -Credential LAB\Administrator -Restart
# ב-DC01:
Get-ADComputer CL01 | Move-ADObject -TargetPath "OU=Workstations,DC=lab,DC=local"
New-GPO -Name "Lab-Workstations" | New-GPLink -Target "OU=Workstations,DC=lab,DC=local"
Set-GPRegistryValue -Name "Lab-Workstations" -Key "HKLM\Software\Policies\Microsoft\Windows\Personalization" -ValueName NoLockScreen -Type DWord -Value 1`,
    verify: R`# ב-CL01:
gpupdate /force
gpresult /r /scope computer`,
    note: 'בפלט של gpresult, Lab-Workstations צריך להופיע תחת Applied Group Policy Objects.' },
  { title: 'שבירה ותיקון', where: 'בתוך CL01',
    goal: 'שוברים בכוונה את ה-DNS של התחנה ומתקנים. זו התקלה הנפוצה ביותר בדומיין, ועדיף לפגוש אותה קודם במעבדה.',
    cmds: R`# שבירה:
Set-DnsClientServerAddress -InterfaceAlias Ethernet -ServerAddresses 8.8.8.8
nltest /dsgetdc:lab.local
Resolve-DnsName -Type SRV _ldap._tcp.dc._msdcs.lab.local
# תיקון (חזרה לכתובות מ-DHCP):
Set-DnsClientServerAddress -InterfaceAlias Ethernet -ResetServerAddresses`,
    verify: R`nltest /dsgetdc:lab.local`,
    note: 'בזמן השבירה, nltest נכשל ו-Resolve-DnsName לא מוצא את הרשומה. אחרי התיקון nltest מחזיר את DC01 או DC02. השוו לתרחיש ״מחשבים חדשים לא מצטרפים לדומיין״ במרכז התקלות.' },
  ],
};

/* Real cmdlets that the training console does not simulate: say so, instead of a bare "not recognized". */
const REAL_ONLY = {};
PSX.registerRealOnly = function (name, where) { REAL_ONLY[lc(name)] = where || ''; };
const prevSuggest = PSX.suggestCommand;
PSX.suggestCommand = function (name) {
  const w = REAL_ONLY[lc(name)];
  if (w !== undefined) return `הפקודה ${name} קיימת ב-PowerShell אמיתי${w ? ' (' + w + ')' : ''}, אבל מסוף האימון לא מדמה אותה. מריצים אותה על השרת עצמו.`;
  return prevSuggest ? prevSuggest(name) : null;
};
PSX.isSimulated = function (name) { const k = lc(name); return !!(PSX.CMDS_LC[k] || PSX.ALIASES[k] || PSX.NATIVE[k] || Object.keys(PSX.ALIASES).some(a => lc(a) === k) || Object.keys(PSX.NATIVE).some(a => lc(a) === k)); };

G.PRACTICE = { LESSONS, SCENARIOS, LAB };
})(window);
