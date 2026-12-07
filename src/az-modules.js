/* az-modules.js: the five AZ-104 study modules (one per exam domain). Pure data: concepts,
   a step-by-step flow, commands with explanations (they run in the simulated Cloud Shell
   against the sandbox environment), exam pitfalls, and the troubleshooting labs that
   practise the domain. Skill lists follow the official study guide (skills measured as
   of April 17, 2026). */
(function (G) {
'use strict';
const AZ = G.AZ; if (!AZ) return;

AZ.MODULES = [
/* ================================================================ A ================================================================ */
{
  id: 'A', key: 'az-a', title: 'זהויות וממשל', en: 'Manage Azure identities and governance', weight: '20–25%',
  lead: 'מי נכנס, מה מותר לו לעשות, ואיפה. ההרשאה ב-Azure בנויה משלוש שכבות: זהות ב-Microsoft Entra ID, תפקיד (RBAC) בהיקף מסוים, וכללי ממשל (Policy ונעילות) שחלים גם על Owner.',
  skills: [
    ['Manage Microsoft Entra users and groups', 'משתמשים וקבוצות ב-Microsoft Entra', ['Create users and groups', 'Manage user and group properties', 'Manage licenses in Microsoft Entra ID', 'Manage external users', 'Configure self-service password reset (SSPR)']],
    ['Manage access to Azure resources', 'גישה למשאבי Azure', ['Manage built-in Azure roles', 'Assign roles at different scopes', 'Interpret access assignments']],
    ['Manage Azure subscriptions and governance', 'מינויים וממשל', ['Implement and manage Azure Policy', 'Configure resource locks', 'Apply and manage tags on resources', 'Manage resource groups', 'Manage subscriptions', 'Manage costs by using alerts, budgets, and Azure Advisor recommendations', 'Configure management groups']],
  ],
  concepts: [
    ['Tenant, מינוי וההיררכיה', 'Tenant · Management groups · Subscriptions', '<p><b>Tenant</b> הוא מופע של Microsoft Entra ID: הספרייה של המשתמשים, הקבוצות וה-Service Principals. <b>מינוי</b> (Subscription) הוא גבול חיוב וניהול, ותמיד סומך על tenant אחד בלבד.</p><p>ההיררכיה: <code>Management group</code> ← <code>Subscription</code> ← <code>Resource group</code> ← <code>Resource</code>. אפשר לבנות עד שש רמות של Management groups מתחת ל-Root, ולכל מינוי יש הורה אחד. הקצאות RBAC ו-Policy שמוגדרות ברמה גבוהה עוברות בירושה לכל מה שמתחתיה.</p><p>שימו לב להבדל: <b>תפקידי Entra</b> (Global Administrator, User Administrator) מנהלים את הספרייה. <b>תפקידי Azure RBAC</b> (Owner, Contributor) מנהלים משאבים. Global Administrator לא מקבל גישה למשאבים, אלא אם הפעיל <i>Access management for Azure resources</i> (elevate access), שנותן לו User Access Administrator ב-Root.</p>'],
    ['משתמשים, קבוצות ואורחים', 'Users · Groups · B2B · Licenses', '<p>משתמש הוא <b>Member</b> או <b>Guest</b>. אורחים (B2B collaboration) מוזמנים לפי כתובת מייל ונכנסים עם הזהות שלהם בארגון שלהם. מי רשאי להזמין נקבע ב-<i>External collaboration settings</i>.</p><p>סוגי קבוצות: <b>Security</b> (הרשאות) ו-<b>Microsoft 365</b> (שיתוף פעולה). סוגי חברות: <b>Assigned</b>, <b>Dynamic User</b>, <b>Dynamic Device</b>. קבוצה דינמית נבנית לפי כלל, למשל <code>(user.department -eq "Finance")</code>, ודורשת Entra ID P1.</p><p>רישוי: אפשר להקצות רישיונות למשתמש או לקבוצה (group-based licensing, דורש P1 או חבילה שכוללת אותו). למשתמש חייב להיות <b>Usage location</b> לפני שמקצים לו רישיון.</p>'],
    ['SSPR: איפוס סיסמה עצמי', 'Self-service password reset', '<p>מפעילים SSPR לכולם (All), לקבוצה נבחרת (Selected) או לאף אחד. קובעים כמה שיטות אימות נדרשות (1 או 2) ואילו שיטות מותרות: התראה באפליקציה, קוד באפליקציה, מייל, טלפון נייד, טלפון במשרד, שאלות אבטחה.</p><p>למנהלים יש תמיד מדיניות נפרדת וקשוחה יותר (שתי שיטות), ושאלות אבטחה לא זמינות להם. כדי שמשתמשים מסונכרנים מ-AD מקומי יוכלו לאפס, צריך <b>password writeback</b> דרך Entra Connect או Cloud Sync. SSPR ו-writeback דורשים רישוי מתאים (Entra ID P1 או חבילת Microsoft 365 שכוללת אותו).</p>'],
    ['RBAC: תפקיד, היקף, הקצאה', 'Role assignment = principal + role + scope', '<p>הקצאת תפקיד מחברת <b>זהות</b> (משתמש, קבוצה, Service Principal או Managed Identity), <b>תפקיד</b> (אוסף פעולות) ו<b>היקף</b> (Management group, מינוי, קבוצת משאבים או משאב). הקצאה עוברת בירושה לכל מה שמתחת להיקף.</p><p>ההרשאות הן <b>איחוד</b> של כל ההקצאות: Reader ב-RG ו-Contributor במשאב אחד בתוכו נותנים Contributor על אותו משאב. מה שגובר על הרשאה הוא רק <b>Deny assignment</b>, שנוצר על ידי Azure עצמו (Managed Applications, Deployment Stacks) ולא ידנית.</p><p>תפקידים מרכזיים: <code>Owner</code> (הכל, כולל ניהול הרשאות), <code>Contributor</code> (הכל חוץ מניהול הרשאות), <code>Reader</code>, <code>User Access Administrator</code> (רק ניהול הרשאות). תפקידים ייעודיים כמו <code>Virtual Machine Contributor</code> מנהלים מכונות, אבל לא את ה-VNet או את חשבון האחסון שהן מחוברות אליהם.</p>'],
    ['Actions מול DataActions ותפקידים מותאמים', 'Control plane · Data plane · Custom roles', '<p><b>Actions</b> הן פעולות ניהול (control plane) דרך ARM, למשל <code>Microsoft.Storage/storageAccounts/write</code>. <b>DataActions</b> הן פעולות על הנתונים עצמם (data plane), למשל קריאת blob. לכן Owner על חשבון אחסון לא קורא blobs עם Entra ID, אלא אם יש לו גם <code>Storage Blob Data Reader</code> או תפקיד data אחר.</p><p>תפקיד מותאם אישית (custom role) מוגדר ב-JSON: <code>Actions</code>, <code>NotActions</code>, <code>DataActions</code>, <code>NotDataActions</code> ו-<code>AssignableScopes</code>. <b>NotActions הוא לא Deny</b>: הוא רק מוריד פעולות מאותו תפקיד, ותפקיד אחר יכול להחזיר אותן. אפשר עד 5,000 תפקידים מותאמים ב-tenant.</p>'],
    ['Azure Policy', 'Definition · Initiative · Assignment · Effect', '<p>RBAC קובע <b>מי</b> יכול לבצע פעולה. Policy קובע <b>איך</b> משאב יכול להיראות: אזור, גודל, תגיות, הגדרות אבטחה. Policy חל גם על Owner.</p><p>Effects נפוצים: <code>Deny</code> (חוסם יצירה או עדכון), <code>Audit</code> (מסמן אי-תאימות), <code>Append</code> ו-<code>Modify</code> (משנים את הבקשה, למשל מוסיפים תגית), <code>DeployIfNotExists</code> ו-<code>AuditIfNotExists</code>, <code>Disabled</code>. Initiative הוא אוסף של הגדרות.</p><p>Policy נבדק ביצירה ובעדכון, וסריקת תאימות רצה גם כל 24 שעות. משאבים קיימים שלא תואמים לא נמחקים: הם מסומנים, ועדכון שלהם ייחסם אם יישאר לא תואם. כדי לתקן קיימים עם Modify או DeployIfNotExists מריצים <b>Remediation task</b>, וזה דורש Managed Identity בהקצאה. חריגה ממוקדת עושים עם <b>Exemption</b> (Waiver או Mitigated, אפשר עם תאריך תפוגה), ולא במחיקת ההקצאה.</p>'],
    ['נעילות משאבים', 'Resource locks: CanNotDelete · ReadOnly', '<p>שתי רמות: <code>CanNotDelete</code> (בפורטל: Delete) ו-<code>ReadOnly</code>. נעילה חלה על כולם, כולל Owner, ועוברת בירושה למשאבים שמתחת להיקף. כדי להסיר נעילה צריך <code>Microsoft.Authorization/locks/delete</code>, כלומר Owner או User Access Administrator.</p><p>נעילות חלות רק על פעולות ניהול (control plane). <code>CanNotDelete</code> על חשבון אחסון לא מונע מחיקת blob. <code>ReadOnly</code> חוסם גם פעולות POST כמו <code>listKeys</code>, ולכן גם הפורטל לא יציג נתונים שנקראים עם מפתח, וגם Start או Restart של VM ייחסמו.</p>'],
    ['תגיות, עלויות ו-Advisor', 'Tags · Budgets · Azure Advisor', '<p>תגית היא זוג שם וערך על משאב, קבוצת משאבים או מינוי, עד 50 תגיות לכל אחד. <b>תגיות לא עוברות בירושה</b> מקבוצת המשאבים למשאבים. כדי לרשת משתמשים ב-Policy כמו <i>Inherit a tag from the resource group if missing</i> (Modify).</p><p>ב-Cost Management מגדירים <b>Budget</b> עם ספי התראה (על הוצאה בפועל או על תחזית). תקציב לא עוצר משאבים: הוא שולח התראה, ואפשר לחבר Action group שמפעיל אוטומציה. <b>Azure Advisor</b> נותן המלצות בחמש קטגוריות: Cost, Security, Reliability, Operational excellence, Performance. למשל, להקטין או לכבות VM שכמעט לא בשימוש.</p>'],
    ['קבוצות משאבים והעברות', 'Resource groups · Move', '<p>כל משאב שייך לקבוצת משאבים אחת בדיוק. המיקום של הקבוצה קובע רק איפה נשמרים הנתונים שלה (metadata), ומשאבים בתוכה יכולים להיות באזורים אחרים. מחיקת קבוצה מוחקת את כל מה שבתוכה.</p><p>בהעברת משאבים בין קבוצות או מינויים, קבוצות המקור והיעד נעולות לכתיבה ולמחיקה עד שההעברה מסתיימת, וה-Resource ID של המשאב משתנה. לא כל סוגי המשאבים תומכים בהעברה, ונעילה על המשאב או על הקבוצה תחסום אותה.</p>'],
  ],
  flow: { title: 'איך Azure מחליט אם בקשה עוברת', steps: [
    ['אימות', 'Microsoft Entra ID מאמת את הזהות (משתמש, Service Principal או Managed Identity) ומנפיק אסימון.'],
    ['Azure Resource Manager', 'כל פעולת ניהול, מהפורטל, מ-CLI, מ-PowerShell או מ-Bicep, מגיעה ל-ARM (<code>management.azure.com</code>).'],
    ['RBAC', 'ARM אוסף את כל הקצאות התפקיד של הזהות, ישירות ודרך קבוצות, בהיקף המשאב ומעליו. אם אף אחת לא כוללת את הפעולה, הבקשה נכשלת עם <code>AuthorizationFailed</code> (403).'],
    ['Deny assignments', 'הקצאת דחייה שחלה על הפעולה גוברת על כל הרשאה. אותן יוצר רק Azure עצמו, למשל Managed Applications.'],
    ['נעילות ו-Policy', 'בכתיבה או מחיקה ARM בודק נעילות על המשאב ועל ההורים שלו (<code>ScopeLocked</code>, 409). ביצירה או עדכון Azure Policy בודק את תכונות המשאב: Deny מחזיר <code>RequestDisallowedByPolicy</code>, ו-Modify או Append משנים את הבקשה.'],
    ['ספק המשאב', 'רק אחרי כל הבדיקות הבקשה מגיעה לספק המשאב (למשל <code>Microsoft.Compute</code>), שבודק פרמטרים ומכסות ומבצע.'],
  ] },
  cmds: [
    ['כל ההרשאות של משתמש, כולל ירושה וקבוצות', 'az role assignment list --assignee dana@contosolab.onmicrosoft.com --all --include-inherited --include-groups -o table', 'הפקודה הראשונה כשמשתמש מקבל <code>AuthorizationFailed</code>. בלי <code>--all</code> רואים רק הקצאות ברמת המינוי, ובלי <code>--include-groups</code> לא רואים הרשאות שהגיעו דרך קבוצה.', [['--all', 'בכל ההיקפים במינוי, כולל קבוצות משאבים ומשאבים'], ['--include-inherited', 'כולל הקצאות בהיקפים שמעל'], ['--include-groups', 'כולל הקצאות לקבוצות שהמשתמש חבר בהן']]],
    ['אותו דבר ב-PowerShell', 'Get-AzRoleAssignment -SignInName dana@contosolab.onmicrosoft.com -ExpandPrincipalGroups | Format-Table DisplayName, RoleDefinitionName, Scope', '<code>-ExpandPrincipalGroups</code> מחזיר גם הקצאות שהגיעו דרך קבוצות.', [['-SignInName', 'ה-UPN של המשתמש'], ['-ExpandPrincipalGroups', 'כולל הקצאות לקבוצות של המשתמש']]],
    ['מה תפקיד מאפשר בפועל', 'az role definition list --name "Virtual Machine Contributor" --query "[0].permissions[0].actions" -o json', 'קוראים את רשימת ה-Actions לפני שמקצים תפקיד. כאן רואים ש-Virtual Machine Contributor לא כולל כתיבה ל-VNet או ל-NSG.', [['--name', 'שם התפקיד'], ['--query', 'JMESPath: מוציא רק את רשימת הפעולות']]],
    ['הקצאת תפקיד בהיקף קבוצת משאבים', 'az role assignment create --assignee yossi@contosolab.onmicrosoft.com --role "Virtual Machine Contributor" --resource-group RG-APP', 'מקצים בהיקף המצומצם ביותר שמספיק (least privilege). בלי <code>--scope</code> או <code>--resource-group</code>, ההקצאה נוצרת ברמת המינוי.', [['--assignee', 'UPN, object ID או appId'], ['--role', 'שם התפקיד או ה-ID שלו'], ['--resource-group', 'היקף ההקצאה']]],
    ['נעילות קיימות', 'az lock list -o table', 'מציג נעילות בכל המינוי. נעילה על קבוצת משאבים חלה על כל המשאבים בתוכה.', []],
    ['נעילת מחיקה על קבוצת משאבים', 'az lock create --name lock-net-nodelete --lock-type CanNotDelete --resource-group RG-NETWORK --notes "Shared network. CHG-2290"', 'מומלץ לכתוב בהערה למה הנעילה קיימת ומי אישר. כך מי שייתקל בה בעתיד יידע עם מי לדבר.', [['--lock-type', 'CanNotDelete או ReadOnly'], ['--notes', 'הסבר שיופיע לכל מי שייחסם']]],
    ['הקצאות Policy שחלות על קבוצת משאבים', 'az policy assignment list -g RG-APP --disable-scope-strict-match --query "[].{name:displayName, scope:scope, mode:enforcementMode}" -o table', 'עם <code>--disable-scope-strict-match</code> רואים גם הקצאות שנורשו מהמינוי ומ-Management groups.', [['--disable-scope-strict-match', 'כולל הקצאות בהיקפים שמעל']]],
    ['הוספת תגית בלי למחוק קיימות', '$vm = az vm show -g RG-APP -n vm-web01 --query id -o tsv\naz tag update --resource-id $vm --operation Merge --tags Owner=dana Env=prod', '<code>Merge</code> מוסיף או מעדכן, <code>Replace</code> מחליף את כל התגיות, <code>Delete</code> מסיר. ב-RG-APP יש Policy שדורש את התגית CostCenter: נסו <code>--operation Replace --tags Owner=dana</code> וראו שהבקשה נחסמת.', [['--operation', 'Merge, Replace או Delete'], ['--tags', 'זוגות NAME=VALUE']]],
    ['תגיות ב-PowerShell', 'Update-AzTag -ResourceId (Get-AzResourceGroup -Name RG-MON).ResourceId -Tag @{Owner="avi"; CostCenter="IT-1001"} -Operation Merge', 'אותה התנהגות כמו ב-CLI. שימו לב ש-<code>Set-AzResourceGroup -Tag</code> מחליף את כל התגיות.', [['-Operation', 'Merge, Replace או Delete']]],
    ['מי עשה מה', 'az monitor activity-log list -g RG-APP --offset 2d --query "[].{time:eventTimestamp, op:operationName.localizedValue, caller:caller, status:status.value}" -o table', 'ה-Activity Log שומר 90 יום של פעולות ניהול: מי, מה, מתי, והאם הצליח. כשמשהו השתנה בלי הסבר, מתחילים כאן.', [['--offset', 'טווח זמן אחורה, למשל 2d או 6h']]],
    ['משתמשים וחברות בקבוצות', 'az ad group member list --group grp-app-devops --query "[].{name:displayName, upn:userPrincipalName}" -o table', 'כשהרשאה ניתנה לקבוצה, בודקים שהמשתמש באמת חבר בה.', []],
    ['יצירת משתמש ב-Entra ID', 'az ad user create --display-name "Lior Katz" --user-principal-name lior@contosolab.onmicrosoft.com --password "<initial-password>" --force-change-password-next-sign-in true', 'יצירת משתמשים לא מדומה כאן. בסביבה אמיתית לא כותבים סיסמה בסקריפט: משתמשים ב-Temporary Access Pass או בסיסמה ראשונית שמשנים בכניסה הראשונה.', []],
  ],
  tips: [
    '<b>NotActions הוא לא Deny.</b> תפקיד אחר יכול להחזיר את הפעולה.',
    'הרשאות מתחברות (איחוד). Reader ו-Contributor על אותו היקף שווים ל-Contributor.',
    'Owner לא עוקף נעילה או Policy. קודם מסירים את הנעילה (או יוצרים Exemption), ואחר כך מבצעים.',
    '<b>תגיות לא עוברות בירושה.</b> לירושה משתמשים ב-Policy עם Modify.',
    'Budget שולח התראה ולא עוצר משאבים.',
    'בלי Usage location לא אפשר להקצות רישיון.',
    'קבוצות דינמיות דורשות Entra ID P1.',
  ],
  labs: ['A1', 'A2', 'A3', 'A4'],
},
/* ================================================================ B ================================================================ */
{
  id: 'B', key: 'az-b', title: 'אחסון', en: 'Implement and manage storage', weight: '15–20%',
  lead: 'חשבון אחסון הוא שער ציבורי לנתונים. כדי שבקשה תעבור היא צריכה לעבור שלושה מחסומים: רשת (חומת אש ו-Private Endpoint), אימות (מפתח, SAS או Entra ID), והרשאה לנתונים עצמם.',
  skills: [
    ['Configure access to storage', 'גישה לאחסון', ['Configure Azure Storage firewalls and virtual networks', 'Create and use shared access signature (SAS) tokens', 'Configure stored access policies', 'Manage access keys', 'Configure identity-based access for Azure Files']],
    ['Configure and manage storage accounts', 'חשבונות אחסון', ['Create and configure storage accounts', 'Configure Azure Storage redundancy', 'Configure object replication', 'Configure storage account encryption', 'Manage data by using Azure Storage Explorer and AzCopy']],
    ['Configure Azure Files and Azure Blob Storage', 'Azure Files ו-Blob', ['Create and configure a file share in Azure Files', 'Create and configure a container in Azure Blob Storage', 'Configure storage tiers', 'Configure soft delete for blobs and containers', 'Configure snapshots and soft delete for Azure Files', 'Configure blob lifecycle management', 'Configure blob versioning']],
  ],
  concepts: [
    ['חשבון אחסון', 'Storage account: kind · performance', '<p>ברירת המחדל היא <b>StorageV2</b> (general purpose v2) בביצועי Standard. ל-Premium יש סוגים ייעודיים: <code>BlockBlobStorage</code>, <code>FileStorage</code> ו-page blobs. את רמת הביצועים (Standard או Premium) קובעים ביצירה ולא משנים אחר כך.</p><p>השם הוא 3–24 אותיות קטנות וספרות, ייחודי בכל Azure, והוא חלק מכתובות השירותים: <code>https://&lt;name&gt;.blob.core.windows.net</code>, <code>.file.</code>, <code>.queue.</code>, <code>.table.</code>.</p>'],
    ['יתירות', 'LRS · ZRS · GRS · GZRS · RA-', '<p><b>LRS</b>: שלושה עותקים במרכז נתונים אחד. <b>ZRS</b>: שלושה עותקים בשלושה Availability zones באזור. <b>GRS</b>: LRS, ועוד העתקה אסינכרונית לאזור המשויך (paired region). <b>GZRS</b>: ZRS ועוד העתקה לאזור המשויך. הקידומת <b>RA-</b> מאפשרת קריאה מהעותק המשני, בכתובת <code>&lt;name&gt;-secondary</code>.</p><p>הוספה או הסרה של geo (למשל LRS ל-GRS) היא עדכון רגיל. הוספה או הסרה של zone (למשל LRS ל-ZRS) דורשת <b>conversion</b>, שמתחיל בדרך כלל תוך 72 שעות. Premium block blob תומך רק ב-LRS ו-ZRS. אחרי failover של חשבון GRS, החשבון באזור החדש הוא LRS.</p>'],
    ['מפתחות, SAS ו-Entra ID', 'Shared Key · SAS · Stored access policy', '<p>לכל חשבון שני <b>מפתחות גישה</b> עם גישה מלאה. מחליפים אותם לסירוגין: עוברים להשתמש ב-key2, מחדשים את key1, וחוזר חלילה.</p><p><b>SAS</b> הוא אסימון עם הרשאות, משאב ותוקף. <i>Account SAS</i> ו-<i>Service SAS</i> נחתמים במפתח, ולכן מבטלים אותם רק בהחלפת המפתח שחתם עליהם. <i>User delegation SAS</i> נחתם עם זהות Entra, עובד רק ל-Blob, ותקף עד 7 ימים. <b>Stored access policy</b> על מיכל (עד 5 לכל מיכל) מאפשרת לבטל או לקצר Service SAS שמבוסס עליה, בלי להחליף מפתח.</p><p>המומלץ הוא Entra ID עם תפקידי data (<code>Storage Blob Data Reader</code>, <code>Contributor</code>, <code>Owner</code>), ולכבות את <i>Allow storage account key access</i>.</p>'],
    ['חומת אש ורשתות', 'Firewall · Service endpoints · Private endpoints', '<p>שלוש אפשרויות ל-<i>Public network access</i>: פתוח לכולם, פתוח רק לרשתות ולכתובות שנבחרו, או סגור. כללי IP מקבלים רק כתובות ציבוריות. רשתות פרטיות מגיעות דרך <b>Service endpoint</b> של subnet או דרך <b>Private endpoint</b>.</p><p><b>Service endpoint</b> מפעילים על subnet. התעבורה ממשיכה לכתובת הציבורית של החשבון דרך רשת Azure, עם הכתובת הפרטית של ה-VM כמקור, ובחשבון מוסיפים כלל VNet. <b>Private endpoint</b> הוא כרטיס רשת עם כתובת פרטית ב-VNet שלכם. הוא נגיש גם מרשתות מקושרות וממשרדים דרך VPN, אבל דורש DNS: אזור <code>privatelink.blob.core.windows.net</code> שמקושר לרשת. החריג <i>Allow trusted Microsoft services</i> מתיר לשירותים כמו Azure Backup לעבור את חומת האש.</p>'],
    ['Azure Files', 'SMB · NFS · Identity-based access · File Sync', '<p>Azure Files נותן share ב-SMB (פורט 445, שספקי אינטרנט רבים חוסמים) או ב-NFS. גישה מבוססת זהות ב-SMB אפשרית עם AD DS, עם Microsoft Entra Domain Services או עם Microsoft Entra Kerberos למשתמשים היברידיים.</p><p>ההרשאה בשתי שכבות: <b>ברמת ה-share</b> עם תפקידי RBAC (<code>Storage File Data SMB Share Reader/Contributor/Elevated Contributor</code>), ו<b>ברמת התיקיות והקבצים</b> עם הרשאות NTFS. להגנה: <b>share snapshots</b> (עד 200 ל-share) ו-<b>soft delete</b> ל-shares. <b>Azure File Sync</b> מסנכרן share לשרתי Windows Server מקומיים, עם cloud tiering.</p>'],
    ['שכבות ומחזור חיים', 'Hot · Cool · Cold · Archive · Lifecycle', '<p><b>Hot</b> לנתונים פעילים. <b>Cool</b> (מינימום 30 יום), <b>Cold</b> (90 יום) ו-<b>Archive</b> (180 יום) זולים יותר לאחסון ויקרים יותר לגישה, ומחיקה מוקדמת מחויבת. Archive קיים רק ברמת blob והוא offline: צריך <b>rehydrate</b>, ב-Standard עד 15 שעות או ב-High priority בדרך כלל פחות משעה לקבצים מתחת ל-10GB.</p><p><b>Lifecycle management</b> מגדיר כללים שמעבירים שכבה או מוחקים לפי ימים מהשינוי האחרון, מהיצירה או מהגישה האחרונה (זה דורש להפעיל last access time tracking), עם סינון לפי prefix או blob index tags. הכללים רצים פעם ביום, ושינוי יכול לקחת עד 24 שעות עד שמתחיל לפעול.</p>'],
    ['הגנה על נתונים', 'Soft delete · Versioning · Object replication', '<p><b>Soft delete</b> ל-blobs ולמיכלים שומר נתונים שנמחקו 1–365 יום. <b>Versioning</b> שומר גרסה קודמת בכל כתיבה. <b>Point-in-time restore</b> דורש versioning, change feed ו-soft delete.</p><p><b>Object replication</b> מעתיק block blobs באופן אסינכרוני בין חשבונות, ודורש versioning בשני הצדדים ו-change feed במקור. <b>Immutable storage</b> (WORM) נותן retention לפי זמן או legal hold, כך שאי אפשר לשנות או למחוק.</p>'],
    ['הצפנה', 'SSE · Customer-managed keys', '<p>כל הנתונים מוצפנים תמיד (SSE), כברירת מחדל במפתחות של Microsoft. אפשר לעבור ל-<b>customer-managed keys</b> ב-Key Vault או ב-Managed HSM (הכספת חייבת soft delete ו-purge protection). <b>Infrastructure encryption</b> (הצפנה כפולה) מפעילים רק ביצירת החשבון. <b>Encryption scopes</b> מאפשרים מפתחות שונים למיכלים שונים.</p>'],
    ['העברת נתונים', 'AzCopy · Storage Explorer', '<p><b>AzCopy</b> הוא כלי שורת פקודה להעתקה, עם SAS או עם <code>azcopy login</code> (Entra ID). הוא תומך בהעתקה ישירה בין חשבונות בצד השרת ובסנכרון (<code>azcopy sync</code>). <b>Storage Explorer</b> הוא אפליקציה גרפית לאותן פעולות. להעברות גדולות מאוד בלי רשת יש Data Box ו-Import/Export.</p>'],
  ],
  flow: { title: 'מה קורה כשבקשה מגיעה ל-Blob', steps: [
    ['DNS', 'שם החשבון נפתר לכתובת. עם Private Endpoint, ה-CNAME עובר דרך <code>privatelink.blob.core.windows.net</code>, וברשת שמקושרת לאזור הפרטי מתקבלת כתובת פרטית.'],
    ['רשת', 'חומת האש של החשבון בודקת מאיפה הבקשה הגיעה: כתובת IP ציבורית מורשית, subnet עם Service endpoint, Private endpoint או שירות מהימן. אם לא: <code>403 AuthorizationFailure</code>.'],
    ['אימות', 'Shared Key, SAS או אסימון Entra. חתימה לא תקינה או SAS שפג תוקפו מחזירים <code>403 AuthenticationFailed</code>.'],
    ['הרשאה', 'לאסימון Entra נבדקות ה-DataActions בהקצאות התפקיד בהיקף החשבון או המיכל. חסר תפקיד data: <code>403 AuthorizationPermissionMismatch</code>. ב-SAS נבדקות ההרשאות (sp) והמשאב (sr) שבחתימה.'],
    ['ביצוע ורישום', 'הפעולה מתבצעת. אם הוגדר Diagnostic setting על <code>blobServices/default</code>, היא נרשמת בטבלה <code>StorageBlobLogs</code> ב-Log Analytics, כולל סוג האימות וכתובת המקור.'],
  ] },
  cmds: [
    ['תמונת מצב של חשבון', 'az storage account show -g RG-DATA -n stcontosodata --query "{kind:kind, sku:sku.name, tier:accessTier, publicAccess:publicNetworkAccess, defaultAction:networkRuleSet.defaultAction, keyAccess:allowSharedKeyAccess}"', 'בשורה אחת: סוג, יתירות, שכבה, והאם הרשת והמפתחות פתוחים.', [['--query', 'JMESPath: בוחר ומשנה שמות לשדות']]],
    ['כללי הרשת של החשבון', 'az storage account network-rule list -g RG-DATA --account-name stcontosodata', 'רשימת ה-IP וה-subnets המורשים. כאן מגלים שכתובת המשרד השתנתה, או ש-subnet חסר.', []],
    ['הוספת כתובת ציבורית מורשית', 'az storage account network-rule add -g RG-DATA --account-name stcontosodata --ip-address 198.51.100.77', 'מוסיפים כתובת אחת או טווח קטן. לא מוסיפים טווחים פרטיים (10.x) ולא מעבירים את ברירת המחדל ל-Allow.', [['--ip-address', 'כתובת או CIDR ציבוריים']]],
    ['רשימת מיכלים עם זהות Entra', 'az storage container list --account-name stcontosodata --auth-mode login -o table', 'מ-Cloud Shell הבקשה תיחסם: הכתובת של Cloud Shell לא מורשית בחומת האש. זו בדיוק ההתנהגות שרוצים לראות.', [['--auth-mode login', 'אימות עם הזהות המחוברת במקום מפתח']]],
    ['SAS מבוסס זהות למיכל', 'az storage container generate-sas --account-name stcontosodata --name reports --permissions rl --expiry 2026-11-01T00:00Z --auth-mode login --as-user -o tsv', 'User delegation SAS: נחתם עם Entra ID, מוגבל ל-7 ימים, ולא תלוי במפתחות החשבון. זו האפשרות המומלצת כשחייבים SAS.', [['--permissions', 'r=read, l=list, w=write, d=delete'], ['--as-user', 'חתימה עם זהות במקום מפתח'], ['--expiry', 'תאריך תפוגה ב-UTC']]],
    ['מפתחות החשבון', 'az storage account keys list -g RG-DATA -n stcontosodata -o table', 'listKeys היא פעולת POST. נעילת CanNotDelete לא חוסמת אותה, ונעילת ReadOnly כן.', []],
    ['החלפת מפתח', 'az storage account keys renew -g RG-DATA -n stcontosodata --key key2', 'החלפת מפתח מבטלת מיד כל SAS שנחתם בו. מעבירים קודם את היישומים למפתח השני.', [['--key', 'key1 או key2']]],
    ['הוספת geo-redundancy', 'az storage account update -g RG-DATA -n stcontosodata --sku Standard_RAGRS --query sku', 'מ-LRS ל-GRS או RA-GRS זה עדכון רגיל. נסו גם <code>--sku Standard_ZRS</code> וראו שמעבר שמוסיף zone דורש conversion.', [['--sku', 'Standard_LRS, Standard_GRS, Standard_RAGRS, Standard_ZRS, Standard_GZRS, Standard_RAGZRS']]],
    ['המרה שמוסיפה zone', 'az storage account migration start --account-name stcontosodata -g RG-DATA --sku Standard_ZRS --no-wait; az storage account migration show --account-name stcontosodata -g RG-DATA -o table', 'מעבר מ-LRS ל-ZRS הוא conversion: הבקשה נכנסת למצב SubmittedForConversion ו-Azure מתחיל אותה בדרך כלל תוך 72 שעות. שימו לב: בפקודות migration שם החשבון הוא <code>--account-name</code>, ו-<code>-n</code> הוא שם ההמרה (תמיד default).', [['--account-name', 'שם חשבון האחסון'], ['--sku', 'ה-SKU היעד, למשל Standard_ZRS או Standard_GZRS'], ['--no-wait', 'לא להמתין לסיום פעולה ארוכה']]],
    ['חשבונות ב-PowerShell', 'Get-AzStorageAccount -ResourceGroupName RG-DATA | Select-Object StorageAccountName, Kind, AccessTier, @{n="Sku";e={$_.Sku.Name}}', 'אותו מידע כאובייקטים. calculated property מוציא את שם ה-SKU מתוך האובייקט המקונן.', []],
    ['כללי רשת ב-PowerShell', 'Get-AzStorageAccountNetworkRuleSet -ResourceGroupName RG-DATA -Name stcontosodata', 'DefaultAction, Bypass, IpRules ו-VirtualNetworkRules באובייקט אחד.', []],
    ['קונטקסט עם הזהות המחוברת', '$ctx = New-AzStorageContext -StorageAccountName stcontosodata -UseConnectedAccount\nGet-AzStorageContainer -Context $ctx', '<code>-UseConnectedAccount</code> משתמש ב-Entra ID ודורש תפקיד data. גם כאן חומת האש תחסום את Cloud Shell.', []],
    ['כלל מחזור חיים', 'az storage account management-policy create -g RG-DATA --account-name stcontosodata --policy @policy.json', 'לא מדומה כאן. הקובץ מגדיר rules עם filters (prefixMatch) ו-actions כמו <code>tierToCool</code> ו-<code>delete</code> לפי <code>daysAfterModificationGreaterThan</code>.', []],
    ['העתקה עם AzCopy', 'azcopy copy "https://stcontosodata.blob.core.windows.net/reports?<SAS>" "./reports" --recursive', 'לא מדומה כאן. עם <code>azcopy login</code> אפשר להשתמש ב-Entra ID במקום SAS.', []],
  ],
  tips: [
    'Owner על החשבון לא מספיק כדי לקרוא blobs עם Entra ID. צריך תפקיד data.',
    'כללי IP בחומת האש מקבלים רק כתובות ציבוריות.',
    'Service endpoint לא עובד ממשרד מקומי. Private endpoint כן, אם DNS מוגדר נכון.',
    'Archive הוא offline וקיים רק ברמת blob. קודם rehydrate, ואחר כך קריאה.',
    'Service SAS שנחתם במפתח מבוטל רק בהחלפת המפתח, או דרך stored access policy.',
    'מעבר שמוסיף או מסיר zone (ZRS/GZRS) הוא conversion ולא עדכון רגיל.',
  ],
  labs: ['B1', 'B2', 'B3', 'B4'],
},
/* ================================================================ C ================================================================ */
{
  id: 'C', key: 'az-c', title: 'משאבי מחשוב', en: 'Deploy and manage Azure compute resources', weight: '20–25%',
  lead: 'מכונות וירטואליות, קונטיינרים ו-App Service, והאוטומציה שפורסת אותם. בבחינה ובשטח רוב התקלות מגיעות משלושה מקומות: מכסות וגדלים, הסוכן שבתוך המכונה, והגדרות שהיישום תלוי בהן.',
  skills: [
    ['Automate deployment of resources by using ARM templates or Bicep files', 'אוטומציה עם ARM ו-Bicep', ['Interpret an Azure Resource Manager template or a Bicep file', 'Modify an existing Azure Resource Manager template', 'Modify an existing Bicep file', 'Deploy resources by using an Azure Resource Manager template or a Bicep file', 'Export a deployment as an Azure Resource Manager template or convert an Azure Resource Manager template to a Bicep file']],
    ['Create and configure virtual machines', 'מכונות וירטואליות', ['Create a virtual machine', 'Configure encryption at host for Azure virtual machines', 'Move a virtual machine to another resource group, subscription, or region', 'Manage virtual machine sizes', 'Manage virtual machine disks', 'Deploy virtual machines to availability zones and availability sets', 'Deploy and configure an Azure Virtual Machine Scale Sets']],
    ['Provision and manage containers in the Azure portal', 'קונטיינרים', ['Create and manage an Azure Container Registry', 'Provision a container by using Azure Container Instances', 'Provision a container by using Azure Container Apps', 'Manage sizing and scaling for containers, including Azure Container Instances and Azure Container Apps']],
    ['Create and configure Azure App Service', 'App Service', ['Provision an App Service plan', 'Configure scaling for an App Service plan', 'Create an App Service', 'Configure certificates and Transport Layer Security (TLS) for an App Service', 'Map an existing custom DNS name to an App Service', 'Configure backup for an App Service', 'Configure networking settings for an App Service', 'Configure deployment slots for an App Service']],
  ],
  concepts: [
    ['ARM ו-Bicep', 'Templates · Parameters · Deployment modes', '<p>תבנית ARM היא JSON עם <code>parameters</code>, <code>variables</code>, <code>resources</code> ו-<code>outputs</code>. Bicep היא שפה קצרה יותר שמתקמפלת ל-ARM. פורסים עם <code>az deployment group create</code>, ובודקים מראש עם <code>what-if</code>.</p><p>שני מצבי פריסה: <b>Incremental</b> (ברירת המחדל) מוסיף ומעדכן ולא נוגע במשאבים שלא בתבנית. <b>Complete</b> מוחק מקבוצת המשאבים כל משאב שלא בתבנית. אפשר לייצא תבנית מקבוצת משאבים או מפריסה קיימת, ולהמיר JSON ל-Bicep עם <code>az bicep decompile</code>.</p>'],
    ['גדלים, דיסקים וזמינות', 'VM sizes · Managed disks · Availability', '<p>משפחות גדלים: <b>B</b> (burstable, עובדות על קרדיטים מעל ביצועי הבסיס), <b>D</b> (כללי), <b>E</b> (זיכרון), <b>F</b> (חישוב), <b>N</b> (GPU). שינוי גודל מפעיל מחדש את המכונה. אם הגודל לא זמין באשכול הנוכחי, צריך deallocate ואז resize.</p><p>דיסקים: OS, data ו-temp. ה-temp disk זמני, והתוכן שלו נמחק ב-deallocate או ב-redeploy. סוגים: Standard HDD, Standard SSD, Premium SSD, Premium SSD v2, Ultra. אפשר להגדיל דיסק, אי אפשר להקטין.</p><p>זמינות: <b>Availability set</b> מפזר בין fault domains (עד 3) ו-update domains (עד 20), עם SLA של 99.95%. פיזור בין <b>Availability zones</b> נותן 99.99% לשתי מכונות או יותר. מכונה בודדת עם Premium SSD מקבלת 99.9%.</p>'],
    ['הצפנה', 'SSE · Encryption at host · Disk encryption sets', '<p>דיסקים מנוהלים מוצפנים תמיד (SSE), כברירת מחדל במפתחות של Microsoft, או במפתחות שלכם דרך <b>Disk Encryption Set</b>. <b>Encryption at host</b> מצפין גם את ה-temp disk ואת ה-cache מקצה לקצה. צריך לרשום את היכולת במינוי (<code>az feature register --namespace Microsoft.Compute --name EncryptionAtHost</code>) ולהפעיל אותה על המכונה. Microsoft ממליצה עליה כיום במקום Azure Disk Encryption, שמצפין מתוך מערכת ההפעלה.</p>'],
    ['העברת מכונה', 'Move to resource group · subscription · region', '<p>העברה לקבוצת משאבים או למינוי אחר לא מזיזה את המכונה פיזית, אבל משנה את ה-Resource ID. מעבירים יחד איתה את המשאבים שתלויים בה (כרטיסי רשת, דיסקים, Public IP), ובודקים שאין נעילה בדרך. העברה לאזור אחר נעשית עם <b>Azure Resource Mover</b> או עם <b>Azure Site Recovery</b>.</p>'],
    ['Scale Sets', 'Virtual Machine Scale Sets', '<p>Scale Set מנהל קבוצת מכונות זהות. מצב <b>Flexible</b> (ברירת המחדל ליצירה מ-CLI ומ-PowerShell) מאפשר מכונות בגדלים שונים ופיזור בין zones. מצב <b>Uniform</b> בונה מכונות זהות מאותו מודל. <b>Autoscale</b> מוסיף ומוריד מכונות לפי מדדים (למשל CPU) או לוח זמנים, בין מינימום למקסימום. <b>Upgrade policy</b> (Automatic, Rolling, Manual) קובעת איך שינוי במודל מגיע למכונות.</p>'],
    ['הסוכן, הרחבות ו-Run Command', 'VM Agent · Extensions · Serial console', '<p>הרחבות (Custom Script, Azure Monitor Agent, Network Watcher Agent, VMAccess) ו-Run Command עובדים דרך <b>VM Agent</b> שבתוך המכונה. כשהסוכן לא פועל או שמערכת ההפעלה לא עלתה, משתמשים ב-<b>Boot diagnostics</b> (צילום מסך ולוג סריאלי) וב-<b>Serial console</b>.</p><p>Custom Script Extension מוריד קבצים מאחסון או מאינטרנט ומריץ אותם, עם זמן מקסימלי של 90 דקות. אם המכונה לא יכולה להגיע לקובץ (חומת אש, SAS שפג), ההתקנה נכשלת.</p>'],
    ['קונטיינרים', 'ACR · ACI · Container Apps', '<p><b>Azure Container Registry</b> שומר images, בשלוש רמות: Basic, Standard ו-Premium. רק Premium תומך ב-geo-replication וב-private endpoints. משתמש admin כבוי כברירת מחדל, ונכנסים עם <code>az acr login</code> או עם Managed Identity.</p><p><b>Azure Container Instances</b> מריץ container group במהירות, עם חיוב לפי שנייה ו-restart policy (Always, OnFailure, Never). את ה-CPU והזיכרון קובעים ביצירה, ולשינוי צריך לפרוס מחדש. <b>Azure Container Apps</b> הוא שירות serverless מעל Kubernetes: revisions, ingress, וכללי scale (HTTP, TCP או KEDA), כולל ירידה לאפס.</p>'],
    ['App Service', 'Plans · Scaling · Slots · TLS · Domains', '<p><b>App Service plan</b> קובע משאבים ויכולות. Free ו-Shared לניסוי, Basic, Standard, Premium v3 ו-Isolated v2 לייצור. <b>Scale up</b> הוא מעבר לרמה גדולה יותר. <b>Scale out</b> הוא עוד מופעים, ידנית או עם autoscale (מרמת Standard).</p><p><b>Deployment slots</b> (מרמת Standard: 5, ב-Premium: 20) מאפשרים לפרוס ל-staging ולבצע swap. הגדרה שמסומנת <i>deployment slot setting</i> נשארת בסלוט ולא עוברת ב-swap. <b>Custom domain</b> ממפים עם CNAME (או רשומת A) ורשומת TXT בשם <code>asuid</code> לאימות. ל-TLS יש App Service managed certificate בחינם, או תעודה משלכם. ברשת: <i>VNet integration</i> ליציאה, <i>Private endpoint</i> לכניסה, ו-<i>Access restrictions</i> לסינון לפי IP.</p>'],
    ['מכסות', 'vCPU quotas', '<p>לכל אזור יש מכסת vCPU לכל משפחת גדלים, ומכסה כוללת של vCPU באזור. פריסה שחורגת נכשלת עם <code>OperationNotAllowed</code> והודעה שמפרטת את המכסה, השימוש וכמה חסר. בודקים עם <code>az vm list-usage</code>, ומגישים בקשת הגדלה בדף Quotas בפורטל.</p>'],
  ],
  flow: { title: 'VM לא זמינה: סדר הבדיקה', steps: [
    ['מצב המכונה', '<code>az vm get-instance-view</code>: האם היא <i>VM running</i>, מה ה-provisioning state, ומה מצב ה-VM Agent.'],
    ['Boot diagnostics', 'צילום המסך והלוג הסריאלי מראים אם מערכת ההפעלה עלתה, או שנתקעה, למשל ב-emergency mode בגלל fstab.'],
    ['Serial console', 'גישה לקונסולה גם כשהרשת או הסוכן לא עובדים. דורש Boot diagnostics פעיל ומשתמש עם סיסמה.'],
    ['Run Command', 'מריץ סקריפט בתוך המכונה דרך הסוכן, בלי SSH או RDP. לא יעבוד כשהסוכן למטה.'],
    ['רשת', 'אם המכונה תקינה ורק לא נגישה, עוברים לבדיקות רשת: NSG אפקטיבי, IP flow verify ו-Connection troubleshoot.'],
    ['Redeploy או שחזור', '<code>az vm redeploy</code> מעביר את המכונה למארח אחר. כשהמערכת עצמה פגועה, משחזרים דיסק מנקודת גיבוי.'],
  ] },
  cmds: [
    ['כל המכונות עם מצב וכתובות', 'az vm list -d -o table', '<code>-d</code> (show-details) מוסיף מצב הפעלה, כתובות פרטיות וציבוריות ו-FQDN.', [['-d', 'מחזיר פרטים שדורשים קריאות נוספות']]],
    ['מצב מכונה וסוכן', 'az vm get-instance-view -g RG-APP -n vm-app01 --query "{power:instanceView.statuses[1].displayStatus, agent:instanceView.vmAgent.statuses[0].displayStatus}"', 'ההבדל בין <i>VM running</i> לבין סוכן <i>Ready</i> חשוב: מכונה יכולה לרוץ בלי שהסוכן עובד.', []],
    ['מכסות vCPU באזור', 'az vm list-usage --location westeurope -o table', 'לפני פריסה גדולה או שינוי גודל. שימו לב גם למכסת המשפחה וגם ל-Total Regional vCPUs.', [['--location', 'האזור']]],
    ['גדלים זמינים עד 4 ליבות', "az vm list-sizes --location westeurope --query '[?numberOfCores <= `4`].{name:name, cores:numberOfCores, memoryMB:memoryInMB}' -o table", 'ב-JMESPath מספר נכתב בין backticks. ב-PowerShell עוטפים שאילתה כזו במירכאות בודדות, כי בתוך מירכאות כפולות ה-backtick הוא תו בריחה ונעלם לפני שהשאילתה מגיעה ל-az.', []],
    ['שינוי גודל', 'az vm resize -g RG-APP -n vm-web02 --size Standard_D2s_v5', 'המכונה מופעלת מחדש. שינוי בין משפחות שונות דורש מכסה פנויה למשפחה החדשה.', [['--size', 'שם הגודל המלא']]],
    ['פקודה בתוך המכונה בלי SSH', 'az vm run-command invoke -g RG-APP -n vm-app01 --command-id RunShellScript --scripts "df -h /; systemctl is-active orders-api" --query "value[0].message" -o tsv', 'רץ כ-root דרך הסוכן. ב-Windows משתמשים ב-<code>RunPowerShellScript</code>.', [['--command-id', 'RunShellScript או RunPowerShellScript'], ['--scripts', 'הפקודות להרצה']]],
    ['הרחבות ומצבן', 'az vm extension list -g RG-APP --vm-name vm-app01 -o table', 'הרחבה במצב Failed היא רמז ראשון: לרוב חסרה גישה לרשת או לקובץ, או שהסוכן לא מדווח.', []],
    ['לוג האתחול', 'az vm boot-diagnostics get-boot-log -g RG-APP -n vm-web01', 'הלוג הסריאלי של האתחול האחרון. כאן רואים שגיאות fstab, kernel panic או emergency mode.', []],
    ['מכונות ב-PowerShell', 'Get-AzVM -Status | Format-Table Name, ResourceGroupName, PowerState, @{n="Size";e={$_.HardwareProfile.VmSize}}', '<code>-Status</code> מוסיף את מצב ההפעלה לכל מכונה.', []],
    ['Run Command ב-PowerShell', 'Invoke-AzVMRunCommand -ResourceGroupName RG-APP -VMName vm-app01 -CommandId RunShellScript -ScriptString "uptime"', 'הפלט נמצא ב-<code>Value[0].Message</code>.', []],
    ['הגדרות היישום', 'az webapp config appsettings list -g RG-WEB -n app-orders -o table', 'הגדרות שמתחילות ב-<code>@Microsoft.KeyVault(</code> הן Key Vault references: היישום צריך Managed Identity עם הרשאה לסוד.', []],
    ['סלוטים של היישום', 'az webapp deployment slot list -g RG-WEB -n app-orders -o table', 'לפני swap בודקים אילו הגדרות מסומנות slot setting ונשארות בסלוט.', []],
    ['בדיקת פריסה לפני ביצוע', 'az deployment group what-if -g RG-APP --template-file main.bicep --parameters env=prod', 'לא מדומה כאן. what-if מציג מה ייווצר, ישתנה או יימחק, בלי לבצע.', []],
    ['קונטיינר ב-ACI', 'az container create -g RG-APP -n aci-hello --image mcr.microsoft.com/azuredocs/aci-helloworld --cpu 1 --memory 1.5 --ports 80 --ip-address Public', 'לא מדומה כאן. CPU וזיכרון נקבעים ביצירה. לשינוי צריך ליצור מחדש.', []],
  ],
  tips: [
    'שינוי גודל מפעיל מחדש את המכונה. גודל שלא זמין באשכול דורש deallocate.',
    'ה-temp disk נמחק ב-deallocate וב-redeploy. לא שומרים עליו נתונים.',
    'מצב Complete בפריסת ARM מוחק כל מה שלא בתבנית.',
    'Run Command והרחבות לא עובדים בלי VM Agent. אז עוברים ל-Serial console.',
    'Deployment slots מתחילים מרמת Standard. הגדרות slot setting לא עוברות ב-swap.',
    'ב-ACI לא משנים CPU או זיכרון של קונטיינר קיים.',
    'רק ACR Premium תומך ב-geo-replication וב-private endpoints.',
  ],
  labs: ['C1', 'C2', 'C3', 'C4'],
},
/* ================================================================ D ================================================================ */
{
  id: 'D', key: 'az-d', title: 'רשתות וירטואליות', en: 'Implement and manage virtual networking', weight: '15–20%',
  lead: 'כל חבילה ב-Azure עוברת שלוש החלטות: לאן לנתב (routes), האם מותר (NSG), ואיך לפתור את השם (DNS). תקלות רשת נפתרות כשבודקים אותן לפי הסדר הזה, משני צידי החיבור.',
  skills: [
    ['Configure and manage virtual networks in Azure', 'רשתות וירטואליות', ['Create and configure virtual networks and subnets', 'Create and configure virtual network peering', 'Configure public IP addresses', 'Configure user-defined routes', 'Troubleshoot network connectivity']],
    ['Configure secure access to virtual networks', 'גישה מאובטחת', ['Create and configure network security groups (NSGs) and application security groups', 'Evaluate effective security rules in NSGs', 'Implement Azure Bastion', 'Configure service endpoints for Azure platform as a service (PaaS)', 'Configure private endpoints for Azure PaaS']],
    ['Configure name resolution and load balancing', 'שמות ואיזון עומסים', ['Configure Azure DNS', 'Configure an internal or public load balancer', 'Troubleshoot load balancing']],
  ],
  concepts: [
    ['VNet ו-subnets', 'Address space · Reserved addresses', '<p>Azure שומר 5 כתובות בכל subnet: הראשונה (רשת), .1 (gateway), .2 ו-.3 (DNS), והאחרונה. לכן ה-subnet הקטן ביותר הוא <code>/29</code>, עם 3 כתובות שמישות. שמות שמורים: <code>GatewaySubnet</code> ל-VPN ו-ExpressRoute (מומלץ /27), ו-<code>AzureBastionSubnet</code> (‎/26 ומעלה). טווחי הכתובות לא יכולים לחפוף לרשתות שמקשרים אליהן, ענן או משרד.</p>'],
    ['Peering', 'Non-transitive · Gateway transit', '<p>Peering מחבר שתי רשתות, באותו אזור או בין אזורים (global), דרך רשת Microsoft. יוצרים אותו <b>בשני הצדדים</b>, והמצב צריך להיות <code>Connected</code>. אם צד אחד נמחק, הצד השני נשאר <code>Disconnected</code>.</p><p>Peering <b>לא טרנזיטיבי</b>: A↔B ו-B↔C לא נותנים A↔C. לתעבורה דרך ה-hub צריך NVA או Azure Firewall עם UDR. להגדרות: <i>Allow forwarded traffic</i>, <i>Allow gateway transit</i> (בצד ה-hub) ו-<i>Use remote gateways</i> (בצד ה-spoke), כדי שה-spoke ישתמש ב-VPN של ה-hub.</p>'],
    ['כתובות IP ציבוריות', 'Public IP · Standard SKU', '<p>Public IP ב-SKU Standard הוא סטטי, יכול להיות zone-redundant, ו<b>סגור לכניסה</b> עד ש-NSG מתיר. ה-SKU Basic הוצא משימוש ב-30 בספטמבר 2025. <i>Public IP prefix</i> שומר טווח רציף. ליציאה לאינטרנט מומלץ להגדיר דרך מפורשת, כמו NAT Gateway, ולא להסתמך על default outbound access, ש-Microsoft מוציאה משימוש.</p>'],
    ['NSG ו-ASG', 'Rules · Priority · Effective rules', '<p>כללים נבדקים לפי עדיפות, 100 עד 4096, מהמספר הנמוך. <b>הכלל הראשון שמתאים קובע</b>, והשאר לא נבדקים. כללי ברירת המחדל (65000 ומעלה) לא נמחקים, אבל אפשר לגבור עליהם. NSG הוא stateful: תשובה לחיבור מותר עוברת אוטומטית.</p><p>NSG יכול לשבת על subnet ועל NIC. <b>בכניסה</b> נבדק קודם ה-subnet ואז ה-NIC, <b>ביציאה</b> קודם ה-NIC ואז ה-subnet, ושניהם צריכים להתיר. <b>ASG</b> מקבץ כרטיסי רשת לפי תפקיד (למשל asg-web) ומשמש כמקור או יעד בכללים. כל הכרטיסים ב-ASG צריכים להיות באותה VNet. <b>Service tags</b> כמו <code>Internet</code>, <code>VirtualNetwork</code>, <code>AzureLoadBalancer</code> ו-<code>Storage.WestEurope</code> חוסכים ניהול טווחים.</p>'],
    ['ניתוב', 'System routes · UDR · Next hop', '<p>לכל subnet יש system routes: הרשת עצמה, רשתות מקושרות, נתיבי VPN (BGP), ו-<code>0.0.0.0/0</code> לאינטרנט. <b>UDR</b> בטבלת ניתוב שמשויכת ל-subnet דורס אותם. Next hop אפשרי: <code>VirtualAppliance</code> (צריך IP forwarding על ה-NIC וגם בתוך המכונה), <code>VirtualNetworkGateway</code>, <code>VnetLocal</code>, <code>Internet</code>, <code>None</code> (זריקה).</p><p>הבחירה: קודם <b>הקידומת הספציפית ביותר</b>. בקידומת זהה, UDR גובר על BGP, ו-BGP גובר על system. <i>Propagate gateway routes = No</i> מונע מנתיבי ה-VPN להגיע ל-subnet.</p>'],
    ['Azure Bastion', 'RDP/SSH without public IPs', '<p>Bastion נותן RDP ו-SSH דרך הפורטל, ב-TLS על 443, בלי כתובת ציבורית על המכונות. הוא יושב ב-<code>AzureBastionSubnet</code> (‎/26 ומעלה). רמות: Developer, Basic, Standard ו-Premium. חיבור מהלקוח המקומי (native client) ו-shareable links זמינים מ-Standard, והקלטת סשנים ב-Premium.</p>'],
    ['Service endpoint מול Private endpoint', 'PaaS access', '<p><b>Service endpoint</b>: מוגדר על subnet, בחינם. התעבורה הולכת לכתובת הציבורית של השירות דרך רשת Azure, עם הכתובת הפרטית כמקור, והשירות מתיר את ה-subnet בחומת האש שלו. לא עובד ממשרד מקומי. <b>Service endpoint policies</b> יכולות להגביל לחשבונות אחסון מסוימים.</p><p><b>Private endpoint</b>: כתובת פרטית ב-VNet שלכם, שנגישה גם מרשתות מקושרות וממשרדים. בתשלום, ודורש DNS פרטי. אחריו אפשר לסגור לגמרי את הגישה הציבורית לשירות.</p>'],
    ['Azure DNS', 'Public zones · Private zones · 168.63.129.16', '<p><b>אזור ציבורי</b> מארח רשומות לאינטרנט. מאצילים אליו מהרשם עם רשומות NS של <code>azure-dns</code>. <b>אזור פרטי</b> מקשרים ל-VNets. קישור עם <i>auto-registration</i> רושם אוטומטית את המכונות של הרשת, ולכל VNet יכול להיות רק אזור רישום אחד.</p><p>רשת שמשתמשת ב-DNS של Azure שואלת את <code>168.63.129.16</code>, שמכיר את האזורים הפרטיים המקושרים. אם הגדרתם DNS מותאם (למשל DC), הוא צריך להעביר ל-168.63.129.16 את האזורים של Azure. לפתרון ממשרדים משתמשים ב-<b>Azure DNS Private Resolver</b>.</p>'],
    ['Load Balancer', 'Layer 4 · Probes · Rules', '<p>Azure Load Balancer עובד בשכבה 4 (TCP/UDP), ציבורי או פנימי. ה-SKU Standard סגור כברירת מחדל: צריך NSG שמתיר את התעבורה ל-backend. ה-SKU Basic הוצא משימוש ב-30 בספטמבר 2025. <b>Health probe</b> (TCP, HTTP, HTTPS) מגיע מ-<code>168.63.129.16</code>, כלומר מה-service tag <code>AzureLoadBalancer</code>, ו-NSG שחוסם אותו מוציא את כל השרתים מהמאגר. <b>Load balancing rule</b> מחבר frontend:port ל-backend pool:port, עם session persistence אופציונלי. <b>Outbound rules</b> מגדירים SNAT.</p><p>לתעבורת HTTP בשכבה 7, עם ניתוב לפי נתיב ו-WAF, משתמשים ב-<b>Application Gateway</b>.</p>'],
  ],
  flow: { title: 'חבילה לא מגיעה: איפה לבדוק', steps: [
    ['שם', 'האם השם נפתר לכתובת הנכונה מתוך המכונה ששולחת? עם Private Endpoint זו צריכה להיות כתובת פרטית.'],
    ['ניתוב ביציאה', 'Effective routes על ה-NIC של המקור, או <code>show-next-hop</code>: לאן החבילה הולכת, ומאיזה מקור הגיע הנתיב (Default, User, VirtualNetworkGateway).'],
    ['NSG ביציאה', 'NIC ואז subnet של המקור. <code>test-ip-flow</code> מחזיר את שם הכלל שהחליט.'],
    ['הדרך', 'Peering במצב Connected? Gateway transit? NVA שמעביר הלאה (IP forwarding)?'],
    ['NSG בכניסה', 'subnet ואז NIC של היעד. בבדיקות LB, מקור החבילה הוא 168.63.129.16.'],
    ['המכונה עצמה', 'שירות שמאזין בפורט, חומת אש של מערכת ההפעלה, ונתיב חזרה (UDR בכיוון ההפוך יכול לשבור את החיבור).'],
  ] },
  cmds: [
    ['רשתות וטווחים', 'az network vnet list --query "[].{name:name, rg:resourceGroup, space:addressSpace.addressPrefixes[0], dns:dhcpOptions.dnsServers}" -o table', 'טווחי הכתובות ושרתי ה-DNS של כל רשת. DNS ריק פירושו Azure-provided DNS.', []],
    ['Subnets עם NSG וטבלת ניתוב', 'az network vnet subnet list -g RG-NETWORK --vnet-name vnet-spoke-app --query "[].{name:name, prefix:addressPrefix, nsg:networkSecurityGroup.id, rt:routeTable.id}" -o table', 'רואים מיד איזה subnet בלי NSG או עם טבלת ניתוב לא צפויה.', []],
    ['מצב ה-Peering', 'az network vnet peering list -g RG-NETWORK --vnet-name vnet-hub -o table', 'PeeringState צריך להיות Connected בשני הצדדים. בודקים גם AllowGatewayTransit ו-UseRemoteGateways.', []],
    ['כללי NSG כולל ברירות מחדל', 'az network nsg rule list -g RG-NETWORK --nsg-name nsg-web --include-default -o table', 'בלי <code>--include-default</code> לא רואים את כללי 65000+, וקל לשכוח את DenyAllInBound.', [['--include-default', 'כולל את כללי ברירת המחדל']]],
    ['הכללים האפקטיביים על כרטיס', 'az network nic list-effective-nsg -g RG-APP -n vm-web01-nic -o table', 'השילוב של NSG ה-subnet ו-NSG ה-NIC, כולל service tags שפורקו לטווחים. זה מה שבאמת נאכף.', []],
    ['נתיבים אפקטיביים', 'az network nic show-effective-route-table -g RG-APP -n vm-app01-nic -o table', 'כל הנתיבים שה-NIC רואה, ומאיזה מקור הגיעו: Default, User או VirtualNetworkGateway.', []],
    ['האם חבילה מותרת', 'az network watcher test-ip-flow -g RG-APP --vm vm-web01 --direction Inbound --protocol TCP --local 10.10.1.4:22 --remote 198.51.100.24:50000', 'IP flow verify מחזיר Allow או Deny ואת שם הכלל שהחליט. הפורמט: local ו-remote, כל אחד IP:port.', [['--direction', 'Inbound או Outbound'], ['--local', 'כתובת ה-VM ופורט'], ['--remote', 'הצד השני']]],
    ['לאן חבילה תנותב', 'az network watcher show-next-hop -g RG-APP --vm vm-app01 --source-ip 10.10.2.4 --dest-ip 192.168.20.15', 'מחזיר את סוג ה-next hop ואת טבלת הניתוב שהחליטה.', []],
    ['בדיקת חיבור מקצה לקצה', 'az network watcher test-connectivity -g RG-APP --source-resource vm-app01 --dest-address 10.10.1.4 --dest-port 443', 'Connection troubleshoot: מריץ חיבור אמיתי מהמכונה ומחזיר hops ובעיות שזוהו בדרך.', []],
    ['רשומות באזור פרטי', 'az network private-dns record-set a list -g RG-NETWORK -z privatelink.blob.core.windows.net -o table', 'לכל Private Endpoint צריכה להיות רשומת A עם הכתובת הפרטית שלו.', []],
    ['בדיקות ה-Load Balancer', 'az network lb probe list -g RG-APP --lb-name lb-web -o table', 'פרוטוקול, פורט ונתיב. probe מסוג HTTP צריך תשובת 200.', []],
    ['כלל SSH מוגבל למשרד', 'az network nsg rule create -g RG-NETWORK --nsg-name nsg-web -n Allow-SSH-HQ --priority 120 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes 198.51.100.77 --destination-port-ranges 22', 'תמיד עם מקור מוגדר. כלל עם מקור * לפורט 22 או 3389 הוא חשיפה לכל האינטרנט.', [['--priority', 'נמוך יותר = נבדק קודם'], ['--source-address-prefixes', 'כתובות מקור, אחת או יותר']]],
    ['NSG אפקטיבי ב-PowerShell', 'Get-AzEffectiveNetworkSecurityGroup -NetworkInterfaceName vm-web01-nic -ResourceGroupName RG-APP | Select-Object -ExpandProperty EffectiveSecurityRules | Format-Table Name, Direction, Access, Priority', 'אותו מידע כאובייקטים, לסינון ולמיון.', []],
    ['Peering ב-PowerShell', 'Get-AzVirtualNetworkPeering -VirtualNetworkName vnet-hub -ResourceGroupName RG-NETWORK | Format-Table Name, PeeringState, AllowGatewayTransit, UseRemoteGateways', '', []],
    ['פריסת Bastion', 'az network bastion create -g RG-NETWORK -n bas-hub --vnet-name vnet-hub --public-ip-address pip-bastion --sku Standard', 'לא מדומה כאן. דורש <code>AzureBastionSubnet</code> בגודל ‎/26 ומעלה ו-Public IP מסוג Standard.', []],
  ],
  tips: [
    'Peering לא טרנזיטיבי. בין spokes צריך NVA או Azure Firewall ו-UDR.',
    'בכניסה: NSG של subnet ואז NIC. ביציאה: NIC ואז subnet. שניהם חייבים להתיר.',
    'אם LB probe נחסם ב-NSG, כל ה-backends נחשבים לא תקינים. מתירים את AzureLoadBalancer.',
    'UDR עם VirtualAppliance דורש IP forwarding על ה-NIC של ה-NVA וגם בתוך המכונה.',
    'Azure שומר 5 כתובות בכל subnet. ‎/29 הוא הקטן ביותר.',
    'DNS מותאם ב-VNet צריך להעביר ל-168.63.129.16 כדי שאזורים פרטיים ייפתרו.',
  ],
  labs: ['D1', 'D2', 'D3', 'D4'],
},
/* ================================================================ E ================================================================ */
{
  id: 'E', key: 'az-e', title: 'ניטור וגיבוי', en: 'Monitor and maintain Azure resources', weight: '10–15%',
  lead: 'לראות מה קורה, לדעת בזמן כשמשהו משתבש, ולהיות מסוגלים לחזור אחורה. הכלים: מדדים ולוגים ב-Azure Monitor, התראות ו-Action groups, Network Watcher, ו-Azure Backup עם Site Recovery.',
  skills: [
    ['Monitor resources in Azure', 'ניטור', ['Interpret metrics in Azure Monitor', 'Configure log settings in Azure Monitor', 'Query and analyze logs in Azure Monitor', 'Set up alert rules, action groups, and alert processing rules in Azure Monitor', 'Configure and interpret monitoring of virtual machines, storage accounts, and networks by using Azure Monitor Insights', 'Use Azure Network Watcher and Connection monitor']],
    ['Implement backup and recovery', 'גיבוי ושחזור', ['Create a Recovery Services vault', 'Create an Azure Backup vault', 'Create and configure a backup policy', 'Perform backup and restore operations by using Azure Backup', 'Configure Azure Site Recovery for Azure resources', 'Perform a failover to a secondary region by using Site Recovery', 'Configure and interpret reports and alerts for backups']],
  ],
  concepts: [
    ['מדדים ולוגים', 'Metrics · Activity log · Resource logs', '<p><b>Platform metrics</b> נאספים אוטומטית, ברזולוציה של דקה, ונשמרים 93 יום. ב-Metrics explorer בוחרים <b>aggregation</b> (Avg, Min, Max, Sum, Count) וגרעיניות זמן. ממוצע על חלון ארוך מחליק קפיצות קצרות.</p><p><b>Activity log</b> מתעד פעולות ניהול במינוי ונשמר 90 יום. <b>Resource logs</b> (מה שקורה בתוך המשאב) לא נשמרים בכלל עד שמגדירים להם <b>Diagnostic setting</b>. <b>Log Analytics workspace</b> מאחסן לוגים לשאילתות KQL, עם retention של 30 יום כברירת מחדל שאפשר להאריך.</p>'],
    ['Diagnostic settings', 'Route resource logs', '<p>Diagnostic setting מוגדר לכל משאב ושולח קטגוריות לוגים ומדדים ליעד אחד או יותר: Log Analytics, חשבון אחסון, Event Hub או פתרון של שותף. אפשר עד 5 לכל משאב. בחשבון אחסון, לוגים של blobs מוגדרים על <code>blobServices/default</code> ולא על החשבון עצמו. כדי שה-Activity log יגיע ל-workspace, מגדירים diagnostic setting ברמת המינוי.</p>'],
    ['Azure Monitor Agent ו-DCR', 'AMA · Data collection rules', '<p><b>Azure Monitor Agent</b> אוסף נתונים מתוך מערכת ההפעלה. הוא החליף את סוכן Log Analytics הישן (MMA), שהוצא משימוש ב-31 באוגוסט 2024. הסוכן מזדהה עם Managed Identity.</p><p><b>Data collection rule</b> קובעת מה לאסוף (מוני ביצועים, Syslog, אירועי Windows) ולאן לשלוח. <b>Association</b> מחברת מכונה ל-DCR. בלי סוכן, בלי association או עם יעד שגוי, הנתונים לא מגיעים. VM insights נשען על אותו מנגנון.</p>'],
    ['KQL בקצרה', 'Kusto Query Language', '<p>שאילתה מתחילה בטבלה ומעבירה תוצאות בצינור: <code>where</code> לסינון, <code>summarize</code> לצבירה, <code>project</code> לבחירת עמודות, <code>extend</code> לחישוב, <code>order by</code> ו-<code>take</code>.</p><p>דוגמאות: <code>Heartbeat | summarize LastSeen = max(TimeGenerated) by Computer</code> מראה מי מדווח. <code>Perf | where CounterName == "% Processor Time" | summarize avg(CounterValue) by bin(TimeGenerated, 5m), Computer</code> נותן CPU לאורך זמן.</p>'],
    ['התראות', 'Alert rules · Action groups · Processing rules', '<p>סוגי כללים: <b>Metric</b> (סף סטטי או דינמי, stateful: נפתחת כשהתנאי מתקיים ונסגרת כשהוא חולף), <b>Log search</b> (שאילתת KQL בתדירות קבועה), <b>Activity log</b> (למשל מחיקת משאב או Service Health). חומרה Sev0 עד Sev4.</p><p><b>Action group</b> מגדיר מי מקבל ומה קורה: מייל, SMS, push, קול, Webhook, Logic App, Function, Automation runbook. נמען שלחץ Unsubscribe עובר ל-Disabled ומפסיק לקבל. יש הגבלות קצב, למשל לא יותר מ-100 מיילים בשעה לכתובת. <b>Alert processing rules</b> משתיקים התראות בחלון תחזוקה, או מוסיפים Action group להרבה כללים בבת אחת.</p>'],
    ['Insights ו-Network Watcher', 'VM insights · Connection monitor', '<p><b>Insights</b> הם דשבורדים מוכנים: VM insights (ביצועים ומפת תלויות), Storage insights ו-Network insights. <b>Network Watcher</b> נותן כלי אבחון: IP flow verify, Next hop, Effective security rules, Connection troubleshoot, Packet capture, VPN troubleshoot ו-flow logs. NSG flow logs מוחלפים ב-VNet flow logs: אי אפשר ליצור NSG flow logs חדשים מאז 30 ביוני 2025, והם יוצאו משימוש ב-30 בספטמבר 2027.</p><p><b>Connection monitor</b> בודק חיבורים באופן רציף, ממקורות (מכונות עם סוכן) ליעדים, ב-TCP, HTTP או ICMP, עם ספים על אחוז כשלונות וזמן תגובה.</p>'],
    ['איזו כספת', 'Recovery Services vault · Backup vault', '<p><b>Recovery Services vault</b>: גיבוי של Azure VMs, SQL ו-SAP HANA בתוך מכונות, Azure Files, סוכן MARS לשרתים מקומיים, ו-Azure Site Recovery. <b>Backup vault</b>: Azure Disks, Azure Blobs, Azure Database for PostgreSQL ו-AKS.</p><p>הכספת חייבת להיות <b>באותו אזור</b> כמו המכונות שהיא מגבה. את סוג היתירות של הכספת (GRS כברירת מחדל, או LRS ו-ZRS) קובעים לפני שמגנים על הפריט הראשון. <b>Soft delete</b> שומר גיבויים שנמחקו 14 יום. <b>Cross Region Restore</b> דורש GRS. להגנה נוספת: immutable vault ו-Multi-user authorization עם Resource Guard.</p>'],
    ['מדיניות ושחזור', 'Backup policy · Restore options', '<p>מדיניות <b>Standard</b> מגבה פעם ביום. מדיניות <b>Enhanced</b> מאפשרת כמה גיבויים ביום (עד כל 4 שעות) ונדרשת למכונות Trusted Launch. כל גיבוי מתחיל ב-snapshot מקומי (instant restore) ונשמר לפי retention יומי, שבועי, חודשי ושנתי.</p><p>אפשרויות שחזור: <b>מכונה חדשה</b>, <b>שחזור דיסקים</b> (ומהם בונים מכונה, דרך חשבון אחסון לביניים), <b>החלפת הדיסקים</b> של מכונה קיימת, שחזור לאזור המשני, ו<b>שחזור קבצים</b> מנקודת גיבוי בלי לשחזר את כל המכונה. גיבוי של VM נשען על VM Agent ועל יציאה לשירותי Azure Backup ו-Storage.</p>'],
    ['Azure Site Recovery', 'Replication · Test failover · Failover', '<p>ASR משכפל מכונות לאזור אחר באופן רציף. <b>Test failover</b> מעלה עותק ברשת מבודדת בלי השפעה על הייצור. <b>Failover</b> מעביר לאזור המשני. אחריו מבצעים <b>Commit</b>, ואז <b>Re-protect</b> כדי לשכפל בחזרה ולאפשר failback. <b>Recovery plan</b> מגדיר סדר הפעלה ופעולות לכל קבוצת מכונות.</p>'],
  ],
  flow: { title: 'מהמדד ועד המייל: השרשרת של התראה', steps: [
    ['המדד', 'המשאב מדווח מדד פלטפורמה, למשל Percentage CPU, כל דקה.'],
    ['הכלל', 'כלל ההתראה בודק <b>scope</b> (על איזה משאב), <b>aggregation</b> (ממוצע, מקסימום), <b>window</b> (על כמה זמן) ו-<b>frequency</b> (כל כמה זמן נבדק). כל אחד מהם יכול לגרום לכך שקפיצה אמיתית לא תיראה.'],
    ['הפעלה', 'כשהתנאי מתקיים נפתחת התראה (Fired), וכשהוא חולף היא נסגרת (Resolved). בהיסטוריה של הכלל רואים אם הוא בכלל הופעל.'],
    ['Processing rules', 'כלל עיבוד יכול להשתיק התראות בחלון תחזוקה, או להוסיף להן Action group.'],
    ['Action group', 'רק נמען במצב Enabled מקבל הודעה. נמען שביטל מינוי (Unsubscribe) נשאר Disabled עד שמפעילים אותו מחדש.'],
    ['ההודעה', 'מייל, SMS, Webhook או אוטומציה. בהיסטוריית ההתראה רואים אם ההודעה נשלחה, ולמה לא.'],
  ] },
  cmds: [
    ['CPU לאורך השעה האחרונה', 'az monitor metrics list -g RG-APP --resource vm-app01 --resource-type Microsoft.Compute/virtualMachines --metric "Percentage CPU" --interval PT5M --aggregation Average Maximum -o table', 'משווים Average ל-Maximum: קפיצות קצרות מופיעות רק ב-Maximum.', [['--interval', 'גרעיניות: PT1M, PT5M, PT1H'], ['--aggregation', 'Average, Maximum, Minimum, Total, Count']]],
    ['כללי ההתראה', 'az monitor metrics alert list -o table', 'שם, מצב, חומרה, חלון ותדירות לכל כלל.', []],
    ['תנאי והיקף של כלל', 'az monitor metrics alert show -g RG-MON -n alert-cpu-vm-app01 --query "{scopes:scopes, window:windowSize, condition:criteria.allOf[0]}"', 'שלושת הדברים שבודקים כשהתראה לא מופעלת: על מה, באיזה חלון, ואיזה תנאי.', []],
    ['נמעני Action group', 'az monitor action-group show -g RG-MON -n ag-ops --query "emailReceivers[].{name:name, email:emailAddress, status:status}" -o table', 'Status חייב להיות Enabled.', []],
    ['מי מדווח ל-Log Analytics', '$ws = az monitor log-analytics workspace show -g RG-MON -n law-contoso --query customerId -o tsv\naz monitor log-analytics query -w $ws --analytics-query "Heartbeat | summarize LastSeen = max(TimeGenerated) by Computer" -o table', 'השאילתה צריכה את ה-customerId (GUID) של ה-workspace ולא את השם שלו, ולכן שומרים אותו קודם במשתנה.', [['-w', 'ה-customerId של ה-workspace'], ['--analytics-query', 'שאילתת KQL']]],
    ['שיוכי DCR של מכונה', '$vm = az vm show -g RG-APP -n vm-app01 --query id -o tsv\naz monitor data-collection rule association list --resource $vm -o table', 'מכונה בלי שיוך ל-DCR לא שולחת כלום, גם כשהסוכן מותקן.', []],
    ['פעולות ניהול אחרונות', 'az monitor activity-log list -g RG-APP --offset 1d --query "[].{time:eventTimestamp, op:operationName.localizedValue, caller:caller, status:status.value}" -o table', 'מי שינה מה ומתי. מסננים לפי קבוצת משאבים, משאב או caller.', []],
    ['עבודות גיבוי', 'az backup job list -g RG-BACKUP -v rsv-contoso -o table', 'עבודה שנכשלה מכילה errorDetails עם קוד שגיאה והמלצות.', []],
    ['פריטים מוגנים', 'az backup item list -g RG-BACKUP -v rsv-contoso -o table', 'Last Backup Status ו-Health Status לכל פריט.', []],
    ['גיבוי מיידי', 'az backup protection backup-now -g RG-BACKUP -v rsv-contoso -c vm-app01 -i vm-app01 --backup-management-type AzureIaasVM', 'גיבוי לפי דרישה, מעבר לתזמון של המדיניות. מחזיר עבודה במצב InProgress.', [['-c', 'שם ה-container (כאן שם המכונה)'], ['-i', 'שם הפריט']]],
    ['מדדים ב-PowerShell', '$vm = Get-AzVM -ResourceGroupName RG-APP -Name vm-app01\n(Get-AzMetric -ResourceId $vm.Id -MetricName "Percentage CPU" -TimeGrain 00:05:00 -AggregationType Maximum).Data | Select-Object -Last 6', 'הערכים נמצאים ב-<code>Data</code>, נקודה לכל פרק זמן.', []],
    ['Activity log ב-PowerShell', 'Get-AzActivityLog -ResourceGroupName RG-APP -StartTime (Get-Date).AddDays(-1) | Select-Object EventTimestamp, Caller, @{n="Operation";e={$_.OperationName.LocalizedValue}}, @{n="Status";e={$_.Status.Value}}', '', []],
    ['עבודות גיבוי ב-PowerShell', '$vault = Get-AzRecoveryServicesVault -ResourceGroupName RG-BACKUP -Name rsv-contoso\nGet-AzRecoveryServicesBackupJob -VaultId $vault.ID | Select-Object -First 5', 'עם <code>-Status Failed</code> מקבלים רק עבודות שנכשלו. כאן כולן הצליחו, ולכן הפקודה הזו לא תחזיר כלום.', []],
    ['שכפול עם Site Recovery', 'az site-recovery protected-item create -g RG-BACKUP --vault-name rsv-contoso ...', 'לא מדומה כאן. ב-AZ-104 חשוב להכיר את הזרימה: הפעלת replication, Test failover, Failover, Commit ו-Re-protect.', []],
  ],
  tips: [
    'Resource logs לא נשמרים בלי Diagnostic setting.',
    'מדדי פלטפורמה נשמרים 93 יום, ו-Activity log נשמר 90 יום.',
    'AMA צריך DCR ושיוך. סוכן לבד לא שולח כלום.',
    'הכספת חייבת להיות באותו אזור כמו המכונה. את היתירות שלה קובעים לפני הגנה על פריט ראשון.',
    'Soft delete שומר גיבויים שנמחקו 14 יום.',
    'Test failover ב-ASR לא משפיע על הייצור.',
  ],
  labs: ['E1', 'E2', 'E3', 'E4'],
},
];
AZ.MODULE = {}; AZ.MODULES.forEach(m => { AZ.MODULE[m.id] = m; AZ.MODULE[m.key] = m; });

/* ---------- which module commands the simulated Cloud Shell can run ---------- */
function splitTop(line, sep) { const out = []; let cur = '', q = null, depth = 0; for (const ch of line) { if (q) { cur += ch; if (ch === q) q = null; continue; } if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; } if (ch === '(' || ch === '{' || ch === '@') { if (ch !== '@') depth++; cur += ch; continue; } if (ch === ')' || ch === '}') { depth--; cur += ch; continue; } if (ch === sep && depth === 0) { out.push(cur); cur = ''; continue; } cur += ch; } out.push(cur); return out.map(s => s.trim()).filter(Boolean); }
function words(seg) { return (seg.match(/"[^"]*"|'[^']*'|\S+/g) || []); }
AZ.cmdSupported = function (src) {
  const PSX = G.PSX; if (!PSX) return false;
  for (const raw of String(src).split('\n')) {
    for (let stmt of splitTop(raw, ';')) {
      stmt = stmt.replace(/^\$[\w:]+\s*=\s*/, '').replace(/^\(/, '');
      for (const seg of splitTop(stmt, '|')) {
        const w = words(seg); if (!w.length) continue; const first = w[0].replace(/^\(/, '');
        if (/^az$/i.test(first)) {
          const path = []; for (const t of w.slice(1)) { if (t.startsWith('-') || /^["'$@]/.test(t)) break; path.push(t.toLowerCase()); }
          let spec = null; for (let n = Math.min(path.length, 5); n >= 1 && !spec; n--) spec = AZ.CMDS[path.slice(0, n).join(' ')] || null;
          if (!spec) return false;
          const known = new Set(Object.values(spec.argSpec || {}).flatMap(a => [a.long].concat(a.short ? [a.short] : [])));
          for (const t of w.slice(1)) { const m = /^--?([a-z][a-z0-9-]*)$/i.exec(t); if (m && !known.has(m[1].toLowerCase())) return false; }
          continue;
        }
        if (/^[A-Za-z]+-[A-Za-z0-9]+$/.test(first)) { const def = PSX.CMDS_LC && PSX.CMDS_LC[first.toLowerCase()]; if (!def || (AZ.shell && AZ.shell.cmdFilter && !AZ.shell.cmdFilter(def))) return false; continue; }
        if (/^[$(@"']/.test(first) || /^\d/.test(first)) continue;
        return false;
      }
    }
  }
  return true;
};
})(typeof window !== 'undefined' ? window : globalThis);
