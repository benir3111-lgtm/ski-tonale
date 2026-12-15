// דף האורחים: האפליקציה של אחד מחברי הטיול מפרסמת לאורחים רשימה של התמונות והסרטונים בלבד.
// הקישור לאורחים לא מכיל את הקוד הסודי. אין בו הוצאות, מסמכים, טלפונים או צ'אט, ואי אפשר לערוך דרכו.
(() => {
  const C = window.APP_CONFIG, h = window.LazyApp && window.LazyApp.helpers;
  if (!C || !C.supabaseUrl || !h) return;
  const BASE = C.supabaseUrl + '/storage/v1/object/', H = { apikey: C.supabaseKey, Authorization: 'Bearer ' + C.supabaseKey };
  const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
  let ids = null;
  // fid: תיקייה סודית של רשימת התמונות. האורח מקבל אותה רק אחרי שאחד מחברי הטיול אישר אותו
  const keys = async () => ids || (ids = { trip: (await sha(h.secret)).slice(0, 32), gid: (await sha(h.secret + '|guest|1')).slice(0, 20), fid: (await sha(h.secret + '|feed|1')).slice(0, 32) });
  const link = async () => { const k = await keys(); return new URL('guest.html', location.href.split('#')[0].split('?')[0]).href + '#' + k.trip + k.gid; };
  const pub = p => `${BASE}public/ski-trip/${p}`;
  const put = (p, body, type) => fetch(`${BASE}ski-trip/${p}`, { method: 'POST', headers: { ...H, 'Content-Type': type, 'cache-control': 'max-age=31536000' }, body });
  const exists = async p => { const r = await fetch(pub(p) + '?x=' + Date.now(), { method: 'HEAD', cache: 'no-store' }); if (r.status >= 500) throw new Error('cloud'); return r.ok; };
  async function last(dir, from) {
    let lo = from; // lo קיים (או 0)
    if (lo && !await exists(`${dir}/${lo}.json`)) lo = 0;
    let step = 1; while (await exists(`${dir}/${lo + step}.json`)) { lo += step; step *= 2; }
    for (let hi = lo + step; hi - lo > 1;) { const m = (lo + hi) >> 1; if (await exists(`${dir}/${m}.json`)) lo = m; else hi = m; }
    return lo;
  }
  // תמונה קטנה, כדי שהדף ייפתח לאורחים מהר ולא יבזבז גלישה
  async function thumb(dir, media) {
    const name = `${dir}/t-${media.split('/').pop().replace(/\.\w+$/, '')}.jpg`;
    if (await exists(name)) return true;
    const vid = /\.(mp4|mov|webm|m4v|3gp)$/i.test(media);
    const el = vid ? document.createElement('video') : new Image();
    el.crossOrigin = 'anonymous';
    await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error('slow')), 25000), fin = () => { clearTimeout(t); ok(); };
      el.onerror = () => { clearTimeout(t); no(new Error('media')); };
      if (vid) { el.muted = true; el.playsInline = true; el.preload = 'auto'; el.onloadeddata = () => { el.currentTime = Math.min(2, (el.duration || 1) / 3); }; el.onseeked = fin; } else el.onload = fin;
      el.src = media + (vid ? '' : '?t=1');
    });
    const w = el.videoWidth || el.naturalWidth, hh = el.videoHeight || el.naturalHeight, k = Math.min(1, 560 / Math.min(w, hh));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(hh * k); c.getContext('2d').drawImage(el, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .78));
    if (vid) { el.removeAttribute('src'); el.load(); }
    return b ? (await put(name, b, 'image/jpeg')).ok : false;
  }
  const plain = list => JSON.stringify(list.map(({ t, ...r }) => r));
  let busy = false, again = false, timer = 0;
  async function publish() {
    if (!h.secret || navigator.onLine === false || window.tripUploading) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      const { trip, gid, fid } = await keys(), dir = `${trip}/g-${gid}`, fdir = `${trip}/x-${fid}`, LS = 'ski-guest-xn';
      // תמיד רשימה טרייה מהענן, כדי שטלפון שהתעורר לא יפרסם מצב ישן
      const res = await fetch(C.supabaseUrl + '/rest/v1/rpc/ski_list', { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ secret: h.secret }) });
      if (!res.ok) return;
      const recs = await res.json();
      const receipts = new Set(recs.filter(r => r.tbl === 'expenses').map(r => r.data.receipt).filter(Boolean));
      const own = `${BASE}public/ski-trip/${trip}/`;
      const list = recs.filter(r => r.tbl === 'memories' && r.data.media && String(r.data.media).startsWith(own) && !receipts.has(r.data.media))
        .map(r => ({ id: r.id, f: r.data.media.slice(own.length), c: r.data.caption || '', by: r.data.by || '', day: String(r.data.day || r.created_at).slice(0, 10), at: r.data.at || r.created_at, up: r.created_at }))
        .sort((a, b) => a.day.localeCompare(b.day) || new Date(a.at) - new Date(b.at) || a.id.localeCompare(b.id));
      if (!list.length) return;
      const n = await last(fdir, +(localStorage.getItem(LS) || 0));
      const old = n ? await fetch(pub(`${fdir}/${n}.json`)).then(r => r.json()).catch(() => null) : null;
      localStorage.setItem(LS, n);
      const had = new Set(((old && old.list) || []).filter(x => x.t).map(x => x.f));
      if (old && plain(old.list) === plain(list)) return;
      // קודם מפרסמים מיד, עם התמונות הקטנות שכבר יש. אחר כך משלימים את החסרות
      const send = async m => { const r = await put(`${fdir}/${m}.json`, JSON.stringify({ v: 1, name: h.trip.name || 'טונלה 2026', from: h.trip.from, to: h.trip.to, people: h.people, list }), 'application/json'); if (r.ok) localStorage.setItem(LS, m); return r.ok; };
      for (const x of list) if (had.has(x.f)) x.t = 1;
      const miss = list.filter(x => !x.t);
      if (miss.length > 8 && !old) { /* פעם ראשונה: מכינים הכל ואז מפרסמים */ }
      else if (miss.length && !await send(n + 1)) { again = true; return; }
      let made = 0;
      for (const x of miss) try { if (await thumb(dir, own + x.f)) { x.t = 1; made++; } } catch { /* האורחים יראו את התמונה המלאה */ }
      if (made || !miss.length || !old) { const m = await last(fdir, +(localStorage.getItem(LS) || 0)); if (!await send(m + 1)) again = true; }
    } catch { /* אין קליטה. ננסה שוב בפעם הבאה */ } finally { busy = false; if (again) { again = false; soon(6000); } }
  }
  const soon = ms => { clearTimeout(timer); timer = setTimeout(publish, ms); };
  window.addEventListener('trip:change', e => { if (['memories', 'expenses'].includes(e.detail && e.detail.table)) soon(4000); });
  soon(9000); setInterval(() => { if (document.visibilityState === 'visible') publish(); }, 4 * 60e3);

  // הכפתור במסך התיעוד
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-guest]'); if (!b) return;
    const url = await link(), text = 'עוקבים אחרי הטיול שלנו בטונלה: תמונות וסרטונים, מתעדכן לאורך כל הטיול';
    if (b.dataset.guest === 'open') { window.open(url, '_blank'); return; }
    if (b.dataset.guest === 'share' && navigator.share) { try { await navigator.share({ title: 'טונלה 2026', text, url }); } catch { /* בוטל */ } return; }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); h.toast('הקישור לאורחים הועתק'); } catch { prompt('העתיקו את הקישור:', url); }
  });
  // מי נכנס לדף האורחים: כל כניסה היא קובץ קטן ממוספר בתיקייה v-. שומרים בטלפון את מה שכבר נקרא
  const VLS = 'ski-visits';
  const seenVisits = () => { try { const v = JSON.parse(localStorage.getItem(VLS)); return Array.isArray(v) ? v : []; } catch { return []; } };
  let vBusy = null;
  const visits = () => vBusy || (vBusy = (async () => {
    const { trip, gid } = await keys(), dir = `${trip}/v-${gid}`, have = seenVisits();
    const n = await last(dir, have.length);
    for (let k = have.length + 1; k <= n; k += 8) {
      const part = await Promise.all(Array.from({ length: Math.min(8, n - k + 1) }, (_, i) => fetch(pub(`${dir}/${k + i}.json`)).then(r => r.ok ? r.json() : null).catch(() => null)));
      const bad = part.indexOf(null);
      have.push(...(bad < 0 ? part : part.slice(0, bad)).map(x => ({ vid: String(x.vid || '').slice(0, 40), name: String(x.name || '').slice(0, 30), dev: String(x.dev || '').slice(0, 12), kind: x.kind === 'name' ? 'name' : 'visit', at: String(x.at || '') })));
      if (bad >= 0) break;
    }
    try { localStorage.setItem(VLS, JSON.stringify(have)); } catch { /* אין מקום */ }
    return have;
  })().finally(() => { vBusy = null; }));
  // הערות וצחוקים של האורחים: קבצים ממוספרים בתיקייה c-. ההסתרה נשמרת כרשימה בתיקייה h- (הקובץ האחרון קובע)
  const NLS = 'ski-gnotes', HLS = 'ski-ghide';
  const seenNotes = () => { try { const v = JSON.parse(localStorage.getItem(NLS)); return Array.isArray(v) ? v : []; } catch { return []; } };
  const hiddenNotes = () => { try { const v = JSON.parse(localStorage.getItem(HLS)); return new Set(Array.isArray(v) ? v : []); } catch { return new Set(); } };
  let nBusy = null;
  const notes = () => nBusy || (nBusy = (async () => {
    const { trip, gid } = await keys(), dir = `${trip}/c-${gid}`, have = seenNotes();
    const n = await last(dir, have.length);
    for (let k = have.length + 1; k <= n; k += 8) {
      const part = await Promise.all(Array.from({ length: Math.min(8, n - k + 1) }, (_, i) => fetch(pub(`${dir}/${k + i}.json`)).then(r => r.ok ? r.json() : null).catch(() => null)));
      const bad = part.indexOf(null);
      have.push(...(bad < 0 ? part : part.slice(0, bad)).map((x, i) => ({ k: k + i, vid: String(x.vid || '').slice(0, 40), name: String(x.name || '').slice(0, 30), text: String(x.text || '').slice(0, 400), on: String(x.on || '').slice(0, 80), at: String(x.at || ''), to: +x.to || 0, e: String(x.e || '').slice(0, 8), x: x.x ? 1 : 0, m: x.m ? 1 : 0 })));
      if (bad >= 0) break;
    }
    try { localStorage.setItem(NLS, JSON.stringify(have)); } catch { /* אין מקום */ }
    const hn = await last(`${trip}/h-${gid}`, +(localStorage.getItem(HLS + '-n') || 0));
    if (hn) { const hl = await fetch(pub(`${trip}/h-${gid}/${hn}.json`) + '?x=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null); if (hl && Array.isArray(hl.hide)) { localStorage.setItem(HLS, JSON.stringify(hl.hide.map(Number))); localStorage.setItem(HLS + '-n', hn); } }
    return have;
  })().finally(() => { nBusy = null; }));
  // תגובה או אימוג'י מחברי הטיול, נשמרים באותה תיקייה כמו של האורחים
  async function postNote(rec) {
    const { trip, gid } = await keys(), dir = `${trip}/c-${gid}`;
    let n = await last(dir, seenNotes().length);
    for (let i = 0; i < 6; i++, n++) {
      const r = await put(`${dir}/${n + 1}.json`, JSON.stringify({ v: 1, m: 1, ...rec, at: new Date().toISOString() }), 'application/json');
      if (r.ok) return n + 1;
      if (r.status >= 500 || r.status === 401 || r.status === 403) return 0;
    }
    return 0;
  }
  async function setHidden(k, hide) {
    const { trip, gid } = await keys(), dir = `${trip}/h-${gid}`, s = hiddenNotes();
    if (hide) s.add(k); else s.delete(k);
    let n = await last(dir, +(localStorage.getItem(HLS + '-n') || 0));
    for (let i = 0; i < 6; i++, n++) {
      const r = await put(`${dir}/${n + 1}.json`, JSON.stringify({ v: 1, hide: [...s] }), 'application/json');
      if (r.ok) { localStorage.setItem(HLS, JSON.stringify([...s])); localStorage.setItem(HLS + '-n', n + 1); return true; }
      if (r.status >= 500 || r.status === 401 || r.status === 403) return false;
    }
    return false;
  }
  // בקשות כניסה של אורחים (תיקייה r-) והאישורים (תיקייה a-). כל קובץ ממוספר, ואי אפשר לדרוס
  const readDir = (prefix, LSK, map) => async () => {
    const { trip, gid } = await keys(), dir = `${trip}/${prefix}-${gid}`; let have; try { have = JSON.parse(localStorage.getItem(LSK)) || []; } catch { have = []; }
    const n = await last(dir, have.length);
    for (let k = have.length + 1; k <= n; k += 8) {
      const part = await Promise.all(Array.from({ length: Math.min(8, n - k + 1) }, (_, i) => fetch(pub(`${dir}/${k + i}.json`)).then(r => r.ok ? r.json() : null).catch(() => null)));
      const bad = part.indexOf(null);
      have.push(...(bad < 0 ? part : part.slice(0, bad)).map((x, i) => map(x, k + i)));
      if (bad >= 0) break;
    }
    try { localStorage.setItem(LSK, JSON.stringify(have)); } catch { /* אין מקום */ }
    return have;
  };
  const okKey = k => k && typeof k.x === 'string' && typeof k.y === 'string' && k.x.length < 60 && k.y.length < 60;
  const readReqs = readDir('r', 'ski-greq', (x, k) => ({ k, vid: String(x.vid || '').slice(0, 40), name: String(x.name || '').slice(0, 30), dev: String(x.dev || '').slice(0, 12), pub: okKey(x.pub) ? { x: x.pub.x, y: x.pub.y } : null, at: String(x.at || '') }));
  const readAnswers = readDir('a', 'ski-gans', (x, k) => ({ k, vid: String(x.vid || '').slice(0, 40), ok: x.ok ? 1 : 0, by: String(x.by || '').slice(0, 30), at: String(x.at || '') }));
  let rBusy = null;
  const requests = () => rBusy || (rBusy = Promise.all([readReqs(), readAnswers()]).then(([reqs, ans]) => ({ reqs, ans })).finally(() => { rBusy = null; }));
  // אישור: מצפינים את שם התיקייה הסודית במפתח שרק המכשיר של האורח יכול לפתוח
  async function answer(req, ok) {
    const { trip, gid, fid } = await keys(), dir = `${trip}/a-${gid}`, S = crypto.subtle;
    const rec = { v: 1, vid: req.vid, ok: ok ? 1 : 0, by: h.me ? h.me() || '' : '', at: new Date().toISOString() };
    if (ok) {
      if (!req.pub) throw new Error('key');
      const gk = await S.importKey('jwk', { kty: 'EC', crv: 'P-256', x: req.pub.x, y: req.pub.y, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const eph = await S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
      const bits = await S.deriveBits({ name: 'ECDH', public: gk }, eph.privateKey, 256);
      const key = await S.importKey('raw', await S.digest('SHA-256', bits), 'AES-GCM', false, ['encrypt']);
      const iv = crypto.getRandomValues(new Uint8Array(12)), b64 = a => btoa(String.fromCharCode(...new Uint8Array(a)));
      const ej = await S.exportKey('jwk', eph.publicKey);
      Object.assign(rec, { epk: { x: ej.x, y: ej.y }, iv: b64(iv), ct: b64(await S.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(fid))) });
    }
    let n = await last(dir, 0);
    for (let i = 0; i < 6; i++, n++) {
      const r = await put(`${dir}/${n + 1}.json`, JSON.stringify(rec), 'application/json');
      if (r.ok) { await readAnswers(); return true; }
      if (r.status >= 500 || r.status === 401 || r.status === 403) return false;
    }
    return false;
  }
  window.tripGuest = { link, publish, visits, seenVisits, notes, seenNotes, hiddenNotes, setHidden, postNote, requests, answer };
})();
