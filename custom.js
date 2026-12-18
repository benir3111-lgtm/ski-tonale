// מסכים מיוחדים לטיול: בית, חשבון (מי חייב למי), ואלבום התיעוד.
(function () {
  const L = window.LazyApp;
  if (!L) return;
  const h0 = L.helpers;
  const CURS = ['€', '₪', '$'];
  const DAY = 864e5;

  const isoDay = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const parseDay = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
  const shortDate = s => parseDay(s).toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric' });

  function tripState(trip) {
    const from = parseDay(trip.from), to = parseDay(trip.to);
    const today = parseDay(isoDay(new Date()));
    const total = Math.round((to - from) / DAY) + 1;
    const until = Math.round((from - today) / DAY);
    if (until > 0) return { phase: 'before', big: String(until), label: until === 1 ? 'יום לטונלה. מחר טסים!' : 'ימים לטונלה', total };
    const day = Math.round((today - from) / DAY) + 1;
    if (day <= total) return { phase: 'during', big: `${day}/${total}`, label: day === total ? 'היום האחרון. תיהנו מכל ירידה' : `יום ${day} מתוך ${total} בטיול`, total };
    return { phase: 'after', big: String(total), label: 'ימים של טיול. איזה טיול היה', total };
  }

  // ---------- פירוט: כל שורה שנגמרת במחיר נספרת ----------
  const num = t => { t = String(t).trim(); if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, ''); else t = t.replace(',', '.'); return Number(t); };
  const N = '(\\d+(?:[.,]\\d+)*)';
  function parseLines(text, people, payer) {
    const items = [], notes = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      let line = raw.trim();
      if (!line) continue;
      if (/סה["״]?כ|לכל אחד|מעביר ל/.test(line) || /:\s*$/.test(line)) { notes.push(raw); continue; }
      const who = [];
      for (const p of people) { const re = new RegExp(`(^|[\\s(\\-–:,+/&])ו?${p}(?=$|[\\s),.:\\-–+/&])`); if (re.test(line)) { who.push(p); line = line.replace(re, '$1').trim(); } }
      line = line.replace(/(^|\s)(ו|\+|&|\/)(?=\s|$)/g, ' ').trim();
      if (!who.length && /(^|\s)אישי(\s|$)/.test(line)) { if (payer) who.push(payer); line = line.replace(/(^|\s)אישי(\s|$)/, ' ').trim(); }
      line = line.replace(/(^|\s)(לכולם|כולם|שלושתנו)(\s|$)/, ' ').trim();
      line = line.replace(/\s*(₪|€|ש["״]ח|שח|יורו|eur|euro|\$|דולר|usd)\.?\s*$/i, '').replace(/[\s\-–:,.]+$/, '').trim();
      const end = line.match(new RegExp(`${N}$`));
      if (!end || /\d:\d+$/.test(line)) { notes.push(raw); continue; }
      let price = num(end[1]);
      let name = line.slice(0, end.index).trim();
      const eq = name.match(/=\s*$/);
      if (eq) name = name.replace(/=\s*$/, '').trim();
      const mul = name.match(new RegExp(`${N}\\s*[x×*]\\s*${N}\\s*$`, 'i'));
      if (eq && mul) name = name.slice(0, mul.index).trim();
      else if (mul) { price = num(mul[1]) * price; name = name.slice(0, mul.index).trim() || name; }
      else { const m2 = name.match(new RegExp(`${N}\\s*[x×*]\\s*$`, 'i')); if (m2) { price = num(m2[1]) * price; name = name.slice(0, m2.index).trim(); } }
      name = name.replace(/[\s\-–:=,]+$/, '').replace(/^[\s\-–:=,]+/, '').trim();
      if (!isFinite(price) || price <= 0) { notes.push(raw); continue; }
      items.push({ name: name || 'פריט', price: Math.round(price * 100) / 100, who: who.length && who.length < people.length ? who : [] });
    }
    return { items, notes };
  }
  // כמה כל אחד צריך לשאת בהוצאה אחת
  function shares(e, people) {
    const a = +e.amount || 0;
    const out = Object.fromEntries(people.map(p => [p, 0]));
    if (e.split === 'הוצאה אישית') { if (people.includes(e.payer)) out[e.payer] = a; return { out, shared: 0, items: [] }; }
    const group = splitGroup(e.split, people);
    const { items } = parseLines(e.notes, people, e.payer);
    let special = 0;
    for (const it of items) if (it.who.length) { for (const p of it.who) out[p] += it.price / it.who.length; special += it.price; }
    const shared = Math.max(0, a - special);
    for (const p of group) out[p] += shared / group.length;
    return { out, shared, items, group };
  }
  // "אבי וברוך" -> [אבי, ברוך]; "שלושתנו" או ריק -> כולם
  function splitGroup(split, people) {
    const g = people.filter(p => new RegExp(`(^|\\s|ו)${p}(\\s|$)`).test(String(split || '')));
    return g.length ? g : people;
  }
  const whoText = w => w.length === 1 ? w[0] : w.slice(0, -1).join(', ') + ' ו' + w[w.length - 1];
  L.helpers.parseLines = parseLines;

  // ---------- תצוגה חיה בטופס ההוצאה + חלוקה בדף ההוצאה ----------
  const fmt = (n, c) => h0.money(Math.round(n * 100) / 100, c);
  function splitHtml(e, opts = {}) {
    const P = h0.people;
    const c = e.currency || '€';
    if (e.split === 'הוצאה אישית') return `<p class="muted">הוצאה אישית של ${h0.esc(e.payer || '')}. לא מתחלקת, ולא נכנסת לחשבון.</p>${h0.me() && e.payer && e.payer !== h0.me() ? `<p class="bd-diff"><b>${h0.esc(e.payer)} שילם עליך?</b> בחרו "רק על ${h0.esc(h0.me())}", וזה ייכנס לחשבון כחוב שלך.</p>` : ''}`;
    const sh = shares(e, P);
    const its = sh.items;
    const sum = its.reduce((x, i) => x + i.price, 0);
    const a = +e.amount || 0;
    const rows = its.length ? `<div class="bd-list">${its.map(i => `<div class="bd-row"><span>${h0.esc(i.name)}</span>${i.who.length ? `<em class="bd-who">${h0.esc(whoText(i.who))}</em>` : ''}<b class="ltr">${h0.esc(fmt(i.price, c))}</b></div>`).join('')}</div>` : '';
    const diff = its.length && a ? Math.round((a - sum) * 100) / 100 : 0;
    const diffNote = diff && Math.abs(diff) >= 0.01 ? `<p class="muted bd-diff">${diff > 0 ? `${fmt(diff, c)} מהסכום לא מופיעים בפירוט, והם ${sh.group.length === 1 ? `על ${sh.group[0]}` : `מתחלקים בין ${sh.group.length < P.length ? whoText(sh.group) : 'כולם'}`}.` : `הפירוט גבוה מהסכום ב-${fmt(-diff, c)}. כדאי לבדוק.`}</p>` : '';
    const per = P.map(p => `<div class="bd-p ${p === e.payer ? 'payer' : ''}"><small>${h0.esc(p)}</small><b class="ltr">${h0.esc(fmt(sh.out[p], c))}</b>${p === e.payer ? '<small>שילם</small>' : (sh.out[p] < 0.005 ? '<small>לא משתתף</small>' : (a ? `<small>מעביר ל${h0.esc(e.payer || '')}</small>` : ''))}</div>`).join('');
    return `${opts.title ? `<h3>${opts.title}</h3>` : ''}${rows}
      ${its.length ? `<div class="bd-total"><span>${its.length} שורות בפירוט</span><b class="ltr">${h0.esc(fmt(sum, c))}</b></div>` : ''}${diffNote}
      ${a && sh.group.length < P.length ? `<p class="muted bd-diff">${sh.group.length === 1 ? 'רק על' : 'מתחלק בין'} ${h0.esc(whoText(sh.group))}.</p>` : ''}
      ${a ? `<div class="bd-per">${per}</div>` : ''}`;
  }
  function formValues(form) {
    const v = n => form.querySelector(`[name="${n}"]:checked`)?.value ?? form.querySelector(`[name="${n}"]`)?.value ?? '';
    return { amount: Number(String(v('amount')).replace(/[^\d.-]/g, '')) || 0, currency: v('currency') || '€', payer: v('payer'), split: v('split'), notes: v('notes') };
  }
  function refreshPreview(form, fromNotes) {
    if (!form || form.dataset.form !== 'expenses') return;
    const box = form.querySelector('[data-f="notes"]');
    if (!box) return;
    let pv = form.querySelector('.bd-preview');
    if (!pv) { pv = document.createElement('div'); pv.className = 'bd-preview card'; box.append(pv); }
    const e = formValues(form);
    const its = parseLines(e.notes, h0.people, e.payer).items;
    const amt = form.querySelector('[name="amount"]');
    if (fromNotes && amt && its.length && (amt.dataset.auto === '1' || !amt.value)) {
      amt.value = String(Math.round(its.reduce((x, i) => x + i.price, 0) * 100) / 100);
      amt.dataset.auto = '1';
      e.amount = Number(amt.value);
    }
    pv.hidden = !its.length && !e.amount;
    pv.innerHTML = splitHtml(e, { title: 'ככה זה יתחלק' });
  }
  document.addEventListener('input', e => {
    const form = e.target.closest('form[data-form="expenses"]');
    if (!form) return;
    if (e.target.name === 'amount') e.target.dataset.auto = '';
    refreshPreview(form, e.target.name === 'notes');
  });
  document.addEventListener('change', e => { const form = e.target.closest('form[data-form="expenses"]'); if (form) refreshPreview(form, false); });
  function decorateExpense() {
    const m = (location.hash || '').match(/^#\/t\/expenses\/([^/?]+)$/);
    const app = document.querySelector('#app .app');
    if (!app) return;
    if (m && m[1] !== 'new') {
      if (app.querySelector('.bd-card')) return;
      const e = (h0.rows.expenses || []).find(x => x.id === m[1]);
      if (!e) return;
      const sec = document.createElement('section');
      sec.className = 'card bd-card';
      sec.innerHTML = splitHtml(e, { title: 'החלוקה של ההוצאה הזו' });
      const anchor = app.querySelector('.card, .detail, section');
      if (anchor) anchor.after(sec); else app.append(sec);
      return;
    }
    const form = app.querySelector('form[data-form="expenses"]');
    if (form && !form.querySelector('.bd-preview')) refreshPreview(form, false);
  }
  new MutationObserver(decorateExpense).observe(document.getElementById('app'), { childList: true });

  // ---------- חישוב החשבון ----------
  function balances(h) {
    const P = h.people;
    const ex = h.rows.expenses || [];
    const tr = h.rows.transfers || [];
    const out = {};
    for (const c of CURS) {
      const paid = Object.fromEntries(P.map(p => [p, 0]));
      const net = Object.fromEntries(P.map(p => [p, 0]));
      const personal = Object.fromEntries(P.map(p => [p, 0]));
      let total = 0;
      const owes = Object.fromEntries(P.map(p => [p, 0]));
      for (const e of ex) {
        if ((e.currency || '€') !== c) continue;
        const a = +e.amount || 0;
        if (!a || !P.includes(e.payer)) continue;
        if (e.split === 'הוצאה אישית') { personal[e.payer] += a; continue; }
        const sh = shares(e, P);
        total += a;
        paid[e.payer] += a;
        for (const p of P) owes[p] += sh.out[p];
      }
      const share = total / P.length;
      for (const p of P) net[p] = paid[p] - owes[p];
      for (const t of tr) {
        if ((t.currency || '€') !== c || !P.includes(t.from) || !P.includes(t.to)) continue;
        net[t.from] += +t.amount || 0;
        net[t.to] -= +t.amount || 0;
      }
      out[c] = { total, share, paid, net, personal, owes, settle: settle(net) };
    }
    return out;
  }
  function settle(net) {
    const owe = Object.entries(net).filter(([, v]) => v < -0.5).map(([p, v]) => ({ p, v: -v })).sort((a, b) => b.v - a.v);
    const get = Object.entries(net).filter(([, v]) => v > 0.5).map(([p, v]) => ({ p, v })).sort((a, b) => b.v - a.v);
    const res = [];
    let i = 0, j = 0;
    while (i < owe.length && j < get.length) {
      const x = Math.min(owe[i].v, get[j].v);
      res.push({ from: owe[i].p, to: get[j].p, amount: Math.round(x * 100) / 100 });
      owe[i].v -= x; get[j].v -= x;
      if (owe[i].v < 0.5) i++;
      if (get[j].v < 0.5) j++;
    }
    return res;
  }
  function myLine(h, b) {
    const me = h.me();
    if (!me) return { text: 'בחרו מי אתם בהגדרות', tone: '' };
    const parts = CURS.map(c => ({ c, v: b[c].net[me] || 0 })).filter(x => Math.abs(x.v) >= 0.5);
    if (!parts.length) return { text: 'אתה מאוזן. אף אחד לא חייב לך ואתה לא חייב לאף אחד', tone: 'ok', short: 'מאוזן' };
    const get = parts.filter(x => x.v > 0).map(x => h.money(x.v, x.c));
    const owe = parts.filter(x => x.v < 0).map(x => h.money(-x.v, x.c));
    return {
      text: [get.length ? `מגיע לך ${get.join(' + ')}` : '', owe.length ? `אתה חייב ${owe.join(' + ')}` : ''].filter(Boolean).join(' · '),
      tone: owe.length ? 'owe' : 'get',
      short: get.length && !owe.length ? `+${get.join(' ')}` : owe.length && !get.length ? `-${owe.join(' ')}` : 'פתוח'
    };
  }

  // ---------- בית ----------
  // ---------- הורדת האפליקציה למסך הבית ----------
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || /[?&]ios=1/.test(location.search); // ios=1: תצוגה לבדיקה
  const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (location.hash === '#/' || location.hash === '') h0.render(); });
  window.addEventListener('appinstalled', () => { installEvt = null; h0.render(); });
  function installCard() {
    if (STANDALONE || !(IOS || installEvt)) return '';
    try { if (Date.now() - +(localStorage.getItem('ski-install-later') || 0) < 2 * DAY) return ''; } catch { /* אין גישה */ }
    return `<section class="card install-card"><span class="install-card__ic"><img src="apple-touch-icon.png" alt=""></span><span class="install-card__t"><b>הורדת האפליקציה ל${IOS ? 'אייפון' : 'טלפון'}</b><small>אייקון במסך הבית, נפתח במסך מלא ומקבל התראות</small></span>
      <span class="install-card__b"><button class="btn btn--primary btn--sm" data-install>להורדה</button><button class="install-card__later" data-install-later>לא עכשיו</button></span></section>`;
  }
  const SHARE_I = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
  const ADD_I = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
  const MORE_I = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
  async function installGuide() {
    // מעתיקים את הקישור, למקרה שהאייפון יבקש אותו בפתיחה הראשונה מהאייקון
    let copied = false;
    if (h0.secret) try { await navigator.clipboard.writeText(location.href.split('#')[0].split('?')[0] + '#k=' + h0.secret); copied = true; } catch { /* בלי הרשאה */ }
    const safari = !/CriOS|FxiOS|EdgiOS|GSA\//.test(navigator.userAgent);
    const el = document.createElement('div');
    el.className = 'ig'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'הורדת האפליקציה');
    el.innerHTML = `<div class="ig__card card">
      <div class="ig__head"><img src="apple-touch-icon.png" alt=""><div><b>הורדת האפליקציה לאייפון</b><small>לוקח חצי דקה, פעם אחת</small></div></div>
      <ol class="ig__steps">
        ${safari ? '' : '<li><b>פותחים את הקישור ב-Safari.</b> מהדפדפן הזה זה לא תמיד עובד.</li>'}
        <li><b>לוחצים על כפתור השיתוף</b> <span class="ig__ic">${SHARE_I}</span><small>בשורה של הדפדפן. אם לא רואים אותו, לוחצים קודם על שלוש הנקודות <span class="ig__ic ig__ic--s">${MORE_I}</span></small></li>
        <li><b>בוחרים "הוספה למסך הבית"</b> <span class="ig__ic">${ADD_I}</span><small>אם הוא לא מופיע, גוללים קצת למטה ברשימה</small></li>
        <li><b>לוחצים "הוסף"</b> למעלה.<small>האייקון של טונלה יופיע במסך הבית. מעכשיו נכנסים משם.</small></li>
      </ol>
      ${copied ? '<p class="ig__note">אם בפתיחה הראשונה מהאייקון מבקשים קישור: הוא כבר הועתק. לוחצים "הדבקה" ואז "כניסה".</p>' : ''}
      <button class="btn btn--primary ig__ok" data-ig-x>הבנתי</button></div>`;
    document.body.append(el);
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-ig-x]')) el.remove(); });
    el.querySelector('[data-ig-x]').focus();
  }
  document.addEventListener('click', async e => {
    if (e.target.closest('[data-install-later]')) { try { localStorage.setItem('ski-install-later', Date.now()); } catch { /* אין גישה */ } h0.render(); return; }
    if (!e.target.closest('[data-install]')) return;
    if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice.catch(() => null); if (r && r.outcome === 'accepted') installEvt = null; h0.render(); return; }
    installGuide();
  });

  L.view('home', (params, h) => {
    const st = tripState(h.trip);
    const me = h.me();
    sosKeep(h);
    const tasks = h.rows.tasks || [];
    const sfT = h.statusField(h.table('tasks'));
    const open = tasks.filter(t => !h.isDone(sfT, t.status));
    const gear = h.rows.gear || [];
    const sfG = h.statusField(h.table('gear'));
    const packed = gear.filter(g => h.isDone(sfG, g.status)).length;
    const needBuy = gear.filter(g => g.status === 'צריך').length;
    const b = balances(h);
    const mine = myLine(h, b);
    const totals = CURS.filter(c => b[c].total).map(c => h.money(b[c].total, c)).join(' + ') || h.money(0, '€');
    const next = open.filter(t => t.due).sort((a, c) => new Date(a.due) - new Date(c.due)).slice(0, 3);
    const noDate = open.filter(t => !t.due).slice(0, Math.max(0, 4 - next.length));
    // כל הקבלות שצורפו להוצאות, מהחדש לישן. תמונות הטיול נמצאות רק במסך תיעוד מהטיול
    const mem = [
      ...(h.rows.expenses || []).filter(e => e.receipt && !e._sample).map(e => ({ at: e.updated_at || e.created_at, href: `#/t/expenses/${e.id}`, html: `<img src="${h.esc(e.receipt)}" alt="" loading="lazy"><span class="tile__tag">קבלה · ${h.esc(e.what || '')}</span>` }))
    ].sort((a, c) => new Date(c.at) - new Date(a.at));
    // כל המסמכים ראשונים בשורה, כתמונה של העמוד הראשון. לחיצה פותחת את הקובץ המלא
    mem.unshift(...(h.rows.docs || []).filter(d => !d._sample || d._keep).map(d => {
      const img = /\.(jpe?g|png|webp)$/i.test(d.file || '') ? d.file : (d.preview && d.previewOf === d.file ? d.preview : '');
      return { href: d.file || `#/t/docs/${d.id}`, file: Boolean(d.file), html: `${img ? `<img class="tile__page" src="${h.esc(img)}" alt="" loading="lazy">` : `<span class="tile__doc">${h.icon(d.kind === 'לינה' ? 'home' : 'file')}</span>`}<span class="tile__tag">${h.esc(d.kind && d.kind !== 'אחר' ? d.kind : d.title || 'מסמך')}</span>` };
    }));
    const tT = h.table('tasks');
    return `${h.top(h.settings.name || 'טונלה 2026').replace('<a class="avatar"', `<a class="wx" data-wx href="#/x/weather"${wxHtml() ? '' : ' hidden'}>${wxHtml()}</a><a class="avatar"`)}
      <section class="hero-trip card">
        <p class="hero-trip__kicker">${me ? `היי ${h.esc(me)} · ` : ''}${h.esc(h.trip.place)} · <span class="ltr">${parseDay(h.trip.from).getDate()}–${parseDay(h.trip.to).getDate()}.${parseDay(h.trip.to).getMonth() + 1}</span></p>
        <div class="hero-trip__big"><b>${h.esc(st.big)}</b><span>${h.esc(st.label)}</span></div>
        <p class="hero-trip__who">${h.people.map(p => `<span class="${p === me ? 'on' : ''}">${h.esc(p)}</span>`).join('')}</p>
      </section>
      ${installCard()}
      <a class="search search--link" href="#/x/search">${h.icon('search')}<span>חיפוש בכל האפליקציה</span></a>
      <div class="kpis">
        <a class="kpi" href="#/x/balance"><b class="ltr ${mine.tone === 'owe' ? 'neg' : mine.tone === 'get' ? 'pos' : ''}">${h.esc(mine.short || '—')}</b><span>המצב שלי בחשבון</span></a>
        <a class="kpi" href="#/t/expenses"><b class="ltr${totals.includes(' + ') ? ' kpi__two' : ''}">${totals.split(' + ').map(x => `<i>${h.esc(x)}</i>`).join('')}</b><span>הוצאות משותפות</span></a>
        <a class="kpi" href="#/t/tasks"><b>${open.length}</b><span>משימות פתוחות</span></a>
        <a class="kpi" href="#/t/gear"><b>${packed}/${gear.length}</b><span>${needBuy ? `ארוזים · ${needBuy} עוד צריך` : 'ארוזים'}</span></a>
      </div>
      <div class="quick">
        <a class="chip-btn chip-btn--sos" href="#/x/sos">${h.icon('phone')}חירום</a>
        <a class="chip-btn" href="#/x/slopes">${h.icon('map')}מסלולים</a>
        <a class="chip-btn" href="track.html"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 20l6-10 4 6 3-4 5 8z"/><circle cx="17" cy="5" r="2"/></svg>המעקב שלי</a>
        <a class="chip-btn" href="#/x/dinner"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M2 10h20M9 6c0-1 1-1 1-2M14 6c0-1 1-1 1-2"/></svg>ארוחת ערב</a>
        <a class="chip-btn" href="#/x/zmanim">${h.icon('clock')}זמני תפילות</a>
        <a class="chip-btn" href="#/x/malchus">${h.icon('file')}דבר מלכות</a>
        <a class="chip-btn" href="#/t/expenses/new">${h.icon('plus')}הוצאה</a>
        <label class="chip-btn">${h.icon('camera')}תמונות וסרטונים<input type="file" accept="image/*,video/*" multiple data-many hidden></label>
        <a class="chip-btn" href="#/t/gear/new">${h.icon('plus')}פריט לציוד</a>
        <a class="chip-btn" href="#/t/tasks/new">${h.icon('plus')}משימה</a>
        <a class="chip-btn" href="#/t/docs">${h.icon('file')}מסמכים</a>
      </div>
      <section class="section"><div class="section__head"><h2>מה עוד פתוח</h2><a href="#/t/tasks">הכל</a></div>
        <div class="list">${next.concat(noDate).length ? next.concat(noDate).map(r => h.itemHtml(tT, r)).join('') : `<div class="empty"><b>הכל סגור</b>אין משימות פתוחות. נשאר רק לגלוש.</div>`}</div></section>
      <section class="section"><div class="section__head"><h2>תיעוד אחרון</h2></div>
        ${mem.length ? `<div class="album album--strip">${mem.map(m => `<a class="tile" href="${h.esc(m.href)}"${m.file ? ' target="_blank" rel="noopener"' : ''}>${m.html}</a>`).join('')}</div>`
          : `<div class="empty"><b>עוד אין קבלות ומסמכים</b>כל קבלה שתצרפו להוצאה וכל מסמך יופיעו כאן.</div>`}
      </section>
      <a class="fab" href="#/t/expenses/new">${h.icon('plus')}הוצאה חדשה</a>`;
  });

  // ---------- חשבון ----------
  // ---------- המרה מיורו לשקל ----------
  const ILS_KEY = 'ski-bal-ils', RATE_KEY = 'ski-rates';
  const savedRate = () => { try { return JSON.parse(localStorage.getItem(RATE_KEY)) || null; } catch { return null; } };
  async function fetchRate() {
    const old = savedRate();
    if (old && Date.now() - old.at < 3 * 3600e3) return old;
    try {
      const r = await fetch('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=ILS,USD');
      const j = await r.json();
      const v = { rate: +j.rates.ILS, usd: j.rates.ILS / j.rates.USD, date: j.date, at: Date.now() };
      if (!(v.rate > 0 && v.usd > 0)) throw 0;
      localStorage.setItem(RATE_KEY, JSON.stringify(v));
      return v;
    } catch { if (old) return old; throw new Error('אין חיבור לשערי המטבע כרגע. נסו שוב עוד רגע'); }
  }
  // כמה כל אחד חייב לכל אחד, ישירות ובלי לעבור דרך השלישי. כל מטבע נשמר בנפרד ומדויק, והשער רק לסכום הכולל בשקלים
  function pairDebts(h, rt) {
    const P = h.people, list = [];
    const ils = cur => cur['₪'] + (rt ? cur['€'] * rt.rate + cur['$'] * rt.usd : 0);
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) list.push({ a: P[i], b: P[j], cur: { '€': 0, '$': 0, '₪': 0 }, parts: [] });
    // חיובי: a חייב ל-b
    const add = (from, to, v, c, what) => {
      const x = list.find(q => (q.a === from && q.b === to) || (q.a === to && q.b === from));
      if (!x || !v || !(c in x.cur)) return;
      const n = x.a === from ? v : -v;
      x.cur[c] += n; x.parts.push({ what, n, c });
    };
    for (const e of h.rows.expenses || []) {
      if (e.split === 'הוצאה אישית' || !P.includes(e.payer) || !+e.amount) continue;
      const out = shares(e, P).out;
      for (const p of P) if (p !== e.payer) add(p, e.payer, out[p], e.currency || '€', e.what || 'הוצאה');
    }
    for (const t of h.rows.transfers || []) if (P.includes(t.from) && P.includes(t.to)) add(t.from, t.to, -(+t.amount || 0), t.currency || '€', 'כבר הועבר');
    return list.map(x => {
      const cs = CURS.filter(c => Math.abs(x.cur[c]) >= 0.05);
      const flip = (rt ? ils(x.cur) : cs.length ? x.cur[cs[0]] : 0) < 0, k = flip ? -1 : 1;
      return { from: flip ? x.b : x.a, to: flip ? x.a : x.b, sums: cs.map(c => ({ c, n: Math.round(x.cur[c] * k * 100) / 100 })), total: rt ? Math.abs(ils(x.cur)) : null, parts: x.parts.map(p => ({ ...p, n: p.n * k })) };
    });
  }
  function pairsHtml(h, rt) {
    const m = (n, c) => `<span class="ltr">${h.esc(h.money(Math.round(Math.abs(n) * 100) / 100, c))}</span>`;
    const chain = (list, f) => list.map((p, i) => `${p.n < 0 ? 'פחות ' : i ? 'ועוד ' : ''}${f(p)}`).join(' ');
    const me = h.me(), all = pairDebts(h, rt).sort((a, b) => [b.from, b.to].includes(me) - [a.from, a.to].includes(me));
    return `<section class="card set pairs"><h3>מי חייב למי, בסך הכול</h3>
      ${all.map(x => {
        if (!x.sums.length) return `<div class="pair"><span><b>${h.esc(x.from)}</b> ו<b>${h.esc(x.to)}</b></span><b class="pair__ok">סגורים</b></div>`;
        const sums = [...x.sums].sort((a, b) => b.n - a.n), one = sums.length === 1 && (sums[0].c === '₪' || x.total === null);
        const parts = x.parts.filter(p => Math.abs(p.n) >= 0.05).sort((a, b) => b.n - a.n);
        const pay = sums.map(q => ({ from: q.n > 0 ? x.from : x.to, to: q.n > 0 ? x.to : x.from, amount: Math.abs(q.n), currency: q.c }));
        return `<div class="pair"><span><b>${h.esc(x.from)}</b> חייב ל<b>${h.esc(x.to)}</b></span>${one ? `<b>${m(sums[0].n, sums[0].c)}</b>` : x.total !== null ? `<b>${m(Math.round(x.total), '₪')}</b>` : ''}
          ${one ? '' : `<p class="pair__sum">${x.total !== null ? 'מורכב מ-' : ''}${chain(sums, q => m(q.n, q.c))}</p>`}
          <details><summary>על מה?</summary><ul>${parts.map(p => `<li><span>${p.n < 0 ? 'פחות: ' : ''}${h.esc(p.what)}</span>${m(p.n, p.c)}</li>`).join('')}</ul></details>
          <button class="btn btn--ghost btn--sm" data-paid='${h.esc(JSON.stringify(pay))}'>${h.icon('check')}הועבר הכול</button></div>`;
      }).join('')}
      ${rt ? `<p class="muted pair__rate">הסכום בשקלים לפי ${rt.rate.toFixed(3)} ₪ ליורו, נכון ל-${h.esc(ilsDay(rt.date))}.</p>` : ''}
    </section>`;
  }
  // לכל אחד: כמה חייבים לו, כמה הוא חייב, ומה נשאר אחרי הקיזוז. הכל מאותם סכומים שמופיעים ב"מי חייב למי"
  function personSums(h, rt) {
    const all = pairDebts(h, rt).map(x => ({ ...x, total: Math.round(x.total) })).filter(x => x.total);
    return Object.fromEntries(h.people.map(p => {
      const get = all.filter(x => x.to === p), owe = all.filter(x => x.from === p);
      const sum = l => l.reduce((n, x) => n + x.total, 0);
      return [p, { get, owe, sumGet: sum(get), sumOwe: sum(owe), net: sum(get) - sum(owe) }];
    }));
  }
  function personsHtml(h, rt) {
    const m = n => `<span class="ltr">${h.esc(h.money(Math.abs(n), '₪'))}</span>`;
    const s = personSums(h, rt), me = h.me();
    return `<section class="card set persons"><h3>הסיכום של כל אחד</h3>
      ${[...h.people].sort((a, b) => (b === me) - (a === me)).map(p => {
        const x = s[p], lines = [...x.get.map(q => `<li><span>${h.esc(q.from)} חייב לו</span>${m(q.total)}</li>`), ...x.owe.map(q => `<li><span>${x.get.length ? 'פחות: הוא' : 'הוא'} חייב ל${h.esc(q.to)}</span>${m(q.total)}</li>`)];
        const end = !x.net ? 'מאוזן' : x.net > 0 ? (x.owe.length ? 'נשאר לו לקבל' : 'מגיע לו בסך הכול') : (x.get.length ? 'נשאר לו לשלם' : 'חייב בסך הכול');
        return `<div class="person"><b>${h.esc(p)}</b><ul>${lines.join('')}<li class="person__end ${x.net > 0 ? 'pos' : x.net < 0 ? 'neg' : ''}"><span>${end}</span>${x.net ? m(x.net) : ''}</li></ul></div>`;
      }).join('')}
    </section>`;
  }
  // כמה הטיול עלה לכל אחד: החלק שלו בכל הוצאה, כולל הוצאות אישיות, לא משנה מי שילם
  function costHtml(h, rt) {
    const P = h.people, toIls = (n, c) => c === '₪' ? n : c === '$' ? n * rt.usd : n * rt.rate;
    const m = n => `<span class="ltr">${h.esc(h.money(Math.round(n), '₪'))}</span>`;
    const c = Object.fromEntries(P.map(p => [p, { sum: 0, items: [], own: 0 }]));
    for (const e of h.rows.expenses || []) {
      const a = +e.amount || 0; if (!a) continue;
      // הוצאה אישית פרטית: רק מי ששילם רואה אותה, והיא מוצגת לו בנפרד
      if (e.split === 'הוצאה אישית') { if (c[e.payer]) c[e.payer].own += toIls(a, e.currency || '€'); continue; }
      const out = shares(e, P).out, cur = e.currency || '€';
      for (const p of P) if (out[p] >= 0.005) { const v = toIls(out[p], cur); c[p].sum += v; c[p].items.push({ what: e.what || 'הוצאה', v }); }
    }
    const total = P.reduce((n, p) => n + c[p].sum, 0), me = h.me();
    return `<section class="card set persons"><h3>כמה הטיול עלה לכל אחד</h3>
      <p class="muted">החלק של כל אחד בכל ההוצאות, לא משנה מי שילם. הכל בשקלים. הוצאות אישיות כל אחד רואה רק אצלו.</p>
      ${[...P].sort((a, b) => (b === me) - (a === me) || c[b].sum - c[a].sum).map(p => `<div class="person"><b>${h.esc(p)}</b><ul>
        <li class="person__end"><span>החלק שלו בהוצאות המשותפות</span>${m(c[p].sum)}</li>${p === me && c[p].own >= 1 ? `<li><span>ועוד ההוצאות האישיות שלך</span>${m(c[p].own)}</li><li class="person__end"><span>סך הכול עלה לך</span>${m(c[p].sum + c[p].own)}</li>` : ''}</ul>
        <details><summary>על מה?</summary><ul>${c[p].items.sort((a, b) => b.v - a.v).map(i => `<li><span>${h.esc(i.what)}</span>${m(i.v)}</li>`).join('')}</ul></details></div>`).join('')}
      <p class="muted pair__rate">כל ההוצאות המשותפות ביחד: ${m(total)}. לפי ${rt.rate.toFixed(3)} ₪ ליורו, נכון ל-${h.esc(ilsDay(rt.date))}. מה שלא נרשם בהוצאות (כמו טיסות שלא הוזנו) לא נכלל.</p>
    </section>`;
  }
  // במסך החשבון השער מתרענן ברקע
  const rateRefresh = async () => {
    if (!location.hash.startsWith('#/x/balance')) return;
    const at = (savedRate() || {}).at;
    try { const r = await fetchRate(); if (r.at !== at) h0.render(); } catch { /* אין קליטה */ }
  };
  window.addEventListener('hashchange', rateRefresh);
  setTimeout(rateRefresh, 1500);
  function ilsDay(d) { if (!d) return ''; const [y, m, dd] = d.split('-'); return `${+dd}.${+m}.${y}`; }

  L.view('balance', (params, h) => {
    const b = balances(h);
    const mine = myLine(h, b);
    const any = CURS.some(c => b[c].total || Object.values(b[c].net).some(v => Math.abs(v) >= 0.5));
    const tr = [...(h.rows.transfers || [])].sort((a, c) => new Date(c.created_at) - new Date(a.created_at));
    const blocks = CURS.filter(c => b[c].total || Object.values(b[c].personal).some(Boolean)).map(c => {
      const x = b[c];
      return `<section class="card set">
        <h3>${c === '€' ? 'ביורו' : c === '$' ? 'בדולרים' : 'בשקלים'}</h3>
        <div class="bal-sum"><div><small>סך ההוצאות בחשבון</small><b class="ltr">${h.esc(h.money(x.total, c))}</b></div></div>
        <div class="bal-people">${h.people.map(p => { const n = x.net[p]; return `<div class="bal-row"><b>${h.esc(p)}</b><small>שילם ${h.esc(h.money(Math.round(x.paid[p] * 100) / 100, c))} · החלק שלו ${h.esc(h.money(Math.round(x.owes[p] * 100) / 100, c))}${x.personal[p] ? ` · אישי ${h.esc(h.money(x.personal[p], c))}` : ''}</small><span class="ltr ${n >= 0.5 ? 'pos' : n <= -0.5 ? 'neg' : ''}">${Math.abs(n) < 0.5 ? 'מאוזן' : (n > 0 ? '+' : '-') + h.money(Math.abs(Math.round(n * 100) / 100), c)}</span></div>`; }).join('')}</div>
      </section>`;
    }).join('');
    const rt = savedRate();
    // כשיש שער, הכל מוצג בשקלים, והפירוט לפי מטבע מקופל למטה
    let mineTxt = h.esc(mine.text), mineTone = mine.tone;
    if (rt && any && h.me()) {
      const x = personSums(h, rt)[h.me()], m = n => `<span class="ltr">${h.esc(h.money(n, '₪'))}</span>`;
      const owe = x.owe.map(q => `ל${h.esc(q.to)} ${m(q.total)}`).join(' ועוד '), get = x.get.map(q => `מ${h.esc(q.from)} ${m(q.total)}`).join(' ועוד ');
      mineTxt = !owe && !get ? 'אתה מאוזן. אף אחד לא חייב לך ואתה לא חייב לאף אחד'
        : [owe && `אתה חייב ${m(x.sumOwe)}`, get && `מגיע לך ${m(x.sumGet)}`].filter(Boolean).join('<br>');
      const sub = [owe, get].filter(Boolean).join(' · ');
      if (sub) mineTxt += `</b><small>${sub}</small><b>`;
      mineTone = !owe && !get ? 'ok' : x.net < 0 ? 'owe' : 'get';
    }
    const shown = rt ? `${personsHtml(h, rt)}<details class="by-cur"><summary>כמה כל אחד שילם, לפי מטבע</summary>${blocks}</details>` : blocks;
    return `${h.top('חשבון', 'הכל מתחלק שווה בשווה')}
      <section class="card mine mine--${mineTone}"><small>המצב שלך</small><b>${mineTxt}</b></section>
      ${any && rt ? costHtml(h, rt) : ''}
      ${any ? pairsHtml(h, rt) : ''}
      ${any ? shown : `<div class="empty" style="margin-top:14px"><b>עוד אין הוצאות</b>כל הוצאה שמישהו מוסיף נכנסת לחשבון, ופה רואים מי חייב למי.<div class="btn-row" style="justify-content:center"><a class="btn btn--primary" href="#/t/expenses/new">${h.icon('plus')}הוצאה ראשונה</a></div></div>`}
      ${tr.length ? `<section class="section"><div class="section__head"><h2>העברות שבוצעו</h2></div><div class="list">${tr.map(t => `<div class="item"><span class="item__av">${h.icon('check')}</span><span class="item__main"><b>${h.esc(t.from)} העביר ל${h.esc(t.to)}</b><small>${h.esc(h.relDay(t.created_at))}</small></span><span class="item__end"><span class="money ltr">${h.esc(h.money(t.amount, t.currency))}</span><button class="link-btn" data-unpay="${h.esc(t.id)}">ביטול</button></span></div>`).join('')}</div></section>` : ''}
      <p class="muted" style="margin-top:18px">"הועבר הכול" רושם את הסכום המדויק בכל מטבע, והחוב ביניכם נסגר. הוצאה שמסומנת "אישית" לא נכנסת לחלוקה.</p>
      <a class="fab" href="#/t/expenses/new">${h.icon('plus')}הוצאה חדשה</a>`;
  });

  // ---------- מזג אוויר בפאסו דל טונלה (Open-Meteo, חינמי) ----------
  const WX_KEY = 'ski-weather', WX_EVERY = 10 * 60e3, WX_OLD = 3 * 3600e3;
  const WX_URL = 'https://api.open-meteo.com/v1/forecast?latitude=46.2586&longitude=10.5833&elevation=1883&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum&timezone=Europe%2FRome&forecast_days=7';
  const CLOUD = '<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 11.6 3.5 3.5 0 0 0 7 18.5z" fill="#dfe7f1" stroke="#7d8ca3"/>';
  const HIGH = '<path d="M7 15.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 8.6 3.5 3.5 0 0 0 7 15.5z" fill="#dfe7f1" stroke="#7d8ca3"/>';
  const WX_ICON = {
    sun: '<circle cx="12" cy="12" r="4.6" fill="#ffc21a" stroke="#e59a00"/><path stroke="#e59a00" d="M12 2v2.6M12 19.4V22M2 12h2.6M19.4 12H22M4.9 4.9l1.9 1.9M17.2 17.2l1.9 1.9M19.1 4.9l-1.9 1.9M6.8 17.2l-1.9 1.9"/>',
    moon: '<path d="M20 14.2A8.3 8.3 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2z" fill="#f4d77a" stroke="#b88a14"/>',
    partDay: '<circle cx="16" cy="7.5" r="3.6" fill="#ffc21a" stroke="#e59a00"/><path stroke="#e59a00" d="M16 1.4v1.2M22.1 7.5h-1.2M20.4 3.1l-.9.9"/>' + CLOUD,
    partNight: '<path d="M21 8.6A4.8 4.8 0 1 1 15.4 3 3.8 3.8 0 0 0 21 8.6z" fill="#f4d77a" stroke="#b88a14"/>' + CLOUD,
    cloud: CLOUD,
    fog: HIGH + '<path stroke="#7d8ca3" d="M5 19h14M8 22h8"/>',
    rain: HIGH + '<path stroke="#2f7fd6" d="M8.5 18.2l-.9 2.6M12.5 18.2l-.9 2.6M16.5 18.2l-.9 2.6"/>',
    snow: HIGH + '<path stroke="#3a9bdc" stroke-width="2.6" d="M8 18.6v.01M12 18.6v.01M16 18.6v.01M10 21.6v.01M14 21.6v.01"/>',
    storm: HIGH + '<path d="M12.8 14l-2.6 4h3l-1.6 4" stroke="#e59a00"/>'
  };
  const wxSvg = k => `<svg class="wx__i" viewBox="0 0 24 24" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${WX_ICON[k]}</svg>`;
  function wxKind(code, day) {
    if (code === 0) return day ? ['sun', 'שמש'] : ['moon', 'שמיים בהירים'];
    if (code <= 2) return [day ? 'partDay' : 'partNight', 'מעונן חלקית'];
    if (code === 3) return ['cloud', 'מעונן'];
    if (code === 45 || code === 48) return ['fog', 'ערפל'];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['snow', 'שלג'];
    if (code >= 95) return ['storm', 'סופת רעמים'];
    return ['rain', 'גשם'];
  }
  const deg = n => `<span class="ltr">${Math.round(n) || 0}°</span>`;
  const wxData = () => { try { const d = JSON.parse(localStorage.getItem(WX_KEY)); return d && d.current && Date.now() - d.at < WX_OLD ? d : null; } catch { return null; } };
  function wxHtml() {
    const d = wxData(); if (!d) return '';
    const [k, label] = wxKind(d.current.weather_code, d.current.is_day);
    return `${wxSvg(k)}<b aria-label="${label}, ${Math.round(d.current.temperature_2m)} מעלות">${deg(d.current.temperature_2m)}</b>`;
  }
  function wxBody(h) {
    const d = wxData();
    if (!d) return `<div class="empty"><b>אין כרגע נתוני מזג אוויר</b>ברגע שיהיה חיבור לאינטרנט, הם יופיעו כאן לבד.</div>`;
    const c = d.current, [k, label] = wxKind(c.weather_code, c.is_day);
    const at = new Date(d.at), hm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    const days = d.daily.time.map((t, i) => {
      const [dk, dl] = wxKind(d.daily.weather_code[i], 1), dt = parseDay(t), sn = d.daily.snowfall_sum[i];
      const trip = t >= h.trip.from && t <= h.trip.to;
      return `<div class="wx-day${trip ? ' on' : ''}">${wxSvg(dk)}<span><b>יום ${'אבגדהוש'[dt.getDay()]}׳ <span class="ltr">${dt.getDate()}.${dt.getMonth() + 1}</span></b><small>${dl}${sn >= 0.5 ? ` · ${Math.round(sn)} ס״מ שלג` : ''}${trip ? ' · יום טיול' : ''}</small></span><strong>${deg(d.daily.temperature_2m_max[i])}<small>${deg(d.daily.temperature_2m_min[i])}</small></strong></div>`;
    }).join('');
    return `<section class="card wx-now">${wxSvg(k)}<div><b>${deg(c.temperature_2m)}</b><span>${label}</span><small>מרגיש כמו ${deg(c.apparent_temperature)} · רוח ${Math.round(c.wind_speed_10m)} קמ״ש</small></div></section>
      <section class="section"><div class="section__head"><h2>הימים הקרובים</h2></div><div class="card wx-days">${days}</div></section>
      <p class="muted" style="margin-top:14px">המספרים הם לגובה של העיירה, 1,883 מטר. למעלה במסלולים קר יותר. עודכן ב-${hm}. הנתונים: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a></p>`;
  }
  L.view('weather', (params, h) => `${h.top('מזג אוויר', h.trip.place, '#/')}<div data-wx-page>${wxBody(h)}</div>`);
  function wxPaint() {
    const chip = document.querySelector('[data-wx]'), page = document.querySelector('[data-wx-page]');
    if (chip) { chip.innerHTML = wxHtml(); chip.hidden = !chip.innerHTML; }
    if (page) page.innerHTML = wxBody(h0);
  }
  let wxBusy = false;
  async function wxUpdate() {
    if (document.hidden || wxBusy) return;
    const d = wxData();
    if (d && Date.now() - d.at < WX_EVERY) return;
    wxBusy = true;
    try {
      const r = await fetch(WX_URL);
      if (r.ok) { const j = await r.json(); if (j.current && j.daily) localStorage.setItem(WX_KEY, JSON.stringify({ at: Date.now(), current: j.current, daily: j.daily })); }
    } catch { /* אין קליטה: ננסה שוב בעוד דקה */ }
    wxBusy = false;
    wxPaint();
  }
  wxUpdate();
  setInterval(wxUpdate, 60e3);
  document.addEventListener('visibilitychange', wxUpdate);
  window.addEventListener('online', wxUpdate);

  // ---------- חירום וטלפונים ----------
  // המספרים הציבוריים אומתו ב-12.12.2026 באתרים הרשמיים. הטלפונים של הטיול עצמו שמורים בענן, בטבלת phones.
  const SOS = [
    { group: 'רפואה', name: 'Alp Trauma Clinic', phone: '+39 0463 893029', note: 'מרפאת פציעות סקי בטונלה עם צילום רנטגן. בעונה פתוחה כל יום 9:00–19:00', find: 'רופא מרפאה פציעה שבר רפואה' },
    { group: 'ישראלים בחו״ל', name: 'משרד החוץ, חדר מצב', phone: '+972 2 5303155', wa: '972505073969', note: 'עונים 24 שעות ביממה', find: 'קונסוליה דרכון ישראל' },
    { group: 'ישראלים בחו״ל', name: 'שגרירות ישראל ברומא, חירום', phone: '+39 340 0580062', note: 'קו החירום של השגרירות', find: 'קונסוליה דרכון' }
  ];
  const SOS_KEY = 'ski-phones';
  const tel = p => String(p || '').replace(/[^\d+]/g, '').replace(/^00/, '+');
  // עותק בטלפון, כדי שהמספרים יופיעו גם בלי אינטרנט
  function sosKeep(h) { try { localStorage.setItem(SOS_KEY, JSON.stringify((h.rows.phones || []).filter(r => !r._sample).map(({ id, name, phone, kind, notes }) => ({ id, name, phone, kind, notes })))); } catch { /* אין מקום */ } }
  const sosSaved = () => { try { return JSON.parse(localStorage.getItem(SOS_KEY)) || []; } catch { return []; } };
  function sosRow(h, s, offline) {
    const main = `<b>${h.esc(s.name)}</b><span class="ltr">${h.esc(s.phone)}</span>${s.note ? `<small>${h.esc(s.note)}</small>` : ''}`;
    return `<div class="card sos-row">${s.id && !offline ? `<a class="sos-row__main" href="#/t/phones/${h.esc(s.id)}">${main}</a>` : `<div class="sos-row__main">${main}</div>`}
      ${s.wa ? `<a class="sos-call sos-call--wa" href="https://wa.me/${s.wa}" target="_blank" rel="noopener" aria-label="וואטסאפ ל${h.esc(s.name)}">${h.icon('chat')}</a>` : ''}<a class="sos-call" href="tel:${h.esc(tel(s.phone))}" aria-label="חיוג ל${h.esc(s.name)}">${h.icon('phone')}</a></div>`;
  }
  const sos112 = h => `<a class="sos-112" href="tel:112">${h.icon('phone')}<span><b>112</b><strong>חיוג חירום באיטליה</strong><small>אמבולנס, משטרה, כיבוי, וגם חילוץ מהמסלולים</small></span></a>`;
  const sosMine = (h, rows, offline) => rows.map(r => sosRow(h, { ...r, note: String(r.notes || '').split('\n')[0] }, offline)).join('');
  let loc = null, locMsg = '';
  function locBody(h) {
    if (!loc) return `<button class="btn btn--ghost btn--sm" data-sos-loc>${h.icon('map')}איפה אני?</button>${locMsg ? `<p class="muted">${h.esc(locMsg)}</p>` : '<p class="muted">מציג את המיקום שלך במספרים, להקריא למוקד.</p>'}`;
    const p = `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`;
    const at = new Date(loc.at), hm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    const text = encodeURIComponent(`אני כאן: https://www.google.com/maps/search/?api=1&query=${loc.lat.toFixed(5)},${loc.lng.toFixed(5)}`);
    return `<b class="ltr sos-loc__p">${p}</b><p class="muted">דיוק של ${Math.round(loc.acc)} מטר בערך, נכון ל-${hm}.</p>
      <div class="btn-row"><button class="btn btn--ghost btn--sm" data-sos-loc>${h.icon('map')}לרענן</button><a class="btn btn--ghost btn--sm" href="https://wa.me/?text=${text}" target="_blank" rel="noopener">${h.icon('chat')}לשלוח לחברים</a></div>`;
  }
  L.view('sos', (params, h) => {
    sosKeep(h);
    const mine = h.rows.phones || [];
    const groups = [...new Set(SOS.map(s => s.group))];
    const noIns = !mine.some(r => r.kind === 'ביטוח');
    return `${h.top('חירום', 'לוחצים על הטלפון ומחייגים', '#/')}
      ${sos112(h)}
      <section class="card sos-loc" data-sos-box>${locBody(h)}</section>
      ${noIns ? `<a class="card sos-ins" href="#/t/phones/new?kind=${encodeURIComponent('ביטוח')}&name=${encodeURIComponent('מוקד הביטוח')}">${h.icon('plus')}<span><b>חסר: מוקד הביטוח</b><small>הטלפון כתוב בפוליסה. כדאי להוסיף לפני שעולים על המסלול.</small></span></a>` : ''}
      ${groups.map(g => `<section class="section"><div class="section__head"><h2>${h.esc(g)}</h2></div><div class="list">${SOS.filter(s => s.group === g).map(s => sosRow(h, s)).join('')}</div></section>`).join('')}
      <section class="section"><div class="section__head"><h2>הטלפונים של הטיול</h2><a href="#/t/phones/new">+ הוספה</a></div><div class="list">${mine.length ? sosMine(h, mine) : '<div class="empty"><b>עוד אין טלפונים</b>כאן יופיעו המלון, הרכב וכל מספר שתוסיפו.</div>'}</div></section>`;
  });
  // כשאין חיבור והמערכת לא עולה, המספרים עדיין מופיעים
  window.tripSos = () => `<div class="sos-off">${sos112(h0)}<div class="list">${SOS.map(s => sosRow(h0, s, true)).join('')}${sosMine(h0, sosSaved(), true)}</div></div>`;
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-sos-loc]')) return;
    const paint = () => { const box = document.querySelector('[data-sos-box]'); if (box) box.innerHTML = locBody(h0); };
    if (!navigator.geolocation) { locMsg = 'הטלפון הזה לא מאפשר לקרוא מיקום.'; paint(); return; }
    loc = null; locMsg = 'מחפש מיקום...'; paint();
    navigator.geolocation.getCurrentPosition(
      p => { loc = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() }; locMsg = ''; paint(); },
      er => { locMsg = er.code === 1 ? 'המיקום חסום. אפשר לאשר אותו בהגדרות הטלפון.' : 'לא הצלחנו למצוא מיקום. נסו שוב במקום פתוח.'; paint(); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });

  // ---------- תזכורת ברטט בשעה של כל משימה ----------
  // כשהאפליקציה פתוחה: מסך תזכורת ורטט. כשהיא סגורה: הענן שולח התראה (supabase/alarms.sql)
  const LEAD = { '10 דקות לפני': 10, 'חצי שעה לפני': 30, 'שעה לפני': 60, '3 שעות לפני': 180 };
  const ALARM_KEY = 'ski-alarms-off';
  const alarmAt = r => { const d = new Date(r.due || NaN).getTime(); return isNaN(d) || r.alarm === 'בלי תזכורת' ? NaN : d - (LEAD[r.alarm] || 0) * 60e3; };
  const alarmsOff = () => { try { return JSON.parse(localStorage.getItem(ALARM_KEY)) || {}; } catch { return {}; } };
  let alarmBox = null, buzz = null;
  function alarmStop(key) {
    const off = alarmsOff(), now = Date.now();
    for (const k of Object.keys(off)) if (now - off[k] > 864e5) delete off[k];
    off[key] = now;
    try { localStorage.setItem(ALARM_KEY, JSON.stringify(off)); } catch { /* ריק */ }
    clearInterval(buzz); if (navigator.vibrate) navigator.vibrate(0);
    if (alarmBox) alarmBox.remove(); alarmBox = null;
  }
  function alarmCheck() {
    if (document.hidden || alarmBox || !h0.me()) return;
    const now = Date.now(), off = alarmsOff(), sf = h0.statusField(h0.table('tasks'));
    const r = (h0.rows.tasks || []).find(x => { const at = alarmAt(x); return at <= now && now - at < 5 * 60e3 && !h0.isDone(sf, x.status) && !off[x.id + at]; });
    if (!r) return;
    const key = r.id + alarmAt(r), due = new Date(r.due);
    alarmBox = document.createElement('div');
    alarmBox.className = 'alarm'; alarmBox.setAttribute('role', 'alertdialog'); alarmBox.setAttribute('aria-label', 'תזכורת');
    alarmBox.innerHTML = `<div class="alarm__card"><span class="alarm__i">${h0.icon('clock')}</span><b class="alarm__t ltr">${String(due.getHours()).padStart(2, '0')}:${String(due.getMinutes()).padStart(2, '0')}</b><h2>${h0.esc(r.title || '')}</h2>${r.owner ? `<p>אחראי: ${h0.esc(r.owner)}</p>` : ''}<button class="btn btn--primary" data-alarm-stop>עצירה</button><button class="btn btn--ghost" data-alarm-open>פתיחת המשימה</button></div>`;
    alarmBox.addEventListener('click', e => {
      const open = e.target.closest('[data-alarm-open]');
      if (!open && !e.target.closest('[data-alarm-stop]')) return;
      alarmStop(key); if (open) location.hash = `#/t/tasks/${r.id}`;
    });
    document.body.append(alarmBox);
    alarmBox.querySelector('[data-alarm-stop]').focus();
    const go = () => { if (navigator.vibrate) navigator.vibrate([800, 300, 800, 300, 800]); };
    go(); buzz = setInterval(go, 3500);
    setTimeout(() => { clearInterval(buzz); if (navigator.vibrate) navigator.vibrate(0); }, 2 * 60e3);
  }
  setInterval(alarmCheck, 5000);
  document.addEventListener('visibilitychange', alarmCheck);

  // ---------- מסלולי הסקי ----------
  // הנתונים מהאתר הרשמי, 13.12.2026. צבע: b כחול, r אדום, k שחור. אורך וירידה בגובה במטרים
  const SLOPES_LIVE = 'https://www.pontedilegnotonale.com/it/ponte-di-legno-tonale-sci/piste/';
  const LIFTS_LIVE = 'https://www.pontedilegnotonale.com/it/ponte-di-legno-tonale-sci/impianti/';
  const SLOPE_C = { b: { n: 'קל', many: 'קלים', c: 'כחול' }, r: { n: 'בינוני', many: 'בינוניים', c: 'אדום' }, k: { n: 'קשה', many: 'קשים', c: 'שחור' } };
  const SLOPES = [
    { area: 'פאסו טונלה', note: 'כאן אתם ישנים. רוב המסלולים הקלים נמצאים פה.', list: [
      ['Tre Larici', 'טרה לאריצ׳י', 'b', 320, 40], ['Scoiattolo', 'סקויאטולו', 'b', 335, 44], ['Presanella', 'פרסנלה', 'b', 668, 125], ['Presanella I', 'פרסנלה 1', 'b', 668, 125],
      ['Vittoria', 'ויטוריה', 'b', 821, 159], ['Valena', 'ולנה', 'b', 950, 124], ['Valena I', 'ולנה 1', 'b', 950, 124], ['San Bartolomeo', 'סן ברתולומאו', 'b', 950, 143],
      ['Valbiolo', 'ולביולו', 'b', 2700, 333], ['Tonalina', 'טונלינה', 'b', 2740, 276],
      ['Cadì Sit', 'קאדי סיט', 'r', 810, 155], ['Vittoria I', 'ויטוריה 1', 'r', 821, 159], ['Tonale Occidentale', 'טונלה אוצ׳ידנטלה', 'r', 1500, 235], ['Variante Paradiso', 'וריאנטה פרדיזו', 'r', 1500, 255],
      ['Alpe Alta', 'אלפה אלטה', 'r', 1800, 290], ['Serodine I', 'סרודינה 1', 'r', 1800, 332], ['Serodine II', 'סרודינה 2', 'r', 1800, 332], ['Serodine Gara', 'סרודינה גארה', 'r', 1800, 332],
      ['Contrabbandieri', 'קונטרבנדיירי', 'r', 1800, 365], ['Cinque Dossi', 'צ׳ינקווה דוסי', 'r', 1900, 294], ['Giuliana', 'ג׳וליאנה', 'r', 2500, 301], ['Bleis', 'בלייס', 'r', 3000, 437], ['Alpino', 'אלפינו', 'r', 4500, 737],
      ['Cadì Carosello', 'קאדי קרוזלו', 'k', 1300, 240], ['Cadì Carosello I', 'קאדי קרוזלו 1', 'k', 1300, 240], ['Paradiso', 'פרדיזו', 'k', 3000, 737, 'שיפוע של עד 45%. לגולשים מנוסים בלבד']
    ] },
    { area: 'קרחון פרסנה', note: 'עד גובה 3,000 מטר. מי שלא גולש במסלול שחור יורד חזרה לטונלה ברכבל.', list: [
      ['Variante Presena Paradiso', 'וריאנטה פרסנה פרדיזו', 'b', 2000, 139], ['Presena Paradiso', 'פרסנה פרדיזו', 'r', 1700, 139], ['Ghiacciaio Presena', 'קרחון פרסנה', 'k', 1150, 276]
    ] },
    { area: 'פונטה די לניו', note: 'למטה בעמק, בין העצים.', list: [
      ['Campo Scuola Cida', 'קמפו סקואולה צ׳ידה', 'b', 250, 24, 'שטח ללימוד'], ['Corno d\'Aola', 'קורנו ד׳אולה', 'b', 2700, 664],
      ['Valbione II', 'ולביונה 2', 'r', 700, 162], ['Angelo', 'אנג׳לו', 'r', 1000, 200], ['Valbione I', 'ולביונה 1', 'r', 1100, 256], ['Casola I', 'קזולה 1', 'r', 1700, 368], ['Pegrà', 'פגרה', 'r', 2500, 331],
      ['Variante Corno d\'Aola', 'וריאנטה קורנו ד׳אולה', 'k', 880, 227], ['Casola II', 'קזולה 2', 'k', 1100, 292]
    ] },
    { area: 'טמו', note: 'הקצה הרחוק של האזור.', list: [
      ['Casola Skiweg', 'קזולה סקיווג', 'b', 960, 64],
      ['Roccolo Sartori', 'רוקולו סרטורי', 'r', 410, 101], ['Roccolo Ventura II', 'רוקולו ונטורה 2', 'r', 880, 230], ['Roccolo Ventura I', 'רוקולו ונטורה 1', 'r', 1050, 173], ['Doss delle Pertiche', 'דוס דלה פרטיקה', 'r', 1150, 244], ['Santa Giulia', 'סנטה ג׳וליה', 'r', 1230, 274], ['La Croce', 'לה קרוצ׳ה', 'r', 1235, 382],
      ['Temù', 'טמו', 'k', 1235, 382]
    ] }
  ];
  const ALL_SLOPES = SLOPES.flatMap(a => a.list.map(s => ({ name: s[0], he: s[1], c: s[2], len: s[3], drop: s[4], note: s[5] || '', area: a.area })));
  let slopeC = '', slopeOpen = false;
  // פתוח או סגור: GitHub בודק את האתר הרשמי כל רבע שעה ושומר בענף live
  const LIVE_URL = 'https://raw.githubusercontent.com/benir3111-lgtm/ski-tonale/live/slopes.json', LIVE_KEY = 'ski-slopes-live';
  const AREA_IT = { 'פאסו טונלה': 'Passo Tonale', 'קרחון פרסנה': 'Ghiacciaio Presena', 'פונטה די לניו': 'Ponte di Legno', 'טמו': 'Temù' };
  const slopeLive = () => { try { const d = JSON.parse(localStorage.getItem(LIVE_KEY)); return d && d.slopes && Date.now() - new Date(d.at) < 16 * 3600e3 ? d : null; } catch { return null; } };
  const isOpen = (d, s) => { const v = d && d.slopes[`${AREA_IT[s.area]}|${s.name}`]; return v === 1 ? true : v === 0 ? false : null; };
  let liveBusy = false, liveTry = 0;
  async function slopeFetch() {
    if (document.hidden || liveBusy || !location.hash.startsWith('#/x/slope') || Date.now() - liveTry < 5 * 60e3) return;
    liveBusy = true;
    try {
      const r = await fetch(`${LIVE_URL}?t=${Math.floor(Date.now() / 3e5)}`);
      if (!r.ok) throw 0;
      const d = await r.json();
      if (!d.slopes || !d.at) throw 0;
      localStorage.setItem(LIVE_KEY, JSON.stringify(d));
      liveTry = Date.now();
    } catch { liveTry = Date.now() - 4.5 * 60e3; /* אין קליטה, ננסה שוב עוד חצי דקה */ }
    liveBusy = false;
    slopePaint();
  }
  function slopePaint() {
    const box = document.querySelector('[data-slopes]'), top = document.querySelector('[data-slope-live]');
    if (box) box.innerHTML = slopesBody(h0);
    if (top) top.innerHTML = slopeLiveHtml(h0);
    slopeOnePaint();
  }
  function slopeLiveHtml(h) {
    const d = slopeLive();
    if (!d) return '<p class="muted">זה משתנה כל יום. האתר הרשמי באיטלקית: Aperto פתוח, Chiuso סגור.</p>';
    const at = new Date(d.at), n = o => Object.values(o).filter(Boolean).length;
    const day = isoDay(at) === isoDay(new Date()) ? 'היום' : 'אתמול';
    return `<p class="slope-sum"><b>${n(d.slopes)}</b> מתוך ${Object.keys(d.slopes).length} מסלולים · <b>${n(d.lifts)}</b> מתוך ${Object.keys(d.lifts).length} מעליות</p><p class="muted">לפי האתר הרשמי, נבדק ${day} ב-${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}. מתעדכן לבד כל רבע שעה בערך, בשעות היום.</p>`;
  }
  window.addEventListener('hashchange', () => setTimeout(slopeFetch, 100));
  document.addEventListener('visibilitychange', slopeFetch);
  setInterval(slopeFetch, 30e3);
  setTimeout(slopeFetch, 1500);
  const slopeRow = (h, s, open = isOpen(slopeLive(), s)) => `<a class="slope" href="#/x/slope?n=${ALL_SLOPES.indexOf(s)}"><span class="slope__dot slope__dot--${s.c}" role="img" aria-label="${SLOPE_C[s.c].c}"></span><span class="slope__main"><b dir="ltr">${h.esc(s.name)}</b><small>${h.esc(s.he)} · ${SLOPE_C[s.c].n}</small>${s.note ? `<small class="slope__note">${h.esc(s.note)}</small>` : ''}</span><span class="slope__end"><b>${s.len.toLocaleString('en-US')} מ׳</b><small>יורד ${s.drop} מ׳</small>${open === null ? '' : `<em class="slope__st slope__st--${open ? 'on' : 'off'}">${open ? 'פתוח' : 'סגור'}</em>`}</span></a>`;
  function slopesBody(h) {
    const live = slopeLive(), only = slopeOpen && live;
    const count = c => ALL_SLOPES.filter(s => s.c === c).length;
    return `<div class="pills slope-f">${[['', `הכל ${ALL_SLOPES.length}`], ...Object.keys(SLOPE_C).map(c => [c, `${SLOPE_C[c].many} ${count(c)}`])].map(([c, t]) => `<button class="chip-btn ${slopeC === c ? 'on' : ''}" data-slope="${c}" aria-pressed="${slopeC === c}">${c ? `<span class="slope__dot slope__dot--${c}"></span>` : ''}${t}</button>`).join('')}${live ? `<button class="chip-btn ${only ? 'on' : ''}" data-slope-open aria-pressed="${Boolean(only)}">${h.icon('check')}רק פתוחים</button>` : ''}</div>
      ${only && !ALL_SLOPES.some(s => (!slopeC || s.c === slopeC) && isOpen(live, s)) ? '<div class="empty"><b>אין כרגע מסלולים פתוחים כאלה</b>נסו צבע אחר.</div>' : ''}${SLOPES.map(a => { const l = ALL_SLOPES.filter(s => s.area === a.area && (!slopeC || s.c === slopeC) && (!only || isOpen(live, s))); return l.length ? `<section class="section"><div class="section__head"><h2>${h.esc(a.area)}</h2><small class="muted">${l.length}</small></div><p class="muted slope-n">${h.esc(a.note)}</p><div class="card slope-l">${l.map(s => slopeRow(h, s)).join('')}</div></section>` : ''; }).join('')}`;
  }
  L.view('slopes', (params, h) => `${h.top('מסלולי הסקי', `${ALL_SLOPES.length} מסלולים, סקי פס אחד`, '#/')}
    <section class="card slope-live"><h3>מה פתוח עכשיו?</h3><div data-slope-live>${slopeLiveHtml(h)}</div>
      <div class="btn-row"><a class="btn btn--ghost" href="${SLOPES_LIVE}" target="_blank" rel="noopener">המסלולים באתר הרשמי</a><a class="btn btn--ghost" href="${LIFTS_LIVE}" target="_blank" rel="noopener">המעליות באתר הרשמי</a></div></section>
    <section class="card slope-live"><h3>למי שמתחיל</h3><p>מהקל לקשה: <bdi>Tre Larici</bdi> או <bdi>Scoiattolo</bdi>, אחר כך <bdi>Presanella</bdi>, ואז <bdi>Valena</bdi> ו-<bdi>San Bartolomeo</bdi>. כשמרגישים בטוחים, <bdi>Valbiolo</bdi>.</p><p class="muted">ההמלצה לפי האורך והירידה בגובה. כדאי לשאול את המדריך לפני שעולים שלב.</p></section>
    <a class="btn btn--primary slope-all" href="#/x/slope">${h.icon('map')}כל המסלולים על ההר</a>
    <p class="muted slope-tip">לוחצים על מסלול כדי לראות אותו על ההר.</p>
    <div data-slopes>${slopesBody(h)}</div>
    <p class="muted" style="margin-top:18px">הצבעים והאורכים מהאתר הרשמי, נכון ל-13.12.2026.</p>`);
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-slope], [data-slope-open]'); if (!b) return;
    if (b.hasAttribute('data-slope-open')) slopeOpen = !slopeOpen; else slopeC = b.dataset.slope;
    slopePaint();
  });

  // ---------- מסלול אחד על ההר, בתלת ממד ----------
  // קווים: slopes-map.js (OpenStreetMap). צילום: Esri. גובה: Terrain Tiles. הרכיב: maplibre.js, נטען רק כשפותחים מפה
  const PC = { b: '#2F9BEF', r: '#F0314F', k: '#15181F' };
  const geo = s => (window.SLOPE_MAP && window.SLOPE_MAP.slopes[s.name]) || null;
  const slopeAt = () => { const m = location.hash.match(/^#\/x\/slope\?n=(\d+)$/); return m ? ALL_SLOPES[+m[1]] || null : null; };
  const onMapView = () => /^#\/x\/slope(\?|$)/.test(location.hash);
  const loadOnce = {};
  const loadJs = src => loadOnce[src] || (loadOnce[src] = new Promise((ok, no) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => { delete loadOnce[src]; el.remove(); no(new Error('load')); }; document.head.append(el); }));
  const loadMap = () => {
    if (!document.querySelector('link[data-ml]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'maplibre.css'; l.dataset.ml = ''; document.head.append(l); }
    return Promise.all([loadJs('slopes-map.js?v=1'), loadJs('maplibre.js')]);
  };
  let smap = null; // { key, el, map, raf }
  function smapStop() { if (smap && smap.raf) { cancelAnimationFrame(smap.raf); smap.raf = 0; } const b = document.querySelector('[data-fly] span'); if (b) b.textContent = 'לרדת במסלול'; }
  function smapClose() { if (!smap) return; smapStop(); if (smap.map) smap.map.remove(); smap.el.remove(); smap = null; }
  const boundsOf = lines => { const b = [180, 90, -180, -90]; lines.flat().forEach(([x, y]) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }); return [[b[0], b[1]], [b[2], b[3]]]; };
  const bearing = (a, b) => Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI;
  function smapView(s, ms) {
    const g = s && geo(s), m = smap.map;
    if (g) m.fitBounds(boundsOf(g.l), { padding: 46, pitch: 58, bearing: bearing(g.p[g.p.length - 1], g.p[0]), maxZoom: 15.6, duration: ms });
    else m.fitBounds(boundsOf(Object.values(window.SLOPE_MAP.slopes).flatMap(x => x.l)), { padding: 24, pitch: 40, bearing: 0, duration: ms });
  }
  function smapMsg(text) { if (smap) smap.el.querySelector('.smap__msg').innerHTML = text; }
  async function smapMount() {
    const box = document.querySelector('[data-smap]');
    if (!onMapView() || !box) { smapClose(); return; }
    if (smap && smap.key === location.hash) { if (smap.el.parentNode !== box) { box.append(smap.el); if (smap.map) smap.map.resize(); } return; }
    smapClose();
    const s = slopeAt(), el = document.createElement('div'), key = location.hash;
    el.className = 'smap__in'; el.innerHTML = '<div class="smap__map"></div><div class="smap__msg">טוען את ההר...</div>';
    smap = { key, el, map: null, raf: 0 }; box.append(el);
    try { await loadMap(); } catch { if (smap && smap.key === key) { smapMsg('<b>אין כרגע מספיק קליטה בשביל המפה</b><button class="btn btn--ghost btn--sm" data-smap-retry>לנסות שוב</button>'); smap.key = ''; } return; }
    if (!smap || smap.key !== key) return;
    slopeOnePaint();
    const ml = window.maplibregl, D = window.SLOPE_MAP;
    const feats = ALL_SLOPES.map((x, n) => ({ x, n })).filter(o => D.slopes[o.x.name]).map(o => ({ type: 'Feature', properties: { n: o.n, c: PC[o.x.c], on: s === o.x ? 1 : 0 }, geometry: { type: 'MultiLineString', coordinates: D.slopes[o.x.name].l } }));
    const fc = features => ({ type: 'FeatureCollection', features });
    const tiles = (t, o) => ({ type: 'raster', tiles: [t], tileSize: 256, ...o });
    try {
      smap.map = new ml.Map({
        container: el.querySelector('.smap__map'), attributionControl: false, maxPitch: 78, locale: { 'NavigationControl.ZoomIn': 'להתקרב', 'NavigationControl.ZoomOut': 'להתרחק', 'NavigationControl.ResetBearing': 'ליישר לצפון', 'GeolocateControl.FindMyLocation': 'איפה אני', 'GeolocateControl.LocationNotAvailable': 'אין מיקום', 'Map.Title': 'מפת ההר' }, center: [10.565, 46.26], zoom: 12, fadeDuration: 100,
        style: { version: 8, sources: {
          sat: tiles('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxzoom: 17, attribution: 'צילום: Esri, Maxar, Earthstar Geographics' }),
          dem: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 13, encoding: 'terrarium', attribution: 'גובה: Mapzen Terrain Tiles' },
          slopes: { type: 'geojson', data: fc(feats), attribution: 'קווים: © OpenStreetMap contributors' },
          lifts: { type: 'geojson', data: fc(D.lifts.map(l => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } }))) },
          dot: { type: 'geojson', data: fc([]) }
        }, layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#DCE6EE' } },
          { id: 'sat', type: 'raster', source: 'sat' },
          { id: 'lifts', type: 'line', source: 'lifts', paint: { 'line-color': '#FFFFFF', 'line-width': 1.6, 'line-dasharray': [3, 2], 'line-opacity': .8 } },
          { id: 'rest', type: 'line', source: 'slopes', filter: ['==', ['get', 'on'], 0], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': s ? 2 : 4, 'line-opacity': s ? .55 : 1 } },
          { id: 'halo', type: 'line', source: 'slopes', filter: ['==', ['get', 'on'], 1], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#FFFFFF', 'line-width': 11 } },
          { id: 'one', type: 'line', source: 'slopes', filter: ['==', ['get', 'on'], 1], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': 6 } },
          { id: 'dot', type: 'circle', source: 'dot', paint: { 'circle-radius': 9, 'circle-color': '#F9B915', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 3 } }
        ], terrain: { source: 'dem', exaggeration: 1.25 } }
      });
    } catch { smapMsg('<b>הטלפון הזה לא מצליח להציג מפה בתלת ממד</b>'); return; }
    const m = smap.map;

    m.addControl(new ml.NavigationControl({ visualizePitch: true }), 'top-left');
    m.addControl(new ml.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-left');
    m.on('load', () => { if (!smap || smap.map !== m) return; smapMsg(''); smapView(s, 0); });
    m.on('dragstart', e => { if (e.originalEvent) smapStop(); });
    const g = s && geo(s);
    if (g) [['למעלה', g.p[0]], ['למטה', g.p[g.p.length - 1]]].forEach(([t, at]) => { const d = document.createElement('div'); d.className = 'smap__pin'; d.textContent = t; new ml.Marker({ element: d, anchor: 'bottom', offset: [0, -8] }).setLngLat(at).addTo(m); });
    m.on('click', e => {
      const p = e.point, hit = m.queryRenderedFeatures([[p.x - 14, p.y - 14], [p.x + 14, p.y + 14]], { layers: ['rest'] })[0];
      if (hit) location.hash = `#/x/slope?n=${hit.properties.n}`;
    });
  }
  // יורדים לאורך הקו, מהר פי כמה מגלישה אמיתית
  function smapFly() {
    const s = slopeAt(), g = s && geo(s); if (!smap || !smap.map || !g) return;
    if (smap.raf) { smapStop(); smap.map.getSource('dot').setData({ type: 'FeatureCollection', features: [] }); smapView(s, 900); return; }
    const m = smap.map, k = Math.cos(46.25 * Math.PI / 180) * 111320, at = [0];
    const dist = (a, b) => Math.hypot((a[0] - b[0]) * k, (a[1] - b[1]) * 111320);
    for (let i = 1; i < g.p.length; i++) at.push(at[i - 1] + dist(g.p[i - 1], g.p[i]));
    const total = at[at.length - 1], pos = d => { d = Math.max(0, Math.min(total, d)); let i = 1; while (i < at.length - 1 && at[i] < d) i++; const f = (d - at[i - 1]) / ((at[i] - at[i - 1]) || 1); return [0, 1].map(j => g.p[i - 1][j] + (g.p[i][j] - g.p[i - 1][j]) * f); };
    const ms = Math.max(9000, Math.min(32000, total * 11)), look = Math.min(220, total / 3);
    const turn = (a, b) => ((b - a + 540) % 360) - 180;
    let br = bearing(pos(0), pos(look)), t0 = 0, last = 0, mine = smap;
    const b = document.querySelector('[data-fly] span'); if (b) b.textContent = 'עצירה';
    // המצלמה מאחור ולמעלה. כשההר מאחור תלול, היא עולה כדי לא להיכנס לתוכו
    const Z = 15.3, far = 1.5 * m.getContainer().clientHeight * 40075016 * Math.cos(46.25 * Math.PI / 180) / (512 * 2 ** Z);
    const high = p => { const v = m.queryTerrainElevation(p); return Number.isFinite(v) ? v : null; };
    const tilt = (c, deg) => {
      const base = high(c), r = deg * Math.PI / 180; if (base === null) return 45;
      for (let p = 64; p > 15; p -= 4) {
        const a = p * Math.PI / 180;
        if ([.2, .4, .6, .8, 1].every(t => { const back = t * far * Math.sin(a), e = high([c[0] - Math.sin(r) * back / k, c[1] - Math.cos(r) * back / 111320]); return e === null || e - base + 30 + 60 * t < t * far * Math.cos(a) + (t < .3 ? 60 : 0); })) return p;
      }
      return 15;
    };
    let pt = tilt(pos(0), br);
    // maplibre 4.7.1 מחשב מצלמה לפי הגובה של תחילת התנועה, לכן מעדכנים לו את הגובה בכל צעד
    const go = c => {
      const e = m.terrain ? m.terrain.getElevationForLngLatZoom(window.maplibregl.LngLat.convert(c), m.transform.tileZoom) : NaN;
      if (Number.isFinite(e) && m._getTransformForUpdate) m._getTransformForUpdate().elevation = e;
      m.jumpTo({ center: c, zoom: Z, pitch: pt, bearing: br });
    };
    go(pos(0));
    const step = now => {
      if (smap !== mine || !mine.raf) return;
      if (!t0) t0 = last = now;
      const f = Math.min(1, (now - t0) / ms), here = pos(f * total), want = bearing(pos(f * total - look / 3), pos(Math.min(total, f * total + look)));
      br += turn(br, want) * Math.min(1, (now - last) / 900);
      const p2 = tilt(here, br); pt += (p2 - pt) * Math.min(1, (now - last) / (p2 < pt ? 350 : 1200)); last = now;
      go(here);
      m.getSource('dot').setData({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: here } });
      if (f < 1) mine.raf = requestAnimationFrame(step); else { smapStop(); setTimeout(() => { if (smap === mine && !mine.raf) { m.getSource('dot').setData({ type: 'FeatureCollection', features: [] }); smapView(s, 1800); } }, 900); }
    };
    mine.raf = requestAnimationFrame(step);
  }
  function slopeOneHtml(h, s) {
    const open = isOpen(slopeLive(), s), g = geo(s);
    const note = !window.SLOPE_MAP ? '' : !g ? (s.name === 'Serodine Gara' ? 'למסלול הזה אין קו משלו במפה הפתוחה. הוא באזור של Serodine I ו-Serodine II, שמופיעים במפה.' : 'המסלול הזה עוד לא מסומן במפה הפתוחה, ולכן לא ציירנו קו. במפה רואים את כל האזור.')
      : g.two ? `במפה הפתוחה ${s.name.replace(/ I$/, '')} ו-${s.name.replace(/ I$/, '')} I מסומנים יחד, בלי להבדיל ביניהם.` : g.m < s.len * .6 ? 'במפה הפתוחה מסומן רק חלק מהמסלול.' : '';
    return `<div class="slope-one"><span class="slope__dot slope__dot--${s.c}"></span><b>${SLOPE_C[s.c].n}</b><span>${s.len.toLocaleString('en-US')} מ׳</span><span>יורד ${s.drop} מ׳</span>${open === null ? '' : `<em class="slope__st slope__st--${open ? 'on' : 'off'}">${open ? 'פתוח' : 'סגור'}</em>`}</div>
      ${s.note ? `<p class="slope-one__warn">${h.esc(s.note)}</p>` : ''}${note ? `<p class="muted">${h.esc(note)}</p>` : ''}
      ${g ? `<button class="btn btn--primary slope-one__go" data-fly>${h.icon('video')}<span>${smap && smap.raf ? 'עצירה' : 'לרדת במסלול'}</span></button>` : ''}`;
  }
  function slopeOnePaint() { const b = document.querySelector('[data-slope-one]'), s = slopeAt(); if (b && s) b.innerHTML = slopeOneHtml(h0, s); }
  L.view('slope', (params, h) => {
    const s = slopeAt();
    setTimeout(smapMount, 0);
    return `${s ? h.top(s.name, `${s.he} · ${s.area}`, '#/x/slopes') : h.top('כל המסלולים על ההר', 'לוחצים על קו כדי לפתוח אותו', '#/x/slopes')}
      <div class="smap" data-smap></div>
      ${s ? `<section class="card slope-live" data-slope-one>${slopeOneHtml(h, s)}</section>` : '<p class="muted slope-key"><span class="slope__dot slope__dot--b"></span>קל<span class="slope__dot slope__dot--r"></span>בינוני<span class="slope__dot slope__dot--k"></span>קשה · קו לבן מקווקו: מעלית</p>'}
      <p class="muted" style="margin-top:14px">שתי אצבעות מסובבות ומטות את ההר. הצילום מהקיץ, והקו מקורב. על ההר הולכים רק לפי השילוט.</p>
      <p class="muted smap-src" dir="ltr">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · Esri, Maxar, Earthstar Geographics · Mapzen</p>`;
  });
  window.addEventListener('hashchange', () => { if (!onMapView()) smapClose(); });
  document.addEventListener('click', e => {
    if (e.target.closest('[data-fly]')) smapFly();
    else if (e.target.closest('[data-smap-retry]')) { smapClose(); smapMount(); }
  });

  // ---------- דבר מלכות של שבוע הטיול ----------
  // קישור לקובץ באתר הרשמי. מספרי העמודים מתוכן העניינים של החוברת
  const DM = {
    title: 'פרשת ויגש תשפ״ז', dates: '13 עד 19 בדצמבר', from: '2026-12-13',
    pdf: 'https://dvarmalchus.com/Download/95D56F30-3D18-4382-B1EA-69B26AB1707F.pdf',
    days: ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת קודש'],
    daily: [['חומש יומי', [52, 54, 56, 60, 62, 64, 67]], ['תניא יומי', [73, 74, 77, 79, 80, 82, 83]], ['היום יום', [86, 86, 87, 87, 87, 87, 88]], ['רמב״ם, שלושה פרקים', [93, 101, 105, 112, 118, 124, 131]], ['רמב״ם, פרק אחד', [139, 141, 143, 146, 150, 154, 156]], ['ספר המצוות', [158, 158, 159, 159, 160, 160, 161]]],
    more: [['סדר הנחת תפילין', 2], ['מזמורי תהלים', 3], ['מאמרים', 5], ['התוועדויות', 13], ['לקוטי שיחות', 38], ['לוח זמנים', 238], ['הדלקת נרות לשבת', 239]]
  };
  let dmDay = null;
  const dmToday = () => Math.round((new Date(isoDay(new Date())) - new Date(DM.from)) / 864e5);
  const dmRow = (h, t, p) => `<a class="item" href="${DM.pdf}#page=${p}" target="_blank" rel="noopener"><span class="item__av">${h.icon('file')}</span><span class="item__main"><b>${h.esc(t)}</b></span><span class="item__end"><b>עמוד ${p}</b></span></a>`;
  function dmBody(h) {
    const t = dmToday(), d = dmDay ?? (t >= 0 && t < 7 ? t : 0);
    return `<div class="pills slope-f">${DM.days.map((n, i) => `<button class="chip-btn ${i === d ? 'on' : ''}" data-dm="${i}" aria-pressed="${i === d}">${n.replace('יום ', '').replace(' קודש', '')}${i === t ? ' · היום' : ''}</button>`).join('')}</div>
      <section class="section"><div class="section__head"><h2>השיעורים של ${DM.days[d]}</h2></div><div class="list">${DM.daily.map(([n, p]) => dmRow(h, n, p[d])).join('')}</div></section>`;
  }
  L.view('malchus', (params, h) => `${h.top('דבר מלכות', `${DM.title}, ${DM.dates}`, '#/')}
    <section class="card slope-live"><h3>החוברת של שבוע הטיול</h3><p>נפתחת מהאתר הרשמי. כדאי לשמור אותה בטלפון עכשיו, כדי שתהיה גם בלי קליטה.</p>
      <div class="btn-row"><a class="btn btn--primary" href="${DM.pdf}" target="_blank" rel="noopener">${h.icon('file')}פתיחת החוברת</a><a class="btn btn--ghost" href="${DM.pdf}#page=240" target="_blank" rel="noopener">תפילת הדרך · עמוד 240</a></div></section>
    <div data-dm-box>${dmBody(h)}</div>
    <section class="section"><div class="section__head"><h2>עוד בחוברת</h2></div><div class="list">${DM.more.map(([n, p]) => dmRow(h, n, p)).join('')}</div></section>
    <p class="muted" style="margin-top:14px">בחלק מהטלפונים החוברת נפתחת בעמוד הראשון. אז גוללים לעמוד שכתוב כאן. יש גם אפליקציה רשמית: <a href="https://play.google.com/store/apps/details?id=com.dvarmalchus.app" target="_blank" rel="noopener">לאנדרואיד</a> או <a href="https://apps.apple.com/il/app/id1098319920" target="_blank" rel="noopener">לאייפון</a>.</p>`);
  document.addEventListener('click', e => { const b = e.target.closest('[data-dm]'); if (!b) return; dmDay = +b.dataset.dm; const x = document.querySelector('[data-dm-box]'); if (x) x.innerHTML = dmBody(h0); });

  // ---------- זמני התפילות בימי הטיול ----------
  // מחושבים מראש (hebcal, אומתו בחישוב נפרד), ולכן עובדים בלי קליטה. t פאסו טונלה, m מלפנסה. r הזמן המקובל, c לפי בעל התניא
  // תחילת זמן מעוגלת למעלה וסוף זמן למטה. שעון איטליה, 13 עד 17.12.2026
  const ZM = {'t':{'r':{'alot':['06:15','06:15','06:16','06:17','06:17'],'tefilin':['06:51','06:52','06:52','06:53','06:54'],'netz':['07:53','07:53','07:54','07:55','07:56'],'shmaM':['09:25','09:26','09:27','09:27','09:28'],'shma':['10:01','10:02','10:03','10:03','10:04'],'tfila':['10:45','10:45','10:46','10:46','10:47'],'hatzot':['12:11','12:12','12:12','12:13','12:13'],'gdola':['12:34','12:34','12:35','12:35','12:36'],'ktana':['14:44','14:44','14:44','14:45','14:45'],'plag':['15:38','15:38','15:38','15:39','15:39'],'shkia':['16:31','16:31','16:31','16:32','16:32'],'tzet':['17:23','17:23','17:23','17:24','17:24'],'layla':['00:11','00:12','00:12','00:13','00:13']},'c':{'alot':['06:10','06:11','06:11','06:12','06:13'],'tefilin':['06:51','06:52','06:52','06:53','06:54'],'netz':['07:53','07:53','07:54','07:55','07:56'],'shma':['09:59','09:59','10:00','10:01','10:01'],'tfila':['10:43','10:44','10:44','10:45','10:45'],'hatzot':['12:11','12:12','12:12','12:13','12:13'],'gdola':['12:34','12:35','12:35','12:36','12:36'],'ktana':['14:47','14:47','14:47','14:48','14:48'],'plag':['15:42','15:42','15:42','15:43','15:43'],'shkia':['16:31','16:31','16:31','16:32','16:32'],'tzet':['17:07','17:07','17:07','17:07','17:08'],'layla':['00:11','00:12','00:12','00:13','00:13']}},'m':{'r':{'alot':['06:21','06:22','06:22','06:23','06:24'],'tefilin':['06:57','06:58','06:58','06:59','07:00'],'netz':['07:58','07:58','07:59','08:00','08:01'],'shmaM':['09:32','09:32','09:33','09:34','09:34'],'shma':['10:08','10:08','10:09','10:10','10:10'],'tfila':['10:51','10:52','10:53','10:53','10:54'],'hatzot':['12:19','12:19','12:20','12:20','12:21'],'gdola':['12:42','12:42','12:42','12:43','12:43'],'ktana':['14:53','14:53','14:53','14:54','14:54'],'plag':['15:47','15:47','15:48','15:48','15:48'],'shkia':['16:41','16:41','16:41','16:41','16:42'],'tzet':['17:32','17:32','17:32','17:33','17:33'],'layla':['00:19','00:19','00:20','00:20','00:21']},'c':{'alot':['06:16','06:17','06:18','06:18','06:19'],'tefilin':['06:57','06:58','06:58','06:59','07:00'],'netz':['07:58','07:58','07:59','08:00','08:01'],'shma':['10:05','10:06','10:06','10:07','10:08'],'tfila':['10:50','10:50','10:51','10:51','10:52'],'hatzot':['12:19','12:19','12:20','12:20','12:21'],'gdola':['12:42','12:42','12:43','12:43','12:44'],'ktana':['14:56','14:56','14:56','14:57','14:57'],'plag':['15:51','15:51','15:52','15:52','15:52'],'shkia':['16:41','16:41','16:41','16:41','16:42'],'tzet':['17:16','17:16','17:16','17:17','17:17'],'layla':['00:19','00:19','00:20','00:20','00:21']}}};
  const ZM_HE = ['ג׳ בטבת', 'ד׳ בטבת', 'ה׳ בטבת', 'ו׳ בטבת', 'ז׳ בטבת'], ZM_DAY = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי'];
  const ZM_P = [
    ['שחרית', 'clock', [['alot', 'עלות השחר'], ['tefilin', 'טלית ותפילין, החל מ-'], ['netz', 'הנץ החמה'], ['shmaM', 'סוף קריאת שמע, מגן אברהם'], ['shma', 'סוף קריאת שמע'], ['tfila', 'סוף זמן תפילה'], ['hatzot', 'חצות היום']]],
    ['מנחה', 'clock', [['gdola', 'מנחה גדולה, החל מ-'], ['ktana', 'מנחה קטנה, החל מ-'], ['plag', 'פלג המנחה'], ['shkia', 'שקיעה']]],
    ['ערבית', 'clock', [['tzet', 'צאת הכוכבים'], ['layla', 'חצות הלילה']]]
  ];
  let zmDay = null, zmPlace = 't';
  const zmWay = () => { try { return localStorage.getItem('ski-zmanim') === 'c' ? 'c' : 'r'; } catch { return 'r'; } };
  const romeNow = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value])); return { day: p.month === '12' && p.year === '2026' ? +p.day - 13 : -1, hm: `${p.hour}:${p.minute}` }; };
  function zmBody(h) {
    const now = romeNow(), today = now.day >= 0 && now.day < 5 ? now.day : -1, d = zmDay ?? Math.max(0, today), way = zmWay(), z = ZM[zmPlace][way];
    const pill = (on, attr, t) => `<button class="chip-btn ${on ? 'on' : ''}" ${attr} aria-pressed="${on}">${t}</button>`;
    // חצות הלילה חל אחרי חצות, לכן הוא תמיד האחרון ביום
    const key = k => (k === 'layla' ? '24' + z[k][d] : z[k][d]);
    const next = d === today ? ZM_P.flatMap(g => g[2]).filter(([k]) => z[k] && key(k) > now.hm).sort((a, b) => (key(a[0]) < key(b[0]) ? -1 : 1))[0] : null;
    return `<div class="pills slope-f">${ZM_DAY.map((n, i) => pill(i === d, `data-zm-day="${i}"`, n + (i === today ? ' · היום' : ''))).join('')}</div>
      <div class="pills slope-f">${pill(zmPlace === 't', 'data-zm-place="t"', 'פאסו טונלה')}${pill(zmPlace === 'm', 'data-zm-place="m"', 'שדה התעופה מלפנסה')}</div>
      <p class="muted zm-date">יום ${ZM_DAY[d]}, ${ZM_HE[d]} תשפ״ז · ${13 + d}.12 · שעון איטליה</p>
      ${next ? `<section class="card slope-live zm-next"><span>הזמן הבא</span><b class="ltr">${z[next[0]][d]}</b><span>${next[1].replace(', החל מ-', '')}</span></section>` : ''}
      ${ZM_P.map(([t, , rows]) => `<section class="section"><div class="section__head"><h2>${t}</h2></div><div class="card slope-l">${rows.filter(([k]) => z[k]).map(([k, n]) => `<div class="zm ${next && next[0] === k ? 'zm--next' : d === today && key(k) <= now.hm ? 'zm--past' : ''}"><span>${k === 'shma' && way === 'r' ? 'סוף קריאת שמע, הגר״א' : n.replace(', החל מ-', ', החל מהשעה')}</span><b class="ltr">${z[k][d]}</b></div>`).join('')}</div></section>`).join('')}
      <section class="section"><div class="section__head"><h2>לפי איזה מנהג?</h2></div><div class="pills">${pill(way === 'r', 'data-zm-way="r"', 'הזמן המקובל')}${pill(way === 'c', 'data-zm-way="c"', 'מנהג חב״ד')}</div></section>`;
  }
  // תזכורת: הענן שולח חצי שעה לפני סוף קריאת שמע ולפני השקיעה (שורות zman- בטבלת המשימות). כל אחד בוחר לעצמו
  const zmPref = () => (h0.rows.zman_pref || []).find(r => r.who === h0.me());
  const zmOn = () => Boolean((zmPref() || {}).on);
  let zmSaid = '';
  async function zmTell() {
    if (!('caches' in window) || !h0.me() || !(h0.rows.tasks || []).length) return;
    const v = zmOn() ? 'on' : 'off'; if (v === zmSaid) return;
    try { await (await caches.open('ski-pref')).put('zman', new Response(v)); zmSaid = v; } catch { /* ריק */ }
  }
  setInterval(zmTell, 5000); setTimeout(zmTell, 1500);
  function zmRemind(h) {
    const ok = 'Notification' in window && Notification.permission === 'granted';
    return `<h3>תזכורת בטלפון</h3><p>חצי שעה לפני סוף קריאת שמע, וחצי שעה לפני השקיעה. מגיעה גם כשהאפליקציה סגורה.</p><p class="muted">${zmOn() ? '<b class="zm-on">פועלת אצלך.</b>' : 'כבויה אצלך.'} רק מי שמפעיל מקבל אותה. לפי פאסו טונלה, משני עד חמישי.${zmOn() && !ok ? ' בטלפון הזה ההתראות עוד כבויות. מפעילים אותן בהגדרות.' : ''}</p>
      <div class="btn-row"><button class="btn ${zmOn() ? 'btn--ghost' : 'btn--primary'}" data-zm-remind>${zmOn() ? 'כיבוי התזכורת' : 'הפעלת התזכורת'}</button>${zmOn() && !ok ? '<a class="btn btn--primary" href="#/settings">להגדרות</a>' : ''}</div>`;
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-zm-remind]'); if (!b) return;
    const was = zmOn(); b.disabled = true;
    try { await h0.save('zman_pref', { ...(zmPref() || { id: `zman-pref-${h0.people.indexOf(h0.me())}`, who: h0.me() }), on: !was }); await zmTell(); h0.toast(was ? 'התזכורת כובתה' : 'התזכורת הופעלה'); } catch (er) { h0.toast(er.message || 'משהו לא הצליח'); }
    const x = document.querySelector('[data-zm-rem]'); if (x) x.innerHTML = zmRemind(h0);
  });
  const zmFix = () => { if (location.hash.startsWith('#/t/tasks/zman-')) location.replace('#/x/zmanim'); };
  window.addEventListener('hashchange', zmFix); zmFix();
  const zmPaint = () => { const x = document.querySelector('[data-zm]'); if (x) x.innerHTML = zmBody(h0); };
  L.view('zmanim', (params, h) => `${h.top('זמני התפילות', 'לכל ימי הטיול, גם בלי קליטה', '#/')}
    <div data-zm>${zmBody(h)}</div>
    <section class="card slope-live" data-zm-rem>${zmRemind(h)}</section>
    <div class="btn-row"><a class="btn btn--ghost" href="#/x/malchus">${h.icon('file')}דבר מלכות</a></div>
    <p class="muted" style="margin-top:14px">הזמנים מחושבים, לפי אופק ישר בלי ההרים. כדאי להשאיר כמה דקות רזרבה, ובשאלה הלכתית לשאול רב. מקור: <a href="https://www.hebcal.com/zmanim" target="_blank" rel="noopener">Hebcal</a>.</p>`);
  setInterval(zmPaint, 60e3);
  window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/x/zmanim')) zmDay = null; });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-zm-day], [data-zm-place], [data-zm-way]'); if (!b) return;
    if (b.dataset.zmDay) zmDay = +b.dataset.zmDay;
    if (b.dataset.zmPlace) zmPlace = b.dataset.zmPlace;
    if (b.dataset.zmWay) { try { localStorage.setItem('ski-zmanim', b.dataset.zmWay); } catch { /* ריק */ } }
    zmPaint();
  });

  // ---------- חיפוש בכל האפליקציה ----------
  let gq = '';
  const norm = v => String(v ?? '').toLowerCase().replace(/[\u0591-\u05C7"'׳״`]/g, '').replace(/\s+/g, ' ').trim();
  function searchResults(h) {
    const words = norm(gq).split(' ').filter(Boolean);
    if (!words.length) return `<div class="empty"><b>מה מחפשים?</b>אפשר לחפש הוצאה, פריט בציוד, משימה, מסמך, תמונה או הודעה בקבוצה. למשל: רכב, סופר, טיסה, ברוך.</div>`;
    const hit = text => { const t = norm(text); return words.every(w => t.includes(w)); };
    const groups = [];
    // איפה כל דבר נמצא באפליקציה, כדי שבפעם הבאה יודעים לבד
    const PATH = {
      docs: () => ['בית', 'מסמכים'],
      tasks: () => ['משימות'],
      expenses: () => ['הוצאות'],
      gear: r => ['ציוד', r.category || 'בלי קטגוריה'],
      memories: () => ['תיעוד מהטיול'],
      phones: () => ['בית', 'חירום'],
      chat: () => ['קבוצה']
    };
    const where = (id, r, fields) => `<div class="gs-where">${h.icon('map')}<span>נמצא ב: <b>${PATH[id](r).map(h.esc).join(' ‹ ')}</b>${fields.length ? ` · המילה מופיעה ב${h.esc(fields.join(', '))}` : ''}</span></div>`;
    const anyHit = text => { const t = norm(text); return words.some(w => t.includes(w)); };
    const sosHits = SOS.filter(s => hit(`חירום טלפון ${s.name} ${s.note} ${s.find || ''}`));
    if (sosHits.length) groups.push(`<section class="section"><div class="section__head"><h2>חירום</h2><a href="#/x/sos">למסך החירום</a></div><div class="list">${sosHits.map(s => sosRow(h, s)).join('')}</div></section>`);
    if (hit('זמני תפילות תפילה זמנים שחרית מנחה ערבית קריאת שמע תפילין נץ שקיעה צאת הכוכבים חצות')) groups.push(`<section class="section"><div class="section__head"><h2>זמני התפילות</h2></div><div class="list"><a class="item" href="#/x/zmanim"><span class="item__av">${h.icon('clock')}</span><span class="item__main"><b>זמני התפילות</b><small>לכל ימי הטיול</small></span></a></div></section>`);
    if (hit('דבר מלכות חוברת פרשת ויגש חומש תניא רמבם היום יום תפילת הדרך תפילין תהלים לימוד יהדות')) groups.push(`<section class="section"><div class="section__head"><h2>דבר מלכות</h2></div><div class="list"><a class="item" href="#/x/malchus"><span class="item__av">${h.icon('file')}</span><span class="item__main"><b>דבר מלכות</b><small>${h.esc(DM.title)}</small></span></a></div></section>`);
    const slopeHits = ALL_SLOPES.filter(s => hit(`מסלול סקי ${s.name} ${s.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')} ${s.he} ${SLOPE_C[s.c].n} ${SLOPE_C[s.c].c} ${s.area}`));
    if (slopeHits.length) groups.push(`<section class="section"><div class="section__head"><h2>מסלולי סקי</h2><a href="#/x/slopes">לכל המסלולים</a></div><div class="gs-where">${h.icon('map')}<span>נמצא ב: <b>בית ‹ מסלולים</b></span></div><div class="card slope-l">${slopeHits.slice(0, 12).map(s => slopeRow(h, s)).join('')}</div></section>`);
    for (const id of ['docs', 'phones', 'tasks', 'expenses', 'gear', 'memories']) {
      const t = h.table(id); if (!t) continue;
      const fs = t.fields.filter(f => !['photo', 'media', 'file'].includes(f.type));
      const rows = (h.rows[id] || []).filter(r => !r._sample && hit(fs.map(f => r[f.id]).join(' ')));
      if (rows.length) groups.push(`<section class="section"><div class="section__head"><h2>${h.esc(t.label)}</h2><small class="muted">${rows.length}</small></div><div class="list">${rows.slice(0, 30).map(r => `<div class="gs-hit">${where(id, r, fs.filter(f => anyHit(r[f.id])).map(f => `"${f.label}"`))}${h.itemHtml(t, r)}</div>`).join('')}</div></section>`);
    }
    const msgs = (h.rows.chat || []).filter(m => hit(`${m.text || ''} ${m.by || ''}`)).sort((a, c) => new Date(c.created_at) - new Date(a.created_at));
    if (msgs.length) groups.push(`<section class="section"><div class="section__head"><h2>הודעות בקבוצה</h2><small class="muted">${msgs.length}</small></div><div class="list">${msgs.slice(0, 30).map(m => `<div class="gs-hit">${where('chat', m, [])}<a class="item" href="#/x/chat"><span class="item__av">${h.icon('chat')}</span><span class="item__main"><b>${h.esc(m.by || '')}</b><small class="gs-msg">${h.esc(String(m.text || '').slice(0, 140))}</small></span><span class="item__end"><small>${h.esc(h.relDay(m.created_at))}</small></span></a></div>`).join('')}</div></section>`);
    return groups.length ? groups.join('') : `<div class="empty"><b>לא נמצא כלום</b>נסו מילה אחרת או קצרה יותר.</div>`;
  }
  L.view('search', (params, h) => `${h.top('חיפוש', 'בכל האפליקציה', '#/')}
      <div class="search">${h.icon('search')}<input type="search" data-gsearch data-keep value="${h.esc(gq)}" placeholder="מה מחפשים?" aria-label="חיפוש בכל האפליקציה" autocomplete="off"></div>
      <div class="gs-results">${searchResults(h)}</div>`);
  document.addEventListener('input', e => {
    const s = e.target.closest('[data-gsearch]');
    if (!s) return;
    gq = s.value;
    const box = document.querySelector('.gs-results');
    if (box) box.innerHTML = searchResults(h0);
  });
  // כשנכנסים לחיפוש, המקלדת נפתחת מיד
  window.addEventListener('hashchange', () => { if (location.hash.startsWith('#/x/search')) setTimeout(() => { const i = document.querySelector('[data-gsearch]'); if (i && !gq) i.focus(); }, 60); });

  // ---------- העלאת תמונות וסרטונים, כמה שרוצים ----------
  // התור חי מחוץ למסך, ולכן ממשיך גם כשעוברים בין מסכים. שניים במקביל, וניסיון חוזר לבד כשהקליטה נופלת
  const up = { wait: [], bad: [], busy: 0, done: 0, total: 0, el: null, lock: null };
  const MAX_MB = 50;
  const upText = n => (n === 1 ? 'קובץ אחד' : `${n} קבצים`);
  function upPaint() {
    const working = up.busy || up.wait.length;
    if (!up.el) { up.el = document.createElement('div'); up.el.className = 'upq'; up.el.setAttribute('role', 'status'); document.body.append(up.el); }
    const n = up.done + up.bad.length, off = working && navigator.onLine === false;
    const why = [...new Set(up.bad.map(b => b.why))];
    up.el.innerHTML = `<div class="upq__top"><b>${working ? (off ? 'אין קליטה, ממשיך לבד כשתחזור' : `מעלה ${Math.min(n + 1, up.total)} מתוך ${up.total}`) : up.bad.length ? `עלו ${up.done} מתוך ${up.total}` : up.done === 1 ? 'עלה בהצלחה' : `כל ${up.done} הקבצים עלו`}</b>${working ? '' : '<button class="link-btn" data-up-close>סגירה</button>'}</div>
      <div class="upq__bar"><i style="width:${up.total ? Math.round(n / up.total * 100) : 0}%"></i></div>
      ${working ? '<small>אפשר לעבור בין מסכים. רק לא לסגור את האפליקציה.</small>' : ''}
      ${up.bad.length ? `<small class="upq__bad">${upText(up.bad.length)} לא ${up.bad.length === 1 ? 'עלה' : 'עלו'}. ${h0.esc(why.join(' '))}</small>` : ''}
      ${working ? '' : `<div class="btn-row">${up.bad.some(b => !b.final) ? '<button class="btn btn--primary btn--sm" data-up-retry>לנסות שוב</button>' : ''}${location.hash.startsWith('#/x/album') ? '' : '<a class="btn btn--ghost btn--sm" href="#/x/album" data-up-close>לתיעוד מהטיול</a>'}</div>`}`;
  }
  async function upOne(f) {
    const big = f.size > MAX_MB * 1048576 && !/^image\//.test(f.type);
    if (big) { up.bad.push({ f, final: true, why: `סרטון יכול להיות עד ${MAX_MB}MB. כדאי לקצר אותו בגלריה ולנסות שוב.` }); return; }
    let url = '';
    for (let n = 0; ; n++) {
      try {
        if (!url) url = await h0.upload(f, 'media');
        const d = new Date(f.lastModified || Date.now());
        await h0.save('memories', { media: url, caption: '', by: h0.me() || '', day: isoDay(d), at: d.toISOString() });
        up.done++; return;
      } catch (err) {
        const msg = (err && err.message) || '';
        if (/לקרוא|MB/.test(msg)) { up.bad.push({ f, final: true, why: msg.includes('לקרוא') ? 'יש קובץ שהטלפון לא מצליח לקרוא.' : msg }); return; }
        if (n >= 4) { up.bad.push({ f, why: 'החיבור נפל.' }); return; }
        if (navigator.onLine === false) { upPaint(); await new Promise(r => { const t = setTimeout(r, 120e3); window.addEventListener('online', () => { clearTimeout(t); r(); }, { once: true }); }); }
        else await new Promise(r => setTimeout(r, 1500 * (n + 1)));
      }
    }
  }
  async function upRun() {
    while (up.wait.length) { const f = up.wait.shift(); up.busy++; upPaint(); await upOne(f); up.busy--; upPaint(); }
    if (up.busy || !window.tripUploading) return;
    window.tripUploading = false;
    if (up.lock) { up.lock.release().catch(() => {}); up.lock = null; }
    if (/^#\/(x\/album|t\/memories)?$/.test(location.hash || '#/')) h0.render();
    if (!up.bad.length) setTimeout(() => { if (!window.tripUploading && up.el && !up.bad.length) { up.el.remove(); up.el = null; } }, 5000);
  }
  function upAdd(files) {
    if (!up.busy && !up.wait.length) { up.done = 0; up.total = 0; up.bad = []; }
    up.wait.push(...files); up.total += files.length;
    const first = !window.tripUploading;
    window.tripUploading = true;
    if (first && navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (window.tripUploading) up.lock = l; else l.release(); }).catch(() => {});
    upPaint();
    for (let k = up.busy; k < 2; k++) upRun();
  }
  window.addEventListener('beforeunload', e => { if (window.tripUploading) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('online', () => { if (window.tripUploading) upPaint(); });
  document.addEventListener('click', e => {
    if (e.target.closest('[data-up-retry]')) { const again = up.bad.filter(b => !b.final).map(b => b.f); upAdd(again); }
    else if (e.target.closest('[data-up-close]') && !window.tripUploading && up.el) { up.el.remove(); up.el = null; }
  });
  // הטופס של תמונה אחת הוחלף בהעלאה של כמה שרוצים. כיתוב מוסיפים בלחיצה על התמונה
  const upNew = () => { if (location.hash.startsWith('#/t/memories/new')) location.replace('#/x/album'); };
  window.addEventListener('hashchange', upNew); upNew();

  // ---------- אלבום ----------
  // תמונות קטנות: האייפון קורס כשמציגים עשרות תמונות מלאות וסרטונים בבת אחת.
  // את הקטנות מכין דף האורחים (guest-pub.js) באותה תיקייה, ואם עוד אין, מציגים את המלאה
  const TLS = 'ski-thumb-base';
  let THB = (() => { try { return localStorage.getItem(TLS) || ''; } catch { return ''; } })();
  (async () => {
    try {
      const sec = h0.secret, C = window.APP_CONFIG; if (!sec || !C || !crypto.subtle) return;
      const sha = async x => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(x)))].map(b => b.toString(16).padStart(2, '0')).join('');
      const own = `${C.supabaseUrl}/storage/v1/object/public/ski-trip/${(await sha(sec)).slice(0, 32)}/`;
      const v = own + '|' + own + 'g-' + (await sha(sec + '|guest|1')).slice(0, 20) + '/t-';
      if (v !== THB) { THB = v; try { localStorage.setItem(TLS, v); } catch { /* ריק */ } if (/^#\/(x\/album|t\/memories)?$/.test(location.hash || '#/')) h0.render(); }
    } catch { /* בלי תמונות קטנות */ }
  })();
  const thumbOf = url => {
    const [own, pre] = THB.split('|'), u = String(url || '');
    if (!pre || !u.startsWith(own)) return '';
    return pre + u.slice(own.length).split('?')[0].replace(/\.\w+$/, '') + '.jpg';
  };
  const FALL = `onerror="this.onerror=null;this.src=this.dataset.full"`;
  function tile(h, m) {
    if (!m.media) return `<span class="tile__empty">${h.icon('camera')}</span>`;
    const t = thumbOf(m.media);
    if (h.isVideo(m.media)) return `${t ? `<img src="${h.esc(t)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ''}<span class="tile__play">▶</span>`;
    return t ? `<img src="${h.esc(t)}" data-full="${h.esc(m.media)}" ${FALL} alt="${h.esc(m.caption || '')}" loading="lazy" decoding="async">` : `<img src="${h.esc(m.media)}" alt="${h.esc(m.caption || '')}" loading="lazy" decoding="async">`;
  }
  // ---------- האלבום של הטיול ----------
  // רק תמונות וסרטונים מהטיול: קבלות שצורפו להוצאות לא נכנסות לאלבום
  function tripMedia(h) {
    const receipts = new Set((h.rows.expenses || []).map(e => e.receipt).filter(Boolean));
    return (h.rows.memories || []).filter(m => m.media && !receipts.has(m.media));
  }
  const dayKey = m => m.day ? String(m.day).slice(0, 10) : isoDay(m.created_at);
  const byTime = (a, b) => (dayKey(a).localeCompare(dayKey(b))) || (new Date(a.at || a.created_at) - new Date(b.at || b.created_at));
  const DAY_NAMES = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
  function chapters(h) {
    const from = parseDay(h.trip.from);
    const st = tripState(h.trip);
    const media = tripMedia(h).sort(byTime);
    const groups = new Map();
    const push = (key, title, sub, m) => { if (!groups.has(key)) groups.set(key, { key, title, sub, items: [] }); if (m) groups.get(key).items.push(m); };
    const before = media.filter(m => parseDay(dayKey(m)) < from);
    if (before.length) for (const m of before) push('before', 'לפני הטיול', 'ההכנות', m);
    for (let n = 1; n <= st.total; n++) {
      const d = new Date(from.getTime() + (n - 1) * DAY);
      const k = isoDay(d);
      const sub = n === 1 ? 'טסים, נוחתים ועולים להר' : n === st.total ? 'יום אחרון וטיסה הביתה' : 'יום על המסלולים';
      push(k, `יום ${n} · ${DAY_NAMES[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}`, sub, null);
      for (const m of media.filter(x => dayKey(x) === k)) groups.get(k).items.push(m);
    }
    const after = media.filter(m => parseDay(dayKey(m)) > new Date(from.getTime() + (st.total - 1) * DAY));
    for (const m of after) push('after', 'אחרי הטיול', 'הזיכרונות ממשיכים', m);
    return { list: [...groups.values()], media, st };
  }
  L.view('album', (params, h) => {
    const { list, media, st } = chapters(h);
    const vids = media.filter(m => h.isVideo(m.media)).length;
    const days = list.filter(c => c.key.length === 10 && c.items.length).length;
    const counts = h.people.map(p => [p, media.filter(m => m.by === p).length]);
    const cover = media.find(m => !h.isVideo(m.media));
    // הסרט של כל הטיול מוצג ראשון, בגדול, מעל הכל
    const film = media.find(m => m.id === 'recap-trip');
    const today = isoDay(new Date());
    const chapterHtml = c => {
      const future = c.key.length === 10 && c.key > today;
      if (!c.items.length) return `<section class="chap chap--empty"><div class="chap__head"><h2>${h.esc(c.title)}</h2><small>${h.esc(c.sub)}</small></div><p class="muted">${future ? 'הדף הזה מחכה לכם.' : 'עוד אין תמונות מהיום הזה. לא מאוחר להעלות.'}</p></section>`;
      return `<section class="chap"><div class="chap__head"><h2>${h.esc(c.title)}</h2><small>${h.esc(c.sub)} · ${c.items.length}</small></div>
        <div class="album album--chap">${c.items.map((m, i) => `<a class="tile ${i === 0 ? 'tile--big' : ''}" href="#/t/memories/${h.esc(m.id)}">${tile(h, m)}${m.caption && i === 0 ? `<span class="tile__tag">${h.esc(m.caption)}</span>` : ''}</a>`).join('')}</div></section>`;
    };
    return `${h.top('האלבום שלנו', 'טונלה 2026')}
      <section class="album-hero" ${cover ? `style="--cover:url('${h.esc(thumbOf(cover.media) || cover.media)}')"` : ''}>
        <div class="album-hero__in">
          <small>${h.esc(h.trip.place)} · <span class="ltr">${parseDay(h.trip.from).getDate()}–${parseDay(h.trip.to).getDate()}.${parseDay(h.trip.to).getMonth() + 1}.${parseDay(h.trip.to).getFullYear()}</span></small>
          <h2>טונלה 2026</h2>
          <p>${h.esc(h.people.join(', ').replace(/, ([^,]*)$/, ' ו$1'))}</p>
          <div class="album-hero__stats"><span><b>${media.length - vids}</b> תמונות</span><span><b>${vids}</b> סרטונים</span><span><b>${days}</b>/${st.total} ימים מתועדים</span></div>
          ${media.length ? `<button class="btn btn--primary" data-show="0">▶ סרט הטיול</button>` : ''}
        </div>
      </section>
      ${film ? `<a class="tile album-film" href="#/t/memories/${h.esc(film.id)}" style="aspect-ratio:4/5;margin:14px 0 6px;border-radius:20px;box-shadow:0 10px 30px rgb(0 0 0 / .18)">${thumbOf(film.media) ? `<img src="${h.esc(thumbOf(film.media))}" alt="" decoding="async" onerror="this.remove()">` : ''}<span class="tile__play" style="inset:50% auto auto 50%;transform:translate(-50%,-50%);width:74px;height:74px;font-size:28px;background:rgb(255 90 31 / .92)">▶</span><span class="tile__tag" style="font-size:16px;padding:8px 14px;inset:auto 12px 12px 12px;text-align:center">${h.esc(film.caption || 'הסרט של כל הטיול')}</span></a>` : ''}
      <label class="upload-many card">${h.icon('image')}<span><b>העלאת תמונות וסרטונים</b><small>בוחרים מהגלריה כמה שרוצים בבת אחת. הם מסתדרים לבד לפי יום הצילום. סרטון: עד 50MB.</small></span><input type="file" accept="image/*,video/*" multiple data-many hidden></label>
      <div class="pick-row pick-row--big"><label class="btn btn--ghost">${h.icon('camera')}צילום תמונה<input type="file" accept="image/*" capture="environment" data-many hidden></label><label class="btn btn--ghost">${h.icon('video')}צילום סרטון<input type="file" accept="video/*" capture="environment" data-many hidden></label></div>
      <section class="card guest-card"><b>קישור לאורחים</b><p>המשפחה והחברים רואים רק את התמונות והסרטונים מכאן, בלי אפשרות להוריד. כל אורח נכנס רק אחרי שאחד מכם אישר אותו.</p><div class="btn-row"><button class="btn btn--primary" data-guest="share">${h.icon('plus')}שליחה לקבוצה</button><button class="btn btn--ghost" data-guest="copy">העתקה</button><button class="btn btn--ghost" data-guest="open">הצצה</button><a class="btn btn--ghost" href="#/x/guests">${h.icon('users')}${waitCount() ? `ממתינים לאישור · ${waitCount()}` : `אורחים${guestCount() ? ` · ${guestCount()}` : ''}`}</a><a class="btn btn--ghost" href="#/x/gnotes">${h.icon('chat')}הערות האורחים${gnotesCount() ? ` · ${gnotesCount()}` : ''}</a></div></section>
      ${media.length ? `<p class="album-who">${counts.map(([p, n]) => `<span><b>${h.esc(p)}</b> ${n}</span>`).join('')}</p>` : ''}
      ${list.map(chapterHtml).join('')}
      <p class="muted album-note">רק תמונות וסרטונים מהטיול. קבלות וחשבוניות מצרפים להוצאה, לא לכאן.</p>`;
  });

  // ---------- מוזיקה לסרט הטיול: לחן מקורי שנבנה בדפדפן (בלי זכויות יוצרים) ----------
  function tripMusic() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    const master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.connect(master);
    const verb = ctx.createConvolver();
    { const len = ctx.sampleRate * 2.2, b = ctx.createBuffer(2, len, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); } verb.buffer = b; }
    const wet = ctx.createGain(); wet.gain.value = 0.22; verb.connect(wet); wet.connect(comp);
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const BPM = 116, B = 60 / BPM, S = B / 4;
    const f = m => 440 * Math.pow(2, (m - 69) / 12);
    // A  E  F#m D  (שמח ואנרגטי)
    const CH = [[57, 61, 64, 69], [52, 56, 59, 64], [54, 57, 61, 66], [50, 54, 57, 62]];
    const BASS = [45, 40, 42, 38];
    const MEL = [[76, 0, 73, 0, 71, 73, 0, 76], [76, 0, 75, 71, 0, 68, 71, 0], [73, 0, 76, 0, 78, 76, 73, 0], [74, 0, 73, 71, 69, 0, 71, 0]];
    function tone(type, freq, t, dur, vol, { cut = 4000, a = 0.005, send = 0.3, detune = 0 } = {}) {
      const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = type; o.frequency.value = freq; o.detune.value = detune; lp.type = 'lowpass'; lp.frequency.value = cut;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(lp); lp.connect(g); g.connect(comp);
      if (send) { const sg = ctx.createGain(); sg.gain.value = send; g.connect(sg); sg.connect(verb); }
      o.start(t); o.stop(t + dur + 0.05);
    }
    function kick(t) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35); o.connect(g); g.connect(comp); o.start(t); o.stop(t + 0.4); }
    function hiss(t, dur, vol, hp, bp) { const n = ctx.createBufferSource(), g = ctx.createGain(), fl = ctx.createBiquadFilter(); n.buffer = noise; fl.type = bp ? 'bandpass' : 'highpass'; fl.frequency.value = hp; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); n.connect(fl); fl.connect(g); g.connect(comp); if (bp) { const sg = ctx.createGain(); sg.gain.value = 0.25; g.connect(sg); sg.connect(verb); } n.start(t); n.stop(t + dur + 0.02); }
    let step = 0, next = ctx.currentTime + 0.1, timer = null;
    function schedule() {
      while (next < ctx.currentTime + 0.25) {
        const bar = Math.floor(step / 16), s16 = step % 16, c = bar % 4, sect = Math.floor(bar / 8) % 2, t = next;
        if (s16 === 0) for (const m of CH[c]) tone('sawtooth', f(m), t, B * 4.1, 0.035, { cut: 1400, a: 0.25, send: 0.5, detune: (Math.random() - 0.5) * 10 });
        if (s16 % 2 === 0) tone('triangle', f(BASS[c] + (s16 % 8 === 6 ? 12 : 0)), t, S * 1.8, 0.32, { cut: 900, send: 0 });
        if (bar >= 2) { const arp = CH[c][[0, 1, 2, 3, 2, 1, 2, 3][s16 % 8]] + 12; tone('triangle', f(arp), t, S * 1.5, 0.06, { cut: 5000, send: 0.35 }); }
        if (bar >= 4) { if (s16 % 4 === 0) kick(t); if (s16 % 8 === 4) hiss(t, 0.18, 0.35, 1600, true); if (s16 % 2 === 1) hiss(t, 0.05, 0.12, 8000); }
        if (sect === 1 && s16 % 2 === 0) { const m = MEL[c][s16 / 2]; if (m) tone('square', f(m), t, S * 3, 0.045, { cut: 3200, send: 0.45 }); }
        step++; next += S;
      }
    }
    return {
      start() { ctx.resume(); master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setValueAtTime(0, ctx.currentTime); master.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 2); next = ctx.currentTime + 0.1; timer = setInterval(schedule, 60); schedule(); },
      level(v) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(v, ctx.currentTime, 0.25); },
      stop() { master.gain.setTargetAtTime(0, ctx.currentTime, 0.4); setTimeout(() => { clearInterval(timer); ctx.close(); }, 1500); }
    };
  }

  // ---------- סרט הטיול: מצגת על כל המסך ----------
  let show = null;
  function slides(h) {
    const { list } = chapters(h);
    const out = [];
    for (const c of list) { if (!c.items.length) continue; out.push({ card: true, title: c.title, sub: c.sub }); for (const m of c.items) out.push({ m }); }
    out.push({ card: true, title: 'טונלה 2026', sub: 'אבי, ברוך ובני. עד הטיול הבא.' });
    return out;
  }
  function openShow(start) {
    const items = slides(h0);
    if (!items.length) return;
    const el = document.createElement('div');
    el.className = 'show';
    el.innerHTML = `<div class="show__bars">${items.map(() => '<i><b></b></i>').join('')}</div><div class="show__stage"></div><button class="show__x" aria-label="סגירה">×</button><button class="show__snd" aria-label="קול">🔊</button>`;
    document.body.append(el);
    document.body.style.overflow = 'hidden';
    show = { el, items, i: Math.max(0, start || 0), timer: null, muted: false, paused: false, music: tripMusic() };
    if (show.music) show.music.start();
    el.addEventListener('click', e => {
      if (e.target.closest('.show__x')) return closeShow();
      if (e.target.closest('.show__seek')) return;
      if (e.target.closest('.show__snd')) { show.muted = !show.muted; e.target.textContent = show.muted ? '🔇' : '🔊'; const v = el.querySelector('video'); if (v) v.muted = show.muted; mix(); return; }
      const x = e.clientX / window.innerWidth;
      go(x > 0.5 ? -1 : 1); // מימין לשמאל: לחיצה בצד שמאל מתקדמת
    });
    document.addEventListener('keydown', keys);
    render(0);
  }
  function keys(e) { if (!show) return; if (e.key === 'Escape') closeShow(); if (e.key === 'ArrowLeft') go(1); if (e.key === 'ArrowRight') go(-1); }
  function mix() { if (!show || !show.music) return; const v = show.el.querySelector('video'); show.music.level(show.muted ? 0 : v ? 0.12 : 0.55); }
  function freeVid(v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* ריק */ } }
  function closeShow() { if (!show) return; if (show.music) show.music.stop(); clearTimeout(show.timer); show.el.querySelectorAll('video').forEach(freeVid); show.el.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', keys); show = null; }
  function go(d) { if (!show) return; const n = show.i + d; if (n >= show.items.length) return closeShow(); show.i = Math.max(0, n); render(); }
  function render() {
    const s = show; clearTimeout(s.timer);
    const it = s.items[s.i];
    s.el.querySelectorAll('.show__bars i').forEach((b, k) => { b.className = k < s.i ? 'done' : k === s.i ? 'on' : ''; const f = b.firstChild; f.style.transitionDuration = '0ms'; f.style.width = k < s.i ? '100%' : '0'; });
    const stage = s.el.querySelector('.show__stage');
    stage.querySelectorAll('video').forEach(freeVid);
    const h = h0;
    if (it.card) stage.innerHTML = `<div class="show__card"><small>${h.esc(it.sub)}</small><h2>${h.esc(it.title)}</h2></div>`;
    else {
      const m = it.m;
      const meta = `<div class="show__meta">${m.caption ? `<b>${h.esc(m.caption)}</b>` : ''}<small>${h.esc(m.by ? 'צילם ' + m.by : '')}</small></div>`;
      stage.innerHTML = h.isVideo(m.media) ? `<video src="${h.esc(m.media)}" playsinline autoplay ${s.muted ? 'muted' : ''}></video>${meta}<div class="show__seek"><button data-pp aria-label="עצירה">❚❚</button><span data-ct>0:00</span><input type="range" min="0" max="1000" value="0" aria-label="מיקום בסרטון"><span data-dt></span></div>` : `<img src="${h.esc(m.media)}" alt="">${meta}`;
    }
    mix();
    const dur = it.card ? 2600 : 4500;
    const bar = s.el.querySelector('.show__bars i.on b');
    const v = stage.querySelector('video');
    if (v) {
      // פס זמן: גוררים לאמצע הסרטון, ועוצרים או ממשיכים
      const rg = stage.querySelector('.show__seek input'), pp = stage.querySelector('[data-pp]'), fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
      let drag = false;
      const sync = () => { const d = v.duration || 0; if (!d) return; if (!drag) rg.value = Math.round(v.currentTime / d * 1000); stage.querySelector('[data-ct]').textContent = fmt(v.currentTime); if (bar) bar.style.width = (v.currentTime / d * 100) + '%'; };
      v.addEventListener('loadedmetadata', () => { stage.querySelector('[data-dt]').textContent = fmt(v.duration || 0); if (bar) bar.style.transitionDuration = '0ms'; });
      v.addEventListener('timeupdate', sync);
      rg.addEventListener('input', () => { drag = true; if (v.duration) { v.currentTime = rg.value / 1000 * v.duration; sync(); } });
      rg.addEventListener('change', () => { drag = false; });
      pp.addEventListener('click', () => { if (v.paused) { v.play().catch(() => {}); pp.textContent = '❚❚'; pp.setAttribute('aria-label', 'עצירה'); } else { v.pause(); pp.textContent = '▶'; pp.setAttribute('aria-label', 'המשך'); } });
      v.addEventListener('ended', () => go(1));
      v.addEventListener('error', () => { s.timer = setTimeout(() => go(1), 1500); });
    } else {
      if (bar) { bar.style.transitionDuration = dur + 'ms'; requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = '100%'; })); }
      s.timer = setTimeout(() => go(1), dur);
    }
  }
  // ---------- צפייה בתמונות: מסך מלא, גוללים הצידה בין התמונות בלי לצאת ולהיכנס ----------
  let gv = null;
  const SVGX = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function gvSlide(i) {
    const m = gv.items[i], s = gv.el.querySelector(`[data-gv="${i}"]`);
    if (!s || s.dataset.on) return; s.dataset.on = 1;
    const t = thumbOf(m.media);
    s.innerHTML = h0.isVideo(m.media) ? `<video src="${h0.esc(m.media)}#t=0.1" ${t ? `poster="${h0.esc(t)}"` : ''} controls playsinline preload="${i === gv.i ? 'metadata' : 'none'}"></video>` : `<img src="${h0.esc(t || m.media)}" data-full="${h0.esc(m.media)}" ${FALL} alt="${h0.esc(m.caption || '')}" draggable="false">`;
    // באייפון תמונה שעוד יורדת מוצגת חתוכה. לכן קודם הקטנה והשלמה, והמלאה מחליפה אותה רק כשהיא מוכנה כולה
    if (t && !h0.isVideo(m.media)) {
      const big = new Image();
      new Promise((ok, no) => { big.onload = ok; big.onerror = no; big.src = m.media; }).then(() => {
        const im = s.dataset.on && s.querySelector('img'); if (im && im.dataset.full === m.media) im.src = m.media;
      }).catch(() => { /* נשארת הקטנה */ });
    }
  }
  // תמונות וסרטונים רחוקים יוצאים מהזיכרון, אחרת אחרי עשרות החלקות האייפון מפסיק להציג
  function gvFree(i) {
    gv.el.querySelectorAll('.gv__s[data-on]').forEach(s => { if (Math.abs(+s.dataset.gv - i) > 2) { s.querySelectorAll('video').forEach(freeVid); s.innerHTML = ''; delete s.dataset.on; } });
  }

  // שמירת תמונה או סרטון לטלפון. באייפון ובאנדרואיד נפתח חלון השיתוף, ושם בוחרים "שמירת תמונה" או "שמירת סרטון".
  // את התמונה מכינים מראש כשהיא נפתחת, כי הטלפון מאפשר לפתוח את חלון השיתוף רק מיד אחרי הלחיצה.
  const saveCache = new Map();
  const saveFile = (url, name, vid) => {
    if (!saveCache.has(url)) {
      if (saveCache.size > 6) saveCache.delete(saveCache.keys().next().value);
      saveCache.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(); return r.blob(); }).then(b => new File([b], name, { type: b.type || (vid ? 'video/mp4' : 'image/jpeg') })).catch(e => { saveCache.delete(url); throw e; }));
    }
    return saveCache.get(url);
  };
  async function saveMedia(btn, url, name, vid) {
    const label = t => { const s = btn.querySelector('span'); if (s) s.textContent = t; };
    const p = saveFile(url, name, vid);
    const file = await Promise.race([p, new Promise(r => setTimeout(() => r(null), 80))]).catch(() => null);
    if (!file) { btn.disabled = true; label('מכין…'); try { await p; label('לשמור עכשיו'); } catch { label('לא הצליח'); } btn.disabled = false; return; }
    // אייפון: חלון השיתוף, ושם "שמירת תמונה" או "שמירת סרטון" שומר ישר לגלריה. אנדרואיד: הורדה, שמופיעה בגלריה
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); label('נשמר'); } catch { label('שמירה'); } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 15000); label('נשמר');
  }
  function gvAt(i) {
    if (!gv) return; i = Math.max(0, Math.min(gv.items.length - 1, i));
    const was = gv.i; gv.i = i; const m = gv.items[i];
    gvFree(i);
    for (let k = i - 2; k <= i + 2; k++) if (k >= 0 && k < gv.items.length) gvSlide(k);
    if (was !== i) gv.el.querySelectorAll('video').forEach(v => { if (v.closest('[data-gv]').dataset.gv != i) v.pause(); });
    gv.el.querySelector('.gv__n').textContent = `${i + 1} / ${gv.items.length}`;
    gv.el.querySelector('.gv__cap').innerHTML = `${m.caption ? `<b>${h0.esc(m.caption)}</b>` : ''}<small>${h0.esc([m.by ? 'צילם ' + m.by : '', h0.relDay(m.at || m.created_at)].filter(Boolean).join(' · '))}</small>`;
    gv.el.querySelector('[data-gv-info]').href = `#/t/memories/${encodeURIComponent(m.id)}`;
    const sb = gv.el.querySelector('[data-gv-save] span'); if (sb) sb.textContent = 'שמירה';
    if (!h0.isVideo(m.media)) saveFile(m.media, String(m.media).split('/').pop().split('?')[0], false).catch(() => {});
    gv.el.querySelector('[data-gv-prev]').disabled = !i; gv.el.querySelector('[data-gv-next]').disabled = i === gv.items.length - 1;
  }
  const gvGo = i => { const s = gv && gv.el.querySelector(`[data-gv="${Math.max(0, Math.min(gv.items.length - 1, i))}"]`); if (s) s.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); };
  function gvOpen(items, start) {
    gvClose(true);
    const el = document.createElement('div');
    el.className = 'gv'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'צפייה בתמונות');
    el.innerHTML = `<header class="gv__top"><button class="gv__b" data-gv-x aria-label="סגירה">${SVGX}</button><span class="gv__n ltr"></span><span class="gv__acts"><button class="gv__b gv__b--t" data-gv-save aria-label="שמירה לטלפון">${h0.icon('download')}<span>שמירה</span></button><a class="gv__b gv__b--t" data-gv-info>פרטים</a></span></header>
      <div class="gv__track" dir="rtl">${items.map((m, i) => `<div class="gv__s" data-gv="${i}"></div>`).join('')}</div>
      <footer class="gv__bot"><button class="gv__b" data-gv-prev aria-label="הקודמת"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button><div class="gv__cap"></div><button class="gv__b" data-gv-next aria-label="הבאה"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button></footer>`;
    document.body.append(el); document.body.style.overflow = 'hidden';
    gv = { el, items, i: -1 };
    const track = el.querySelector('.gv__track');
    const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting && e.intersectionRatio > .6) gvAt(+e.target.dataset.gv); }, { root: track, threshold: [.6] });
    track.querySelectorAll('.gv__s').forEach(s => io.observe(s)); gv.io = io;
    gvAt(start);
    track.querySelector(`[data-gv="${start}"]`).scrollIntoView({ inline: 'center', block: 'nearest' });
    history.pushState({ gv: 1 }, '');
    el.addEventListener('click', e => {
      if (e.target.closest('[data-gv-x]')) history.back();
      else if (e.target.closest('[data-gv-prev]')) gvGo(gv.i - 1);
      else if (e.target.closest('[data-gv-next]')) gvGo(gv.i + 1);
      else if (e.target.closest('[data-gv-info]')) gvClose(true);
      else if (e.target.closest('[data-gv-save]')) { const m = gv.items[gv.i]; saveMedia(e.target.closest('[data-gv-save]'), m.media, String(m.media).split('/').pop().split('?')[0], h0.isVideo(m.media)); }
    });
    el.querySelector('[data-gv-x]').focus();
  }
  function gvClose(silent) {
    if (!gv) return; gv.io.disconnect(); gv.el.querySelectorAll('video').forEach(freeVid); gv.el.remove(); gv = null; document.body.style.overflow = '';
    if (!silent && history.state && history.state.gv) history.back();
  }
  window.addEventListener('popstate', () => { if (gv) gvClose(true); });
  document.addEventListener('keydown', e => { if (!gv) return; if (e.key === 'Escape') history.back(); if (e.key === 'ArrowLeft') gvGo(gv.i + 1); if (e.key === 'ArrowRight') gvGo(gv.i - 1); });
  document.addEventListener('click', e => {
    const a = e.target.closest('.album--chap a.tile'); if (!a || e.metaKey || e.ctrlKey) return;
    const id = decodeURIComponent((a.getAttribute('href') || '').split('/').pop()), items = chapters(h0).list.flatMap(c => c.items).filter(m => m.media), i = items.findIndex(m => String(m.id) === id);
    if (i < 0) return; e.preventDefault(); gvOpen(items, i);
  });

  window.addEventListener('hashchange', () => gvClose(true));
  document.addEventListener('click', e => { const b = e.target.closest('[data-show]'); if (b) { e.preventDefault(); openShow(Number(b.dataset.show) || 0); } });
  window.addEventListener('hashchange', closeShow);


  // ---------- קבוצה: הודעות לשלושתכם ----------
  const SEEN = 'ski-chat-seen';
  let draft = '';
  let emojiOpen = false;
  let reactFor = '';
  const EMOJI = ['😂','🤣','😍','😎','🥶','😅','😴','🤦‍♂️','🤙','👍','👌','👏','🙏','💪','🔥','❤️','🎉','🥳','⛷️','🏂','🎿','❄️','🏔️','☃️','🌨️','☀️','🚡','🚗','✈️','🏨','🍕','🍝','🧀','🥐','☕','🍺','🍷','🍫','💶','💸','📸','🎥','⏰','📍','✅','❌','😮','😢'];
  const QUICK = ['👍','😂','❤️','🔥','😮','🙏'];
  let lastCount = -1;
  const seenAt = () => { try { return Number(localStorage.getItem(SEEN)) || 0; } catch { return 0; } };
  const markSeen = () => { try { localStorage.setItem(SEEN, String(Date.now())); } catch { /* ריק */ } };
  const timeOf = d => { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }); };
  const dayTitle = d => { const k = isoDay(d); const t = isoDay(new Date()); const y = isoDay(new Date(Date.now() - DAY)); return k === t ? 'היום' : k === y ? 'אתמול' : shortDate(k); };
  const linkify = (h, t) => h.esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener" class="inline-link">$1</a>').replace(/\n/g, '<br>');
  // ---------- וואטסאפ: שליחה ידנית של הודעה, ופתיחת הקבוצה (הקישור שמור בענן, לא בקוד) ----------
  const WA_SVG = '<svg class="wa-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 20.8l1.3-4.6a8.8 8.8 0 1 1 3.4 3.3z"/><path d="M9 8.2c-.9 2.900 3.700 7.500 6.600 6.700l.5-1.900-2.100-1-1 .9c-1-.5-1.700-1.200-2.100-2.100l.9-1-1-2z"/></svg>';
  const waText = m => { const t = [m.text || '', m.photo && !m.text ? 'תמונה חדשה באפליקציה של הטיול' : ''].filter(Boolean).join('\n'); return m.by && m.by !== h0.me() ? `*${m.by}:* ${t}` : t; };
  const waLink = m => 'https://wa.me/?text=' + encodeURIComponent(waText(m));
  const waGroup = h => { const u = String(h.settings.waGroup || ''); return /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+$/.test(u) ? u : ''; };
  // תמונה: נפתח חלון השיתוף של הטלפון עם התמונה עצמה, ואם אין כזה, נשלח רק הטקסט
  document.addEventListener('click', async e => {
    const a = e.target.closest('[data-wa-photo]');
    if (!a) return;
    const m = (h0.rows.chat || []).find(x => x.id === a.dataset.waPhoto);
    if (!m || !navigator.canShare) return;
    e.preventDefault();
    try {
      const b = await (await fetch(m.photo)).blob();
      const data = { files: [new File([b], 'tonale.jpg', { type: b.type || 'image/jpeg' })], ...(m.text ? { text: waText(m) } : {}) };
      if (!navigator.canShare(data)) throw new Error('no share');
      await navigator.share(data);
    } catch (err) { if (err.name !== 'AbortError') location.href = waLink(m); }
  });
  // מי נכנס לדף האורחים וכמה פעמים
  function lsArr(k) { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : []; } catch { return []; } }
  function guestRows(list) {
    const by = new Map();
    for (const v of list) {
      if (!v.vid) continue;
      const g = by.get(v.vid) || { name: '', dev: v.dev, n: 0, first: '', last: '', times: [] };
      if (v.name) g.name = v.name;
      if (v.kind === 'visit') { g.n++; g.times.push(v.at); if (!g.first || v.at < g.first) g.first = v.at; if (v.at > g.last) g.last = v.at; }
      by.set(v.vid, g);
    }
    return [...by.values()].filter(g => g.n).sort((a, b) => b.last.localeCompare(a.last));
  };
  function guestCount() { try { return guestRows(JSON.parse(localStorage.getItem('ski-visits')) || []).length; } catch { return 0; } }
  // בקשות כניסה: הבקשה האחרונה של כל מכשיר, והתשובה האחרונה עליו
  function reqState() {
    const ans = new Map(); for (const a of lsArr('ski-gans')) ans.set(a.vid, a);
    const last = new Map(); for (const r of lsArr('ski-greq')) if (r.vid) last.set(r.vid, r);
    const rows = [...last.values()].map(r => ({ ...r, a: ans.get(r.vid) || null })).sort((a, b) => b.at.localeCompare(a.at));
    return { wait: rows.filter(r => !r.a), yes: rows.filter(r => r.a && r.a.ok), no: rows.filter(r => r.a && !r.a.ok) };
  }
  function waitCount() { return reqState().wait.length; }
  const reqBusy = new Set();
  const when = (h, iso) => `${h.relDay(iso)} ב-${new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`;
  let guestOpen = '', guestErr = false;
  function reqBody(h) {
    const { wait, yes, no } = reqState(), who = r => `<span class="item__av">${r.name ? h.esc([...r.name][0]) : h.icon('users')}</span><span class="item__main"><b>${h.esc(r.name || 'בלי שם')}</b><small>${h.esc(r.dev || 'מכשיר')} · ביקש ${h.esc(when(h, r.at))}</small></span>`;
    return `<section class="card req-card"><b>${wait.length ? `ממתינים לאישור · ${wait.length}` : 'בקשות כניסה'}</b>
      ${wait.length ? `<div class="list">${wait.map(r => `<div class="item req-row">${who(r)}<span class="req-btns">${reqBusy.has(r.vid) ? '<small class="muted">שומר…</small>' : `<button class="btn btn--primary btn--sm" data-gans="1" data-vid="${h.esc(r.vid)}">אישור</button><button class="btn btn--ghost btn--sm" data-gans="0" data-vid="${h.esc(r.vid)}">לא</button>`}</span></div>`).join('')}</div>` : '<p class="muted">אין בקשות חדשות. כשמישהו יבקש להיכנס, תקבלו התראה.</p>'}
      ${yes.length ? `<p class="muted req-sum">אושרו: ${yes.map(r => h.esc(r.name || 'בלי שם')).join(', ')}</p>` : ''}
      ${no.length ? `<details class="req-no"><summary class="muted">לא אושרו · ${no.length}</summary>${no.map(r => `<div class="item req-row">${who(r)}<span class="req-btns"><button class="btn btn--ghost btn--sm" data-gans="1" data-vid="${h.esc(r.vid)}">לאשר בכל זאת</button></span></div>`).join('')}</details>` : ''}</section>`;
  }
  function guestBody(h) {
    return reqBody(h) + visitBody(h);
  }
  function visitBody(h) {
    const list = lsArr('ski-visits'), rows = guestRows(list), total = rows.reduce((s, g) => s + g.n, 0);
    const today = rows.reduce((s, g) => s + g.times.filter(t => h.dayDiff(new Date(t)) === 0).length, 0);
    if (!rows.length) return `<div class="empty card"><b>עוד אף אחד לא נכנס</b><p class="muted">${guestErr ? 'אין חיבור כרגע. ננסה שוב בעוד רגע.' : 'ברגע שמישהו יפתח את הקישור לאורחים, הוא יופיע כאן.'}</p></div>`;
    return `<div class="kpis"><div class="kpi"><b>${rows.length}</b><span>אורחים נכנסו</span></div><div class="kpi"><b>${total}</b><span>כניסות בסך הכל</span></div><div class="kpi"><b>${today}</b><span>כניסות היום</span></div></div>
      <div class="list">${rows.map(g => { const open = guestOpen === g.first;
        return `<button class="item guest-row" data-gopen="${h.esc(g.first)}" aria-expanded="${open}"><span class="item__av">${g.name ? h.esc([...g.name][0]) : h.icon('users')}</span><span class="item__main"><b>${g.name ? h.esc(g.name) : `אורח בלי שם · ${h.esc(g.dev || 'מכשיר')}`}</b><small>נכנס לאחרונה ${h.esc(when(h, g.last))}</small></span><span class="item__end"><b class="guest-n">${g.n}</b><small>${g.n === 1 ? 'כניסה' : 'כניסות'}</small></span></button>
          ${open ? `<div class="guest-times card">${g.times.slice().sort().reverse().map(t => `<span>${h.esc(when(h, t))}</span>`).join('')}</div>` : ''}`; }).join('')}</div>`;
  }
  const guestPaint = () => { const el = document.querySelector('[data-guests]'); if (el) el.innerHTML = guestBody(h0); };
  async function guestLoad() {
    if (!window.tripGuest) { setTimeout(guestLoad, 500); return; }
    try { await Promise.all([window.tripGuest.visits(), window.tripGuest.requests()]); guestErr = false; } catch { guestErr = true; }
    guestPaint();
  }
  L.view('guests', (params, h) => { setTimeout(guestLoad, 0);
    return `${h.top('אורחים', 'מי ביקש להיכנס ומי נכנס', '#/x/album')}
      <div data-guests>${guestBody(h)}</div>
      <p class="muted album-note">כל כניסה נספרת פעם אחת בחצי שעה, גם אם מרעננים. אורח שלא כתב שם מופיע לפי סוג המכשיר. הכניסות שלכם לא נספרות.</p>`; });
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-gans]'); if (!b || !window.tripGuest) return;
    const vid = b.dataset.vid, r = reqState(), req = [...r.wait, ...r.no, ...r.yes].find(x => x.vid === vid), ok = b.dataset.gans === '1';
    if (!req || reqBusy.has(vid)) return;
    reqBusy.add(vid); guestPaint();
    let done = false; try { done = await window.tripGuest.answer(req, ok); } catch { done = false; }
    reqBusy.delete(vid); guestPaint();
    h0.toast(!done ? 'לא נשמר. בדקו את החיבור ונסו שוב' : ok ? `${req.name || 'האורח'} אושר. הדף ייפתח לו תוך כמה שניות` : 'הבקשה נדחתה');
  });
  document.addEventListener('click', e => { const b = e.target.closest('[data-gopen]'); if (!b) return; guestOpen = guestOpen === b.dataset.gopen ? '' : b.dataset.gopen; guestPaint(); });
  setInterval(() => { if (document.visibilityState === 'visible' && location.hash.startsWith('#/x/guests')) guestLoad(); }, 30e3);
  // המספר בכרטיס של האלבום מתעדכן ברקע
  setTimeout(() => { if (window.tripGuest) { window.tripGuest.visits().catch(() => {}); window.tripGuest.requests().catch(() => {}); } }, 12000);

  // ארוחות ערב: מתכונים שמותאמים למה שקנינו. "מה יש לנו" נבנה מהקבלות של ההוצאות ומרשימת הציוד.
  const PANTRY = [
    ['chicken', 'חזה עוף', /חזה עוף|עוף טרי|פרגית|שניצל/], ['rice', 'אורז', /אורז/], ['couscous', 'קוסקוס', /קוסקוס/], ['ptitim', 'פתיתים', /פתיתים/],
    ['pasta', 'פסטה', /פסטה|ספגטי|מקרוני/], ['soup', 'אבקת מרק', /אבקת מרק/], ['croutons', 'שקדי מרק', /שקדי מרק/], ['cupsoup', 'מרק בכוס', /נמס בכוס|מרק בכוס/],
    ['pita', 'פיתות', /פית(ה|ות)/], ['rolls', 'לחמניות', /לחמני/], ['pastrami', 'פסטרמה', /פסטרמ/], ['corned', 'קורנביף', /קורנביף/], ['smoked', 'כתף מעושן', /מעושן/],
    ['tuna', 'טונה', /טונה/], ['yellow', 'גבינה צהובה', /גבינה צהובה/], ['melted', 'גבינה מותכת', /גבינה מותכת/], ['milk', 'חלב', /(^|\s)חלב/],
    ['mayo', 'מיונז', /מיונז/], ['ketchup', 'קטשופ', /קטשופ/], ['oil', 'שמן', /(^|[\s,])שמן/], ['salt', 'מלח', /(^|\s)מלח/], ['pepper', 'פלפל שחור', /^פלפל$|פלפל שחור/], ['eggs', 'ביצים', /ביצ(ה|ים)/]
  ];
  const FRESH = { onion: ['בצל', 'cipolle'], garlic: ['שום', 'aglio'], potato: ['תפוחי אדמה', 'patate'], carrot: ['גזר', 'carote'], zucchini: ['קישואים', 'zucchine'], tomato: ['עגבניות', 'pomodori'], cucumber: ['מלפפונים', 'cetrioli'], redpep: ['פלפל אדום', 'peperoni'], lemon: ['לימון', 'limone'], lettuce: ['חסה', 'lattuga'], eggs: ['ביצים', 'uova'] };
  const KIND = { m: 'בשרי', d: 'חלבי', p: 'פרווה' };
  const DINNERS = [
    { id: 'soup', name: 'מרק עוף מחמם אחרי הסקי', k: 'm', min: 50, why: 'הכי טוב לערב קר אחרי יום על ההר', need: ['chicken', 'soup', 'croutons'], fresh: ['carrot', 'onion', 'potato', 'zucchini'],
      steps: ['חותכים מגש אחד של חזה עוף לקוביות, ואת הירקות לחתיכות גדולות.', 'מטגנים את הבצל בכף שמן בסיר הגדול, 3 דקות.', 'מוסיפים עוף, ירקות ו-3 כפות אבקת מרק. ממלאים מים עד שהכל מכוסה.', 'מבשלים 40 דקות על אש בינונית. מגישים עם שקדי מרק.'] },
    { id: 'shawarma', name: 'פיתה שווארמה עוף', k: 'm', min: 25, why: 'מהיר, משביע, ומרגיש כמו בבית', need: ['chicken', 'pita', 'oil', 'soup', 'mayo', 'ketchup'], fresh: ['onion', 'tomato', 'cucumber'],
      steps: ['פורסים חזה עוף לרצועות דקות. מערבבים עם כף שמן, כפית אבקת מרק ופלפל שחור.', 'מטגנים בצל פרוס במחבת חמה עד שהוא מזהיב.', 'מוסיפים את העוף ומטגנים על אש גבוהה 8 דקות, עד שהוא משחים.', 'חותכים סלט עגבניות ומלפפונים, וממלאים פיתות עם עוף, סלט, מיונז וקטשופ.'] },
    { id: 'rice', name: 'חזה עוף במחבת עם אורז פרסי', k: 'm', min: 35, why: 'הארוחה הכי בטוחה. הכל כבר בבית חוץ מבצל', need: ['chicken', 'rice', 'soup', 'oil', 'salt'], fresh: ['onion', 'garlic'],
      steps: ['אורז: כוס וחצי אורז, 2 כפות שמן וכפית מלח בסיר. מערבבים דקה, מוסיפים 2 כוסות וחצי מים רותחים.', 'מבשלים 18 דקות על אש קטנה עם מכסה, בלי לפתוח.', 'בינתיים מטגנים בצל ושום, מוסיפים קוביות חזה עוף וכפית אבקת מרק, 10 דקות.', 'מגישים את העוף על האורז.'] },
    { id: 'couscous', name: 'קוסקוס עם עוף וירקות', k: 'm', min: 40, why: 'סיר אחד שמספיק לשלושה רעבים', need: ['couscous', 'chicken', 'soup', 'oil'], fresh: ['carrot', 'zucchini', 'onion'],
      steps: ['מטגנים בצל, מוסיפים גזר וקישואים חתוכים וקוביות עוף.', 'מוסיפים 2 כפות אבקת מרק ומים עד שהכל מכוסה. מבשלים 25 דקות.', 'קוסקוס: שופכים עליו מים רותחים עם קורט אבקת מרק, באותה כמות כמו הקוסקוס. מכסים ל-5 דקות ומפוררים במזלג.', 'מגישים את הקוסקוס עם המרק והירקות מעליו.'] },
    { id: 'tray', name: 'עוף ותפוחי אדמה בתבנית', k: 'm', min: 60, why: 'משתמשים בתבנית הגדולה שקנינו', need: ['chicken', 'oil', 'soup', 'salt', 'pepper'], fresh: ['potato', 'onion', 'redpep'], note: 'צריך תנור. בלי תנור: באותו סיר עם מכסה, על אש נמוכה, 40 דקות.',
      steps: ['מחממים תנור ל-200 מעלות.', 'חותכים תפוחי אדמה לרבעים, בצל ופלפל לחתיכות גדולות. מערבבים בתבנית עם שמן, מלח ופלפל.', 'אופים 25 דקות, ואז מוסיפים מעל חזה עוף חתוך, מפוזר בכפית אבקת מרק.', 'אופים עוד 20 דקות, עד שהעוף לבן מבפנים.'] },
    { id: 'ptitim', name: 'פתיתים עם עוף ובצל מטוגן', k: 'm', min: 30, why: 'אוכל ילדות שכולם אוהבים', need: ['ptitim', 'chicken', 'soup', 'oil'], fresh: ['onion'],
      steps: ['מטגנים 2 בצלים פרוסים עד שהם חומים ומתוקים. מוציאים בצד.', 'מטגנים את הפתיתים בכף שמן 2 דקות עד שהם מזהיבים.', 'מוסיפים מים רותחים פי 1.5 מהפתיתים וכפית אבקת מרק. מבשלים 10 דקות עם מכסה.', 'מטגנים קוביות עוף, ומערבבים הכל יחד עם הבצל.'] },
    { id: 'deli', name: 'כריכי נקניקים חמים ומרק בכוס', k: 'm', min: 10, why: 'לערב שבו אין כוח לבשל', need: ['rolls', 'pastrami', 'corned', 'smoked', 'mayo', 'ketchup', 'cupsoup'], fresh: ['tomato', 'lettuce'],
      steps: ['מחממים את הלחמניות במחבת יבשה, דקה מכל צד.', 'מחממים את הנקניקים במחבת חצי דקה, כדי שיהיו חמים.', 'ממלאים עם מיונז, קטשופ, חסה ועגבנייה.', 'מרתיחים מים למרק בכוס.'] },
    { id: 'toast', name: 'טוסט גבינה וסלט ירקות', k: 'd', min: 15, why: 'ערב חלבי וקליל', need: ['rolls', 'yellow', 'melted'], fresh: ['tomato', 'cucumber', 'lemon'],
      steps: ['פורסים לחמניות, ממלאים בגבינה צהובה ומורחים גבינה מותכת.', 'מכניסים לטוסטר עד שהגבינה נמסה.', 'חותכים סלט קצוץ עם לימון, מלח ושמן.'] },
    { id: 'tuna', name: 'פיתה טונה עם סלט', k: 'p', min: 10, why: 'בלי בישול בכלל', need: ['tuna', 'mayo', 'pita'], fresh: ['onion', 'tomato', 'cucumber', 'lemon'],
      steps: ['מערבבים טונה מסוננת עם כף מיונז ובצל קצוץ דק.', 'חותכים סלט עגבניות ומלפפונים עם לימון.', 'ממלאים את הפיתות.'] },
    { id: 'shakshuka', name: 'שקשוקה במחבת עם פיתות', k: 'p', min: 25, why: 'קונים ביצים ועגבניות, והשאר בבית', need: ['oil', 'salt', 'pepper', 'pita'], fresh: ['eggs', 'tomato', 'onion', 'garlic', 'redpep'],
      steps: ['מטגנים בצל, שום ופלפל אדום בשמן, 5 דקות.', 'מוסיפים 6 עגבניות חתוכות, מלח ופלפל. מבשלים 10 דקות עד שזה רוטב.', 'עושים גומות ושוברים לתוכן 6 ביצים. מכסים ל-6 דקות.', 'מגישים עם פיתות חמות.'] },
    { id: 'pasta', name: 'פסטה טונה ועגבניות', k: 'p', min: 20, why: 'אם קונים פסטה, זה הדבר הכי מהיר', need: ['pasta', 'tuna', 'oil', 'salt'], fresh: ['tomato', 'garlic'],
      steps: ['מבשלים פסטה במים עם מלח לפי הזמן על השקית.', 'מטגנים שום, מוסיפים עגבניות חתוכות ומבשלים 8 דקות.', 'מוסיפים טונה, מערבבים עם הפסטה.'] }
  ];
  function pantryOf(h) {
    const lines = [];
    for (const e of h.rows.expenses || []) for (const l of String(e.notes || '').split('\n')) lines.push(l.replace(/[\d.,×x*]+\s*(גרם|ק"ג)?/g, ' ').trim());
    for (const g of h.rows.gear || []) if (!/ציוד סקי|כלים|חד פעמי/.test(g.category || '')) lines.push(String(g.name || '').trim());
    const have = new Set();
    for (const [k, , re] of PANTRY) if (lines.some(l => l && re.test(l))) have.add(k);
    return have;
  }
  const pName = k => (PANTRY.find(p => p[0] === k) || [k, k])[1];
  function dinnerCard(h, r, have, big) {
    const miss = r.need.filter(k => !have.has(k)), got = r.need.filter(k => have.has(k));
    return `<details class="card dinner ${big ? 'dinner--big' : ''}" ${big ? 'open' : ''}>
      <summary><span class="dinner__top"><em class="dinner__k dinner__k--${r.k}">${KIND[r.k]}</em><small>${r.min} דקות</small>${miss.length ? `<small class="dinner__miss">חסר: ${miss.map(pName).join(', ')}</small>` : ''}</span><b>${h.esc(r.name)}</b><small>${h.esc(r.why)}</small></summary>
      <div class="dinner__body">
        ${got.length ? `<p><b>יש לנו:</b> ${got.map(pName).join(', ')}</p>` : ''}
        <p><b>לקנות בסופר שם:</b> ${r.fresh.map(f => `${FRESH[f][0]} <span class="ltr muted">(${FRESH[f][1]})</span>`).join(', ')}</p>
        ${r.note ? `<p class="muted">${h.esc(r.note)}</p>` : ''}
        <ol>${r.steps.map(s => `<li>${h.esc(s)}</li>`).join('')}</ol>
      </div></details>`;
  }
  L.view('dinner', (params, h) => {
    const have = pantryOf(h), score = r => r.need.filter(k => !have.has(k)).length;
    const list = DINNERS.map((r, i) => ({ r, i, s: score(r) })).sort((a, b) => a.s - b.s || a.i - b.i).map(x => x.r);
    const ready = list.filter(r => !score(r)), day = romeNow().day;
    const pick = day >= 0 && day < 4 && ready.length ? ready[day % ready.length] : null;
    const head = day === 4 ? '<section class="card dinner-note"><b>היום טסים</b><p>ארוחת הערב בדרך לשדה. מה שנשאר מהנקניקים והלחמניות מספיק לכריכים לדרך.</p></section>'
      : pick ? `<h2 class="dinner-h">ההמלצה להערב</h2>${dinnerCard(h, pick, have, true)}` : '';
    return `${h.top('ארוחות ערב', 'מבשלים ממה שקנינו', '#/')}
      ${head}
      <section class="card dinner-have"><b>מה יש לנו</b><p>${have.size ? [...have].map(k => `<span class="chip">${pName(k)}</span>`).join('') : 'עוד לא נמצאו מוצרים בקבלות.'}</p><small class="muted">לפי הקבלות של הסופר ורשימת הציוד. ירקות טריים קונים שם.</small></section>
      <h2 class="dinner-h">כל הרעיונות</h2>
      <div class="dinner-list">${list.filter(r => r !== pick).map(r => dinnerCard(h, r, have)).join('')}</div>
      <p class="muted album-note">ליד כל מנה כתוב אם היא בשרית, חלבית או פרווה. מוצרים ארוזים קונים רק עם הכשר שאתם סומכים עליו.</p>`;
  });

  // הערות וצחוקים מהאורחים
  function gnotesCount() { try { const h = new Set(JSON.parse(localStorage.getItem('ski-ghide')) || []); return (JSON.parse(localStorage.getItem('ski-gnotes')) || []).filter(x => x.text && !x.to && !h.has(x.k)).length; } catch { return 0; } }
  let gnErr = false, gnBusy = 0, gnPending = [];
  const gnDraft = {}; // טיוטות התגובה נשמרות גם אם המסך מתרענן
  function gnBody(h) {
    const raw = lsArr('ski-gnotes'), all = raw.filter(x => x.text && !x.to), hid = new Set(lsArr('ski-ghide')), myVid = 'm-' + (h.me() || '');
    const EMO = ['❤️', '😂', '👍', '😮', '👏', '🔥'];
    const reacts = k => { const st = new Map(EMO.map(e => [e, new Set()])); for (const x of [...raw, ...gnPending]) if (x.to === k && x.e && st.has(x.e)) { if (x.x) st.get(x.e).delete(x.vid); else st.get(x.e).add(x.vid); } return st; };
    const extra = x => { const st = reacts(x.k), reps = raw.filter(r => r.to === x.k && !r.e && r.text);
      return `<span class="gnote__acts">${EMO.map(e => `<button class="gnrx ${st.get(e).has(myVid) ? 'on' : ''}" data-gnrx="${x.k}" data-e="${e}">${e}${st.get(e).size ? ` <b>${st.get(e).size}</b>` : ''}</button>`).join('')}</span>
        ${reps.map(r => `<span class="gnote__rep ${hid.has(r.k) ? 'gnote--off' : ''}"><b>${h.esc(r.name || 'אורח')}${r.m ? ' · מהטיול' : ''}</b> ${h.esc(r.text)} <button class="gnote__mini" data-gnhide="${r.k}" data-off="${hid.has(r.k) ? 1 : 0}">${hid.has(r.k) ? 'להחזיר' : 'הסתרה'}</button></span>`).join('')}
        <form class="gnote__form" data-gnreply="${x.k}"><input name="t" maxlength="400" placeholder="תגובה ל${h.esc(x.name || 'אורח')}" autocomplete="off" enterkeyhint="send" value="${h.esc(gnDraft[x.k] || '')}"><button type="button" class="btn btn--primary btn--sm" data-gnsend>שליחה</button></form>`; };
    if (!all.length) return `<div class="empty card"><b>עוד אין הערות</b><p class="muted">${gnErr ? 'אין חיבור כרגע. ננסה שוב בעוד רגע.' : 'כשאורח יכתוב משהו בדף האורחים, זה יופיע כאן.'}</p></div>`;
    const mem = h.rows.memories || [];
    return `<div class="list">${all.slice().reverse().map(x => { const m = x.on && mem.find(r => String(r.media || '').endsWith('/' + x.on)), off = hid.has(x.k);
      return `<div class="item gnote ${off ? 'gnote--off' : ''}">${m ? `<a class="item__av" href="#/t/memories/${h.esc(m.id)}">${h.isVideo(m.media) ? h.icon('video') : `<img src="${h.esc(thumbOf(m.media) || m.media)}" data-full="${h.esc(m.media)}" ${FALL} alt="" loading="lazy">`}</a>` : `<span class="item__av">${h.esc([...(x.name || 'א')][0])}</span>`}
        <span class="gnote__who"><b>${h.esc(x.name || 'אורח')}</b><small>${h.esc(when(h, x.at))}${x.on ? ' · על תמונה' : ''}${off ? ' · מוסתר מהאורחים' : ''}</small></span>
        <span class="item__main"><span class="gnote__t">${h.esc(x.text)}</span>${extra(x)}</span>
        <button class="btn btn--ghost btn--sm" data-gnhide="${x.k}" data-off="${off ? 1 : 0}" ${gnBusy === x.k ? 'disabled' : ''}>${off ? 'להחזיר' : 'הסתרה'}</button></div>`; }).join('')}</div>`;
  }
  const gnPaint = () => { const el = document.querySelector('[data-gnotes]'); if (!el) return; const a = document.activeElement, inp = a && a.closest && a.closest('[data-gnreply]') ? a : null, k = inp && inp.closest('[data-gnreply]').dataset.gnreply, pos = inp && inp.selectionStart;
    el.innerHTML = gnBody(h0);
    if (inp) { const n = el.querySelector(`[data-gnreply="${k}"] input`); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch { /* */ } } } };
  document.addEventListener('input', e => { const f = e.target.closest('[data-gnreply]'); if (f) gnDraft[f.dataset.gnreply] = e.target.value; });
  // באייפון: לחיצה על הכפתור לא סוגרת קודם את המקלדת, כדי שהלחיצה לא תלך לאיבוד
  document.addEventListener('pointerdown', e => { if (e.target.closest('[data-gnsend]')) e.preventDefault(); });
  document.addEventListener('click', e => { const b = e.target.closest('[data-gnsend]'); if (b) gnSend(b.closest('[data-gnreply]')); });
  async function gnLoad() { if (!window.tripGuest) { setTimeout(gnLoad, 500); return; } try { await window.tripGuest.notes(); gnErr = false; } catch { gnErr = true; } gnPaint(); }
  L.view('gnotes', (params, h) => { setTimeout(gnLoad, 0);
    return `${h.top('הערות מהאורחים', 'צחוקים, ברכות והערות מדף האורחים', '#/x/album')}
      <div data-gnotes>${gnBody(h)}</div>
      <p class="muted album-note">הסתרה מורידה את ההערה מדף האורחים. היא נשארת כאן, ואפשר להחזיר אותה.</p>`; });
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-gnhide]'); if (!b || !window.tripGuest) return;
    gnBusy = +b.dataset.gnhide; gnPaint();
    const ok = await window.tripGuest.setHidden(gnBusy, b.dataset.off !== '1').catch(() => false);
    gnBusy = 0; gnPaint(); h0.toast(ok ? (b.dataset.off === '1' ? 'ההערה חזרה לדף האורחים' : 'ההערה הוסתרה מהאורחים') : 'לא הצלחתי. בדקו את החיבור');
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-gnrx]'); if (!b || !window.tripGuest) return;
    const k = +b.dataset.gnrx, ev = b.dataset.e, me = h0.me() || 'מהטיול', on = b.classList.contains('on');
    const rec = { vid: 'm-' + (h0.me() || ''), name: me, to: k, e: ev, x: on ? 1 : 0 };
    gnPending.push(rec); gnPaint();
    await window.tripGuest.postNote(rec).catch(() => 0); await gnLoad(); gnPending = []; gnPaint();
  });
  document.addEventListener('submit', e => { const f = e.target.closest('[data-gnreply]'); if (!f) return; e.preventDefault(); gnSend(f); });
  async function gnSend(f) {
    const inp = f.querySelector('input'), b = f.querySelector('button'), k = f.dataset.gnreply, text = inp.value.trim().slice(0, 400);
    if (!text) { inp.focus(); h0.toast('כתבו קודם את התגובה'); return; }
    if (!window.tripGuest || b.disabled) return;
    b.disabled = true; b.textContent = 'שולח…';
    const ok = await window.tripGuest.postNote({ vid: 'm-' + (h0.me() || ''), name: h0.me() || 'מהטיול', to: +k, text }).catch(() => 0);
    if (!ok) { b.disabled = false; b.textContent = 'לנסות שוב'; h0.toast('התגובה לא נשלחה. בדקו את החיבור'); return; }
    delete gnDraft[k]; inp.value = ''; inp.blur(); await gnLoad(); h0.toast('התגובה נשלחה, והאורחים יראו אותה');
  }
  setInterval(() => { const a = document.activeElement; if (document.visibilityState === 'visible' && location.hash.startsWith('#/x/gnotes') && !(a && a.closest && a.closest('[data-gnreply]') && a.value)) gnLoad(); }, 30e3);
  setTimeout(() => { if (window.tripGuest) window.tripGuest.notes().catch(() => {}); }, 14000);

  L.view('chat', (params, h) => {
    const me = h.me();
    const msgs = [...(h.rows.chat || [])].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    let prevDay = '', prevBy = '';
    const body = msgs.map(m => {
      const d = isoDay(m.created_at);
      const sep = d !== prevDay ? `<div class="chat-day"><span>${h.esc(dayTitle(m.created_at))}</span></div>` : '';
      const mine = m.by === me;
      const showName = true; // השם מופיע על כל הודעה
      prevDay = d; prevBy = m.by;
      return `${sep}<div class="msg ${mine ? 'msg--me' : ''}" data-id="${h.esc(m.id)}">
        ${showName ? `<b class="msg__by">${h.esc(m.by || 'מישהו')}</b>` : ''}
        ${m.photo ? `<a href="${h.esc(m.photo)}" target="_blank" rel="noopener"><img class="msg__img" src="${h.esc(m.photo)}" alt="" loading="lazy"></a>` : ''}
        ${m.text ? `<div class="msg__txt">${linkify(h, m.text)}</div>` : ''}
        ${(() => { const rx = Object.entries(m.reactions || {}).filter(([, w]) => w && w.length); return rx.length ? `<div class="msg__rx">${rx.map(([e, w]) => `<button class="rx ${w.includes(me) ? 'rx--me' : ''}" data-rx="${h.esc(m.id)}" data-e="${h.esc(e)}" title="${h.esc(w.join(', '))}">${e}${w.length > 1 ? ' ' + w.length : ''}</button>`).join('')}</div>` : ''; })()}
        ${reactFor === m.id ? `<div class="rx-bar">${QUICK.map(e => `<button data-rx="${h.esc(m.id)}" data-e="${e}">${e}</button>`).join('')}</div>` : ''}
        <a class="msg__wa" href="${h.esc(waLink(m))}" target="_blank" rel="noopener"${m.photo ? ` data-wa-photo="${h.esc(m.id)}"` : ''}>${WA_SVG}שלח גם לוואטסאפ</a>
        <small class="msg__time ltr">${h.esc(timeOf(m.created_at))}${mine ? ` · <button class="link-btn" data-chat-del="${h.esc(m.id)}">מחיקה</button>` : ''}</small>
      </div>`;
    }).join('');
    markSeen();
    const isNew = msgs.length !== lastCount;
    const first = lastCount === -1;
    lastCount = msgs.length;
    setTimeout(() => {
      const nearBottom = window.innerHeight + window.scrollY > document.body.scrollHeight - 260;
      if (first || (isNew && nearBottom) || window.__chatJumped) { window.scrollTo(0, document.body.scrollHeight); window.__chatJumped = false; }
      // בכניסה ראשונה: אחרי שהגופנים נטענים הגובה משתנה, אז יורדים שוב להודעה האחרונה
      if (first) { const end = () => { if (location.hash.startsWith('#/x/chat')) window.scrollTo(0, document.documentElement.scrollHeight); }; if (document.fonts) document.fonts.ready.then(end); setTimeout(end, 500); }
      decorateNav();
    }, 0);
    const wa = waGroup(h);
    return `${h.top('הקבוצה', h.people.join(' · ')).replace('<a class="avatar"', `${wa ? `<a class="wx wa-open" href="${h.esc(wa)}" target="_blank" rel="noopener" aria-label="פתיחת קבוצת הוואטסאפ">${WA_SVG}לקבוצה</a>` : ''}<a class="avatar"`)}
      <div class="chat">${body || `<div class="empty" style="margin-top:14px"><b>עוד אין הודעות</b>מה שכותבים כאן מגיע לשלושתכם, עם התראה בטלפון.</div>`}</div>
      <form class="chat-bar" data-chat>
        <label class="icon-btn chat-bar__pic" aria-label="צילום ושליחה">${h.icon('camera')}<input type="file" accept="image/*" capture="environment" data-chat-pic hidden></label>
        <label class="icon-btn chat-bar__pic" aria-label="תמונה מהגלריה">${h.icon('image')}<input type="file" accept="image/*" data-chat-pic hidden></label>
        <button type="button" class="icon-btn chat-bar__emo ${emojiOpen ? 'on' : ''}" data-emo-toggle aria-label="אימוג'ים">🙂</button>
        <textarea data-keep data-chat-text rows="1" placeholder="${me ? 'הודעה' : 'קודם בחרו מי אתם בהגדרות'}" ${me ? '' : 'disabled'}>${h.esc(draft)}</textarea>
        <button class="btn btn--primary chat-bar__send" type="submit" aria-label="שליחה" ${me ? '' : 'disabled'}>שליחה</button>
      </form>
      ${emojiOpen ? `<div class="emoji-panel">${EMOJI.map(e => `<button type="button" data-emo="${e}">${e}</button>`).join('')}</div>` : ''}`;
  });
  window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/x/chat')) lastCount = -1; });

  // נקודה אדומה בניווט כשיש הודעות חדשות מהחברים
  function decorateNav() {
    const a = document.querySelector('.nav a[href="#/x/chat"]');
    if (!a) return;
    const me = h0.me();
    const seen = seenAt();
    const n = location.hash.startsWith('#/x/chat') ? 0 : (h0.rows.chat || []).filter(m => m.by !== me && new Date(m.created_at).getTime() > seen).length;
    let dot = a.querySelector('.nav-dot');
    if (!n) { if (dot) dot.remove(); return; }
    if (!dot) { dot = document.createElement('i'); dot.className = 'nav-dot'; a.append(dot); }
    dot.textContent = n > 9 ? '9+' : String(n);
  }
  new MutationObserver(decorateNav).observe(document.getElementById('app'), { childList: true });
  window.addEventListener('trip:refresh', decorateNav);

  async function sendChat(data) {
    await h0.save('chat', { by: h0.me() || '', ...data });
    window.__chatJumped = true;
    h0.render();
  }
  // לחיצה על אימוג'י לא סוגרת את המקלדת
  document.addEventListener('pointerdown', e => { if (e.target.closest('[data-emo]')) e.preventDefault(); });
  document.addEventListener('input', e => {
    const t = e.target.closest('[data-chat-text]');
    if (!t) return;
    draft = t.value;
    t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 140) + 'px';
  });
  document.addEventListener('keydown', e => {
    const t = e.target.closest('[data-chat-text]');
    if (t && e.key === 'Enter' && !e.shiftKey && !/android|iphone|ipad/i.test(navigator.userAgent)) { e.preventDefault(); t.form.requestSubmit(); }
  });
  document.addEventListener('submit', async e => {
    const f = e.target.closest('[data-chat]');
    if (!f) return;
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const btn = f.querySelector('.chat-bar__send');
    btn.disabled = true;
    try { draft = ''; emojiOpen = false; await sendChat({ text }); const t = document.querySelector('[data-chat-text]'); if (t) t.focus(); }
    catch (err) { draft = text; h0.toast(err.message || 'ההודעה לא נשלחה'); btn.disabled = false; }
  });

  // ---------- אירועים ----------
  document.addEventListener('click', async e => {
    const paid = e.target.closest('[data-paid]');
    if (paid) {
      paid.disabled = true;
      try { for (const s of JSON.parse(paid.dataset.paid)) await h0.save('transfers', { from: s.from, to: s.to, amount: s.amount, currency: s.currency }); h0.render(); h0.toast('נרשם שההעברה בוצעה'); } catch (err) { h0.toast(err.message || 'לא נשמר'); }
      return;
    }
    const tog = e.target.closest('[data-emo-toggle]');
    if (tog) { emojiOpen = !emojiOpen; h0.render(); return; }
    const emo = e.target.closest('[data-emo]');
    if (emo) {
      const t = document.querySelector('[data-chat-text]');
      const at = t ? (t.selectionStart ?? draft.length) : draft.length;
      draft = draft.slice(0, at) + emo.dataset.emo + draft.slice(at);
      if (t) { t.value = draft; const c = at + emo.dataset.emo.length; t.setSelectionRange(c, c); }
      return;
    }
    const rxb = e.target.closest('[data-rx]');
    if (rxb) {
      const m = (h0.rows.chat || []).find(x => x.id === rxb.dataset.rx);
      const me = h0.me();
      reactFor = '';
      if (!m || !me) { h0.render(); return; }
      const all = { ...(m.reactions || {}) };
      for (const k of Object.keys(all)) all[k] = (all[k] || []).filter(w => w !== me); // תגובה אחת לכל אחד
      const had = (m.reactions?.[rxb.dataset.e] || []).includes(me);
      if (!had) all[rxb.dataset.e] = [...(all[rxb.dataset.e] || []), me];
      for (const k of Object.keys(all)) if (!all[k].length) delete all[k];
      try { await h0.save('chat', { ...m, reactions: all }); } catch (err) { h0.toast(err.message || 'לא נשמר'); }
      h0.render();
      return;
    }
    const bubble = e.target.closest('.msg');
    if (bubble && !e.target.closest('a,button')) { reactFor = reactFor === bubble.dataset.id ? '' : bubble.dataset.id; h0.render(); return; }
    if (reactFor && location.hash.startsWith('#/x/chat')) { reactFor = ''; h0.render(); }
    const del = e.target.closest('[data-chat-del]');
    if (del) {
      const row = (h0.rows.chat || []).find(m => m.id === del.dataset.chatDel);
      try { await h0.remove('chat', del.dataset.chatDel); h0.render(); h0.toast('ההודעה נמחקה', async () => { await h0.save('chat', row); h0.render(); }); } catch (err) { h0.toast(err.message || 'לא נמחק'); }
      return;
    }
    const un = e.target.closest('[data-unpay]');
    if (un) {
      const row = (h0.rows.transfers || []).find(t => t.id === un.dataset.unpay);
      try { await h0.remove('transfers', un.dataset.unpay); h0.render(); h0.toast('ההעברה בוטלה', async () => { await h0.save('transfers', row); h0.render(); }); } catch (err) { h0.toast(err.message || 'לא נמחק'); }
    }
  });
  document.addEventListener('change', async e => {
    const pic = e.target.closest('[data-chat-pic]');
    if (pic && pic.files.length) {
      h0.toast('שולח תמונה...');
      try { const url = await h0.upload(pic.files[0], 'photo'); const text = draft.trim(); draft = ''; await sendChat({ photo: url, text }); }
      catch (err) { h0.toast(err.message || 'התמונה לא נשלחה'); }
      return;
    }
    const inp = e.target.closest('[data-many]');
    if (!inp || !inp.files.length) return;
    const files = [...inp.files];
    inp.value = ''; // כדי שאפשר יהיה לבחור שוב את אותו קובץ
    upAdd(files);
  });
})();

// ---------- החלקה בין המסכים של הסרגל התחתון: המסך זז עם האצבע ----------
(function () {
  const app = document.getElementById('app');
  if (!app) return;
  const SKIP = 'input, textarea, select, .chips, .quick, .album--strip, .board, .seg-view, .bulk, .show, .emoji-panel, .chat-bar, .toast, video, .nav';
  // כל שורה שאפשר לגלול לרוחב (כפתורים, תמונות) נשארת שלה, ולא מחליפה מסך
  const scrollsX = el => { for (let n = el; n && n !== app; n = n.parentElement) { if (n.scrollWidth > n.clientWidth + 2 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)) return true; } return false; };
  const EASE = 'cubic-bezier(.22,.8,.26,1)';
  let st = null;
  const page = () => app.querySelector('.app');
  function tabs() {
    const links = [...document.querySelectorAll('.nav a')];
    const cur = links.findIndex(a => a.classList.contains('on'));
    if (cur < 0 || (location.hash || '#/') !== links[cur].getAttribute('href')) return null; // רק במסכים הראשיים
    return { links, cur };
  }
  function setX(el, x, ms) {
    el.style.transition = ms ? `transform ${ms}ms ${EASE}, opacity ${ms}ms ${EASE}` : 'none';
    el.style.transform = x ? `translate3d(${x}px,0,0)` : '';
    el.style.opacity = x ? String(Math.max(0.55, 1 - Math.abs(x) / window.innerWidth * 0.6)) : '';
  }
  app.addEventListener('touchstart', e => {
    st = null;
    if (e.touches.length !== 1 || e.target.closest(SKIP) || scrollsX(e.target) || document.querySelector('.show')) return;
    const nav = tabs();
    if (!nav || !page()) return;
    const t = e.touches[0];
    st = { x0: t.clientX, y0: t.clientY, t0: performance.now(), dx: 0, axis: '', nav, last: [] };
  }, { passive: true });
  app.addEventListener('touchmove', e => {
    if (!st) return;
    const t = e.touches[0];
    const dx = t.clientX - st.x0, dy = t.clientY - st.y0;
    if (!st.axis) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; st.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y'; }
    if (st.axis !== 'x') return;
    e.preventDefault();
    const next = st.nav.cur + (dx > 0 ? 1 : -1);
    const edge = next < 0 || next >= st.nav.links.length;
    st.dx = edge ? dx * 0.22 : dx; // בקצה: התנגדות קלה
    st.last.push([performance.now(), t.clientX]); if (st.last.length > 5) st.last.shift();
    setX(page(), st.dx, 0);
  }, { passive: false });
  function end() {
    if (!st || st.axis !== 'x') { st = null; return; }
    const s = st; st = null;
    const el = page(); if (!el) return;
    const w = window.innerWidth;
    const [a, b] = [s.last[0], s.last[s.last.length - 1]];
    const v = a && b && b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0; // פיקסלים למילישנייה
    const next = s.nav.cur + (s.dx > 0 ? 1 : -1);
    const go = next >= 0 && next < s.nav.links.length && (Math.abs(s.dx) > w * 0.28 || (Math.abs(v) > 0.45 && Math.sign(v) === Math.sign(s.dx)));
    if (!go) { setX(el, 0, 260); return; }
    const dir = s.dx > 0 ? 1 : -1;
    setX(el, dir * w, 170);
    setTimeout(() => {
      const obs = new MutationObserver(() => {
        obs.disconnect();
        const np = page(); if (!np) return;
        setX(np, -dir * w * 0.35, 0);
        np.style.opacity = '0.6';
        requestAnimationFrame(() => requestAnimationFrame(() => { setX(np, 0, 280); setTimeout(() => { np.style.transition = ''; }, 300); }));
      });
      obs.observe(app, { childList: true });
      location.hash = s.nav.links[next].getAttribute('href');
    }, 150);
  }
  app.addEventListener('touchend', end, { passive: true });
  app.addEventListener('touchcancel', () => { if (st && page()) setX(page(), 0, 200); st = null; }, { passive: true });
})();
