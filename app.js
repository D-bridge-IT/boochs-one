// Boochs One — Oberfläche. Kein Netzwerkzugriff: Daten liegen im Browser, die Übergabe erfolgt als verschlüsselte Datei.
(function () {
  'use strict';
  const I = window.BI18N, LANGS = I.LANGS, Tax = window.BTax, TIPS = window.BTips;
  const KEY = 'boochs1', MAX_BYTES = 40 * 1024 * 1024, MAGIC = 'BOOCHS01', PBKDF2_ITER = 600000;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Feldtypen: m = Euro, n = Zahl, b = Ja/Nein, Liste = Auswahl
  const TYPE = { joint: 'b', kids: 'n', church: ['0', '8', '9'], lohn: 'm', lst: 'm', km: 'n', days: 'n', ho: 'n', arbm: 'm', fortb: 'm', wkExtra: 'm',
    kv: 'm', rv: 'm', handw: 'm', hausdl: 'm', kita: 'm', spenden: 'm', krank: 'm', bizKind: ['frei', 'gew'], einnahmen: 'm', ausgaben: 'm',
    bizKm: 'n', bizHo: 'n', iab: 'm', klein: 'b', hebesatz: 'n', vz: 'm', profit: 'm', aussch: 'm', gemein: 'b', wgbEin: 'm', wgbGewinn: 'm' };
  const OPT = { church: v => 'ch_' + v, bizKind: v => 'biz_' + v };
  const PERSON = ['s_person', ['joint', 'kids', 'church']], VORS = ['s_vorsorge', ['kv', 'rv']], HAUS = ['s_haus', ['handw', 'hausdl']], FAM = ['s_fam', ['kita', 'spenden', 'krank']];
  // Schritte je Profil; am Ende folgt immer „Prüfen und sparen“
  const STEPS = {
    priv: [PERSON, ['s_job', ['lohn', 'lst', 'km', 'days', 'ho', 'arbm', 'fortb', 'wkExtra']], VORS, HAUS, FAM],
    selbst: [PERSON, ['s_biz', ['bizKind', 'einnahmen', 'ausgaben', 'bizKm', 'bizHo', 'iab', 'klein', 'hebesatz', 'vz']], VORS, HAUS, FAM],
    gmbh: [['s_ges', ['profit', 'hebesatz', 'aussch']]],
    verein: [['s_verein', ['gemein', 'wgbEin', 'wgbGewinn', 'hebesatz']]],
  };
  const WHO = Object.keys(STEPS), LETTER = { priv: 'p', selbst: 's', gmbh: 'g', verein: 'v' };
  const STEP_CATS = { s_person: ['fam', 'admin'], s_job: ['job', 'extra', 'edu'], s_vorsorge: ['vors'], s_haus: ['home'], s_fam: ['fam', 'give', 'health'],
    s_biz: ['biz', 'corp'], s_ges: ['corp', 'biz'], s_verein: ['verein'], s_check: ['admin', 'invest', 'rent'] };
  const CATS = ['job', 'extra', 'home', 'fam', 'vors', 'health', 'give', 'edu', 'invest', 'rent', 'admin', 'biz', 'corp', 'verein'];
  const SAVERS = ['km', 'days', 'ho', 'arbm', 'fortb', 'wkExtra', 'handw', 'hausdl', 'kita', 'spenden', 'krank', 'bizKm', 'bizHo', 'iab'];
  const TOPICS = ['t_est', 't_buch', 't_gruend', 't_verein', 't_aufenthalt', 't_other'];
  const TABS = ['calc', 'tips', 'docs', 'send', 'priv'];
  const each = fn => Object.fromEntries(WHO.map(w => [w, fn()]));

  const fresh = lang => ({ lang, who: 'priv', year: 2025, remember: false, fields: each(() => ({})), checks: each(() => []), step: each(() => 0),
    contact: { name: '', contact: '', clang: lang, topic: 't_est', msg: '' } });

  let S = load(), tab = 'calc', files = [], consent = [false, false, false], pkg = null, opened = null, msg = '';
  let tipWho = '', tipCat = '', tipQuery = '';
  let t = I.T.de;
  const tip = id => (I.TIPS[S.lang] || {})[id] || I.TIPS.de[id];

  function load() {
    const nav = (navigator.language || 'de').slice(0, 2);
    const base = fresh(LANGS[nav] ? nav : 'de');
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved && LANGS[saved.lang] && STEPS[saved.who]) {
        return Object.assign(base, saved, { fields: Object.assign(base.fields, saved.fields), checks: Object.assign(base.checks, saved.checks),
          step: Object.assign(base.step, saved.step), contact: Object.assign(base.contact, saved.contact) });
      }
    } catch (e) { /* gesperrter Speicher: App läuft ohne Merken weiter */ }
    return base;
  }
  function save() {
    try { if (S.remember) localStorage.setItem(KEY, JSON.stringify(S)); else localStorage.removeItem(KEY); } catch (e) { /* s. o. */ }
  }

  // ---------- Dateien in IndexedDB (nur wenn „merken“ aktiv ist) ----------
  function idb(mode, fn) {
    return new Promise(resolve => {
      let req;
      try { req = indexedDB.open(KEY, 1); } catch (e) { return resolve(null); }
      req.onupgradeneeded = () => req.result.createObjectStore('files', { keyPath: 'id' });
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const tx = req.result.transaction('files', mode), out = fn(tx.objectStore('files'));
        tx.oncomplete = () => resolve(out && out.result);
        tx.onerror = tx.onabort = () => resolve(null);
      };
    });
  }

  // ---------- Zahlen und Formate ----------
  function parseNum(v) {
    let s = String(v == null ? '' : v).replace(/[\s €]/g, '');
    if (!s) return 0;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }
  const eur = n => new Intl.NumberFormat(I.locale(S.lang), { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(Math.round(n) || 0);
  const pct = n => new Intl.NumberFormat(I.locale(S.lang), { style: 'percent', maximumFractionDigits: 1 }).format(n);
  const day = isoDate => new Intl.DateTimeFormat(I.locale(S.lang), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(isoDate)).replace(/\s*[гр]\.$/, '');
  const size = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';

  function compute(who, f, year) {
    const v = k => parseNum(f[k]);
    if (who === 'gmbh') return Tax.calcCorp({ profit: v('profit'), hebesatz: v('hebesatz'), aussch: v('aussch') });
    if (who === 'verein') return Tax.calcVerein({ year, gemein: !!f.gemein, wgbEin: v('wgbEin'), wgbGewinn: v('wgbGewinn'), hebesatz: v('hebesatz') });
    const o = { year, joint: !!f.joint, klein: !!f.klein, church: Number(f.church) || 0, bizKind: f.bizKind || 'frei' };
    for (const k in TYPE) if (!(k in o)) o[k] = v(k);
    return Tax.calcPerson(o);
  }
  // Was die eigenen Angaben gegenüber den Pauschalen bringen
  function savedBy(who, f, year, r) {
    if (who !== 'priv' && who !== 'selbst') return 0;
    const bare = Object.assign({}, f); SAVERS.forEach(k => { bare[k] = ''; });
    const b = compute(who, bare, year);
    return Math.max(0, (b.taxTotal + b.gewst) - (r.taxTotal + r.gewst));
  }

  // ---------- Ergebnis ----------
  function badgeHTML(who, f, year) {
    const r = compute(who, f, year);
    if (r.empty) return '<p class="empty">' + esc(t.res_empty) + '</p>';
    if (who === 'gmbh' || who === 'verein') return '<div class="big"><span>' + esc(who === 'gmbh' ? t.corp_total : t.v_total) + '</span><b>' + eur(r.total) + '</b></div>';
    const b = r.balance, cls = b < -0.5 ? 'good' : b > 0.5 ? 'warn' : '', saved = savedBy(who, f, year, r);
    return '<div class="big ' + cls + '"><span>' + esc(b < -0.5 ? t.refund : b > 0.5 ? t.due : t.even) + '</span><b>' + eur(Math.abs(b)) + '</b></div>' +
      (saved > 0.5 ? '<p class="saved"><span>' + esc(t.saved_by) + '</span><b>' + eur(saved) + '</b></p>' : '');
  }
  function resultHTML(who, f, year, withCta) {
    const r = compute(who, f, year);
    if (r.empty) return '<p class="empty">' + esc(t.res_empty) + '</p>';
    const rows = [], notes = [];
    const L = (label, value, sum) => rows.push('<tr' + (sum ? ' class="sum"' : '') + '><td>' + esc(label) + '</td><td>' + esc(value) + '</td></tr>');
    if (who === 'gmbh') {
      L(t.f_profit, eur(r.profit)); L(t.l_kst, eur(r.kst)); L(t.l_solik, eur(r.soli)); L(t.l_gew + ' (' + r.hebesatz + ' %)', eur(r.gewst));
      L(t.corp_total, eur(r.total), true); L(t.l_after, eur(r.after)); L(t.l_rate, pct(r.rate));
      if (r.aussch) { L(t.l_aussch, eur(r.aussch)); L(t.l_abg, '−' + eur(r.kapTax)); L(t.l_netto, eur(r.netto), true); notes.push(t.n_abg); }
    } else if (who === 'verein') {
      L(t.f_wgbEin, eur(r.ein)); L(t.f_wgbGewinn, eur(r.gewinn)); L(t.l_vbase, eur(r.base));
      L(t.l_kst, eur(r.kst)); L(t.l_solik, eur(r.soli)); L(t.l_gew + ' (' + r.hebesatz + ' %)', eur(r.gewst)); L(t.v_total, eur(r.total), true);
      notes.push(r.frei ? t.n_vfrei.replace('{x}', eur(r.limit)) : r.gemein ? '' : t.n_vnot);
    } else {
      if (r.lohn) { L(t.l_lohn, eur(r.lohn)); L(r.wkPauschal ? t.l_wkp : t.l_wk, '−' + eur(r.wkUsed)); }
      if (r.einnahmen || r.ausgaben) { L(t.l_profit, eur(r.bizProfit)); if (r.bizExtra) L(t.l_bizextra, '−' + eur(r.bizExtra)); }
      L(t.l_sa, '−' + eur(r.sa));
      if (r.agbAbz) L(t.l_agb, '−' + eur(r.agbAbz));
      L(t.l_zve, eur(r.zve), true);
      L(t.l_est, eur(r.tariffTax));
      if (r.credit35) L(t.l_35, '−' + eur(r.credit35));
      if (r.red35a) L(t.l_35a, '−' + eur(r.red35a));
      if (r.soli) L(t.l_soli, eur(r.soli));
      if (r.church) L(t.l_church, eur(r.church));
      L(t.l_total, eur(r.taxTotal), true);
      if (r.paid) L(t.l_paid, '−' + eur(r.paid));
      if (r.gewst) L(t.l_gewst, eur(r.gewst));
      if (r.kfbBetter) notes.push(t.n_kfb);
      if (r.kleinState) notes.push(t['n_klein_' + r.kleinState]);
    }
    const d = Tax.deadlines(year);
    return '<table class="lines"><tbody>' + rows.join('') + '</tbody></table>' +
      notes.filter(Boolean).map(n => '<p class="note info">' + esc(n) + '</p>').join('') +
      (who === 'verein' ? '' : '<p class="note info">' + esc(t.deadline.replace('{y}', year).replace('{a}', day(d.self)).replace('{b}', day(d.advisor))) + '</p>') +
      '<p class="note">' + esc(t.disclaimer) + '</p>' +
      (withCta ? '<div class="row"><button type="button" class="btn" data-act="go" data-tab="docs">' + esc(t.cta_docs) + '</button></div>' : '');
  }

  // Offene Sparmöglichkeiten aus den eigenen Angaben: [Text, Feld]
  function advice(who, f, year) {
    const r = compute(who, f, year), has = k => parseNum(f[k]) > 0, out = [];
    if (r.empty) return out;
    if (who === 'gmbh') { out.push([t.a_gf, '']); if (r.aussch) out.push([t.a_thes, 'aussch']); return out; }
    if (who === 'verein') {
      if (r.frei) out.push([t.a_vfrei, 'wgbEin']);
      else if (r.gemein && r.ein <= r.limit * 1.15) out.push([t.a_vnear.replace('{x}', eur(r.ein - r.limit)), 'wgbEin']);
      return out;
    }
    if (r.lohn && r.wkPauschal) out.push([t.a_wkgap.replace('{x}', eur(Tax.C.anp - r.wkSum)), 'arbm']);
    if (r.lohn && !has('ho')) out.push([t.a_ho, 'ho']);
    if (who === 'selbst' && r.einnahmen) {
      if (!has('iab')) out.push([t.a_iab, 'iab']);
      if (!has('bizHo')) out.push([t.a_bizHo, 'bizHo']);
      if (!f.klein && r.einnahmen <= Tax.C.kleinPrev) out.push([t.a_klein, 'klein']);
    }
    if (!has('handw')) out.push([t.a_handw, 'handw']);
    if (!has('hausdl')) out.push([t.a_hausdl, 'hausdl']);
    if (r.kids && !has('kita')) out.push([t.a_kita, 'kita']);
    if (!has('spenden')) out.push([t.a_spenden, 'spenden']);
    if (has('krank') && !r.agbAbz) out.push([t.a_krank.replace('{x}', eur(r.zumutbar)), 'krank']);
    return out;
  }

  // ---------- Ansichten ----------
  function field(k, f, who) {
    const type = TYPE[k], id = 'f_' + k, label = esc(t['f_' + k]);
    const hint = (who === 'selbst' && t['h_' + k + '_s']) || t['h_' + k];
    const attrs = ' id="' + id + '" data-s="f" data-k="' + k + '" aria-describedby="q_' + k + '"';
    const q = '<button type="button" class="q" data-act="q" aria-label="' + esc(t.help_btn) + '">?</button>';
    const tail = (hint ? '<small>' + esc(hint) + '</small>' : '') + '<p class="qa" id="q_' + k + '">' + esc(t['q_' + k]) + '</p>';
    if (type === 'b') return '<div class="f"><div class="ctl"><label class="check"><input type="checkbox"' + attrs + (f[k] ? ' checked' : '') + '><span>' + label + '</span></label>' + q + '</div>' + tail + '</div>';
    let input;
    if (Array.isArray(type)) input = '<select' + attrs + '>' + type.map(o => '<option value="' + o + '"' + (String(f[k] || type[0]) === o ? ' selected' : '') + '>' + esc(t[OPT[k](o)]) + '</option>').join('') + '</select>';
    else {
      input = '<input type="text" inputmode="decimal" autocomplete="off"' + attrs + ' value="' + esc(f[k] || '') + '"' + (k === 'hebesatz' ? ' placeholder="455"' : '') + '>';
      if (type === 'm') input = '<span class="money">' + input + '</span>';
    }
    return '<div class="f"><label for="' + id + '">' + label + '</label><div class="ctl">' + input + q + '</div>' + tail + '</div>';
  }
  const tipsFor = (who, cats) => TIPS.filter(x => x.who.includes(LETTER[who]) && cats.includes(x.cat)).sort((a, b) => cats.indexOf(a.cat) - cats.indexOf(b.cat));
  function tipHTML(x, withJump) {
    const [title, text, amt] = tip(x.id);
    const whoTags = WHO.filter(w => x.who.includes(LETTER[w])).map(w => '<span class="tag">' + esc(t['who_' + w]) + '</span>').join('');
    const jump = withJump && x.field ? '<button type="button" class="link" data-act="jump" data-k="' + x.field + '" data-who="' + x.who + '">' + esc(t.fill) + ' →</button>' : '';
    return '<details class="tip"><summary><span>' + esc(title) + '</span><b>' + esc(amt || x.amt) + '</b></summary><p>' + esc(text) + '</p>' +
      '<p class="meta">' + whoTags + '<span class="law">' + esc(x.law) + '</span>' + jump + '</p></details>';
  }

  function viewCalc() {
    const who = S.who, f = S.fields[who], steps = STEPS[who].concat([['s_check', []]]);
    const i = Math.min(S.step[who] || 0, steps.length - 1), [key, keys] = steps[i], last = i === steps.length - 1;
    const seg = WHO.map(w => '<button type="button" data-act="who" data-who="' + w + '" aria-pressed="' + (who === w) + '">' + esc(t['who_' + w]) + '</button>').join('');
    const years = Tax.YEARS.map(y => '<option' + (y === S.year ? ' selected' : '') + '>' + y + '</option>').join('');
    const nav = steps.map(([k, ks], n) => {
      const done = ks.some(x => f[x] !== undefined && f[x] !== '' && f[x] !== false);
      return '<li><button type="button" data-act="step" data-i="' + n + '"' + (n === i ? ' aria-current="step"' : '') + '><span class="n' + (done ? ' ok' : '') + '">' + (done ? '✓' : n + 1) + '</span>' + esc(t[k]) + '</button></li>';
    }).join('');
    const head = '<p class="stepno">' + esc(t.step_of.replace('{a}', i + 1).replace('{b}', steps.length)) + '</p><h1>' + esc(t[key]) + '</h1><p class="sub">' + esc(t['i_' + key.slice(2)]) + '</p>';
    const buttons = '<div class="row between">' + (i ? '<button type="button" class="btn ghost" data-act="step" data-i="' + (i - 1) + '">← ' + esc(t.back) + '</button>' : '<span></span>') +
      (last ? '<button type="button" class="btn" data-act="go" data-tab="docs">' + esc(t.cta_docs) + ' →</button>' : '<button type="button" class="btn" data-act="step" data-i="' + (i + 1) + '">' + esc(t.next) + ' →</button>') + '</div>';
    let body;
    if (last) {
      const adv = advice(who, f, S.year), r = compute(who, f, S.year);
      body = '<div id="result">' + resultHTML(who, f, S.year, false) + '</div><h2 class="gap">' + esc(t.found) + '</h2>' +
        (adv.length ? '<ul class="adv">' + adv.map(([text, k]) => '<li><span>' + esc(text) + '</span>' + (k ? '<button type="button" class="btn ghost small" data-act="jump" data-k="' + k + '">' + esc(t.fill) + '</button>' : '') + '</li>').join('') + '</ul>'
          : '<p class="note">' + esc(t.found_none) + '</p>') +
        (r.marginal ? '<p class="note info">' + esc(t.a_marginal.replace('{p}', pct(r.marginal))) + '</p>' : '');
    } else body = '<div class="rows">' + keys.map(k => field(k, f, who)).join('') + '</div>';
    const st = tipsFor(who, STEP_CATS[key]), count = TIPS.filter(x => x.who.includes(LETTER[who])).length;
    return '<div class="bar"><div class="seg" role="group">' + seg + '</div><label class="yr" for="year"><span>' + esc(t.year) + '</span><select id="year" data-s="year">' + years + '</select></label>' +
      '<label class="check keep"><input type="checkbox" data-s="remember"' + (S.remember ? ' checked' : '') + '><span>' + esc(t.remember) + '</span></label></div>' +
      '<div class="wiz"><nav class="steps" aria-label="' + esc(t.tab_calc) + '"><ol>' + nav + '</ol></nav>' +
      '<section class="card form">' + head + body + buttons + '</section>' +
      '<aside class="side"><section class="card" aria-live="polite"><h2>' + esc(t.res_title) + '</h2><div id="badge">' + badgeHTML(who, f, S.year) + '</div></section>' +
      '<section class="card"><h2>' + esc(t.tips_here) + '</h2>' + st.slice(0, 5).map(x => tipHTML(x, false)).join('') +
      '<div class="row"><button type="button" class="btn ghost small" data-act="alltips" data-cat="' + (st.length ? STEP_CATS[key][0] : '') + '">' + esc(t.all_tips.replace('{n}', count)) + '</button></div></section></aside></div>';
  }

  function tipListHTML() {
    const q = tipQuery.trim().toLowerCase();
    const all = TIPS.filter(x => !tipWho || x.who.includes(LETTER[tipWho]));
    const list = all.filter(x => (!tipCat || x.cat === tipCat) && (!q || (tip(x.id).join(' ') + ' ' + x.law).toLowerCase().includes(q)));
    return '<p class="note">' + esc(t.tips_count.replace('{n}', list.length).replace('{m}', TIPS.length)) + '</p>' +
      (list.length ? '<div class="tipgrid">' + list.map(x => tipHTML(x, true)).join('') + '</div>' : '<p class="empty">' + esc(t.tips_none) + '</p>');
  }
  function viewTips() {
    const seg = [''].concat(WHO).map(w => '<button type="button" data-act="tipwho" data-who="' + w + '" aria-pressed="' + (tipWho === w) + '">' + esc(w ? t['who_' + w] : t.for_all) + '</button>').join('');
    const cats = [''].concat(CATS).map(c => '<option value="' + c + '"' + (c === tipCat ? ' selected' : '') + '>' + esc(c ? t['cat_' + c] : t.cat_all) + '</option>').join('');
    return '<h1>' + esc(t.tips_title) + '</h1><p class="sub">' + esc(t.tips_sub) + '</p><div class="seg" role="group">' + seg + '</div>' +
      '<div class="filters"><select id="tipCat" data-s="tipcat" aria-label="' + esc(t.cat_all) + '">' + cats + '</select>' +
      '<input type="text" id="tipQ" data-s="tipq" value="' + esc(tipQuery) + '" placeholder="' + esc(t.tips_search) + '" aria-label="' + esc(t.tips_search) + '"></div>' +
      '<div id="tiplist">' + tipListHTML() + '</div><p class="note">' + esc(t.disclaimer) + '</p>';
  }

  function filesHTML() {
    if (!files.length) return '<p class="note">' + esc(t.files_none) + '</p>';
    return '<ul class="files">' + files.map((x, i) => '<li><span>' + esc(x.name) + ' <small>' + size(x.size) + '</small></span>' +
      '<button type="button" class="link" data-act="rm" data-i="' + i + '">' + esc(t.remove) + '</button></li>').join('') + '</ul>';
  }
  function viewDocs() {
    const list = t['d_' + S.who].map((label, i) => '<li><label class="check"><input type="checkbox" data-s="chk" data-i="' + i + '"' +
      (S.checks[S.who][i] ? ' checked' : '') + '><span>' + esc(label) + '</span></label></li>').join('');
    return '<h1>' + esc(t.docs_title) + '</h1><p class="sub">' + esc(t.docs_sub) + ' · ' + esc(t['who_' + S.who]) + '</p><div class="grid">' +
      '<section class="card"><ul class="checklist">' + list + '</ul></section>' +
      '<section class="card"><label class="btn ghost" for="fileIn">' + esc(t.attach) + '</label><input class="sr" type="file" id="fileIn" multiple>' +
      (msg ? '<p class="err">' + esc(msg) + '</p>' : '') + '<div id="files">' + filesHTML() + '</div>' +
      '<div class="row"><button type="button" class="btn" data-act="go" data-tab="send">' + esc(t.cta_send) + '</button></div></section></div>';
  }

  function viewSend() {
    const c = S.contact;
    const text = (k, auto) => '<label class="f" for="c_' + k + '"><span>' + esc(t['f_' + k]) + '</span><input type="text" id="c_' + k + '" data-s="c" data-k="' + k + '" autocomplete="' + auto + '" value="' + esc(c[k]) + '"></label>';
    const sel = (k, opts, lab) => '<label class="f" for="c_' + k + '"><span>' + esc(t['f_' + k]) + '</span><select id="c_' + k + '" data-s="c" data-k="' + k + '">' +
      opts.map(o => '<option value="' + o + '"' + (c[k] === o ? ' selected' : '') + '>' + esc(lab(o)) + '</option>').join('') + '</select></label>';
    const done = !pkg ? '' : '<section class="card done stack"><h2>' + esc(t.done_title) + '</h2><p>' + esc(t.done_file) + ': <b>' + esc(pkg.file) + '</b></p>' +
      '<div><b>' + esc(t.code_label) + '</b><div class="code" id="code">' + esc(pkg.code) + '</div></div>' +
      '<div class="row"><button type="button" class="btn ghost" data-act="copy">' + esc(t.copy) + '</button></div><p>' + esc(t.done_how) + '</p></section>';
    return '<h1>' + esc(t.send_title) + '</h1><p class="sub">' + esc(t.send_sub) + '</p><div class="grid"><section class="card">' +
      '<div class="fields">' + text('name', 'name') + text('contact', 'off') + sel('clang', Object.keys(LANGS), o => LANGS[o]) + sel('topic', TOPICS, o => t[o]) +
      '<label class="f wide" for="c_msg"><span>' + esc(t.f_msg) + '</span><textarea id="c_msg" data-s="c" data-k="msg">' + esc(c.msg) + '</textarea><small>' + esc(t.legal_note) + '</small></label></div>' +
      '</section><section class="stack"><div class="card stack">' +
      [0, 1, 2].map(i => '<label class="check"><input type="checkbox" data-s="consent" data-i="' + i + '"' + (consent[i] ? ' checked' : '') + '><span>' + esc(t['c' + (i + 1)]) + '</span></label>').join('') +
      '<div class="row"><button type="button" class="btn" data-act="make" id="makeBtn">' + esc(t.make) + '</button></div>' +
      (msg ? '<p class="err" role="alert">' + esc(msg) + '</p>' : '') + '</div>' + done + '</section></div>';
  }

  function viewPriv() {
    return '<h1>' + esc(t.p_title) + '</h1><div class="grid"><section class="card"><dl class="faq">' +
      t.p.map(([q, a]) => '<dt>' + esc(q) + '</dt><dd>' + esc(a) + '</dd>').join('') + '</dl>' +
      '<h2 class="gap" lang="de" dir="ltr">' + esc(t.imp_title) + '</h2><dl class="kv" lang="de" dir="ltr">' + t.imp.map(([a, b]) => '<dt>' + esc(a) + '</dt><dd>' + esc(b) + '</dd>').join('') + '</dl></section>' +
      '<section class="card stack"><label class="check"><input type="checkbox" data-s="remember"' + (S.remember ? ' checked' : '') + '><span>' + esc(t.remember) + '</span></label>' +
      '<div><button type="button" class="btn ghost" data-act="wipe">' + esc(t.wipe) + '</button></div>' + (msg ? '<p class="note info" role="status">' + esc(msg) + '</p>' : '') + '</section></div>';
  }

  function viewOpen() {
    const head = '<h1>' + esc(t.open_title) + '</h1><p class="sub">' + esc(t.open_sub) + '</p>';
    if (!opened) return head + '<section class="card"><div class="fields">' +
      '<label class="f" for="pkgFile"><span>' + esc(t.f_file) + '</span><input type="file" id="pkgFile" accept=".boochs"></label>' +
      '<label class="f" for="pkgCode"><span>' + esc(t.f_code) + '</span><input type="text" id="pkgCode" autocomplete="off" spellcheck="false"></label></div>' +
      '<div class="row"><button type="button" class="btn" data-act="open" id="openBtn">' + esc(t.open_btn) + '</button>' +
      '<button type="button" class="btn ghost" data-act="go" data-tab="calc">' + esc(t.back) + '</button></div>' +
      (msg ? '<p class="err" role="alert">' + esc(msg) + '</p>' : '') + '</section>';
    const p = opened, c = p.contact || {}, f = p.fields || {};
    const kv = pairs => '<dl class="kv">' + pairs.map(([a, b]) => '<dt>' + esc(a) + '</dt><dd>' + esc(b) + '</dd>').join('') + '</dl>';
    const val = k => { const type = TYPE[k]; return type === 'b' ? (f[k] ? t.yes : t.no) : Array.isArray(type) ? t[OPT[k](String(f[k] || type[0]))] : type === 'm' ? eur(parseNum(f[k])) : String(f[k] || '–'); };
    const defs = [].concat(...(STEPS[p.who] || []).map(g => g[1]));
    return head + '<div class="grid"><section class="stack">' +
      '<div class="card"><h2>' + esc(t.o_contact) + '</h2>' + kv([[t.f_name, c.name], [t.f_contact, c.contact], [t.f_clang, LANGS[c.clang] || c.clang], [t.f_topic, t[c.topic] || c.topic],
        [t.f_msg, c.msg || '–'], [t.o_created, new Date(p.created).toLocaleString(I.locale(S.lang))]]) + '</div>' +
      '<div class="card"><h2>' + esc(t.o_calc) + ' · ' + esc(t['who_' + p.who]) + '</h2>' + kv([[t.year, p.year]].concat(defs.map(k => [t['f_' + k], val(k)]))) + '</div>' +
      '<div class="card"><h2>' + esc(t.o_consent) + '</h2>' + kv([[t.o_created, new Date(p.consents.at).toLocaleString(I.locale(S.lang))]]) +
        (p.consents.de || p.consents.texts).map(x => '<p class="note">✓ ' + esc(x) + '</p>').join('') +
        (p.consents.de && p.consents.lang !== 'de' ? '<p class="note">' + esc(LANGS[p.consents.lang] || p.consents.lang) + ':</p>' + p.consents.texts.map(x => '<p class="note" dir="auto">' + esc(x) + '</p>').join('') : '') + '</div></section>' +
      '<section class="stack"><div class="card"><h2>' + esc(t.o_result) + '</h2>' + badgeHTML(p.who, f, p.year) + resultHTML(p.who, f, p.year, false) + '</div>' +
      '<div class="card"><h2>' + esc(t.o_docs) + '</h2>' + kv((t['d_' + p.who] || []).map((label, i) => [label, (p.docs || [])[i] ? t.have : t.missing])) + '</div>' +
      '<div class="card"><h2>' + esc(t.o_files) + '</h2>' + (p.files.length ? '<ul class="files">' + p.files.map((x, i) => '<li><span>' + esc(x.name) + ' <small>' + size(x.size) + '</small></span>' +
        '<button type="button" class="link" data-act="dl" data-i="' + i + '">' + esc(t.download) + '</button></li>').join('') + '</ul>' : '<p class="note">' + esc(t.files_none) + '</p>') + '</div>' +
      '<div class="row"><button type="button" class="btn ghost" data-act="close">' + esc(t.back) + '</button></div></section></div>';
  }

  const VIEWS = { calc: viewCalc, tips: viewTips, docs: viewDocs, send: viewSend, priv: viewPriv, open: viewOpen };
  function render() {
    t = Object.assign({}, I.T.de, I.T[S.lang]);
    const html = document.documentElement;
    html.lang = S.lang; html.dir = I.RTL.includes(S.lang) ? 'rtl' : 'ltr';
    $('#draft').textContent = t.draft; $('#local').textContent = t.local; $('#kanzleiLink').textContent = t.kanzlei_link; $('#langNote').textContent = t.lang_note || '';
    $('#lang').innerHTML = Object.keys(LANGS).map(l => '<option value="' + l + '"' + (l === S.lang ? ' selected' : '') + '>' + LANGS[l] + '</option>').join('');
    $('#tabs').innerHTML = TABS.map((k, i) => '<button type="button" data-tab="' + k + '"' + (tab === k ? ' aria-current="page"' : '') + '><span class="n">' + (i + 1) + '</span>' + esc(t['tab_' + k]) + '</button>').join('');
    $('#view').innerHTML = VIEWS[tab]();
  }
  function jump(k, whoLetters) {
    let who = S.who;
    if (!STEPS[who].some(g => g[1].includes(k))) who = WHO.find(w => (!whoLetters || whoLetters.includes(LETTER[w])) && STEPS[w].some(g => g[1].includes(k))) || who;
    const i = STEPS[who].findIndex(g => g[1].includes(k));
    if (i < 0) return;
    S.who = who; S.step[who] = i; save(); go('calc');
    const el = $('#f_' + k); if (el) { el.focus(); el.closest('.f').classList.add('open'); }
  }
  function go(next) { tab = next; msg = ''; render(); window.scrollTo(0, 0); }

  // ---------- Verschlüsselung: AES-256-GCM, Schlüssel aus dem Code über PBKDF2-SHA-256 ----------
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 Zeichen ohne 0/O/1/I
  function newCode() {
    const b = crypto.getRandomValues(new Uint8Array(20));
    return Array.from(b, x => ALPHA[x & 31]).join('').replace(/(.{4})(?=.)/g, '$1-');
  }
  const normCode = c => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');
  async function keyFrom(code, salt) {
    const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(normCode(code)), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: PBKDF2_ITER, hash: 'SHA-256' }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encrypt(text, code) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(code, salt), new TextEncoder().encode(text)));
    const out = new Uint8Array(8 + 16 + 12 + ct.length);
    out.set(new TextEncoder().encode(MAGIC)); out.set(salt, 8); out.set(iv, 24); out.set(ct, 36);
    return out;
  }
  async function decrypt(bytes, code) {
    if (new TextDecoder().decode(bytes.slice(0, 8)) !== MAGIC) throw new Error('magic');
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(24, 36) }, await keyFrom(code, bytes.slice(8, 24)), bytes.slice(36));
    return new TextDecoder().decode(pt);
  }
  function toB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function fromB64(b64) { const s = atob(b64), u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); return u8; }
  function download(data, name, type) {
    const url = URL.createObjectURL(new Blob([data], { type: type || 'application/octet-stream' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async function makePackage() {
    const c = S.contact;
    if (!c.name.trim() || !c.contact.trim() || consent.includes(false)) { msg = t.need; pkg = null; return render(); }
    const btn = $('#makeBtn'); btn.disabled = true; btn.textContent = t.making;
    const now = new Date().toISOString();
    const payload = { v: 2, app: 'Boochs One', created: now, lang: S.lang, who: S.who, year: S.year, fields: S.fields[S.who],
      docs: t['d_' + S.who].map((_, i) => !!S.checks[S.who][i]), contact: c,
      consents: { version: '2026-12', at: now, lang: S.lang, texts: [t.c1, t.c2, t.c3], de: [I.T.de.c1, I.T.de.c2, I.T.de.c3] }, files: [] };
    for (const x of files) payload.files.push({ name: x.name, type: x.type, size: x.size, data: toB64(new Uint8Array(await x.blob.arrayBuffer())) });
    const code = newCode(), file = 'Boochs-One_' + now.slice(0, 10) + '_' + now.slice(11, 19).replace(/:/g, '') + '.boochs';
    download(await encrypt(JSON.stringify(payload), code), file);
    pkg = { file, code }; msg = ''; render();
  }
  async function openPackage() {
    const file = $('#pkgFile').files[0], code = $('#pkgCode').value;
    if (!file || normCode(code).length < 8) { msg = t.bad; return render(); }
    const btn = $('#openBtn'); btn.disabled = true; btn.textContent = t.opening;
    try { opened = JSON.parse(await decrypt(new Uint8Array(await file.arrayBuffer()), code)); msg = ''; }
    catch (e) { opened = null; msg = t.bad; }
    render();
  }

  async function addFiles(list) {
    msg = '';
    for (const file of list) {
      if (files.reduce((s, x) => s + x.size, 0) + file.size > MAX_BYTES) { msg = t.too_big; break; }
      const rec = { id: Date.now() + '-' + Math.random().toString(36).slice(2), name: file.name, type: file.type, size: file.size, blob: file };
      files.push(rec);
      if (S.remember) await idb('readwrite', st => st.put(rec));
    }
    render();
  }

  // ---------- Ereignisse ----------
  $('#lang').addEventListener('change', e => { S.lang = e.target.value; msg = ''; save(); I.load(S.lang, render); });
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) go(b.dataset.tab); });
  $('#kanzleiLink').addEventListener('click', () => go('open'));

  function onEdit(e) {
    const el = e.target, s = el.dataset.s;
    if (!s) { if (el.id === 'fileIn' && e.type === 'change') { addFiles(Array.from(el.files)); } return; }
    const value = el.type === 'checkbox' ? el.checked : el.value;
    if (s === 'f') { S.fields[S.who][el.dataset.k] = value; $('#badge').innerHTML = badgeHTML(S.who, S.fields[S.who], S.year); }
    else if (s === 'year') { S.year = Number(value); save(); return render(); }
    else if (s === 'tipq') { tipQuery = value; $('#tiplist').innerHTML = tipListHTML(); return; }
    else if (s === 'tipcat') { tipCat = value; $('#tiplist').innerHTML = tipListHTML(); return; }
    else if (s === 'chk') S.checks[S.who][Number(el.dataset.i)] = value;
    else if (s === 'c') S.contact[el.dataset.k] = value;
    else if (s === 'consent') consent[Number(el.dataset.i)] = value;
    else if (s === 'remember') {
      S.remember = value;
      if (value) files.forEach(rec => idb('readwrite', st => st.put(rec))); else idb('readwrite', st => st.clear());
    }
    save();
  }
  $('#view').addEventListener('input', onEdit);
  $('#view').addEventListener('change', e => { if (e.target.type === 'file' || e.target.tagName === 'SELECT') onEdit(e); });

  $('#view').addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, i = Number(b.dataset.i);
    if (act === 'who') { S.who = b.dataset.who; save(); render(); }
    else if (act === 'step') { S.step[S.who] = i; save(); render(); window.scrollTo(0, 0); $('#view h1').setAttribute('tabindex', '-1'); $('#view h1').focus(); }
    else if (act === 'q') b.closest('.f').classList.toggle('open');
    else if (act === 'jump') jump(b.dataset.k, b.dataset.who);
    else if (act === 'tipwho') { tipWho = b.dataset.who; render(); }
    else if (act === 'alltips') { tipWho = S.who; tipCat = b.dataset.cat; tipQuery = ''; go('tips'); }
    else if (act === 'go') go(b.dataset.tab);
    else if (act === 'rm') { const [rec] = files.splice(i, 1); await idb('readwrite', st => st.delete(rec.id)); msg = ''; render(); }
    else if (act === 'make') makePackage();
    else if (act === 'open') openPackage();
    else if (act === 'close') { opened = null; go('calc'); }
    else if (act === 'dl') { const x = opened.files[i]; download(fromB64(x.data), x.name, x.type); }
    else if (act === 'copy') {
      try { await navigator.clipboard.writeText(pkg.code); } catch (err) { getSelection().selectAllChildren($('#code')); }
      b.textContent = t.copied;
    }
    else if (act === 'wipe') {
      if (!window.confirm(t.wipe_confirm)) return;
      const lang = S.lang;
      try { localStorage.removeItem(KEY); } catch (err) { /* s. o. */ }
      await idb('readwrite', st => st.clear());
      S = fresh(lang); files = []; consent = [false, false, false]; pkg = null; opened = null; msg = t.wiped; render();
    }
  });

  I.load(S.lang, render);
  idb('readonly', st => st.getAll()).then(list => { if (list && list.length) { files = list; if (tab === 'docs') render(); } });
})();
