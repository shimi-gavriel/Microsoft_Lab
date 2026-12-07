/* Infrastructure & services topics: file services, AD backup/restore, Hyper-V,
   Exchange 2019, IIS, NPS/RADIUS, KMS activation. Same schema as the core topics. */
window.TOPICS = window.TOPICS || {};
Object.assign(window.TOPICS, {
files:{ label:"קבצים", title:"שירותי קבצים והרשאות", en:"File Services & Permissions", cat:"infra",
 lead:"שרת הקבצים הוא הלב של רוב הארגונים, וגם המקור לרוב קריאות ה-Helpdesk. ההרשאות עובדות בשתי שכבות, NTFS ו-Share, וההרשאה האפקטיבית היא המגבילה מביניהן. DFS מוסיף מרחב שמות אחיד ושכפול.",
 facts:["NTFS vs Share","Effective","Inheritance","DFS-N","DFS-R","icacls"],
 concepts:[
  ["NTFS מול Share","Two layers","<p>כשניגשים לתיקייה דרך הרשת פועלות שתי שכבות: <b>Share</b> (הרשאת השיתוף) ו-<b>NTFS</b> (הרשאת מערכת הקבצים). ההרשאה האפקטיבית היא המחמירה מבין השתיים. מקומית, רק NTFS חלה.</p><div class='tip'>הגישה המקובלת: Share על Everyone/Authenticated Users = Full Control, והבקרה האמיתית ב-NTFS. כך מנהלים מקום אחד.</div>"],
  ["הרשאה אפקטיבית","Effective Access","<p>משתמש מקבל את איחוד ההרשאות מכל הקבוצות שלו, אבל <b>Deny</b> גובר על Allow. אם Finance-RW נותנת Modify ו-Deny-Write חלה דרך קבוצה אחרת, התוצאה היא בלי כתיבה. הלשונית Effective Access מחשבת זאת למשתמש ספציפי.</p>"],
  ["ירושה","Inheritance","<p>הרשאות יורשות מהתיקייה למעלה כברירת מחדל. אפשר לשבור ירושה (Disable inheritance) ולהעתיק או למחוק את ההרשאות הקיימות. שבירת ירושה לא מסודרת היא מקור נפוץ ל״עץ הרשאות״ בלתי ניתן לניהול.</p>"],
  ["קבוצות ולא משתמשים","AGDLP","<p>המודל המומלץ: <b>A</b>ccount → <b>G</b>lobal group → <b>D</b>omain <b>L</b>ocal group → <b>P</b>ermission. נותנים הרשאה לקבוצה DomainLocal (למשל FS-Finance-RW), שמכילה קבוצה גלובלית של המשתמשים. לעולם לא נותנים הרשאה למשתמש ישירות.</p>"],
  ["DFS Namespaces","DFS-N","<p>במקום ש-משתמשים יזכרו <code>\\\\FS01\\Finance</code> ו-<code>\\\\FS02\\Sales</code>, DFS-N נותן מרחב שמות אחיד: <code>\\\\corp.local\\Shares\\Finance</code>. השם לא תלוי בשרת הפיזי, אז אפשר להחליף שרת מאחורי הקלעים בלי לשנות מיפויים.</p>"],
  ["DFS Replication","DFS-R","<p>DFS-R משכפל תיקייה בין שרתים (למשל לאתר מרוחק או לגיבוי חם). משולב עם DFS-N לזמינות: אם שרת אחד נופל, הלקוחות מופנים לעותק. אסור להשתמש ב-DFS-R למסדי נתונים פעילים או קבצים שפתוחים בו-זמנית בשני אתרים.</p>"],
  ["ביקורת ומכסות","Auditing & FSRM","<p><b>File Server Resource Manager</b> מגדיר מכסות (Quota) למניעת מילוי דיסק, וסינון סוגי קבצים (File Screen) לחסימת סוגים לא רצויים. ביקורת גישה (אירוע 4663) מתעדת מי ניגש לקובץ, חשוב לחקירות ולזיהוי מחיקות.</p>"]
 ],
 flow:{title:"חישוב הרשאה אפקטיבית",steps:[
  ["חברות בקבוצות","אוספים את כל הקבוצות שהמשתמש חבר בהן, כולל מקוננות."],
  ["איחוד NTFS","מאחדים את כל הרשאות ה-Allow של NTFS מכל הקבוצות. Deny כלשהו גובר ומסיר."],
  ["הרשאת Share","מחשבים במקביל את הרשאת ה-Share המחמירה שחלה."],
  ["המחמיר ביניהם","הגישה דרך הרשת = המגבילה מבין NTFS ל-Share. מקומית = רק NTFS."],
  ["בדיקה","הלשונית Effective Access או icacls מראים את התוצאה הסופית למשתמש."]
 ]},
 cmds:[
  ["הרשאות NTFS של תיקייה","(Get-Acl \\\\FS01\\Finance).Access | Select-Object IdentityReference, FileSystemRights, AccessControlType, IsInherited","מציג את רשימת ההרשאות (ACL) של התיקייה: מי, אילו זכויות, Allow/Deny והאם יורש.",[["Get-Acl","מחזיר את ה-ACL"],["FileSystemRights","ReadAndExecute, Modify, FullControl וכו׳"],["IsInherited","האם ההרשאה יורשה או הוגדרה מפורשות"]]],
  ["שיתופים בשרת","Get-SmbShare | Select-Object Name, Path, Description\nGet-SmbShareAccess -Name Finance","מציג את כל השיתופים ואת הרשאות ה-Share של שיתוף מסוים.",[["Get-SmbShare","כל השיתופים"],["Get-SmbShareAccess","הרשאות שכבת ה-Share (לא NTFS)"]]],
  ["מי מחזיק קובץ פתוח","Get-SmbOpenFile | Where-Object Path -like '*Finance*' | Select-Object ClientUserName, Path","מראה אילו קבצים פתוחים כרגע ועל ידי מי. שימושי כש״הקובץ נעול״.",[["Get-SmbOpenFile","קבצים פתוחים דרך השרת"],["Close-SmbOpenFile","סוגר בכפייה חיבור תקוע"]]],
  ["הוספת הרשאת NTFS","$acl = Get-Acl E:\\Shares\\Finance\n$rule = New-Object System.Security.AccessControl.FileSystemAccessRule('CORP\\FS-Finance-RW','Modify','ContainerInherit,ObjectInherit','None','Allow')\n$acl.AddAccessRule($rule); Set-Acl E:\\Shares\\Finance $acl","מוסיף לקבוצה הרשאת Modify עם ירושה לתת-תיקיות וקבצים.",[["FileSystemAccessRule","זהות, זכויות, דגלי ירושה, סוג (Allow/Deny)"],["ContainerInherit,ObjectInherit","חל על תת-תיקיות ועל קבצים"]]],
  ["הרשאה אפקטיבית למשתמש","icacls E:\\Shares\\Finance\n(Get-Acl E:\\Shares\\Finance).Access | Where-Object { $_.IdentityReference -match 'Finance' }","icacls מציג את ה-ACL בפורמט קומפקטי; הסינון מראה את ההרשאות הרלוונטיות לקבוצה.",[["icacls","כלי שורת פקודה להרשאות NTFS"],["(OI)(CI)","בפלט icacls: Object/Container Inherit"]]],
  ["יצירת שיתוף","New-SmbShare -Name Projects -Path E:\\Shares\\Projects -FullAccess 'Authenticated Users' -FolderEnumerationMode AccessBased","יוצר שיתוף חדש עם Share מלא (הבקרה ב-NTFS) ו-Access-Based Enumeration.",[["-FullAccess","הרשאת Share. הבקרה האמיתית ב-NTFS"],["-FolderEnumerationMode AccessBased","משתמש רואה רק תיקיות שיש לו גישה אליהן"]]],
  ["מצב שכפול DFS-R","Get-DfsrBacklog -SourceComputerName FS01 -DestinationComputerName FS02 -GroupName 'Finance' -FolderName 'Finance'","מראה כמה קבצים ממתינים לשכפול בין שני שרתי DFS-R. Backlog גדל מעיד על בעיה.",[["Backlog","מספר הקבצים שעוד לא שוכפלו"],["Get-DfsReplicationGroup","קבוצות השכפול המוגדרות"]]],
  ["דוח גודל תיקיות","Get-ChildItem E:\\Shares -Directory | ForEach-Object { [pscustomobject]@{ Folder=$_.Name; GB=[math]::Round((Get-ChildItem $_.FullName -Recurse -File | Measure-Object Length -Sum).Sum/1GB,2) } } | Sort-Object GB -Descending","מחשב את גודל כל תת-תיקייה ב-Shares וממיין מהגדולה. מתאים לאיתור מי ממלא את הדיסק.",[["Measure-Object Length -Sum","סכום גודל הקבצים"],["[pscustomobject]","בונה שורת דוח לכל תיקייה"]]]
 ],
 quiz:[
  ["מהי ההרשאה האפקטיבית בגישה דרך הרשת?",["רק NTFS","רק Share","המחמירה מבין NTFS ל-Share","הרחבה מבין השתיים"],2,"בגישה מהרשת פועלות שתי השכבות, והתוצאה היא המגבילה מביניהן."],
  ["בגישה מקומית לשרת, איזו שכבת הרשאות חלה?",["רק Share","רק NTFS","שתיהן","אף אחת"],1,"הרשאות Share חלות רק על גישה מהרשת. מקומית חלה רק NTFS."],
  ["מה גובר, Allow או Deny?",["Allow","Deny","הראשון שהוגדר","תלוי בקבוצה"],1,"Deny מפורש גובר על כל Allow, גם אם ה-Allow מגיע מקבוצה אחרת."],
  ["במודל AGDLP, למי נותנים את ההרשאה בפועל?",["ישירות למשתמש","לקבוצה גלובלית","לקבוצת DomainLocal","ל-Everyone"],2,"ההרשאה על המשאב ניתנת לקבוצת DomainLocal, שמכילה קבוצה גלובלית של המשתמשים."],
  ["מה נותן DFS Namespaces?",["שכפול קבצים","מרחב שמות אחיד שלא תלוי בשרת הפיזי","גיבוי","הצפנה"],1,"DFS-N נותן נתיב כמו \\\\corp.local\\Shares\\Finance, כך שאפשר להחליף שרת מאחור בלי לשנות מיפויים."],

  ["מה ההמלצה הנפוצה להרשאות Share מול NTFS?",["Share מגביל, NTFS פתוח","Share פתוח (Full), והבקרה ב-NTFS","לנעול את שניהם","לא להשתמש ב-NTFS"],1,"מנהלים מקום אחד: Share על Full Control, וכל הבקרה המדויקת ב-NTFS."],
  ["למה שבירת ירושה לא מסודרת מסוכנת?",["היא איטית","נוצר עץ הרשאות בלתי ניתן לניהול וקשה לביקורת","היא מוחקת קבצים","היא חוסמת גיבוי"],1,"כשכל תיקייה שוברת ירושה בנפרד, אי אפשר לדעת מי ניגש למה, וכל שינוי דורש עבודה ידנית."],
  ["מה עושה DFS-R?",["מאחד שמות","משכפל תיקייה בין שרתים","מצפין קבצים","מגדיר מכסות"],1,"DFS Replication משכפל תוכן בין שרתים, לאתר מרוחק או לזמינות. לא למסדי נתונים פעילים."],
  ["מה עושה Access-Based Enumeration?",["מצפין","משתמש רואה רק תיקיות שיש לו גישה אליהן","חוסם מחיקה","מגדיל מהירות"],1,"ABE מסתיר מהמשתמש תיקיות שאין לו אליהן הרשאה, כך שהוא לא רואה מה קיים אבל חסום."],
  ["איזה תפקיד מגדיר מכסות וסינון סוגי קבצים?",["DFS","File Server Resource Manager (FSRM)","DHCP","ADCS"],1,"FSRM מגדיר Quota למניעת מילוי דיסק ו-File Screen לחסימת סוגי קבצים."],

  ["קובץ ״נעול״ ואי אפשר לערוך אותו. איזו פקודה מראה מי מחזיק אותו?",["Get-SmbShare","Get-SmbOpenFile","Get-Acl","icacls"],1,"Get-SmbOpenFile מראה אילו קבצים פתוחים ועל ידי מי. Close-SmbOpenFile משחרר חיבור תקוע."],
  ["Backlog ב-DFS-R שגדל כל הזמן מעיד על:",["שכפול תקין","בעיה: הקבצים לא מצליחים להשתכפל","דיסק מלא בלבד","הרשאות שגויות"],1,"Backlog הוא מספר הקבצים הממתינים. אם הוא רק גדל, השכפול תקוע וצריך לחקור (רשת, מכסת Staging, שגיאות)."],
  ["משתמש בשתי קבוצות: אחת Modify ואחת Deny-Write. מה התוצאה?",["Modify","בלי כתיבה (Deny גובר)","Full Control","אין גישה כלל"],1,"ה-Deny-Write גובר על ה-Allow-Modify, אז הוא יכול לקרוא אבל לא לכתוב."],
  ["מה ההבדל בין DFS-N ל-DFS-R?",["אין הבדל","DFS-N הוא מרחב שמות, DFS-R הוא שכפול תוכן","DFS-N משכפל","DFS-R מאחד שמות"],1,"אפשר להשתמש בכל אחד לבד או לשלב: שם אחיד (N) עם עותקים מרובים (R) לזמינות."],
  ["למה לא נותנים הרשאות למשתמש ישירות אלא לקבוצה?",["זה אסור טכנית","ניהול: שינוי חברות בקבוצה פשוט יותר מעריכת ACL על כל תיקייה","זה מהיר יותר לדיסק","קבוצות מוצפנות"],1,"עם קבוצות, הוספת עובד היא שינוי חברות אחד. עם הרשאות ישירות, צריך לגעת בכל תיקייה בנפרד."]
 ]},

backup:{ label:"גיבוי AD", title:"גיבוי ושחזור AD", en:"AD Backup & Recovery", cat:"infra",
 lead:"יום שבו כל ה-DC נופלים הוא נדיר, אבל מחיקה בטעות של OU שלם קורית. גיבוי AD נכון, והבנה של ההבדל בין שחזור רשות (Authoritative) ללא-רשות, הם ההבדל בין תקלה של שעה לאסון של ימים.",
 facts:["System State","DSRM","Recycle Bin","Authoritative","Tombstone","IFM"],
 concepts:[
  ["System State","What to back up","<p>גיבוי AD הוא גיבוי של <b>System State</b> של ה-DC: NTDS.dit, SYSVOL, הרישום, וקבצי האתחול. מגבים לפחות DC אחד לכל דומיין, באופן קבוע. גיבוי של קובץ NTDS.dit לבדו אינו מספיק ואינו נתמך לשחזור.</p><div class='tip'>תוקף גיבוי לא יעלה על חיי ה-Tombstone (ברירת מחדל 180 יום), אחרת השחזור ייצור אובייקטים ״מתים״.</div>"],
  ["Recycle Bin","AD Recycle Bin","<p>כשהוא מופעל, מחיקת אובייקט שומרת אותו שחזיר במלואו, כולל SID, חברות בקבוצות וכל המאפיינים, למשך תקופה (ברירת מחדל 180 יום). זו הדרך המהירה והנקייה ביותר לשחזר מחיקה בטעות, בלי להפעיל DC במצב DSRM.</p>"],
  ["DSRM","Directory Services Restore Mode","<p>מצב אתחול מיוחד שבו ה-NTDS כבוי, כדי לשחזר את מסד הנתונים מגיבוי. נכנסים אליו עם סיסמת DSRM שהוגדרה בעת הקמת ה-DC. אם שכחתם אותה, מאפסים עם <code>ntdsutil set dsrm password</code>.</p>"],
  ["Authoritative מול Non-Authoritative","Restore types","<p><b>Non-Authoritative</b>: משחזרים DC מגיבוי, והוא מקבל מה-DC האחרים את השינויים שקרו מאז. <b>Authoritative</b>: מסמנים אובייקט מסוים כ״סמכותי״ עם מספר גרסה גבוה, כדי שהוא <b>ידרוס</b> את המחיקה אצל כל ה-DC. משתמשים בו כשצריך להחזיר אובייקט שנמחק ושוכפל.</p>"],
  ["שחזור מחיקה בטעות","Undelete flow","<p>אם Recycle Bin מופעל: <code>Get-ADObject -IncludeDeletedObjects</code> ואז <code>Restore-ADObject</code>. אם לא: שחזור Authoritative של ה-OU מגיבוי, עם <code>ntdsutil ... authoritative restore</code>, פעולה מורכבת וממושכת הרבה יותר.</p>"],
  ["IFM: התקנה מגיבוי","Install From Media","<p>בהקמת DC חדש באתר מרוחק, שכפול ראשוני של כל ה-AD דרך הקו עלול לקחת שעות. <code>ntdsutil ... ifm</code> יוצר מדיה מ-DC קיים, שממנה ה-DC החדש נבנה, ורק הדלתא משוכפלת ברשת.</p>"],
  ["Metadata Cleanup","Cleanup","<p>DC שנפל ולא יחזור משאיר ״שאריות״ ב-AD. אם לא הורד כמו שצריך (demote), מנקים ידנית את האובייקטים שלו עם Metadata Cleanup, אחרת שכפול ימשיך לנסות לפנות אליו וייכשל.</p>"]
 ],
 flow:{title:"שחזור OU שנמחק בטעות",steps:[
  ["עצירה","לא ממשיכים לעבוד על ה-DC. ככל שעובר זמן, יותר שינויים משוכפלים ומסבכים."],
  ["Recycle Bin?","אם מופעל: מאתרים את האובייקטים שנמחקו עם Get-ADObject -IncludeDeletedObjects."],
  ["שחזור","Restore-ADObject מחזיר כל אובייקט עם ה-SID והחברויות. מתחילים מה-OU ואז הפריטים שבתוכו."],
  ["אם אין Recycle Bin","נכנסים ל-DSRM, משחזרים System State מגיבוי, ומסמנים את ה-OU כ-Authoritative."],
  ["אימות","בודקים ששוכפל לכל ה-DC ושחברות הקבוצות חזרה. מפעילים Recycle Bin להבא."]
 ]},
 cmds:[
  ["גיבוי System State","wbadmin start systemstatebackup -backupTarget:E: -quiet","מגבה את מצב המערכת של ה-DC (כולל AD) לכונן E. מריצים מתוזמן על DC אחד לפחות.",[["systemstatebackup","כולל NTDS, SYSVOL, רישום וקבצי אתחול"],["-backupTarget","כונן יעד, לא אותו דיסק של המערכת"]]],
  ["בדיקת גיבויים קיימים","wbadmin get versions","מציג את הגיבויים הזמינים ואת מועדיהם. בודקים שיש גיבוי טרי לפני שסומכים עליו.",[["get versions","רשימת גיבויים עם תאריך ומזהה"]]],
  ["הפעלת Recycle Bin","Enable-ADOptionalFeature 'Recycle Bin Feature' -Scope ForestOrConfigurationSet -Target 'corp.local'","מפעיל את סל המיחזור של AD. פעולה חד-כיוונית שלא ניתן לבטל, ודורשת ForestMode מתאים.",[["חד-כיווני","אי אפשר לכבות אחרי הפעלה"],["-Target","שם ה-Forest"]]],
  ["מציאת אובייקט שנמחק","Get-ADObject -Filter 'Name -like \"*Finance*\"' -IncludeDeletedObjects -Properties LastKnownParent","מחפש אובייקטים בסל המיחזור. LastKnownParent מראה מאיזה OU נמחקו.",[["-IncludeDeletedObjects","כולל אובייקטים מחוקים"],["LastKnownParent","לאן להחזיר אותם"]]],
  ["שחזור אובייקט","Get-ADObject -Filter 'SamAccountName -eq \"yossi.cohen\"' -IncludeDeletedObjects | Restore-ADObject","משחזר משתמש שנמחק, עם ה-SID, החברויות וכל המאפיינים.",[["Restore-ADObject","מחזיר ממצב מחוק למצב פעיל"]]],
  ["שחזור OU שלם","Get-ADObject -Filter 'ObjectClass -eq \"organizationalUnit\"' -IncludeDeletedObjects | Where-Object Name -like '*Sales*' | Restore-ADObject\n# ואז את המשתמשים שבתוכו","קודם משחזרים את ה-OU, ורק אחר כך את האובייקטים שהיו בו, אחרת אין לאן להחזיר אותם.",[["סדר","ה-OO חייב להיות קיים לפני שמחזירים לתוכו"]]],
  ["יצירת מדיה (IFM)","ntdsutil \"activate instance ntds\" ifm \"create sysvol full C:\\IFM\" quit quit","יוצר מדיית התקנה מ-DC קיים, לשכפול ראשוני מהיר של DC חדש באתר מרוחק.",[["create sysvol full","כולל גם את SYSVOL"],["IFM","מקצר שכפול ראשוני של שעות לדקות"]]],
  ["ניקוי DC שנפל","ntdsutil \"metadata cleanup\" \"remove selected server DC03\" quit quit","מנקה שאריות של DC שנפל ולא יחזור, כדי ששכפול לא ימשיך לנסות לפנות אליו.",[["metadata cleanup","הסרת אובייקטים של DC מת"],["remove selected server","בוחרים את ה-DC להסרה"]]]
 ],
 quiz:[
  ["מה כולל גיבוי AD?",["רק NTDS.dit","System State: NTDS, SYSVOL, רישום וקבצי אתחול","רק SYSVOL","כל הדיסק"],1,"גיבוי של NTDS.dit לבדו אינו נתמך לשחזור. צריך System State מלא."],
  ["מהו DSRM?",["כלי גיבוי","מצב אתחול מיוחד שבו NTDS כבוי, לשחזור מסד הנתונים","סוג של GPO","שירות שכפול"],1,"Directory Services Restore Mode. נכנסים אליו עם סיסמת DSRM שהוגדרה בהקמת ה-DC."],
  ["מה היתרון של AD Recycle Bin?",["גיבוי אוטומטי","שחזור מהיר של אובייקט מחוק עם SID וחברויות, בלי DSRM","מצפין אובייקטים","מאיץ שכפול"],1,"במקום שחזור Authoritative מורכב, משחזרים אובייקט שלם במלואו בפקודה אחת."],
  ["מתי משתמשים בשחזור Authoritative?",["תמיד","כשצריך להחזיר אובייקט שנמחק ושוכפל, כדי לדרוס את המחיקה","רק בהקמה","לעולם לא"],1,"סימון Authoritative נותן מספר גרסה גבוה, כך שהאובייקט המשוחזר דורס את המחיקה אצל כל ה-DC."],
  ["תוקף הגיבוי לא יעלה על:",["שבוע","חיי ה-Tombstone (ברירת מחדל 180 יום)","שנה","24 שעות"],1,"גיבוי ישן מ-Tombstone Lifetime ייצור אובייקטים ״מתים״ בשחזור ואינו נתמך."],

  ["Recycle Bin מופעל ומשתמש נמחק לפני שעה. מה הדרך הנקייה?",["ליצור אותו מחדש","Get-ADObject -IncludeDeletedObjects ואז Restore-ADObject","שחזור כל הדומיין","DSRM"],1,"משחזר את האובייקט המקורי עם ה-SID והחברויות. יצירה מחדש תיתן SID חדש והרשאות יישברו."],
  ["מה ההבדל בין Non-Authoritative ל-Authoritative?",["אין הבדל","Non-Auth מקבל שינויים מה-DC האחרים; Auth דורס אותם","Auth מהיר יותר","Non-Auth רק ל-SYSVOL"],1,"Non-Authoritative מסתנכרן עם העמיתים; Authoritative כופה את הגרסה המשוחזרת על כולם."],
  ["מה עושה IFM (Install From Media)?",["מגבה את ה-CA","יוצר מדיה לשכפול ראשוני מהיר של DC חדש","מנקה DC מת","מצפין NTDS"],1,"במקום לשכפל את כל ה-AD דרך קו איטי, בונים DC חדש ממדיה ורק הדלתא עוברת ברשת."],
  ["DC נפל ולא יחזור. אם לא הורד כמו שצריך, מה עושים?",["כלום","Metadata Cleanup להסרת שאריותיו","מאתחלים את כל ה-DC","משנים DNS"],1,"בלי ניקוי, שכפול ימשיך לנסות לפנות ל-DC המת וייכשל, ואובייקטים שלו יישארו תקועים."],
  ["שחזרתם OU שלם. באיזה סדר מחזירים?",["המשתמשים ואז ה-OU","ה-OU קודם, ואז האובייקטים שבתוכו","לא משנה","הכל בבת אחת תמיד"],1,"צריך שה-OU יהיה קיים לפני ששמחזירים לתוכו אובייקטים, אחרת אין LastKnownParent תקף."],

  ["שכחתם את סיסמת DSRM. מה עושים?",["בונים מחדש את ה-DC","ntdsutil set dsrm password","אין פתרון","מאפסים את krbtgt"],1,"מאפסים את סיסמת ה-DSRM עם ntdsutil, בתנאי שיש גישת admin ל-DC."],
  ["למה גיבוי של קובץ NTDS.dit לבדו לא מספיק?",["הוא גדול","השחזור אינו נתמך; צריך System State מלא עם SYSVOL והרישום","הוא מוצפן","אין בו משתמשים"],1,"AD תלוי גם ב-SYSVOL, ברישום ובמצב עקבי. העתקת קובץ חי אינה שחזור תקין."],
  ["כמה DC מומלץ לגבות?",["אף אחד, השכפול מספיק","לפחות DC אחד לכל דומיין, באופן קבוע","את כולם כל שעה","רק את ה-PDC"],1,"שכפול אינו גיבוי: מחיקה משוכפלת לכולם. צריך גיבוי אמיתי של DC לפחות אחד לכל דומיין."],
  ["מה הדרך המהירה ביותר להתאושש ממחיקת משתמש בטעות?",["שחזור מלא מגיבוי","AD Recycle Bin (אם הופעל מראש)","בנייה מחדש","Metadata Cleanup"],1,"אם Recycle Bin הופעל לפני המחיקה, השחזור הוא פקודה אחת. לכן מפעילים אותו מראש, לא אחרי."],
  ["שכפול אינו תחליף לגיבוי כי:",["הוא איטי","מחיקה או שחיתות משוכפלות לכל ה-DC","הוא יקר","הוא לא מוצפן"],1,"מה שקורה ל-AD משוכפל לכולם, כולל טעויות. גיבוי הוא נקודת זמן שאפשר לחזור אליה."]
 ]},

hyperv:{ label:"Hyper-V", title:"Hyper-V ו-Failover Cluster", en:"Hyper-V & Clustering", cat:"infra",
 lead:"כמעט כל שרת בארגון רץ היום כמכונה וירטואלית. Hyper-V הוא ה-hypervisor של Windows Server, ו-Failover Cluster נותן למכונות האלה זמינות גבוהה: אם מארח נופל, הן עולות מחדש על מארח אחר.",
 facts:["Gen 2","Dynamic Memory","vSwitch","Checkpoint","Live Migration","Quorum"],
 concepts:[
  ["Generation 1 מול 2","VM Generation","<p><b>Gen 1</b> מדמה חומרה ישנה (BIOS, IDE) לתאימות אחורה. <b>Gen 2</b> משתמש ב-UEFI, תומך ב-Secure Boot, אתחול מ-SCSI ו-PXE על רשת סינתטית, וביצועים טובים יותר. מערכות חדשות תמיד Gen 2. את ה-Generation אי אפשר לשנות אחרי יצירה.</p>"],
  ["זיכרון דינמי","Dynamic Memory","<p>במקום להקצות זיכרון קבוע, מגדירים מינימום, מקסימום ו-Startup, ו-Hyper-V מקצה לפי הצורך בפועל. מאפשר צפיפות גבוהה יותר. לא מתאים לכל עומס: SQL ו-Exchange מעדיפים זיכרון קבוע.</p>"],
  ["מתגים וירטואליים","Virtual Switch","<p>שלושה סוגי vSwitch: <b>External</b> מחבר לרשת הפיזית, <b>Internal</b> מחבר VMs למארח בלבד, <b>Private</b> מחבר VMs זה לזה בלי המארח. רוב ה-VMs על External. VLAN ID מוגדר ברמת מתאם ה-VM.</p>"],
  ["Checkpoints","Checkpoints","<p>תמונת מצב של VM לרגע נתון, לחזרה מהירה לפני שינוי מסוכן. <b>אזהרה</b>: Checkpoint אינו גיבוי, והוא פוגע בביצועים אם משאירים אותו זמן רב (קובץ ה-AVHDX גדל). אסור להשתמש ב-Checkpoints על DC או על שרתים עם מסדי נתונים, זה עלול לגרום ל-USN Rollback.</p><div class='tip'>על DC, חזרה מ-Checkpoint מסכנת את עקביות ה-AD. משחזרים DC מגיבוי נתמך, לא מ-snapshot.</div>"],
  ["Live Migration","Live Migration","<p>העברת VM פעילה ממארח למארח בלי השבתה (downtime אפס או כמעט). דורש מארחים באותו cluster או עם הגדרה מתאימה, ואחסון משותף או Shared Nothing. משמש לתחזוקת מארח בלי להפיל את ה-VMs.</p>"],
  ["Failover Cluster ו-Quorum","Clustering","<p>כמה מארחים מתאגדים ל-cluster; VM שמוגדרת High Availability עולה מחדש על מארח אחר אם המארח שלה נפל. <b>Quorum</b> מונע ״Split Brain״: רוב הקולות (מארחים + Witness) צריך להיות זמין כדי שה-cluster ירוץ. Witness (דיסק או קובץ) נותן קול נוסף במספר זוגי של מארחים.</p>"]
 ],
 flow:{title:"מה קורה כשמארח נופל",steps:[
  ["זיהוי","ה-cluster מזהה שמארח הפסיק להגיב (heartbeat אבד)."],
  ["Quorum","נבדק שיש עדיין רוב קולות (מארחים חיים + Witness). בלי רוב, ה-cluster עוצר למניעת Split Brain."],
  ["Failover","ה-VMs שרצו על המארח שנפל מסומנות להפעלה מחדש על מארחים אחרים."],
  ["הפעלה","ה-VMs עולות מחדש מהאחסון המשותף. זה אתחול, לא העברה חיה, אז יש הפסקה קצרה."],
  ["איזון","כשהמארח חוזר, אפשר להחזיר אליו VMs עם Live Migration, בלי השבתה."]
 ]},
 cmds:[
  ["רשימת VMs ומצבן","Get-VM | Select-Object Name, State, CPUUsage, @{n='MemGB';e={[math]::Round($_.MemoryAssigned/1GB,1)}}, Uptime","מציג את כל המכונות הווירטואליות על המארח, מצבן וצריכת המשאבים.",[["Get-VM","כל ה-VMs. אפשר -ComputerName למארח מרוחק"],["MemoryAssigned","זיכרון מוקצה בפועל (רלוונטי ל-Dynamic Memory)"]]],
  ["יצירת VM (Gen 2)","New-VM -Name WEB02 -MemoryStartupBytes 4GB -Generation 2 -NewVHDPath D:\\VMs\\WEB02.vhdx -NewVHDSizeBytes 80GB -SwitchName 'External'","יוצר מכונה חדשה מדור 2 עם דיסק ומתחבר למתג חיצוני.",[["-Generation 2","UEFI, Secure Boot. לא ניתן לשינוי אחר כך"],["-SwitchName","המתג הווירטואלי לחיבור"]]],
  ["זיכרון דינמי","Set-VMMemory WEB02 -DynamicMemoryEnabled $true -MinimumBytes 2GB -StartupBytes 4GB -MaximumBytes 8GB","מגדיר זיכרון דינמי עם גבולות. Hyper-V יקצה לפי הצורך בטווח.",[["-DynamicMemoryEnabled","הפעלה. לא מומלץ ל-SQL/Exchange"],["-Minimum/Startup/Maximum","גבולות ההקצאה"]]],
  ["Checkpoint לפני שינוי","Checkpoint-VM -Name WEB02 -SnapshotName 'לפני עדכון'\n# לחזור:  Restore-VMSnapshot -Name 'לפני עדכון' -VMName WEB02","יוצר נקודת חזרה לפני פעולה מסוכנת. זוכרים: לא על DC ולא כגיבוי קבוע.",[["Checkpoint-VM","תמונת מצב"],["Restore-VMSnapshot","חזרה לנקודה. כל השינויים מאז יאבדו"]]],
  ["ניקוי Checkpoints","Get-VMSnapshot -VMName WEB02 | Remove-VMSnapshot","מוחק Checkpoints ומאחד את ה-AVHDX לדיסק הראשי. חשוב: Checkpoint ישן פוגע בביצועים.",[["Remove-VMSnapshot","מיזוג הדיסקים. עלול לקחת זמן אם הצטבר הרבה"]]],
  ["Live Migration","Move-VM -Name WEB02 -DestinationHost HV02 -IncludeStorage -DestinationStoragePath D:\\VMs","מעביר VM פעילה למארח אחר בלי השבתה, כולל האחסון.",[["-DestinationHost","המארח היעד"],["-IncludeStorage","מעביר גם את הדיסקים (Shared Nothing)"]]],
  ["מצב ה-Cluster","Get-ClusterNode | Select-Object Name, State\nGet-ClusterGroup | Select-Object Name, OwnerNode, State","מציג את מצב מארחי ה-cluster ואת היכן כל קבוצת משאבים (VM) רצה.",[["Get-ClusterNode","מארחי ה-cluster ומצבם (Up/Down)"],["OwnerNode","על איזה מארח המשאב רץ כרגע"]]],
  ["הגדרת Quorum","Get-ClusterQuorum\nSet-ClusterQuorum -NodeAndFileShareMajority '\\\\FS01\\Witness'","מציג ומגדיר את מנגנון ה-Quorum. File Share Witness נותן קול נוסף במספר זוגי של מארחים.",[["Get-ClusterQuorum","תצורת ה-Quorum הנוכחית"],["-NodeAndFileShareMajority","מארחים + עד קובץ"]]]
 ],
 quiz:[
  ["מה ההבדל בין VM מדור 1 לדור 2?",["אין הבדל","Gen 2 משתמש ב-UEFI, תומך Secure Boot וביצועים טובים יותר","Gen 1 חדש יותר","Gen 2 רק ל-Linux"],1,"Gen 1 מדמה חומרה ישנה (BIOS); Gen 2 הוא UEFI. מערכות חדשות תמיד Gen 2."],
  ["אפשר לשנות את ה-Generation של VM אחרי יצירה?",["כן, בכל עת","לא, זה נקבע בעת היצירה","רק מ-2 ל-1","רק עם Live Migration"],1,"ה-Generation קבוע. אם צריך לשנות, בונים VM חדשה ומחברים את הדיסק."],
  ["מה עושה External vSwitch?",["מחבר VMs זה לזה בלבד","מחבר VMs לרשת הפיזית","מצפין תעבורה","מגבה VMs"],1,"External מחבר לרשת הפיזית. Internal מחבר למארח בלבד, Private בין VMs בלי המארח."],
  ["למה אסור להשתמש ב-Checkpoint על DC?",["זה איטי","חזרה מ-Checkpoint מסכנת עקביות AD (USN Rollback)","אין בו מקום","Checkpoints לא עובדים על DC"],1,"חזרה ל-snapshot מחזירה את ה-USN אחורה ושוברת את עקביות השכפול. משחזרים DC מגיבוי נתמך."],
  ["מה מאפשר Live Migration?",["גיבוי VM","העברת VM פעילה בין מארחים בלי השבתה","הצפנת VM","שכפול דיסק"],1,"מעבירים VM רצה ממארח למארח, שימושי לתחזוקת מארח בלי להפיל את המכונות."],

  ["למה Checkpoint אינו תחליף לגיבוי?",["הוא גדול","הוא תלוי ב-VM ובמארח ופוגע בביצועים לאורך זמן","הוא מוצפן","הוא איטי ליצירה"],1,"Checkpoint הוא נקודת חזרה קצרת-טווח. גיבוי אמיתי הוא עותק נפרד ועצמאי של ה-VM."],
  ["מה מונע Quorum?",["גישה לא מורשית","Split Brain: שני חלקי cluster שרצים במקביל ומשחיתים נתונים","מילוי דיסק","תקלת DNS"],1,"Quorum דורש רוב קולות כדי לרוץ, כך שרק צד אחד פעיל ולא נוצרים שני ׳מוחות׳ מתנגשים."],
  ["מתי נדרש Witness ב-cluster?",["תמיד","במספר זוגי של מארחים, לקול נוסף ששובר תיקו","רק עם 3 מארחים","אף פעם"],1,"במספר זוגי, Witness (דיסק או File Share) מספק קול נוסף כדי שלא ייווצר תיקו בהצבעת ה-Quorum."],
  ["לאיזה עומס לא מומלץ זיכרון דינמי?",["דפדפן","SQL Server ו-Exchange","שרת קבצים","DNS"],1,"מסדי נתונים מנהלים זיכרון בעצמם ומעדיפים הקצאה קבועה וצפויה."],
  ["מה קורה ל-VM עם High Availability כשהמארח שלה נופל?",["היא נמחקת","היא עולה מחדש (אתחול) על מארח אחר","היא עוברת חי בלי הפסקה","כלום"],1,"זה Failover, לא Live Migration: ה-VM מאותחלת על מארח אחר, אז יש הפסקה קצרה."],

  ["Checkpoint נשאר על VM חודשיים. מה הסיכון?",["אין סיכון","קובץ ה-AVHDX גדל ופוגע בביצועים ובמקום בדיסק","ה-VM מוצפנת","ה-VM מואטת רק באתחול"],1,"כל השינויים נכתבים לקובץ ההפרש שגדל. מוחקים Checkpoints ישנים כדי למזג חזרה לדיסק הראשי."],
  ["מה דורש Live Migration בין מארחים?",["שום דבר","cluster משותף או הגדרה מתאימה, ואחסון משותף או Shared Nothing","אותו דגם חומרה בדיוק","אתחול המארחים"],1,"צריך אמון בין המארחים ונתיב לאחסון. Shared Nothing מעביר גם את הדיסקים ברשת."],
  ["Get-ClusterGroup מראה OwnerNode. מה זה אומר?",["מי יצר את ה-VM","על איזה מארח המשאב (VM) רץ כרגע","מי הבעלים ברישיון","מיקום הגיבוי"],1,"OwnerNode הוא המארח הפעיל של קבוצת המשאבים. אחרי Failover הוא משתנה."],
  ["מהו Shared Nothing Live Migration?",["העברה בלי רשת","העברת VM בלי אחסון משותף, כולל הדיסקים","גיבוי","שכפול"],1,"מעביר גם את הזיכרון וגם את הדיסקים דרך הרשת, בלי צורך ב-SAN משותף."],
  ["למה מערכות חדשות נבנות כ-Gen 2?",["הן זולות יותר","UEFI, Secure Boot, אתחול מודרני וביצועים טובים יותר","Gen 1 לא נתמך","Gen 2 לא דורש רישוי"],1,"Gen 2 נותן אבטחה (Secure Boot) וביצועים. Gen 1 נשאר רק לתאימות עם מערכות ישנות."]
 ]},

exchange:{ label:"Exchange", title:"Exchange Server 2019", en:"Exchange 2019 · On-Premises", cat:"infra",
 lead:"הארגון מריץ Exchange Server 2019 עם שני שרתי תיבות דואר, mbx2 ו-mbx3, ב-DAG לזמינות. ניהול Exchange הוא עולם בפני עצמו: מסדי נתונים, תורים, זרימת דואר וחיבור ל-AD, הכל דרך Exchange Management Shell.",
 facts:["DAG","Mailbox DB","Transport","EMS","Autodiscover","mbx2/mbx3"],
 concepts:[
  ["DAG: זמינות תיבות","Database Availability Group","<p>DAG מחזיק עותקים של כל מסד נתונים על כמה שרתים (כאן mbx2 ו-mbx3). עותק אחד Active ושאר Passive. אם mbx2 נופל, מסדי הנתונים שלו עוברים (switchover/failover) ל-mbx3, והמשתמשים ממשיכים כמעט בלי הפרעה. מבוסס על רכיב ה-Failover Clustering של Windows.</p><div class='tip'>DAG דורש רשת תקינה בין החברים ו-Witness ליישוב תיקו, בדיוק כמו cluster רגיל.</div>"],
  ["מסדי נתונים ועותקים","Mailbox Databases","<p>תיבות דואר יושבות במסדי נתונים (EDB). לכל מסד יש עותק Active אחד ו-Passive ברשת ה-DAG. בודקים בריאות: שהעותקים מסונכרנים (Healthy), שה-Content Index תקין, ושה-ReplayQueue וה-CopyQueue קטנים.</p>"],
  ["זרימת דואר","Transport & Connectors","<p>דואר נכנס ויוצא דרך Connectors. <b>Receive Connector</b> מקבל (מהאינטרנט או משרתים פנימיים), <b>Send Connector</b> שולח החוצה. תור (Queue) שגדל מעיד על בעיה: DNS, תעודה, או יעד לא זמין. <code>Get-Queue</code> הוא הבדיקה הראשונה בתקלת דואר.</p>"],
  ["Autodiscover","Autodiscover","<p>המנגנון שבו Outlook מוצא אוטומטית את הגדרות התיבה. נשען על רשומת DNS (<code>autodiscover.corp.local</code>) ועל תעודה תקפה שמכסה את השם. תקלת Autodiscover = Outlook ש׳לא מתחבר׳ בלי סיבה גלויה.</p>"],
  ["Exchange Management Shell","EMS","<p>כל הניהול דרך PowerShell עם מודול Exchange. הפקודות ייחודיות: <code>Get-Mailbox</code>, <code>Get-MailboxDatabase</code>, <code>Get-Queue</code>, <code>Test-ServiceHealth</code>. אפשר גם ניהול מרחוק דרך EAC (Exchange Admin Center) בדפדפן.</p>"],
  ["סוף החיים ו-SE","Lifecycle","<p>Exchange 2019 (ו-2016) הגיעו לסוף תמיכה ב-14 באוקטובר 2025. תוכנית ה-ESU (עדכוני אבטחה בתשלום) מסתיימת באוקטובר 2026. הגרסה הנתמכת היחידה קדימה היא <b>Exchange Server SE</b> (Subscription Edition), עם שדרוג In-Place מ-Exchange 2019 CU15. ארגונים היברידיים לא מתוקנים עלולים להיחסם בזרימת דואר ל-Exchange Online.</p><div class='tip'>תכנון המעבר ל-SE (או ל-Exchange Online) הוא משימה פתוחה לכל מי שעדיין על 2019.</div>"]
 ],
 flow:{title:"חקירת דואר שלא נשלח",steps:[
  ["Get-Queue","בודקים את התורים על שרתי ה-Transport. תור שגדל מצביע על היעד התקוע."],
  ["סיבת העיכוב","LastError בתור מסביר למה: DNS של היעד, תעודה, או דחייה מהצד השני."],
  ["Send Connector","בודקים שה-Send Connector מוגדר נכון ושה-DNS/Smart Host שלו נגיש."],
  ["תעודה","אם זה TLS, בודקים שתעודת ה-Transport תקפה ולא פגה (Get-ExchangeCertificate)."],
  ["שחרור","אחרי התיקון, Retry-Queue דוחף את ההודעות שוב. מוודאים שהתור מתרוקן."]
 ]},
 cmds:[
  ["בריאות DAG ועותקים","Get-MailboxDatabaseCopyStatus * | Select-Object Name, Status, CopyQueueLength, ReplayQueueLength, ContentIndexState","הבדיקה המרכזית של ה-DAG: שכל העותקים Healthy/Mounted, התורים קטנים וה-Index תקין.",[["Status","Mounted (פעיל), Healthy (עותק מסונכרן)"],["CopyQueue/ReplayQueue","כמה לוגים ממתינים. גדל = בעיית שכפול"],["ContentIndexState","Healthy. Failed שובר חיפוש בתיבות"]]],
  ["מצב חברי ה-DAG","Get-DatabaseAvailabilityGroup -Status | Select-Object Name, Servers, OperationalServers\nGet-MailboxServer mbx2, mbx3","מראה אילו שרתים ב-DAG ואילו פעילים כרגע. כאן mbx2 ו-mbx3.",[["Servers","כל חברי ה-DAG"],["OperationalServers","מי פעיל כרגע"]]],
  ["תורים","Get-Queue -Server mbx2 | Where-Object MessageCount -gt 0 | Select-Object Identity, Status, MessageCount, NextHopDomain, LastError","מציג תורים לא ריקים, כמה הודעות תקועות ולמה. הבדיקה הראשונה בתקלת דואר.",[["MessageCount","כמה הודעות תקועות"],["LastError","סיבת העיכוב"],["NextHopDomain","יעד ההודעות בתור"]]],
  ["חיפוש תיבה","Get-Mailbox -Identity yossi.cohen | Select-Object DisplayName, Database, PrimarySmtpAddress, ProhibitSendQuota","מציג את פרטי התיבה: באיזה מסד היא, הכתובת הראשית ומכסת הדואר.",[["Database","באיזה Mailbox DB התיבה"],["ProhibitSendQuota","מכסה שמעליה אי אפשר לשלוח"]]],
  ["גודל תיבות","Get-MailboxStatistics -Database DB01 | Sort-Object TotalItemSize -Descending | Select-Object DisplayName, ItemCount, TotalItemSize -First 10","עשר התיבות הגדולות ביותר במסד נתונים. מתאים לאיתור מי ממלא את האחסון.",[["TotalItemSize","גודל התיבה"],["Sort מהגדול","לאיתור הצרכנים הגדולים"]]],
  ["בדיקת שירותים","Test-ServiceHealth\nGet-ServerHealth mbx2 | Where-Object AlertValue -ne 'Healthy'","Test-ServiceHealth בודק ששירותי Exchange הנדרשים רצים; Get-ServerHealth מציג רכיבים לא תקינים.",[["Test-ServiceHealth","שירותים שאמורים לרוץ לפי התפקיד"],["AlertValue","Healthy / Unhealthy לכל רכיב ניטור"]]],
  ["העברת מסדים לתחזוקה","Move-ActiveMailboxDatabase -Server mbx2 -ActivateOnServer mbx3","מעביר את כל העותקים הפעילים מ-mbx2 ל-mbx3 לפני תחזוקה, בלי להפיל משתמשים.",[["Move-ActiveMailboxDatabase","switchover מתוכנן, בשליטה"],["לפני תחזוקה","מעבירים, מתחזקים, מחזירים"]]],
  ["תעודות Exchange","Get-ExchangeCertificate | Select-Object Thumbprint, Services, NotAfter, Subject","מציג את תעודות Exchange, לאילו שירותים הן משמשות ומתי פגות. תעודה פגה שוברת Autodiscover ו-TLS.",[["Services","IIS, SMTP, IMAP וכו׳ שהתעודה משרתת"],["NotAfter","תפוגה. מחדשים לפני כן"]]]
 ],
 quiz:[
  ["מה נותן DAG?",["גיבוי דואר","זמינות: עותקי מסדי נתונים על כמה שרתים עם מעבר אוטומטי","הצפנה","סינון דואר זבל"],1,"Database Availability Group מחזיק עותקים (כאן על mbx2 ו-mbx3) ומעביר ביניהם בכשל."],
  ["בארגון זה, אילו שרתים הם חברי ה-DAG?",["DC01 ו-DC02","mbx2 ו-mbx3","FS01 ו-SQL01","mbx2 בלבד"],1,"שני שרתי התיבות mbx2 ו-mbx3 מחזיקים את עותקי מסדי הנתונים ב-DAG."],
  ["מה הבדיקה הראשונה בתקלת דואר שלא נשלח?",["Get-Mailbox","Get-Queue","Get-ADUser","dcdiag"],1,"Get-Queue מראה תורים תקועים ואת LastError שמסביר למה."],
  ["תעודת Exchange פגה. מה נשבר?",["רק IMAP","Autodiscover, TLS וחיבור Outprivate","גיבוי","DAG"],1,"תעודה פגה שוברת את Autodiscover ואת זרימת הדואר המוצפנת, ולרוב Outlook ׳מפסיק להתחבר׳."],
  ["מתי Exchange 2019 הגיע לסוף תמיכה?",["עדיין נתמך","14 באוקטובר 2025","2028","לא פורסם"],1,"2016 ו-2019 הגיעו ל-EOL ב-14/10/2025. ESU בתשלום נמשך עד אוקטובר 2026."],

  ["מה מציין ContentIndexState = Failed?",["תקלת רשת","חיפוש בתיבות לא יעבוד למסד הזה","התיבות נמחקו","ה-DAG נפל"],1,"אינדקס התוכן שבור, אז חיפוש לא ימצא תוצאות. בונים אותו מחדש."],
  ["מה ההבדל בין Receive ל-Send Connector?",["אין הבדל","Receive מקבל דואר, Send שולח החוצה","Receive רק פנימי","Send רק ל-DAG"],1,"Receive Connector מקבל הודעות נכנסות, Send Connector מנתב הודעות יוצאות ליעדים."],
  ["מהי הגרסה הנתמכת קדימה אחרי Exchange 2019?",["Exchange 2022","Exchange Server SE (Subscription Edition)","Exchange 2016","אין"],1,"SE היא הגרסה הנתמכת, עם שדרוג In-Place מ-Exchange 2019 CU15."],
  ["CopyQueueLength גדל והולך על עותק. מה זה מעיד?",["תקין","בעיית שכפול: הלוגים לא מגיעים לעותק","התיבות גדלות","חיפוש שבור"],1,"CopyQueue הוא לוגים שממתינים להעתקה לעותק. גדילה מתמשכת = בעיית רשת או שרת."],
  ["מה עושה Move-ActiveMailboxDatabase לפני תחזוקה?",["מוחק מסד","מעביר עותקים פעילים לשרת אחר בלי להפיל משתמשים","מגבה תיבות","מאתחל DAG"],1,"switchover מתוכנן: מעבירים את הפעילים ל-mbx3, מתחזקים את mbx2, ומחזירים."],

  ["ארגון היברידי עם Exchange 2019 לא מתוקן עלול:",["לעבוד כרגיל","להיחסם בזרימת דואר ל-Exchange Online","לאבד את ה-DAG","לקבל רישוי חינם"],1,"מערכת האכיפה של Microsoft מצמצמת ואז חוסמת זרימת דואר משרתים לא מתוקנים."],
  ["איך מנהלים Exchange בשורת הפקודה?",["cmd רגיל","Exchange Management Shell (EMS) עם מודול Exchange","דרך DNS","רק EAC"],1,"EMS הוא PowerShell עם פקודות Exchange ייעודיות כמו Get-Mailbox ו-Get-Queue."],
  ["למה DAG דורש Witness?",["לגיבוי","ליישוב תיקו ב-Quorum במספר זוגי של חברים","להצפנה","ל-Autodiscover"],1,"DAG מבוסס על Failover Clustering, ולכן צריך רוב קולות. Witness שובר תיקו בין שני חברים."],
  ["Get-MailboxDatabaseCopyStatus מראה Status = Mounted. מה זה אומר?",["העותק תקול","זהו העותק הפעיל שמשרת כרגע","העותק מושבת","צריך לאתחל"],1,"Mounted הוא העותק הפעיל. Healthy הם עותקים פסיביים מסונכרנים."],
  ["Autodiscover נשען על:",["DHCP","רשומת DNS ותעודה תקפה שמכסה את השם","GPO","DFS"],1,"Outlook מוצא את ה-autodiscover דרך DNS, והחיבור דורש תעודה תקפה לאותו שם."]
 ]},

iis:{ label:"IIS", title:"IIS — שרת אתרים", en:"IIS · Web Server", cat:"infra",
 lead:"IIS מריץ אתרים ואפליקציות web פנימיות: אינטרה-נט, ממשקי ניהול, שירותי API. ההבנה של Application Pools, Bindings ותעודות היא מה שמפריד בין ״האתר עובד״ ל״האתר נופל ואף אחד לא יודע למה״.",
 facts:["App Pool","Binding","AppPoolIdentity","SNI","https","Recycling"],
 concepts:[
  ["Application Pool","App Pools","<p>כל אתר או אפליקציה רצים בתוך Application Pool: תהליך (w3wp.exe) מבודד עם זהות והגדרות משלו. בידוד ב-Pools נפרדים מבטיח שאתר שקורס לא מפיל אחרים. לכל Pool גרסת .NET וזהות (Identity).</p><div class='tip'>ApplicationPoolIdentity הוא חשבון וירטואלי מבודד לכל Pool, ברירת המחדל המאובטחת. לגישה למשאבי רשת נותנים הרשאה ל-<code>IIS AppPool\\&lt;name&gt;</code> או משתמשים ב-gMSA.</div>"],
  ["Bindings","Bindings","<p>Binding קובע על מה האתר מאזין: פרוטוקול (http/https), כתובת IP, פורט, ו-Host Header (שם המארח). כמה אתרים יכולים לחלוק IP ופורט אם ה-Host Header שונה. ל-HTTPS על אותו IP משתמשים ב-SNI.</p>"],
  ["תעודות ו-HTTPS","HTTPS","<p>Binding של https קושר תעודה. התעודה חייבת לכסות את ה-Host Header (ב-SAN), ולהיות בתוקף ובשרשרת אמון. תעודה פגה או שם לא תואם = אזהרת דפדפן או כשל חיבור. <b>SNI</b> (Server Name Indication) מאפשר כמה תעודות על אותו IP:פורט.</p>"],
  ["Recycling ו-Idle","App Pool lifecycle","<p>Pool ממחזר את עצמו מדי פרק זמן (ברירת מחדל 29 שעות ועל שימוש זיכרון) כדי לשחרר דליפות. <b>Idle Timeout</b> (ברירת מחדל 20 דקות) מכבה Pool ללא תעבורה, מה שגורם ל׳טעינה איטית׳ בבקשה הראשונה. לאפליקציות קריטיות מכבים Idle Timeout או מפעילים Preload.</p>"],
  ["Authentication","Auth modes","<p>IIS תומך בכמה שיטות: <b>Anonymous</b> (ציבורי), <b>Windows Authentication</b> (כניסה שקופה עם חשבון הדומיין, מצוין לכלים פנימיים), ו-Forms/Basic. לכלי IT פנימי, Windows Authentication נותן SSO בלי מסך התחברות.</p>"],
  ["לוגים ואבחון","Logs & Failed Requests","<p>לוגי IIS (ב-<code>C:\\inetpub\\logs</code>) מתעדים כל בקשה עם קוד תגובה. 500 = שגיאת שרת, 503 = Pool נפל או עצר, 401 = אימות נכשל, 404 = לא נמצא. <b>Failed Request Tracing</b> נותן מעקב מפורט לבקשות שנכשלות לסירוגין.</p>"]
 ],
 flow:{title:"אבחון ׳האתר לא עובד׳",steps:[
  ["קוד התגובה","בודקים מה הדפדפן או הלוג מחזירים: 503, 500, 404 או 401. כל קוד מצביע למקום אחר."],
  ["App Pool","503 בדרך כלל אומר שה-Pool עצר. בודקים Get-IISAppPool ומפעילים מחדש."],
  ["Binding ותעודה","אם זה HTTPS: בודקים שה-Binding קיים ושהתעודה תקפה ומכסה את השם."],
  ["הרשאות","500/403 עשוי להיות הרשאת קובץ: ל-IIS AppPool\\&lt;name&gt; אין גישה לתיקיית האתר."],
  ["לוג","לוג ה-IIS ו-Event Viewer מראים את השגיאה המדויקת. Failed Request Tracing לכשל לסירוגין."]
 ]},
 cmds:[
  ["אתרים ומצבם","Import-Module WebAdministration\nGet-IISSite | Select-Object Name, State, Bindings","מציג את כל האתרים ב-IIS, אם הם פועלים, ועל מה הם מאזינים.",[["Get-IISSite","כל האתרים"],["State","Started / Stopped"],["Bindings","פרוטוקול, פורט ו-Host Header"]]],
  ["Application Pools","Get-IISAppPool | Select-Object Name, State, ManagedRuntimeVersion, @{n='Identity';e={$_.ProcessModel.IdentityType}}","מציג את ה-Pools, מצבם, גרסת .NET והזהות שלהם. Pool במצב Stopped מפיל את האתר שלו.",[["State","Started/Stopped. Stopped → 503"],["ManagedRuntimeVersion","גרסת .NET, או No Managed Code"],["IdentityType","ApplicationPoolIdentity מאובטח כברירת מחדל"]]],
  ["הפעלת Pool מחדש","Restart-WebAppPool -Name 'IntranetAppPool'","ממחזר Pool. הפתרון המיידי כשאתר נתקע או צורך יותר מדי זיכרון.",[["Restart-WebAppPool","עצירה והפעלה. מנקה מצב תקוע"],["Start-WebAppPool","הפעלה בלבד, אם עצר"]]],
  ["בדיקת Bindings","Get-WebBinding -Name 'Intranet' | Select-Object protocol, bindingInformation","מציג על מה האתר מאזין בדיוק: IP:פורט:HostHeader. מאתר התנגשויות או Binding חסר.",[["bindingInformation","בפורמט IP:Port:HostHeader"]]],
  ["תעודת HTTPS","Get-ChildItem IIS:\\SslBindings\nGet-ChildItem Cert:\\LocalMachine\\My | Where-Object Subject -match 'intranet' | Select-Object NotAfter, Thumbprint","מראה אילו תעודות קשורות ל-Bindings ומתי הן פגות. תעודה פגה = אזהרת דפדפן.",[["IIS:\\SslBindings","קישורי התעודות לפורטים"],["NotAfter","תפוגת התעודה"]]],
  ["הרשאה לתיקיית אתר","icacls C:\\inetpub\\wwwroot\\intranet /grant 'IIS AppPool\\IntranetAppPool:(OI)(CI)RX'","נותן ל-Pool הרשאת קריאה והרצה על תיקיית האתר. חוסר הרשאה גורם ל-500/403.",[["IIS AppPool\\<name>","חשבון ה-Pool הווירטואלי"],["(OI)(CI)RX","ירושה + Read&Execute"]]],
  ["ניתוח לוג IIS","Import-Csv C:\\inetpub\\logs\\LogFiles\\W3SVC1\\*.log -Delimiter ' ' -Header (…) | Group-Object sc-status | Sort-Object Count -Descending","מקבץ בקשות לפי קוד תגובה. ריכוז גבוה של 500 או 503 מצביע על הבעיה.",[["sc-status","קוד התגובה: 200, 404, 500, 503"],["Group-Object","כמה מכל קוד"]]],
  ["בקשות פעילות עכשיו","Get-IISAppPool | ForEach-Object { Get-WebRequest -AppPoolName $_.Name } 2>$null\n# או:\n(Get-IISServerManager).WorkerProcesses","מראה תהליכי w3wp פעילים ובקשות רצות. שימושי כשאתר ׳תקוע׳ על בקשה.",[["WorkerProcesses","תהליכי w3wp.exe הפעילים"]]]
 ],
 quiz:[
  ["מה מריץ אתר ב-IIS?",["ה-DC","Application Pool (תהליך w3wp מבודד)","DHCP","SYSVOL"],1,"כל אתר רץ ב-App Pool עם זהות והגדרות משלו. בידוד מונע שאתר אחד יפיל אחרים."],
  ["מה קובע Binding?",["גרסת .NET","פרוטוקול, IP, פורט ו-Host Header שהאתר מאזין להם","הרשאות","גיבוי"],1,"Binding קובע על מה האתר מאזין. כמה אתרים יכולים לחלוק IP:פורט אם ה-Host Header שונה."],
  ["קוד 503 מהאתר בדרך כלל אומר:",["לא נמצא","ה-Application Pool עצר או נפל","אימות נכשל","הצלחה"],1,"503 Service Unavailable מצביע לרוב על Pool שעצר. בודקים ומפעילים מחדש."],
  ["מהו ApplicationPoolIdentity?",["חשבון admin","חשבון וירטואלי מבודד לכל Pool, ברירת המחדל המאובטחת","קבוצת דומיין","תעודה"],1,"זהות מבודדת לכל Pool. לגישה לרשת נותנים הרשאה ל-IIS AppPool\\&lt;name&gt; או gMSA."],
  ["מה מאפשר SNI?",["גיבוי","כמה תעודות HTTPS על אותו IP:פורט","הצפנת דיסק","איזון עומסים"],1,"Server Name Indication נותן לבחור תעודה לפי שם המארח, כך שכמה אתרי https חולקים IP."],

  ["אתר HTTPS מציג אזהרת דפדפן. מה הסיבה הסבירה?",["Pool עצר","תעודה פגה, לא תואמת לשם, או שרשרת אמון חסרה","הרשאת קובץ","404"],1,"בעיית תעודה: פגה, ה-SAN לא כולל את השם, או שהלקוח לא סומך על ה-CA."],
  ["Idle Timeout של Pool גורם ל:",["קריסה","טעינה איטית בבקשה הראשונה אחרי חוסר פעילות","אובדן נתונים","אזהרת תעודה"],1,"אחרי 20 דקות ללא תעבורה ה-Pool נכבה, והבקשה הבאה ממתינה לטעינה מחדש. מכבים Idle לאפליקציות קריטיות."],
  ["איזו שיטת אימות נותנת SSO לכלי IT פנימי?",["Anonymous","Windows Authentication","Basic","Forms"],1,"Windows Authentication מזהה את המשתמש עם חשבון הדומיין בלי מסך התחברות."],
  ["קוד 500 עם 403 יכול להעיד על:",["תקלת רשת","חוסר הרשאת קובץ ל-IIS AppPool\\&lt;name&gt; על תיקיית האתר","Pool תקין","תעודה"],1,"אם לזהות ה-Pool אין גישה לקבצי האתר, הבקשות נכשלות. נותנים Read&Execute."],
  ["למה App Pool ממחזר את עצמו מדי פעם?",["לגיבוי","לשחרר דליפות זיכרון ולרענן את התהליך","להצפין","לאיזון"],1,"Recycling תקופתי (ברירת מחדל 29 שעות / שימוש זיכרון) מונע הצטברות בעיות בתהליך ארוך-חיים."],

  ["איפה נמצאים לוגי ה-IIS?",["ברישום","C:\\inetpub\\logs","ב-AD","ב-SYSVOL"],1,"לוגי IIS ב-C:\\inetpub\\logs\\LogFiles, עם קוד תגובה (sc-status) לכל בקשה."],
  ["מה עושה Restart-WebAppPool?",["מוחק אתר","ממחזר את ה-Pool (עצירה והפעלה)","מאתחל את השרת","מחליף תעודה"],1,"הפתרון המיידי ל-Pool תקוע או זולל זיכרון: ממחזר את התהליך בלי לאתחל את השרת."],
  ["שני אתרים על אותו IP ופורט 443. מה מאפשר זאת?",["אסור","Host Header שונה + SNI","שני כרטיסי רשת","אי אפשר"],1,"Host Header מבדיל ביניהם, ו-SNI מאפשר תעודה שונה לכל אחד על אותו IP:פורט."],
  ["Failed Request Tracing שימושי במיוחד ל:",["גיבוי","כשל לסירוגין שקשה לשחזר","הצפנה","איזון עומסים"],1,"הוא מתעד מעקב מפורט לבקשות שעונות לתנאי (למשל קוד 500), גם כשהכשל קורה רק לפעמים."],
  ["מה ההמלצה לגישת Pool למשאבי רשת (שרת קבצים, SQL)?",["Administrator","הרשאה ל-IIS AppPool\\&lt;name&gt; או gMSA","Everyone","אין צורך"],1,"נותנים הרשאה לזהות הווירטואלית של ה-Pool, או משתמשים ב-gMSA לחשבון שירות מנוהל ומאובטח."]
 ]},

nps:{ label:"NPS / RADIUS", title:"NPS ו-RADIUS", en:"NPS · RADIUS · 802.1X", cat:"infra",
 lead:"NPS הוא שרת ה-RADIUS של Windows. הוא מאמת מי מתחבר ל-Wi-Fi, ל-VPN ולמתגים מנוהלים, מול חשבונות ה-AD. פגיעות BlastRADIUS (2024) הפכה את הקשחת NPS ממומלצת לחובה.",
 facts:["RADIUS","802.1X","Connection Policy","Network Policy","EAP","BlastRADIUS"],
 concepts:[
  ["RADIUS ו-NPS","RADIUS basics","<p>RADIUS הוא פרוטוקול אימות מרכזי. מתג, נקודת Wi-Fi או שרת VPN (ה-<b>RADIUS Client</b>) שולחים את בקשת האימות ל-NPS, שבודק מול AD ומחזיר אישור או דחייה, יחד עם מאפיינים (VLAN, הרשאות). כך אין צורך בחשבונות מקומיים על כל התקן.</p>"],
  ["802.1X","802.1X","<p>תקן לבקרת גישה לרשת ברמת הפורט. לפני אימות מוצלח, המתג לא נותן גישה (או נותן VLAN אורחים). משולב עם תעודות: המחשב מציג תעודה, NPS מאמת, והמתג פותח את הפורט ל-VLAN הנכון. מונע חיבור התקנים לא מורשים לשקע רשת.</p>"],
  ["Connection מול Network Policy","Policies","<p><b>Connection Request Policy</b> מחליטה אם NPS מטפל בבקשה או מעביר אותה הלאה. <b>Network Policy</b> מחליטה אם לאשר, לפי תנאים (קבוצת AD, סוג חיבור, שעה) ומגדירה את ההרשאות (שיטת EAP, VLAN). הסדר חשוב: המדיניות הראשונה שתנאיה מתקיימים קובעת.</p><div class='tip'>תקלה נפוצה: סדר מדיניות שגוי, או קבוצה שלא נכללה בתנאי, וכך משתמש לגיטימי נדחה.</div>"],
  ["שיטות EAP","EAP methods","<p><b>PEAP</b> (עם סיסמה) נפוץ אבל חשוף יותר; <b>EAP-TLS</b> (עם תעודות משני הצדדים) הוא החזק והמומלץ. EAP-TLS דורש PKI שמנפיק תעודות למחשבים ולמשתמשים, ולכן NPS נשען על ADCS.</p>"],
  ["BlastRADIUS","CVE-2024-3596","<p>פגיעות 2024 שמנצלת את חוסר ההגנה על Access-Request. ההקשחה: לדרוש <b>Message-Authenticator</b> בכל בקשה ולהפעיל <code>limitProxyState</code>. מריצים קודם במצב Audit (אירועים 4419/4420) כדי לאתר לקוחות לא תואמים, ואז עוברים ל-Enable (4418). הגנה חלה על רשתות RADIUS לא מאובטחות; מעל VPN/IPsec הסיכון פוחת.</p>"],
  ["ניטור","Monitoring","<p>אירועי NPS ביומן Security: <b>6272</b> גישה אושרה, <b>6273</b> גישה נדחתה (עם קוד סיבה), <b>6274</b> בקשה נזרקה. דחיות חוזרות לאותו משתמש/התקן מצביעות על מדיניות שגויה, תעודה פגה, או ניסיון גישה לא מורשה.</p>"]
 ],
 flow:{title:"אימות 802.1X ל-Wi-Fi",steps:[
  ["חיבור","המכשיר מתחבר ל-SSID. נקודת ה-Wi-Fi (RADIUS Client) מבקשת אימות."],
  ["העברה ל-NPS","הבקשה מגיעה ל-NPS עם Message-Authenticator (אחרי הקשחת BlastRADIUS)."],
  ["Connection Policy","NPS מחליט שהוא מטפל בבקשה (ולא מעביר הלאה)."],
  ["Network Policy","בודק תנאים: המשתמש בקבוצה המורשית? שיטת ה-EAP מתאימה? אם כן, אישור."],
  ["תשובה","NPS מחזיר אישור עם VLAN. המתג/נקודה פותחים את הגישה ל-VLAN הנכון."]
 ]},
 cmds:[
  ["RADIUS Clients","Get-NpsRadiusClient | Select-Object Name, Address, Enabled","מציג את ההתקנים שמורשים לשלוח בקשות ל-NPS: מתגים, נקודות Wi-Fi, שרתי VPN.",[["Get-NpsRadiusClient","הלקוחות המוגדרים"],["Address","כתובת ה-IP של המתג/נקודה"]]],
  ["גישות שאושרו","Get-WinEvent -FilterHashtable @{LogName='Security'; Id=6272} -MaxEvents 20","מציג אימותים מוצלחים אחרונים דרך NPS. מתאים לאימות שמשתמש אכן התחבר.",[["Id=6272","Network Policy Server granted access"]]],
  ["גישות שנדחו","Get-WinEvent -FilterHashtable @{LogName='Security'; Id=6273} | Select-Object TimeCreated, Message","מציג דחיות, עם קוד הסיבה. הכלי המרכזי לאבחון ׳למה המשתמש לא מתחבר׳.",[["Id=6273","denied access, עם Reason Code"],["Reason Code","למה נדחה: מדיניות, תעודה, קבוצה"]]],
  ["הקשחת BlastRADIUS (Audit)","netsh nps set limitproxystate all = \"audit\"\nnetsh nps set requiremsgauth all = \"audit\"","מפעיל את הגנת CVE-2024-3596 במצב ביקורת: רואים מי לא תואם (אירועים 4419/4420) בלי לחסום.",[["limitproxystate audit","מתעד בקשות בלי Message-Authenticator"],["requiremsgauth audit","מתעד תגובות שרת בלי Message-Authenticator"]]],
  ["הקשחת BlastRADIUS (Enable)","netsh nps set limitproxystate all = \"enable\"\nnetsh nps set requiremsgauth all = \"enable\"","אחרי שה-Audit נקי, עוברים לאכיפה: בקשות בלי Message-Authenticator נדחות (אירוע 4418).",[["enable","אכיפה. בקשות לא תואמות נזרקות"],["לפני כן","ודאו שה-Audit לא מראה לקוחות תקינים שנחסמים"]]],
  ["דרישת Message-Authenticator ללקוח","netsh nps set client name = \"Switch-Floor2\" requireauthattrib = yes","דורש Message-Authenticator מלקוח RADIUS ספציפי. הגנה נקודתית על מתג מסוים.",[["requireauthattrib = yes","דורש את המאפיין מהלקוח הזה"]]],
  ["בקשות שנזרקו","Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4418,4419,4420} -MaxEvents 30","אירועי ההקשחה: 4418 נזרק (Enable), 4419/4420 אזהרות Audit. מראים את השפעת ההגנה.",[["4418","נזרק באכיפה"],["4419/4420","אזהרת Audit, עדיין מעובד"]]],
  ["ייצוא/גיבוי תצורת NPS","Export-NpsConfiguration -Path C:\\Temp\\nps-config.xml","מגבה את כל תצורת NPS (לקוחות ומדיניות) לקובץ XML. לשחזור או להעתקה לשרת NPS שני.",[["Export-NpsConfiguration","כל התצורה"],["Import-NpsConfiguration","שחזור, או הקמת NPS שני זהה"]]]
 ],
 quiz:[
  ["מה תפקיד NPS?",["שרת DNS","שרת RADIUS: מאמת גישה ל-Wi-Fi/VPN/מתגים מול AD","שרת קבצים","שרת גיבוי"],1,"NPS מקבל בקשות מ-RADIUS Clients ובודק מול AD, ומחזיר אישור/דחייה עם מאפיינים."],
  ["מיהו RADIUS Client?",["המשתמש","ההתקן ששולח את בקשת האימות: מתג, נקודת Wi-Fi, שרת VPN","ה-DC","הדפדפן"],1,"הלקוח הוא ההתקן שמתווך, לא המשתמש הסופי. הוא שולח את הבקשה ל-NPS."],
  ["מה עושה 802.1X?",["מצפין דיסק","בקרת גישה ברמת הפורט: אין גישה לרשת לפני אימות","מגבה","מאיץ רשת"],1,"לפני אימות מוצלח המתג חוסם את הפורט או נותן VLAN אורחים. מונע חיבור התקנים לא מורשים."],
  ["איזו שיטת EAP היא החזקה והמומלצת?",["PAP","EAP-TLS (תעודות משני הצדדים)","CHAP","PEAP בלבד"],1,"EAP-TLS משתמש בתעודות, ולכן נשען על PKI. חזק יותר מ-PEAP שמבוסס סיסמה."],
  ["איזה Event ID מציין שגישה נדחתה ב-NPS?",["6272","6273","4624","1102"],1,"6272 אושרה, 6273 נדחתה (עם קוד סיבה), 6274 נזרקה."],

  ["מה ההבדל בין Connection Request Policy ל-Network Policy?",["אין הבדל","Connection מחליטה אם לטפל בבקשה; Network מחליטה אם לאשר ומגדירה הרשאות","Connection מאשרת","Network רק ל-VPN"],1,"Connection Request Policy מנתבת את הבקשה; Network Policy קובעת אישור/דחייה ומאפיינים."],
  ["למה סדר ה-Network Policies חשוב?",["לא חשוב","המדיניות הראשונה שתנאיה מתקיימים קובעת","האחרונה קובעת","הן רצות במקביל"],1,"NPS בודק מלמעלה למטה ועוצר במדיניות הראשונה שמתאימה. סדר שגוי גורם לדחיות או אישורים לא נכונים."],
  ["מה דורשת הקשחת BlastRADIUS (CVE-2024-3596)?",["החלפת סיסמאות","דרישת Message-Authenticator ו-limitProxyState","כיבוי NPS","תעודה חדשה"],1,"מחייבים Message-Authenticator בכל בקשה. מריצים קודם Audit ואז Enable."],
  ["למה מריצים את הקשחת BlastRADIUS קודם במצב Audit?",["זה מהיר","כדי לאתר לקוחות לא תואמים (אירועים 4419/4420) בלי לחסום אותם","זו דרישת רישוי","Audit חזק יותר"],1,"אכיפה מיידית עלולה לחסום מתגים ישנים. Audit מראה מי לא תואם לפני המעבר ל-Enable."],
  ["משתמש לגיטימי נדחה ב-802.1X. מה כדאי לבדוק קודם?",["את מהירות הרשת","אירוע 6273 עם קוד הסיבה, וסדר/תנאי ה-Network Policy","את ה-DNS","את גודל הדיסק"],1,"6273 מכיל Reason Code שמסביר למה נדחה: מדיניות לא מתאימה, קבוצה חסרה, או תעודה פגה."],

  ["למה NPS עם EAP-TLS נשען על ADCS?",["לגיבוי","כי EAP-TLS דורש תעודות למחשבים ולמשתמשים","לרישוי","ל-DNS"],1,"EAP-TLS מאמת עם תעודות, שה-PKI (ADCS) מנפיק ומחדש, לרוב דרך Autoenrollment."],
  ["מה מחזיר NPS ללקוח באישור גישה?",["סיסמה","אישור + מאפיינים כמו VLAN והרשאות","תעודה חדשה","כתובת DNS"],1,"NPS מחזיר Accept עם מאפיינים: לאיזה VLAN לשייך, הגבלות זמן, וכו׳."],
  ["מתי ההגנה של BlastRADIUS קריטית במיוחד?",["תמיד שווה","על רשתות RADIUS לא מאובטחות (לא מעל VPN/IPsec)","רק על DC","רק ל-Wi-Fi אורחים"],1,"הסיכון גבוה כשתעבורת RADIUS עוברת ברשת לא מוגנת. מעל VPN/IPsec הפגיעות פוחתת, אבל ההקשחה עדיין מומלצת."],
  ["אירוע 4418 ב-NPS מציין:",["אישור","בקשה שנזרקה באכיפת ההקשחה (Enable)","כשל DNS","נעילת חשבון"],1,"4418 הוא בקשה שנזרקה כי חסר בה Message-Authenticator, אחרי מעבר ל-Enable."],
  ["איך מגבים את תצורת NPS לשרת שני?",["מעתיקים קבצים","Export-NpsConfiguration ואז Import בשרת השני","gpupdate","dcdiag"],1,"Export/Import-NpsConfiguration מעתיקים לקוחות ומדיניות, להקמת NPS שני זהה לזמינות."]
 ]},

kms:{ label:"KMS", title:"הפעלה ברשת סגורה", en:"Volume Activation · KMS", cat:"infra",
 lead:"מערכות Windows ו-Office צריכות הפעלה (Activation). ברשת מחוברת זה שקוף, אבל ברשת סגורה בלי אינטרנט צריך שרת הפעלה פנימי. KMS ו-ADBA פותרים זאת בלי שאף מחשב יפנה החוצה.",
 facts:["KMS","ADBA","GVLK","Activation Threshold","180 יום","slmgr"],
 concepts:[
  ["למה צריך הפעלה פנימית","Offline activation","<p>ברשת סגורה, מחשב לא יכול לפנות לשרתי מיקרוסופט להפעלה. בלי פתרון פנימי, Windows ו-Office יעברו למצב לא-מופעל (הודעות, הגבלות). KMS או ADBA מפעילים את כל הארגון מתוך הרשת, בלי אינטרנט.</p>"],
  ["KMS","Key Management Service","<p>שרת KMS אחד (או שניים) מפעיל את כל הלקוחות ברשת. הלקוחות פונים אליו כל פרק זמן ומתחדשים. ה-KMS עצמו מופעל פעם אחת מול מיקרוסופט (או טלפונית ברשת סגורה) עם מפתח KMS Host.</p><div class='tip'>לקוחות מוצאים את ה-KMS אוטומטית דרך רשומת SRV ב-DNS (<code>_vlmcs._tcp</code>) שה-KMS רושם.</div>"],
  ["ADBA: הפעלה מבוססת AD","Active Directory-Based Activation","<p>החלופה המודרנית ל-KMS: ההפעלה מאוחסנת ב-AD עצמו. כל מחשב חבר דומיין מופעל אוטומטית בעלייה, בלי שרת KMS ובלי ספירת מינימום. פשוט יותר, אבל עובד רק למכונות חברות דומיין (Windows 8/2012 ואילך).</p>"],
  ["GVLK","Generic Volume License Keys","<p>לקוחות Volume מגיעים עם מפתח ציבורי (GVLK) שמפנה אותם ל-KMS/ADBA במקום להפעלה ישירה. לא צריך להקליד מפתח ייחודי בכל מחשב; ה-GVLK זהה לכל מהדורה, והוא רק ׳אומר׳ למחשב לחפש שרת הפעלה פנימי.</p>"],
  ["ספירת מינימום של KMS","Activation Threshold","<p>KMS דורש מינימום לקוחות כדי להתחיל להפעיל: <b>25</b> למחשבי לקוח, <b>5</b> לשרתים. מתחת לסף, הלקוחות לא יופעלו. בארגון קטן זו סיבה נפוצה ל׳KMS לא מפעיל׳, ואז עדיף ADBA שאין לו סף.</p>"],
  ["חידוש וגרייס","Renewal & Grace","<p>הפעלת KMS תקפה ל-<b>180 יום</b>, והלקוח מנסה לחדש כל 7 ימים. כל עוד הוא רואה את ה-KMS, הוא נשאר מופעל. מחשב שמנותק מעל 180 יום יעבור ל-Grace ואז להתראות. ADBA לעומת זאת לא פג כל עוד המחשב בדומיין.</p>"]
 ],
 flow:{title:"הפעלת מחשב חדש ברשת סגורה",steps:[
  ["GVLK","למחשב מותקן GVLK (ברירת מחדל במהדורת Volume), שמפנה אותו לחיפוש שרת הפעלה פנימי."],
  ["מציאת שרת","ADBA: המחשב בודק את אובייקט ההפעלה ב-AD. KMS: מוצא את ה-KMS דרך רשומת SRV _vlmcs ב-DNS."],
  ["הפעלה","ADBA מפעיל מיד בעלייה. KMS מפעיל אם עבר את סף המינימום (25/5)."],
  ["אישור","המחשב מקבל אישור הפעלה בתוקף 180 יום. slmgr /dlv מראה את הסטטוס."],
  ["חידוש","הלקוח מחדש אוטומטית (KMS כל 7 ימים). ב-ADBA נשאר מופעל כל עוד הוא בדומיין."]
 ]},
 cmds:[
  ["מצב הפעלה","slmgr /dlv","מציג מידע מפורט על ההפעלה: סוג המפתח, סטטוס, ימים שנותרו וכתובת ה-KMS. הבדיקה הבסיסית.",[["/dlv","Detailed License Information"],["License Status","Licensed = מופעל"]]],
  ["ימים שנותרו","slmgr /xpr","מראה עד מתי ההפעלה תקפה. מהיר יותר מ-/dlv כשרק רוצים לדעת אם מופעל.",[["/xpr","expiration. ׳will expire׳ או ׳permanently activated׳"]]],
  ["הגדרת KMS Host בלקוח","slmgr /skms kms01.corp.local:1688\nslmgr /ato","מפנה לקוח ל-KMS ספציפי ומפעיל מיד. שימושי כשאיתור ה-SRV האוטומטי נכשל.",[["/skms","קובע את כתובת ה-KMS ידנית"],["/ato","Activate Now, מפעיל מיד"]]],
  ["ספירת לקוחות KMS","slmgr /dlv  (על ה-KMS Host)","על שרת ה-KMS, מציג את Current count — כמה לקוחות פנו. מתחת ל-25/5 אין הפעלה.",[["Current count","כמה לקוחות נספרו. צריך 25 ללקוחות, 5 לשרתים"],["Minimum count","הסף הנדרש"]]],
  ["רשומת SRV של KMS","Resolve-DnsName -Type SRV _vlmcs._tcp.corp.local","בודק שה-KMS רשם את רשומת ה-SRV שלקוחות מוצאים דרכה. חסרה = לקוחות לא מוצאים KMS.",[["_vlmcs._tcp","הרשומה שה-KMS רושם אוטומטית"]]],
  ["הפעלת ADBA","Get-WindowsFeature VolumeActivation | Install-WindowsFeature\nvbs: slmgr /ipk <KMS_Host_Key>  ואז  Add-ADBA דרך vactool","מקים הפעלה מבוססת AD. אחרי ההגדרה, כל מחשב חבר דומיין מופעל בעלייה, בלי סף.",[["VolumeActivation","התפקיד שמנהל ADBA/KMS"],["ADBA","אין סף מינימום, אין צורך בשרת KMS ייעודי"]]],
  ["החלפת מפתח GVLK","slmgr /ipk NPPR9-FWDCX-D2C8J-H872K-2YT43","מתקין GVLK (כאן Windows 10/11 Enterprise) כדי להחזיר מחשב למצב לקוח KMS אחרי שהוקלד מפתח אחר.",[["/ipk","Install Product Key"],["GVLK","מפתח ציבורי זהה לכל המהדורה, מפנה ל-KMS/ADBA"]]],
  ["בדיקת הפעלת Office","cscript ospp.vbs /dstatus","מתוך תיקיית Office, מציג את סטטוס הפעלת Office (בנפרד מ-Windows).",[["ospp.vbs","כלי ההפעלה של Office"],["/dstatus","סטטוס הרישוי"]]]
 ],
 quiz:[
  ["למה צריך הפעלה פנימית ברשת סגורה?",["לחיסכון","מחשבים לא יכולים לפנות לשרתי מיקרוסופט, ובלי פתרון פנימי לא יופעלו","לגיבוי","לרישוי כפול"],1,"בלי אינטרנט, KMS או ADBA מפעילים את כל הארגון מתוך הרשת."],
  ["מה עושה שרת KMS?",["מגבה מחשבים","מפעיל את כל הלקוחות ברשת מתוך הארגון","מנהל DNS","מצפין דיסקים"],1,"KMS אחד מפעיל את כל הלקוחות, שמתחדשים מולו תקופתית. הוא עצמו מופעל פעם אחת מול מיקרוסופט."],
  ["איך לקוחות מוצאים את ה-KMS אוטומטית?",["דרך DHCP","דרך רשומת SRV _vlmcs._tcp ב-DNS","דרך GPO","ידנית בלבד"],1,"ה-KMS רושם רשומת SRV, והלקוחות מוצאים אותו דרכה בלי הגדרה ידנית."],
  ["מה היתרון של ADBA על KMS?",["מהיר יותר","הפעלה אוטומטית לחברי דומיין בלי שרת ובלי סף מינימום","מצפין","זול יותר ברישוי"],1,"ADBA מאחסן את ההפעלה ב-AD; כל מחשב חבר דומיין מופעל בעלייה, בלי ספירת מינימום."],
  ["מהו GVLK?",["מפתח ייחודי לכל מחשב","מפתח ציבורי זהה שמפנה את הלקוח ל-KMS/ADBA","סיסמת admin","תעודה"],1,"Generic Volume License Key זהה לכל המהדורה, ורק מפנה את המחשב לחפש שרת הפעלה פנימי."],

  ["כמה לקוחות מינימום צריך KMS כדי להפעיל מחשבי לקוח?",["5","25","50","1"],1,"25 למחשבי לקוח, 5 לשרתים. מתחת לסף, KMS לא מפעיל."],
  ["בארגון קטן מאוד, KMS לא מפעיל. מה הפתרון הטוב?",["לקנות עוד מחשבים","לעבור ל-ADBA שאין לו סף מינימום","להתעלם","להתקין מפתחות ידניים בכל מחשב"],1,"ADBA לא דורש מספר מינימום, ולכן מתאים לסביבות קטנות שלא מגיעות ל-25/5."],
  ["כמה זמן תקפה הפעלת KMS?",["30 יום","180 יום, עם חידוש כל 7 ימים","שנה","לנצח"],1,"180 יום. כל עוד הלקוח רואה את ה-KMS ומחדש, הוא נשאר מופעל."],
  ["מה עושה slmgr /dlv?",["מפעיל מחדש","מציג מידע מפורט על ההפעלה והסטטוס","מוחק מפתח","מחדש הפעלה"],1,"Detailed License Information: סוג מפתח, סטטוס, ימים שנותרו, וכתובת KMS."],
  ["מחשב ב-ADBA מנותק 200 יום וחוזר לדומיין. מה קורה?",["נשאר לא מופעל","מופעל שוב בעלייה, כי ADBA לא פג כל עוד הוא בדומיין","צריך מפתח חדש","עובר ל-Grace לצמיתות"],1,"ADBA מפעיל בכל עלייה של מחשב חבר דומיין, בלי תלות ב-180 יום של KMS."],

  ["ה-KMS רשם SRV אבל לקוח לא מופעל. מה כדאי לבדוק?",["את גודל הדיסק","את ספירת הלקוחות (Current count) מול הסף","את ה-RAM","את ה-GPO"],1,"אם Current count מתחת ל-25/5, ה-KMS לא מתחיל להפעיל, גם אם הלקוח מוצא אותו."],
  ["איך מפנים לקוח ל-KMS ספציפי ידנית?",["slmgr /ato","slmgr /skms kms01.corp.local:1688","slmgr /dlv","ipconfig"],1,"slmgr /skms קובע את כתובת ה-KMS, ו-slmgr /ato מפעיל מיד. שימושי כשאיתור SRV נכשל."],
  ["איזה פורט משמש KMS?",["389","1688","443","53"],1,"KMS מאזין ב-TCP 1688. רשומת ה-SRV מצביעה אליו."],
  ["הפעלת Office נבדקת עם:",["slmgr /dlv","cscript ospp.vbs /dstatus","gpresult","dcdiag"],1,"Office מופעל בנפרד מ-Windows. ospp.vbs הוא כלי ההפעלה של Office."],
  ["GVLK למחשב הוקלף בטעות והוחלף במפתח אחר. איך מחזירים אותו ללקוח KMS?",["מתקינים מחדש את Windows","slmgr /ipk &lt;GVLK&gt;","slmgr /dlv","קונים מפתח"],1,"מתקינים מחדש את ה-GVLK המתאים למהדורה עם /ipk, והמחשב חוזר לחפש KMS/ADBA."]
 ]}
});
