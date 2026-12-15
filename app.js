// מנוע המערכות של קלוד לעצלנים.
// קורא את window.BLUEPRINT (blueprint.js) ובונה ממנו מערכת מלאה, מובייל פירסט:
// דשבורד, רשימות עם חיפוש וסינון, לוח עמודות, כרטיס פרטים, טפסים, הגדרות וייצוא לאקסל.
// עם Supabase (config.js): כניסה במייל ושמירה בענן לפי צוות. בלי Supabase: מצב הדגמה בדפדפן.
// ?preview=1&theme=<סגנון> מציג את המערכת עם נתוני הדוגמה, בלי לשמור (משמש את blueprint.html).
(function () {
  'use strict';
  const BP = window.BLUEPRINT;
  const CFG = window.APP_CONFIG || {};
  const LIVE = Boolean(CFG.supabaseUrl && CFG.supabaseKey);
  const TRIP = BP.trip || {};
  const PEOPLE = TRIP.people || [];
  const KEY_STORE = 'ski-trip-key:' + BP.id;
  const ME_STORE = 'ski-trip-me:' + BP.id;
  let tripSecret = '';
  let silent = false; // בזמן הזריעה הראשונה לא שולחים התראות
  let tripCode = '';
  const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ריק */ } };
  const me = () => lsGet(ME_STORE);
  const Q = new URLSearchParams(location.search);
  const PREVIEW = Q.has('preview');
  const STORE_KEY = 'lazy-app:' + BP.id;
  const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
  const root = document.getElementById('app');

  const THEMES = {
    'clean-pro': { label: 'נקי ומקצועי', sw: ['#F4F5F7', '#FFFFFF', '#111827', '#2563EB'] },
    'bold-dark': { label: 'כהה ונועז', sw: ['#0C0C0F', '#18181D', '#F4F4F6', '#FFE14D'] },
    'soft-air': { label: 'רך ואוורירי', sw: ['#EEECF5', '#FFFFFF', '#1F1C2E', '#5B5BD6'] },
    'photo-immersive': { label: 'חווייתי ותמונתי', sw: ['#0E1714', '#1D3A30', '#F3F6F4', '#FFFFFF'] },
    'playful-blocks': { label: 'צבעוני ושמח', sw: ['#FFF9EF', '#FFE48A', '#E3DAFF', '#1C1B1F'] },
    'school-soft': { label: 'סגול ורך', sw: ['#F3F1FB', '#FFFFFF', '#1E1B3A', '#6C4CF1'] }
  };
  // מין דקדוקי של פריט בטבלה: gender: 'f' או 'm' ב-blueprint.js. בלי הגדרה, ניחוש לפי האות האחרונה (ה = נקבה)
  const fem = t => (t && t.gender) ? t.gender === 'f' : /ה$/.test((t && t.item) || '');
  const g = (t, m, f) => (fem(t) ? f : m);

  // ---------- אייקונים ----------
  const ICONS = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.2 14.6A6.5 6.5 0 0 1 21.5 20"/>',
    wrench: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 0 0 5.3-5.3l-2.5 2.5-2.5-2.5z"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
    wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M16 13h2M3 10h18"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 6.2l2.1 2.1M17.7 15.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 17.8l2.1-2.1M17.7 8.3l2.1-2.1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    phone: '<path d="M5 4h3l1.5 4.5-2 1.2a11 11 0 0 0 6.8 6.8l1.2-2L20 16v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    chat: '<path d="M4 12a8 8 0 1 1 3.3 6.5L4 20l1.3-3.5A7.9 7.9 0 0 1 4 12z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    back: '<path d="M9 6l6 6-6 6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    board: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="10" rx="1.5"/><rect x="17" y="4" width="4" height="13" rx="1.5"/>',
    rows: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><rect x="3" y="11" width="18" height="5" rx="1.5"/><path d="M3 20h18"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    map: '<path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    structure: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="8.5" y="14" width="7" height="7" rx="2"/><path d="M6.5 10v2h11v-2M12 12v2"/>'
  };
  const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ICONS.list}</svg>`;

  // ---------- כלים ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // קישורים בטקסט הופכים לכפתור קטן ולחיץ (ווייז, מפות, הזמנות)
  const linkName = u => /waze\./.test(u) ? 'ניווט ב-Waze' : /google\.[a-z.]+\/maps|maps\.google|maps\.app/.test(u) ? 'פתיחה במפות' : /booking\.com/.test(u) ? 'ההזמנה ב-Booking' : 'פתיחת הקישור';
  const linkify = s => esc(s).replace(/https?:\/\/[^\s<]+/g, u => `<a class="chip-btn inline-link" href="${u}" target="_blank" rel="noopener">${linkName(u)}</a>`);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const digits = s => String(s || '').replace(/\D/g, '');
  const intl = s => { let d = digits(s); if (/^\s*\+/.test(String(s || ''))) return d; if (d.startsWith('00')) return d.slice(2); if (d.startsWith('972')) return d; if (d.startsWith('0')) d = d.slice(1); return '972' + d; };
  const money = (n, cur) => (n === '' || n == null || isNaN(+n)) ? '' : new Intl.NumberFormat('he-IL', { style: 'currency', currency: cur === '€' || cur === 'EUR' ? 'EUR' : cur === '$' || cur === 'USD' ? 'USD' : 'ILS', maximumFractionDigits: Number.isInteger(+n) ? 0 : 2 }).format(+n);
  const dayStart = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const dayDiff = iso => Math.round((dayStart(iso) - dayStart(new Date())) / 864e5);
  function relDay(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const diff = dayDiff(d);
    if (diff === 0) return 'היום';
    if (diff === 1) return 'מחר';
    if (diff === -1) return 'אתמול';
    return d.toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  const timeOf = iso => new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const pad = n => String(n).padStart(2, '0');
  const toLocalInput = iso => { const d = new Date(iso); if (isNaN(d)) return ''; return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  function resolveSampleDate(v, type) {
    if (typeof v !== 'string') return v;
    const m = v.match(/^(today|[+-]\d+d)(?:\s+(\d{1,2}):(\d{2}))?$/);
    if (!m) return v;
    const d = new Date();
    if (m[1] !== 'today') d.setDate(d.getDate() + parseInt(m[1], 10));
    if (m[2]) d.setHours(+m[2], +m[3], 0, 0); else d.setHours(9, 0, 0, 0);
    return type === 'date' ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : d.toISOString();
  }
  function onColor(hex) {
    const h = String(hex || '').replace('#', '');
    if (h.length < 6) return '#ffffff';
    const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4));
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 0.45 ? '#111111' : '#ffffff';
  }
  const initials = s => String(s || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('');
  const T = id => BP.tables.find(t => t.id === id);
  const F = (t, id) => t.fields.find(f => f.id === id);
  const statusField = t => t.status ? F(t, t.status) : t.fields.find(f => f.type === 'status');
  const optList = f => (f.options || []).map(o => (typeof o === 'string' ? { v: o } : o));
  const optColor = (f, v) => { const o = optList(f).find(x => x.v === v); return `var(--c-${(o && o.color) || 'gray'})`; };
  // סטטוס "סגור": מסומן done בקובץ המבנה, ואם לא, לפי המילים המקובלות
  const isDone = (f, v) => { if (!f || !v) return false; const o = optList(f).find(x => x.v === v); if (o && 'done' in o) return Boolean(o.done); return /הושלמ|הושלם|נסגר|סגור|שולם|בוטל|הסתיים|בוצע/.test(v); };

  // ---------- נתונים ----------
  let DB = { rows: {}, settings: {} };
  let sb = null;
  
  function seedRows() {
    const out = {};
    for (const t of BP.tables) {
      out[t.id] = (BP.samples?.[t.id] || []).map((r, i) => {
        const row = { ...r, id: r.id || uid(), created_at: new Date(Date.now() - i * 36e5).toISOString(), _sample: !r._keep };
        delete row._keep;
        for (const f of t.fields) if ((f.type === 'date' || f.type === 'datetime') && row[f.id]) row[f.id] = resolveSampleDate(row[f.id], f.type);
        return row;
      });
    }
    return out;
  }

  const Demo = {
    load() {
      if (PREVIEW) return { rows: seedRows(), settings: {} };
      try { const s = JSON.parse(localStorage.getItem(STORE_KEY)); if (s && s.rows) return s; } catch { /* ריק */ }
      const s = { rows: seedRows(), settings: {} };
      Demo.persist(s);
      return s;
    },
    persist(s = DB) {
      if (PREVIEW) return true;
      try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); return true; } catch { return false; }
    }
  };

  // הוצאה אישית: רק מי שרשם אותה ומי ששילם רואים אותה. מסוננת כבר בטעינה, אז היא לא מגיעה לאף מסך, חיפוש או ייצוא
  const PERSONAL = 'הוצאה אישית';
  const hiddenFromMe = (tableId, r) => tableId === 'expenses' && r.split === PERSONAL && !(me() && (r.payer === me() || r.owner === me()));

  const api = {
    async save(tableId, row) {
      const now = new Date().toISOString();
      if (tableId === 'expenses' && row.split === PERSONAL && !row.owner && me()) row = { ...row, owner: me() };
      const list = DB.rows[tableId] || (DB.rows[tableId] = []);
      const existing = list.find(r => r.id === row.id);
      const clean = { ...row, updated_at: now };
      if (!clean.id) clean.id = uid();
      if (!existing) clean.created_at = clean.created_at || now;
      if (LIVE) {
        const { id, created_at, updated_at, _sample, ...data } = clean;
        const { error } = await sb.rpc('ski_save', { secret: tripSecret, p_id: id, p_tbl: tableId, p_data: data });
        if (error) throw new Error('השמירה נכשלה. בדקו את החיבור לאינטרנט.');
      }
      const before = existing ? { ...existing } : null;
      if (existing) Object.assign(existing, clean); else list.unshift(clean);
      if (LIVE && !silent) window.dispatchEvent(new CustomEvent('trip:change', { detail: { table: tableId, op: before ? 'edit' : 'add', row: clean, old: before } }));
      if (!LIVE && !Demo.persist()) throw new Error('הדפדפן לא הצליח לשמור. אולי התמונה גדולה מדי.');
      return clean;
    },
    async remove(tableId, id) {
      if (LIVE) { const { error } = await sb.rpc('ski_delete', { secret: tripSecret, p_id: id }); if (error) throw new Error('המחיקה נכשלה. בדקו את החיבור.'); }
      const gone = (DB.rows[tableId] || []).find(r => r.id === id);
      DB.rows[tableId] = (DB.rows[tableId] || []).filter(r => r.id !== id);
      if (LIVE && !silent && gone) window.dispatchEvent(new CustomEvent('trip:change', { detail: { table: tableId, op: 'delete', row: gone, old: gone } }));
      if (!LIVE) Demo.persist();
    },
    async saveSettings(patch) {
      Object.assign(DB.settings, patch);
      if (LIVE) { const { error } = await sb.rpc('ski_save', { secret: tripSecret, p_id: 'settings-' + tripCode.slice(0, 12), p_tbl: '_settings', p_data: DB.settings }); if (error) throw error; }
      else Demo.persist();
    },
    // תמונות מוקטנות לפני העלאה. סרטונים וקבצים עולים כמו שהם, עד 50MB
    async uploadPhoto(file, kind = 'photo') {
      const isImg = /^image\//.test(file.type) && !/gif|svg/.test(file.type);
      if (!LIVE) {
        if (isImg) return shrink(file, 900);
        throw new Error('במצב הדגמה אפשר להעלות רק תמונות');
      }
      let body = file, ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin', type = file.type || 'application/octet-stream';
      if (isImg) { body = await shrinkBlob(file, kind === 'media' ? 2000 : 1400); ext = 'jpg'; type = 'image/jpeg'; }
      if (body.size > 50 * 1024 * 1024) throw new Error('הקובץ גדול מ-50MB. סרטון ארוך? תקצרו אותו ונסו שוב.');
      const path = `${tripCode}/${uid()}.${ext}`;
      const { error } = await sb.storage.from('ski-trip').upload(path, body, { contentType: type, cacheControl: '31536000' });
      if (error) throw new Error('ההעלאה נכשלה. בדקו את החיבור ונסו שוב.');
      return sb.storage.from('ski-trip').getPublicUrl(path).data.publicUrl;
    }
  };

  function shrink(file, max) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }

  function shrinkBlob(file, max) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        c.toBlob(b => (b ? resolve(b) : reject(new Error('לא הצלחנו לקרוא את התמונה'))), 'image/jpeg', 0.85);
      };
      img.onerror = () => reject(new Error('לא הצלחנו לקרוא את התמונה'));
      img.src = URL.createObjectURL(file);
    });
  }
  const isVideo = url => /\.(mp4|mov|webm|m4v|3gp)(\?|$)/i.test(String(url || ''));
  const mediaHtml = (url, cls = '') => isVideo(url)
    ? `<video class="${cls}" src="${esc(url)}#t=0.1" controls playsinline preload="metadata"></video>`
    : `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy">`;

  // ---------- ערכת נושא ----------
  function applyTheme() {
    const theme = Q.get('theme') || DB.settings.theme || BP.style || 'clean-pro';
    document.documentElement.dataset.theme = THEMES[theme] ? theme : 'clean-pro';
    const accent = DB.settings.accent || BP.styleAccents?.[theme] || BP.brand?.accent;
    const st = document.documentElement.style;
    if (accent) { st.setProperty('--accent', accent); st.setProperty('--on-accent', onColor(accent)); }
    else { st.removeProperty('--accent'); st.removeProperty('--on-accent'); }
    if (BP.cover) st.setProperty('--cover', `url("${BP.cover}")`);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  }

  // ---------- תצוגת ערכים ----------
  const titleOf = (t, r) => (r && r[t.title]) || '(ללא שם)';
  const ctx = {};
  function display(t, f, v, row) {
    ctx.row = row;
    if (v === '' || v == null) return '';
    switch (f.type) {
      case 'money': return money(v, t.currencyField ? ctx.row?.[t.currencyField] : '');
      case 'date': return relDay(v);
      case 'datetime': return `${relDay(v)}, ${timeOf(v)}`;
      case 'checkbox': return v ? 'כן' : 'לא';
      case 'relation': { const rt = T(f.table); const r = (DB.rows[f.table] || []).find(x => x.id === v); return r ? titleOf(rt, r) : ''; }
      default: return String(v);
    }
  }
  const statusChip = (f, v) => v ? `<span class="status" style="--c:${optColor(f, v)}">${esc(v)}</span>` : '';

  function itemHtml(t, r, compact, cycle) {
    const sf = statusField(t);
    const sub = t.subtitle ? display(t, F(t, t.subtitle), r[t.subtitle], r) : '';
    const df = t.date ? F(t, t.date) : null;
    const mf = t.money ? F(t, t.money) : null;
    const photoF = t.fields.find(f => f.type === 'photo');
    const mediaF = t.fields.find(f => f.type === 'media');
    const av = mediaF && r[mediaF.id] ? (isVideo(r[mediaF.id]) ? icon('camera') : `<img src="${esc(r[mediaF.id])}" alt="">`) : photoF && r[photoF.id] ? `<img src="${esc(r[photoF.id])}" alt="">` : t.icon ? icon(t.icon) : esc(initials(titleOf(t, r)));
    const when = df && r[df.id] ? display(t, df, r[df.id]) : '';
    const late = df && r[df.id] && dayDiff(r[df.id]) < 0 && sf && !isDone(sf, r[sf.id]);
    return `<a class="item" href="#/t/${t.id}/${esc(r.id)}">
      ${compact ? '' : `<span class="item__av">${av}</span>`}
      <span class="item__main"><b>${esc(titleOf(t, r))}</b>${sub ? `<small>${esc(sub)}</small>` : ''}${compact && when ? `<small>${esc(when)}</small>` : ''}</span>
      <span class="item__end">${cycle && sf ? `<button class="status cycle" style="--c:${optColor(sf, r[sf.id])}" data-cycle="${t.id}" data-id="${esc(r.id)}" aria-label="החלפת מצב">${esc(r[sf.id] || '')}</button>` : !compact && sf ? statusChip(sf, r[sf.id]) : ''}${mf && r[mf.id] ? `<span class="money ltr">${esc(money(r[mf.id], t.currencyField ? r[t.currencyField] : ''))}</span>` : ''}${!compact && when ? `<small style="${late ? 'color:var(--c-red)' : ''}">${esc(when)}</small>` : ''}</span>
    </a>`;
  }

  // ---------- ניווט ----------
  function parseRoute() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, query] = raw.split('?');
    const parts = path.split('/').filter(Boolean);
    return { parts, params: new URLSearchParams(query || '') };
  }
  const extraNav = () => BP.extraNav || [];
  const NAV_TABLES = ['tasks', 'gear', 'expenses'];
  const navTables = () => NAV_TABLES.map(T).filter(Boolean);
  const SHORT = { gear: 'ציוד' };
  function navHtml(active) {
    const items = [{ href: '#/', icon: 'home', label: 'בית', key: 'home' }]
      .concat(navTables().map(t => ({ href: `#/t/${t.id}`, icon: t.icon || 'list', label: SHORT[t.id] || t.label, key: t.id })))
      .concat(extraNav().map(n => ({ href: `#/x/${n.view}`, icon: n.icon || 'chart', label: n.label, key: 'x-' + n.view })));
    return `<nav class="nav" aria-label="ניווט">${items.map(i => `<a href="${i.href}" class="${i.key === active ? 'on' : ''}" aria-label="${esc(i.label)}">${icon(i.icon)}<span>${esc(i.label)}</span></a>`).join('')}</nav>`;
  }
  const topHtml = (title, sub, back) => `<header class="top">
      ${back ? `<a class="icon-btn" href="${back}" aria-label="חזרה">${icon('back')}</a>` : ''}
      <div class="top__title"><h1>${esc(title)}</h1>${sub ? `<small>${esc(sub)}</small>` : ''}</div>
      ${back ? '' : `<a class="avatar" href="#/settings" aria-label="הגדרות ו${esc(me() || 'מי אני')}">${esc(me() ? me()[0] : '?')}</a>`}
    </header>`;
  const fabHtml = t => t ? `<a class="fab" href="#/t/${t.id}/new">${icon('plus')}${esc(t.fab || (t.item + (fem(t) ? ' חדשה' : ' חדש')))}</a>` : '';

  // ---------- מסכים ----------
  const views = {};
  const ui = { search: {}, filter: {}, mode: {} };

  views.home = () => {
    if (customViews.home) return customViews.home(new URLSearchParams(), helpers);
    const name = DB.settings.owner || BP.owner || '';
    const hour = new Date().getHours();
    const hello = hour < 12 ? 'בוקר טוב' : hour < 17 ? 'צהריים טובים' : 'ערב טוב';
    const dash = BP.dashboard || {};
    const kpis = (dash.kpis || []).slice(0, 4).map(k => `<div class="kpi"><b class="${k.sum ? 'ltr' : ''}">${esc(kpiValue(k))}</b><span>${esc(k.label)}</span></div>`).join('');
    const focusT = dash.focus ? T(dash.focus.table) : null;
    const focusRows = focusT ? filterWhere(DB.rows[focusT.id] || [], dash.focus.where).slice(0, 4) : [];
    const up = dash.upcoming ? T(dash.upcoming.table) : null;
    const upRows = up ? (DB.rows[up.id] || []).filter(r => { const d = r[dash.upcoming.field]; if (!d) return false; const dd = dayDiff(d); return dd >= 0 && dd <= (dash.upcoming.days || 7); }).sort((a, b) => new Date(a[dash.upcoming.field]) - new Date(b[dash.upcoming.field])).slice(0, 6) : [];
    const theme = document.documentElement.dataset.theme;
    const header = theme === 'photo-immersive'
      ? `<div class="cover"><h1>${esc(hello)},<br><b>${esc(name)}</b></h1><p>${esc(DB.settings.name || BP.name)}</p></div>`
      : `<div class="greet"><h1>${esc(hello)}${name ? ', ' + esc(name) : ''}</h1><p>${esc(new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' }))}</p></div>`;
    return `${theme === 'photo-immersive' ? '' : topHtml(DB.settings.name || BP.name)}
      ${header}
      <div class="kpis">${kpis}</div>
      <div class="quick">${BP.tables.map(t => `<a class="chip-btn" href="#/t/${t.id}/new">${icon('plus')}${esc(t.item)}</a>`).join('')}</div>
      ${focusT ? `<section class="section"><div class="section__head"><h2>${esc(dash.focus.label || 'מחכה לטיפול')}</h2><a href="#/t/${focusT.id}">הכל</a></div>
        <div class="list">${focusRows.length ? focusRows.map(r => itemHtml(focusT, r)).join('') : `<div class="empty"><b>אין כרגע מה לטפל</b>הכל מטופל. כל הכבוד.</div>`}</div></section>` : ''}
      ${up ? `<section class="section"><div class="section__head"><h2>בימים הקרובים</h2><a href="#/t/${up.id}">הכל</a></div>
        <div class="list">${upRows.length ? upRows.map(r => itemHtml(up, r)).join('') : `<div class="empty"><b>היומן פנוי</b>אין כלום ב-${dash.upcoming.days || 7} הימים הקרובים.</div>`}</div></section>` : ''}
      ${fabHtml(focusT || BP.tables[0])}`;
  };

  function filterWhere(rows, where) {
    if (!where) return rows;
    return rows.filter(r => Object.entries(where).every(([f, v]) => (Array.isArray(v) ? v.includes(r[f]) : r[f] === v)));
  }
  function kpiValue(k) {
    let rows = filterWhere(DB.rows[k.table] || [], k.count && typeof k.count === 'object' ? k.count : k.where);
    if (k.period) {
      const t = T(k.table);
      const now = new Date();
      const when = r => new Date(r[t.date] || r.created_at);
      if (k.period === 'today') rows = rows.filter(r => dayDiff(when(r)) === 0);
      if (k.period === 'week') rows = rows.filter(r => { const d = dayDiff(when(r)); return d >= 0 && d < 7; });
      if (k.period === 'month') rows = rows.filter(r => { const d = when(r); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
    }
    if (k.sum) return money(rows.reduce((a, r) => a + (+r[k.sum] || 0), 0)) || '₪0';
    return rows.length;
  }

  views.list = t => {
    const all = DB.rows[t.id] || [];
    const sf = statusField(t);
    const q = (ui.search[t.id] || '').trim();
    const fv = ui.filter[t.id] || '';
    const mode = ui.mode[t.id] || (t.board && document.documentElement.dataset.theme === 'bold-dark' ? 'board' : 'list');
    let rows = all;
    if (q) rows = rows.filter(r => t.fields.some(f => String(display(t, f, r[f.id]) || '').includes(q)));
    const counts = sf ? Object.fromEntries(optList(sf).map(o => [o.v, rows.filter(r => r[sf.id] === o.v).length])) : {};
    const listRows = fv ? rows.filter(r => r[sf.id] === fv) : rows;
    const sorted = sortRows(t, listRows);
    const gf = t.group ? F(t, t.group) : null;
    const groups = gf && !q ? [...optList(gf).map(o => o.v), ''].map(v => ({ v, rows: sorted.filter(r => (r[gf.id] || '') === v) })).filter(x => x.rows.length) : null;
    const body = groups
      ? (groups.length ? groups.map(gr => `<section class="section"><div class="section__head"><h2>${esc(gr.v || 'בלי קטגוריה')}</h2><small class="muted">${gr.rows.filter(r => isDone(sf, r[sf.id])).length}/${gr.rows.length}</small></div>${bulkHtml(t, gr.rows, gr.v)}<div class="list">${gr.rows.map(r => itemHtml(t, r, false, true)).join('')}</div></section>`).join('') : `<div class="list">${emptyHtml(t, all.length > 0)}</div>`)
      : mode === 'board' && sf
      ? `<div class="board">${optList(sf).map(o => { const col = sortRows(t, rows.filter(r => r[sf.id] === o.v)); return `<div class="col"><div class="col__head"><span class="dot" style="--c:var(--c-${o.color || 'gray'})"></span>${esc(o.v)}<em>${col.length}</em></div>${col.length ? col.map(r => itemHtml(t, r, true)).join('') : '<div class="empty">ריק</div>'}</div>`; }).join('')}</div>`
      : `<div class="list">${sorted.length ? sorted.map(r => itemHtml(t, r)).join('') : emptyHtml(t, all.length > 0)}</div>`;
    return `${topHtml(t.label, `${all.length} ${all.length === 1 ? t.item : t.label}`)}
      <div class="search">${icon('search')}<input type="search" data-search="${t.id}" value="${esc(q)}" placeholder="חיפוש ב${esc(t.label)}" aria-label="חיפוש"></div>
      ${sf && mode !== 'board' ? `<div class="chips"><button class="chip-btn ${fv ? '' : 'on'}" data-filter="${t.id}" data-v="">הכל <em>${rows.length}</em></button>${optList(sf).map(o => `<button class="chip-btn ${fv === o.v ? 'on' : ''}" data-filter="${t.id}" data-v="${esc(o.v)}"><span class="dot" style="--c:var(--c-${o.color || 'gray'})"></span>${esc(o.v)} <em>${counts[o.v]}</em></button>`).join('')}</div>` : ''}
      ${t.board && sf ? `<div class="toolbar"><small>${listRows.length} מוצגים</small><div class="seg-view"><button class="${mode === 'list' ? 'on' : ''}" data-mode="${t.id}" data-v="list">${icon('rows')}רשימה</button><button class="${mode === 'board' ? 'on' : ''}" data-mode="${t.id}" data-v="board">${icon('board')}לוח</button></div></div>` : ''}
      ${groups && groups.length ? `<div class="bulk-all">${bulkHtml(t, sorted, null)}</div>` : ''}
      ${body}
      ${fabHtml(t)}`;
  };
  // כפתורים שמסמנים הכל ביחד (כל הרשימה או קטגוריה אחת)
  function bulkHtml(t, rows, g) {
    const sf = statusField(t);
    if (!sf || !t.group) return '';
    const opts = optList(sf).slice(1);
    const label = g === null ? 'לסמן את כל הרשימה:' : 'הכל בקטגוריה:';
    const btns = opts.map(o => { const n = rows.filter(r => r[sf.id] !== o.v).length; return n ? `<button class="chip-btn" data-bulk="${t.id}" data-v="${esc(o.v)}" ${g === null ? '' : `data-g="${esc(g)}"`}>${icon('check')}${esc(o.v)}</button>` : ''; }).join('');
    return btns ? `<div class="bulk"><small>${label}</small>${btns}</div>` : '';
  }
  // סדר: קודם מה שפתוח ומתוכנן (הקרוב ביותר ראשון), אחר כך פתוח בלי תאריך, ובסוף מה שסגור או עבר (האחרון ראשון)
  function sortRows(t, rows) {
    const sf = statusField(t);
    const created = r => new Date(r.created_at).getTime();
    if (!t.date && t.group) return [...rows].sort((a, b) => (isDone(sf, a[sf.id]) - isDone(sf, b[sf.id])) || String(a.id).localeCompare(String(b.id), 'en', { numeric: true }));
    if (!t.date) return [...rows].sort((a, b) => created(b) - created(a));
    const rank = r => {
      const d = r[t.date] ? new Date(r[t.date]) : null;
      if (sf && isDone(sf, r[sf.id])) return 3;
      if (d && dayDiff(d) < 0) return 0;
      if (d) return 1;
      return 2;
    };
    return [...rows].sort((a, b) => {
      const ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      const da = a[t.date] ? new Date(a[t.date]).getTime() : 0, db = b[t.date] ? new Date(b[t.date]).getTime() : 0;
      if (ra === 3) return (db || created(b)) - (da || created(a));
      if (ra === 2) return created(b) - created(a);
      return da - db;
    });
  }
  const emptyHtml = (t, filtered) => filtered
    ? `<div class="empty"><b>לא נמצא</b>נסו מילה אחרת או סינון אחר.</div>`
    : `<div class="empty"><b>עוד אין ${esc(t.label)}</b>כאן יופיעו כל ה${esc(t.label)}.<div class="btn-row"><a class="btn btn--primary" href="#/t/${t.id}/new">${icon('plus')}הוספת ${esc(t.item)}</a></div></div>`;

  views.detail = (t, id) => {
    const r = (DB.rows[t.id] || []).find(x => x.id === id);
    if (!r) return `${topHtml('לא נמצא', '', `#/t/${t.id}`)}<div class="empty"><b>הרשומה לא קיימת</b>אולי היא נמחקה.</div>`;
    const sf = statusField(t);
    const phones = t.fields.filter(f => f.type === 'phone' && r[f.id]);
    const relPhones = t.fields.filter(f => f.type === 'relation' && r[f.id]).flatMap(f => { const rt = T(f.table); const rr = (DB.rows[f.table] || []).find(x => x.id === r[f.id]); return rr ? rt.fields.filter(x => x.type === 'phone' && rr[x.id]).map(x => rr[x.id]) : []; });
    const phone = phones[0] ? r[phones[0].id] : relPhones[0];
    const email = t.fields.find(f => f.type === 'email' && r[f.id]);
    const actions = [];
    if (phone) { actions.push(`<a class="action" href="tel:+${intl(phone)}">${icon('phone')}חיוג</a>`); actions.push(`<a class="action action--wa" href="https://wa.me/${intl(phone)}" target="_blank" rel="noopener">${icon('chat')}וואטסאפ</a>`); }
    if (email) actions.push(`<a class="action" href="mailto:${esc(r[email.id])}">${icon('mail')}מייל</a>`);
    actions.push(`<a class="action" href="#/t/${t.id}/${esc(r.id)}/edit">${icon('edit')}עריכה</a>`);
    const shown = t.fields.filter(f => f.id !== t.title && f.id !== (sf && sf.id) && r[f.id] !== '' && r[f.id] != null);
    const related = BP.tables.flatMap(ot => ot.fields.filter(f => f.type === 'relation' && f.table === t.id).map(f => ({ ot, f })));
    return `${topHtml(t.item, '', `#/t/${t.id}`)}
      <section class="card detail-hero">
        <h2>${esc(titleOf(t, r))}</h2>
        ${t.subtitle && r[t.subtitle] ? `<p>${esc(display(t, F(t, t.subtitle), r[t.subtitle], r))}</p>` : ''}${t.money && r[t.money] ? `<p class="hero-money ltr">${esc(money(r[t.money], t.currencyField ? r[t.currencyField] : ''))}</p>` : ''}
        ${sf ? `<div class="statuses">${optList(sf).map(o => `<button style="--c:var(--c-${o.color || 'gray'})" class="${r[sf.id] === o.v ? 'on' : ''}" data-set-status="${esc(o.v)}" data-t="${t.id}" data-id="${esc(r.id)}">${esc(o.v)}</button>`).join('')}</div>` : ''}
      </section>
      <div class="actions">${actions.join('')}</div>
      ${t.fields.filter(f => f.type === 'media' && r[f.id]).map(f => `<div class="media-full">${mediaHtml(r[f.id])}</div><div class="btn-row" style="margin-top:10px"><a class="btn btn--ghost btn--sm" href="${esc(r[f.id])}" target="_blank" rel="noopener" download>${icon('download')}שמירה לטלפון</a></div>`).join('')}
      ${shown.filter(f => f.type !== 'media').length ? `<dl class="card fields">${shown.filter(f => f.type !== 'media').map(f => `<div><dt>${esc(f.label)}</dt><dd class="${f.type === 'longtext' ? 'long' : ''}">${f.type === 'photo' ? `<a href="${esc(r[f.id])}" target="_blank" rel="noopener"><img src="${esc(r[f.id])}" alt=""></a>` : f.type === 'file' ? `<a class="btn btn--ghost btn--sm" href="${esc(r[f.id])}" target="_blank" rel="noopener">${icon('file')}פתיחת הקובץ</a>` : f.type === 'phone' || f.type === 'email' || f.type === 'money' ? `<span class="ltr">${esc(display(t, f, r[f.id], r))}</span>` : linkify(display(t, f, r[f.id], r))}</dd></div>`).join('')}</dl>` : ''}
      ${related.map(({ ot, f }) => { const rows = sortRows(ot, (DB.rows[ot.id] || []).filter(x => x[f.id] === r.id)); return `<section class="section"><div class="section__head"><h2>${esc(ot.label)} (${rows.length})</h2><a href="#/t/${ot.id}/new?${f.id}=${encodeURIComponent(r.id)}">+ ${esc(ot.item)}</a></div><div class="list">${rows.length ? rows.map(x => itemHtml(ot, x)).join('') : `<div class="empty">עוד אין ${esc(ot.label)} ל${esc(t.item)} ${g(t, 'הזה', 'הזאת')}</div>`}</div></section>`; }).join('')}
      <div class="btn-row"><button class="btn btn--danger" data-delete="${t.id}" data-id="${esc(r.id)}">${icon('trash')}מחיקה</button></div>`;
  };

  views.form = (t, id, params) => {
    const r = id ? (DB.rows[t.id] || []).find(x => x.id === id) : null;
    if (id && !r) return views.detail(t, id);
    const values = r ? { ...r } : {};
    if (!r) {
      params.forEach((v, k) => { values[k] = v; });
      const sf = statusField(t);
      if (sf && !values[sf.id] && !t.currencyField) values[sf.id] = optList(sf)[0]?.v;
      for (const f of t.fields) {
        if (values[f.id]) continue;
        if (f.default) values[f.id] = f.default;
        if (f.defaultMe && me()) values[f.id] = me();
        if (f.defaultToday) { const d = new Date(); values[f.id] = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
      }
    }
    return `${topHtml(r ? `עריכת ${t.item}` : `${t.item} ${/ה$/.test(t.item) ? 'חדשה' : 'חדש'}`, '', r ? `#/t/${t.id}/${esc(r.id)}` : `#/t/${t.id}`)}
      <form class="form" data-form="${t.id}" data-id="${r ? esc(r.id) : ''}" novalidate>
        ${t.fields.map(f => fieldHtml(f, values[f.id], t, values)).join('')}
        <div style="height:70px"></div>
        <div class="savebar"><a class="btn btn--ghost" href="${r ? `#/t/${t.id}/${esc(r.id)}` : `#/t/${t.id}`}">ביטול</a><button class="btn btn--primary" type="submit">${icon('check')}שמירה</button></div>
      </form>`;
  };

  function fieldHtml(f, v, t, values) {
    const req = f.required ? ' <i>*</i>' : '';
    const id = `f-${f.id}`;
    const val = v ?? '';
    const wrap = (inner, labelFor = true) => `<div class="f" data-f="${f.id}">${labelFor ? `<label for="${id}">${esc(f.label)}${req}</label>` : `<span>${esc(f.label)}${req}</span>`}${inner}<span class="err" hidden></span></div>`;
    switch (f.type) {
      case 'longtext': return wrap(`${f.hint ? `<small class="muted f-hint">${esc(f.hint)}</small>` : ''}<textarea id="${id}" name="${f.id}" rows="${f.hint ? 5 : 3}">${esc(val)}</textarea>`);
      case 'phone': return wrap(`<input id="${id}" name="${f.id}" type="tel" inputmode="tel" dir="ltr" autocomplete="tel" value="${esc(val)}" placeholder="050-0000000">`);
      case 'email': return wrap(`<input id="${id}" name="${f.id}" type="email" inputmode="email" dir="ltr" value="${esc(val)}">`);
      case 'number': return wrap(`<input id="${id}" name="${f.id}" type="text" inputmode="decimal" dir="ltr" value="${esc(val)}">`);
      case 'money': return wrap(`<div class="money-in"><input id="${id}" name="${f.id}" type="text" inputmode="decimal" dir="ltr" value="${esc(val)}"><b data-cur>${t && t.currencyField ? esc(values[t.currencyField] || '€') : '₪'}</b></div>`);
      case 'date': return wrap(`<input id="${id}" name="${f.id}" type="date" value="${esc(val ? String(val).slice(0, 10) : '')}">`);
      case 'datetime': return wrap(`<input id="${id}" name="${f.id}" type="datetime-local" value="${esc(val ? toLocalInput(val) : '')}">`);
      case 'checkbox': return `<div class="f" data-f="${f.id}"><label class="switch">${esc(f.label)}<input type="checkbox" name="${f.id}" ${val ? 'checked' : ''}></label></div>`;
      case 'status':
      case 'select': return wrap(`<div class="pills" role="radiogroup">${optList(f).map(o => `<label class="${f.type === 'status' ? 'st' : ''}" style="--c:var(--c-${o.color || 'gray'})"><input type="radio" name="${f.id}" value="${esc(o.v)}" ${val === o.v ? 'checked' : ''}>${esc(o.v)}</label>`).join('')}</div>`, false);
      case 'relation': {
        const rt = T(f.table);
        const rows = [...(DB.rows[f.table] || [])].sort((a, b) => titleOf(rt, a).localeCompare(titleOf(rt, b), 'he'));
        return wrap(`<select id="${id}" name="${f.id}"><option value="">בחירת ${esc(rt.item)}</option>${rows.map(x => `<option value="${esc(x.id)}" ${val === x.id ? 'selected' : ''}>${esc(titleOf(rt, x))}</option>`).join('')}</select>`);
      }
      case 'media': return wrap(`<div class="photo-in media-in">${val ? mediaHtml(val) : ''}<div class="pick-row"><label class="btn btn--ghost btn--sm">${icon('camera')}צילום תמונה<input type="file" accept="image/*" capture="environment" data-photo="${f.id}" data-kind="media" hidden></label><label class="btn btn--ghost btn--sm">${icon('video')}צילום סרטון<input type="file" accept="video/*" capture="environment" data-photo="${f.id}" data-kind="media" hidden></label><label class="btn btn--ghost btn--sm">${icon('image')}${val ? 'החלפה מהגלריה' : 'מהגלריה'}<input type="file" accept="image/*,video/*" data-photo="${f.id}" data-kind="media" hidden></label></div><input type="hidden" name="${f.id}" value="${esc(val)}"></div>`, false);
      case 'file': return wrap(`<div class="photo-in file-in">${val ? `<a class="muted" href="${esc(val)}" target="_blank" rel="noopener">${icon('file')}קובץ מצורף</a>` : ''}<label class="btn btn--ghost btn--sm">${icon('file')}${val ? 'החלפה' : 'צירוף קובץ (PDF או תמונה)'}<input type="file" accept="application/pdf,image/*" data-photo="${f.id}" data-kind="file" hidden></label><input type="hidden" name="${f.id}" value="${esc(val)}"></div>`, false);
      case 'photo': return wrap(`<div class="photo-in">${val ? `<img src="${esc(val)}" alt="">` : ''}<div class="pick-row"><label class="btn btn--ghost btn--sm">${icon('camera')}${val ? 'צילום מחדש' : 'צילום'}<input type="file" accept="image/*" capture="environment" data-photo="${f.id}" hidden></label><label class="btn btn--ghost btn--sm">${icon('image')}מהגלריה<input type="file" accept="image/*" data-photo="${f.id}" hidden></label></div><input type="hidden" name="${f.id}" value="${esc(val)}"></div>`, false);
      default: return wrap(`<input id="${id}" name="${f.id}" type="text" value="${esc(val)}">`);
    }
  }

  views.settings = () => {
    const theme = document.documentElement.dataset.theme;
    const accent = DB.settings.accent || BP.brand?.accent || getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    const hasSamples = BP.tables.some(t => (DB.rows[t.id] || []).some(r => r._sample));
    const link = shareLink();
    return `${topHtml('הגדרות')}
      <section class="card set"><h3>מי אני</h3>
        <div class="pills">${PEOPLE.map(p => `<button class="chip-btn ${me() === p ? 'on' : ''}" data-me="${esc(p)}">${esc(p)}</button>`).join('')}</div>
        <p class="muted">לפי זה נקבע מי שילם ומי צילם כברירת מחדל, ומה המצב שלך בחשבון.</p>
      </section>
      ${LIVE && link ? `<section class="card set"><h3>הקישור של הטיול</h3>
        <p class="muted">שולחים לחברים, והם נכנסים מיד. מי שיש לו את הקישור רואה הכל, אז רק לקבוצה שלכם.</p>
        <div class="btn-row" style="margin:0;flex-wrap:wrap"><a class="btn btn--primary btn--sm" href="https://wa.me/?text=${encodeURIComponent('המערכת של הטיול לטונלה: ' + link)}" target="_blank" rel="noopener">${icon('chat')}שליחה בוואטסאפ</a><button class="btn btn--ghost btn--sm" data-copy-link>העתקה</button></div>
      </section>` : ''}
      <section class="card set"><h3>מסמכים ועוד</h3>
        <div class="btn-row" style="margin:0;flex-wrap:wrap"><a class="btn btn--ghost btn--sm" href="#/t/docs">${icon('file')}מסמכים</a><a class="btn btn--ghost btn--sm" href="#/t/memories">${icon('list')}התיעוד כרשימה</a></div>
      </section>
      <section class="card set"><h3>סגנון</h3>
        <div class="themes">${Object.entries(THEMES).map(([k, v]) => `<button class="theme-card ${k === theme ? 'on' : ''}" data-theme-pick="${k}"><span class="swatches">${v.sw.map(c => `<i style="background:${c}"></i>`).join('')}</span><b>${v.label}</b></button>`).join('')}</div>
        <div class="f"><label for="s-accent">צבע הדגשה</label><div style="display:flex;gap:10px;align-items:center"><input id="s-accent" type="color" data-accent value="${esc(accent.startsWith('#') ? accent : '#F9B914')}" style="width:64px;padding:4px"><button class="btn btn--ghost btn--sm" data-accent-reset>חזרה לברירת המחדל</button></div></div>
      </section>
      <section class="card set"><h3>ייצוא לאקסל</h3>
        <div class="btn-row" style="margin:0;flex-wrap:wrap">${BP.tables.map(t => `<button class="btn btn--ghost btn--sm" data-export="${t.id}">${icon('download')}${esc(t.label)}</button>`).join('')}</div>
      </section>
      <section class="card set"><h3>נתונים</h3>
        ${hasSamples ? `<button class="btn btn--ghost" data-clear-samples>מחיקת הדוגמאות</button>` : '<p class="muted">אין דוגמאות. כל מה שכאן אמיתי.</p>'}
        <a class="btn btn--ghost" href="blueprint.html">${icon('structure')}מבנה המערכת</a>
        ${LIVE ? `<p class="muted">מחובר לענן. כל שינוי מגיע לכולם תוך כמה שניות.</p>` : `<p class="demo-note"><b>מצב הדגמה.</b> הנתונים נשמרים רק בדפדפן הזה.</p>`}
      </section>
      <section class="card set"><h3>להוספה למסך הבית</h3>
        <p class="muted">באייפון: ב-Safari, כפתור השיתוף ואז "הוספה למסך הבית". באנדרואיד: התפריט של Chrome ואז "התקנת אפליקציה".</p>
      </section>`;
  };
  function shareLink() { return tripSecret ? location.href.split('#')[0].split('?')[0] + '#k=' + tripSecret : ''; }

  views.more = () => `${topHtml('עוד')}<div class="list">${BP.tables.slice(navTables().length).map(t => `<a class="item" href="#/t/${t.id}"><span class="item__av">${icon(t.icon || 'list')}</span><span class="item__main"><b>${esc(t.label)}</b><small>${(DB.rows[t.id] || []).length} ${esc(t.label)}</small></span></a>`).join('')}</div>`;

  // ---------- הרחבות (custom.js) ----------
  // מסך מיוחד: LazyApp.view('report', (params, h) => h.top('דוח') + '<div class="card set">...</div>')
  // ובקובץ המבנה: extraNav: [{ view: 'report', label: 'דוח', icon: 'chart' }]
  const customViews = {};
  const helpers = {
    get rows() { return DB.rows; },
    get settings() { return DB.settings; },
    table: T, field: F, display, money, relDay, esc, icon, itemHtml, mediaHtml, isVideo, isDone, statusField, dayDiff, me, people: PEOPLE, trip: TRIP, fab: fabHtml,
    top: (title, sub, back) => topHtml(title, sub, back),
    save: (tableId, row) => api.save(tableId, row),
    upload: (file, kind) => api.uploadPhoto(file, kind),
    get secret() { return tripSecret; },
    live: LIVE,
    remove: (tableId, id) => api.remove(tableId, id),
    toast: (text, undo) => toast(text, undo),
    render: () => render()
  };
  window.LazyApp = {
    view(name, fn) { customViews[name] = fn; if (root.querySelector('.app') && (location.hash.startsWith('#/x/' + name) || (name === 'home' && !parseRoute().parts.length))) render(); },
    helpers
  };

  // ---------- ציור ----------
  function render() {
    prevY = window.scrollY;
    const { parts, params } = parseRoute();
    let html = '';
    let active = 'home';
    if (parts[0] === 't' && T(parts[1])) {
      const t = T(parts[1]);
      active = navTables().includes(t) ? t.id : 'more';
      if (parts[2] === 'new') html = views.form(t, null, params);
      else if (parts[2] && parts[3] === 'edit') html = views.form(t, parts[2], params);
      else if (parts[2]) html = views.detail(t, parts[2]);
      else html = views.list(t);
    } else if (parts[0] === 'x' && customViews[parts[1]]) {
      active = 'x-' + parts[1];
      html = customViews[parts[1]](params, helpers);
    } else if (parts[0] === 'settings') { active = 'settings'; html = views.settings(); }
    else if (parts[0] === 'more') { active = 'more'; html = views.more(); }
    else html = views.home();
    const isForm = parts[2] === 'new' || parts[3] === 'edit';
    root.innerHTML = `<div class="app">${html}</div>${isForm ? '' : navHtml(active)}<div class="toast" role="status" aria-live="polite"><span></span><button hidden>ביטול</button></div>`;
    if (!PREVIEW) {
      // חוזרים לאותו מקום ברשימה כשחוזרים אחורה; מסך חדש נפתח מלמעלה
      const hash = location.hash || '#/';
      if (hash === lastHash) window.scrollTo(0, prevY);
      else {
        const back = wentBack || (lastHash && lastHash.startsWith(hash.replace(/\/$/, '') + '/'));
        window.scrollTo(0, back && scrollMemo[hash] ? scrollMemo[hash] : 0);
      }
      lastHash = hash; wentBack = false;
    }
  }
  const scrollMemo = {};
  let lastHash = '';
  let wentBack = false;
  let prevY = 0;
  window.addEventListener('popstate', () => { wentBack = true; });
  window.addEventListener('scroll', () => { if (lastHash && lastHash === (location.hash || '#/')) scrollMemo[lastHash] = window.scrollY; }, { passive: true });

  let toastTimer;
  function toast(text, undo) {
    const el = root.querySelector('.toast');
    if (!el) return;
    el.querySelector('span').textContent = text;
    const b = el.querySelector('button');
    b.hidden = !undo;
    b.onclick = undo ? async () => { el.classList.remove('on'); await undo(); } : null;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), undo ? 5000 : 2400);
  }

  // ---------- אירועים ----------
  root.addEventListener('input', e => {
    const s = e.target.closest('[data-search]');
    if (s) {
      ui.search[s.dataset.search] = s.value;
      const pos = s.selectionStart;
      render();
      const n = root.querySelector('[data-search]');
      if (n) { n.focus(); n.setSelectionRange(pos, pos); }
    }
  });

  root.addEventListener('click', async e => {
    const el = e.target.closest('button, a');
    if (!el) return;
    const d = el.dataset;
    if (d.filter !== undefined) { ui.filter[d.filter] = d.v; render(); return; }
    if (d.me) { lsSet(ME_STORE, d.me); if (LIVE) { try { await loadLive(false); } catch { DB.rows.expenses = (DB.rows.expenses || []).filter(r => !hiddenFromMe('expenses', r)); } } render(); toast(`שלום ${d.me}`); window.dispatchEvent(new Event('trip:me')); return; }
    if (d.bulk) {
      e.preventDefault(); e.stopPropagation();
      const t = T(d.bulk); const sf = statusField(t); const gf = F(t, t.group);
      const rows = (DB.rows[t.id] || []).filter(r => (d.g === undefined || (r[gf.id] || '') === d.g) && r[sf.id] !== d.v);
      if (!rows.length) return;
      const where = d.g === undefined ? 'בכל הרשימה' : `ב${d.g || 'בלי קטגוריה'}`;
      if (rows.length > 5 && !confirm(`לסמן ${rows.length} פריטים ${where} כ"${d.v}"?`)) return;
      const before = rows.map(r => ({ ...r }));
      el.disabled = true;
      bulkBusy++;
      try {
        for (let i = 0; i < rows.length; i += 8) await Promise.all(rows.slice(i, i + 8).map(r => api.save(t.id, { ...r, [sf.id]: d.v })));
        render();
        toast(`סומנו ${rows.length} פריטים כ"${d.v}"`, async () => { bulkBusy++; try { for (let i = 0; i < before.length; i += 8) await Promise.all(before.slice(i, i + 8).map(r => api.save(t.id, r))); } finally { bulkBusy--; } render(); });
      } catch (err) { toast(err.message || 'העדכון נכשל'); render(); }
      finally { bulkBusy--; }
      return;
    }
    if (d.cycle) {
      e.preventDefault(); e.stopPropagation();
      const t = T(d.cycle); const r = DB.rows[t.id].find(x => x.id === d.id); const sf = statusField(t);
      const opts = optList(sf); const next = opts[(opts.findIndex(o => o.v === r[sf.id]) + 1) % opts.length].v;
      try { await api.save(t.id, { ...r, [sf.id]: next }); render(); } catch (err) { toast(err.message || 'העדכון נכשל'); }
      return;
    }
    if (el.hasAttribute('data-copy-link')) { try { await navigator.clipboard.writeText(shareLink()); toast('הקישור הועתק'); } catch { prompt('העתיקו את הקישור:', shareLink()); } return; }
    if (d.mode) { ui.mode[d.mode] = d.v; render(); return; }
    if (d.setStatus) {
      const t = T(d.t); const r = DB.rows[t.id].find(x => x.id === d.id); const sf = statusField(t);
      try { await api.save(t.id, { ...r, [sf.id]: d.setStatus }); render(); toast(`עודכן: ${d.setStatus}`); } catch (err) { toast(err.message || 'העדכון נכשל'); }
      return;
    }
    if (d.delete) {
      const t = T(d.delete); const r = DB.rows[t.id].find(x => x.id === d.id);
      try {
        await api.remove(t.id, r.id);
        location.hash = `#/t/${t.id}`;
        setTimeout(() => toast(`${t.item} ${g(t, 'נמחק', 'נמחקה')}`, async () => { await api.save(t.id, r); render(); }), 30);
      } catch (err) { toast(err.message || 'המחיקה נכשלה'); }
      return;
    }
    if (d.themePick) { await api.saveSettings({ theme: d.themePick }); applyTheme(); render(); return; }
    if (el.hasAttribute('data-accent-reset')) { await api.saveSettings({ accent: '' }); applyTheme(); render(); return; }
    if (d.export) { exportCsv(T(d.export)); return; }
    if (el.hasAttribute('data-clear-samples')) {
      for (const t of BP.tables) DB.rows[t.id] = (DB.rows[t.id] || []).filter(r => !r._sample);
      Demo.persist(); render(); toast('הדוגמאות נמחקו.');
      return;
    }
    if (el.hasAttribute('data-logout')) { await sb.auth.signOut(); location.reload(); }
  });

  root.addEventListener('change', async e => {
    const s = e.target.closest('[data-setting]');
    if (s) { await api.saveSettings({ [s.dataset.setting]: s.value.trim() }); toast('נשמר'); return; }
    const a = e.target.closest('[data-accent]');
    if (a) { await api.saveSettings({ accent: a.value }); applyTheme(); return; }
    if (e.target.name === 'currency') { const b = root.querySelector('[data-cur]'); if (b) b.textContent = e.target.value; }
    const p = e.target.closest('[data-photo]');
    if (p && p.files[0]) {
      const kind = p.dataset.kind || 'photo';
      const form = p.closest('form');
      const submit = form && form.querySelector('[type=submit]');
      try {
        if (submit) submit.disabled = true;
        toast(/^video/.test(p.files[0].type) ? 'מעלה סרטון, זה יכול לקחת דקה...' : 'מעלה...');
        const url = await api.uploadPhoto(p.files[0], kind);
        const box = p.closest('.photo-in');
        box.querySelector('input[type=hidden]').value = url;
        box.querySelectorAll('img, video, a.muted').forEach(x => x.remove());
        if (kind === 'file') box.insertAdjacentHTML('afterbegin', `<a class="muted" href="${esc(url)}" target="_blank" rel="noopener">${icon('file')}${esc(p.files[0].name)}</a>`);
        else box.insertAdjacentHTML('afterbegin', kind === 'media' ? mediaHtml(url) : `<img src="${esc(url)}" alt="">`);
        toast('עלה בהצלחה');
      } catch (err) { toast(err.message || 'ההעלאה נכשלה'); }
      finally { if (submit) submit.disabled = false; }
    }
  });

  root.addEventListener('submit', async e => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const t = T(form.dataset.form);
    const old = form.dataset.id ? DB.rows[t.id].find(x => x.id === form.dataset.id) : null;
    const row = old ? { ...old } : {};
    let firstBad = null;
    for (const f of t.fields) {
      const box = form.querySelector(`[data-f="${f.id}"]`);
      const err = box?.querySelector('.err');
      let v;
      if (f.type === 'checkbox') v = form.querySelector(`[name="${f.id}"]`).checked;
      else if (f.type === 'status' || f.type === 'select') v = form.querySelector(`[name="${f.id}"]:checked`)?.value || '';
      else v = (form.querySelector(`[name="${f.id}"]`)?.value || '').trim();
      if (f.type === 'money' || f.type === 'number') v = v === '' ? '' : Number(String(v).replace(/[^\d.-]/g, ''));
      if (f.type === 'datetime' && v) v = new Date(v).toISOString();
      let bad = '';
      if (f.required && (v === '' || v == null)) bad = 'שדה חובה';
      else if (f.type === 'phone' && v && digits(v).length < 9) bad = 'מספר טלפון לא תקין';
      else if (f.type === 'email' && v && !/^\S+@\S+\.\S+$/.test(v)) bad = 'כתובת מייל לא תקינה';
      if (box) { box.classList.toggle('bad', Boolean(bad)); if (err) { err.hidden = !bad; err.textContent = bad; } }
      if (bad && !firstBad) firstBad = box;
      row[f.id] = v;
    }
    if (firstBad) { firstBad.scrollIntoView({ block: 'center' }); return; }
    delete row._sample;
    try {
      const saved = await api.save(t.id, row);
      location.hash = !old && t.after ? t.after : (t.group && !old) ? `#/t/${t.id}` : `#/t/${t.id}/${saved.id}`;
      setTimeout(() => toast(old ? 'השינויים נשמרו' : `${t.item} ${g(t, 'נוסף', 'נוספה')}`), 30);
    } catch (err) { toast(err.message || 'השמירה נכשלה'); }
  });

  function exportCsv(t) {
    const cols = t.fields;
    const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = (DB.rows[t.id] || []).map(r => cols.map(f => cell(f.type === 'relation' ? display(t, f, r[f.id]) : f.type === 'datetime' && r[f.id] ? new Date(r[f.id]).toLocaleString('he-IL') : r[f.id])).join(','));
    const csv = '﻿' + [cols.map(f => cell(f.label)).join(','), ...rows].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${t.label}-${new Date().toLocaleDateString('sv-SE')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast('הקובץ ירד');
  }

  // ---------- כניסה לענן עם קישור סודי ----------
  function loadScript(src) {
    return new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = reject; document.head.append(s); });
  }
  async function sha(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
  }
  function screen(html) { root.innerHTML = `<div class="login"><div class="card login-card">${html}</div></div>`; }
  function renderNoKey() {
    screen(`<h1>${esc(BP.name)}</h1><p class="muted">כדי להיכנס צריך את הקישור של הטיול. בקשו אותו בקבוצת הוואטסאפ ולחצו עליו.</p>
      <form class="paste" data-paste><label for="paste-u"><b>או הדביקו כאן את הקישור</b></label><input id="paste-u" name="u" inputmode="url" autocomplete="off" placeholder="הקישור של הטיול">
        <div class="btn-row"><button type="button" class="btn btn--ghost" data-paste-clip>הדבקה</button><button class="btn btn--primary">כניסה</button></div>
        <p class="muted" data-paste-err hidden>זה לא נראה כמו הקישור של הטיול. העתיקו אותו שוב מהוואטסאפ.</p></form>`);
    // אחרי התקנה במסך הבית באייפון, האפליקציה נפתחת בלי הכניסה של Safari. כאן מדביקים את הקישור פעם אחת
    const f = root.querySelector('[data-paste]');
    const tryKey = v => { const k = String(v || '').match(/[#&]k=([A-Za-z0-9_-]{16,})/); if (!k) { f.querySelector('[data-paste-err]').hidden = false; return; } lsSet(KEY_STORE, k[1]); start(); };
    f.addEventListener('submit', e => { e.preventDefault(); tryKey(f.u.value); });
    f.querySelector('[data-paste-clip]').addEventListener('click', async () => { try { f.u.value = await navigator.clipboard.readText(); tryKey(f.u.value); } catch { f.u.focus(); } });
  }
  function renderWho(next) {
    screen(`<h1>${esc(BP.name)}</h1><p class="muted">מי אתה?</p><div class="who">${PEOPLE.map(p => `<button class="btn btn--primary" data-who="${esc(p)}">${esc(p)}</button>`).join('')}</div>`);
    root.querySelectorAll('[data-who]').forEach(b => b.addEventListener('click', () => { lsSet(ME_STORE, b.dataset.who); next(); }));
  }
  function seedLive() {
    const out = seedRows();
    const tasks = [];
    silent = true;
    for (const t of BP.tables) for (const r of out[t.id] || []) if (!r._sample) { const { _sample, ...row } = r; tasks.push(api.save(t.id, row)); }
    return Promise.all(tasks).finally(() => { silent = false; });
  }
  async function loadLive(first) {
    const { data: recs, error } = await sb.rpc('ski_list', { secret: tripSecret });
    if (error) throw new Error('לא הצלחנו לטעון. בדקו את החיבור לאינטרנט.');
    if (recs === null || (first && recs.length === 0 && !(await tripOk()))) throw new Error('הקישור לא תקין. בקשו מחדש את הקישור בקבוצה.');
    const rows = {};
    for (const t of BP.tables) rows[t.id] = [];
    let settings = null;
    for (const r of recs) {
      if (r.tbl === '_settings') { settings = r.data || {}; continue; }
      if (hiddenFromMe(r.tbl, r.data || {})) continue;
      if (r.tbl === 'tasks' && String(r.id).startsWith('zman-')) continue; // תזכורות תפילה: שורות שהענן קורא, לא משימות של הטיול
      (rows[r.tbl] || (rows[r.tbl] = [])).push({ ...r.data, id: r.id, created_at: r.created_at, updated_at: r.updated_at });
    }
    DB.rows = rows;
    DB.settings = settings || {};
    if (first && !settings) {
      DB.settings = { seeded: new Date().toISOString() };
      await api.saveSettings({});
      await seedLive();
    }
  }
  async function tripOk() { const { data } = await sb.rpc('ski_trip_ok', { code: tripCode }); return Boolean(data); }
  let pollTimer;
  let bulkBusy = 0; // בזמן סימון של הרבה פריטים לא מרעננים, כדי שלא יופיע מצב חצי מעודכן
  let lastPoll = Date.now();
  function startPolling() {
    const tick = async () => {
      if (document.hidden || bulkBusy) return;
      const { parts } = parseRoute();
      const editing = parts[2] === 'new' || parts[3] === 'edit' || root.querySelector('input:focus:not([data-keep]), textarea:focus:not([data-keep])');
      if (editing) return;
      try {
        const before = JSON.stringify(DB.rows);
        await loadLive(false);
        if (JSON.stringify(DB.rows) !== before) { const y = window.scrollY; const keep = root.querySelector('[data-keep]:focus'); render(); window.scrollTo(0, y); if (keep) { const n = root.querySelector('[data-keep]'); if (n) n.focus(); } window.dispatchEvent(new Event('trip:refresh')); }
      } catch { /* ננסה שוב בפעם הבאה */ }
    };
    clearInterval(pollTimer);
    pollTimer = setInterval(() => { if (location.hash.startsWith('#/x/chat') || Date.now() - lastPoll > 11000) { lastPoll = Date.now(); tick(); } }, 4000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  }

  // ---------- הפעלה ----------
  let rendering = false;
  function boot() {
    applyTheme();
    if (!me() && PEOPLE.length && !PREVIEW) { renderWho(boot); return; }
    render();
    if (!rendering) { window.addEventListener('hashchange', render); rendering = true; }
  }
  async function start() {
    if (!LIVE || PREVIEW) { DB = Demo.load(); boot(); return; }
    const m = location.hash.match(/[#&]k=([A-Za-z0-9_-]{16,})/);
    if (m) { lsSet(KEY_STORE, m[1]); history.replaceState(null, '', location.pathname + location.search + '#/'); }
    tripSecret = lsGet(KEY_STORE);
    applyTheme();
    if (!tripSecret) { renderNoKey(); return; }
    screen('<p class="muted">טוען...</p>');
    try {
      tripCode = await sha(tripSecret);
      await loadScript(SUPABASE_JS);
      sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: false } });
      await loadLive(true);
      boot();
      startPolling();
    } catch (err) {
      screen(`<h1>לא הצלחנו להתחבר</h1><p class="muted">${esc(err.message || 'בדקו את החיבור לאינטרנט ונסו שוב.')}</p><button class="btn btn--primary" onclick="location.reload()">לנסות שוב</button>${window.tripSos ? window.tripSos() : '<p style="margin-top:18px"><a class="btn btn--danger" href="tel:112">חירום באיטליה: 112</a></p>'}`);
    }
  }

  // התקנה כאפליקציה (מסך הבית ועבודה עם קליטה חלשה): רק כשהמערכת באוויר
  if (/^https?:$/.test(location.protocol) && !PREVIEW) {
    const m = document.createElement('link');
    m.rel = 'manifest';
    m.href = 'manifest.webmanifest';
    // באייפון: כתובת הפתיחה של האייקון כוללת את הקישור הסודי, כדי שהאפליקציה תיפתח מחוברת
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const key = (location.hash.match(/[#&]k=([A-Za-z0-9_-]{16,})/) || [])[1] || lsGet(KEY_STORE);
    if (ios && key) {
      const base = new URL('./', location.href).href;
      m.href = 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify({ name: 'טונלה 2026', short_name: 'טונלה', lang: 'he', dir: 'rtl', start_url: base + 'index.html#k=' + key, scope: base, display: 'standalone', background_color: '#FFF9EF', theme_color: '#FFF9EF', icons: [{ src: base + 'icon-512.png', sizes: '512x512', type: 'image/png' }] }));
    }
    document.head.append(m);
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  start();
})();
