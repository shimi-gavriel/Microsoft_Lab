/* az-exam.js: the AZ-104 practice exam. 100 original questions written for this site (not taken
   from any exam): single answer, multiple answers, command-output questions and two case
   studies. Domain counts follow the official weighting (A 24, B 19, C 24, D 19, E 14).
   The logic here builds exam sets and scores them; the UI lives in az-app.js. */
(function (G) {
'use strict';
const AZ = G.AZ; if (!AZ) return;

const QS = [];
const seq = { A: 0, B: 0, C: 0, D: 0, E: 0 };
/* Q(domain, question, options, correct index(es), explanation, { code, caseId }) */
function Q(d, q, opts, ans, why, x) {
  x = x || {}; seq[d]++;
  const a = [].concat(ans);
  QS.push({ id: d + String(seq[d]).padStart(2, '0'), d, t: a.length > 1 ? 'multi' : 'single', q, opts, a, why, code: x.code || null, caseId: x.caseId || null, pick: a.length });
}

const CASES = {
  fabrikam: { title: 'Case study: Fabrikam Logistics', text: '<p><b>Fabrikam Logistics</b> מעבירה את מערכות התפעול שלה ל-Azure, במינוי אחד בשם Fab-Prod.</p><p><b>רשת:</b> רשת hub בשם <code>vnet-hub</code> (‏10.0.0.0/16) עם VPN Gateway למשרד הראשי, ושתי רשתות spoke: <code>vnet-ops</code> (‏10.10.0.0/16) ו-<code>vnet-bi</code> (‏10.20.0.0/16). כל spoke מקושר ל-hub ב-peering.</p><p><b>דרישות:</b></p><ol><li>צוות התפעול מנהל רק את המכונות בקבוצת המשאבים RG-OPS, בלי גישה לשינוי הרשת.</li><li>לכל משאב חייבת להיות התגית CostCenter. משאב בלי התגית לא ייווצר.</li><li>אין חשיפה של SSH או RDP לאינטרנט. מנהלים מתחברים למכונות מהדפדפן.</li><li>מכונות ב-vnet-ops צריכות להגיע למשרד הראשי דרך ה-VPN Gateway שב-hub.</li><li>צוות ה-NOC מקבל מייל כשה-CPU של שרת התפעול עובר 90%, גם בקפיצות של כמה דקות.</li></ol>' },
  litware: { title: 'Case study: Litware Health', text: '<p><b>Litware Health</b> מפעילה פורטל מטופלים ב-Azure.</p><p><b>דרישות:</b></p><ol><li>קובצי סריקות רפואיות נשמרים 7 שנים, ובתקופה הזו אסור לשנות או למחוק אותם.</li><li>אחרי 90 יום כמעט אף אחד לא קורא סריקה. רוצים לחסוך בעלות, וקריאה של סריקה ישנה יכולה לחכות כמה שעות.</li><li>הפורטל רץ ב-App Service. כל גרסה חדשה צריכה לעבור בדיקה בסביבה זהה לייצור, ולעבור לייצור בלי זמן השבתה.</li><li>עיבוד לילי של סריקות רץ כקונטיינר כ-40 דקות בכל לילה. לא רוצים לשלם עליו בשאר היום.</li><li>מחרוזת החיבור למסד הנתונים לא תישמר בהגדרות האפליקציה בטקסט גלוי.</li></ol>' },
};

/* ============================== A: identities and governance (22 + 2 in the case study) ============================== */
Q('A', 'לדנה הוקצה Reader ברמת המינוי, ו-Virtual Machine Contributor בקבוצת המשאבים RG-APP. מה דנה יכולה לעשות?',
  ['להפעיל מחדש מכונות ב-RG-APP, ולצפות בכל משאבי המינוי', 'רק לצפות במשאבים, כי Reader ברמת המינוי גובר', 'להפעיל מחדש מכונות בכל המינוי', 'לשנות כללים ב-NSG של המכונות ב-RG-APP'], 0,
  'הרשאות RBAC מצטברות. Reader במינוי נותן צפייה בכל מקום, ו-Virtual Machine Contributor מוסיף ניהול מכונות רק ב-RG-APP. התפקיד הזה לא כולל כתיבה ל-NSG או ל-VNet.');
Q('A', 'לנועה הוקצה בקבוצת משאבים תפקיד מותאם עם <code>"Actions": ["Microsoft.Compute/*"]</code> ו-<code>"NotActions": ["Microsoft.Compute/virtualMachines/delete"]</code>. באותה קבוצה הוקצה לה גם Virtual Machine Contributor. האם נועה יכולה למחוק מכונה בקבוצה?',
  ['כן. NotActions לא חוסם הרשאה שמגיעה מתפקיד אחר', 'לא. NotActions גובר על כל תפקיד אחר', 'לא. אי אפשר להקצות שני תפקידים לאותה זהות באותו היקף', 'רק אם היא גם Owner של המינוי'], 0,
  'NotActions רק מחסיר פעולות מאותו תפקיד. ההרשאות מכל ההקצאות מצטברות, ו-Virtual Machine Contributor כולל <code>Microsoft.Compute/virtualMachines/*</code>. רק Deny assignment חוסם הרשאה שהגיעה ממקום אחר.');
Q('A', 'צוות ה-Helpdesk צריך להוסיף ולהסיר הקצאות RBAC בקבוצת משאבים, בלי יכולת לשנות את המשאבים עצמם. איזה תפקיד מובנה מתאים מבין האפשרויות?',
  ['User Access Administrator', 'Owner', 'Contributor', 'Reader'], 0,
  'User Access Administrator מנהל גישה בלבד. Owner יכול גם לשנות משאבים, ו-Contributor לא יכול להקצות תפקידים.');
Q('A', 'מפתח קיבל Virtual Machine Contributor על הקבוצה RG-APP. אילו שתי פעולות הוא יכול לבצע? (בחרו שתיים)',
  ['לשנות גודל של מכונה ב-RG-APP', 'להתקין הרחבה (extension) על מכונה ב-RG-APP', 'להוסיף כלל ל-NSG שנמצא ב-RG-NETWORK', 'להקצות לעמית Reader על RG-APP', 'לקרוא blobs בחשבון אחסון ב-RG-APP עם Microsoft Entra ID'], [0, 1],
  'Virtual Machine Contributor מנהל מכונות, כולל גודל והרחבות. אין בו ניהול הרשאות, כתיבה ל-NSG, או DataActions על אחסון.');
Q('A', 'רוצים שכל משאב חדש בקבוצה RG-FIN יקבל אוטומטית את התגית CostCenter עם הערך שמוגדר על קבוצת המשאבים, גם אם מי שיצר אותו שכח. איזה effect של Azure Policy מתאים?',
  ['Modify', 'Deny', 'Audit', 'AuditIfNotExists'], 0,
  'Modify מוסיף או משנה תכונות בבקשה, כמו תגיות. ההגדרה המובנית Inherit a tag from the resource group if missing משתמשת בו. Deny רק חוסם, ו-Audit רק מסמן.');
Q('A', 'הוקצה Policy עם effect של Deny שמתיר רק westeurope ו-northeurope. במינוי כבר יש 12 משאבים ב-eastus. מה יקרה להם?',
  ['הם ימשיכו לעבוד ויסומנו Non-compliant', 'הם יימחקו בסריקת התאימות הבאה', 'הם יועברו אוטומטית ל-westeurope', 'הם ייעצרו עד שיועברו'], 0,
  'Policy לא מוחק ולא מזיז משאבים קיימים. הם מסומנים כלא תואמים, ועדכון שישאיר אותם לא תואמים ייחסם.');
Q('A', 'הקצאת Policy עם DeployIfNotExists מתקינה סוכן ניטור על מכונות. מכונות חדשות מקבלות את הסוכן, אבל מכונות שהיו קיימות לא. מה עושים?',
  ['יוצרים Remediation task להקצאה. היא פועלת עם ה-Managed Identity של ההקצאה', 'מקצים את ה-Policy מחדש במצב Audit', 'מוסיפים את המכונות הקיימות ל-Exemption', 'מפעילים מחדש את כל המכונות'], 0,
  'DeployIfNotExists ו-Modify פועלים אוטומטית ביצירה ובעדכון. למשאבים קיימים מריצים Remediation task, שפועלת עם ה-Managed Identity של ההקצאה. לזהות הזו צריך הרשאות מתאימות.');
Q('A', 'מכונה אחת חייבת לרוץ זמנית, עד סוף הרבעון, בגודל שה-Policy אוסר. מה הדרך הנכונה?',
  ['Policy exemption למכונה, בקטגוריה Waiver ועם תאריך תפוגה', 'למחוק את הקצאת ה-Policy ולהחזיר אותה בסוף הרבעון', 'להעביר את ההקצאה ל-enforcement mode של DoNotEnforce', 'להוסיף למכונה את התגית Exempt=true'], 0,
  'Exemption פוטר משאב או היקף מסוים, עם סיבה ותאריך תפוגה, ולא מחליש את ה-Policy לשאר המשאבים. DoNotEnforce או מחיקה מבטלים את האכיפה לכולם.');
Q('A', 'על הקבוצה RG-DATA יש נעילת CanNotDelete. משתמש עם Owner על המינוי מנסה למחוק חשבון אחסון בקבוצה. מה יקרה?',
  ['המחיקה תיכשל עם ScopeLocked, עד שהנעילה תוסר', 'המחיקה תצליח, כי Owner גובר על נעילות', 'המחיקה תצליח, כי הנעילה חלה רק על הקבוצה עצמה', 'המחיקה תחכה לאישור של מי שיצר את הנעילה'], 0,
  'נעילה חלה על כולם, כולל Owner, ועוברת בירושה לכל המשאבים בהיקף. Owner יכול להסיר את הנעילה, ורק אז למחוק.');
Q('A', 'אחרי שהוגדרה נעילת ReadOnly על חשבון אחסון, משתמשים עם Contributor מדווחים שבפורטל הם לא מצליחים לפתוח מיכלים. מה הסיבה הסבירה?',
  ['הפורטל קורא נתונים עם מפתחות החשבון, ו-ReadOnly חוסם את פעולת listKeys (POST)', 'ReadOnly חוסם קריאת נתונים לכל המשתמשים', 'Contributor מאבד את הרשאותיו כשיש נעילה', 'נעילה מכבה את חומת האש של החשבון'], 0,
  'ReadOnly חוסם כל כתיבה ב-control plane, כולל POST כמו listKeys. כשהפורטל משתמש במפתח כדי להציג נתונים, הוא נכשל. אימות עם Entra ID ותפקיד data עדיין עובד.');
Q('A', 'אילו שני תפקידים מובנים יכולים ליצור ולמחוק נעילות משאבים? (בחרו שניים)',
  ['Owner', 'User Access Administrator', 'Contributor', 'Virtual Machine Contributor', 'Reader'], [0, 1],
  'ניהול נעילות דורש <code>Microsoft.Authorization/locks/*</code>. הפעולות האלה כלולות ב-Owner וב-User Access Administrator. Contributor לא כולל כתיבה או מחיקה של <code>Microsoft.Authorization</code>.');
Q('A', 'קבוצת המשאבים RG-WEB מתויגת ב-CostCenter=RD-2040. מה יהיו התגיות של מכונה חדשה שנוצרת בה בלי תגיות, כשאין Policy על תגיות?',
  ['אין לה תגיות. תגיות לא עוברות בירושה', 'CostCenter=RD-2040', 'כל התגיות של המינוי ושל הקבוצה', 'CostCenter עם ערך ריק'], 0,
  'תגיות לא עוברות בירושה מהקבוצה או מהמינוי. לירושה משתמשים ב-Policy עם Modify.');
Q('A', 'הוגדר Budget חודשי של 5,000$ עם התראה ב-100%. החודש ההוצאה הגיעה ל-5,300$. מה קרה למשאבים?',
  ['שום דבר. Budget שולח התראה, ולפעולה אוטומטית צריך לחבר Action group', 'המכונות הווירטואליות נעצרו', 'המינוי הועבר למצב Disabled', 'נוצרו נעילות ReadOnly על כל הקבוצות'], 0,
  'Budget מתריע ולא עוצר משאבים. אפשר לחבר Action group שמפעיל Runbook או Logic App אם רוצים פעולה.');
Q('A', 'כמה רמות של Management groups אפשר ליצור מתחת ל-Root management group?',
  ['6', '3', '10', 'ללא הגבלה'], 0,
  'עד שש רמות עומק, לא כולל את ה-Root ואת רמת המינוי.');
Q('A', 'רוצים שכל משתמש עם department=Finance יצורף אוטומטית לקבוצה grp-finance, ויוסר ממנה כשהוא עובר מחלקה. מה נדרש?',
  ['קבוצה עם Dynamic User membership, ורישוי Microsoft Entra ID P1', 'קבוצת Microsoft 365 עם Assigned membership', 'Azure Policy שמוסיף משתמשים לקבוצה', 'Administrative unit'], 0,
  'חברות דינמית נקבעת לפי כלל, למשל <code>(user.department -eq "Finance")</code>, ומתעדכנת אוטומטית. היא דורשת Entra ID P1.');
Q('A', 'הקצאת רישיון למשתמש חדש נכשלת. איזה שדה חסר בפרופיל שלו הוא הסיבה הסבירה ביותר?',
  ['Usage location', 'Job title', 'Manager', 'Mobile phone'], 0,
  'לפני הקצאת רישיון חייבים לקבוע Usage location, כי חלק מהשירותים לא זמינים בכל מדינה.');
Q('A', 'הארגון רוצה לאפשר הזמנת משתמשים חיצוניים (B2B) רק מהדומיין fabrikam.com. איפה מגדירים זאת?',
  ['External collaboration settings, ברשימת הדומיינים המותרים להזמנה', 'Conditional Access', 'Azure Policy', 'Administrative units'], 0,
  'ב-External collaboration settings, תחת Collaboration restrictions, אפשר להתיר הזמנות רק לדומיינים מסוימים או לחסום דומיינים.');
Q('A', 'מפעילים SSPR לכל המשתמשים. משתמשים שמסונכרנים מ-AD מקומי צריכים לאפס דרכו את הסיסמה שלהם. אילו שתי דרישות נכונות? (בחרו שתיים)',
  ['Password writeback ב-Microsoft Entra Connect או ב-Cloud Sync', 'רישוי שכולל את היכולת, למשל Microsoft Entra ID P1', 'Azure Policy שמחייב MFA', 'שאלות אבטחה כשיטה היחידה', 'Global Administrator לכל משתמש'], [0, 1],
  'כדי שהסיסמה החדשה תיכתב ל-AD המקומי צריך password writeback. SSPR ו-writeback דורשים רישוי מתאים, כמו Entra ID P1.');
Q('A', 'לפי הפלט, מה יוסי יכול לעשות בקבוצה RG-APP?',
  ['כל פעולת ניהול חוץ מניהול הרשאות, דרך הקבוצה grp-app-support', 'רק לצפות, כי ההקצאה האישית שלו היא Reader', 'להקצות הרשאות לאחרים ב-RG-APP', 'כלום, כי הקצאה לקבוצה לא חלה על החברים בה'], 0,
  'יוסי חבר ב-grp-app-support, שקיבלה Contributor ב-RG-APP. ההרשאות מצטברות: Reader במינוי ו-Contributor ב-RG-APP. Contributor לא מנהל הרשאות.',
  { code: `PS /home/shimi> az role assignment list --assignee yossi@contoso.co.il --all --include-groups -o table
Principal                Role         Scope
-----------------------  -----------  ---------------------------------------------------------
grp-app-support          Contributor  /subscriptions/6b1f.../resourceGroups/RG-APP
yossi@contoso.co.il      Reader       /subscriptions/6b1f...` });
Q('A', 'יצרתם תפקיד מותאם במינוי Prod, ורוצים להקצות אותו גם במינוי Dev באותו tenant. מה משנים?',
  ['מוסיפים את המינוי Dev ל-AssignableScopes של התפקיד', 'יוצרים העתק של התפקיד במינוי Dev עם אותו שם', 'מקצים את התפקיד ב-Root management group', 'משנים את סוג התפקיד ל-BuiltInRole'], 0,
  'AssignableScopes קובע איפה אפשר להקצות את התפקיד. שם של תפקיד מותאם חייב להיות ייחודי ב-tenant, ולכן העתק עם אותו שם לא אפשרי.');
Q('A', 'איזה שירות ימליץ להקטין או לכבות מכונות שהניצול שלהן נמוך לאורך זמן?',
  ['Azure Advisor', 'Azure Policy', 'Azure Resource Graph', 'Metrics explorer'], 0,
  'Azure Advisor נותן המלצות בקטגוריית Cost, בין השאר על מכונות עם ניצול נמוך.');
Q('A', 'מעבירים חשבון אחסון מהקבוצה RG-OLD לקבוצה RG-NEW באותו מינוי. מה נכון?',
  ['ה-Resource ID של החשבון משתנה, ויש לעדכן סקריפטים ותבניות שמשתמשים בו', 'החשבון מועתק, והמקור נשאר עד שמוחקים אותו', 'כתובות ה-endpoints של החשבון משתנות', 'חייבים להעביר יחד איתו את כל המשאבים ב-RG-OLD'], 0,
  'ה-Resource ID כולל את שם קבוצת המשאבים, ולכן הוא משתנה. השם וה-endpoints נשארים.');
Q('A', 'איזה תפקיד מקצים לצוות התפעול, ובאיזה היקף, כדי לעמוד בדרישה 1?',
  ['Virtual Machine Contributor על RG-OPS', 'Contributor על RG-OPS', 'Virtual Machine Contributor על המינוי', 'Owner על RG-OPS'], 0,
  'הרשאה מינימלית בהיקף מינימלי: ניהול מכונות בלי כתיבה לרשת, ורק ב-RG-OPS. Contributor ו-Owner יאפשרו גם שינויי רשת.', { caseId: 'fabrikam' });
Q('A', 'מה עונה על דרישה 2?',
  ['Policy עם ההגדרה Require a tag on resources ו-effect של Deny', 'Policy עם effect של Audit', 'Policy עם Modify שמוסיף CostCenter=Unknown', 'נעילת ReadOnly על המינוי'], 0,
  'הדרישה היא שמשאב בלי התגית לא ייווצר, ולכן Deny. Modify היה יוצר את המשאב עם ערך ברירת מחדל, ו-Audit רק מסמן.', { caseId: 'fabrikam' });

/* ============================== B: storage (17 + 2) ============================== */
Q('B', 'חשבון אחסון צריך לשרוד כשל של Availability zone שלם, ובתקלה אזורית לאפשר קריאה מהאזור המשני בלי להמתין ל-failover. איזו יתירות מתאימה?',
  ['RA-GZRS', 'GRS', 'ZRS', 'RA-GRS'], 0,
  'ZRS שורד כשל של zone. G מוסיף העתקה לאזור המשני, ו-RA מאפשר לקרוא ממנו בכל זמן. ב-RA-GRS האזור הראשי הוא LRS, ולכן כשל של zone שם משבית את הכתיבה.');
Q('B', 'חשבון StorageV2 ב-LRS צריך לעבור ל-ZRS. מה נכון?',
  ['זו conversion שמוסיפה zone-redundancy. מבקשים אותה, והיא מתחילה בדרך כלל תוך 72 שעות', 'מריצים az storage account update --sku Standard_ZRS והשינוי מיידי', 'אי אפשר לעבור מ-LRS ל-ZRS בשום דרך', 'מוחקים ובונים את החשבון מחדש באותו שם'], 0,
  'הוספה או הסרה של geo (LRS↔GRS) היא עדכון רגיל. הוספה או הסרה של zone (LRS↔ZRS) היא conversion.');
Q('B', 'שותף קיבל Service SAS למיכל, שנחתם ב-key1 ומבוסס על stored access policy בשם partner-read. צריך לבטל לו את הגישה מיד, בלי לפגוע ביישומים אחרים שמשתמשים ב-key1. מה עושים?',
  ['מוחקים או משנים את stored access policy בשם partner-read', 'מחדשים את key1', 'מעבירים את חומת האש ל-Deny', 'מוחקים את המיכל'], 0,
  'SAS שמבוסס על stored access policy מבוטל כשהמדיניות נמחקת או משתנה. החלפת key1 הייתה מנתקת גם את שאר היישומים.');
Q('B', 'אילו שתיים נכונות לגבי User delegation SAS? (בחרו שתיים)',
  ['הוא נחתם עם אישורים של Microsoft Entra ID', 'תוקפו המקסימלי הוא 7 ימים', 'הוא עובד גם ל-Queue ול-Table', 'החלפת key1 מבטלת אותו', 'הוא דורש ש-Allow storage account key access יהיה מופעל'], [0, 1],
  'User delegation SAS נחתם עם מפתח האצלה שמונפק לזהות Entra. הוא זמין ל-Blob בלבד, מוגבל ל-7 ימים, ולא תלוי במפתחות החשבון.');
Q('B', 'שרתים במשרד מחוברים ל-Azure ב-ExpressRoute private peering. הם צריכים גישה לחשבון אחסון שהגישה הציבורית אליו כבויה. מה הפתרון?',
  ['Private endpoint לחשבון ב-VNet, ופתרון DNS שמחזיר למשרד את הכתובת הפרטית', 'כלל IP בחומת האש עם הטווח הפרטי של המשרד', 'Service endpoint ל-Microsoft.Storage על ה-GatewaySubnet', 'הפעלת Allow trusted Microsoft services'], 0,
  'כללי IP מקבלים רק כתובות ציבוריות, ו-Service endpoint לא עובד מהמשרד. Private endpoint נגיש דרך ExpressRoute, בתנאי שה-DNS במשרד מחזיר את הכתובת הפרטית (למשל דרך DNS Private Resolver).');
Q('B', 'אחרי יצירת Private endpoint ל-blob, מכונה ב-VNet עדיין מקבלת כתובת ציבורית כשהיא פותרת את שם החשבון. מה חסר?',
  ['קישור של האזור privatelink.blob.core.windows.net ל-VNet של המכונה, עם רשומת A לחשבון', 'Service endpoint על ה-subnet', 'NSG שמתיר 443 יוצא', 'Public IP למכונה'], 0,
  'השם הציבורי מפנה ב-CNAME ל-privatelink. רק רשת שמקושרת לאזור הפרטי מקבלת את הכתובת הפרטית.');
Q('B', 'משתמשי דומיין צריכים לקרוא ולכתוב קבצים ב-share של Azure Files עם זהות AD, בלי לשנות הרשאות NTFS. איזה תפקיד ברמת ה-share מקצים להם?',
  ['Storage File Data SMB Share Contributor', 'Storage File Data SMB Share Elevated Contributor', 'Storage Account Contributor', 'Storage Blob Data Contributor'], 0,
  'Contributor נותן קריאה, כתיבה ומחיקה. Elevated Contributor מוסיף שינוי הרשאות NTFS. Storage Account Contributor הוא תפקיד ניהול ולא נותן גישה לקבצים עם זהות.');
Q('B', 'עובדים מהבית לא מצליחים למפות share של Azure Files. מהמשרד, דרך VPN, זה עובד. מה הסיבה הסבירה?',
  ['ספק האינטרנט הביתי חוסם יציאה בפורט TCP 445', 'Azure Files דורש תמיד ExpressRoute', 'ה-share מוגדר כ-NFS', 'חסר להם Storage Blob Data Reader'], 0,
  'SMB עובד בפורט 445, שספקי אינטרנט רבים חוסמים. הפתרונות: VPN, ExpressRoute, או Azure File Sync לשרת מקומי.');
Q('B', 'blob הועבר ל-Archive לפני 20 יום. מה נכון?',
  ['כדי לקרוא אותו צריך rehydrate ל-Hot או ל-Cool, ושינוי שכבה או מחיקה עכשיו יחויבו כמחיקה מוקדמת', 'אפשר לקרוא אותו מיד, בעלות גבוהה יותר', 'אחרי 30 יום הוא חוזר אוטומטית ל-Cool', 'Archive זמין רק בחשבונות Premium'], 0,
  'Archive הוא offline, וקריאה דורשת rehydrate (עד 15 שעות ב-Standard). התקופה המינימלית ב-Archive היא 180 יום, ויציאה מוקדמת מחויבת.');
Q('B', 'בחשבון הוגדר כלל מחזור החיים שבפלט. מה המצב של blob בשם app-0101.log במיכל logs, שלא שונה 120 יום?',
  ['הוא בשכבת Archive, ויימחק כשיעברו 365 יום מהשינוי האחרון', 'הוא נמחק', 'הוא ב-Cool, כי כלל Archive חל רק על blobs ב-Hot', 'הכלל לא חל עליו'], 0,
  'הכלל חל על block blobs במיכל logs. אחרי 30 יום הוא עבר ל-Cool, אחרי 90 ל-Archive, ואחרי 365 יימחק.',
  { code: `{
  "rules": [{
    "name": "logs-retention",
    "enabled": true,
    "type": "Lifecycle",
    "definition": {
      "filters": { "blobTypes": ["blockBlob"], "prefixMatch": ["logs/"] },
      "actions": { "baseBlob": {
        "tierToCool":    { "daysAfterModificationGreaterThan": 30 },
        "tierToArchive": { "daysAfterModificationGreaterThan": 90 },
        "delete":        { "daysAfterModificationGreaterThan": 365 }
      } }
    }
  }]
}` });
Q('B', 'רוצים כלל מחזור חיים שמעביר ל-Cool blobs שלא נקראו 60 יום. מה צריך להפעיל קודם?',
  ['Last access time tracking בחשבון', 'Blob versioning', 'Change feed', 'Hierarchical namespace'], 0,
  'תנאי <code>daysAfterLastAccessTimeGreaterThan</code> דורש מעקב אחרי זמן הגישה האחרון. בלי זה Azure לא יודע מתי blob נקרא.');
Q('B', 'מיכל שלם נמחק בטעות לפני שעתיים. איזו הגדרה, אם הופעלה מראש, מאפשרת לשחזר אותו?',
  ['Container soft delete', 'Blob versioning', 'Blob soft delete בלבד', 'Change feed'], 0,
  'Container soft delete שומר מיכלים שנמחקו לתקופה שהוגדרה. Blob soft delete ו-versioning מגינים על blobs בודדים, ולא על מחיקת מיכל שלם.');
Q('B', 'מגדירים Object replication מהחשבון stsrc לחשבון stdst. אילו שתיים נדרשות? (בחרו שתיים)',
  ['Blob versioning בשני החשבונות', 'Change feed בחשבון המקור', 'שני החשבונות באותו אזור', 'Hierarchical namespace בשני החשבונות', 'Private endpoint בין החשבונות'], [0, 1],
  'Object replication דורש versioning במקור וביעד ו-change feed במקור. הוא עובד גם בין אזורים, ולא נתמך בחשבונות עם hierarchical namespace.');
Q('B', 'מגדירים customer-managed keys להצפנת חשבון אחסון, עם מפתח ב-Key Vault. מה הכספת חייבת?',
  ['Soft delete ו-Purge protection מופעלים', 'SKU Premium', 'Private endpoint', 'להיות באותה קבוצת משאבים כמו החשבון'], 0,
  'כדי שמפתח לא יימחק בטעות ויהפוך את הנתונים לבלתי קריאים, נדרשים soft delete ו-purge protection בכספת.');
Q('B', 'סקריפט לילי מעתיק קבצים ל-Blob עם AzCopy, מתוך מכונה שיש לה Managed Identity. איך מומלץ לאמת?',
  ['להתחבר ב-AzCopy עם ה-Managed Identity של המכונה, ולתת לזהות Storage Blob Data Contributor', 'מפתח החשבון בשורת הפקודה', 'SAS עם תוקף של שנה בתוך הסקריפט', 'Reader על החשבון'], 0,
  'Managed Identity חוסך סודות בקוד. הזהות צריכה תפקיד data לכתיבה. Reader הוא תפקיד ניהול בלבד.');
Q('B', 'מכונה ב-subnet בשם snet-app, באותה VNet, מקבלת <code>403 AuthorizationFailure</code> מהחשבון שבפלט. מה הפתרון המתאים?',
  ['Service endpoint ל-Microsoft.Storage על snet-app, וכלל VNet ל-snet-app בחשבון', 'לשנות את defaultAction ל-Allow', 'להוסיף כלל IP עם הכתובת הפרטית של המכונה', 'להקצות למכונה Storage Account Contributor'], 0,
  'החשבון מתיר רק IP ציבורי אחד ואת snet-web. כללי IP לא מקבלים כתובות פרטיות. מוסיפים את snet-app כמו snet-web, או משתמשים ב-Private endpoint.',
  { code: `{
  "name": "stfinance",
  "publicNetworkAccess": "Enabled",
  "networkRuleSet": {
    "defaultAction": "Deny",
    "bypass": "AzureServices",
    "ipRules": [ { "action": "Allow", "ipAddressOrRange": "203.0.113.10" } ],
    "virtualNetworkRules": [
      { "action": "Allow", "id": "/subscriptions/.../virtualNetworks/vnet-prod/subnets/snet-web" }
    ]
  }
}` });
Q('B', 'בחשבון כובתה האפשרות Allow storage account key access. אילו שתי שיטות אימות עדיין עובדות? (בחרו שתיים)',
  ['Microsoft Entra ID עם תפקיד data', 'User delegation SAS', 'Account SAS', 'Service SAS שנחתם ב-key2', 'Connection string עם AccountKey'], [0, 1],
  'כשגישה עם מפתח כבויה, כל מה שנחתם במפתח נדחה. נשארים Entra ID ו-User delegation SAS, שנחתם עם Entra.');
Q('B', 'מה עונה על דרישה 1?',
  ['Immutable storage עם time-based retention של 7 שנים על המיכל', 'Blob soft delete ל-7 שנים', 'כלל מחזור חיים שמוחק אחרי 7 שנים', 'נעילת CanNotDelete על החשבון'], 0,
  'רק immutable storage (WORM) מונע שינוי ומחיקה של blobs. CanNotDelete חל על control plane ולא מונע מחיקת blob, ו-soft delete מוגבל ל-365 יום.', { caseId: 'litware' });
Q('B', 'מה עונה על דרישה 2 בעלות הנמוכה ביותר?',
  ['כלל מחזור חיים שמעביר ל-Archive אחרי 90 יום מהשינוי האחרון', 'העברה ידנית ל-Cool מדי חודש', 'חשבון Premium block blob', 'כלל מחזור חיים שמוחק אחרי 90 יום'], 0,
  'Archive הוא השכבה הזולה ביותר לאחסון, והדרישה מאפשרת להמתין שעות ל-rehydrate. מחיקה סותרת את דרישה 1.', { caseId: 'litware' });

/* ============================== C: compute (21 + 3) ============================== */
Q('C', 'צוות פרס תבנית ARM לקבוצה RG-APP במצב Complete. בתבנית יש רק מכונה אחת, ובקבוצה היו גם חשבון אחסון ו-Load Balancer. מה קרה להם?',
  ['הם נמחקו, כי Complete מוחק משאבים שלא מופיעים בתבנית', 'הם לא השתנו', 'הם הועברו לקבוצה חדשה', 'הפריסה נכשלה'], 0,
  'במצב Incremental (ברירת המחדל) משאבים שלא בתבנית לא משתנים. במצב Complete הם נמחקים, אלא אם נעילה מונעת זאת.');
Q('C', 'לפני פריסה של קובץ Bicep לייצור, רוצים לראות אילו משאבים ייווצרו, ישתנו או יימחקו, בלי לבצע שינוי. איזו פקודה?',
  ['az deployment group what-if', 'az deployment group validate', 'az bicep build', 'az deployment group export'], 0,
  'validate בודק שהתבנית תקינה ותתקבל, אבל לא מראה מה ישתנה. what-if מציג את ההבדלים מול המצב הקיים.');
Q('C', 'קיבלתם תבנית ARM ב-JSON ורוצים להמשיך לתחזק אותה כ-Bicep. מה הדרך?',
  ['az bicep decompile --file azuredeploy.json', 'az bicep build --file azuredeploy.json', 'az deployment group export', 'לשנות את סיומת הקובץ ל-.bicep'], 0,
  'decompile ממיר JSON ל-Bicep. build עושה את ההפך: מקמפל Bicep ל-JSON.');
Q('C', 'פורסים את הקובץ שבפלט בלי פרמטרים לקבוצה RG-DATA, שנמצאת ב-northeurope. מה נכון?',
  ['נוצר חשבון StorageV2 ב-northeurope עם Standard_LRS, והפלט הוא כתובת ה-blob שלו', 'הפריסה נכשלת כי חסר שם לחשבון', 'החשבון נוצר ב-westeurope', 'אם מעבירים skuName=Standard_ZRS, החשבון ייווצר ב-ZRS'], 0,
  'location מקבל כברירת מחדל את אזור הקבוצה, skuName מקבל Standard_LRS, והשם נבנה עם uniqueString. @allowed חוסם ערכים שלא ברשימה, ולכן Standard_ZRS ייכשל.',
  { code: `param location string = resourceGroup().location
@allowed([ 'Standard_LRS', 'Standard_GRS' ])
param skuName string = 'Standard_LRS'

resource sa 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'st\${uniqueString(resourceGroup().id)}'
  location: location
  sku: { name: skuName }
  kind: 'StorageV2'
}

output blobEndpoint string = sa.properties.primaryEndpoints.blob` });
Q('C', 'איזו פריסה מקבלת SLA של 99.99% לזמינות מכונות?',
  ['שתי מכונות או יותר, ב-Availability zones שונות באותו אזור', 'שתי מכונות ב-Availability set', 'מכונה אחת עם Premium SSD', 'מכונה אחת עם Ultra Disk'], 0,
  '99.99% לשתי מכונות ומעלה בשני zones לפחות. Availability set נותן 99.95%, ומכונה בודדת עם Premium SSD נותנת 99.9%.');
Q('C', 'מכונות ב-Availability set עם 5 update domains. מה קורה בזמן תחזוקה מתוכננת של הפלטפורמה?',
  ['רק update domain אחד מופעל מחדש בכל פעם', 'כל המכונות מופעלות מחדש יחד', 'המכונות עוברות לאזור אחר', 'רק המכונות ב-fault domain 0 מושפעות'], 0,
  'Update domains מגדירים קבוצות שמתוחזקות אחת אחרי השנייה, כך שתמיד חלק מהמכונות זמינות. Fault domains מפרידים חומרה, חשמל ורשת.');
Q('C', 'שינוי גודל של מכונה פועלת ל-Standard_E8s_v5 נכשל, כי הגודל לא זמין באשכול החומרה הנוכחי. מה עושים?',
  ['Deallocate למכונה, שינוי גודל, ואז הפעלה', 'Redeploy ואז שינוי גודל בלי לעצור', 'יוצרים snapshot ומשנים לו גודל', 'מגישים בקשה להגדלת מכסה'], 0,
  'כשהמכונה deallocated, Azure יכול להקצות אותה מחדש על אשכול שתומך בגודל המבוקש.');
Q('C', 'אפליקציה שמרה קבצים בדיסק D: (Temporary storage) של מכונת Windows. אחרי Stop (deallocate) והפעלה, הקבצים נעלמו. למה?',
  ['ה-temp disk זמני, והתוכן שלו נמחק כשהמכונה עוברת מארח, למשל ב-deallocate', 'Azure Backup מחק אותם', 'נעילת ReadOnly מחקה אותם', 'BitLocker נעל את הדיסק'], 0,
  'ה-temp disk נמצא על המארח הפיזי. ב-deallocate, ב-redeploy או במעבר מארח התוכן שלו אובד. לא שומרים עליו נתונים.');
Q('C', 'נדרש שגם ה-temp disk וה-cache של הדיסקים יוצפנו. מה מפעילים?',
  ['Encryption at host, אחרי רישום היכולת EncryptionAtHost במינוי', 'Customer-managed keys על הדיסקים בלבד', 'Storage Service Encryption, שכבר מופעל כברירת מחדל', 'TLS 1.2 על המכונה'], 0,
  'SSE מצפין את הדיסקים המנוהלים, אבל לא את ה-temp disk ואת ה-cache. Encryption at host מצפין גם אותם.');
Q('C', 'מעבירים מכונה מ-westeurope ל-swedencentral. באיזה שירות משתמשים?',
  ['Azure Resource Mover או Azure Site Recovery', 'az resource move', 'VNet peering בין האזורים', 'שינוי ה-location של המכונה בפורטל'], 0,
  'az resource move מעביר בין קבוצות משאבים ומינויים, לא בין אזורים. מעבר אזור דורש שכפול לאזור היעד.');
Q('C', 'ב-Scale Set הוגדר autoscale: מינימום 2, מקסימום 6, ברירת מחדל 2. הכלל: Percentage CPU ממוצע מעל 70% במשך 10 דקות מוסיף מכונה אחת. ה-CPU נשאר 90% במשך שעתיים. כמה מכונות יהיו?',
  ['6', '2', '12', '7'], 0,
  'הכלל ממשיך להוסיף מכונות כל עוד התנאי מתקיים, אחרי כל cooldown, אבל לא מעבר למקסימום שהוגדר.');
Q('C', 'Custom Script Extension נכשל עם "failed to download file". הסקריפט נמצא ב-blob, והמכונה ב-subnet עם NSG. מה בודקים קודם?',
  ['שהמכונה יכולה להגיע לחשבון האחסון: NSG יוצא, חומת האש של החשבון ותוקף ה-SAS ב-URL', 'שהמכונה בגודל Premium', 'שה-Boot diagnostics פעיל', 'שיש למכונה Public IP'], 0,
  'ההרחבה מורידה את הקבצים מתוך המכונה. חסימה ברשת, חומת אש בחשבון או SAS שפג תוקפו יכשילו את ההורדה.');
Q('C', 'מה הפתרון הישיר לשגיאה שבפלט?',
  ['להגדיל את מכסת standardDSv5Family ב-westeurope ל-12 לפחות, או לבחור גודל ממשפחה עם מכסה פנויה', 'להגדיל רק את Total Regional vCPUs', 'להעביר את המכונה לקבוצת משאבים אחרת', 'לפרוס במצב Complete'], 0,
  'השגיאה מפרטת את המכסה שחורגים ממנה: המשפחה DSv5 באזור. המכסה הכוללת של האזור אינה הבעיה כאן.',
  { code: `ERROR: (OperationNotAllowed) Operation could not be completed as it results in exceeding approved standardDSv5Family Cores quota.
Additional details - Deployment Model: Resource Manager, Location: westeurope, Current Limit: 10,
Current Usage: 8, Additional Required: 4, (Minimum) New Limit Required: 12.` });
Q('C', 'צריך Container Registry אחד שמשוכפל ל-westeurope ול-eastus, כדי שכל אזור ימשוך images מקרוב. איזה SKU?',
  ['Premium', 'Standard', 'Basic', 'כל SKU, עם replication task'], 0,
  'Geo-replication זמין רק ב-ACR Premium, וכך גם private endpoints.');
Q('C', 'ב-Azure Container Instances רצה עבודה חד-פעמית שמסתיימת בקוד 0. הקונטיינר צריך לא לעלות שוב אחרי שהצליח, אבל לעלות שוב אם נכשל. איזו restart policy?',
  ['OnFailure', 'Always', 'Never', 'UnlessStopped'], 0,
  'Always היא ברירת המחדל ומתאימה לשירותים רציפים. Never לא מפעיל שוב גם בכישלון.');
Q('C', 'אפליקציה ב-Azure Container Apps מקבלת בקשות HTTP רק בשעות העבודה. רוצים לא לשלם על מופעים בלילה. מה מגדירים?',
  ['min replicas = 0, עם HTTP scale rule', 'Restart policy = Never', 'App Service plan ברמת Free', 'Availability zones'], 0,
  'Container Apps יכול לרדת לאפס מופעים כשאין תעבורה, ולעלות מחדש לפי כלל scale של HTTP.');
Q('C', 'מה נכון לגבי deployment slots ב-App Service?',
  ['הגדרה שמסומנת deployment slot setting נשארת בסלוט ולא עוברת ב-swap', 'Slots זמינים גם ברמת Basic', 'Swap מוחק את סלוט ה-staging', 'כל סלוט דורש App Service plan נפרד'], 0,
  'Slots זמינים מרמת Standard ורצים על אותו plan. ב-swap מתחלפים התוכן וההגדרות, חוץ מהגדרות שמסומנות slot setting.');
Q('C', 'ממפים את www.contoso.co.il ל-app-orders.azurewebsites.net. אילו שתי רשומות DNS נדרשות? (בחרו שתיים)',
  ['CNAME מ-www ל-app-orders.azurewebsites.net', 'TXT בשם asuid.www עם ה-Custom Domain Verification ID', 'MX ל-app-orders', 'A לכתובת 168.63.129.16', 'NS ל-azure-dns.com'], [0, 1],
  'ה-CNAME מפנה את השם לאפליקציה, ורשומת ה-TXT מוכיחה שהדומיין שייך לכם.');
Q('C', 'App Service plan ברמת Basic B1 צריך לגדול אוטומטית לפי עומס CPU. מה עושים?',
  ['עוברים לרמת Standard ומעלה, שבה זמין autoscale', 'מגדירים autoscale rule ב-B1', 'משנים ל-B3', 'מוסיפים deployment slot'], 0,
  'ב-Basic אפשר להוסיף מופעים רק ידנית, עד 3. autoscale לפי כללים זמין מרמת Standard.');
Q('C', 'אפליקציה ב-App Service צריכה להתחבר לשרת SQL במכונה עם כתובת פרטית ב-VNet. מה מגדירים?',
  ['VNet integration לאפליקציה', 'Private endpoint לאפליקציה', 'Access restrictions', 'Custom domain'], 0,
  'VNet integration מטפל בתעבורה שיוצאת מהאפליקציה אל הרשת. Private endpoint מטפל בתעבורה שנכנסת לאפליקציה.');
Q('C', 'הגדרת אפליקציה היא <code>@Microsoft.KeyVault(SecretUri=...)</code>, והאפליקציה מקבלת את המחרוזת כמו שהיא במקום הסוד. הכספת עובדת עם Azure RBAC. מה חסר, סביר להניח?',
  ['Managed Identity לאפליקציה, עם Key Vault Secrets User על הכספת', 'Key Vault Administrator למשתמש שפרס', 'Private endpoint לאפליקציה', 'Deployment slot'], 0,
  'App Service פותר את ה-reference עם ה-Managed Identity של האפליקציה. בלי זהות, או בלי הרשאה לקרוא את הסוד, הערך לא נפתר.');
Q('C', 'מה עונה על דרישה 3?',
  ['Deployment slot בשם staging, ו-swap לייצור', 'App Service plan נוסף לבדיקות', 'Scale out ל-2 מופעים', 'Backup ו-restore'], 0,
  'סלוט רץ על אותו plan ובאותה תצורה. אחרי בדיקה ב-staging, swap מעביר לייצור בלי השבתה, ואפשר לחזור אחורה ב-swap נוסף.', { caseId: 'litware' });
Q('C', 'מה עונה על דרישה 4?',
  ['Azure Container Apps job עם schedule trigger (cron)', 'Azure Container Instances עם restart policy Always', 'מכונה וירטואלית עם Docker שרצה כל הזמן', 'App Service plan ברמת Premium v3'], 0,
  'Job מתוזמן רץ רק בזמן העבודה ומחויב לפי שימוש. ACI עם Always יפעיל את הקונטיינר שוב ושוב ויחויב כל היום.', { caseId: 'litware' });
Q('C', 'מה עונה על דרישה 5?',
  ['סוד ב-Key Vault, Key Vault reference בהגדרת האפליקציה, ו-Managed Identity לאפליקציה עם Key Vault Secrets User', 'הגדרה שמסומנת deployment slot setting', 'שמירת המחרוזת בקובץ web.config', 'Customer-managed keys לחשבון האחסון'], 0,
  'ההגדרה מכילה רק הפניה לסוד, והאפליקציה קוראת אותו עם הזהות שלה.', { caseId: 'litware' });

/* ============================== D: networking (17 + 2) ============================== */
Q('D', 'צריך subnet ל-50 מכונות, עם כמה שפחות כתובות מבוזבזות. מה הגודל הקטן ביותר שמתאים?',
  ['/26', '/27', '/25', '/28'], 0,
  '‎/26 נותן 64 כתובות, ואחרי 5 השמורות נשארות 59. ‎/27 נותן רק 27 שמישות.');
Q('D', 'spoke1 ו-spoke2 מקושרים כל אחד ל-hub ב-peering. מכונה ב-spoke1 לא מגיעה למכונה ב-spoke2. מה הפתרון?',
  ['peering ישיר בין spoke1 ל-spoke2, או NVA או Azure Firewall ב-hub עם UDR בשני ה-spokes', 'Allow gateway transit על ה-hub', 'NSG שמתיר את התעבורה', 'הגדלת טווח הכתובות של ה-hub'], 0,
  'Peering לא טרנזיטיבי. התעבורה בין spokes צריכה peering משלה, או מעבר דרך מכשיר שמנתב ב-hub.');
Q('D', 'ה-spoke צריך להשתמש ב-VPN Gateway שנמצא ב-hub כדי להגיע למשרד. אילו שתי הגדרות נדרשות? (בחרו שתיים)',
  ['Allow gateway transit ב-peering של ה-hub', 'Use remote gateways ב-peering של ה-spoke', 'VPN Gateway נוסף ב-spoke', 'Service endpoint ל-GatewaySubnet', 'UDR עם next hop Internet'], [0, 1],
  'ה-hub מאשר שימוש ב-gateway שלו, וה-spoke מבקש להשתמש ב-gateway המרוחק. בלי שני הצדדים נתיבי ה-VPN לא יגיעו ל-spoke.');
Q('D', 'לפי כללי ה-NSG שבפלט, מנהל מהכתובת 203.0.113.25 מנסה להתחבר ב-SSH. מה התוצאה?',
  ['נחסם בכלל Deny-SSH-All, כי עדיפות 200 נבדקת לפני 300', 'עובר בכלל Allow-SSH-Admins, כי כלל ספציפי גובר', 'עובר בכלל AllowVnetInBound', 'נחסם בכלל DenyAllInBound'], 0,
  'כללים נבדקים לפי עדיפות, מהמספר הנמוך. הכלל הראשון שמתאים קובע. כדי שהמנהלים יעברו, ה-Allow צריך עדיפות נמוכה מ-200.',
  { code: `Priority  Name               Source          DestPort  Access
--------  -----------------  --------------  --------  ------
100       Allow-HTTPS        Internet        443       Allow
200       Deny-SSH-All       *               22        Deny
300       Allow-SSH-Admins   203.0.113.0/24  22        Allow
65000     AllowVnetInBound   VirtualNetwork  *         Allow
65500     DenyAllInBound     *               *         Deny` });
Q('D', 'NSG על ה-subnet מתיר 443 נכנס מהאינטרנט. על ה-NIC של המכונה יש NSG נוסף בלי כללים מותאמים. האם 443 מהאינטרנט יגיע למכונה?',
  ['לא. ה-NSG של ה-NIC נבדק אחרי ה-subnet, וכלל DenyAllInBound שלו חוסם', 'כן, כי ה-subnet מתיר', 'כן, כי NSG בלי כללים מותאמים לא נבדק', 'רק אם יש למכונה Public IP מסוג Standard'], 0,
  'בכניסה נבדק ה-NSG של ה-subnet ואחריו של ה-NIC, ושניהם צריכים להתיר. NSG בלי כללים מותאמים עדיין מכיל את כללי ברירת המחדל.');
Q('D', 'מה נכון לגבי Application Security Groups?',
  ['כל כרטיסי הרשת ב-ASG חייבים להיות באותה VNet', 'ASG מחליף את הצורך ב-NSG', 'ASG יכול להכיל כתובות IP חיצוניות', 'ASG חל רק על תעבורה יוצאת'], 0,
  'ASG מקבץ כרטיסי רשת לפי תפקיד, ומשמש כמקור או יעד בכללי NSG. הכרטיסים צריכים להיות באותה VNet.');
Q('D', 'הוגדר UDR עם next hop VirtualAppliance לכתובת של NVA. התעבורה מגיעה ל-NVA אבל לא ממשיכה. אילו שתיים צריך לבדוק? (בחרו שתיים)',
  ['IP forwarding מופעל על כרטיס הרשת של ה-NVA ב-Azure', 'ניתוב (IP forwarding) מופעל בתוך מערכת ההפעלה של ה-NVA', 'ל-NVA יש Public IP מסוג Standard', 'ה-NVA נמצא ב-Availability set', 'אין NSG על ה-GatewaySubnet'], [0, 1],
  'Azure זורק חבילות שלא מיועדות לכתובת של ה-NIC, אלא אם IP forwarding מופעל עליו. גם מערכת ההפעלה צריכה להעביר חבילות.');
Q('D', 'לפי הנתיבים האפקטיביים שבפלט, לאן תנותב חבילה ליעד 10.2.5.20?',
  ['ל-VirtualAppliance בכתובת 10.1.0.4, כי 10.2.5.0/24 הוא הנתיב הספציפי ביותר', 'ל-VNetPeering, כי נתיבי מערכת גוברים על UDR', 'ל-Internet', 'החבילה תיזרק'], 0,
  'קודם נבחרת הקידומת הספציפית ביותר. רק בקידומות זהות UDR גובר על BGP ועל נתיבי מערכת.',
  { code: `Source   State   Address Prefix   Next Hop Type     Next Hop IP
-------  ------  ---------------  ----------------  -----------
Default  Active  10.1.0.0/16      VnetLocal
Default  Active  10.2.0.0/16      VNetPeering
User     Active  10.2.5.0/24      VirtualAppliance  10.1.0.4
Default  Active  0.0.0.0/0        Internet` });
Q('D', 'מה הדרישה ברשת לפריסת Azure Bastion?',
  ['subnet בשם AzureBastionSubnet, בגודל ‎/26 או גדול יותר', 'subnet בשם GatewaySubnet בגודל ‎/27', 'Public IP לכל מכונה', 'Service endpoint ל-Microsoft.Network'], 0,
  'Bastion נפרס ל-subnet ייעודי בשם הזה בדיוק, והמכונות לא צריכות כתובת ציבורית.');
Q('D', 'מנהלים רוצים להתחבר למכונות דרך Bastion עם לקוח ה-SSH או ה-RDP המקומי שלהם (native client). מה ה-SKU המינימלי?',
  ['Standard', 'Basic', 'Developer', 'כל SKU'], 0,
  'חיבור עם native client זמין מ-Standard ומעלה. Basic ו-Developer מתחברים רק דרך הדפדפן.');
Q('D', 'מה נכון ל-Private endpoint ולא ל-Service endpoint?',
  ['נגיש ממשרד מקומי דרך VPN או ExpressRoute', 'מוגדר על subnet ומתיר את כל החשבונות של השירות', 'בחינם', 'השירות רואה את התעבורה בכתובת הציבורית שלו'], 0,
  'Private endpoint הוא כתובת פרטית ב-VNet, ולכן נגיש מכל מקום שמגיע לרשת. Service endpoint חל רק על תעבורה מה-subnet שהוגדר.');
Q('D', 'VNet מקושרת לאזור פרטי corp.internal עם auto-registration. מנסים לקשר אותה גם לאזור lab.internal עם auto-registration. מה יקרה?',
  ['הקישור ייכשל: לכל VNet יכול להיות רק אזור רישום אחד', 'המכונות יירשמו בשני האזורים', 'הקישור הקודם יוסר אוטומטית', 'זה אפשרי רק אם האזורים באותה קבוצת משאבים'], 0,
  'אפשר לקשר VNet להרבה אזורים פרטיים לצורך פתרון שמות, אבל רק לאחד מהם עם auto-registration.');
Q('D', 'ב-VNet מוגדרים שרתי DNS מותאמים (בקרי דומיין). מכונות לא פותרות שמות של Private endpoints, למרות שהאזור הפרטי מקושר ל-VNet. מה הפתרון?',
  ['להגדיר בשרתי ה-DNS העברה (forwarder) ל-168.63.129.16 עבור אזורי privatelink', 'להסיר את הקישור של האזור הפרטי', 'להוסיף Public IP לבקרי הדומיין', 'להפעיל Service endpoint'], 0,
  'רק ה-DNS של Azure (‏168.63.129.16) מכיר את האזורים הפרטיים. שרת DNS מותאם צריך להעביר אליו את השאילתות האלה.');
Q('D', 'נוצרה מכונה עם Public IP מסוג Standard, בלי NSG בכלל. האם אפשר להתחבר אליה ב-RDP מהאינטרנט?',
  ['לא. Public IP מסוג Standard סגור לכניסה עד ש-NSG מתיר את התעבורה', 'כן, כי אין NSG שחוסם', 'כן, אבל רק בפורט 3389', 'רק אם המכונה ב-Availability zone'], 0,
  'Standard SKU הוא secure by default. כדי לאפשר תעבורה נכנסת חייב להיות NSG עם כלל Allow.');
Q('D', 'כל השרתים מאחורי Load Balancer מסוג Standard מסומנים כלא תקינים, אבל האפליקציה עונה כשבודקים מתוך הרשת. ב-NSG של ה-subnet יש כלל Deny לכל התעבורה הנכנסת בעדיפות 4000. מה חסר?',
  ['כלל שמתיר את ה-service tag AzureLoadBalancer לפורט ה-probe, בעדיפות נמוכה מ-4000', 'Public IP לכל שרת', 'Session persistence', 'Outbound rule'], 0,
  'בדיקות ה-probe מגיעות מ-168.63.129.16. הכלל AllowAzureLoadBalancerInBound בעדיפות 65001 לא נבדק, כי ה-Deny ב-4000 קודם לו.');
Q('D', 'מה המסקנה מהפלט?',
  ['כלל בשם Deny-SSH-Internet באחד ה-NSGs בדרך חוסם SSH מהכתובת 198.51.100.77', 'השירות sshd לא פועל במכונה', 'UDR שולח את התעבורה ל-NVA', 'אין למכונה Public IP'], 0,
  'IP flow verify בודק רק כללי NSG, ומחזיר את הכלל שהחליט. הוא לא בודק את מערכת ההפעלה או את הניתוב.',
  { code: `PS /home/shimi> az network watcher test-ip-flow -g RG-APP --vm vm-web01 --direction Inbound --protocol TCP --local 10.10.1.4:22 --remote 198.51.100.77:50000
{
  "access": "Deny",
  "ruleName": "securityRules/Deny-SSH-Internet"
}` });
Q('D', 'נוצר ב-Azure DNS אזור ציבורי contoso.co.il, אבל השמות בו לא נפתרים מהאינטרנט. מה חסר?',
  ['לעדכן אצל רשם הדומיין את רשומות ה-NS לשרתי Azure DNS שהוקצו לאזור', 'לקשר את האזור ל-VNet', 'להוסיף רשומת SOA', 'להפעיל auto-registration'], 0,
  'האינטרנט מגיע לאזור דרך האצלה. כל עוד הרשם מפנה לשרתי השמות הקודמים, האזור ב-Azure לא נשאל.');
Q('D', 'מה מקיים את דרישה 3?',
  ['Azure Bastion ב-AzureBastionSubnet ב-vnet-hub', 'Public IP למכונות, עם NSG שמתיר 22 ו-3389 מכל מקום', 'Service endpoint', 'Load Balancer ציבורי עם inbound NAT rules'], 0,
  'Bastion נותן RDP ו-SSH מהדפדפן בלי כתובות ציבוריות על המכונות, ומגיע גם למכונות ברשתות מקושרות ב-peering.', { caseId: 'fabrikam' });
Q('D', 'אילו שתי הגדרות peering נדרשות לדרישה 4? (בחרו שתיים)',
  ['Allow gateway transit ב-peering מ-vnet-hub ל-vnet-ops', 'Use remote gateways ב-peering מ-vnet-ops ל-vnet-hub', 'Allow gateway transit ב-peering מ-vnet-ops ל-vnet-hub', 'Peering בין vnet-ops ל-vnet-bi', 'VPN Gateway נוסף ב-vnet-ops'], [0, 1],
  'ה-hub מתיר שימוש ב-gateway שלו, וה-spoke משתמש ב-gateway המרוחק.', { caseId: 'fabrikam' });

/* ============================== E: monitor and maintain (13 + 1) ============================== */
Q('E', 'צריך לשמור את פעולות הניהול במינוי (Activity log) שנתיים, ולהריץ עליהן שאילתות. מה עושים?',
  ['Diagnostic setting ברמת המינוי שמעביר את ה-Activity log ל-Log Analytics workspace עם retention מתאים', 'שום דבר. Activity log נשמר שנתיים', 'מפעילים Azure Advisor', 'מייצאים ידנית כל 90 יום'], 0,
  'Activity log נשמר בפלטפורמה 90 יום. לשמירה ארוכה ולשאילתות מעבירים אותו ל-workspace או לחשבון אחסון.');
Q('E', 'צוות האבטחה רוצה לראות מי קרא blobs בחשבון אחסון, אבל בטבלה StorageBlobLogs אין נתונים. מה חסר?',
  ['Diagnostic setting על blobServices/default עם הקטגוריה StorageRead, שנשלח ל-workspace', 'Metric alert על Transactions', 'Activity log alert', 'VM insights'], 0,
  'Resource logs לא נשמרים בלי Diagnostic setting. בחשבון אחסון הוא מוגדר על השירות (blobServices/default) ולא על החשבון.');
Q('E', 'כלל התראה בודק Percentage CPU, Average, מעל 90, בחלון של 15 דקות. ה-CPU קופץ ל-100% למשך 3 דקות כל רבע שעה, ואין התראות. מה השינוי המתאים ביותר?',
  ['Aggregation של Maximum וחלון קצר יותר, למשל 5 דקות', 'הורדת הסף ל-40', 'שינוי החומרה ל-Sev0', 'הוספת Action group'], 0,
  'ממוצע על 15 דקות מחליק קפיצות של 3 דקות. Maximum בחלון קצר רואה אותן. הורדת הסף תגרום להתראות מיותרות.');
Q('E', 'התראה מופעלת (רואים אותה ב-Alerts), אבל המייל לא מגיע לצוות. ב-Action group הנמען במצב Disabled. מה עושים?',
  ['מפעילים מחדש את הנמען (enable receiver). כך קורה בדרך כלל אחרי Unsubscribe', 'יוצרים כלל התראה חדש', 'מגדילים את חלון ההערכה', 'מוסיפים Alert processing rule שמשתיק'], 0,
  'נמען שביטל מינוי עובר ל-Disabled ונשאר כך עד שמפעילים אותו מחדש ב-Action group.');
Q('E', 'בכל מוצאי שבת יש חלון תחזוקה של שעתיים, ובו מתקבלות עשרות התראות מיותרות. איך משתיקים אותן בלי לכבות את הכללים?',
  ['Alert processing rule עם suppression ולוח זמנים חוזר', 'Action group בלי נמענים', 'Disable לכל כלל לפני התחזוקה', 'Azure Policy'], 0,
  'Alert processing rules משתיקים התראות בהיקף ובזמן שמגדירים, בלי לגעת בכללים עצמם.');
Q('E', 'שלוש מכונות אמורות לדווח ל-workspace: vm-app01, vm-app02 ו-vm-app03. לפי הפלט, מה השלב הבא הנכון?',
  ['לבדוק ב-vm-app03 שהסוכן AMA מותקן, ושיש לה שיוך ל-DCR שהיעד שלו הוא ה-workspace הזה', 'להגדיל את ה-retention של ה-workspace', 'להוסיף Diagnostic setting למכונה', 'למחוק וליצור מחדש את ה-workspace'], 0,
  'vm-app03 לא מופיעה בכלל, כלומר הנתונים שלה לא מגיעים לכאן. בודקים את השרשרת: סוכן, שיוך ל-DCR, ויעד ה-DCR.',
  { code: `Heartbeat
| where TimeGenerated > ago(30m)
| summarize LastSeen = max(TimeGenerated) by Computer

Computer    LastSeen
----------  --------------------
vm-app01    2026-10-25T07:59:00Z
vm-app02    2026-10-25T07:59:00Z` });
Q('E', 'מה נדרש כדי שמכונה תשלח מוני ביצועים ל-Log Analytics עם Azure Monitor Agent? (בחרו שלוש)',
  ['ההרחבה Azure Monitor Agent על המכונה', 'Data collection rule עם מוני הביצועים ויעד ה-workspace', 'שיוך (association) של המכונה ל-DCR', 'Log Analytics agent (MMA)', 'Public IP למכונה'], [0, 1, 2],
  'הסוכן אוסף, ה-DCR מגדיר מה ולאן, והשיוך מחבר ביניהם. MMA הוצא משימוש באוגוסט 2024.');
Q('E', 'מנסים להגן על מכונה ב-northeurope עם Recovery Services vault ב-westeurope, והמכונה לא מופיעה ברשימה לבחירה. למה?',
  ['הכספת חייבת להיות באותו אזור כמו המכונה', 'המכונה צריכה Public IP', 'הכספת צריכה להיות ב-GRS', 'מכונות מגבים רק ב-Backup vault'], 0,
  'גיבוי מכונות נעשה לכספת באותו אזור. למכונות באזור אחר יוצרים כספת שם.');
Q('E', 'רוצים לגבות Azure Blobs (operational backup) ודיסקים מנוהלים. איזו כספת?',
  ['Backup vault', 'Recovery Services vault', 'Key Vault', 'Log Analytics workspace'], 0,
  'Azure Disks ו-Azure Blobs מגובים ב-Backup vault. מכונות, Azure Files ו-SQL בתוך מכונה מגובים ב-Recovery Services vault.');
Q('E', 'משתמש מחק קובץ אחד במכונה מגובה. מה הדרך המהירה לשחזר רק אותו?',
  ['File recovery מנקודת שחזור: מחברים אותה כדיסק עם סקריפט ומעתיקים את הקובץ', 'שחזור המכונה כולה כמכונה חדשה', 'Replace existing disks', 'Failover ב-Azure Site Recovery'], 0,
  'File recovery מאפשר לגלוש לנקודת השחזור ולהעתיק קבצים, בלי לשחזר את כל המכונה.');
Q('E', 'רוצים לבדוק את תוכנית ההתאוששות ב-Azure Site Recovery בלי להשפיע על הייצור ובלי לעצור את השכפול. מה מריצים?',
  ['Test failover לרשת מבודדת', 'Planned failover', 'Unplanned failover', 'Commit'], 0,
  'Test failover מעלה עותקים ברשת שבוחרים (מומלץ מבודדת), והשכפול ממשיך. בסיום מנקים את הבדיקה.');
Q('E', 'צריך מעקב רציף אחרי זמינות וזמן תגובה בין מכונת אפליקציה לשרת מסד נתונים, עם התראה כשאחוז הכשלונות עולה. איזה כלי?',
  ['Connection monitor ב-Network Watcher', 'IP flow verify', 'Next hop', 'Packet capture'], 0,
  'Connection monitor בודק באופן רציף ומתעד מגמות. IP flow verify ו-Next hop הם בדיקות נקודתיות.');
Q('E', 'גיבוי של מכונה נכשל עם השגיאה שבפלט. מה בודקים?',
  ['יציאה מהמכונה לשירותי AzureBackup ו-Storage ב-443 (NSG, UDR, חומת אש)', 'שהמכונה בגודל Premium', 'שה-Activity log מופעל', 'שהכספת ב-LRS'], 0,
  'הרחבת ה-snapshot צריכה לצאת לשירותי Azure. חסימה יוצאת ב-NSG, או ניתוב דרך firewall שחוסם, מכשילים את הגיבוי.',
  { code: `"errorDetails": [{
  "errorCode": "ExtensionSnapshotFailedNoNetwork",
  "errorString": "Snapshot operation failed due to no network connectivity on the virtual machine"
}]` });
Q('E', 'איך מגדירים את כלל ההתראה לדרישה 5?',
  ['Metric alert על Percentage CPU עם Maximum מעל 90 בחלון של 5 דקות, ו-Action group עם המייל של ה-NOC', 'Metric alert עם Average מעל 90 בחלון של שעה', 'Activity log alert על Restart Virtual Machine', 'Log search alert על הטבלה Heartbeat'], 0,
  'הדרישה כוללת קפיצות קצרות, ולכן Maximum בחלון קצר. ממוצע על שעה יחליק אותן.', { caseId: 'fabrikam' });

/* ============================== challenges ============================== */
/* Scenario challenges, five per domain. They are not part of the 100-question exam (so its weights
   stay as they are): they have their own practice mode, with explanations and retry. */
const CHQS = [], chseq = { A: 0, B: 0, C: 0, D: 0, E: 0 };
function C(d, q, opts, ans, why, x) {
  x = x || {}; chseq[d]++;
  const a = [].concat(ans);
  CHQS.push({ id: 'X' + d + chseq[d], d, t: a.length > 1 ? 'multi' : 'single', q, opts, a, why, code: x.code || null, caseId: null, pick: a.length, ch: true });
}
C('A', 'למשתמש יש Contributor על Resource group, והוא מקבל שגיאה כשהוא מנסה לתת לעמית הרשאת Reader על אותו RG. למה?',
  ['Contributor לא כולל Microsoft.Authorization/roleAssignments/write. צריך Owner, User Access Administrator או Role Based Access Control Administrator', 'ההרשאה עוד לא התעדכנה, מחכים 24 שעות', 'אפשר לתת הרשאות רק ברמת Subscription', 'לעמית אין רישיון Entra ID P1'], 0,
  'Contributor מנהל משאבים אבל לא גישה. הקצאת תפקידים דורשת הרשאה על Microsoft.Authorization. התפקיד RBAC Administrator מאפשר גם להגביל אילו תפקידים מותר להקצות.');
C('A', 'הוקצתה Policy עם אפקט Deny שדורשת tag בשם CostCenter. מה קורה למשאבים שכבר קיימים בלי ה-tag?',
  ['הם נמחקים', 'הם מסומנים Non-compliant וממשיכים לעבוד. Deny חוסם רק יצירה ועדכון', 'הם מקבלים את ה-tag אוטומטית', 'הם נעצרים עד שמוסיפים tag'], 1,
  'Deny פועל על בקשות חדשות. כדי לתקן משאבים קיימים משתמשים באפקט Modify עם Remediation task, שמוסיף את ה-tag.');
C('A', 'על Resource group של Storage account הוחל ReadOnly lock. אפליקציה שקוראת את מפתחות החשבון התחילה להיכשל. למה?',
  ['ReadOnly חוסם את פעולת listKeys, שהיא בקשת POST', 'ה-lock מוחק את המפתחות', 'ה-lock משבית את ה-Storage account', 'ה-lock חוסם את כל פעולות הקריאה ב-Blob'], 0,
  'ReadOnly lock חוסם כל פעולה ב-management plane שאינה GET. רשימת המפתחות היא POST, ולכן נחסמת. Delete lock לא היה פוגע בזה.');
C('A', 'רוצים קבוצה שכל עובד שה-department שלו Sales יצטרף אליה ויוסר ממנה אוטומטית. מה צריך?',
  ['קבוצה רגילה ו-Logic App', 'Administrative unit', 'Access package', 'קבוצה עם Dynamic membership והכלל user.department -eq "Sales". דורש רישיון Entra ID P1'], 3,
  'קבוצה דינמית מחושבת מחדש כשמאפיין משתנה. אי אפשר להוסיף אליה חברים ידנית. הדרישה לרישיון P1 מופיעה הרבה בשאלות הבחינה.');
C('A', 'הוגדר Budget עם התראה ב-100%. ההוצאה עברה את הסכום, והמשאבים ממשיכים לרוץ. למה?',
  ['ההתראה נכשלה', 'Budget רק מתריע. כדי לעצור משאבים מחברים Action group לאוטומציה, למשל Runbook שמכבה VMs', 'ה-Budget מוגדר על Management group', 'צריך לחכות לסוף החודש'], 1,
  'Budgets ב-Cost Management לא עוצרים כלום בעצמם. Spending limit קיים רק במנויים מסוימים, כמו Free trial.');

C('B', 'SAS שנוצר מ-Stored access policy דלף. איך מבטלים אותו בלי לשבור SAS אחרים?',
  ['מחליפים את שני המפתחות של החשבון', 'מוחקים את הקונטיינר', 'משנים או מוחקים את ה-Stored access policy. כל SAS שמבוסס עליה מפסיק לעבוד', 'אי אפשר לבטל SAS לפני שפג תוקפו'], 2,
  'ה-SAS קשור למדיניות ולא ישירות למפתח. SAS ad-hoc אפשר לבטל רק בהחלפת המפתח שחתם עליו, וזה שובר כל מה שחתום באותו מפתח.');
C('B', 'Lifecycle policy העבירה קבצים ל-Archive אחרי 90 יום. אפליקציה מנסה לקרוא קובץ כזה ונכשלת. מה עושים?',
  ['מעלים את הקובץ מחדש', 'משנים את ה-Lifecycle policy', 'מגדירים Public access', 'מבצעים Rehydrate ל-Hot או Cool. בעדיפות Standard זה יכול לקחת עד 15 שעות, ו-High מהיר יותר'], 3,
  'קובץ ב-Archive לא נגיש לקריאה. משנים את ה-tier, או מעתיקים לקובץ חדש ב-tier אחר, ומחכים להשלמה.');
C('B', 'חיבור ל-Azure Files מהמשרד נכשל, ומתברר שספק האינטרנט חוסם פורט 445. מה הפתרונות?',
  ['VPN או ExpressRoute ל-Azure, או Azure File Sync עם שרת מקומי', 'להחליף לפורט 80', 'להשתמש ב-NFS', 'לשנות את ה-SKU ל-Premium'], 0,
  'SMB עובד רק ב-445. כשהפורט חסום, עוברים דרך מנהרה פרטית, או מסנכרנים לשרת קבצים מקומי עם File Sync.');
C('B', 'משתמש דרס קובץ חשוב ב-Blob storage. מה מאפשר להחזיר את הגרסה הקודמת?',
  ['Soft delete לקונטיינר', 'Blob versioning, שיוצר גרסה בכל שינוי. גם Blob soft delete שומר את המצב הקודם שנדרס', 'GRS', 'Immutable storage'], 1,
  'Container soft delete מגן רק ממחיקת קונטיינר. Versioning שומר גרסה קודמת בכל כתיבה, ואפשר לקדם אותה חזרה.');
C('B', 'ב-Storage account מוגדר Firewall עם Selected networks, ו-Azure Backup נכשל. מה מתירים?',
  ['Public access', 'Service endpoint ב-VNet של המכונה', '"Allow Azure services on the trusted services list to access this storage account"', 'כתובת IP של אזור ה-Backup'], 2,
  'שירותי Azure מהימנים כמו Backup ו-Site Recovery עוברים את ה-Firewall רק כשהחריגה הזו מסומנת.');

C('C', 'שינוי גודל VM לגודל חדש נכשל, כי הגודל לא זמין ב-cluster שבו המכונה רצה. מה עושים?',
  ['Deallocate למכונה, משנים גודל ומפעילים. כך היא יכולה לעבור ל-cluster אחר', 'Restart', 'Redeploy', 'מוחקים את ה-NIC'], 0,
  'כשהמכונה פועלת, אפשר לבחור רק גדלים שזמינים בחומרה הנוכחית. Deallocate משחרר את המיקום ומאפשר גדלים אחרים.');
C('C', 'מה ההבדל בהבטחת הזמינות בין Availability Set ל-Availability Zones?',
  ['אין הבדל', 'Availability Set מגן גם מנפילה של אזור', 'Zones מגינות מנפילה של datacenter שלם באזור (SLA של 99.99% לשתי מכונות או יותר), ו-Set מגן מתקלה בתוך datacenter אחד (99.95%)', 'Zones זמינות רק ל-Linux'], 2,
  'Set מפזר על Fault domains ו-Update domains באותו datacenter. Zones מפזרות על מבנים נפרדים עם חשמל, קירור ורשת משלהם.');
C('C', 'ב-App Service מבצעים Swap בין staging ל-production. ה-Connection string של staging מצביע על מסד בדיקות, ואסור שיעבור לייצור. מה מגדירים?',
  ['סלוט נפרד למסד', 'Auto swap', 'Traffic routing של 0%', 'מסמנים את ה-Connection string כ-Deployment slot setting, כדי שיישאר בסלוט שלו'], 3,
  'הגדרה שמסומנת Slot setting צמודה לסלוט ולא עוברת ב-Swap. כך כל סביבה שומרת את המסד שלה.');
C('C', 'Autoscale ב-VM Scale Set מוסיף ומוריד מכונות כל כמה דקות (flapping). מה מתקנים?',
  ['מגדילים את גודל המכונה', 'יוצרים פער בין סף ההגדלה לסף ההקטנה (למשל מעל 70% ומתחת ל-30%) ומאריכים את ה-Cool down', 'מבטלים את ה-Scale-in', 'עוברים ל-Availability Set'], 1,
  'כשהספים קרובים, הוספת מכונה מורידה את הממוצע מתחת לסף ההקטנה. פער ו-Cool down נותנים לעומס להתייצב.');
C('C', 'Container ב-Azure Container Instances מריץ משימת לילה, מסיים, ומתחיל שוב בלי סוף. מה משנים?',
  ['את ה-Restart policy ל-Never או ל-OnFailure', 'את ה-CPU', 'את ה-Image', 'את ה-DNS label'], 0,
  'ברירת המחדל היא Always, שמתאימה לשירות ולא למשימה שמסתיימת. OnFailure מריץ שוב רק אם הייתה שגיאה.');

C('D', 'שתי רשתות Spoke מחוברות ב-Peering לאותו Hub, אבל לא מתקשרות זו עם זו. למה, ומה הפתרון?',
  ['Peering דורש VPN', 'צריך NSG שמתיר', 'Peering לא טרנזיטיבי. מוסיפים Azure Firewall או NVA ב-Hub עם UDR בשני ה-Spokes, או Peering ישיר ביניהן', 'צריך להחליף את טווח הכתובות'], 2,
  'כל Peering הוא קשר בין שתי רשתות בלבד. מעבר דרך ה-Hub דורש מכשיר שמנתב, וטבלאות ניתוב שמפנות אליו.');
C('D', 'ה-NSG של ה-subnet מתיר RDP, וה-NSG של ה-NIC חוסם. מה התוצאה?',
  ['RDP מותר, כי ה-subnet גובר', 'RDP חסום. שני ה-NSG נבדקים, וכל אחד מהם יכול לחסום', 'תלוי בסדר העדיפות בלבד', 'RDP מותר רק מתוך ה-VNet'], 1,
  'לתעבורה נכנסת נבדק קודם ה-NSG של ה-subnet ואחר כך של ה-NIC. היא צריכה לעבור את שניהם. Effective security rules מראה את התוצאה.');
C('D', 'ל-Storage account יש Private endpoint, אבל מהמשרד השם עדיין נפתר לכתובת ציבורית. מה חסר?',
  ['Service endpoint', 'NSG על ה-Private endpoint', 'Public IP למשרד', 'שה-DNS במשרד יעביר את privatelink.blob.core.windows.net ל-Azure, למשל דרך Inbound endpoint של DNS Private Resolver, שם מקושר ה-Private DNS zone'], 3,
  'הרשומה הפרטית קיימת רק ב-Private DNS zone, שנפתר מתוך ה-VNet. שרתי DNS מקומיים צריכים Conditional forwarder שמגיע לשם.');
C('D', 'מה ההבדל המעשי בין Service endpoint ל-Private endpoint?',
  ['Private endpoint נותן לשירות כתובת IP פרטית ב-VNet שלכם. Service endpoint משאיר את הכתובת הציבורית ומתיר רק תעבורה מה-subnet', 'אין הבדל', 'Service endpoint זמין גם מהמשרד דרך VPN', 'Private endpoint חינמי ו-Service endpoint בתשלום'], 0,
  'Private endpoint נגיש גם מהמשרד דרך VPN או ExpressRoute, וממפה משאב מסוים. Service endpoint פשוט ונגיש רק מה-subnet ב-Azure.');
C('D', 'Load Balancer לא מעביר תעבורה לאף מכונה, וה-Health probe מסומן כנכשל. ה-NSG על המכונות מתיר רק את הפורט של האפליקציה מהאינטרנט. מה חסר?',
  ['Public IP לכל מכונה', 'כלל שמתיר תעבורה מ-AzureLoadBalancer (service tag) לפורט ה-probe', 'Availability Zone', 'NAT gateway'], 1,
  'ה-probe מגיע מ-168.63.129.16. ברירת המחדל ב-NSG מתירה אותו (AllowAzureLoadBalancerInBound), אבל כלל Deny עם עדיפות גבוהה יותר חוסם אותו.');

C('E', 'איך מוצאים ב-Log Analytics מכונות שלא שלחו Heartbeat ב-15 הדקות האחרונות?',
  ['Heartbeat | summarize LastSeen = max(TimeGenerated) by Computer | where LastSeen < ago(15m)', 'Heartbeat | where TimeGenerated > ago(15m)', 'Perf | where CounterName == "Heartbeat"', 'AzureActivity | where OperationName == "Heartbeat"'], 0,
  'אם רק מסננים את 15 הדקות האחרונות, מקבלים את המכונות שכן שלחו. צריך למצוא לכל מכונה את הזמן האחרון, ולבחור את מי שהוא ישן.');
C('E', 'רוצים לשחזר VM מגיבוי ל-Region אחר כשה-Region הראשי לא זמין. מה נדרש מראש?',
  ['Vault עם LRS', 'Snapshot ידני', 'Recovery Services vault עם GRS ו-Cross Region Restore מופעל', 'Azure Site Recovery בלבד'], 2,
  'CRR מאפשר לשחזר מהעותק ב-Region המשני. צריך להפעיל אותו לפני האסון. ASR הוא שירות אחר, לשכפול רציף ו-failover.');
C('E', 'מישהו מחק את הגיבויים של VM. האם אפשר להחזיר אותם?',
  ['לא, מחיקה היא סופית', 'רק אם יש GRS', 'רק עם Azure Site Recovery', 'כן, Soft delete של הכספת שומר את נתוני הגיבוי 14 יום (ובהגדרה מורחבת יותר), ואפשר לבטל את המחיקה'], 3,
  'Soft delete מופעל כברירת מחדל ב-Recovery Services vault ומגן מכופרה וממחיקה בטעות. אפשר גם לנעול אותו (always-on).');
C('E', 'בחלון תחזוקה מתוכנן רוצים להשתיק התראות של VMs מסוימים בלי לגעת בכללי ההתראה. מה משתמשים?',
  ['מוחקים את כללי ההתראה וחוזרים אחר כך', 'Alert processing rule עם Suppression לטווח הזמן ולמשאבים', 'משביתים את ה-Action group', 'מכבים את ה-Diagnostic settings'], 1,
  'Alert processing rules מחילים פעולה (השתקה או הוספת Action group) על התראות לפי scope וזמן, בלי לשנות את הכללים עצמם.');
C('E', 'התקנת Azure Monitor Agent על VM, ושום נתון לא מגיע ל-Log Analytics. מה חסר?',
  ['Data Collection Rule שמשויך למכונה ומגדיר מה לאסוף ולאן לשלוח', 'Log Analytics agent הישן', 'Diagnostic settings על ה-VM', 'Network Watcher'], 0,
  'AMA לא אוסף כלום בלי DCR. ה-DCR מגדיר מוני ביצועים, יומנים ויעד, ומשויך למכונות שצריכות אותו.');

/* ============================== exam logic ============================== */
const COUNT = { A: 24, B: 19, C: 24, D: 19, E: 14 };
const QUICK = { A: 12, B: 10, C: 12, D: 9, E: 7 };
AZ.EXAM = {
  QS, CASES, COUNT, CHQS,
  byId: Object.fromEntries(QS.concat(CHQS).map(q => [q.id, q])),
  modes: {
    quick: { label: 'סימולציה קצרה', n: 50, minutes: 100, desc: '50 שאלות לפי משקלי הבחינה, 100 דקות. כמו הבחינה האמיתית, התשובות מוצגות רק בסוף.' },
    full: { label: 'כל המאגר', n: 100, minutes: 200, desc: '100 השאלות, כולל שני ה-case studies, 200 דקות.' },
    domain: { label: 'תרגול לפי תחום', learn: true, desc: 'כל השאלות של תחום אחד, בלי טיימר. אחרי כל תשובה רואים הסבר.' },
    retry: { label: 'חזרה על טעויות', learn: true, desc: 'רק שאלות שטעיתם בהן, בלי טיימר ועם הסבר אחרי כל תשובה.' },
    challenge: { label: 'אתגרים', learn: true, desc: '25 תרחישים מהשטח, חמישה לכל תחום, מחוץ למאגר המבחן. בלי טיימר, עם הסבר, ואפשר לנסות שוב אחרי טעות.' },
  },
};
function rng(seed) { return AZ.rng ? AZ.rng(String(seed)) : Math.random; }
function shuffle(a, r) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/* order: standalone questions shuffled, then each case study as one block (as in the real exam) */
function arrange(ids, r) {
  const solo = shuffle(ids.filter(id => !AZ.EXAM.byId[id].caseId), r);
  const cases = [...new Set(ids.map(id => AZ.EXAM.byId[id].caseId).filter(Boolean))];
  return solo.concat(...cases.map(c => ids.filter(id => AZ.EXAM.byId[id].caseId === c)));
}
/* build an exam set. opts: { mode, domain, ids, seed } */
AZ.EXAM.build = function (opts) {
  const mode = opts.mode, r = rng(opts.seed || Date.now());
  let ids;
  if (mode === 'full') ids = QS.map(q => q.id);
  else if (mode === 'domain') ids = QS.filter(q => q.d === opts.domain).map(q => q.id);
  else if (mode === 'retry') ids = (opts.ids || []).filter(id => AZ.EXAM.byId[id]);
  else if (mode === 'challenge') ids = CHQS.filter(q => !opts.domain || q.d === opts.domain).map(q => q.id);
  else {
    /* quick: one case study plus standalone questions to fill the weights */
    const caseId = shuffle(Object.keys(CASES), r)[0]; const need = Object.assign({}, QUICK);
    const caseQs = QS.filter(q => q.caseId === caseId); caseQs.forEach(q => { need[q.d]--; });
    ids = caseQs.map(q => q.id);
    for (const d of Object.keys(need)) ids = ids.concat(shuffle(QS.filter(q => q.d === d && !q.caseId), r).slice(0, Math.max(0, need[d])).map(q => q.id));
  }
  ids = arrange(ids, r);
  /* answer options are shuffled per exam; the order is stored so a resumed exam looks the same */
  const order = {}; ids.forEach(id => { order[id] = shuffle(AZ.EXAM.byId[id].opts.map((_, i) => i), r); });
  const m = AZ.EXAM.modes[mode] || AZ.EXAM.modes.quick;
  return { v: 1, mode, domain: opts.domain || null, ids, order, answers: {}, flags: {}, cur: 0, started: Date.now(), limitMs: m.minutes ? m.minutes * 60000 : null, elapsedMs: 0, done: false, learn: !!m.learn };
};
AZ.EXAM.isCorrect = function (q, picked) { const p = [].concat(picked || []).slice().sort(); const a = q.a.slice().sort(); return p.length === a.length && p.every((x, i) => x === a[i]); };
AZ.EXAM.score = function (ex) {
  const per = {}; for (const d of Object.keys(COUNT)) per[d] = { right: 0, total: 0 };
  let right = 0; const wrong = [], unanswered = [];
  for (const id of ex.ids) { const q = AZ.EXAM.byId[id]; per[q.d].total++; const p = ex.answers[id]; if (!p || !p.length) { unanswered.push(id); wrong.push(id); continue; } if (AZ.EXAM.isCorrect(q, p) && !(ex.tried && ex.tried[id])) { right++; per[q.d].right++; } else wrong.push(id); }
  return { right, total: ex.ids.length, pct: ex.ids.length ? Math.round(right / ex.ids.length * 100) : 0, per, wrong, unanswered };
};
})(typeof window !== 'undefined' ? window : globalThis);
