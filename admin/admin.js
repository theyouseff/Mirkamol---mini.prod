/* Panel interfeysi: vanilla JS, kutubxonasiz */
(function () {
  'use strict';

  // Panelga kirilgan qurilma saytda hisoblanmaydi (Sozlamalarda o'chirish mumkin)
  try { if (localStorage.getItem('trk_admin_allow') !== '1') localStorage.setItem('trk_off', '1'); } catch (e) {}

  var TZ = 5 * 3600000;
  var TABS = [
    ['overview', 'Umumiy', '<path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z"/>'],
    ['funnel', 'Voronka', '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>'],
    ['sources', 'Manbalar', '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.3 11l7.4-3.8M8.3 13l7.4 3.8"/>'],
    ['behavior', 'Xatti-harakat', '<path d="M5 3l14 7-6 2-2 6z"/>'],
    ['visits', 'Tashriflar', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.6.8 2.6 2.5 3 5.2"/>'],
    ['crm', 'CRM', '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>'],
    ['links', 'UTM havolalar', '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'],
    ['settings', 'Sozlamalar', '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>'],
  ];
  var RANGES = [['today', 'Bugun'], ['yesterday', 'Kecha'], ['7d', '7 kun'], ['30d', '30 kun'], ['90d', '90 kun'], ['all', 'Hammasi']];
  var TYPES = { cta: 'CTA tugma', telegram: 'Telegram', phone: 'Telefon', click: 'Bosish', faq: 'Ochildi', video: 'Video', form_open: 'Anketa', form_step: 'Anketa', form_submit: 'Anketa' };

  var S = { tab: 'overview', range: '7d', src: '', me: null, cfg: null, head: null, crm: { status: '', q: '' }, leadId: null, data: null };
  var app = document.getElementById('app');
  var reqId = 0, drawerReq = 0;

  // ===== yordamchilar =====
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
  function n(v) { return String(Math.round(+v || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function pc(a, b) { return b ? Math.round(a / b * 1000) / 10 : 0; }
  function pcs(a, b) { return b ? pc(a, b) + '%' : '—'; }
  function pad(x) { return String(x).padStart(2, '0'); }
  function dur(s) { s = Math.round(+s || 0); if (s < 60) return s + ' s'; var m = Math.floor(s / 60); if (m < 60) return m + ' daq ' + pad(s % 60) + ' s'; return Math.floor(m / 60) + ' soat ' + pad(m % 60) + ' daq'; }
  function mss(s) { s = Math.round(+s || 0); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60); }
  function loc(ts) { return new Date(new Date(ts).getTime() + TZ); }
  function dt(ts, full) {
    if (!ts) return '';
    var d = loc(ts), y = loc(Date.now()).getUTCFullYear();
    return pad(d.getUTCDate()) + '.' + pad(d.getUTCMonth() + 1) + (full || d.getUTCFullYear() !== y ? '.' + d.getUTCFullYear() : '') + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  }
  function statusOf(k) { return (S.cfg.statuses.filter(function (s) { return s.k === k; })[0]) || { k: k, name: k, color: '#8a8f99' }; }
  function phoneFmt(p) { var d = String(p || '').replace(/\D/g, ''); return d.length === 12 ? '+' + d.slice(0, 3) + ' ' + d.slice(3, 5) + ' ' + d.slice(5, 8) + ' ' + d.slice(8, 10) + ' ' + d.slice(10) : p || ''; }
  function bar(v, max) { return '<div class="bar"><i style="width:' + (max ? Math.max(0, Math.min(100, v / max * 100)) : 0) + '%"></i></div>'; }
  function empty(cols, t) { return '<tr><td class="empty" colspan="' + cols + '">' + esc(t || "Bu davrda ma'lumot yo'q") + '</td></tr>'; }
  function isOwner() { return S.me && S.me.role === 'owner'; }

  function toast(msg, bad) {
    var t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
    $('#toasts').appendChild(t); setTimeout(function () { t.remove(); }, 3200);
  }

  function api(a, params, body) {
    var qs = 'a=' + encodeURIComponent(a);
    params = params || {};
    Object.keys(params).forEach(function (k) { if (params[k] != null && params[k] !== '') qs += '&' + k + '=' + encodeURIComponent(params[k]); });
    var opt = { credentials: 'same-origin', headers: {} };
    if (body) { opt.method = 'POST'; opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return fetch('/api/admin?' + qs, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && a !== 'login') { showLogin(); throw new Error('auth'); }
        if (!r.ok) throw new Error(j.error || 'Xato: ' + r.status);
        return j;
      });
    }, function () { throw new Error("Internet aloqasini tekshiring"); });
  }
  function base() { return { range: S.range, src: S.src }; }

  // ===== holat: localStorage + URL hash =====
  function readState() {
    var st = {};
    try { st = JSON.parse(localStorage.getItem('adm_state') || '{}') || {}; } catch (e) {}
    var h = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (p) { var i = p.indexOf('='); if (i > 0) h[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1)); });
    var tab = h.tab || st.tab, range = h.range || st.range;
    if (TABS.some(function (t) { return t[0] === tab; })) S.tab = tab;
    if (RANGES.some(function (r) { return r[0] === range; })) S.range = range;
    S.src = h.src != null ? h.src : st.src || '';
    if (h.lead) S.leadId = parseInt(h.lead, 10) || null;
  }
  function saveState() {
    try { localStorage.setItem('adm_state', JSON.stringify({ tab: S.tab, range: S.range, src: S.src })); } catch (e) {}
    var h = '#tab=' + S.tab + '&range=' + S.range + (S.src ? '&src=' + encodeURIComponent(S.src) : '') + (S.leadId ? '&lead=' + S.leadId : '');
    try { history.replaceState(null, '', h); } catch (e) { location.hash = h; }
  }

  // ===== login =====
  function showLogin(msg) {
    S.me = null; closeDrawer(true);
    app.innerHTML = '<div class="login"><form id="lf" autocomplete="on"><h1>Panelga kirish</h1><p>Sayt analitikasi va arizalar</p>' +
      '<label class="fld"><span>Login</span><input class="inp" name="login" autocomplete="username" value="admin" required></label>' +
      '<label class="fld"><span>Parol</span><input class="inp" name="pass" type="password" autocomplete="current-password" required></label>' +
      '<p class="err" id="lerr">' + esc(msg || '') + '</p><button class="btn gold wide" type="submit">Kirish</button></form></div>';
    var f = $('#lf');
    setTimeout(function () { f.pass.focus(); }, 50);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var b = f.querySelector('button'); b.disabled = true; b.textContent = 'Tekshirilmoqda…';
      api('login', null, { login: f.login.value, pass: f.pass.value }).then(function (j) {
        S.me = { login: j.login, role: j.role }; S.cfg = j.config; shell();
      }).catch(function (er) {
        $('#lerr').textContent = er.message; b.disabled = false; b.textContent = 'Kirish';
      });
    });
  }

  // ===== karkas =====
  function shell() {
    var nav = TABS.map(function (t) {
      return '<button type="button" data-tab="' + t[0] + '"><svg viewBox="0 0 24 24">' + t[2] + '</svg>' + esc(t[1]) + (t[0] === 'crm' ? '<span class="badge" id="nb" hidden></span>' : '') + '</button>';
    }).join('');
    app.innerHTML = '<div class="shell"><aside class="side"><div class="brand">' + esc(S.cfg.siteName).replace(/(\S+)$/, '<span>$1</span>') + '</div><nav class="nav">' + nav + '</nav>' +
      '<div class="who"><span>Kirgan:</span><b>' + esc(S.me.login) + ' · ' + (isOwner() ? 'egasi' : 'yordamchi') + '</b><button class="btn sm" id="out" type="button">Chiqish</button></div></aside>' +
      '<main class="main"><div class="top"><h1 id="ttl"></h1><span class="live"><i></i><span id="online">0</span>&nbsp;hozir saytda</span>' +
      '<select class="sel" id="srcSel" aria-label="Manba"></select><div class="seg" id="rng">' +
      RANGES.map(function (r) { return '<button type="button" data-r="' + r[0] + '">' + r[1] + '</button>'; }).join('') + '</div></div>' +
      '<div id="view"></div></main></div><div class="drawer-bg" id="dbg"></div><aside class="drawer" id="drw" aria-hidden="true"></aside>';
    $$('.nav button').forEach(function (b) { b.addEventListener('click', function () { setTab(b.getAttribute('data-tab')); }); });
    $$('#rng button').forEach(function (b) { b.addEventListener('click', function () { S.range = b.getAttribute('data-r'); saveState(); load(); }); });
    $('#srcSel').addEventListener('change', function () { S.src = this.value; saveState(); load(); });
    $('#out').addEventListener('click', function () { api('logout', null, {}).then(function () { showLogin(); }, function () { showLogin(); }); });
    $('#dbg').addEventListener('click', function () { closeDrawer(); });
    load();
    if (S.leadId) openLead(S.leadId);
  }

  function setTab(t) {
    S.tab = t; saveState();
    var v = $('#view'); if (v) v.innerHTML = '';
    load();
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function paintTop() {
    $$('.nav button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === S.tab); });
    $$('#rng button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-r') === S.range); });
    var t = TABS.filter(function (x) { return x[0] === S.tab; })[0];
    $('#ttl').innerHTML = esc(t[1]) + (S.src ? '<small>Manba: ' + esc(S.src) + '</small>' : '');
    var hideTop = S.tab === 'settings';
    $('#srcSel').hidden = hideTop || S.tab === 'links'; $('#rng').hidden = hideTop;
  }

  function paintHead(h) {
    S.head = h;
    $('#online').textContent = n(h.online);
    var nb = $('#nb'); if (nb) { nb.hidden = !h.newLeads; nb.textContent = h.newLeads; }
    var sel = $('#srcSel');
    var has = !S.src || h.sources.some(function (s) { return s.name === S.src; });
    var opts = '<option value="">Barcha manbalar (' + n(h.total) + ')</option>' + h.sources.map(function (s) {
      return '<option value="' + esc(s.name) + '"' + (s.name === S.src ? ' selected' : '') + '>' + esc(s.name) + ' (' + n(s.n) + ')</option>';
    }).join('') + (has ? '' : '<option value="' + esc(S.src) + '" selected>' + esc(S.src) + ' (0)</option>');
    sel.innerHTML = opts;
  }

  // ===== yuklash =====
  var LOADERS = {
    overview: [function () { return api('overview', base()); }, renderOverview],
    funnel: [function () { return api('funnel', base()); }, renderFunnel],
    sources: [function () { return api('sources', base()); }, renderSources],
    behavior: [function () { return api('behavior', base()); }, renderBehavior],
    visits: [function () { return api('visits', base()); }, renderVisits],
    crm: [function () { return api('leads', { range: S.range, src: S.src, status: S.crm.status, q: S.crm.q }); }, renderCrm],
    links: [function () { return api('links', { range: S.range }); }, renderLinks],
    settings: [function () { return isOwner() ? api('users') : Promise.resolve(null); }, renderSettings],
  };

  function load(quiet) {
    if (!S.me) return;
    paintTop();
    var id = ++reqId, tab = S.tab, v = $('#view');
    if (!v.innerHTML) v.innerHTML = '<div class="card empty">Yuklanmoqda…</div>';
    else if (!quiet) v.classList.add('loading');
    api('head', { range: S.range }).then(function (h) { if (id === reqId) paintHead(h); }).catch(function () {});
    var L = LOADERS[tab];
    L[0]().then(function (d) {
      if (id !== reqId || tab !== S.tab) return; // eskirgan javob: chizilmaydi
      L[1](d);
    }).catch(function (e) {
      if (id !== reqId) return;
      v.classList.remove('loading');
      if (e.message !== 'auth') v.innerHTML = '<div class="card empty">' + esc(e.message) + '</div>';
    });
  }
  function view(html) {
    var v = $('#view'); v.classList.remove('loading'); v.innerHTML = html; return v;
  }

  // ===== 1. Umumiy =====
  function kpi(label, val, sub, hl) { return '<div class="kpi' + (hl ? ' hl' : '') + '"><span>' + esc(label) + '</span><b>' + val + '</b><small>' + sub + '</small></div>'; }
  function renderOverview(d) {
    var k = d.kpi;
    var html = '<div class="kpis">' +
      kpi('Tashrif buyuruvchilar', n(k.visitors), 'qaytib kelgan: ' + n(k.returning)) +
      kpi('Sessiyalar', n(k.sessions), "sahifa ko'rish: " + n(k.pageviews)) +
      kpi('Anketani ochdi', n(k.fo_people) + ' <small style="display:inline;font-size:13px">kishi</small>', 'jami ' + n(k.fo_times) + ' marta') +
      kpi('Arizalar', n(k.leads), 'konversiya: ' + k.conv + '%', true) +
      kpi("O'rtacha faol vaqt", dur(k.avg_t), 'mediana: ' + dur(k.med_t)) +
      kpi('Darhol chiqib ketdi', k.bounce + '%', '10 s dan kam va harakatsiz') + '</div>' +
      '<div class="card"><h2>Tashriflar va arizalar</h2><div class="sub">' + (d.hourly ? 'Soatlik' : 'Kunlik') + ', Toshkent vaqti</div>' +
      '<div class="legend"><span><i style="background:var(--gold)"></i>Tashrif buyuruvchilar</span><span><i style="background:var(--green)"></i>Arizalar</span></div>' +
      '<div class="chart" id="chart"></div></div>' +
      '<div class="grid g2"><div class="card"><h2>Mini voronka</h2><div class="sub">Sessiyalar bo\'yicha</div>' + fnRows(d.funnel, d.funnel[0].n) + '</div>' +
      '<div class="card"><h2>Top manbalar</h2><div class="sub">Sessiyalar soni bo\'yicha</div><div class="tw"><table><thead><tr><th>Manba</th><th class="num">Sessiya</th><th class="num">Kishi</th><th class="num">Ariza</th></tr></thead><tbody>' +
      (d.top.length ? d.top.map(function (r) { return '<tr class="click" data-src="' + esc(r.src) + '"><td>' + esc(r.src) + '</td><td class="num">' + n(r.sessions) + '</td><td class="num">' + n(r.people) + '</td><td class="num">' + n(r.leads) + '</td></tr>'; }).join('') : empty(4)) +
      '</tbody></table></div></div></div>';
    var v = view(html);
    chart($('#chart'), d.series, d.hourly);
    bindSrcRows(v);
  }
  function fnRows(rows, total) {
    return '<div class="fn">' + rows.map(function (r) {
      return '<div class="fn-row"><span title="' + esc(r.name) + '">' + esc(r.name) + '</span>' + bar(r.n, total) + '<b>' + n(r.n) + ' <small class="mute">' + pcs(r.n, total) + '</small></b></div>';
    }).join('') + '</div>';
  }
  function bindSrcRows(v) {
    $$('tr[data-src]', v).forEach(function (tr) {
      tr.addEventListener('click', function () { S.src = tr.getAttribute('data-src'); saveState(); load(); toast('Manba tanlandi: ' + S.src); });
    });
  }

  // SVG grafik: tashrif buyuruvchilar chizig'i + arizalar ustunlari (ikkinchi o'q)
  var lastChart = null;
  function nice(m) { if (m <= 4) return Math.max(1, Math.ceil(m)); var p = Math.pow(10, Math.floor(Math.log10(m))), f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
  function lbl(k, hourly, long) {
    var p = k.split('T'), d = p[0].split('-');
    if (hourly) return (long ? d[2] + '.' + d[1] + ' ' : '') + p[1] + ':00';
    return d[2] + '.' + d[1] + (long ? '.' + d[0] : '');
  }
  function chart(el, data, hourly) {
    if (!el) return;
    lastChart = [el, data, hourly];
    var W = el.clientWidth || 600, H = el.clientHeight || 260, L = 36, R = 30, T = 12, B = 26, P = 10;
    var cw = W - L - R, ch = H - T - B, len = data.length, iw = cw - 2 * P;
    if (!len) { el.innerHTML = '<div class="empty">Ma\'lumot yo\'q</div>'; return; }
    var mv = nice(Math.max.apply(null, data.map(function (x) { return x.v; })) || 1);
    var ml = nice(Math.max.apply(null, data.map(function (x) { return x.l; })) || 1);
    var step = len > 1 ? iw / (len - 1) : 0;
    var X = function (i) { return L + P + (len > 1 ? i * step : iw / 2); };
    var Y = function (v) { return T + ch - v / mv * ch; };
    var YL = function (v) { return T + ch - v / ml * ch; };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Grafik"><defs><linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8b04a" stop-opacity=".35"/><stop offset="1" stop-color="#e8b04a" stop-opacity="0"/></linearGradient></defs>';
    [0, .5, 1].forEach(function (f) {
      var y = T + ch - f * ch;
      s += '<line class="gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '"/>';
      if (mv * f % 1 === 0) s += '<text class="ax" x="' + (L - 8) + '" y="' + (y + 4) + '" text-anchor="end">' + n(mv * f) + '</text>';
      if (ml * f % 1 === 0) s += '<text class="ax" x="' + (W - R + 8) + '" y="' + (y + 4) + '" style="fill:#3ddc97;opacity:.75">' + n(ml * f) + '</text>';
    });
    var bw = Math.max(2, Math.min(16, (len > 1 ? step : cw) * .5));
    data.forEach(function (d, i) { if (d.l) s += '<rect x="' + (X(i) - bw / 2) + '" y="' + YL(d.l) + '" width="' + bw + '" height="' + (T + ch - YL(d.l)) + '" rx="2" fill="#3ddc97" opacity=".85"/>'; });
    var pts = data.map(function (d, i) { return X(i).toFixed(1) + ',' + Y(d.v).toFixed(1); });
    if (len > 1) {
      s += '<path d="M' + X(0) + ',' + (T + ch) + ' L' + pts.join(' L') + ' L' + X(len - 1) + ',' + (T + ch) + ' Z" fill="url(#gg)"/>';
      s += '<path d="M' + pts.join(' L') + '" fill="none" stroke="#e8b04a" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>';
    } else s += '<circle cx="' + X(0) + '" cy="' + Y(data[0].v) + '" r="4" fill="#e8b04a"/>';
    var every = Math.max(1, Math.ceil(len / Math.max(2, Math.floor(cw / 70))));
    data.forEach(function (d, i) { if (i % every === 0) s += '<text class="ax" x="' + X(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + lbl(d.k, hourly) + '</text>'; });
    s += '<line id="cx" x1="0" x2="0" y1="' + T + '" y2="' + (T + ch) + '" stroke="rgba(255,255,255,.25)" stroke-dasharray="3 3" style="display:none"/><circle id="cd" r="5" fill="#f6d27e" stroke="#1b1d21" stroke-width="2" style="display:none"/>';
    s += '<rect x="' + L + '" y="0" width="' + cw + '" height="' + H + '" fill="transparent" id="ch"/></svg><div class="ctip" id="ctip"></div>';
    el.innerHTML = s;
    var hit = $('#ch', el), tip = $('#ctip', el), cx = $('#cx', el), cd = $('#cd', el);
    function at(clientX) {
      var r = el.getBoundingClientRect(), x = (clientX - r.left) * (W / r.width);
      var i = len > 1 ? Math.round((x - L - P) / step) : 0; i = Math.max(0, Math.min(len - 1, i));
      var d = data[i];
      cx.setAttribute('x1', X(i)); cx.setAttribute('x2', X(i)); cx.style.display = '';
      cd.setAttribute('cx', X(i)); cd.setAttribute('cy', Y(d.v)); cd.style.display = '';
      tip.innerHTML = '<div class="mute">' + lbl(d.k, hourly, true) + '</div>Tashrif buyuruvchilar: <b>' + n(d.v) + '</b><br>Arizalar: <b style="color:#3ddc97">' + n(d.l) + '</b>';
      var px = X(i) / W * r.width; px = Math.max(80, Math.min(r.width - 80, px));
      tip.style.left = px + 'px'; tip.style.top = (Y(d.v) / H * r.height - 10) + 'px'; tip.classList.add('on');
    }
    function off() { tip.classList.remove('on'); cx.style.display = 'none'; cd.style.display = 'none'; }
    hit.addEventListener('mousemove', function (e) { at(e.clientX); });
    hit.addEventListener('mouseleave', off);
    hit.addEventListener('touchstart', function (e) { at(e.touches[0].clientX); }, { passive: true });
    hit.addEventListener('touchmove', function (e) { at(e.touches[0].clientX); }, { passive: true });
    hit.addEventListener('touchend', function () { setTimeout(off, 1800); });
  }
  var rz;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (lastChart && document.body.contains(lastChart[0])) chart.apply(null, lastChart); }, 150); });

  // ===== 2. Voronka =====
  function dropCell(prev, cur) {
    if (prev == null) return '<td></td>';
    var d = prev - cur;
    if (d > 0) return '<td class="num"><span class="drop">tushib qoldi −' + n(d) + ' (' + pc(d, prev) + '%)</span></td>';
    if (d < 0) return '<td class="num"><span class="rise">+' + n(-d) + ' tugma orqali</span></td>';
    return '<td class="num mute small">—</td>';
  }
  function renderFunnel(d) {
    var total = d.total;
    var rows = d.rows.map(function (r, i) {
      return '<tr><td>' + esc(r.name) + (r.section ? '' : '') + '</td><td class="num">' + n(r.n) + '</td><td style="width:28%">' + bar(r.n, total) + '</td><td class="num">' + pcs(r.n, total) + '</td>' + dropCell(i ? d.rows[i - 1].n : null, r.n) + '</tr>';
    }).join('');
    var st = d.steps, steps = [{ name: 'Anketani ochdi', n: st.opened }].concat(st.list.map(function (s) { return { name: s.name, n: s.n }; })).concat([{ name: 'Yubordi', n: st.submitted }]);
    var srows = steps.map(function (r, i) {
      return '<tr><td>' + esc(r.name) + '</td><td class="num">' + n(r.n) + '</td><td style="width:28%">' + bar(r.n, st.opened) + '</td><td class="num">' + pcs(r.n, st.opened) + '</td>' + dropCell(i ? steps[i - 1].n : null, r.n) + '</tr>';
    }).join('');
    var sc = d.scroll.map(function (s) { return { name: s.num + '% gacha', n: s.n }; });
    var crm = d.crm;
    var html = '<div class="card"><h2>Sayt voronkasi</h2><div class="sub">Sahifadagi bo\'limlar tartibida: nechta sessiya qaysi joygacha yetdi. «Tugma orqali» — tugma bosib pastroqqa sakrab o\'tganlar</div>' +
      '<div class="tw"><table><thead><tr><th>Bosqich</th><th class="num">Soni</th><th></th><th class="num">Kirganlardan</th><th class="num">Oldingi bosqichdan</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>' +
      '<div class="card"><h2>Anketa qadamlari</h2><div class="sub">Qaysi savolda to\'xtashyapti (anketani ochganlardan)</div><div class="tw"><table><thead><tr><th>Qadam</th><th class="num">Soni</th><th></th><th class="num">Ochganlardan</th><th class="num">Oldingi qadamdan</th></tr></thead><tbody>' +
      (st.opened || st.list.length ? srows : empty(5, "Bu davrda anketa ochilmagan")) + '</tbody></table></div></div>' +
      '<div class="grid g2"><div class="card"><h2>Scroll chuqurligi</h2><div class="sub">Sahifaning necha foizigacha tushishdi</div>' + fnRows(sc, total) + '</div>' +
      '<div class="card"><h2>CRM voronkasi</h2><div class="sub">Shu davrdagi arizalar qaysi bosqichga yetdi</div>' + fnRows(crm, crm[0].n) +
      '<div class="chips" style="margin:16px 0 0">' + d.statuses.map(function (s) { return '<span class="chip"><i style="background:' + esc(s.color) + '"></i>' + esc(s.name) + ' <b>' + n(s.n) + '</b></span>'; }).join('') + '</div></div></div>';
    view(html);
  }

  // ===== 3. Manbalar =====
  function renderSources(d) {
    var cn = d.crmNames, T = { sessions: 0, people: 0, price: 0, form: 0, fo: 0, leads: 0, crm: cn.map(function () { return 0; }), tw: 0 };
    var body = d.list.map(function (r) {
      T.sessions += r.sessions; T.people += r.people; T.price += r.price; T.form += r.form; T.fo += r.fo; T.leads += r.leads; T.tw += r.avg_t * r.sessions;
      r.crm.forEach(function (x, i) { T.crm[i] += x; });
      return '<tr class="click" data-src="' + esc(r.src) + '"><td>' + esc(r.src) + '</td><td class="num">' + n(r.sessions) + '</td><td class="num">' + n(r.people) + '</td><td class="num">' + pcs(r.price, r.sessions) + '</td><td class="num">' + pcs(r.form, r.sessions) +
        '</td><td class="num">' + n(r.fo) + '</td><td class="num"><b>' + n(r.leads) + '</b></td><td class="num">' + (r.people ? r.conv + '%' : '—') + '</td><td class="num">' + mss(r.avg_t) + '</td>' +
        r.crm.map(function (x) { return '<td class="num">' + n(x) + '</td>'; }).join('') + '</tr>';
    }).join('');
    var ok = T.sessions === d.total;
    var tot = d.list.length ? '<tr class="total"><td>Jami</td><td class="num">' + n(T.sessions) + '</td><td class="num">' + n(T.people) + '</td><td class="num">' + pcs(T.price, T.sessions) + '</td><td class="num">' + pcs(T.form, T.sessions) + '</td><td class="num">' + n(T.fo) +
      '</td><td class="num">' + n(T.leads) + '</td><td class="num">' + pcs(T.leads, T.people) + '</td><td class="num">' + mss(T.sessions ? T.tw / T.sessions : 0) + '</td>' + T.crm.map(function (x) { return '<td class="num">' + n(x) + '</td>'; }).join('') + '</tr>' : '';
    var html = '<div class="card"><h2>Manbalar</h2><div class="sub">Qatorni bossangiz — butun panel shu manba bo\'yicha ko\'rsatiladi. «Kishi» — alohida qurilmalar, konversiya = ariza / kishi</div>' +
      '<div class="tw"><table><thead><tr><th>Manba</th><th class="num">Sessiya</th><th class="num">Kishi</th><th class="num">Narxgacha</th><th class="num">Tariflargacha</th><th class="num">Anketa ochdi</th><th class="num">Arizalar</th><th class="num">Konversiya</th><th class="num">Faol vaqt</th>' +
      cn.map(function (x) { return '<th class="num">' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>' + (body || empty(9 + cn.length)) + tot + '</tbody></table></div>' +
      '<p class="check ' + (ok ? 'good' : 'bad') + '">' + (ok ? '✓ Manbalar bo\'yicha sessiyalar yig\'indisi jamiga teng: ' + n(d.total) : '✗ Yig\'indi (' + n(T.sessions) + ') jami sessiyalarga (' + n(d.total) + ') teng emas') + '</p></div>' +
      '<div class="grid g2"><div class="card"><h2>Kampaniyalar</h2><div class="sub">utm_campaign × utm_content (/go/kod?c=…&k=…)</div><div class="tw"><table><thead><tr><th>Manba</th><th>Kampaniya</th><th>Kontent</th><th class="num">Sessiya</th><th class="num">Kishi</th><th class="num">Ariza</th></tr></thead><tbody>' +
      (d.camps.length ? d.camps.map(function (r) { return '<tr><td>' + esc(r.src) + '</td><td>' + esc(r.camp || '—') + '</td><td>' + esc(r.cont || '—') + '</td><td class="num">' + n(r.sessions) + '</td><td class="num">' + n(r.people) + '</td><td class="num">' + n(r.leads) + '</td></tr>'; }).join('') : empty(6, "Kampaniyali havolalardan hali kirish yo'q")) +
      '</tbody></table></div></div><div class="card"><h2>Tashqi saytlar</h2><div class="sub">Qaysi saytdan bosib kelishdi (referrer)</div><div class="tw"><table><thead><tr><th>Sayt</th><th class="num">Sessiya</th><th class="num">Kishi</th></tr></thead><tbody>' +
      (d.refs.length ? d.refs.map(function (r) { return '<tr><td>' + esc(r.ref) + '</td><td class="num">' + n(r.sessions) + '</td><td class="num">' + n(r.people) + '</td></tr>'; }).join('') : empty(3)) + '</tbody></table></div></div></div>';
    bindSrcRows(view(html));
  }

  // ===== 4. Xatti-harakat =====
  function techCard(title, list, total) {
    return '<div class="card"><h2>' + esc(title) + '</h2><div class="tw"><table><tbody>' + (list.length ? list.map(function (r) {
      return '<tr><td>' + esc(r.v) + '</td><td style="width:40%">' + bar(r.n, total) + '</td><td class="num">' + n(r.n) + ' <span class="mute small">' + pcs(r.n, total) + '</span></td></tr>';
    }).join('') : empty(3)) + '</tbody></table></div></div>';
  }
  function renderBehavior(d) {
    var html = '<div class="card"><h2>Bo\'limlarga yetish</h2><div class="sub">Har bir bo\'limni ko\'rgan sessiyalar (jami ' + n(d.total) + ')</div>' + fnRows(d.sections, d.total) + '</div>' +
      '<div class="card"><h2>Videolar</h2><div class="sub">Qaysi video sharhlar ochildi</div><div class="tw"><table><thead><tr><th>Video</th><th>Bo\'lim</th><th class="num">Marta</th><th class="num">Kishi</th></tr></thead><tbody>' +
      (d.videos.length ? d.videos.map(function (r) { return '<tr><td>' + esc(r.name) + '</td><td class="mute">' + esc(r.section) + '</td><td class="num">' + n(r.n) + '</td><td class="num">' + n(r.people) + '</td></tr>'; }).join('') : empty(4)) + '</tbody></table></div></div>' +
      '<div class="card"><h2>Barcha bosishlar</h2><div class="sub">Tugmalar, havolalar, savollar, videolar</div><div class="tw"><table><thead><tr><th>Nima bosildi</th><th>Turi</th><th>Bo\'lim</th><th class="num">Marta</th><th class="num">Kishi</th></tr></thead><tbody>' +
      (d.clicks.length ? d.clicks.map(function (r) { return '<tr><td>' + esc(r.name) + '</td><td><span class="pill ' + esc(r.type) + '">' + esc(TYPES[r.type] || r.type) + '</span></td><td class="mute">' + esc(r.section) + '</td><td class="num">' + n(r.n) + '</td><td class="num">' + n(r.people) + '</td></tr>'; }).join('') : empty(5)) +
      '</tbody></table></div></div><div class="grid g4">' + techCard('Qurilma', d.tech.device, d.total) + techCard('Brauzer', d.tech.browser, d.total) + techCard('Tizim', d.tech.os, d.total) + techCard('Shahar', d.tech.city, d.total) + '</div>';
    view(html);
  }

  // ===== 5. Tashriflar =====
  function renderVisits(d) {
    var html = '<div class="card"><h2>Oxirgi tashriflar</h2><div class="sub">Oxirgi 300 sessiya, yangilari tepada</div><div class="tw"><table><thead><tr><th>Vaqt</th><th>Manba</th><th>Qayerdan</th><th>Kampaniya</th><th>Qurilma</th><th>Brauzer</th><th>Shahar</th><th class="num">Faol vaqt</th><th class="num">Scroll</th><th class="num">Bo\'limlar</th><th class="num">Bosish</th><th>Natija</th></tr></thead><tbody>' +
      (d.list.length ? d.list.map(function (s) {
        return '<tr><td class="nowrap">' + dt(s.t0) + '</td><td class="nowrap">' + esc(s.src) + '</td><td class="mute">' + esc(s.ref || '—') + '</td><td class="mute">' + esc(s.camp || '—') + '</td><td class="nowrap">' + esc(s.device) + ' <span class="mute small">' + esc(s.os) + '</span></td><td class="nowrap">' + esc(s.browser) +
          '</td><td class="nowrap">' + esc(s.city || '—') + '</td><td class="num">' + mss(s.t) + '</td><td class="num">' + (s.sc ? s.sc + '%' : '—') + '</td><td class="num">' +
          (s.secs.length ? '<span class="tip" tabindex="0" data-tip="' + esc(s.secs.join('\n')) + '">' + s.secs.length + '</span>' : '0') + '</td><td class="num">' + n(s.clicks) + '</td><td><span class="pill ' + esc(s.tone) + '">' + esc(s.res) + '</span></td></tr>';
      }).join('') : empty(12)) + '</tbody></table></div></div>';
    view(html);
  }

  // ===== 6. CRM =====
  var qTimer;
  function stSelect(l) {
    var st = statusOf(l.status);
    return '<select class="stsel" data-id="' + l.id + '" style="color:' + esc(st.color) + ';border-color:' + esc(st.color) + '" aria-label="Status">' +
      S.cfg.statuses.map(function (s) { return '<option value="' + esc(s.k) + '"' + (s.k === l.status ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select>';
  }
  function renderCrm(d) {
    var chips = '<button type="button" class="chip' + (S.crm.status ? '' : ' on') + '" data-st="">Hammasi <b>' + n(d.all) + '</b></button>' + d.counts.map(function (c) {
      var s = statusOf(c.k);
      return '<button type="button" class="chip' + (S.crm.status === c.k ? ' on' : '') + '" data-st="' + esc(c.k) + '"><i style="background:' + esc(s.color) + '"></i>' + esc(s.name) + ' <b>' + n(c.n) + '</b></button>';
    }).join('');
    var rows = d.list.map(function (l) {
      return '<tr class="click" data-id="' + l.id + '"><td class="mute">' + l.id + '</td><td class="nowrap">' + dt(l.ts) + '</td><td><b>' + esc(l.name) + '</b>' + (l.call_time ? '<div class="mute small">' + esc(l.call_time) + '</div>' : '') + '</td>' +
        '<td class="nowrap"><a href="tel:' + esc(l.phone) + '">' + esc(phoneFmt(l.phone)) + '</a></td><td>' + esc(l.src) + (l.utm_campaign ? '<div class="mute small">' + esc(l.utm_campaign) + (l.utm_content ? ' / ' + esc(l.utm_content) : '') + '</div>' : '') + '</td>' +
        '<td>' + esc(l.cta || (l.tarif ? 'Tarif: ' + l.tarif : '—')) + '</td><td>' + stSelect(l) + '</td><td><div class="clamp mute">' + esc(l.note || l.comment || '') + '</div></td></tr>';
    }).join('');
    var html = '<div class="chips" id="chips">' + chips + '</div><div class="toolbar"><input class="inp" id="cq" type="search" placeholder="Qidirish: ism, telefon yoki izoh" value="' + esc(S.crm.q) + '">' +
      '<button class="btn" type="button" id="csv">⬇ Excel (CSV)</button></div>' + (S.crm.q ? '<p class="mute small" style="margin:-6px 0 10px">Qidiruv barcha davrlar bo\'yicha</p>' : '') +
      '<div class="card"><div class="tw"><table><thead><tr><th>#</th><th>Vaqt</th><th>Ism</th><th>Telefon</th><th>Manba</th><th>Tugma</th><th>Status</th><th>Izoh</th></tr></thead><tbody>' +
      (rows || empty(8, S.crm.q ? 'Hech narsa topilmadi' : "Bu davrda ariza yo'q")) + '</tbody></table></div></div>';
    var v = view(html);
    $$('#chips [data-st]', v).forEach(function (b) { b.addEventListener('click', function () { S.crm.status = b.getAttribute('data-st'); load(); }); });
    var cq = $('#cq', v);
    cq.addEventListener('input', function () { clearTimeout(qTimer); qTimer = setTimeout(function () { S.crm.q = cq.value.trim(); load(true); setTimeout(function () { var x = $('#cq'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 0); }, 400); });
    $('#csv', v).addEventListener('click', function () {
      var p = { a: 'leads_csv', range: S.range, src: S.src, status: S.crm.status, q: S.crm.q }, qs = [];
      Object.keys(p).forEach(function (k) { if (p[k]) qs.push(k + '=' + encodeURIComponent(p[k])); });
      location.href = '/api/admin?' + qs.join('&');
    });
    $$('.stsel', v).forEach(function (s) {
      s.addEventListener('click', function (e) { e.stopPropagation(); });
      s.addEventListener('change', function () { setStatus(+s.getAttribute('data-id'), s.value); });
    });
    $$('tr[data-id]', v).forEach(function (tr) {
      tr.addEventListener('click', function (e) { if (e.target.closest('a,select')) return; openLead(+tr.getAttribute('data-id')); });
    });
  }
  function setStatus(id, st) {
    return api('lead_update', null, { id: id, status: st }).then(function () {
      toast('Status: ' + statusOf(st).name);
      if (S.tab === 'crm') load(true);
      if (S.leadId === id) openLead(id, true);
    }).catch(function (e) { if (e.message !== 'auth') toast(e.message, true); });
  }

  // ariza kartochkasi
  function closeDrawer(silent) {
    var d = $('#drw'); if (!d) return;
    d.classList.remove('on'); d.setAttribute('aria-hidden', 'true'); $('#dbg').classList.remove('on');
    if (S.leadId) { S.leadId = null; if (!silent) saveState(); }
  }
  function drawerOpen() { var d = $('#drw'); return d && d.classList.contains('on'); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && drawerOpen()) closeDrawer(); });

  function evLine(e) {
    switch (e.type) {
      case 'pageview': return 'Sahifani ochdi';
      case 'section': return '<span class="mute">Bo\'lim:</span> ' + esc(e.name);
      case 'scroll': return 'Sahifa oxirigacha tushdi';
      case 'form_open': return '<span class="pill cta">Anketani ochdi</span> ' + esc(e.name || '');
      case 'form_step': return '<span class="mute">Anketa:</span> ' + esc(e.name);
      case 'form_submit': return '<b class="good">✓ Anketani yubordi</b>';
      default: return '<span class="pill ' + esc(e.type) + '">' + esc(TYPES[e.type] || e.type) + '</span> ' + esc(e.name) + (e.section ? ' <span class="mute small">· ' + esc(e.section) + '</span>' : '');
    }
  }
  function openLead(id, keepScroll) {
    S.leadId = id; saveState();
    var d = $('#drw'), my = ++drawerReq, top = d.scrollTop;
    if (!drawerOpen()) { d.innerHTML = '<button class="x" type="button" aria-label="Yopish">×</button><p class="mute">Yuklanmoqda…</p>'; d.scrollTop = 0; }
    d.classList.add('on'); d.setAttribute('aria-hidden', 'false'); $('#dbg').classList.add('on');
    $('.x', d).onclick = function () { closeDrawer(); };
    api('lead', { id: id }).then(function (r) {
      if (my !== drawerReq || S.leadId !== id) return;
      var l = r.lead, st = statusOf(l.status), ans = l.answers || {}, labels = S.cfg.answerLabels;
      var keys = Object.keys(labels).concat(Object.keys(ans).filter(function (k) { return !labels[k]; }));
      var digits = String(l.phone || '').replace(/\D/g, '');
      var h = '<button class="x" type="button" aria-label="Yopish">×</button><h2>' + esc(l.name || 'Ismsiz') + '</h2>' +
        '<p class="mute">#' + l.id + ' · ' + esc(phoneFmt(l.phone)) + ' · ' + dt(l.ts, true) + '</p>' +
        '<div class="acts"><a class="btn gold" href="tel:+' + esc(digits) + '">📞 Qo\'ng\'iroq qilish</a><a class="btn" href="https://t.me/+' + esc(digits) + '" target="_blank" rel="noopener">Telegram</a></div>' +
        (l.call_time ? '<p class="mute" style="margin-top:10px">Qo\'ng\'iroq vaqti: <b>' + esc(l.call_time) + '</b></p>' : '') +
        (l.comment && l.comment !== ans.goal ? '<h3>Mijoz izohi</h3><div class="quote">' + esc(l.comment) + '</div>' : '') +
        '<h3>Status</h3><div class="stbtns">' + S.cfg.statuses.map(function (s) {
          return '<button type="button" data-st="' + esc(s.k) + '" class="' + (s.k === l.status ? 'on' : '') + '" style="' + (s.k === l.status ? 'background:' + esc(s.color) + ';border-color:' + esc(s.color) : 'border-color:' + esc(s.color) + '55') + '">' + esc(s.name) + '</button>';
        }).join('') + '</div>' +
        '<h3>Ichki izoh</h3><textarea class="inp" id="note" placeholder="Faqat jamoa ko\'radi">' + esc(l.note || '') + '</textarea><div class="acts" style="margin-top:8px"><button class="btn sm gold" type="button" id="saveNote">Izohni saqlash</button></div>' +
        '<h3>Anketa javoblari</h3><dl class="dl">' + keys.filter(function (k) { var v = ans[k]; return v != null && v !== '' && !(Array.isArray(v) && !v.length); }).map(function (k) {
          var v = ans[k]; return '<dt>' + esc(labels[k] || k) + '</dt><dd>' + (Array.isArray(v) ? v.map(function (x) { return '• ' + esc(x); }).join('<br>') : esc(v)) + '</dd>';
        }).join('') + '</dl>' +
        '<h3>Manba</h3><dl class="dl"><dt>Manba</dt><dd>' + esc(l.src || '—') + '</dd><dt>Bosilgan tugma</dt><dd>' + esc(l.cta || '—') + (l.cta_section ? ' <span class="mute small">· ' + esc(secName(l.cta_section)) + '</span>' : '') + '</dd>' +
        '<dt>Kampaniya</dt><dd>' + esc(l.utm_campaign || '—') + '</dd><dt>Kontent</dt><dd>' + esc(l.utm_content || '—') + '</dd>' +
        '<dt>Qayerdan</dt><dd>' + esc(l.ref_host || '—') + (l.q ? ' <span class="mute small">' + esc(l.q) + '</span>' : '') + '</dd>' +
        '<dt>Qurilma</dt><dd>' + esc([l.device, l.os, l.browser].filter(Boolean).join(' · ') || '—') + '</dd><dt>Shahar</dt><dd>' + esc([l.city, l.country].filter(Boolean).join(', ') || '—') + '</dd>' +
        '<dt>Telegram guruhga</dt><dd>' + (l.sheet_ok === true ? '<span class="good">✓ yetkazildi</span>' : l.sheet_ok === false ? '<span class="bad">✗ yetkazilmadi</span>' : '—') + '</dd></dl>' +
        '<h3>Mijozning saytdagi yo\'li</h3>' + pathHtml(r.path, l) +
        '<h3>O\'zgarishlar tarixi</h3><div class="log">' + (r.log.length ? r.log.map(function (g) { return '<div>' + dt(g.ts, true) + ' · <b>' + esc(g.who) + '</b> — ' + esc(g.detail || g.action) + '</div>'; }).join('') : '—') + '</div>' +
        (isOwner() ? '<div class="acts" style="margin-top:26px"><button class="btn red sm" type="button" id="delLead">Arizani o\'chirish (spam/sinov)</button></div>' : '');
      d.innerHTML = h;
      if (keepScroll) d.scrollTop = top;
      $('.x', d).onclick = function () { closeDrawer(); };
      $$('.stbtns button', d).forEach(function (b) { b.addEventListener('click', function () { var k = b.getAttribute('data-st'); if (k !== l.status) setStatus(l.id, k); }); });
      $('#saveNote', d).addEventListener('click', function () {
        var btn = this; btn.disabled = true;
        api('lead_update', null, { id: l.id, note: $('#note', d).value }).then(function () { toast('Izoh saqlandi'); if (S.tab === 'crm') load(true); openLead(l.id, true); })
          .catch(function (e) { btn.disabled = false; if (e.message !== 'auth') toast(e.message, true); });
      });
      var del = $('#delLead', d);
      if (del) del.addEventListener('click', function () {
        if (!confirm('#' + l.id + ' arizani butunlay o\'chirasizmi? Buni qaytarib bo\'lmaydi.')) return;
        api('lead_delete', null, { id: l.id }).then(function () { toast("Ariza o'chirildi"); closeDrawer(); if (S.tab === 'crm') load(true); }).catch(function (e) { toast(e.message, true); });
      });
    }).catch(function (e) {
      if (my !== drawerReq) return;
      if (e.message !== 'auth') d.innerHTML = '<button class="x" type="button" aria-label="Yopish">×</button><p class="bad">' + esc(e.message) + '</p>';
      var x = $('.x', d); if (x) x.onclick = function () { closeDrawer(); };
    });
  }
  function secName(id) {
    var s = S.cfg.sections.filter(function (x) { return x[0] === id; })[0];
    return s ? s[1] : (S.cfg.areas[id] || id);
  }
  function pathHtml(path, l) {
    if (!path.length) return '<p class="mute small">Saytdagi yo\'li topilmadi (kuzatuv ishga tushishidan oldingi ariza yoki brauzer kuzatuvni blokladi)</p>';
    var lt = new Date(l.ts).getTime();
    return '<div class="tl">' + path.map(function (s, i) {
      var t0 = new Date(s.t0).getTime(), mark = false;
      return '<div class="vs">' + (i + 1) + '-tashrif · ' + dt(s.t0) + ' · ' + esc(s.src || '') + (s.t ? ' · ' + mss(s.t) : '') + '</div>' +
        '<div class="ev"><em>+0:00</em><span>Kirdi · ' + esc(s.src || '') + '</span></div>' +
        s.ev.filter(function (e) { return e.type !== 'pageview' || s.ev.indexOf(e) > 0; }).map(function (e) {
          var t = new Date(e.ts).getTime(), extra = '';
          if (!mark && t > lt) { mark = true; extra = '<div class="ev"><em></em><span class="mute small">— ariza shu yerda tushdi —</span></div>'; }
          return extra + '<div class="ev"><em>+' + mss((t - t0) / 1000) + '</em><span>' + evLine(e) + '</span></div>';
        }).join('');
    }).join('') + '</div>';
  }

  // ===== 7. UTM havolalar =====
  var TR = { 'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'ғ': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'j', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'қ': 'q', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ў': 'o', 'ф': 'f', 'х': 'x', 'ҳ': 'h', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'sh', 'ъ': '', 'ы': 'i', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya' };
  function slug(s) {
    return String(s).toLowerCase().split('').map(function (c) { return TR[c] != null ? TR[c] : c; }).join('')
      .replace(/[ʻʼ'`’‘]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  }
  function copy(text) {
    function fb() { var t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (e) {} t.remove(); }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).catch(fb); else fb();
    toast('Nusxalandi: ' + text);
  }
  function linkUrl(code) {
    var c = localStorage.getItem('adm_c') || '', k = localStorage.getItem('adm_k') || '';
    var qs = [];
    if (c) qs.push('c=' + encodeURIComponent(c)); if (k) qs.push('k=' + encodeURIComponent(k));
    return location.origin + '/go/' + code + (qs.length ? '?' + qs.join('&') : '');
  }
  function linkRow(x, del) {
    return '<div class="link-row"><b>' + esc(x.name) + '</b><code data-code="' + esc(x.code) + '">' + esc(linkUrl(x.code)) + '</code><span class="mute small nowrap lstat">' + n(x.sessions) + ' sessiya · ' + n(x.leads) + ' ariza</span>' +
      '<button class="btn sm" type="button" data-copy="' + esc(x.code) + '">Nusxalash</button>' + (del ? '<button class="btn sm red" type="button" data-del="' + x.id + '">O\'chirish</button>' : '<span></span>') + '</div>';
  }
  function renderLinks(d) {
    var tidy = function (v) { return v.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 60); };
    var html = '<div class="card"><h2>Kampaniya va kontent</h2><div class="sub">Yozsangiz, pastdagi barcha havolalarga qo\'shiladi (?c=…&k=…). Masalan kampaniya: <b>dekabr</b>, kontent: <b>reels3</b>. Faqat lotin harf, raqam, - _ .</div>' +
      '<div class="row"><label class="fld"><span>Kampaniya (c)</span><input class="inp" id="lc" value="' + esc(localStorage.getItem('adm_c') || '') + '" maxlength="60"></label>' +
      '<label class="fld"><span>Kontent (k)</span><input class="inp" id="lk" value="' + esc(localStorage.getItem('adm_k') || '') + '" maxlength="60"></label></div></div>' +
      '<div class="card"><h2>Tayyor havolalar</h2><div class="sub">Reklamaga shu qisqa havolalarni qo\'ying — panel kim qayerdan kelganini o\'zi ajratadi. Raqamlar tanlangan davr bo\'yicha</div>' + d.presets.map(function (x) { return linkRow(x, false); }).join('') + '</div>' +
      '<div class="card"><h2>O\'zim qo\'shgan havolalar</h2><div class="sub">Masalan bloger, boshqa kanal yoki alohida post uchun</div>' +
      (d.list.length ? d.list.map(function (x) { return linkRow(x, isOwner()); }).join('') : '<p class="mute">Hali havola qo\'shilmagan</p>') +
      '<form id="lf2" class="row" style="margin-top:16px"><label class="fld"><span>Nomi (panelda shunday ko\'rinadi)</span><input class="inp" name="name" maxlength="60" placeholder="Masalan: Bloger Aziza"></label>' +
      '<label class="fld"><span>Kod (havola oxiri)</span><input class="inp" name="code" maxlength="40" placeholder="bloger-aziza"></label><button class="btn gold" type="submit">Link +</button></form></div>';
    var v = view(html);
    var upd = function () { $$('code[data-code]', v).forEach(function (c) { c.textContent = linkUrl(c.getAttribute('data-code')); }); };
    ['lc', 'lk'].forEach(function (id) {
      var el = $('#' + id, v);
      el.addEventListener('input', function () { var t = tidy(el.value); if (t !== el.value) el.value = t; localStorage.setItem(id === 'lc' ? 'adm_c' : 'adm_k', t); upd(); });
    });
    $$('[data-copy]', v).forEach(function (b) { b.addEventListener('click', function () { copy(linkUrl(b.getAttribute('data-copy'))); }); });
    $$('[data-del]', v).forEach(function (b) {
      b.addEventListener('click', function () {
        if (!confirm("Havolani o'chirasizmi? Eski statistika qoladi, lekin havola endi ishlamaydi.")) return;
        api('link_del', null, { id: +b.getAttribute('data-del') }).then(function () { toast("O'chirildi"); load(true); }).catch(function (e) { toast(e.message, true); });
      });
    });
    var f = $('#lf2', v), edited = false;
    f.code.addEventListener('input', function () { edited = !!f.code.value; });
    f.name.addEventListener('input', function () { if (!edited) f.code.value = slug(f.name.value); });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      api('link_add', null, { name: f.name.value, code: slug(f.code.value || f.name.value) }).then(function () { toast("Havola qo'shildi"); load(true); }).catch(function (er) { if (er.message !== 'auth') toast(er.message, true); });
    });
  }

  // ===== 8. Sozlamalar =====
  function renderSettings(u) {
    var off = localStorage.getItem('trk_off') === '1';
    var html = '<div class="card"><h2>Shu qurilma</h2><div class="sub">O\'zingiz va jamoa saytni ochganda statistika buzilmasligi uchun</div>' +
      '<label class="switch"><input type="checkbox" id="sw"' + (off ? ' checked' : '') + '><span><b>Bu qurilmani hisoblamaslik</b><br><span class="mute small">Yoqilgan bo\'lsa, shu brauzerdan saytga kirishlar statistikaga tushmaydi</span></span></label>' +
      (isOwner() ? '<div class="acts" style="margin-top:16px"><button class="btn red sm" type="button" id="devDel">Bu qurilmaning tashriflarini o\'chirish</button></div>' : '') +
      '<div class="note" style="margin-top:16px">Jamoa telefonlari uchun: har bir telefonda saytni bir marta <b>' + esc(location.origin) + '/?notrack</b> havolasi bilan oching — o\'sha telefon boshqa hisoblanmaydi. Qaytarish: <b>/?notrack=0</b></div></div>';
    if (u) {
      html += '<div class="card"><h2>Yordamchilar</h2><div class="sub">Yordamchi statistika va CRM\'ni ko\'radi, status/izoh o\'zgartiradi, havola qo\'sha oladi. Hech narsani o\'chira olmaydi</div>' +
        '<div class="tw"><table><thead><tr><th>Login</th><th>Qo\'shgan</th><th>Qachon</th><th></th></tr></thead><tbody>' +
        (u.list.length ? u.list.map(function (x) {
          return '<tr><td><b>' + esc(x.login) + '</b></td><td class="mute">' + esc(x.created_by || '') + '</td><td class="mute nowrap">' + dt(x.created_at, true) + '</td><td class="num nowrap"><button class="btn sm" type="button" data-pass="' + esc(x.login) + '">Parolni almashtirish</button> <button class="btn sm red" type="button" data-udel="' + esc(x.login) + '">O\'chirish</button></td></tr>';
        }).join('') : empty(4, "Yordamchi yo'q")) + '</tbody></table></div>' +
        '<form id="uf" class="row" style="margin-top:16px"><label class="fld"><span>Login</span><input class="inp" name="login" maxlength="30" placeholder="menejer" autocomplete="off"></label>' +
        '<label class="fld"><span>Parol (kamida 8 belgi)</span><input class="inp" name="pass" type="text" minlength="8" autocomplete="new-password"></label><button class="btn gold" type="submit">Qo\'shish</button></form></div>';
    }
    var v = view(html);
    $('#sw', v).addEventListener('change', function () {
      localStorage.setItem('trk_off', this.checked ? '1' : '0');
      localStorage.setItem('trk_admin_allow', this.checked ? '0' : '1');
      toast(this.checked ? 'Bu qurilma hisoblanmaydi' : 'Bu qurilma endi hisoblanadi');
    });
    var dd = $('#devDel', v);
    if (dd) dd.addEventListener('click', function () {
      var vid = localStorage.getItem('trk_vid');
      if (!vid) return toast("Bu qurilmadan hali tashrif yozilmagan");
      if (!confirm("Shu qurilmadan saytga qilingan barcha tashriflar statistikadan o'chiriladi. Davom etasizmi?")) return;
      api('device_del', null, { vid: vid }).then(function (r) { toast(n(r.deleted) + " ta yozuv o'chirildi"); }).catch(function (e) { toast(e.message, true); });
    });
    if (!u) return;
    $$('[data-pass]', v).forEach(function (b) {
      b.addEventListener('click', function () {
        var p = prompt(b.getAttribute('data-pass') + ' uchun yangi parol (kamida 8 belgi):');
        if (!p) return;
        api('user_pass', null, { login: b.getAttribute('data-pass'), pass: p }).then(function () { toast('Parol almashtirildi'); }).catch(function (e) { toast(e.message, true); });
      });
    });
    $$('[data-udel]', v).forEach(function (b) {
      b.addEventListener('click', function () {
        if (!confirm(b.getAttribute('data-udel') + " yordamchini o'chirasizmi? U darhol paneldan chiqariladi.")) return;
        api('user_del', null, { login: b.getAttribute('data-udel') }).then(function () { toast("O'chirildi"); load(true); }).catch(function (e) { toast(e.message, true); });
      });
    });
    var f = $('#uf', v);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      api('user_add', null, { login: f.login.value, pass: f.pass.value }).then(function () { toast("Yordamchi qo'shildi"); load(true); }).catch(function (er) { toast(er.message, true); });
    });
  }

  // ===== avto-yangilanish: har daqiqada =====
  setInterval(function () {
    if (!S.me || document.visibilityState !== 'visible' || drawerOpen()) return;
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    if (S.tab === 'settings' || S.tab === 'links') { api('head', { range: S.range }).then(paintHead).catch(function () {}); return; }
    load(true);
  }, 60000);

  // ===== start =====
  readState();
  api('me').then(function (j) { S.me = { login: j.login, role: j.role }; S.cfg = j.config; shell(); })
    .catch(function (e) { if (e.message !== 'auth') showLogin(e.message); });
})();
