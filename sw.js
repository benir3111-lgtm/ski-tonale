// שומר את קבצי המערכת בטלפון, כדי שהיא תיפתח מהר גם עם קליטה חלשה.
// הנתונים עצמם תמיד מגיעים מהענן.
const CACHE = 'ski-tonale-v76';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'blueprint.js', 'config.js', 'custom.js', 'push.js', 'guest-pub.js', 'track.html', 'slopes-map.js', 'maplibre.js', 'maplibre.css', 'icon.svg', 'icon-512.png', 'manifest.webmanifest'];

const PREF = 'ski-pref'; // בחירות של הטלפון הזה, נשארות גם אחרי עדכון גרסה

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== PREF).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // קודם הרשת, ואם אין קליטה, מהזיכרון
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request)));
});

// תזכורת תפילה. הענן שולח לכל הטלפונים שלוש פעמים, ומי שלא הפעיל אותה לא שומע ולא רואה כלום.
// מי שהפעיל שומע פעם אחת. אם הטלפון עוד לא יודע מה נבחר, התזכורת מופיעה
async function zman(d) {
  const c = await caches.open(PREF);
  const read = async k => { const r = await c.match(k); return r ? r.text() : ''; };
  const off = (await read('zman')) === 'off', again = (await read('zman-last')) === d.tag;
  const show = o => self.registration.showNotification(d.title || 'זמני התפילות', { body: d.body || '', icon: 'icon-512.png', badge: 'apple-touch-icon.png', dir: 'rtl', lang: 'he', data: { url: './#/x/zmanim' }, ...o });
  if (off || again) {
    // הדפדפן מחייב להציג משהו, לכן מציגים בשקט וסוגרים מיד. התזכורת המקורית נשארת
    await show({ tag: 'zman-quiet', silent: true });
    (await self.registration.getNotifications({ tag: 'zman-quiet' })).forEach(n => n.close());
    return;
  }
  await c.put('zman-last', new Response(d.tag));
  await show({ tag: d.tag, vibrate: [400, 200, 400] });
}

// התראה על שינוי של אחד החברים (נשלחת מהענן)
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  if (String(d.tag || '').startsWith('alarm-zman')) { e.waitUntil(zman(d)); return; }
  e.waitUntil(self.registration.showNotification(d.title || 'טונלה 2026', {
    body: d.body || '',
    icon: 'icon-512.png',
    badge: 'apple-touch-icon.png',
    tag: d.tag || undefined,
    renotify: Boolean(d.tag),
    // תזכורת של משימה: רטט ארוך, וההתראה נשארת עד שסוגרים אותה
    ...(String(d.tag || '').startsWith('alarm') ? { vibrate: [800, 300, 800, 300, 800, 300, 800, 300, 800], requireInteraction: true } : {}),
    dir: 'rtl',
    lang: 'he',
    data: { url: d.url || './' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const w = list.find(c => 'focus' in c);
    if (w) { if ('navigate' in w) w.navigate(url).catch(() => {}); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
