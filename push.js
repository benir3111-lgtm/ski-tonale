// התראות בטלפון: כל שינוי שאחד החברים עושה קופץ אצל השניים האחרים.
// כל אחד מפעיל פעם אחת בטלפון שלו. השליחה עצמה נעשית בענן (Supabase Edge Function בשם ski-notify).
(function () {
  'use strict';
  const L = window.LazyApp;
  const h = L && L.helpers;
  const C = window.APP_CONFIG || {};
  if (!h || !h.live || !C.supabaseUrl) return;
  const VAPID_PUBLIC = 'BDekGlFBYOrVRDIN8m68xq4_ZDpW2TSqQ1SyTdi08dIIyqpyJgII-6IjiWFY3i1wxv5HbbPWGla6F02kjuPJW_c';
  const FN = C.supabaseUrl.replace(/\/$/, '') + '/functions/v1/ski-notify';
  const SUBS = 'push_subs';
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const device = () => (isIOS ? 'אייפון' : /android/i.test(navigator.userAgent) ? 'אנדרואיד' : 'מחשב');
  const b64 = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0)); };
  const HIDE_KEY = 'ski-push-banner-hidden';
  const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ריק */ } };

  const post = (body, keepalive) => fetch(FN, { method: 'POST', keepalive: Boolean(keepalive), headers: { 'Content-Type': 'application/json', apikey: C.supabaseKey }, body: JSON.stringify({ secret: h.secret, ...body }) });

  // ---------- ניסוח ההודעה ----------
  const SKIP = new Set([SUBS, '_settings']);
  const T = id => h.table(id);
  const nameOf = (t, r) => (t && r && r[t.title]) || '';
  const verb = (op, f) => ({ add: f ? 'הוסיף' : 'הוסיף', edit: 'עדכן', delete: 'מחק' }[op]);
  function describe(e) {
    const by = h.me() || 'מישהו';
    const r = e.row || {};
    if (e.table === 'chat') {
      if (e.op !== 'add') return null;
      const txt = r.text ? String(r.text).replace(/\s+/g, ' ').slice(0, 140) : '';
      return { title: `${by} בקבוצה`, body: r.photo ? (txt ? 'תמונה: ' + txt : 'שלח תמונה') : txt, url: './#/x/chat', tag: 'chat', chat: true };
    }
    if (e.table === 'transfers') {
      return { body: `${r.from} ${e.op === 'delete' ? 'ביטל העברה של' : 'העביר ל' + r.to} ${h.money(r.amount, r.currency)}`, url: './#/x/balance', tag: 'balance' };
    }
    const t = T(e.table);
    if (!t) return null;
    const title = nameOf(t, r);
    if (e.table === 'memories') {
      if (e.op === 'add') return { body: `${by} העלה ${h.isVideo(r.media) ? 'סרטון' : 'תמונה'} לאלבום${r.caption ? ': ' + r.caption : ''}`, url: './#/x/album', tag: 'album' };
      return { body: `${by} ${verb(e.op)} ${t.item} באלבום`, url: './#/x/album', tag: 'album' };
    }
    const sf = h.statusField(t);
    if (e.op === 'edit' && sf && e.old && e.old[sf.id] !== r[sf.id] && t.id !== 'expenses') {
      return { body: `${by} סימן "${r[sf.id]}": ${title}`, url: `./#/t/${t.id}/${r.id}`, tag: t.id };
    }
    const amount = t.money && r[t.money] ? ' · ' + h.money(r[t.money], t.currencyField ? r[t.currencyField] : '') : '';
    return { body: `${by} ${verb(e.op)} ${t.item}: ${title}${amount}`, url: e.op === 'delete' ? `./#/t/${t.id}` : `./#/t/${t.id}/${r.id}`, tag: t.id };
  }

  // כמה שינויים ברצף (למשל אריזה של כמה פריטים) נשלחים כהתראה אחת
  let queue = [];
  let timer = null;
  function flush(keepalive) {
    clearTimeout(timer); timer = null;
    if (!queue.length) return;
    const items = queue; queue = [];
    const by = h.me() || 'מישהו';
    let msg;
    if (items.length === 1) msg = items[0];
    else {
      const tables = [...new Set(items.map(x => x.tag))];
      const t = T(tables[0]);
      if (tables.length === 1 && tables[0] === 'album') msg = { body: `${by} העלה ${items.length} תמונות וסרטונים לאלבום`, url: './#/x/album', tag: 'album' };
      else if (tables.length === 1 && t) msg = { body: `${by} עדכן ${items.length} פריטים ב${t.label}`, url: `./#/t/${t.id}`, tag: t.id };
      else msg = { body: `${by} עשה ${items.length} שינויים בטיול`, url: './', tag: 'trip' };
    }
    post({ by: h.me(), title: h.settings.name || 'טונלה 2026', ...msg }, keepalive).catch(() => {});
  }
  window.addEventListener('trip:change', ev => {
    const e = ev.detail || {};
    if (SKIP.has(e.table)) return;
    if (e.op === 'edit' && e.old) {
      const strip = o => { const { updated_at, created_at, _sample, ...rest } = o || {}; return JSON.stringify(Object.keys(rest).sort().map(k => [k, rest[k] ?? ''])); };
      if (strip(e.old) === strip(e.row)) return; // נשמר בלי שינוי אמיתי
    }
    // הוצאה אישית לא נשלחת לאף אחד. כשהיא הופכת למשותפת היא נחשבת הוצאה חדשה
    const personal = r => Boolean(r) && r.split === 'הוצאה אישית';
    if (e.table === 'expenses' && personal(e.row)) return;
    const m = describe(e.table === 'expenses' && e.op === 'edit' && personal(e.old) ? { ...e, op: 'add', old: null } : e);
    if (!m) return;
    if (m.chat) { const { chat, ...msg } = m; post({ by: h.me(), ...msg }).catch(() => {}); return; }
    queue.push(m);
    clearTimeout(timer);
    // בזמן העלאה של הרבה קבצים מחכים לסוף, כדי שהחברים יקבלו התראה אחת
    const go = () => { if (window.tripUploading) timer = setTimeout(go, 3000); else flush(); };
    timer = setTimeout(go, 6000);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(true); });
  window.addEventListener('pagehide', () => flush(true));

  // ---------- הפעלה וכיבוי במכשיר ----------
  const subs = () => h.rows[SUBS] || [];
  // מזהה קבוע לכל מכשיר, כדי שאותו טלפון לא יירשם פעמיים ויקבל כל התראה כמה פעמים
  const subId = ep => 'push-' + String(ep).replace(/[^A-Za-z0-9]/g, '').slice(-48);
  async function currentSub() {
    if (!supported) return null;
    const reg = await navigator.serviceWorker.ready;
    return reg.pushManager.getSubscription();
  }
  async function isOn() { const s = await currentSub(); return Boolean(s && Notification.permission === 'granted'); }
  async function enable() {
    lsSet(HIDE_KEY, String(Date.now()));
    if (!h.me()) { h.toast('קודם בחרו מי אתם בהגדרות'); return; }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { h.toast('ההתראות לא אושרו. אפשר לאשר אותן בהגדרות של הטלפון.'); return; }
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLIC) }));
    const j = sub.toJSON();
    const old = subs().find(r => r.endpoint === j.endpoint);
    await h.save(SUBS, { ...(old || { id: subId(j.endpoint) }), endpoint: j.endpoint, keys: j.keys, who: h.me(), device: device() });
    h.toast('ההתראות הופעלו');
    test(true);
  }
  async function disable() {
    const sub = await currentSub();
    if (sub) {
      const r = subs().find(x => x.endpoint === sub.endpoint);
      await sub.unsubscribe();
      if (r) await h.remove(SUBS, r.id);
    }
    h.toast('ההתראות כובו בטלפון הזה');
  }
  async function test(quiet) {
    const sub = await currentSub();
    if (!sub) return;
    const res = await post({ test: true, endpoint: sub.endpoint, title: 'טונלה 2026 · ההתראות פועלות', body: 'ככה יקפוץ לך כל שינוי שאבי, ברוך או בני עושים.', url: './' });
    if (!quiet) h.toast(res.ok ? 'נשלחה התראת בדיקה' : 'שליחת הבדיקה נכשלה');
  }
  // אם "מי אני" השתנה, מעדכנים את שם הבעלים של המנוי
  async function syncWho() {
    const sub = await currentSub();
    if (!sub) return;
    const r = subs().find(x => x.endpoint === sub.endpoint);
    if (r && r.who !== h.me()) await h.save(SUBS, { ...r, who: h.me() });
  }

  function iosHint() {
    return 'באייפון, התראות עובדות רק מהאייקון במסך הבית: ב-Safari לוחצים על כפתור השיתוף, "הוספה למסך הבית", ופותחים את המערכת משם.';
  }
  function missingLine() {
    const who = new Set(subs().map(s => s.who).filter(Boolean));
    const miss = (h.people || []).filter(p => !who.has(p));
    return miss.length ? `עוד לא הפעילו: ${miss.join(', ')}.` : '';
  }
  // מי שכבר מקבל התראות לא נשאל שוב. מי שלא, יקבל תזכורת עדינה פעם ביום
  const hiddenNow = () => { const v = Number(lsGet(HIDE_KEY) || 0); return v > 1 && Date.now() - v < 24 * 3600e3; };
  async function cardHtml(compact) {
    const who = [...new Set(subs().map(s => s.who).filter(Boolean))];
    const whoLine = who.length ? `מקבלים התראות: ${who.join(', ')}.` : 'עוד אף אחד לא הפעיל התראות.';
    if (!supported) return `<h3>התראות</h3><p class="muted">${isIOS && !standalone ? iosHint() : 'הדפדפן הזה לא תומך בהתראות.'}</p><p class="muted">${whoLine}</p>`;
    const on = await isOn();
    if (compact) {
      return `<div class="push-banner__txt"><b>להפעיל התראות?</b><small>כל הוצאה, תמונה או שינוי של החברים יקפצו לך בטלפון. ${missingLine()}</small></div>
        <div class="push-banner__btns"><button class="btn btn--primary btn--sm" data-push="on">הפעלה</button><button class="link-btn" data-push="later">לא עכשיו</button></div>`;
    }
    return `<h3>התראות</h3>
      <p class="muted">${on ? '<b style="color:var(--c-green)">פעילות בטלפון הזה.</b> כל שינוי של החברים יקפוץ לך.' : 'כבויות בטלפון הזה.'} ${whoLine}</p>
      <div class="btn-row" style="margin:0;flex-wrap:wrap">${on
        ? '<button class="btn btn--ghost btn--sm" data-push="test">שליחת התראת בדיקה</button><button class="btn btn--ghost btn--sm" data-push="off">כיבוי</button>'
        : `<button class="btn btn--primary btn--sm" data-push="on">${h.icon('check')}הפעלת התראות בטלפון הזה</button>`}</div>`;
  }

  const app = document.getElementById('app');
  async function decorate() {
    const root = app.querySelector('.app');
    if (!root) return;
    const hash = location.hash || '#/';
    if (hash.startsWith('#/settings') && !root.querySelector('.push-card')) {
      const sec = document.createElement('section');
      sec.className = 'card set push-card';
      const first = root.querySelector('.card.set');
      if (first) first.after(sec); else root.append(sec);
      sec.innerHTML = await cardHtml(false);
    }
    const home = hash === '#/' || hash === '#' || hash === '';
    if (home && !root.querySelector('.push-banner') && !hiddenNow()) {
      const show = supported ? Notification.permission === 'default' : (isIOS && !standalone);
      if (!show || root.querySelector('.push-banner')) return;
      const sec = document.createElement('section');
      sec.className = 'card push-banner';
      sec.innerHTML = supported ? await cardHtml(true)
        : `<div class="push-banner__txt"><b>רוצה התראות על כל שינוי?</b><small>${iosHint()} ${missingLine()}</small></div><div class="push-banner__btns"><button class="link-btn" data-push="later">הבנתי</button></div>`;
      const hero = root.querySelector('.hero-trip');
      if (hero) hero.after(sec); else root.prepend(sec);
    }
  }
  new MutationObserver(() => { decorate(); }).observe(app, { childList: true });
  decorate();
  setTimeout(syncWho, 3000);
  // אם כבר אישרו פעם אחת, מחדשים את החיבור בשקט בלי לשאול שוב
  setTimeout(async () => {
    try {
      if (!supported || Notification.permission !== 'granted' || !h.me()) return;
      lsSet(HIDE_KEY, String(Date.now()));
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLIC) }));
      const j = sub.toJSON();
      if (!subs().some(r => r.endpoint === j.endpoint)) await h.save(SUBS, { id: subId(j.endpoint), endpoint, keys: j.keys, who: h.me(), device: device() });
    } catch { /* ריק */ }
  }, 4000);

  app.addEventListener('click', async e => {
    const b = e.target.closest('[data-push]');
    if (!b) return;
    lsSet(HIDE_KEY, String(Date.now()));
    if (b.dataset.push === 'later') { lsSet(HIDE_KEY, String(Date.now())); b.closest('.push-banner')?.remove(); return; }
    b.disabled = true;
    try {
      if (b.dataset.push === 'on') await enable();
      if (b.dataset.push === 'off') await disable();
      if (b.dataset.push === 'test') await test();
    } catch (err) { h.toast(err.message || 'משהו לא הצליח'); }
    b.disabled = false;
    app.querySelector('.push-banner')?.remove();
    const card = app.querySelector('.push-card');
    if (card) card.innerHTML = await cardHtml(false);
  });
  window.addEventListener('trip:me', syncWho);
})();
