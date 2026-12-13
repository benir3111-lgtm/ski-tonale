// מבנה המערכת: טיול הסקי לפאסו דל טונלה, 13–17 בדצמבר 2026.
// אבי, ברוך ובני. משימות, ציוד וקניות, הוצאות בחלוקה שווה, תיעוד ומסמכים.
const WHO = ['אבי', 'ברוך', 'בני'];

window.BLUEPRINT = {
  id: 'ski-tonale',
  name: 'טונלה 2026',
  purpose: 'כל הטיול במקום אחד: מה צריך לארגן, מה לקנות, מי שילם על מה ומי חייב למי, וכל התמונות והסרטונים.',
  owner: 'בני',
  style: 'playful-blocks',
  styleOptions: ['playful-blocks', 'bold-dark', 'clean-pro'],
  brand: { accent: '#F9B914', logo: '' },
  trip: { from: '2026-12-13', to: '2026-12-17', place: 'פאסו דל טונלה', people: WHO },

  roles: [
    { id: 'owner', label: 'שלושת החברים', can: 'כל אחד נכנס מהקישור הסודי, בוחר מי הוא, ורואה ומעדכן הכל' }
  ],

  tables: [
    {
      id: 'expenses', label: 'הוצאות', item: 'הוצאה', icon: 'wallet', gender: 'f',
      title: 'what', subtitle: 'payer', status: 'category', date: 'date', money: 'amount', currencyField: 'currency',
      fields: [
        { id: 'what', label: 'על מה', type: 'text', required: true },
        { id: 'amount', label: 'סכום', type: 'money', required: true },
        { id: 'currency', label: 'מטבע', type: 'select', options: ['€', '₪', '$'], required: true, default: '€' },
        { id: 'payer', label: 'מי שילם', type: 'select', options: WHO, required: true, defaultMe: true },
        { id: 'split', label: 'מתחלק בין', type: 'select', options: ['שלושתנו', 'אבי וברוך', 'אבי ובני', 'ברוך ובני', 'רק על אבי', 'רק על ברוך', 'רק על בני', 'הוצאה אישית'], required: true, default: 'שלושתנו' },
        { id: 'category', label: 'סוג', type: 'status', options: [
          { v: 'רכב ודלק', color: 'blue' }, { v: 'לינה', color: 'purple' }, { v: 'סקי פס', color: 'teal' },
          { v: 'השכרת ציוד', color: 'orange' }, { v: 'לימוד סקי', color: 'teal' }, { v: 'סופר', color: 'green' }, { v: 'מסעדות', color: 'red' },
          { v: 'טיסות', color: 'yellow' }, { v: 'אחר', color: 'gray' }
        ] },
        { id: 'date', label: 'תאריך', type: 'date', defaultToday: true },
        { id: 'receipt', label: 'קבלה', type: 'photo' },
        { id: 'notes', label: 'פירוט והערות', type: 'longtext', hint: 'כל שורה עם מחיר בסוף נספרת לבד. לדוגמה: "בירה 12", "פיצה 30 אבי" (רק על אבי) או "יין 40 אבי וברוך" (רק על שניהם). שורה בלי מחיר נשארת הערה.' }
      ]
    },
    {
      id: 'gear', label: 'ציוד וקניות', item: 'פריט', icon: 'box', gender: 'm',
      title: 'name', subtitle: 'qty', status: 'status', group: 'category',
      fields: [
        { id: 'name', label: 'מה', type: 'text', required: true },
        { id: 'category', label: 'קטגוריה', type: 'select', options: ['כלים', 'חד פעמי', 'תבלינים', 'בוקר', 'צהריים – חלבון', 'צהריים – פחמימה', 'פירות וירקות', 'ציוד סקי', 'אישי'] },
        { id: 'qty', label: 'כמות', type: 'text' },
        { id: 'who', label: 'מי מביא', type: 'select', options: [...WHO, 'קונים שם'] },
        { id: 'status', label: 'מצב', type: 'status', options: [
          { v: 'צריך', color: 'red' }, { v: 'יש', color: 'yellow' }, { v: 'ארוז', color: 'green', done: true }
        ] }
      ]
    },
    {
      id: 'tasks', label: 'משימות', item: 'משימה', icon: 'list', gender: 'f',
      title: 'title', subtitle: 'owner', status: 'status', date: 'due', board: true,
      fields: [
        { id: 'title', label: 'מה צריך לעשות', type: 'text', required: true },
        { id: 'owner', label: 'אחראי', type: 'select', options: [...WHO, 'כולם'] },
        { id: 'status', label: 'מצב', type: 'status', options: [
          { v: 'לעשות', color: 'red' }, { v: 'בטיפול', color: 'yellow' }, { v: 'סגור', color: 'green', done: true }
        ] },
        { id: 'due', label: 'עד מתי', type: 'datetime' },
        { id: 'alarm', label: 'תזכורת ברטט', type: 'select', options: ['בשעה עצמה', '10 דקות לפני', 'חצי שעה לפני', 'שעה לפני', '3 שעות לפני', 'בלי תזכורת'], default: 'בשעה עצמה' },
        { id: 'notes', label: 'פרטים', type: 'longtext' }
      ]
    },
    {
      id: 'memories', label: 'תיעוד', item: 'תמונה', icon: 'camera', gender: 'f',
      title: 'caption', subtitle: 'by', date: 'day', after: '#/x/album', fab: 'תמונה או סרטון',
      fields: [
        { id: 'media', label: 'תמונה או סרטון', type: 'media', required: true },
        { id: 'caption', label: 'מה רואים', type: 'text' },
        { id: 'by', label: 'מי צילם', type: 'select', options: WHO, defaultMe: true },
        { id: 'day', label: 'יום', type: 'date', defaultToday: true }
      ]
    },
    {
      id: 'docs', label: 'מסמכים', item: 'מסמך', icon: 'file', gender: 'm', fab: 'מסמך חדש',
      title: 'title', subtitle: 'kind',
      fields: [
        { id: 'title', label: 'שם המסמך', type: 'text', required: true },
        { id: 'kind', label: 'סוג', type: 'select', options: ['רכב', 'טיסה', 'לינה', 'סקי פס', 'ביטוח', 'אחר'] },
        { id: 'file', label: 'קובץ', type: 'file' },
        { id: 'notes', label: 'פרטים חשובים', type: 'longtext' },
        { id: 'link', label: 'קישור', type: 'text' }
      ]
    },
    {
      id: 'phones', label: 'טלפונים', item: 'טלפון', icon: 'phone', gender: 'm', after: '#/x/sos',
      title: 'name', subtitle: 'kind',
      fields: [
        { id: 'name', label: 'של מי הטלפון', type: 'text', required: true },
        { id: 'phone', label: 'מספר', type: 'phone', required: true, hint: 'מספר איטלקי כותבים עם 39+ בהתחלה. מספר בחו״ל תמיד עם + וקידומת המדינה.' },
        { id: 'kind', label: 'סוג', type: 'select', options: ['ביטוח', 'לינה', 'רכב', 'סקי', 'משפחה', 'אחר'] },
        { id: 'notes', label: 'פרטים (מספר פוליסה, שעות)', type: 'longtext' }
      ]
    }
  ],

  extraNav: [
    { view: 'chat', label: 'קבוצה', icon: 'chat' },
    { view: 'balance', label: 'חשבון', icon: 'chart' },
    { view: 'album', label: 'תיעוד מהטיול', icon: 'camera' }
  ],

  dashboard: {
    kpis: [],
    focus: { table: 'tasks', where: { status: ['לעשות', 'בטיפול'] }, label: 'מה עוד פתוח' }
  },

  automations: [
    { label: 'חישוב אוטומטי מי חייב למי, בנפרד ביורו, בשקלים ובדולרים, עם מינימום העברות', status: 'פעיל' },
    { label: 'ספירה לאחור לטיול, ובזמן הטיול: "יום 2 מתוך 5"', status: 'פעיל' },
    { label: 'כל מה שאחד מוסיף מופיע אצל השניים האחרים תוך כמה שניות', status: 'פעיל' }
  ],

  publicForms: [],

  samples: {
    expenses: [
      { id: 'e1', what: 'דוגמה: קניות בסופר לפני העלייה להר', amount: 96, currency: '€', payer: 'אבי', split: 'שלושתנו', category: 'סופר', date: '2026-12-13' },
      { id: 'e2', what: 'דוגמה: דלק', amount: 70, currency: '€', payer: 'ברוך', split: 'שלושתנו', category: 'רכב ודלק', date: '2026-12-14' },
      { id: 'e3', what: 'דוגמה: ארוחת ערב', amount: 120, currency: '€', payer: 'בני', split: 'שלושתנו', category: 'מסעדות', date: '2026-12-14' }
    ],
    gear: [
      ['טוסטר', 'כלים'], ['מחבתות', 'כלים'], ['סירים', 'כלים'], ['סכינים', 'כלים'], ['סקוצ׳ים', 'כלים'], ['קרשי חיתוך', 'כלים'],
      ['כוסות קרטון', 'חד פעמי'], ['סכו״ם', 'חד פעמי'], ['צלחות', 'חד פעמי'], ['קעריות', 'חד פעמי'], ['נייר סופג', 'חד פעמי'],
      ['מלח', 'תבלינים'], ['פלפל', 'תבלינים'], ['אבקת מרק', 'תבלינים'],
      ['לחמניות', 'בוקר', '3 חבילות'], ['פיתות', 'בוקר', '3 חבילות'], ['גבינה צהובה', 'בוקר'], ['גבינה מותכת', 'בוקר'], ['קטשופ', 'בוקר'], ['מיונז', 'בוקר'], ['טונה', 'בוקר', 'חבילה'], ['חלב', 'בוקר'], ['קפה', 'בוקר'],
      ['חזה עוף', 'צהריים – חלבון', '3 חבילות'], ['בשר', 'צהריים – חלבון'],
      ['אורז', 'צהריים – פחמימה'], ['איטריות', 'צהריים – פחמימה'], ['פתיתים', 'צהריים – פחמימה'], ['קוסקוס', 'צהריים – פחמימה'],
      ['פירות וירקות', 'פירות וירקות', '', 'קונים שם']
    ].map(([name, category, qty, who], i) => ({ id: 'g' + (i + 1), name, category, qty: qty || '', who: who || '', status: 'צריך', _keep: true })),
    tasks: [
      { id: 't1', title: 'דוגמה: איסוף הרכב', owner: 'ברוך', status: 'לעשות', due: '+1d 10:30' },
      { id: 't2', title: 'דוגמה: סקי פס', owner: 'כולם', status: 'בטיפול' },
      { id: 't3', title: 'דוגמה: קניות בסופר', owner: 'כולם', status: 'סגור' }
    ],
    memories: [],
    docs: []
  }
};
