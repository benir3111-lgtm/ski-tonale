// שומר את קבצי המערכת בטלפון, כדי שהיא תיפתח מהר גם עם קליטה חלשה.
// הנתונים עצמם תמיד מגיעים מהענן.
const CACHE = 'ski-tonale-v53';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'blueprint.js', 'config.js', 'custom.js', 'push.js', 'slopes-map.js', 'maplibre.js', 'maplibre.css', 'icon.svg', 'icon-512.png', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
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

// התראה על שינוי של אחד החברים (נשלחת מהענן)
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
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
