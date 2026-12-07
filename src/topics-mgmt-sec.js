/* Management & security topics: GPO, Entra Connect, security events,
   AD hardening, Windows LAPS, PKI/ADCS. Same schema as the core topics. */
window.TOPICS = window.TOPICS || {};
Object.assign(window.TOPICS, {
gpo:{ label:"GPO", title:"Group Policy", en:"Group Policy · GPO", cat:"mgmt",
 lead:"GPO מחיל הגדרות ומדיניות על משתמשים ומחשבים לפי מיקומם ב-AD. זה הכלי המרכזי לניהול תצורה אחיד בארגון, מנעילת מסך ועד הקשחת אבטחה.",
 facts:["LSDOU","gpupdate","gpresult","SYSVOL","Block Inheritance","WMI Filter"],
 concepts:[
  ["סדר ההחלה: LSDOU","Processing Order","<p>המדיניות מוחלת בסדר קבוע: <b>L</b>ocal, <b>S</b>ite, <b>D</b>omain, <b>O</b>U (מהחיצוני לפנימי). מי שמוחל אחרון מנצח, ולכן GPO על OU ספציפי גובר על Default Domain Policy.</p><div class='tip'>כלל אצבע: ככל שה-GPO קרוב יותר לאובייקט, כך הוא חזק יותר, אלא אם הוגדר Enforced.</div>"],
  ["Link, Enforced, Block Inheritance","Link & Override","<p>GPO נוצר פעם אחת ו-<b>מקושר</b> (Link) לאתר, דומיין או OU. <b>Enforced</b> על קישור מכריח אותו גם על OU שחסם ירושה. <b>Block Inheritance</b> על OU עוצר GPO מלמעלה, חוץ מ-Enforced.</p>"],
  ["Computer מול User","Scope halves","<p>לכל GPO שני חצאים. הגדרות Computer חלות על המחשב לפי ה-OU שלו, בעלייה; הגדרות User חלות על המשתמש לפי ה-OU שלו, בכניסה. OU של משתמש לא משפיע על הגדרות Computer.</p><div class='tip'>Loopback Processing הופך את הכלל: מחיל הגדרות User לפי מיקום המחשב. שימושי לשרתי טרמינל וקיוסקים.</div>"],
  ["Security Filtering ו-WMI","Targeting","<p>כברירת מחדל GPO חל על Authenticated Users. <b>Security Filtering</b> מצמצם לקבוצה. <b>WMI Filter</b> מחיל רק אם שאילתה מתקיימת, למשל ״רק Windows 11״.</p><div class='tip'>אחרי תיקון KB של 2016 (CVE-2016-3223) צריך גם הרשאת Read לאובייקט המחשב, לא רק Apply לקבוצה שסוננה.</div>"],
  ["GPP: Preferences","Group Policy Preferences","<p>בניגוד ל-Policy (שנאכפת), Preferences מגדירות ברירות מחדל שהמשתמש יכול לשנות: מיפוי כוננים, מדפסות, משתני סביבה, רישום. Item-Level Targeting מחיל כל פריט לפי תנאי.</p><div class='tip'>אסור לשמור סיסמאות ב-GPP. מפתח ההצפנה פורסם ע״י מיקרוסופט (MS14-025), וכל משתמש בדומיין יכול לפענח אותן.</div>"],
  ["אבחון: gpresult ו-RSoP","Troubleshooting","<p><code>gpupdate /force</code> מרענן מדיניות. <code>gpresult /r</code> מראה אילו GPO חלו בפועל, ו-<code>gpresult /h report.html</code> מפיק דוח מלא. הבעיה הנפוצה: GPO לא חל כי המחשב או המשתמש לא ב-OU הנכון, או סונן החוצה.</p>"],
  ["Central Store","ADMX Central Store","<p>תבניות ה-ADMX מגדירות אילו הגדרות קיימות. בלי Central Store כל מנהל רואה את התבניות של המחשב שלו. יוצרים תיקייה <code>\\\\corp.local\\SYSVOL\\corp.local\\Policies\\PolicyDefinitions</code> ומעתיקים לשם את כל ה-ADMX, כך שכולם עובדים מול אותה גרסה.</p>"]
 ],
 flow:{title:"איך GPO מגיע למחשב",steps:[
  ["קישור","ה-GPO מקושר ל-Site, Domain או OU. אובייקט מקבל רק GPO שמעליו בעץ."],
  ["סינון","Security Filtering ו-WMI Filter מחליטים אם ה-GPO רלוונטי לאובייקט הזה."],
  ["סדר LSDOU","כל ה-GPO שעברו סינון מוחלים בסדר Local→Site→Domain→OU. המאוחר גובר."],
  ["רענון","Computer בעלייה, User בכניסה, ואז כל 90 דקות (±30) ברקע. gpupdate מאלץ מיד."],
  ["תוצאה","gpresult /r מראה מה חל בפועל. אירוע 4016/5312 ב-Operational log מתעד כשל."]
 ]},
 cmds:[
  ["רשימת כל ה-GPO","Get-GPO -All | Select-Object DisplayName, GpoStatus, ModificationTime","מציג את כל אובייקטי ה-GPO בדומיין, הסטטוס ומתי שונו לאחרונה.",[["Get-GPO -All","כל ה-GPO. בלי -All צריך -Name או -Guid"],["GpoStatus","AllSettingsEnabled, UserSettingsDisabled וכו׳"]]],
  ["היכן GPO מקושר","Get-GPO -Name \"Baseline - Password Policy\" | Get-GPOReport -ReportType Html -Path C:\\Temp\\gpo.html","מפיק דוח HTML מלא של ה-GPO: הגדרות, קישורים והרשאות. הדרך לתעד מה GPO עושה.",[["Get-GPOReport","Html או Xml. ה-XML מתאים לעיבוד בסקריפט"]]],
  ["מה חל על מחשב","Get-GPResultantSetOfPolicy -Computer WS-FIN-01 -ReportType Html -Path C:\\Temp\\rsop.html","מחשב RSoP: אילו GPO חלים בפועל על מחשב מסוים, כולל מה ניצח במקרה התנגשות.",[["-Computer / -User","על מי לחשב"],["gpresult /r","המקבילה המהירה בשורת הפקודה, על המחשב המקומי"]]],
  ["קישור GPO ל-OU","New-GPLink -Name \"Security - LAPS\" -Target \"OU=Workstations,DC=corp,DC=local\" -LinkEnabled Yes","מקשר GPO קיים ל-OU. ה-GPO עצמו נוצר פעם אחת ואפשר לקשר אותו לכמה מקומות.",[["-Target","ה-DN של האתר, הדומיין או ה-OU"],["-Enforced Yes","הופך את הקישור לכפוי, גובר על Block Inheritance"]]],
  ["רענון מרחוק","Invoke-GPUpdate -Computer WS-FIN-01 -Force","מאלץ gpupdate על מחשב מרוחק. בלי זה ממתינים עד 90 דקות או עד אתחול.",[["-Force","מחיל מחדש את כל ההגדרות, לא רק שינויים"],["-RandomDelayInMinutes 0","מיד, בלי השהיה אקראית"]]],
  ["גיבוי כל ה-GPO","Backup-GPO -All -Path C:\\GPO-Backup","מגבה את כל ה-GPO לתיקייה. חובה לפני שינויים גדולים; משחזרים עם Restore-GPO.",[["-Path","תיקיית יעד. כל GPO מקבל תת-תיקייה עם GUID"],["Restore-GPO -All -Path","שחזור חזרה"]]],
  ["הרשאות (Security Filtering)","Set-GPPermission -Name \"Finance - Drive Mapping\" -TargetName \"Finance-Users\" -TargetType Group -PermissionLevel GpoApply","מגדיר שה-GPO יחול רק על קבוצה. זוכרים שצריך גם הרשאת Read.",[["-PermissionLevel GpoApply","Read + Apply. GpoRead נותן קריאה בלבד"],["-TargetType","Group, User או Computer"]]],
  ["חיפוש הגדרה בכל ה-GPO","Get-GPO -All | ForEach-Object { $_.DisplayName; (Get-GPOReport $_.Id -ReportType Xml) -match 'LAPS' }","עובר על כל ה-GPO ומחפש מחרוזת בתוך ההגדרות. שימושי כדי לאתר ״איפה מוגדר X״.",[["Get-GPOReport -ReportType Xml","מחזיר את ההגדרות כ-XML לחיפוש טקסטואלי"]]]
 ],
 quiz:[
  ["מה הסדר הנכון של החלת GPO?",["OU, Domain, Site, Local","Local, Site, Domain, OU","Domain, Site, OU, Local","Site, Local, OU, Domain"],1,"LSDOU: Local, Site, Domain, OU. המאוחר ביותר (OU הפנימי) גובר."],
  ["GPO על OU מתנגש עם Default Domain Policy. מי מנצח?",["Default Domain Policy","ה-GPO על ה-OU","הראשון שנוצר","שניהם לא חלים"],1,"ה-OU קרוב יותר לאובייקט ומוחל מאוחר יותר, ולכן גובר, אלא אם ה-GPO של הדומיין הוגדר Enforced."],
  ["הגדרות Computer ב-GPO חלות לפי:",["ה-OU של המשתמש","ה-OU של המחשב","הקבוצה שהמשתמש חבר בה","האתר בלבד"],1,"חצי ה-Computer חל לפי מיקום אובייקט המחשב, וחצי ה-User לפי מיקום המשתמש."],
  ["איזו פקודה מרעננת מדיניות מיד?",["gpresult /r","gpupdate /force","Get-GPO -All","dcdiag"],1,"gpupdate /force מחיל מחדש את כל ההגדרות. gpresult רק מציג מה חל."],
  ["איפה נשמרים קבצי ה-GPO (סקריפטים, תבניות)?",["ב-NTDS.dit","ב-SYSVOL, ומשוכפל ב-DFSR","ברישום","ב-Program Files"],1,"החלק הלוגי של ה-GPO ב-AD, והקבצים ב-SYSVOL שמשוכפל בין ה-DC עם DFSR."],

  ["מה עושה Block Inheritance על OU?",["חוסם את כל ה-GPO כולל מקומיים","עוצר GPO שמגיעים מלמעלה, חוץ מ-Enforced","מוחק GPO","כופה GPO על תת-OU"],1,"Block Inheritance על OU עוצר ירושה מהדומיין והאתר, אבל קישור Enforced עדיין גובר עליו."],
  ["GPO מקושר ל-OU אבל לא חל על חלק מהמחשבים. מה כדאי לבדוק קודם?",["את מהירות הרשת","Security Filtering ו-WMI Filter","את גרסת Windows בלבד","את שעון ה-DC"],1,"סינון אבטחה מגביל לקבוצה, ו-WMI Filter מגביל לפי שאילתה. שניהם סיבות נפוצות ש-GPO ״לא חל״."],
  ["למה אסור לשמור סיסמאות ב-Group Policy Preferences?",["זה איטי","מפתח ההצפנה פורסם, וכל משתמש בדומיין יכול לפענח","זה תופס מקום ב-SYSVOL","GPP לא תומך בסיסמאות"],1,"מיקרוסופט פרסמה את מפתח ה-AES (MS14-025). סיסמה ב-GPP שמורה ב-SYSVOL שכל משתמש יכול לקרוא."],
  ["מה עושה Loopback Processing?",["מאיץ רענון GPO","מחיל הגדרות User לפי מיקום המחשב","חוסם ירושה","מכפיל GPO"],1,"שימושי לשרתי טרמינל וקיוסקים: ההגדרות של המשתמש נקבעות לפי המחשב ולא לפי ה-OU של המשתמש."],
  ["מהו Central Store?",["גיבוי של כל ה-GPO","עותק מרכזי של תבניות ADMX ב-SYSVOL","מסד נתונים של RSoP","שרת הרשאות"],1,"תיקיית PolicyDefinitions ב-SYSVOL, כך שכל המנהלים עורכים מול אותה גרסת תבניות ולא מול עותק מקומי."],

  ["אחרי תיקון MS16-072, מה נדרש בנוסף ל-Apply כדי ש-GPO מסונן יחול?",["שום דבר","הרשאת Read לאובייקט המחשב, לא רק לקבוצה שסוננה","הפעלת Loopback","אתחול כפול"],1,"התיקון שינה את ההקשר שבו GPO נקרא. אם סיננתם לקבוצה, ודאו שגם Authenticated Users או Domain Computers מקבלים Read."],
  ["איזו פקודה מפיקה דוח HTML של מה שחל בפועל על מחשב?",["Get-GPO -All","Get-GPResultantSetOfPolicy (או gpresult /h)","New-GPLink","Backup-GPO"],1,"RSoP מראה את התוצאה המשולבת של כל ה-GPO על אובייקט מסוים, כולל מי ניצח בכל התנגשות."],
  ["ה-GPO הנכון מקושר, אבל gpresult מראה ״Denied (Security)״. למה?",["המחשב כבוי","האובייקט סונן החוצה ב-Security Filtering","חסר Central Store","ה-DC לא זמין"],1,"Denied (Security) אומר שהאובייקט לא עבר את סינון האבטחה של ה-GPO."],
  ["מה ההבדל בין Policy ל-Preference?",["אין הבדל","Policy נאכפת ואפורה למשתמש, Preference היא ברירת מחדל שאפשר לשנות","Preference חזקה יותר","Policy רק ל-User"],1,"Policies נעולות; Preferences (כמו מיפוי כונן) מגדירות מצב התחלתי שהמשתמש יכול לשנות, אלא אם סומן אחרת."],
  ["לפני שינוי נרחב ב-GPO של הייצור, מה הדבר הראשון שעושים?",["gpupdate /force","Backup-GPO -All","מוחקים GPO ישנים","מריצים dcdiag"],1,"Backup-GPO -All שומר את כל ה-GPO לתיקייה. אם משהו משתבש, Restore-GPO מחזיר את המצב."]
 ]},

entra:{ label:"Entra Connect", title:"סנכרון היברידי ל-Entra ID", en:"Entra Connect Sync · Hybrid", cat:"mgmt",
 lead:"Entra Connect מסנכרן את ה-AD המקומי ל-Entra ID (Azure AD). המשתמשים מנוהלים ב-AD, ומשוכפלים לענן לצורך כניסה ל-Microsoft 365 ושירותי ענן אחרים. ה-AD המקומי נשאר מקור האמת.",
 facts:["PHS","sourceAnchor","immutableID","Staging","ABA","Cloud Sync"],
 concepts:[
  ["שיטות אימות","Auth Methods","<p><b>PHS</b> (Password Hash Sync): hash של ה-hash של הסיסמה מסונכרן לענן. פשוט ועמיד. <b>PTA</b> (Pass-through): אימות מול ה-DC המקומי בזמן אמת דרך agent. <b>Federation</b> (ADFS): שרת פדרציה מקומי. למי שאין M365 מלא, PHS הוא הבחירה הטבעית.</p><div class='tip'>גם עם PTA או Federation כדאי להפעיל PHS כגיבוי, כדי שכניסה לענן תמשיך לעבוד אם ה-DC או ADFS לא זמינים.</div>"],
  ["sourceAnchor ו-immutableID","Anchor","<p>המזהה שמקשר אובייקט מקומי לאובייקט בענן. היום ברירת המחדל היא <code>ms-DS-ConsistencyGuid</code> (ולא objectGUID הישן), כדי שהקישור ישרוד העברת משתמש בין יערות. ה-immutableID בענן הוא ה-anchor בקידוד Base64.</p>"],
  ["Connector Space ו-Metaverse","Sync internals","<p>לכל מקור (AD, Entra) יש Connector Space. ה-Metaverse הוא התמונה המאוחדת. Import מביא שינויים ל-Connector Space, Sync מחיל כללים ל-Metaverse, ו-Export שולח החוצה. מחזור מלא רץ כל 30 דקות.</p>"],
  ["Filtering ומה לא לסנכרן","Scoping","<p>מסננים לפי OU (Organizational Unit filtering) או לפי מאפיין. <b>לא</b> מסנכרנים: חשבונות שירות, חשבוני admin מקומיים, וחשבונות Tier 0. סנכרון של Domain Admins לענן הוא סיכון מיותר.</p>"],
  ["Staging Server","High Availability","<p>שרת Entra Connect שני במצב Staging: מייבא ומחשב הכל אבל לא מייצא. אם השרת הראשי נופל, הופכים אותו לפעיל. זו דרך ה-HA היחידה, כי שני שרתים פעילים יתנגשו.</p>"],
  ["Application-Based Authentication","ABA","<p>במקום חשבון סנכרון (<code>Sync_SERVER_...</code>) עם סיסמה, גרסאות 2.5 ואילך עוברות ל-ABA: זהות אפליקציה עם תעודה, בלי סיסמת admin על שרת הסנכרון. התעודה מתחדשת אוטומטית.</p><div class='tip'>בעיות ABA נבדקות עם <code>Get-ADSyncEntraConnectorCredential</code>. מתקנים עם <code>Repair-ADSyncToolsEntraAppParameters</code> מהמודול ADSyncTools.</div>"],
  ["תאריכים שחשוב להכיר","Lifecycle 2026","<p>גרסאות Entra Connect Sync מתחת ל-<b>2.5.79.0</b> ייצאו משירות ב-<b>30 בספטמבר 2026</b>, והסנכרון בהן יפסיק עד שדרוג. גרסה 2.5.190.0 (נובמבר 2025) אוכפת את V2 של ה-AAD Connector API, שה-V1 שלו מופסק באוקטובר 2026. כדאי לשקול מעבר ל-Entra Cloud Sync (agent קל, בלי שרת ייעודי) לסביבות מתאימות.</p>"]
 ],
 flow:{title:"מחזור סנכרון",steps:[
  ["Import (AD)","ה-agent קורא שינויים מה-AD המקומי אל ה-Connector Space שלו."],
  ["Import (Entra)","קורא גם שינויים מהענן, כדי לדעת מה כבר קיים שם."],
  ["Sync","כללי הסנכרון (Sync Rules) ממפים מאפיינים ומעדכנים את ה-Metaverse, התמונה המאוחדת."],
  ["Export","השינויים מה-Metaverse נשלחים ל-Entra ID (וחזרה ל-AD אם יש Writeback)."],
  ["חזרה כל 30 דק׳","המחזור חוזר. Start-ADSyncSyncCycle -PolicyType Delta מאלץ מיד."]
 ]},
 cmds:[
  ["מצב המתזמן","Get-ADSyncScheduler","מציג אם הסנכרון מופעל, כל כמה זמן רץ, והאם השרת ב-Staging Mode.",[["NextSyncCyclePolicyType","Delta (שינויים) או Initial (הכל)"],["StagingModeEnabled","True בשרת גיבוי שלא מייצא"]]],
  ["הפעלת סנכרון ידני","Start-ADSyncSyncCycle -PolicyType Delta","מאלץ מחזור סנכרון של שינויים מיד, בלי לחכות ל-30 הדקות.",[["-PolicyType Delta","רק שינויים. מהיר"],["-PolicyType Initial","סנכרון מלא. אחרי שינוי כללים או Scope"]]],
  ["עצירת סנכרון לפני תחזוקה","Set-ADSyncScheduler -SyncCycleEnabled $false","מכבה את המחזור האוטומטי. מפעילים מחדש עם $true. חובה לפני עבודה על כללים.",[["$false / $true","כיבוי והפעלה של המחזור"]]],
  ["בדיקת שיטת האימות","Get-ADSyncAADCompanyFeature\nGet-MgDomain | Select-Object Id, AuthenticationType","מראה אילו תכונות מופעלות ומה שיטת האימות של כל דומיין מאומת.",[["AuthenticationType","Managed = PHS/PTA, Federated = ADFS"]]],
  ["מה לא מסתנכרן ולמה","Get-ADSyncConnector | Select-Object Name\nGet-ADSyncRule | Where-Object { $_.Name -match 'In from AD' } | Select-Object Name, Disabled","מציג את ה-Connectors ואת כללי הסנכרון. כלל מושבת או סינון OU מסבירים למה משתמש לא הגיע לענן.",[["Get-ADSyncRule","כללי המיפוי. כלל Disabled לא פועל"]]],
  ["בדיקת ABA","Get-ADSyncEntraConnectorCredential","מראה את סוג הזהות של ה-Connector. ServiceAccount = שיטה ישנה, Application = ABA.",[["ConnectorIdentityType","Application מציין שעברתם ל-ABA"]]],
  ["גרסה ובריאות","(Get-ADSyncGlobalSettings).Parameters | Where-Object Name -match 'Version'\nGet-ADSyncConnectorStatistics -ConnectorName 'corp.local'","בודק את גרסת Entra Connect ואת מספר האובייקטים בכל כיוון. חשוב מול תאריכי הסוף של 2026.",[["Get-ADSyncConnectorStatistics","כמה אובייקטים מיובאים ומיוצאים"]]],
  ["אירועי כשל","Get-WinEvent -LogName Application -FilterHashtable @{ProviderName='Directory Synchronization'} -MaxEvents 20","קורא אירועי שגיאה של הסנכרון מיומן Application. מתאים לאיתור כשלי ייצוא.",[["ProviderName","מקור האירועים של Entra Connect"]]]
 ],
 quiz:[
  ["מה מסנכרן PHS (Password Hash Sync) לענן?",["את הסיסמה בטקסט","hash של ה-hash של הסיסמה","רק את שם המשתמש","תעודה"],1,"מסונכרן hash של ה-NT hash, לא הסיסמה עצמה. הענן לא יכול לשחזר ממנו את הסיסמה."],
  ["מי נשאר מקור האמת בסביבה היברידית עם Entra Connect?",["הענן (Entra ID)","ה-AD המקומי","שני הצדדים שווים","שרת ADFS"],1,"אובייקטים מנוהלים ב-AD המקומי ומשוכפלים לענן. שינוי ישיר בענן יידרס במחזור הבא."],
  ["מה ה-sourceAnchor המומלץ היום?",["objectGUID","ms-DS-ConsistencyGuid","sAMAccountName","mail"],1,"ms-DS-ConsistencyGuid שורד העברת משתמש בין יערות, בניגוד ל-objectGUID הישן."],
  ["כל כמה זמן רץ מחזור סנכרון כברירת מחדל?",["5 דקות","30 דקות","שעה","24 שעות"],1,"ברירת המחדל 30 דקות. Start-ADSyncSyncCycle -PolicyType Delta מאלץ מיד."],
  ["אילו חשבונות לא מומלץ לסנכרן לענן?",["כל המשתמשים","חשבונות Tier 0, admin מקומיים וחשבונות שירות","רק חשבונות מושבתים","אף אחד, מסנכרנים הכל"],1,"סנכרון Domain Admins וחשבונות שירות לענן מרחיב את משטח התקיפה בלי צורך."],

  ["מהו Staging Server?",["שרת בדיקות","שרת Entra Connect שמייבא ומחשב אבל לא מייצא, לגיבוי","שרת ADFS","שרת DNS"],1,"זו דרך ה-HA: שני שרתים פעילים יתנגשו, אז השני במצב Staging עד שצריך להפוך אותו לפעיל."],
  ["איזו פקודה מאלצת סנכרון שינויים מיד?",["Start-ADSyncSyncCycle -PolicyType Delta","gpupdate /force","Restart-Service ADSync","Get-ADSyncScheduler"],0,"Delta מסנכרן שינויים; Initial מסנכרן הכל (אחרי שינוי Scope או כללים)."],
  ["למה מומלץ להפעיל PHS גם כשמשתמשים ב-PTA או Federation?",["לחיסכון","כגיבוי: כניסה לענן תמשיך אם ה-DC או ADFS לא זמינים","זו דרישת רישוי","כדי להאיץ סנכרון"],1,"PHS מאפשר אימות בענן גם כשהרכיב המקומי נפל, מה שמונע השבתה מוחלטת."],
  ["מה ההבדל המרכזי בין Entra Cloud Sync ל-Entra Connect Sync?",["אין הבדל","Cloud Sync הוא agent קל מנוהל-ענן בלי שרת ייעודי","Cloud Sync לא תומך בסיסמאות","Connect Sync הופסק"],1,"Cloud Sync מריץ agent קל והקונפיגורציה בענן. מתאים לכמה יערות או סביבות פשוטות; Connect Sync חזק יותר לתרחישים מורכבים."],
  ["במצב Staging, מה השרת לא עושה?",["מייבא","מחשב ל-Metaverse","מייצא ל-Entra ID","קורא מה-AD"],2,"שרת Staging עושה הכל חוץ מ-Export, ולכן אפשר להחזיק אותו מוכן בלי שיתנגש עם השרת הפעיל."],

  ["עד מתי צריך לשדרג גרסאות Entra Connect Sync מתחת ל-2.5.79.0?",["כבר הופסקו","30 בספטמבר 2026, אחרת הסנכרון יפסיק","אין תאריך","2028"],1,"גרסאות מתחת ל-2.5.79.0 ייצאו משירות ב-30/9/2026, והסנכרון בהן יעצור עד שדרוג."],
  ["מהו ABA (Application-Based Authentication) ב-Entra Connect?",["אימות ביומטרי","זהות אפליקציה עם תעודה, במקום חשבון סנכרון עם סיסמה","גיבוי מסד הנתונים","סוג של WMI Filter"],1,"גרסאות 2.5 ואילך עוברות מחשבון Sync_ עם סיסמה לזהות אפליקציה עם תעודה שמתחדשת אוטומטית, בלי סיסמת admin על השרת."],
  ["משתמש חדש ב-OU מסוים לא הגיע לענן. מה הסיבה הסבירה ביותר?",["הענן איטי","ה-OU מחוץ ל-Scope של הסנכרון (OU Filtering)","PHS כבוי","צריך לאתחל את ה-DC"],1,"סינון OU קובע מה מסתנכרן. OU שלא נכלל ב-Scope לא יישלח לענן."],
  ["איפה קוראים אירועי כשל של הסנכרון?",["יומן Security","יומן Application, מקור Directory Synchronization","יומן DNS","SYSVOL"],1,"אירועי Entra Connect נכתבים ליומן Application תחת המקור Directory Synchronization."],
  ["גרסה 2.5.190.0 אוכפת מעבר ל-V2 של ה-AAD Connector API. מה קורה ל-V1?",["נשאר לנצח","מופסק באוקטובר 2026","הופך לברירת מחדל","זו רק המלצה"],1,"ה-V1 של ה-API מופסק באוקטובר 2026, ולכן צריך גרסה שאוכפת V2 לפני כן."]
 ]},

secevents:{ label:"אירועי אבטחה", title:"אירועי אבטחה וביקורת", en:"Security Events & Auditing", cat:"sec",
 lead:"יומני האירועים הם הזיכרון של הדומיין. מי נכנס, מי נכשל, מי שינה קבוצה. בלי מדיניות Audit נכונה וריכוז לוגים, תקיפה עוברת בלי להשאיר עקבות שאפשר לחקור.",
 facts:["4624","4625","4740","4728","4768/4769","WEF"],
 concepts:[
  ["Event IDs שחובה להכיר","Key Event IDs","<p><b>4624</b> כניסה מוצלחת, <b>4625</b> כניסה שנכשלה, <b>4740</b> נעילת חשבון, <b>4728/4732/4756</b> הוספה לקבוצה (גלובלית/מקומית/יוניברסלית), <b>4720</b> יצירת משתמש, <b>4625</b> עם Status 0xC000006A זו סיסמה שגויה.</p><div class='tip'>Logon Type ב-4624 חשוב: 2 מקומי, 3 רשת, 10 RDP. Type 10 על DC הוא דגל אדום.</div>"],
  ["Kerberos: 4768 ו-4769","Kerberos events","<p><b>4768</b> בקשת TGT (כניסה ראשונית), <b>4769</b> בקשת Service Ticket (גישה לשירות). Encryption Type <code>0x17</code> (RC4) ב-4769 עשוי להעיד על Kerberoasting; <code>0x12</code> הוא AES256, התקין.</p>"],
  ["Advanced Audit Policy","Audit configuration","<p>לא משתמשים במדיניות ה-Audit הישנה והגסה. <b>Advanced Audit Policy Configuration</b> ב-GPO מאפשר לדייק: Logon, Account Management, Directory Service Changes, Process Creation. מפעילים את מה שחוקרים, לא הכל (רעש).</p><div class='tip'>Directory Service Changes (5136) מתעד מי שינה איזה מאפיין ב-AD, עם הערך הישן והחדש. חובה למעקב אחר שינויים.</div>"],
  ["Command-line ו-Script Block","Visibility","<p>ברירת המחדל לא מתעדת מה רצה בפועל. מפעילים <b>Include command line in process creation</b> (4688) ו-<b>PowerShell Script Block Logging</b> (אירוע 4104). בלעדיהם רואים ש-powershell.exe רץ, אבל לא מה הוא עשה.</p>"],
  ["ריכוז לוגים ברשת סגורה","WEF","<p>לוג שיושב רק על המחשב שנפרץ אפשר למחוק. <b>Windows Event Forwarding</b> דוחף אירועים נבחרים לשרת אוסף (Collector), בלי סוכן נוסף ובלי אינטרנט. זו תשתית SIEM בסיסית שעובדת גם ברשת מנותקת.</p>"],
  ["שמירה וגודל","Retention","<p>יומן ברירת מחדל קטן ומתגלגל תוך שעות באירוע. מגדילים את גודל יומן ה-Security (מגה-בייטים רבים), או עדיף דוחפים ל-Collector עם שמירה ארוכה. אירוע <b>1102</b> הוא ניקוי יומן ה-Security, תמיד חשוד.</p>"],
  ["Baseline והחריג","Hunting","<p>הערך הוא לא בקריאת אירוע בודד אלא בזיהוי חריגה: כניסה מוצלחת לחשבון שירות בשעה 3 לפנות בוקר, 4625 מרובים ואז 4624 מוצלח (ניחוש סיסמה שהצליח), או 4769 פתאומי לשירותים רבים (Kerberoasting).</p>"]
 ],
 flow:{title:"חקירת נעילת חשבון",steps:[
  ["4740 ב-DC","מאתרים את אירוע הנעילה ב-PDC Emulator. הוא מכיל את Caller Computer Name."],
  ["למצוא את המקור","על אותו מחשב מקור, מחפשים 4625 כדי לראות מאיפה הגיעו הניסיונות."],
  ["Logon Type","בודקים את סוג ההתחברות: שירות ישן עם סיסמה שפגה? מיפוי כונן? טלפון עם סיסמה ישנה?"],
  ["תהליך או שירות","אם זה חשבון שירות, מחפשים Scheduled Task או Service שעדיין מחזיק סיסמה ישנה."],
  ["תיקון ומעקב","מתקנים את המקור, משחררים את החשבון, ומוודאים שה-4740 לא חוזר."]
 ]},
 cmds:[
  ["כשלי התחברות אחרונים","Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4625} -MaxEvents 20","שולף את 20 כשלי ההתחברות האחרונים. -FilterHashtable מסנן בשרת ולכן מהיר.",[["Id=4625","כניסה שנכשלה"],["-MaxEvents","מגביל את מספר התוצאות"],["StartTime=(Get-Date).AddHours(-24)","אפשר להוסיף חלון זמן"]]],
  ["מי ננעל ומאיפה","Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4740} | ForEach-Object { $x=[xml]$_.ToXml(); [pscustomobject]@{ Time=$_.TimeCreated; User=$x.Event.EventData.Data[0].'#text'; Caller=$x.Event.EventData.Data[1].'#text' } }","מפרק את ה-XML של כל אירוע נעילה ומחלץ את המשתמש ואת המחשב שגרם לנעילה.",[["ToXml()","הפלט המלא של האירוע, כולל שדות שלא מוצגים ב-Message"],["[xml]","ממיר למסמך XML לניווט בשדות"]]],
  ["ספירת כשלים לפי משתמש","Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4625; StartTime=(Get-Date).AddHours(-24)} | Group-Object { ([xml]$_.ToXml()).Event.EventData.Data[5].'#text' } -NoElement | Sort-Object Count -Descending","מקבץ את כשלי ההתחברות של היממה האחרונה לפי שם חשבון, וממיין מהכי הרבה.",[["Group-Object","מקבץ ומוסיף Count"],["Data[5]","שדה שם החשבון ב-4625"]]],
  ["הוספות לקבוצות רגישות","Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4728,4732,4756} -MaxEvents 50","מאתר הוספות לקבוצות אבטחה. מעקב אחרי אלה חושף הסלמת הרשאה.",[["4728/4732/4756","הוספה לקבוצה גלובלית/מקומית/יוניברסלית"]]],
  ["חשד ל-Kerberoasting","Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4769} | Where-Object { $_.Message -match '0x17' } | Select-Object TimeCreated, Message","מחפש בקשות Service Ticket עם הצפנת RC4 (0x17), שעשויה להעיד על ניסיון Kerberoasting.",[["0x17","RC4. בסביבה מודרנית רוב הכרטיסים צריכים להיות AES (0x12)"]]],
  ["זיהוי ניקוי יומן","Get-WinEvent -FilterHashtable @{LogName='Security'; Id=1102}","אירוע 1102 הוא ניקוי יומן ה-Security. כמעט תמיד חשוד, ובודקים מי ומתי.",[["Id=1102","The audit log was cleared"]]],
  ["ריכוז מכמה שרתים","Invoke-Command -ComputerName DC01, DC02 -ScriptBlock { Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4740} -MaxEvents 5 }","אוסף אירועי נעילה מכל ה-DC בבת אחת. בלי WEF, זו דרך מהירה לאיחוד.",[["-ComputerName","כל ה-DC. אפשר (Get-ADDomainController -Filter *).HostName"]]],
  ["גודל ושמירת יומן","Get-WinEvent -ListLog Security | Select-Object LogName, MaximumSizeInBytes, RecordCount, IsLogFull","בודק את הגדרות היומן: גודל מרבי וכמה רשומות יש. יומן קטן מתגלגל ומאבד ראיות.",[["MaximumSizeInBytes","הגדילו ל-Security בשרתים קריטיים"],["wevtutil sl Security /ms:1073741824","הגדרת גודל ל-1GB"]]]
 ],
 quiz:[
  ["איזה Event ID מציין כניסה שנכשלה?",["4624","4625","4740","4768"],1,"4624 מוצלחת, 4625 נכשלה, 4740 נעילה."],
  ["איזה Event ID מציין נעילת חשבון?",["4625","4740","4720","4728"],1,"4740 נרשם על ה-PDC Emulator ומכיל את המחשב שגרם לנעילה."],
  ["מה מציין Logon Type 10 באירוע 4624?",["כניסה מקומית","כניסת רשת","כניסת RDP","כניסת שירות"],2,"Type 10 הוא RemoteInteractive (RDP). על DC זהו דגל אדום."],
  ["איזה Event ID מתעד הוספת חבר לקבוצה גלובלית?",["4720","4728","4624","4634"],1,"4728 הוספה לקבוצה גלובלית; 4732 מקומית; 4756 יוניברסלית."],
  ["מה ההבדל בין 4768 ל-4769?",["אין הבדל","4768 בקשת TGT (כניסה), 4769 בקשת Service Ticket (גישה לשירות)","4768 כשל, 4769 הצלחה","שניהם DHCP"],1,"4768 הוא התחלת הסשן (קבלת TGT), ו-4769 הוא בקשת כרטיס לשירות ספציפי."],

  ["למה עדיף Advanced Audit Policy על המדיניות הישנה?",["היא מהירה יותר","אפשר לדייק אילו קטגוריות לתעד ולהפחית רעש","היא היחידה שעובדת","אין הבדל"],1,"המדיניות הישנה גסה; Advanced מאפשר לבחור תת-קטגוריות, כך שמתעדים את מה שחוקרים ולא מציפים את היומן."],
  ["איזה אירוע מתעד שינוי מאפיין ב-AD עם הערך הישן והחדש?",["4624","5136 (Directory Service Changes)","4740","1102"],1,"5136 דורש הפעלת Directory Service Changes, ומתעד מי שינה מה, כולל הערכים."],
  ["מה נדרש כדי לראות את שורת הפקודה המלאה באירוע 4688?",["שום דבר, זה ברירת מחדל","הפעלת 'Include command line in process creation events'","PowerShell 7","WEF"],1,"בלי ההגדרה הזו רואים שתהליך נוצר, אבל לא עם אילו ארגומנטים."],
  ["מה עושה Windows Event Forwarding (WEF)?",["מגבה את ה-AD","דוחף אירועים נבחרים לשרת אוסף מרכזי, בלי סוכן","מוחק אירועים ישנים","מצפין את היומן"],1,"WEF מרכז לוגים ל-Collector, כך שלוג לא נשאר רק על המחשב שנפרץ. עובד גם ברשת סגורה."],
  ["מה מציין אירוע 1102?",["כניסה מוצלחת","ניקוי יומן ה-Security","נעילת חשבון","יצירת GPO"],1,"1102 הוא ניקוי יומן האבטחה, פעולה כמעט תמיד חשודה שכדאי להתריע עליה."],

  ["ברצף אירועים רואים 30 פעמים 4625 ואז 4624 מוצלח לאותו חשבון. מה זה מרמז?",["תקלת רשת","ניחוש סיסמה שהצליח (Password Spraying/Brute force)","נעילת חשבון","סנכרון שעון"],1,"ריבוי כשלים ואז הצלחה הוא דפוס קלאסי של ניחוש סיסמה שעלה יפה. בודקים את מקור הכניסה."],
  ["בקשות 4769 רבות עם הצפנת 0x17 (RC4) לשירותים שונים עשויות להעיד על:",["גיבוי תקין","Kerberoasting","סנכרון DNS","עדכוני Windows"],1,"תוקף מבקש Service Tickets ב-RC4 כדי לפצח אותם לא-מקוון ולחלץ סיסמת חשבון שירות. מעבר ל-AES ו-gMSA מקטין את הסיכון."],
  ["למה חשוב להגדיל את גודל יומן ה-Security בשרתים קריטיים?",["למהירות","יומן קטן מתגלגל תוך שעות ומוחק ראיות","זו דרישת רישוי","כדי לחסוך דיסק"],1,"באירוע אמיתי נוצרים אלפי רשומות. יומן ברירת מחדל קטן יאבד את תחילת האירוע. עדיף גם לדחוף ל-Collector."],
  ["איזו הגדרת PowerShell חושפת את הקוד שרץ בפועל?",["Module Logging בלבד","Script Block Logging (אירוע 4104)","Transcription בלבד","אין צורך"],1,"Script Block Logging רושם את גוש הקוד שהורץ, כולל קוד מעורפל שפוענח, באירוע 4104."],
  ["חשבון שירות ננעל שוב ושוב. מה המקור הנפוץ ביותר?",["תוקף חיצוני","Scheduled Task או Service שמחזיק סיסמה ישנה","DNS שגוי","GPO"],1,"רכיב אוטומטי (משימה מתוזמנת, שירות, מיפוי) שלא עודכן אחרי החלפת סיסמה ממשיך לנסות את הישנה ונועל את החשבון."]
 ]},

hardening:{ label:"הקשחת AD", title:"הקשחת Active Directory", en:"AD Hardening · Tiering", cat:"sec",
 lead:"AD הוא היעד מספר אחת של תוקפים: מי ששולט בו שולט בכל הארגון. הקשחה היא לא מוצר אלא תהליך: הפרדת הרשאות, צמצום מסלולי תקיפה, והפחתת מה שאפשר לגנוב ממנו.",
 facts:["Tier 0","krbtgt","Protected Users","gMSA","LAPS","RC4→AES"],
 concepts:[
  ["מודל ה-Tiering","Tier Model","<p>מחלקים נכסים לשלוש שכבות. <b>Tier 0</b>: DC, חשבונות Domain/Enterprise Admins, Entra Connect, PKI. <b>Tier 1</b>: שרתים ואפליקציות. <b>Tier 2</b>: תחנות קצה. חשבון Tier 0 לעולם לא מתחבר לתחנת Tier 2, אחרת גניבת ה-hash ממנה שווה לשליטה בדומיין.</p><div class='tip'>Authentication Policy Silos אוכפים את ההפרדה: חשבון Tier 0 יכול להתחבר רק למחשבי Tier 0.</div>"],
  ["צמצום Domain Admins","Privileged accounts","<p>רוב הארגונים מחזיקים יותר מדי Domain Admins. הכלל: מספר חד-ספרתי, חשבונות ייעודיים (shimi.admin, לא shimi), בלי תיבת דואר, ובלי גלישה. משתמשים יומיומיים לעולם לא ב-Domain Admins.</p>"],
  ["Protected Users ו-gMSA","Account protection","<p>קבוצת <b>Protected Users</b> מכריחה AES, אוסרת RC4 ו-NTLM לחבריה, ומקצרת תוקף TGT. <b>gMSA</b> (Group Managed Service Account) הוא חשבון שירות עם סיסמה בת 240 תווים שמתחלפת אוטומטית כל 30 יום, ואי אפשר לפצח אותה או לגנוב אותה לשימוש חוזר.</p>"],
  ["krbtgt והחלפה כפולה","krbtgt","<p>חשבון <code>krbtgt</code> חותם על כל ה-TGT בדומיין. מי שגנב את ה-hash שלו יכול ליצור Golden Ticket לכל משתמש. מחליפים את הסיסמה <b>פעמיים</b>, עם המתנה לשכפול בין ההחלפות, כי AD מקבל גם את הסיסמה הקודמת.</p><div class='tip'>מחליפים כחלק מתחזוקה תקופתית וחובה אחרי כל חשד לפריצה.</div>"],
  ["הורדת RC4, מעבר ל-AES","Encryption","<p>RC4 ב-Kerberos חלש ומנוצל ב-Kerberoasting. מיקרוסופט מורידה אותו בשלבים (CVE-2026-20833): החל מ-13 בינואר 2026 אירועי ביקורת, באפריל 2026 ברירת המחדל עוברת ל-AES, וביולי 2026 אכיפה. בודקים תלות ב-RC4 עם אירועי KDC 201-209 לפני שחוסמים.</p>"],
  ["מיפוי תעודות חזק","Strong Cert Mapping","<p>אחרי KB5014754, DC דורש קישור חזק בין תעודה לחשבון (סיומת SID בתעודה). מ-11 בפברואר 2025 אכיפה מלאה כברירת מחדל, ומ-9 בספטמבר 2025 אי אפשר לחזור ל-Compatibility. אירועי KDC 39 ו-41 מצביעים על תעודות עם מיפוי חלש שצריך להנפיק מחדש.</p>"],
  ["הפחתת משטח תקיפה","Attack surface","<p>מבטלים SMBv1, מכבים Print Spooler על DC (PrintNightmare), מגבילים מי מתחבר מקומית ל-DC, ומנטרים הרשאות מסוכנות (DCSync, GenericAll). כלי כמו PingCastle או BloodHound מראים את מסלולי התקיפה הקיימים.</p>"]
 ],
 flow:{title:"החלפת סיסמת krbtgt (בבטחה)",steps:[
  ["בדיקה ראשונה","מוודאים ששכפול בין כל ה-DC תקין (repadmin /replsummary). החלפה בזמן ששכפול שבור שוברת אימות."],
  ["החלפה ראשונה","מאפסים את סיסמת krbtgt. כרטיסים קיימים עדיין תקפים, כי AD מחזיק גם את הסיסמה הקודמת."],
  ["המתנה לשכפול","ממתינים שההחלפה תשוכפל לכל ה-DC (לפחות פי כמה מזמן השכפול הארוך), ושכרטיסים ישנים יפוגו (עד 10 שעות)."],
  ["החלפה שנייה","מאפסים שוב. עכשיו הסיסמה הקודמת שתוקף אולי החזיק כבר לא תקפה, וכל Golden Ticket ישן מבוטל."],
  ["אימות","בודקים שאין כשלי אימות חריגים ושהשכפול נשאר תקין."]
 ]},
 cmds:[
  ["מי ב-Domain/Enterprise Admins","Get-ADGroupMember 'Domain Admins' -Recursive | Select-Object Name, objectClass\nGet-ADGroupMember 'Enterprise Admins' -Recursive","מציג את חברי הקבוצות הרגישות ביותר. המטרה: רשימה קצרה של חשבונות ייעודיים בלבד.",[["-Recursive","מרחיב קבוצות מקוננות, שהן דרך נפוצה להסתיר הרשאות"]]],
  ["חשבונות עם סיסמה שלא פגה","Search-ADAccount -PasswordNeverExpires -UsersOnly | Where-Object Enabled","מאתר חשבונות עם PasswordNeverExpires. נפוץ בחשבונות שירות ישנים ומסוכן.",[["-PasswordNeverExpires","סיכון: סיסמה שלא מתחלפת לעולם"],["מועמדים ל-gMSA","חשבונות שירות כאלה כדאי להמיר"]]],
  ["חשבונות חשופים ל-Kerberoasting","Get-ADUser -Filter 'ServicePrincipalName -like \"*\"' -Properties ServicePrincipalName, msDS-SupportedEncryptionTypes | Select-Object SamAccountName, ServicePrincipalName","מוצא חשבונות משתמש עם SPN (מטרות Kerberoasting). בודקים שהם AES ובעלי סיסמה חזקה, או ממירים ל-gMSA.",[["ServicePrincipalName","חשבון עם SPN אפשר לבקש לו Service Ticket ולתקוף לא-מקוון"]]],
  ["מי לא דורש Kerberos מראש","Get-ADUser -Filter 'DoesNotRequirePreAuth -eq $true' -Properties DoesNotRequirePreAuth","מאתר חשבונות חשופים ל-AS-REP Roasting. כמעט תמיד צריך לכבות את ההגדרה הזו.",[["DoesNotRequirePreAuth","בלי Pre-Auth אפשר לבקש חומר לפיצוח בלי סיסמה כלל"]]],
  ["בדיקת תלות ב-RC4","Get-ADUser -Filter 'msDS-SupportedEncryptionTypes -band 4' -Properties msDS-SupportedEncryptionTypes | Select-Object SamAccountName","מוצא חשבונות שהוגדרו במפורש ל-RC4. לפני חסימת RC4 מטפלים בהם.",[["-band 4","בדיקת ביט ה-RC4 בערך ההצפנה הנתמך"],["אירועי KDC 201-209","מראים תלות בפועל ב-RC4 בזמן אמת"]]],
  ["יצירת gMSA","New-ADServiceAccount -Name svc-app01 -DNSHostName svc-app01.corp.local -PrincipalsAllowedToRetrieveManagedPassword 'WebServers'","יוצר חשבון שירות מנוהל עם סיסמה אוטומטית. רק השרתים ברשימה יכולים להשתמש בו.",[["-PrincipalsAllowedToRetrieveManagedPassword","הקבוצה שמותר לה למשוך את הסיסמה"],["Install-ADServiceAccount","מריצים על השרת שישתמש בחשבון"]]],
  ["גיל סיסמת krbtgt","Get-ADUser krbtgt -Properties PasswordLastSet | Select-Object PasswordLastSet","בודק מתי הוחלפה סיסמת krbtgt לאחרונה. אם עברו חודשים רבים, כדאי להחליף (פעמיים).",[["PasswordLastSet","תאריך ההחלפה האחרונה"]]],
  ["מי מתחבר מקומית ל-DC","Get-WinEvent -ComputerName DC01 -FilterHashtable @{LogName='Security'; Id=4624} | Where-Object { $_.Message -match 'Logon Type:\\s+2' } | Select-Object TimeCreated","מאתר כניסות אינטראקטיביות מקומיות ל-DC. על DC אמורים להתחבר רק חשבונות Tier 0 ובמקרים נדירים.",[["Logon Type 2","כניסה אינטראקטיבית מקומית"]]]
 ],
 quiz:[
  ["מהו Tier 0?",["תחנות הקצה","DC, Domain Admins, Entra Connect ו-PKI","שרתי קבצים","מדפסות"],1,"Tier 0 הם הנכסים ששליטה בהם שווה לשליטה בכל הדומיין."],
  ["למה חשבון Tier 0 לא מתחבר לתחנת קצה רגילה?",["זה איטי","ה-hash שלו נשאר בזיכרון התחנה וניתן לגניבה","אין לו הרשאה","זו דרישת רישוי"],1,"אם התחנה נפרצת, התוקף גונב את אישורי ה-Tier 0 מהזיכרון ומשתלט על הדומיין."],
  ["על מה חותם חשבון krbtgt?",["רשומות DNS","כל ה-TGT בדומיין","GPO","תעודות"],1,"krbtgt חותם על ה-TGT. גניבת ה-hash שלו מאפשרת Golden Ticket."],
  ["כמה פעמים מחליפים את סיסמת krbtgt?",["פעם אחת","פעמיים, עם המתנה לשכפול","שלוש","לא מחליפים"],1,"AD מקבל גם את הסיסמה הקודמת, ולכן רק החלפה שנייה (אחרי שכפול) מבטלת כרטיסים ישנים."],
  ["מה עושה קבוצת Protected Users?",["נותנת הרשאות admin","מכריחה AES, אוסרת RC4/NTLM ומקצרת TGT לחבריה","חוסמת כניסה","מגבה חשבונות"],1,"היא מגנה על חשבונות רגישים מפני גניבת אישורים, אבל דורשת שכל האימות שלהם יתמוך ב-AES/Kerberos."],

  ["מהו היתרון המרכזי של gMSA?",["סיסמה קצרה וקלה","סיסמה בת 240 תווים שמתחלפת אוטומטית ולא ניתנת לשימוש חוזר","אין לו סיסמה","הוא Domain Admin"],1,"gMSA מחסל את בעיית חשבון השירות עם סיסמה קבועה וידועה. AD מנהל את הסיסמה."],
  ["מהו Kerberoasting?",["ניחוש סיסמת admin","בקשת Service Ticket לחשבון עם SPN ופיצוחו לא-מקוון","הצפת ה-DC","זיוף DNS"],1,"כל משתמש יכול לבקש Service Ticket לחשבון עם SPN. ב-RC4 אפשר לפצח אותו לא-מקוון ולחלץ סיסמה חלשה."],
  ["מתי מיקרוסופט מתחילה לעבור ל-AES כברירת מחדל ב-Kerberos (CVE-2026-20833)?",["כבר קרה ב-2020","אפריל 2026, עם אכיפה ביולי 2026","2028","לא מתוכנן"],1,"13/1/2026 שלב ביקורת, אפריל 2026 ברירת מחדל AES, יולי 2026 אכיפה. בודקים תלות ב-RC4 עם אירועי KDC 201-209 קודם."],
  ["מה בודקים לפני שחוסמים RC4?",["את גרסת ה-DC בלבד","תלות ב-RC4 דרך אירועי ביקורת (KDC 201-209)","את מהירות הרשת","את גודל ה-SYSVOL"],1,"חסימה עיוורת תשבור חשבונות ושירותים שעדיין תלויים ב-RC4. אירועי הביקורת חושפים אותם מראש."],
  ["מהו AS-REP Roasting?",["תקיפת DHCP","תקיפת חשבונות שהוגדרו 'Do not require Kerberos preauthentication'","פיצוח GPO","זיוף תעודות"],1,"בלי Pre-Auth אפשר לבקש חומר מוצפן בסיסמת המשתמש ולפצח אותו לא-מקוון, בלי להזדהות כלל."],

  ["מ-11 בפברואר 2025, מה קורה עם מיפוי תעודות חלש ל-DC (KB5014754)?",["ממשיך לעבוד","אכיפה מלאה כברירת מחדל, ואימות עם מיפוי חלש נדחה","רק אזהרה","בוטל"],1,"מאז אכיפה מלאה, ומ-9/9/2025 אי אפשר לחזור ל-Compatibility. מנפיקים מחדש תעודות עם סיומת SID."],
  ["למה מכבים את Print Spooler על DC?",["לחיסכון בזיכרון","פגיעויות PrintNightmare מאפשרות הרצת קוד מרחוק על ה-DC","הוא מאט אימות","אין צורך בו אף פעם"],1,"Print Spooler על DC הוא וקטור ידוע (PrintNightmare) להרצת קוד ולהסלמה. אם אין בו צורך, מכבים."],
  ["הרשאת DCSync מסוכנת כי היא מאפשרת:",["לקרוא לוגים","לבקש שכפול ולמשוך את ה-hash של כל חשבון, כולל krbtgt","ליצור GPO","לאפס שעונים"],1,"מי שיש לו Replicating Directory Changes All יכול ״להעמיד פנים״ שהוא DC ולמשוך את כל הסיסמאות."],
  ["כמה Domain Admins מומלץ שיהיו?",["כמה שיותר, לגיבוי","מספר חד-ספרתי של חשבונות ייעודיים","אחד בלבד","כל צוות ה-IT"],1,"ככל שיש פחות, משטח התקיפה קטן יותר. חשבונות ייעודיים (admin נפרד), בלי דואר ובלי גלישה."],
  ["איזה כלי מראה מסלולי תקיפה והסלמת הרשאה ב-AD?",["Event Viewer","BloodHound או PingCastle","DHCP Manager","Resource Monitor"],1,"הם ממפים הרשאות ויחסים וחושפים מסלולים מחשבון רגיל ל-Domain Admin שלא היו גלויים אחרת."]
 ]},

laps:{ label:"LAPS", title:"Windows LAPS", en:"Windows LAPS", cat:"sec",
 lead:"לכל מחשב יש חשבון Administrator מקומי. אם לכולם אותה סיסמה, פריצת מחשב אחד נותנת גישה לכולם (Pass-the-Hash רוחבי). LAPS נותן לכל מחשב סיסמה מקומית ייחודית ומתחלפת, ששמורה מוגנת ב-AD או ב-Entra.",
 facts:["סיסמה ייחודית","רוטציה","msLAPS-Password","הרשאת קריאה","Entra LAPS","Backup"],
 concepts:[
  ["הבעיה שהוא פותר","The problem","<p>סיסמת Administrator מקומית משותפת לכל התחנות היא חלום של תוקף: פורצים מחשב אחד, שולפים את ה-hash, ומשתמשים בו בכל השאר (Lateral Movement). LAPS מבטיח שלכל מחשב סיסמה אחרת, כך שפריצה אחת לא מתפשטת.</p>"],
  ["Windows LAPS מול Legacy","Windows LAPS","<p>Windows LAPS (מובנה ב-Windows מאז אפריל 2023) החליף את LAPS הישן (MSI נפרד). הוא תומך בגיבוי ל-AD וגם ל-Entra ID, בהצפנת הסיסמה ב-AD (רק מורשים מפענחים), ובהיסטוריית סיסמאות.</p><div class='tip'>אם קיים LAPS ישן, Windows LAPS יכול לרוץ במצב תאימות עד שמסיימים הגירה.</div>"],
  ["איפה הסיסמה נשמרת","Storage","<p>ב-AD הסיסמה נשמרת במאפיין על אובייקט המחשב: <code>msLAPS-Password</code> (או <code>msLAPS-EncryptedPassword</code> כשמוצפנת). גיבוי ל-Entra שומר אותה בענן. בשני המקרים רק מי שקיבל הרשאה מפורשת יכול לקרוא.</p>"],
  ["הרשאות ומי קורא","Permissions","<p>מרחיבים את הסכמה, ונותנים לקבוצת Helpdesk הרשאת קריאה למאפיין על ה-OU של המחשבים. חשוב: הסירו הרשאות קריאה מורשות מדי. כל מי שיכול לקרוא את המאפיין יכול לקבל Administrator מקומי לאותו מחשב.</p>"],
  ["רוטציה אוטומטית","Rotation","<p>הסיסמה מתחלפת אוטומטית במרווח שמגדירים (ברירת מחדל 30 יום), וגם מיד אחרי שימוש אם מגדירים זאת. אחרי שטכנאי השתמש בסיסמה, אפשר לכפות החלפה כדי שהיא לא תישאר תקפה.</p>"],
  ["הגדרה דרך GPO","Deployment","<p>מגדירים GPO על ה-OU של המחשבים: Backup Directory (AD או Entra), מורכבות ואורך סיסמה, ותדירות רוטציה. המחשבים מתחילים לנהל את הסיסמה המקומית לבד. מנטרים שמחשבים אכן מדווחים סיסמה מעודכנת.</p>"],
  ["שליפה בפועל","Retrieval","<p>טכנאי שצריך Administrator מקומי למחשב מריץ <code>Get-LapsADPassword</code> (או דרך ה-UI ב-ADUC, לשונית LAPS). הפעולה אמורה להיות מתועדת, והסיסמה מתחלפת אחריה.</p>"]
 ],
 flow:{title:"מחזור חיי סיסמת LAPS",steps:[
  ["הגדרה","GPO על ה-OU קובע יעד גיבוי, מורכבות ותדירות. הסכמה הורחבה והוענקו הרשאות קריאה."],
  ["ניהול","המחשב מייצר סיסמה ייחודית ל-Administrator המקומי וכותב אותה (מוצפנת) ל-AD או ל-Entra."],
  ["שליפה","טכנאי מורשה קורא את הסיסמה עם Get-LapsADPassword כשצריך גישה מקומית."],
  ["שימוש","נכנסים עם הסיסמה הייחודית למחשב הזה בלבד. היא לא עובדת בשום מחשב אחר."],
  ["רוטציה","אחרי שימוש או בתום המרווח, המחשב מחליף את הסיסמה אוטומטית וכותב חדשה."]
 ]},
 cmds:[
  ["שליפת סיסמת LAPS","Get-LapsADPassword -Identity WS-FIN-01 -AsPlainText","שולף את סיסמת ה-Administrator המקומי הנוכחית של המחשב מ-AD.",[["-Identity","שם המחשב"],["-AsPlainText","מציג את הסיסמה כטקסט. בלעדיו מוחזר אובייקט מוגן"]]],
  ["כפיית החלפה מיד","Reset-LapsPassword\nSet-LapsADResetPasswordTime -Identity WS-FIN-01","מריצים על המחשב כדי לייצר סיסמה חדשה מיד, או קובעים מ-AD מתי תתבצע הרוטציה הבאה.",[["Reset-LapsPassword","רוטציה מקומית מיידית"]]],
  ["בדיקת תפוגה","Get-LapsADPassword -Identity WS-FIN-01 | Select-Object Account, PasswordUpdateTime, ExpirationTimestamp","מראה מתי הסיסמה עודכנה ומתי תתחלף. מחשב שלא מעדכן זמן רב מעיד על בעיה.",[["PasswordUpdateTime","מתי נכתבה לאחרונה"],["ExpirationTimestamp","מתי מתוכננת הרוטציה הבאה"]]],
  ["מי לא מנהל LAPS","Get-ADComputer -Filter * -Properties 'msLAPS-PasswordExpirationTime' | Where-Object { -not $_.'msLAPS-PasswordExpirationTime' } | Select-Object Name","מאתר מחשבים שאין להם סיסמת LAPS מנוהלת, כלומר ה-GPO לא חל עליהם.",[["msLAPS-PasswordExpirationTime","ריק = המחשב לא מנהל LAPS"]]],
  ["הרשאת קריאה ל-OU","Set-LapsADReadPasswordPermission -Identity 'OU=Workstations,DC=corp,DC=local' -AllowedPrincipals 'Helpdesk'","נותן לקבוצה הרשאה לקרוא את סיסמאות ה-LAPS של מחשבים ב-OU. הזהרו ממתן רחב מדי.",[["-AllowedPrincipals","הקבוצה שתוכל לשלוף סיסמאות"]]],
  ["מי מורשה לקרוא","Find-LapsADExtendedRights -Identity 'OU=Workstations,DC=corp,DC=local'","מציג מי קיבל הרשאה לקרוא סיסמאות LAPS ב-OU. ביקורת חשובה: כל קורא = admin מקומי בפועל.",[["Find-LapsADExtendedRights","רשימת בעלי ההרשאה הרחבה"]]],
  ["הרחבת הסכמה","Update-LapsADSchema","מרחיב את סכמת ה-AD עם מאפייני LAPS. פעולה חד-פעמית, דורשת Schema Admins.",[["Update-LapsADSchema","מוסיף את msLAPS-* לסכמה"]]],
  ["גיבוי ל-Entra","Get-LapsAADPassword -DeviceIds WS-FIN-01 -AsPlainText","שולף סיסמת LAPS של מכשיר ששמר אותה ב-Entra ID במקום ב-AD.",[["-DeviceIds","מזהה המכשיר ב-Entra"]]]
 ],
 quiz:[
  ["איזו בעיה LAPS פותר?",["סיסמאות דומיין חלשות","סיסמת Administrator מקומית משותפת לכל המחשבים","נעילות חשבון","תפוגת תעודות"],1,"סיסמה מקומית משותפת מאפשרת תנועה רוחבית: פריצת מחשב אחד נותנת גישה לכולם."],
  ["מה LAPS נותן לכל מחשב?",["אותה סיסמה מרכזית","סיסמה מקומית ייחודית ומתחלפת","גישת Domain Admin","תעודה"],1,"לכל מחשב סיסמת Administrator מקומית שונה, כך שפריצה אחת לא מתפשטת."],
  ["איפה נשמרת סיסמת LAPS כשמגבים ל-AD?",["ב-SYSVOL","במאפיין msLAPS-Password על אובייקט המחשב","בקובץ טקסט","ברישום ה-DC"],1,"במאפיין על אובייקט המחשב ב-AD, מוצפן, ורק מורשים מפענחים."],
  ["מי יכול לקרוא את הסיסמה?",["כל משתמש בדומיין","רק מי שקיבל הרשאת קריאה מפורשת","רק ה-DC","אף אחד"],1,"מגדירים הרשאה על ה-OU. כל מי שיכול לקרוא את המאפיין מקבל למעשה Administrator מקומי לאותו מחשב."],
  ["כל כמה זמן מתחלפת הסיסמה (ברירת מחדל)?",["כל יום","כ-30 יום, או מיד אחרי שימוש","פעם בשנה","לא מתחלפת"],1,"המרווח מוגדר ב-GPO (ברירת מחדל 30 יום), ואפשר לכפות החלפה מיד אחרי שטכנאי השתמש."],

  ["מה ההבדל בין Windows LAPS ל-LAPS הישן?",["אין הבדל","Windows LAPS מובנה במערכת, תומך בגיבוי ל-Entra, הצפנה והיסטוריה","הישן מאובטח יותר","Windows LAPS רק לשרתים"],1,"Windows LAPS (מאפריל 2023) מובנה ב-Windows, מגבה גם ל-Entra ID, ומצפין את הסיסמה ב-AD."],
  ["איזו פקודה שולפת את סיסמת LAPS של מחשב מ-AD?",["Get-ADComputer","Get-LapsADPassword -Identity &lt;name&gt; -AsPlainText","Reset-LapsPassword","Update-LapsADSchema"],1,"Get-LapsADPassword מחזיר את הסיסמה הנוכחית. -AsPlainText מציג אותה כטקסט."],
  ["אחרי שטכנאי השתמש בסיסמה, מה מומלץ?",["לא לעשות כלום","לכפות רוטציה כדי שהסיסמה לא תישאר תקפה","למחוק את המחשב","לשתף את הסיסמה"],1,"כפיית החלפה (Reset-LapsPassword) מבטיחה שהסיסמה שנחשפה לטכנאי כבר לא עובדת."],
  ["מחשב לא מופיע עם סיסמת LAPS מנוהלת. מה הסיבה הסבירה?",["הדיסק מלא","ה-GPO של LAPS לא חל עליו","הסיסמה חזקה מדי","אין לו כרטיס רשת"],1,"אם msLAPS-PasswordExpirationTime ריק, המחשב לא קיבל את מדיניות LAPS, בדרך כלל כי הוא לא ב-OU הנכון."],
  ["למה חשוב לבקר מי מורשה לקרוא סיסמאות LAPS?",["לחיסכון","כי כל קורא הוא למעשה Administrator מקומי לאותם מחשבים","זו דרישת רישוי","כדי להאיץ רוטציה"],1,"הרשאת קריאה רחבה מדי הופכת את LAPS מהגנה לנקודת תורפה. נותנים רק ל-Helpdesk ועל ה-OU הנכון."],

  ["איזו פעולה חד-פעמית נדרשת לפני פריסת LAPS ל-AD?",["אתחול כל ה-DC","הרחבת הסכמה (Update-LapsADSchema)","כיבוי RC4","יצירת GPO ריק"],1,"מרחיבים את הסכמה עם מאפייני msLAPS-*. פעולה חד-פעמית שדורשת Schema Admins."],
  ["Windows LAPS יכול לגבות את הסיסמה גם אל:",["SharePoint","Entra ID (הענן)","SYSVOL","DNS"],1,"בניגוד ל-LAPS הישן, Windows LAPS תומך בגיבוי ל-Entra ID, שימושי למכשירים מנוהלי-ענן."],
  ["מה כולל Windows LAPS שהישן לא כלל?",["סיסמאות קצרות","הצפנת הסיסמה ב-AD והיסטוריית סיסמאות","גישת admin","פחות אבטחה"],1,"הצפנה (רק מורשים מפענחים) והיסטוריה, שמאפשרת שחזור של מחשב לנקודת זמן קודמת."],
  ["מה מגדירים ב-GPO של LAPS?",["רק את האורך","יעד גיבוי (AD/Entra), מורכבות ואורך סיסמה, ותדירות רוטציה","את שם ה-DC","כתובות DNS"],1,"ה-GPO קובע לאן לגבות, אילו סיסמאות לייצר וכל כמה זמן להחליף."],
  ["למה סיסמה מקומית ייחודית לכל מחשב עוצרת תנועה רוחבית?",["היא ארוכה","ה-hash שנגנב ממחשב אחד לא עובד על אף מחשב אחר","היא מוצפנת ברשת","היא פגה מהר"],1,"Pass-the-Hash מסתמך על אותם אישורים בכמה מכונות. סיסמה ייחודית לכל מחשב שוברת את השרשרת."]
 ]},

pki:{ label:"PKI", title:"תעודות ו-ADCS", en:"PKI · AD Certificate Services", cat:"sec",
 lead:"PKI מנפיק תעודות שמאמתות זהות ומצפינות תקשורת. LDAPS, RDP מאובטח, Wi-Fi עם 802.1X ו-Exchange כולם נשענים עליו. תעודה שפגה או CRL שלא זמין שוברים שירותים שלמים, בלי אזהרה מראש.",
 facts:["Root/Issuing CA","Template","CRL","Enrollment","Autoenrollment","OCSP"],
 concepts:[
  ["היררכיית CA","CA Hierarchy","<p>המבנה המומלץ: <b>Root CA</b> לא-מקוון (Offline), שנדלק רק כדי לחתום על ה-Issuing CA ועל ה-CRL. <b>Issuing CA</b> מקוון, מנפיק את התעודות היומיומיות. כך גם אם ה-Issuing נפרץ, שורש האמון נשאר מוגן.</p><div class='tip'>Root CA לא-מקוון הוא שרת (או VM) שכבוי רוב הזמן ולא מחובר לרשת.</div>"],
  ["תבניות תעודה","Certificate Templates","<p>תבנית מגדירה סוג תעודה: למה היא משמשת (אימות שרת, אימות לקוח, חתימה), מי רשאי לבקש, ואיך. תבניות הן גם סיכון אבטחה מוכר: תבנית עם הרשאות רחבות או עם ״Supply in request״ מאפשרת הנפקת תעודה בשם כל אחד (משפחת ESC).</p>"],
  ["הנפקה אוטומטית","Autoenrollment","<p>עם GPO ותבנית שמאפשרת זאת, מחשבים ומשתמשים מקבלים ומחדשים תעודות אוטומטית. כך פורסים תעודות אימות למחשבים (ל-802.1X או LDAPS) בלי עבודה ידנית, והחידוש קורה לפני התפוגה.</p>"],
  ["CRL ו-OCSP","Revocation","<p>כשתעודה נפסלת (נגנבה, עובד עזב), שמה נכנס ל-<b>CRL</b> (Certificate Revocation List). לקוחות מורידים את ה-CRL כדי לבדוק. <b>OCSP</b> נותן בדיקה מהירה לתעודה בודדת. אם ה-CRL פג ולא זמין, אימות נכשל: ״the revocation function was unable to check revocation״.</p><div class='tip'>תוקף ה-CRL קצר (ימים). פרסום CRL שנתקע הוא תקלה נפוצה ששוברת הכל בלי שינוי גלוי.</div>"],
  ["מיפוי תעודה לחשבון","Cert Mapping","<p>אימות מבוסס תעודה דורש קישור בין התעודה לחשבון. אחרי KB5014754 נדרש מיפוי חזק (סיומת SID בתעודה), עם אכיפה מלאה כברירת מחדל מ-11 בפברואר 2025. תעודות ישנות בלי הסיומת נכשלות, ואירועי KDC 39/41 מצביעים עליהן.</p>"],
  ["נקודות כשל נפוצות","Common failures","<p>שלוש תקלות חוזרות: תעודה פגה (לא חודשה), ה-CRL לא נגיש (פורסם לכתובת שלקוחות לא מגיעים אליה), ושרשרת אמון חסרה (הלקוח לא סומך על ה-Issuing או ה-Root). לכל אחת סימן אחר בלוג.</p>"],
  ["ביקורת והקשחה","Hardening","<p>מבקרים תבניות מסוכנות (ESC1-ESC8), מגבילים מי יכול לרשום, מפעילים אישור מנהל להנפקות רגישות, ומנטרים הנפקות חריגות. כלי כמו Certify/Locksmith מגלים תבניות פגיעות.</p>"]
 ],
 flow:{title:"מחזור חיי תעודה",steps:[
  ["בקשה","מחשב או משתמש מבקש תעודה מה-Issuing CA, לפי תבנית מורשית (ידנית או Autoenrollment)."],
  ["הנפקה","ה-CA מאמת את הזכאות, חותם ומנפיק. התעודה נכנסת לאחסון התעודות של המבקש."],
  ["שימוש","השירות (LDAPS, RDP, 802.1X) מציג את התעודה. הצד השני בודק חתימה, תוקף וסטטוס ביטול (CRL/OCSP)."],
  ["חידוש","לפני התפוגה, Autoenrollment מחדש את התעודה אוטומטית. בלי זה היא פגה והשירות נשבר."],
  ["ביטול","אם צריך לפסול תעודה, מוסיפים אותה ל-CRL. הלקוחות ידחו אותה במחזור ה-CRL הבא."]
 ]},
 cmds:[
  ["מצב ה-CA","certutil -CAInfo\ncertutil -cainfo name","מציג את שם ה-CA, סוגו ומצבו. הבדיקה הבסיסית ש-ADCS חי.",[["certutil","כלי שורת הפקודה המרכזי ל-PKI"],["-CAInfo","פרטי ה-CA הנוכחי"]]],
  ["בדיקת CRL","certutil -URL http://pki.corp.local/crl/CORP-Issuing-CA.crl\ncertutil -crl","השורה הראשונה בודקת שה-CRL נגיש וטרי מהכתובת שפורסמה; השנייה מפרסמת CRL חדש מה-CA.",[["-URL","בודק נגישות ותוקף של נקודת CRL/AIA"],["-crl","מפרסם CRL חדש מיד"]]],
  ["תעודות שעומדות לפוג","Get-ChildItem Cert:\\LocalMachine\\My | Where-Object { $_.NotAfter -lt (Get-Date).AddDays(30) } | Select-Object Subject, NotAfter","מאתר תעודות במאגר המחשב שפגות בתוך 30 יום. מריצים על שרתים קריטיים כהתראה.",[["Cert:\\LocalMachine\\My","מאגר התעודות האישי של המחשב"],["NotAfter","תאריך התפוגה"]]],
  ["פרטי תעודה","Get-ChildItem Cert:\\LocalMachine\\My | Select-Object Subject, Thumbprint, NotAfter, @{n='SAN';e={($_.Extensions | Where-Object {$_.Oid.FriendlyName -eq 'Subject Alternative Name'}).Format(0)}}","מציג נושא, טביעת אצבע, תפוגה ושמות חלופיים (SAN) של כל תעודה. ה-SAN קובע לאילו שמות התעודה תקפה.",[["Thumbprint","מזהה ייחודי, משמש לקשירת התעודה לשירות"],["SAN","Subject Alternative Name, השמות שהתעודה מכסה"]]],
  ["תבניות זמינות","certutil -CATemplates\nGet-CATemplate","מציג אילו תבניות ה-CA מנפיק. ביקורת: תבניות מיותרות או מסוכנות יש להסיר.",[["-CATemplates","התבניות שה-CA מאפשר"]]],
  ["בקשות ממתינות","certutil -view -restrict \"Disposition=9\" -out \"RequestID,RequesterName,CommonName\"","מציג בקשות תעודה שממתינות לאישור מנהל (Disposition 9). חלק מתהליך הנפקה מבוקר.",[["Disposition=9","Pending, ממתין לאישור"]]],
  ["גיבוי ה-CA","Backup-CARoleService -Path C:\\CA-Backup -Password (Read-Host -AsSecureString)","מגבה את מפתח ה-CA ומסד הנתונים. בלי גיבוי, אובדן ה-CA מחייב בנייה מחדש של כל ה-PKI.",[["-Path","תיקיית יעד"],["המפתח הפרטי","הנכס הקריטי. אובדנו שובר את כל שרשרת האמון"]]],
  ["בדיקת שרשרת אמון","certutil -verify -urlfetch C:\\Temp\\server.cer","בודק את שרשרת האמון של תעודה ומוריד CRL/AIA לאימות מלא. חושף שרשרת חסרה או CRL לא זמין.",[["-verify","אימות מלא של התעודה"],["-urlfetch","מוריד את ה-CRL וה-CA בשרשרת לבדיקה אמיתית"]]]
 ],
 quiz:[
  ["מהו המבנה המומלץ להיררכיית CA?",["Issuing CA יחיד מקוון","Root CA לא-מקוון שחותם על Issuing CA מקוון","שני Root מקוונים","בלי היררכיה"],1,"Root לא-מקוון מגן על שורש האמון: גם אם ה-Issuing נפרץ, מבטלים אותו בלי לאבד את ה-Root."],
  ["מה מגדירה תבנית תעודה?",["את תוקף ה-CRL","סוג התעודה, למה היא משמשת ומי רשאי לבקש","את שם ה-DC","את גודל ה-SYSVOL"],1,"התבנית קובעת שימוש (אימות שרת/לקוח/חתימה), הרשאות בקשה ומאפיינים."],
  ["מה קורה כשתעודת שרת פגה ולא חודשה?",["כלום","השירות שמשתמש בה (LDAPS, RDP) נשבר","ה-CRL מתעדכן","הסיסמה מתאפסת"],1,"תעודה פגה אינה תקפה, והשירות שהציג אותה יפסיק לעבוד או יזרוק אזהרות אבטחה."],
  ["מה תפקיד ה-CRL?",["להנפיק תעודות","לפרסם אילו תעודות נפסלו","לגבות את ה-CA","למפות משתמשים"],1,"Certificate Revocation List: לקוחות מורידים אותו כדי לדעת אילו תעודות בוטלו לפני תפוגתן."],
  ["מה היתרון של Autoenrollment?",["תעודות חינם","הנפקה וחידוש אוטומטיים למחשבים ומשתמשים, בלי עבודה ידנית","CRL מהיר","בלי תבניות"],1,"GPO + תבנית מתאימה גורמים למחשבים לקבל ולחדש תעודות לבד, כולל לפני תפוגה."],

  ["שירות נשבר עם ״the revocation function was unable to check revocation״. מה הסיבה הסבירה?",["התעודה פגה","ה-CRL לא נגיש או פג תוקף","הסיסמה שגויה","DNS כבוי לגמרי"],1,"הלקוח לא הצליח לבדוק ביטול. ה-CRL לא פורסם, פג, או הכתובת שלו לא נגישה ללקוח."],
  ["מדוע תוקף ה-CRL הקצר הוא נקודת כשל נפוצה?",["הוא גדול","אם הפרסום נתקע, אימות נשבר בלי שום שינוי גלוי במערכת","הוא איטי","הוא לא מוצפן"],1,"ה-CRL פג כל כמה ימים. אם ה-CA לא פרסם חדש, שירותים נשברים ״פתאום״ בלי שמישהו נגע בהם."],
  ["מהי משפחת ESC בהקשר PKI?",["סוג תעודה","תבניות ו-הגדרות CA פגיעות שמאפשרות הסלמת הרשאה","פרוטוקול הצפנה","כלי גיבוי"],1,"ESC1-ESC8 הן חולשות תצורה (למשל תבנית עם 'Supply in request') שמאפשרות הנפקת תעודה בשם חשבון אחר."],
  ["מה ההבדל בין CRL ל-OCSP?",["אין הבדל","CRL היא רשימה שמורידים; OCSP בודק תעודה בודדת בזמן אמת","OCSP מנפיק תעודות","CRL רק ל-Wi-Fi"],1,"OCSP (Online Certificate Status Protocol) נותן תשובה מהירה על תעודה אחת, במקום להוריד רשימה שלמה."],
  ["מה הנכס הקריטי ביותר לגבות ב-CA?",["הלוגים","המפתח הפרטי ומסד הנתונים של ה-CA","רשימת התבניות","ה-CRL"],1,"אובדן המפתח הפרטי מחייב בנייה מחדש של כל ה-PKI והנפקה מחדש של כל התעודות."],

  ["אחרי KB5014754, מה נדרש בתעודה למיפוי חזק לחשבון?",["שם בלבד","סיומת SID בתעודה","כתובת IP","תוקף ארוך"],1,"מ-11/2/2025 אכיפה מלאה: תעודות בלי סיומת ה-SID נכשלות, ואירועי KDC 39/41 מצביעים עליהן."],
  ["מה משמש LDAPS, RDP מאובטח ו-802.1X במשותף?",["DHCP","תעודות שה-PKI מנפיק","DNS בלבד","GPO"],1,"כולם נשענים על תעודות לאימות והצפנה, ולכן תקלת PKI משביתה כמה שירותים בבת אחת."],
  ["למה Root CA מומלץ שיהיה לא-מקוון?",["לחיסכון בחשמל","כדי שגם אם הרשת נפרצת, שורש האמון יישאר מוגן","הוא איטי","אין לו צורך ברשת אף פעם"],1,"Root לא-מקוון כבוי ומנותק רוב הזמן, ולכן קשה מאוד לפרוץ אותו. הוא נדלק רק לחתימות נדירות."],
  ["איזה כלי מגלה תבניות תעודה פגיעות?",["Event Viewer","Certify או Locksmith","DHCP Manager","gpupdate"],1,"הם סורקים את ה-CA ואת התבניות ומזהים חולשות ESC שמאפשרות הסלמה."],
  ["תעודה הונפקה אבל הלקוח לא סומך עליה. מה כנראה חסר?",["SAN","שרשרת האמון: תעודת ה-Issuing או ה-Root לא מותקנת אצל הלקוח","CRL","OCSP"],1,"הלקוח צריך לסמוך על כל השרשרת. אם תעודת ה-Root/Issuing חסרה במאגר המהימן שלו, הוא ידחה."]
 ]}
});
