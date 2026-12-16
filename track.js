/*
  Saytning o'z analitikasi: kim qayerdan keldi, saytda nima qildi.
  Hodisalar /api/track ga yuboriladi, panel: /admin
  - Odam haqiqiy harakat qilmaguncha (sichqoncha, teginish, scroll, klaviatura) hech narsa yuborilmaydi
  - Botlar, avtomatlar va ?notrack bilan kirgan qurilmalar hisoblanmaydi
  Sayt hech qachon shu skript sabab sinmasligi kerak: hamma joy try/catch ichida.
*/
(function () {
  'use strict';
  var W = window, D = document, N = navigator;
  W.TRK = { track: function () {}, ctx: function () { return {}; } };

  // === LOYIHA SOZLAMALARI ===
  var ENDPOINT = '/api/track';
  var CTA_SEL = '[data-trk-type="cta"],[data-tarif]';                 // modal ochuvchi / asosiy tugmalar
  var VIDEO_SEL = '.shield,.vcard .hit,[data-yt]';                      // video ijro tugmalari
  var CLICK_SEL = 'a,button,[role=button],summary,[data-trk],.tbtn,label.opt';
  var IGNORE_SEL = '#nextBtn,#prevBtn';                                 // hisoblanmaydigan tugmalar (anketa qadamlari form_step orqali)
  var MODAL_SEL = '#modal';                                             // anketa oynasi
  var FORM_SEL = '#leadForm';
  var STEP_SEL = '.fstep,fieldset,[data-step]';
  var AREAS = [['#modal', 'modal'], ['.fdl', 'sticky'], ['header', 'header'], ['footer', 'footer']];
  var LEAVE_AT = [15, 60, 180, 300, 600, 900, 1200, 1800];
  var BOT = /bot|crawl|spider|slurp|preview|lighthouse|headless|phantom|puppeteer|playwright|selenium|webdriver|vercel|screenshot|facebookexternalhit|telegrambot|whatsapp|python|curl|wget|httpclient|okhttp|go-http|axios|node-fetch|java\/|pingdom|uptime|gtmetrix|pagespeed|embedly|quora|slackbot|discordbot|skypeuripreview|vkshare|pinterest|linkedinbot|twitterbot|applebot|ahrefs|semrush|mj12|petalbot|bytespider|gptbot|claudebot|ccbot|amazonbot|yandex(bot|metrika|images)|bingpreview|google-inspectiontool|prerender/i;

  try {
    var ls = W.localStorage, ss = W.sessionStorage;
    var get = function (s, k) { try { return s.getItem(k); } catch (e) { return null; } };
    var set = function (s, k, v) { try { s.setItem(k, v); } catch (e) {} };
    var now = function () { return Date.now(); };
    var rnd = function (n) { var s = ''; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); };
    var clean = function (v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 120); };

    // --- kuzatilmaydiganlar ---
    var params = {};
    try { new URLSearchParams(location.search).forEach(function (v, k) { params[k] = v; }); } catch (e) {}
    if ('notrack' in params) set(ls, 'trk_off', params.notrack === '0' ? '0' : '1');
    if (get(ls, 'trk_off') === '1') return;
    if (BOT.test(N.userAgent || '') || N.webdriver) return;

    // --- identifikatorlar ---
    var ID = /^[a-z0-9]{8,40}$/;
    var vid = get(ls, 'trk_vid');
    if (!vid || !ID.test(vid)) { vid = rnd(20); set(ls, 'trk_vid', vid); }
    var pv = rnd(12);

    var ref = D.referrer || '', refHost = '';
    try { refHost = ref ? new URL(ref).host : ''; } catch (e) {}
    var internal = refHost && refHost === location.host;

    var sid = get(ss, 'trk_sid'), last = +get(ss, 'trk_last') || 0, ctx = null;
    try { ctx = JSON.parse(get(ss, 'trk_ctx') || 'null'); } catch (e) {}
    var freshUtm = params.utm_source && (!ctx || ctx.utm_source !== params.utm_source);
    if (!sid || !ID.test(sid) || now() - last > 30 * 60 * 1000 || freshUtm || !ctx) {
      sid = rnd(16);
      set(ss, 'trk_sid', sid);
      set(ss, 'trk_sec', '');
      set(ss, 'trk_steps', '');
      var extra = [];
      for (var k in params) if (!/^(utm_|lang$|notrack$)/.test(k)) extra.push(k + '=' + params[k]);
      ctx = {
        utm_source: clean(params.utm_source, 100), utm_medium: clean(params.utm_medium, 100),
        utm_campaign: clean(params.utm_campaign, 100), utm_content: clean(params.utm_content, 100),
        utm_term: clean(params.utm_term, 100), ref: internal ? '' : ref.slice(0, 300), q: extra.join('&').slice(0, 300)
      };
      // sayt ichidan (boshqa sahifadan) yangi sessiya: oldingi manba saqlanadi
      if (!ctx.utm_source && (internal || !ref) && !ctx.q) {
        try { var prev = JSON.parse(get(ls, 'trk_ctx_last') || 'null'); if (prev && internal) ctx = prev; } catch (e) {}
      }
      set(ss, 'trk_ctx', JSON.stringify(ctx));
      set(ls, 'trk_ctx_last', JSON.stringify(ctx));
    }
    var touch = function () { last = now(); set(ss, 'trk_last', String(last)); };
    touch();

    // --- navbat va yuborish ---
    var Q = [], human = false, timer = null;
    var URGENT = { cta: 1, telegram: 1, phone: 1, form_open: 1, form_submit: 1, video: 1 };
    function push(type, name, section, num, meta) {
      Q.push({ type: type, name: clean(name, 200), section: clean(section, 60), num: num == null ? null : Math.round(num), meta: meta || null, t: now() });
      if (Q.length > 400) Q.splice(0, Q.length - 400);
      if (URGENT[type]) flush(); else schedule();
    }
    function schedule() { if (!timer) timer = setTimeout(function () { timer = null; flush(); }, 2500); }
    function flush(beacon) {
      if (!human || !Q.length) return;
      while (Q.length) {
        var batch = Q.splice(0, 50), t = now();
        var body = JSON.stringify({
          vid: vid, sid: sid, path: location.pathname, ctx: ctx,
          ev: batch.map(function (e) { return { type: e.type, name: e.name, section: e.section, num: e.num, meta: e.meta, d: t - e.t }; })
        });
        var sent = false;
        try {
          if (beacon && N.sendBeacon) sent = N.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain' }));
        } catch (e) {}
        if (!sent) {
          try { fetch(ENDPOINT, { method: 'POST', body: body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(function () {}); } catch (e) {}
        }
      }
    }

    function areaOf(el) {
      try {
        var s = el.closest('section[id]');
        if (s) return s.id;
        for (var i = 0; i < AREAS.length; i++) if (el.closest(AREAS[i][0])) return AREAS[i][1];
      } catch (e) {}
      return '';
    }
    function nameOf(el) {
      var n = el.getAttribute('data-trk');
      if (n) return n;
      var card = el.closest('[data-trk-card]');
      if (card) return card.getAttribute('data-trk-card');
      var tx = clean(el.innerText || el.textContent, 90);
      if (/[a-zA-Zа-яА-Я0-9]/.test(tx)) return tx;
      return el.getAttribute('aria-label') || el.getAttribute('title') || tx || el.tagName.toLowerCase();
    }

    // --- haqiqiy odam harakati ---
    var lastAct = 0, videoOn = false, frameVideo = false;
    var HUMAN_EV = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown'];
    function onAct(e) {
      if (e && e.isTrusted === false) return;
      lastAct = now(); touch();
      if (!human) { human = true; flush(); }
    }
    HUMAN_EV.forEach(function (n) { W.addEventListener(n, onAct, { passive: true, capture: true }); });
    W.addEventListener('scroll', function () { if (human) { lastAct = now(); touch(); } }, { passive: true });

    function start() {
      push('pageview', D.title, '', null, { w: screen.width, h: screen.height, vw: innerWidth, lang: N.language || '', pv: pv });

      // bo'limlar: 25% ko'rinsa yoki ekran yarmini egallasa, sessiyada bir marta
      var seen = (get(ss, 'trk_sec') || '').split(',');
      if ('IntersectionObserver' in W) {
        var io = new IntersectionObserver(function (list) {
          list.forEach(function (en) {
            if (!en.isIntersecting) return;
            var id = en.target.id;
            if (seen.indexOf(id) >= 0) return;
            if (en.intersectionRatio >= 0.25 || en.intersectionRect.height >= innerHeight * 0.5) {
              seen.push(id); set(ss, 'trk_sec', seen.join(','));
              push('section', id, id);
              io.unobserve(en.target);
            }
          });
        }, { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] });
        [].forEach.call(D.querySelectorAll('section[id]'), function (s) { if (seen.indexOf(s.id) < 0) io.observe(s); });
      }

      // scroll chuqurligi
      var maxSc = 0, marks = [25, 50, 75, 100];
      function onScroll() {
        var h = Math.max(D.documentElement.scrollHeight, D.body ? D.body.scrollHeight : 0);
        var p = h > 0 ? Math.min(100, Math.round((W.scrollY + innerHeight) / h * 100)) : 0;
        if (p > maxSc) maxSc = p;
        while (marks.length && maxSc >= marks[0] - 1) { var m = marks.shift(); push('scroll', m + '%', '', m); }
      }
      W.addEventListener('scroll', onScroll, { passive: true });
      setTimeout(onScroll, 1500);

      // bosishlar
      var lastVideoClick = 0;
      D.addEventListener('click', function (e) {
        try {
          if (!e.isTrusted) return;
          var el = e.target.closest && e.target.closest(CLICK_SEL);
          if (!el) return;
          if (el.matches(IGNORE_SEL) || el.closest('label.opt')) return;   // anketa variantlari form_step orqali hisoblanadi
          var href = el.getAttribute('href') || '', type = 'click';
          var custom = el.getAttribute('data-trk-type');
          if (/^tel:/i.test(href)) type = 'phone';
          else if (/(^|\/\/)(t\.me|telegram\.me)\//i.test(href) || /^tg:/i.test(href)) type = 'telegram';
          else if (custom) type = custom;
          else if (el.matches(VIDEO_SEL)) type = 'video';
          else if (el.matches(CTA_SEL)) type = 'cta';
          else if (el.tagName === 'SUMMARY') { var det = el.parentNode; if (det && det.open) return; type = 'faq'; }
          var name = nameOf(el), sec = areaOf(el);
          if (type === 'video') lastVideoClick = now();
          if (type === 'cta' || type === 'telegram' || type === 'phone') set(ss, 'trk_cta', JSON.stringify({ n: name, s: sec }));
          push(type, name, sec);
          if (type === 'telegram' || type === 'phone') flush(true);
        } catch (er) {}
      }, true);

      // videolar: iframe ichiga bosish (window blur) va oddiy <video> ijrosi
      var frames = [];
      W.addEventListener('blur', function () {
        setTimeout(function () {
          var f = D.activeElement;
          if (!f || f.tagName !== 'IFRAME') return;
          frameVideo = true;
          if (frames.indexOf(f) >= 0 || now() - lastVideoClick < 4000) { frames.push(f); return; }
          frames.push(f);
          var nm = f.getAttribute('data-trk') || f.title || '';
          if (!nm) { try { nm = new URL(f.src).host; } catch (e) { nm = 'video'; } }
          push('video', nm, areaOf(f));
        }, 0);
      });
      W.addEventListener('focus', function () { frameVideo = false; });
      D.addEventListener('play', function () { videoOn = true; }, true);
      D.addEventListener('pause', function () { videoOn = false; }, true);
      D.addEventListener('ended', function () { videoOn = false; }, true);

      // anketa: ochilishi va qadamlari
      var modal = D.querySelector(MODAL_SEL), wasOpen = false;
      function isOpen() { return modal.classList.contains('is-open') || modal.classList.contains('open') || modal.getAttribute('aria-hidden') === 'false'; }
      if (modal && 'MutationObserver' in W) {
        new MutationObserver(function () {
          var o = isOpen();
          if (o && !wasOpen) {
            var c = {}; try { c = JSON.parse(get(ss, 'trk_cta') || '{}') || {}; } catch (e) {}
            push('form_open', c.n || 'Anketa', c.s || '');
          }
          wasOpen = o;
        }).observe(modal, { attributes: true, attributeFilter: ['class', 'aria-hidden', 'open'] });
      }
      var form = D.querySelector(FORM_SEL);
      if (form) {
        var done = (get(ss, 'trk_steps') || '').split(',');
        var onField = function (e) {
          try {
            var t = e.target;
            if (!t || !t.name || t.name === 'website' || t.classList.contains('hp')) return;
            if ((t.type === 'text' || t.type === 'tel' || t.tagName === 'TEXTAREA') && !String(t.value).trim()) return;
            var steps = [].slice.call(form.querySelectorAll(STEP_SEL));
            var st = t.closest(STEP_SEL), n = steps.indexOf(st) + 1;
            var key = n > 0 ? String(n) : t.name;
            if (done.indexOf(key) >= 0) return;
            done.push(key); set(ss, 'trk_steps', done.join(','));
            var h = st && st.querySelector('h3,h2,legend');
            push('form_step', (n > 0 ? n + '. ' : '') + clean(h ? h.textContent : t.name, 120), 'modal', n > 0 ? n : null);
          } catch (er) {}
        };
        form.addEventListener('change', onField, true);
        form.addEventListener('input', onField, true);
      }

      // faol vaqt: sahifa ko'rinib, oxirgi 30 s ichida harakat bo'lgan yoki video ko'rilayotgan vaqt
      var active = 0, next = 0;
      setInterval(function () {
        if (D.visibilityState !== 'visible') return;
        if (now() - lastAct < 30000 || videoOn || frameVideo) {
          active++;
          if (next < LEAVE_AT.length && active >= LEAVE_AT[next]) { next++; push('leave', '', '', active, { pv: pv, sc: maxSc }); }
        }
      }, 1000);
      var bye = function () { push('leave', '', '', active, { pv: pv, sc: maxSc }); flush(true); };
      D.addEventListener('visibilitychange', function () { if (D.visibilityState === 'hidden') bye(); });
      W.addEventListener('pagehide', bye);
    }

    W.TRK = {
      track: function (type, name, extra) {
        try {
          extra = extra || {};
          push(String(type), name || '', extra.section || '', extra.num, extra.meta);
          if (type === 'form_submit') flush(true);
        } catch (e) {}
      },
      ctx: function () {
        var c = {}; try { c = JSON.parse(get(ss, 'trk_cta') || '{}') || {}; } catch (e) {}
        return {
          vid: vid, sid: sid, utm_source: ctx.utm_source, utm_medium: ctx.utm_medium, utm_campaign: ctx.utm_campaign,
          utm_content: ctx.utm_content, utm_term: ctx.utm_term, ref: ctx.ref, q: ctx.q, cta: c.n || '', cta_section: c.s || '',
          lang: D.documentElement.lang || ''
        };
      }
    };

    var begun = false;
    function maybeStart() {
      if (begun || D.visibilityState !== 'visible' || D.prerendering) return;
      begun = true;
      if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
    }
    maybeStart();
    if (!begun) {
      D.addEventListener('visibilitychange', maybeStart);
      D.addEventListener('prerenderingchange', maybeStart);
    }
  } catch (e) {}
})();
