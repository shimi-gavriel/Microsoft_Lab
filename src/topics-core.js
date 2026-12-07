/* Core topics: DC, DNS, DHCP */
window.TOPICS = window.TOPICS || {};
Object.assign(window.TOPICS, {
dc:{ label:"DC", title:"Domain Controller ו-Active Directory", en:"AD DS · Domain Controller", cat:"core",
 lead:"ה-DC הוא השרת שמחזיק את מסד הנתונים של Active Directory, מאמת משתמשים ומחשבים ומפיץ מדיניות. בלי DC אין דומיין.",
 facts:["Kerberos 88","LDAP 389","LDAPS 636","GC 3268","SMB 445","NTDS.dit"],
 concepts:[
  ["Forest, Tree, Domain","Forest / Tree / Domain","<p>ה-Forest הוא גבול האבטחה העליון: סכמה אחת ו-Global Catalog משותף. בתוכו עצים (Trees) של דומיינים עם מרחב שמות רציף, כמו <code>corp.local</code> ו-<code>il.corp.local</code>.</p><div class='tip'>גבול האבטחה האמיתי הוא ה-Forest ולא הדומיין. מנהל Enterprise Admins שולט בכל הדומיינים.</div>"],
  ["Organizational Unit","OU","<p>מיכל לוגי בתוך הדומיין לארגון אובייקטים. משמש לשני דברים: האצלת הרשאות (Delegation) והחלת GPO. OU אינו גבול אבטחה.</p>"],
  ["חמשת תפקידי FSMO","FSMO Roles","<p>שניים ברמת Forest: <b>Schema Master</b> ו-<b>Domain Naming Master</b>. שלושה ברמת כל דומיין: <b>PDC Emulator</b> (זמן, נעילות סיסמה, GPO), <b>RID Master</b> (מקצה טווחי RID ליצירת אובייקטים), <b>Infrastructure Master</b> (הפניות בין דומיינים).</p><div class='tip'>PDC Emulator הוא מקור הזמן של הדומיין. סטייה של יותר מ-5 דקות שוברת את Kerberos.</div>"],
  ["Global Catalog","GC","<p>DC שמחזיק עותק חלקי של כל האובייקטים בכל ה-Forest. נדרש לחיפושים בין דומיינים ולכניסה עם UPN. ב-Forest עם דומיין יחיד מומלץ שכל DC יהיה GC.</p>"],
  ["Replication ו-Sites","Sites & Replication","<p>AD הוא מסד Multi-Master: שינוי בכל DC משוכפל לאחרים. בתוך Site השכפול מהיר; בין Sites הוא מתוזמן לפי Site Links. ה-KCC בונה את הטופולוגיה אוטומטית.</p>"],
  ["Kerberos בקצרה","Kerberos","<p>המשתמש מקבל TGT מה-KDC שעל ה-DC, ובעזרתו מבקש Service Tickets לשירותים. החשבון <code>krbtgt</code> חותם על ה-TGT, ולכן החלפת הסיסמה שלו (פעמיים) היא צעד חובה אחרי פריצה.</p>"],
  ["Tiering ואבטחת DC","Tier 0","<p>DC, חשבונות Domain Admins ו-Entra Connect הם Tier 0. לא מתחברים אליהם מתחנות רגילות, לא גולשים מהם, ומגבילים מי יכול להתחבר מקומית.</p>"]
 ],
 flow:{title:"תהליך כניסה לדומיין (Kerberos)",steps:[
  ["Locate DC","המחשב שואל DNS על רשומת SRV <code>_ldap._tcp.dc._msdcs</code> ומוצא DC קרוב."],
  ["AS-REQ","הלקוח שולח בקשת אימות ל-KDC, מוצפנת עם hash הסיסמה."],
  ["TGT","ה-KDC מחזיר TGT חתום ע״י krbtgt. תוקף ברירת מחדל: 10 שעות."],
  ["TGS-REQ","עם ה-TGT הלקוח מבקש כרטיס לשירות, למשל <code>cifs/fileserver</code>."],
  ["Service Ticket","השרת מאמת את הכרטיס בלי לפנות שוב ל-DC. המשתמש בפנים."]
 ]},
 cmds:[
  ["התקנת תפקיד AD DS","Install-WindowsFeature AD-Domain-Services -IncludeManagementTools","מתקין את הקבצים של תפקיד AD DS. אחרי הפקודה הזו השרת עדיין לא DC; הוא רק מוכן לקידום (Promotion).",[["AD-Domain-Services","שם התפקיד. <code>Get-WindowsFeature</code> מציג את כל השמות"],["-IncludeManagementTools","מתקין גם את כלי הניהול: ADUC, ADAC ומודול ActiveDirectory ל-PowerShell"]]],
  ["הקמת Forest חדש","Install-ADDSForest -DomainName \"corp.local\" -DomainNetbiosName \"CORP\" -InstallDns","מקדם את השרת ל-DC הראשון ב-Forest חדש. הפקודה מבקשת סיסמת DSRM (לשחזור במצב בטוח) ומבצעת ריבוט בסיום.",[["-DomainName","שם ה-FQDN של דומיין השורש. בסביבת ייצור עדיף תת-דומיין של דומיין שבבעלותכם, כמו ad.company.co.il, ולא .local"],["-DomainNetbiosName","השם הקצר, עד 15 תווים, שמופיע בכניסה בפורמט CORP\\user"],["-InstallDns","מתקין DNS ויוצר אזורים שנשמרים בתוך AD"]]],
  ["הוספת DC לדומיין קיים","Install-ADDSDomainController -DomainName \"corp.local\" -InstallDns -Credential (Get-Credential)","מקדם שרת שכבר חבר בדומיין ל-DC נוסף. מומלץ לפחות שני DC בכל דומיין, כדי שנפילה של אחד לא תעצור את הארגון.",[["-InstallDns","מתקין DNS גם על ה-DC החדש"],["-Credential","משתמש עם הרשאות Domain Admins. <code>(Get-Credential)</code> פותח חלון להזנה"],["-SiteName","אופציונלי: באיזה Site למקם את ה-DC"]]],
  ["מי מחזיק את תפקידי ה-FSMO","netdom query fsmo","מציג את חמשת תפקידי ה-FSMO ואת ה-DC שמחזיק כל אחד. מריצים לפני העברת תפקידים או לפני הוצאת DC משימוש. המקבילה ב-PowerShell מופיעה בתרגילים שבטאב PowerShell.",[["netdom","כלי שורת פקודה שמגיע עם כלי הניהול של AD"]]],
  ["בדיקת בריאות DC","dcdiag /e /q\ndcdiag /c /v /f:C:\\Temp\\dcdiag.txt","השורה הראשונה בודקת את כל ה-DC ב-Forest ומציגה רק שגיאות. השנייה מריצה את כל הבדיקות על ה-DC הנוכחי בפירוט מלא ושומרת לקובץ.",[["/e","Enterprise: כל ה-DC ב-Forest"],["/q","Quiet: רק שגיאות. פלט ריק הוא סימן טוב"],["/c","Comprehensive: כמעט כל הבדיקות, כולל DNS"],["/v /f:","פירוט מלא ושמירה לקובץ"]]],
  ["מצב שכפול","repadmin /replsummary\nrepadmin /showrepl * /csv | ConvertFrom-Csv | Out-GridView","השורה הראשונה מציגה סיכום: לכל DC, מתי השכפול האחרון הצליח וכמה כשלים היו. השנייה פותחת טבלה מפורטת של כל DC מול כל שותף שכפול, עם חיפוש ומיון.",[["/replsummary","הסיכום. לבדיקה יומית זה מספיק"],["/showrepl *","פירוט לכל ה-DC. הכוכבית אומרת ״כולם״"],["ConvertFrom-Csv","הופך את פלט ה-CSV לאובייקטים של PowerShell"],["Out-GridView","חלון טבלה עם סינון. לא זמין ב-Server Core"]]],
  ["העברת תפקיד FSMO","Move-ADDirectoryServerOperationMasterRole -Identity DC02 -OperationMasterRole PDCEmulator","מעביר תפקיד (Transfer) בצורה מסודרת, כששני ה-DC זמינים.",[["-Identity","ה-DC שיקבל את התפקיד"],["-OperationMasterRole","PDCEmulator, RIDMaster, InfrastructureMaster, SchemaMaster, DomainNamingMaster. אפשר כמה, מופרדים בפסיק"],["-Force","Seize: לוקח את התפקיד כשהמחזיק הנוכחי לא זמין. רק כשה-DC הישן לא יחזור לרשת"]]],
  ["רשימת כל ה-DC","Get-ADDomainController -Filter * | Select-Object Name, Site, IPv4Address, IsGlobalCatalog","מציג את כל ה-DC בדומיין, באיזה Site כל אחד, את הכתובת שלו והאם הוא Global Catalog.",[["-Filter *","כל ה-DC. בלי הפרמטר מתקבל רק DC אחד"],["Select-Object","בוחר אילו עמודות להציג"]]]
 ],
 quiz:[
  ["איזה קובץ מכיל את מסד הנתונים של Active Directory?",["SAM","SYSVOL","NTDS.dit","hosts"],2,"NTDS.dit נמצא כברירת מחדל ב-C:\\Windows\\NTDS על כל DC."],
  ["באיזה פורט עובד Kerberos?",["53","88","389","445"],1,"Kerberos משתמש ב-TCP/UDP 88. פורט 389 שייך ל-LDAP."],
  ["למה משמש OU?",["גבול אבטחה בין מחלקות","האצלת הרשאות והחלת GPO","שכפול בין אתרים","הצפנת סיסמאות"],1,"OU הוא מיכל ניהולי. הוא לא גבול אבטחה ולא קבוצה שאפשר לתת לה הרשאות."],
  ["מה מחזיק Global Catalog?",["עותק מלא של כל הדומיינים","עותק חלקי של כל האובייקטים ב-Forest","רק את הסכמה","רק רשומות DNS"],1,"ה-GC מחזיק את כל האובייקטים ב-Forest עם קבוצת מאפיינים מצומצמת, לצורך חיפוש וכניסה עם UPN."],
  ["בלי איזה שירות לקוחות לא ימצאו את ה-DC?",["DHCP","WINS","DNS","IIS"],2,"הלקוח מאתר DC דרך רשומות SRV ב-DNS. DNS תקין הוא תנאי בסיס ל-AD."],

  ["איזה תפקיד FSMO הוא מקור הזמן של הדומיין?",["RID Master","PDC Emulator","Schema Master","Infrastructure Master"],1,"ה-PDC Emulator בדומיין השורש מסתנכרן מול מקור חיצוני וכל השאר מסתנכרנים מולו."],
  ["איזו פקודה מציגה סיכום מצב שכפול?",["dcdiag /test:dns","repadmin /replsummary","nltest /dsgetdc","gpresult /r"],1,"repadmin /replsummary מציג כשלים ועיכובים בשכפול בין כל ה-DC."],
  ["אילו תפקידי FSMO קיימים פעם אחת בכל ה-Forest?",["PDC Emulator ו-RID Master","Schema Master ו-Domain Naming Master","Infrastructure Master ו-RID Master","כל החמישה"],1,"Schema Master ו-Domain Naming Master הם ברמת Forest. השלושה האחרים קיימים בכל דומיין."],
  ["אי אפשר ליצור משתמשים חדשים על DC מסוים, והשגיאה מזכירה RID. איזה תפקיד כדאי לבדוק?",["PDC Emulator","Schema Master","RID Master","Infrastructure Master"],2,"RID Master מקצה לכל DC טווח של RIDs ליצירת SIDs. אם הוא לא זמין, DC שנגמר לו הטווח לא ייצור אובייקטים."],
  ["מה נמצא בתיקיית SYSVOL ואיך היא משוכפלת?",["מסד ה-AD, דרך LDAP","קבצי GPO וסקריפטים, דרך DFSR","פרופילי משתמשים, דרך SMB","לוגים, דרך WinRM"],1,"SYSVOL מחזיקה את תבניות ה-GPO וסקריפטי הכניסה, ומשוכפלת בין ה-DC עם DFSR (בגרסאות ישנות FRS)."],

  ["מהו גבול האבטחה האמיתי ב-AD?",["OU","Domain","Site","Forest"],3,"דומיינים באותו Forest סומכים זה על זה אוטומטית, ו-Enterprise Admins שולטים בכולם."],
  ["מה קורה כשסטיית השעון בין לקוח ל-DC גדולה מ-5 דקות?",["אין השפעה","GPO לא חל","אימות Kerberos נכשל","DHCP נכשל"],2,"Kerberos מגן מפני Replay באמצעות חותמות זמן, וברירת המחדל לסטייה מותרת היא 5 דקות."],
  ["למה מחליפים את סיסמת krbtgt פעמיים?",["דרישת רישוי","כי AD שומר גם את הסיסמה הקודמת","כדי לאפס GPO","כדי לעדכן DNS"],1,"AD מקבל כרטיסים שנחתמו גם בסיסמה הקודמת. רק החלפה שנייה (אחרי שכפול) מבטלת כרטיסים מזויפים."],
  ["ה-DC שהחזיק את RID Master קרס ולא יחזור. מה עושים?",["מחכים שיחזור","Transfer רגיל מה-DC הפגוע","Seize עם -Force, מנקים Metadata ולא מחזירים את ה-DC הישן לרשת","משחזרים אותו מגיבוי של לפני חודש"],2,"כשה-DC המקורי לא זמין מבצעים Seize. ה-DC הישן אסור שיחזור, אחרת ייתכנו RIDs כפולים."],
  ["משתמש נמחק בטעות לפני שעה. מה הדרך הנקייה לשחזר אותו עם הקבוצות והמאפיינים?",["ליצור אותו מחדש עם אותו שם","AD Recycle Bin","שחזור DC מ-Snapshot","Authoritative Restore של כל הדומיין"],1,"AD Recycle Bin (אם הופעל) משחזר את האובייקט עם ה-SID והחברות בקבוצות. אובייקט חדש באותו שם מקבל SID אחר."]
 ]},
dns:{ label:"DNS", title:"שרת DNS", en:"DNS Server · AD-Integrated Zones", cat:"core",
 lead:"DNS מתרגם שמות לכתובות. ב-AD הוא קריטי: לקוחות מוצאים את ה-DC דרך רשומות SRV. רוב תקלות הדומיין מתחילות ב-DNS.",
 facts:["UDP/TCP 53","SRV","A / AAAA","CNAME","PTR","MX"],
 concepts:[
  ["סוגי רשומות","Record Types","<p><b>A/AAAA</b>: שם לכתובת IPv4/IPv6. <b>CNAME</b>: כינוי לשם אחר. <b>PTR</b>: כתובת לשם (Reverse). <b>MX</b>: שרת דואר. <b>SRV</b>: מיקום שירות, למשל <code>_kerberos._tcp</code>. <b>NS/SOA</b>: סמכות על האזור.</p>"],
  ["Forward ו-Reverse Zones","Zones","<p>Forward Zone ממפה שמות לכתובות. Reverse Zone (למשל <code>10.168.192.in-addr.arpa</code>) ממפה כתובות לשמות. Reverse לא חובה ל-AD, אבל כלים רבים ולוגים נשענים עליו.</p>"],
  ["AD-Integrated Zone","AD-Integrated","<p>האזור נשמר בתוך AD ומשוכפל עם שכפול ה-AD, לא בהעברת אזור. מאפשר Secure Dynamic Updates: רק מחשבים מאומתים רושמים את עצמם.</p><div class='tip'>שכפול לכל ה-DNS servers ב-Forest או רק בדומיין נקבע ב-Replication Scope.</div>"],
  ["Forwarders ו-Conditional Forwarders","Forwarders","<p>Forwarder מעביר שאילתות לשמות שהשרת לא מכיר לשרת חיצוני. Conditional Forwarder מפנה דומיין ספציפי (למשל של ארגון שותף) לשרתים ייעודיים. בלי Forwarder השרת משתמש ב-Root Hints.</p>"],
  ["Recursive מול Iterative","Query Types","<p>הלקוח שולח שאילתה רקורסיבית: ״תביא לי תשובה סופית״. שרת ה-DNS מבצע שאילתות איטרטיביות מול Root, TLD ושרת הסמכות עד שהוא מקבל תשובה.</p>"],
  ["Scavenging","Aging & Scavenging","<p>רשומות דינמיות שלא רועננו נשארות לנצח. Scavenging מוחק רשומות ישנות. צריך להפעיל גם ברמת השרת וגם ברמת האזור; ברירת מחדל 7+7 ימים.</p>"],
  ["הגדרת DNS על DC","DC DNS config","<p>DC מצביע קודם על DC אחר ורק אחר כך על עצמו (127.0.0.1 כשני). אסור להגדיר DNS ציבורי (כמו 8.8.8.8) בכרטיס הרשת של DC או של לקוח בדומיין.</p>"]
 ],
 flow:{title:"פתרון שם: www.example.com",steps:[
  ["Cache","הלקוח בודק את ה-cache המקומי ואת קובץ hosts."],
  ["שרת DNS פנימי","שאילתה רקורסיבית לשרת DNS שהוגדר בכרטיס הרשת (ה-DC)."],
  ["Forwarder / Root","השרת לא סמכותי ל-example.com, אז הוא פונה ל-Forwarder או ל-Root Hints."],
  ["TLD ← Authoritative","Root מפנה ל-.com, משם לשרת הסמכות של example.com שמחזיר A record."],
  ["תשובה ושמירה","השרת שומר את התשובה ב-cache לפי ה-TTL ומחזיר ללקוח."]
 ]},
 cmds:[
  ["התקנת תפקיד DNS","Install-WindowsFeature DNS -IncludeManagementTools","מתקין שרת DNS ואת כלי הניהול שלו: DNS Manager ומודול DnsServer ל-PowerShell. על DC שהוקם עם <code>-InstallDns</code> אין צורך.",[["DNS","שם התפקיד"],["-IncludeManagementTools","כלי הניהול הגרפיים ומודול ה-PowerShell"]]],
  ["יצירת אזור AD-Integrated","Add-DnsServerPrimaryZone -Name \"lab.local\" -ReplicationScope Domain -DynamicUpdate Secure","יוצר אזור ראשי שנשמר בתוך AD ומשוכפל יחד איתו.",[["-ReplicationScope","לאן האזור משוכפל: Domain (כל ה-DC עם DNS בדומיין), Forest (כל ה-Forest), Legacy או Custom"],["-DynamicUpdate Secure","רק מחשבים מאומתים בדומיין רושמים ומעדכנים רשומות"]]],
  ["יצירת Reverse Zone","Add-DnsServerPrimaryZone -NetworkId \"192.168.10.0/24\" -ReplicationScope Domain","יוצר אזור לפתרון הפוך עבור הרשת. השם 10.168.192.in-addr.arpa נבנה אוטומטית.",[["-NetworkId","כתובת הרשת בפורמט CIDR"]]],
  ["הוספת רשומת A","Add-DnsServerResourceRecordA -ZoneName \"lab.local\" -Name \"app01\" -IPv4Address 192.168.10.50 -CreatePtr","יוצר את הרשומה app01.lab.local שמצביעה על הכתובת.",[["-Name","רק החלק הראשון של השם. האזור משלים את השאר"],["-CreatePtr","יוצר גם רשומת PTR, אם קיים Reverse Zone מתאים"]]],
  ["הגדרת Forwarders","Set-DnsServerForwarder -IPAddress 1.1.1.1, 9.9.9.9","קובע לאן השרת שולח שאילתות על שמות שהוא לא מכיר. בלי Forwarder השרת פונה ל-Root Hints.",[["Set-DnsServerForwarder","מחליף את כל הרשימה הקיימת"],["Add-DnsServerForwarder","מוסיף לרשימה בלי למחוק"],["Get-DnsServerForwarder","מציג את ההגדרה הנוכחית"]]],
  ["בדיקת רשומות SRV של הדומיין","Resolve-DnsName -Type SRV _ldap._tcp.dc._msdcs.corp.local","שואל אילו DC רשומים בדומיין. אם אין תשובה, לקוחות לא ימצאו DC.",[["-Type","סוג הרשומה: A, SRV, MX, PTR ועוד"],["-Server","אופציונלי: איזה שרת DNS לשאול. שימושי להשוואה בין שרתים"],["nltest /dsgetdc:corp.local","בדיקה משלימה: איזה DC הלקוח בוחר בפועל"]]],
  ["ניקוי cache בשרת ובלקוח","Clear-DnsServerCache -Force\nClear-DnsClientCache","השורה הראשונה מנקה את ה-cache של שרת ה-DNS. השנייה מנקה את ה-cache של המחשב, כמו <code>ipconfig /flushdns</code>.",[["-Force","בלי בקשת אישור"],["Get-DnsClientCache","מציג מה שמור כרגע במחשב"]]],
  ["רישום מחדש של רשומות DC","ipconfig /registerdns\nRestart-Service Netlogon","מריצים על ה-DC. השורה הראשונה רושמת מחדש את רשומות A ו-PTR. השנייה גורמת ל-Netlogon לרשום מחדש את כל רשומות ה-SRV.",[["/registerdns","רישום מחדש של שם המחשב ב-DNS"],["Netlogon","השירות שרושם את רשומות ה-SRV. הרשימה המלאה נמצאת ב-C:\\Windows\\System32\\config\\netlogon.dns"]]]
 ],
 quiz:[
  ["איזו רשומה ממפה שם לכתובת IPv4?",["AAAA","A","PTR","MX"],1,"A ל-IPv4, AAAA ל-IPv6."],
  ["איזו רשומה מאפשרת ללקוח למצוא DC?",["MX","PTR","SRV","CNAME"],2,"Netlogon רושם רשומות SRV כמו <code>_ldap._tcp.dc._msdcs.corp.local</code>."],
  ["איזו רשומה משמשת לפתרון הפוך, מכתובת לשם?",["CNAME","PTR","NS","SOA"],1,"רשומות PTR נמצאות ב-Reverse Lookup Zone."],
  ["באיזה פורט עובד DNS?",["53","67","88","123"],0,"UDP 53 לשאילתות רגילות, TCP 53 לתשובות גדולות ולהעברת אזורים."],
  ["לקוח בדומיין מוגדר עם DNS 8.8.8.8. מה יקרה?",["הכל יעבוד מהר יותר","הוא לא ימצא את ה-DC","רק דואר ייפגע","שום דבר"],1,"DNS ציבורי לא מכיר את רשומות ה-SRV הפנימיות, ולכן הצטרפות ואימות ייכשלו."],

  ["מה היתרון המרכזי של AD-Integrated Zone?",["מהירות פתרון","שכפול דרך AD ו-Secure Dynamic Update","אין צורך ב-Forwarders","תמיכה ב-IPv6"],1,"האזור משוכפל עם AD ורק אובייקטים מאומתים יכולים לעדכן רשומות."],
  ["מה תפקיד Conditional Forwarder?",["מוחק רשומות ישנות","מפנה דומיין מסוים לשרתים ייעודיים","מצפין שאילתות","מחליף את Root Hints לגמרי"],1,"לדוגמה: כל שאילתה ל-partner.local תופנה לשרתי ה-DNS של השותף."],
  ["איזה סוג שאילתה שולח לקוח רגיל לשרת ה-DNS שלו?",["Iterative","Recursive","Zone Transfer","Reverse"],1,"הלקוח מבקש תשובה סופית; השרת עושה את העבודה האיטרטיבית."],
  ["מה קובע ה-TTL של רשומה?",["כמה זמן הרשומה קיימת באזור","כמה זמן מותר לשמור את התשובה ב-cache","כמה Hops מותר לשאילתה","זמן השכפול בין DC"],1,"TTL קובע כמה זמן שרתים ולקוחות יחזיקו את התשובה ב-cache לפני שישאלו שוב."],
  ["שינית כתובת של שרת והלקוח עדיין מגיע לכתובת הישנה. מה מנקה את ה-cache בלקוח?",["ipconfig /renew","ipconfig /flushdns","nbtstat -R","gpupdate /force"],1,"ipconfig /flushdns (או Clear-DnsClientCache) מנקה את ה-cache המקומי. אם גם השרת שמר את התשובה, צריך לנקות גם אותו."],

  ["Scavenging מופעל על האזור אבל רשומות ישנות לא נמחקות. מה חסר?",["Reverse Zone","הפעלת Scavenging גם ברמת השרת","Forwarder","רשומת SOA חדשה"],1,"Scavenging צריך להיות מופעל גם בהגדרות האזור (Aging) וגם בשרת אחד לפחות שמבצע את הניקוי."],
  ["מהי ההגדרה המומלצת ל-DNS בכרטיס הרשת של DC?",["8.8.8.8 ראשי","127.0.0.1 בלבד","DC אחר כראשי, 127.0.0.1 כמשני","שרת ה-DHCP"],2,"הצבעה ל-DC אחר קודם מונעת בעיות אתחול ובידוד. Loopback לבד עלול לגרום ל-DC להצביע רק על עצמו."],
  ["באיזה Replication Scope נשמר כברירת מחדל האזור _msdcs של ה-Forest?",["רק בשרת אחד","כל שרתי ה-DNS בדומיין","כל שרתי ה-DNS ב-Forest","Zone Transfer רגיל"],2,"_msdcs מכיל רשומות שכל ה-Forest צריך כדי למצוא DC ו-GC, ולכן הוא משוכפל לכל ה-Forest."],
  ["רשומות ה-SRV של DC נמחקו בטעות. מה הדרך המהירה לשחזר אותן?",["ליצור אותן ידנית אחת אחת","Restart-Service netlogon על ה-DC","ריבוט לכל הלקוחות","ipconfig /flushdns"],1,"שירות Netlogon רושם את רשומות ה-SRV מחדש בעליה. הקובץ netlogon.dns מכיל את הרשימה המלאה."],
  ["nslookup מציג ״DNS request timed out״ ו-״Server: UnKnown״ אבל בסוף עונה. מה הסיבה הסבירה?",["השרת לא עובד","חסרה רשומת PTR לכתובת שרת ה-DNS","חסם פורט 53","Forwarder שגוי"],1,"nslookup מנסה קודם לפתור את שם השרת דרך PTR. בלי Reverse Zone מתאים מתקבלת ההודעה הזו."]
 ]},
dhcp:{ label:"DHCP", title:"שרת DHCP", en:"DHCP Server · Scopes & Failover", cat:"core",
 lead:"DHCP מחלק כתובות IP והגדרות רשת (Gateway, DNS, Domain) ללקוחות באופן אוטומטי. בדומיין, שרת DHCP חייב לקבל הרשאה (Authorize) ב-AD.",
 facts:["UDP 67 שרת","UDP 68 לקוח","DORA","Option 003","Option 006","Option 015"],
 concepts:[
  ["Scope","Scope","<p>טווח כתובות שהשרת מחלק ברשת מסוימת, עם מסכה, תקופת חכירה (Lease) והגדרות. Scope אחד לכל Subnet.</p>"],
  ["Exclusions ו-Reservations","Exclusions / Reservations","<p><b>Exclusion</b>: כתובות בתוך הטווח שלא יחולקו (לשרתים עם IP סטטי). <b>Reservation</b>: כתובת קבועה ללקוח לפי MAC, למשל מדפסת.</p>"],
  ["Options חשובים","DHCP Options","<p><b>003</b> Router (Gateway), <b>006</b> DNS Servers, <b>015</b> DNS Domain Name, <b>042</b> NTP, <b>066/067</b> PXE Boot. אפשר להגדיר ברמת שרת, Scope או Reservation; הספציפי גובר.</p>"],
  ["Authorization ב-AD","Authorize","<p>שרת DHCP חבר דומיין לא יחלק כתובות עד שיאושר ב-AD. זו הגנה מפני שרת DHCP פיראטי שמחובר לרשת בטעות.</p>"],
  ["DHCP Relay","IP Helper","<p>הודעות DHCP הן Broadcast ולא עוברות נתב. ב-VLAN אחר מגדירים על הנתב/מתג <code>ip helper-address</code> שמעביר את הבקשה לשרת כ-Unicast.</p>"],
  ["Failover","DHCP Failover","<p>שני שרתים חולקים Scope. <b>Load Balance</b>: חלוקה 50/50 בין השרתים. <b>Hot Standby</b>: שרת אחד פעיל, השני גיבוי עם אחוז כתובות שמור. מחליף את שיטת 80/20 הישנה.</p>"],
  ["Dynamic DNS Updates","DDNS","<p>שרת DHCP יכול לרשום רשומות A ו-PTR עבור הלקוחות. מומלץ להגדיר חשבון ייעודי (DNS Credentials) כדי שלא יהיו בעיות בעלות על רשומות.</p>"]
 ],
 flow:{title:"תהליך DORA",steps:[
  ["Discover","הלקוח שולח Broadcast מ-0.0.0.0: ״יש פה שרת DHCP?״"],
  ["Offer","השרת מציע כתובת פנויה מה-Scope עם ה-Options."],
  ["Request","הלקוח מבקש רשמית את הכתובת שהוצעה (עדיין Broadcast, כדי ששרתים אחרים ידעו)."],
  ["Acknowledge","השרת מאשר והחכירה מתחילה. ב-50% מהזמן הלקוח ינסה לחדש."]
 ]},
 cmds:[
  ["התקנת תפקיד DHCP","Install-WindowsFeature DHCP -IncludeManagementTools\nAdd-DhcpServerSecurityGroup\nRestart-Service DHCPServer","מתקין את התפקיד ומשלים את ההגדרה שאחרי ההתקנה: יצירת הקבוצות המקומיות DHCP Administrators ו-DHCP Users.",[["Add-DhcpServerSecurityGroup","יוצר את קבוצות ההרשאה. זה מה שהאשף ב-Server Manager עושה"],["Restart-Service DHCPServer","נדרש כדי שהקבוצות ייכנסו לתוקף"]]],
  ["אישור השרת ב-AD","Add-DhcpServerInDC -DnsName dhcp01.corp.local -IPAddress 192.168.10.5","מאשר (Authorize) את השרת ב-AD. בלי זה שרת חבר דומיין לא יחלק כתובות. דורש הרשאות Enterprise Admins.",[["-DnsName","שם ה-FQDN של שרת ה-DHCP"],["Get-DhcpServerInDC","מציג את כל השרתים המאושרים בארגון"]]],
  ["יצירת Scope","Add-DhcpServerv4Scope -Name \"LAN-10\" -StartRange 192.168.10.100 -EndRange 192.168.10.200 -SubnetMask 255.255.255.0 -LeaseDuration 8.00:00:00","יוצר טווח של 101 כתובות. מזהה ה-Scope (192.168.10.0) נגזר מהטווח ומהמסכה.",[["-StartRange / -EndRange","הכתובת הראשונה והאחרונה לחלוקה"],["-LeaseDuration","ימים.שעות:דקות:שניות. כאן 8 ימים"],["-State","Active כברירת מחדל. InActive יוצר בלי להתחיל לחלק"]]],
  ["הגדרת Options ל-Scope","Set-DhcpServerv4OptionValue -ScopeId 192.168.10.0 -Router 192.168.10.1 -DnsServer 192.168.10.10, 192.168.10.11 -DnsDomain corp.local","קובע את ה-Gateway, שרתי ה-DNS ושם הדומיין שהלקוחות יקבלו.",[["-ScopeId","לאיזה Scope. בלי הפרמטר ההגדרה חלה ברמת השרת"],["-Router / -DnsServer / -DnsDomain","Options 003, 006 ו-015"],["-Force","הפקודה בודקת שכתובות ה-DNS עונות. <code>-Force</code> מדלג על הבדיקה"]]],
  ["הוספת Reservation","Add-DhcpServerv4Reservation -ScopeId 192.168.10.0 -IPAddress 192.168.10.150 -ClientId \"00-15-5D-01-02-03\" -Name \"Printer-2F\"","שומר כתובת קבועה למכשיר לפי כתובת ה-MAC שלו.",[["-ClientId","כתובת ה-MAC של המכשיר"],["-IPAddress","כתובת פנויה מתוך ה-Scope"],["Get-DhcpServerv4Lease","מציג חכירות קיימות. כך מוצאים את ה-MAC של מכשיר שכבר קיבל כתובת"]]],
  ["הקמת Failover","Add-DhcpServerv4Failover -Name \"DHCP-FO\" -PartnerServer dhcp02.corp.local -ScopeId 192.168.10.0 -LoadBalancePercent 50 -SharedSecret \"ChangeMe!\"","יוצר קשר Failover בין שני שרתים במצב Load Balance, ומעתיק את ה-Scope לשרת השני.",[["-LoadBalancePercent","מצב Load Balance, וכמה אחוז מהלקוחות השרת המקומי משרת"],["-ServerRole / -ReservePercent","במקום Load Balance: מצב Hot Standby"],["-SharedSecret","סיסמה משותפת לאימות בין השרתים"]]],
  ["ניצול Scopes","Get-DhcpServerv4ScopeStatistics | Select-Object ScopeId, Free, InUse, PercentageInUse","כמה כתובות פנויות ותפוסות יש בכל Scope.",[["PercentageInUse","אחוז הניצול. מעל 85% כדאי לטפל"],["Where-Object PercentageInUse -gt 85","מסנן רק Scopes בסיכון. מתאים להתראה מתוזמנת"]]],
  ["חידוש כתובת בלקוח","ipconfig /release\nipconfig /renew","<code>/release</code> מחזיר את הכתובת לשרת, ו-<code>/renew</code> מבקש כתובת מחדש עם כל ה-Options.",[["/release","לא להריץ דרך RDP: החיבור ינותק לפני שה-renew ירוץ"],["/renew","שולח בקשה לשרת. מתאים גם אחרי שינוי Options"]]]
 ],
 quiz:[
  ["מה הסדר הנכון של DHCP?",["Discover, Request, Offer, Ack","Discover, Offer, Request, Ack","Offer, Discover, Ack, Request","Request, Offer, Discover, Ack"],1,"DORA: Discover, Offer, Request, Acknowledge."],
  ["איזה Option מגדיר את שרתי ה-DNS ללקוח?",["003","006","015","066"],1,"003 הוא Gateway, 006 הוא DNS, 015 הוא שם הדומיין."],
  ["באיזה פורט מאזין שרת DHCP?",["UDP 53","UDP 67","UDP 68","TCP 445"],1,"השרת מאזין ב-UDP 67 והלקוח ב-UDP 68."],
  ["מה זה Lease?",["רשימת MAC חסומים","תקופת החכירה של כתובת ללקוח","טווח הכתובות כולו","שרת הגיבוי"],1,"הלקוח מקבל כתובת לזמן מוגבל וצריך לחדש אותה. ברירת המחדל ב-Windows היא 8 ימים."],
  ["מה ההבדל בין Exclusion ל-Reservation?",["אין הבדל","Exclusion חוסם כתובות, Reservation מקבע כתובת ל-MAC","Reservation חוסם כתובות","Exclusion רק ל-IPv6"],1,"Exclusion מוציא כתובות מהחלוקה; Reservation מבטיח כתובת קבועה ללקוח מסוים."],

  ["למה שרת DHCP צריך Authorization ב-AD?",["לרישוי","כדי למנוע שרתי DHCP פיראטיים","כדי לשכפל Scopes","כדי לעדכן DNS"],1,"שרת Windows חבר דומיין שלא אושר לא יחלק כתובות."],
  ["לקוחות ב-VLAN 20 לא מקבלים כתובת, ב-VLAN 10 כן. מה הסיבה הסבירה?",["Scope מלא ב-VLAN 10","חסר IP Helper על הנתב של VLAN 20","השרת לא מאושר ב-AD","Lease קצר מדי"],1,"Broadcast לא עובר נתב, ולכן נדרש DHCP Relay לכל VLAN מרוחק."],
  ["מתי לקוח מנסה לחדש את החכירה לראשונה?",["ב-25% מהזמן","ב-50% מהזמן","ב-87.5% מהזמן","רק כשהחכירה פגה"],1,"ב-50% (T1) הלקוח פונה לשרת שנתן את הכתובת. ב-87.5% (T2) הוא מנסה כל שרת ב-Broadcast."],
  ["איזה Option מגדיר את ה-Default Gateway?",["003","006","015","051"],0,"Option 003 Router. Option 051 הוא זמן ה-Lease."],
  ["מחשב קיבל כתובת 169.254.x.x. מה זה אומר?",["קיבל כתובת מ-Reservation","לא הצליח להגיע לשרת DHCP (APIPA)","מחובר ל-VPN","יש התנגשות DNS"],1,"APIPA היא כתובת שהלקוח מקצה לעצמו כשאין תשובה מ-DHCP. בודקים כבל, VLAN, Relay והאם ה-Scope מלא."],

  ["באיזה מצב Failover שרת אחד פעיל והשני ממתין עם אחוז כתובות שמור?",["Load Balance","Hot Standby","Split Scope","Cluster"],1,"Hot Standby מתאים לאתר מרוחק עם שרת גיבוי במרכז. Load Balance מחלק את העומס בין שניהם."],
  ["כמה שרתים יכולים להשתתף בקשר Failover אחד על Scope?",["2","3","4","ללא הגבלה"],0,"DHCP Failover עובד בזוגות. שרת אחד יכול להיות בכמה קשרים, אבל כל Scope משותף בין שני שרתים בלבד."],
  ["Option 006 מוגדר ברמת שרת, Scope ו-Reservation עם ערכים שונים. איזה ערך יקבל הלקוח?",["רמת שרת","רמת Scope","רמת Reservation","הראשון שהוגדר"],2,"ההגדרה הספציפית גוברת: Reservation, אחר כך Scope, ואז Server. Policies גוברות על כולן."],
  ["למה מגדירים חשבון ייעודי ב-DNS Dynamic Update Credentials של DHCP?",["כדי להאיץ חלוקה","כדי שהרשומות לא יהיו בבעלות חשבון מחשב של DC","כי זו דרישת רישוי","כדי להצפין את ה-Scope"],1,"כשה-DHCP רץ על DC בלי חשבון ייעודי, הרשומות שייכות לחשבון ה-DC, וזה גם סיכון אבטחה וגם בעיה בעדכון רשומות בעתיד."],
  ["Scope של Wi-Fi אורחים מתמלא כל יום. מה הפתרון הסביר?",["להאריך Lease לשבוע","לקצר Lease לשעות בודדות","לבטל את ה-Exclusions","להוסיף Option 006"],1,"מכשירי אורחים באים והולכים. Lease קצר מחזיר כתובות לטווח מהר."]
 ]},
});
