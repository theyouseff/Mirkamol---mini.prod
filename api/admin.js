// Panel API: /api/admin?a=<amal>
import { q } from './_lib/db.js';
import { login, logout, session, hashPassword, AuthError } from './_lib/auth.js';
import { getQuery, readBody, sendJson, clip, tashkentTime, dropLinkCache } from './_lib/util.js';
import {
  PRESETS, DIRECT, SECTIONS, REMOVED_SECTIONS, AREAS, PRICE_SECTION, FORM_SECTION, STATUSES, CRM_FUNNEL,
  ANSWER_LABELS, TZ_OFFSET_H, SITE_NAME, SITE_URL,
} from './_lib/config.js';

class UErr extends Error { constructor(msg, code = 400) { super(msg); this.code = code; } }

const DAY = 86400000;
const OFF = TZ_OFFSET_H * 3600000;
const RANGES = ['today', 'yesterday', '7d', '30d', '90d', 'all'];
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`; // faqat config qiymatlari uchun
const ACT_TYPES = `'cta','telegram','phone','click','faq','video','form_open','form_step','form_submit'`;
const CLICK_TYPES = `'cta','telegram','phone','click','faq','video'`;
const HIDDEN = new Set(REMOVED_SECTIONS);
const LOCAL = `(ts AT TIME ZONE 'UTC' + interval '${TZ_OFFSET_H} hours')`;

function bounds(range) {
  const now = Date.now();
  const today = Math.floor((now + OFF) / DAY) * DAY - OFF;
  const r = RANGES.includes(range) ? range : '7d';
  const end = now + 60000;
  const map = {
    today: [today, end], yesterday: [today - DAY, today], '7d': [today - 6 * DAY, end],
    '30d': [today - 29 * DAY, end], '90d': [today - 89 * DAY, end], all: [Date.UTC(2020, 0, 1), end],
  };
  const [from, to] = map[r];
  return { range: r, from: new Date(from), to: new Date(to), hourly: r === 'today' || r === 'yesterday' };
}

function filt(c, { src = true } = {}) {
  const p = [c.from.toISOString(), c.to.toISOString()];
  let w = `ts >= $1 AND ts < $2`;
  if (src && c.src) { p.push(c.src); w += ` AND src = $${p.length}`; }
  return { w, p };
}

// Sessiyalar jadvali (CTE): har sessiya bitta qator
function SESS(w, extra = '') {
  return `e AS (SELECT * FROM events WHERE ${w}),
  lv AS (SELECT sid, meta->>'pv' AS pv, MAX(num) AS m FROM e WHERE type = 'leave' GROUP BY 1, 2),
  lt AS (SELECT sid, SUM(m)::int AS t FROM lv GROUP BY 1),
  s0 AS (SELECT sid, MIN(vid) vid, MIN(src) src, MIN(ts) t0, MAX(ts) t1,
    COUNT(*) FILTER (WHERE type IN (${ACT_TYPES}))::int acts,
    COUNT(*) FILTER (WHERE type IN (${CLICK_TYPES}))::int clicks,
    BOOL_OR(type = 'section' AND section = ${lit(PRICE_SECTION)}) price,
    BOOL_OR(type = 'section' AND section = ${lit(FORM_SECTION)}) form,
    BOOL_OR(type = 'form_open') fo, BOOL_OR(type = 'form_submit') fs,
    BOOL_OR(type = 'telegram') tg, BOOL_OR(type = 'phone') ph, BOOL_OR(type = 'video') vd,
    COALESCE(MAX(num) FILTER (WHERE type = 'scroll'), 0)::int sc,
    MIN(utm_campaign) camp, MIN(utm_content) cont, MIN(ref_host) ref, MIN(device) device,
    MIN(browser) browser, MIN(os) os, MIN(city) city, MIN(country) country ${extra}
    FROM e GROUP BY sid),
  s AS (SELECT s0.*, COALESCE(lt.t, 0) AS t FROM s0 LEFT JOIN lt USING (sid))`;
}

function stageLists() {
  return CRM_FUNNEL.map((f) => STATUSES.filter((s) => s.stage >= f.min).map((s) => s.k));
}

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const secName = (id) => (SECTIONS.find((s) => s[0] === id) || [])[1] || AREAS[id] || id || '';

function keyOf(t, hourly) {
  const d = new Date(t + OFF);
  const p = (n) => String(n).padStart(2, '0');
  const k = `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
  return hourly ? `${k}T${p(d.getUTCHours())}` : k;
}

// ===== amallar =====
async function head(c) {
  const [on, srcs, nl, links] = await Promise.all([
    q(`SELECT COUNT(DISTINCT sid)::int n FROM events WHERE ts > now() - interval '5 minutes'`),
    q(`SELECT src, COUNT(DISTINCT sid)::int n FROM events WHERE ts >= $1 AND ts < $2 GROUP BY src`, [c.from.toISOString(), c.to.toISOString()]),
    q(`SELECT COUNT(*)::int n FROM leads WHERE status = 'new'`),
    q(`SELECT name FROM utm_links ORDER BY name`),
  ]);
  const cnt = new Map(srcs.map((r) => [r.src, r.n]));
  const out = [], seen = new Set();
  const add = (name, kind) => { if (!name || seen.has(name)) return; seen.add(name); out.push({ name, n: cnt.get(name) || 0, kind }); };
  PRESETS.forEach((p) => add(p.name, 'preset'));
  add(DIRECT, 'direct');
  links.forEach((l) => add(l.name, 'link'));
  srcs.filter((r) => !seen.has(r.src)).sort((a, b) => b.n - a.n).forEach((r) => add(r.src, 'other'));
  const total = srcs.reduce((a, r) => a + r.n, 0);
  return { online: on[0].n, sources: out, total, newLeads: nl[0].n };
}

async function overview(c) {
  const f = filt(c);
  const lf = filt(c);
  const fmt = c.hourly ? `'YYYY-MM-DD"T"HH24'` : `'YYYY-MM-DD'`;
  const unit = c.hourly ? 'hour' : 'day';
  const [main, ev, ret, leads, sv, sl, top, topL] = await Promise.all([
    q(`WITH ${SESS(f.w)} SELECT COUNT(*)::int sessions, COUNT(DISTINCT vid)::int visitors,
        COALESCE(ROUND(AVG(t)), 0)::int avg_t,
        COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY t), 0)::int med_t,
        COUNT(*) FILTER (WHERE t < 10 AND acts = 0)::int bounce,
        COUNT(*) FILTER (WHERE price)::int price, COUNT(*) FILTER (WHERE form)::int form,
        COUNT(*) FILTER (WHERE fo)::int fo, COUNT(*) FILTER (WHERE fs)::int fs FROM s`, f.p),
    q(`SELECT COUNT(*) FILTER (WHERE type = 'pageview')::int pv, COUNT(*) FILTER (WHERE type = 'form_open')::int fo_times,
        COUNT(DISTINCT vid) FILTER (WHERE type = 'form_open')::int fo_people FROM events WHERE ${f.w}`, f.p),
    q(`WITH v AS (SELECT vid, COUNT(DISTINCT sid) n FROM events WHERE ${f.w} GROUP BY vid)
       SELECT COUNT(*) FILTER (WHERE n > 1 OR EXISTS (SELECT 1 FROM events x WHERE x.vid = v.vid AND x.ts < $1))::int r FROM v`, f.p),
    q(`SELECT COUNT(*)::int n FROM leads WHERE ${lf.w}`, lf.p),
    q(`SELECT to_char(date_trunc('${unit}', ${LOCAL}), ${fmt}) k, COUNT(DISTINCT vid)::int v FROM events WHERE ${f.w} GROUP BY 1`, f.p),
    q(`SELECT to_char(date_trunc('${unit}', ${LOCAL}), ${fmt}) k, COUNT(*)::int l FROM leads WHERE ${lf.w} GROUP BY 1`, lf.p),
    q(`WITH ${SESS(f.w)} SELECT src, COUNT(*)::int sessions, COUNT(DISTINCT vid)::int people FROM s GROUP BY src ORDER BY 2 DESC LIMIT 8`, f.p),
    q(`SELECT src, COUNT(*)::int n FROM leads WHERE ${lf.w} GROUP BY src`, lf.p),
  ]);
  const m = main[0];
  // grafik: bo'sh nuqtalar 0
  const vm = new Map(sv.map((r) => [r.k, r.v])), lm = new Map(sl.map((r) => [r.k, r.l]));
  const step = c.hourly ? 3600000 : DAY;
  let start = c.from.getTime();
  if (c.range === 'all') {
    const keys = [...vm.keys(), ...lm.keys()].sort();
    start = keys.length ? Date.parse(keys[0] + 'T00:00:00Z') - OFF : Math.floor((Date.now() + OFF) / DAY) * DAY - OFF;
  }
  const stop = Math.min(c.to.getTime() - 60000, Date.now());
  const series = [];
  for (let t = start; t <= stop && series.length < 2000; t += step) {
    const k = keyOf(t, c.hourly);
    series.push({ k, v: vm.get(k) || 0, l: lm.get(k) || 0 });
  }
  const tl = new Map(topL.map((r) => [r.src, r.n]));
  return {
    kpi: {
      visitors: m.visitors, returning: ret[0].r, sessions: m.sessions, pageviews: ev[0].pv, leads: leads[0].n,
      fo_people: ev[0].fo_people, fo_times: ev[0].fo_times, conv: pct(leads[0].n, m.visitors),
      avg_t: m.avg_t, med_t: m.med_t, bounce: pct(m.bounce, m.sessions),
    },
    series, hourly: c.hourly,
    funnel: [
      { name: 'Saytga kirdi', n: m.sessions },
      { name: secName(PRICE_SECTION) + 'ni ko\'rdi', n: m.price },
      { name: secName(FORM_SECTION) + 'ni ko\'rdi', n: m.form },
      { name: 'Anketani ochdi', n: m.fo },
      { name: 'Anketani yubordi', n: m.fs },
    ],
    top: top.map((r) => ({ ...r, leads: tl.get(r.src) || 0 })),
  };
}

async function funnel(c) {
  const f = filt(c);
  const [main, secs, steps, scroll, st, leads] = await Promise.all([
    q(`WITH ${SESS(f.w)} SELECT COUNT(*)::int sessions, COUNT(*) FILTER (WHERE fo)::int fo, COUNT(*) FILTER (WHERE fs)::int fs FROM s`, f.p),
    q(`SELECT section, COUNT(DISTINCT sid)::int n FROM events WHERE ${f.w} AND type = 'section' GROUP BY section`, f.p),
    q(`SELECT num, MAX(name) AS name, COUNT(DISTINCT sid)::int n FROM events WHERE ${f.w} AND type = 'form_step' AND num IS NOT NULL GROUP BY num ORDER BY num`, f.p),
    q(`SELECT num, COUNT(DISTINCT sid)::int n FROM events WHERE ${f.w} AND type = 'scroll' GROUP BY num ORDER BY num`, f.p),
    q(`SELECT status, COUNT(*)::int n FROM leads WHERE ${f.w} GROUP BY status`, f.p),
    q(`SELECT COUNT(*)::int n FROM leads WHERE ${f.w}`, f.p),
  ]);
  const m = main[0];
  const sm = new Map(secs.map((r) => [r.section, r.n]));
  const rows = [{ key: 'enter', name: 'Saytga kirdi', n: m.sessions }];
  SECTIONS.forEach(([id, name]) => { if (!HIDDEN.has(id)) rows.push({ key: id, name, n: sm.get(id) || 0, section: true }); });
  rows.push({ key: 'form_open', name: 'Anketani ochdi', n: m.fo });
  rows.push({ key: 'form_submit', name: 'Anketani yubordi', n: m.fs });
  rows.push({ key: 'lead', name: "CRM'ga ariza tushdi", n: leads[0].n });
  const stm = new Map(st.map((r) => [r.status, r.n]));
  const stages = stageLists();
  return {
    total: m.sessions,
    rows,
    steps: { opened: m.fo, list: steps, submitted: m.fs },
    scroll: [25, 50, 75, 100].map((n) => ({ num: n, n: (scroll.find((r) => r.num === n) || {}).n || 0 })),
    statuses: STATUSES.map((s) => ({ k: s.k, name: s.name, color: s.color, n: stm.get(s.k) || 0 })),
    crm: [{ name: 'Ariza', n: leads[0].n }].concat(CRM_FUNNEL.map((fn, i) => ({ name: fn.name, n: stages[i].reduce((a, k) => a + (stm.get(k) || 0), 0) }))),
  };
}

async function sources(c) {
  const f = filt(c);
  const stages = stageLists();
  const lp = [...f.p, ...stages];
  const sx = stages.map((_, i) => `COUNT(*) FILTER (WHERE status = ANY($${f.p.length + i + 1}))::int s${i}`).join(', ');
  const [rows, lrows, camps, lcamps, refs, tot] = await Promise.all([
    q(`WITH ${SESS(f.w)} SELECT src, COUNT(*)::int sessions, COUNT(DISTINCT vid)::int people,
        COUNT(*) FILTER (WHERE price)::int price, COUNT(*) FILTER (WHERE form)::int form,
        COUNT(*) FILTER (WHERE fo)::int fo, COALESCE(ROUND(AVG(t)), 0)::int avg_t
        FROM s GROUP BY src ORDER BY sessions DESC`, f.p),
    q(`SELECT src, COUNT(*)::int n, ${sx} FROM leads WHERE ${f.w} GROUP BY src`, lp),
    q(`WITH ${SESS(f.w)} SELECT src, camp, cont, COUNT(*)::int sessions, COUNT(DISTINCT vid)::int people
        FROM s WHERE camp IS NOT NULL OR cont IS NOT NULL GROUP BY 1, 2, 3 ORDER BY sessions DESC LIMIT 200`, f.p),
    q(`SELECT src, utm_campaign camp, utm_content cont, COUNT(*)::int n FROM leads WHERE ${f.w} AND (utm_campaign IS NOT NULL OR utm_content IS NOT NULL) GROUP BY 1, 2, 3`, f.p),
    q(`WITH ${SESS(f.w)} SELECT ref, COUNT(*)::int sessions, COUNT(DISTINCT vid)::int people FROM s WHERE ref IS NOT NULL GROUP BY ref ORDER BY 2 DESC LIMIT 100`, f.p),
    q(`SELECT COUNT(DISTINCT sid)::int n FROM events WHERE ${f.w}`, f.p),
  ]);
  const lm = new Map(lrows.map((r) => [r.src, r]));
  const list = rows.map((r) => {
    const l = lm.get(r.src) || { n: 0 };
    lm.delete(r.src);
    return { ...r, leads: l.n, conv: pct(l.n, r.people), crm: stages.map((_, i) => l['s' + i] || 0) };
  });
  // arizasi bor, lekin shu davrda tashrifi yo'q manbalar
  for (const [src, l] of lm) list.push({ src, sessions: 0, people: 0, price: 0, form: 0, fo: 0, avg_t: 0, leads: l.n, conv: 0, crm: stages.map((_, i) => l['s' + i] || 0) });
  const key = (a, b, c2) => `${a}|${b || ''}|${c2 || ''}`;
  const lc = new Map(lcamps.map((r) => [key(r.src, r.camp, r.cont), r.n]));
  return {
    list, total: tot[0].n, crmNames: CRM_FUNNEL.map((x) => x.name),
    camps: camps.map((r) => ({ ...r, leads: lc.get(key(r.src, r.camp, r.cont)) || 0 })),
    refs,
  };
}

async function behavior(c) {
  const f = filt(c);
  const [main, secs, vids, clicks, tech] = await Promise.all([
    q(`SELECT COUNT(DISTINCT sid)::int n FROM events WHERE ${f.w}`, f.p),
    q(`SELECT section, COUNT(DISTINCT sid)::int n FROM events WHERE ${f.w} AND type = 'section' GROUP BY section`, f.p),
    q(`SELECT name, section, COUNT(*)::int n, COUNT(DISTINCT vid)::int people FROM events WHERE ${f.w} AND type = 'video' GROUP BY 1, 2 ORDER BY n DESC LIMIT 100`, f.p),
    q(`SELECT name, type, section, COUNT(*)::int n, COUNT(DISTINCT vid)::int people FROM events WHERE ${f.w} AND type IN (${CLICK_TYPES}) GROUP BY 1, 2, 3 ORDER BY n DESC LIMIT 300`, f.p),
    q(`WITH ${SESS(f.w)}
        SELECT 'device' k, device v, COUNT(*)::int n FROM s GROUP BY 2
        UNION ALL SELECT 'browser', browser, COUNT(*)::int FROM s GROUP BY 2
        UNION ALL SELECT 'os', os, COUNT(*)::int FROM s GROUP BY 2
        UNION ALL SELECT 'city', COALESCE(city, country), COUNT(*)::int FROM s GROUP BY 2`, f.p),
  ]);
  const total = main[0].n;
  const sm = new Map(secs.map((r) => [r.section, r.n]));
  const t = { device: [], browser: [], os: [], city: [] };
  tech.forEach((r) => t[r.k].push({ v: r.v || "Noma'lum", n: r.n }));
  Object.values(t).forEach((a) => a.sort((x, y) => y.n - x.n));
  t.city = t.city.slice(0, 30);
  return {
    total,
    sections: SECTIONS.filter(([id]) => !HIDDEN.has(id)).map(([id, name]) => ({ id, name, n: sm.get(id) || 0, p: pct(sm.get(id) || 0, total) })),
    videos: vids.map((r) => ({ ...r, section: secName(r.section) })),
    clicks: clicks.filter((r) => !HIDDEN.has(r.section)).map((r) => ({ ...r, section: secName(r.section) })),
    tech: t,
  };
}

function outcome(s) {
  if (s.fs) return ['Anketa yubordi', 'good'];
  if (s.tg) return ["Telegram'ga o'tdi", 'good'];
  if (s.ph) return ["Qo'ng'iroq qildi", 'good'];
  if (s.fo) return ['Anketani ochdi', 'warm'];
  if (s.form) return ['Tariflarni ko\'rdi', 'warm'];
  if (s.price) return ['Narxni ko\'rdi', 'warm'];
  if (s.vd) return ['Video ko\'rdi', 'mid'];
  if (s.t >= 60) return ['Qiziqib o\'qidi', 'mid'];
  if (s.t < 10 && !s.acts) return ['Darhol chiqdi', 'bad'];
  return ["Ko'rib chiqdi", 'mid'];
}

async function visits(c) {
  const f = filt(c);
  const rows = await q(`WITH ${SESS(f.w, `, ARRAY_AGG(DISTINCT section) FILTER (WHERE type = 'section') secs`)}
    SELECT * FROM s ORDER BY t0 DESC LIMIT 300`, f.p);
  return {
    list: rows.map((s) => {
      const [res, tone] = outcome(s);
      const secs = (s.secs || []).filter((x) => !HIDDEN.has(x));
      const order = SECTIONS.map((x) => x[0]);
      secs.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      return {
        sid: s.sid, vid: s.vid, t0: s.t0, src: s.src, ref: s.ref, camp: [s.camp, s.cont].filter(Boolean).join(' / '),
        device: s.device, browser: s.browser, os: s.os, city: s.city || s.country, t: s.t, sc: s.sc, clicks: s.clicks,
        secs: secs.map(secName), res, tone,
      };
    }),
  };
}

function leadWhere(c, query, withStatus) {
  const p = [];
  const w = [];
  const s = String(query.q || '').trim().slice(0, 80);
  if (s) {
    p.push('%' + s.replace(/[%_\\]/g, '\\$&') + '%');
    let cond = `(name ILIKE $${p.length} OR note ILIKE $${p.length} OR comment ILIKE $${p.length})`;
    const d = s.replace(/\D/g, '');
    if (d.length >= 3) { p.push('%' + d + '%'); cond = `(${cond.slice(1, -1)} OR phone_digits LIKE $${p.length})`; }
    w.push(cond);
  } else {
    p.push(c.from.toISOString(), c.to.toISOString());
    w.push(`ts >= $1 AND ts < $2`);
  }
  if (c.src) { p.push(c.src); w.push(`src = $${p.length}`); }
  if (withStatus && query.status && STATUSES.some((x) => x.k === query.status)) { p.push(query.status); w.push(`status = $${p.length}`); }
  return { w: w.join(' AND ') || 'TRUE', p };
}

async function leads(c, query) {
  const a = leadWhere(c, query, true), b = leadWhere(c, query, false);
  const [list, cnt] = await Promise.all([
    q(`SELECT id, ts, status, name, phone, call_time, comment, src, utm_campaign, utm_content, cta, note, sheet_ok, answers->>'tarif' AS tarif
       FROM leads WHERE ${a.w} ORDER BY ts DESC LIMIT 500`, a.p),
    q(`SELECT status, COUNT(*)::int n FROM leads WHERE ${b.w} GROUP BY status`, b.p),
  ]);
  const cm = new Map(cnt.map((r) => [r.status, r.n]));
  return { list, counts: STATUSES.map((s) => ({ k: s.k, n: cm.get(s.k) || 0 })), all: cnt.reduce((x, r) => x + r.n, 0) };
}

function csvCell(v) {
  let s = v == null ? '' : Array.isArray(v) ? v.join('; ') : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
}

async function leadsCsv(c, query, res) {
  const a = leadWhere(c, query, true);
  const rows = await q(`SELECT * FROM leads WHERE ${a.w} ORDER BY ts DESC LIMIT 20000`, a.p);
  const keys = Object.keys(ANSWER_LABELS);
  rows.forEach((r) => Object.keys(r.answers || {}).forEach((k) => { if (!keys.includes(k)) keys.push(k); }));
  const stName = (k) => (STATUSES.find((s) => s.k === k) || {}).name || k;
  const head = ['#', 'Vaqt (Toshkent)', 'Status', 'Ism', 'Telefon', "Qo'ng'iroq vaqti", ...keys.map((k) => ANSWER_LABELS[k] || k),
    'Manba', 'Kampaniya', 'Kontent', 'Bosilgan tugma', 'Qayerdan', 'Qurilma', 'Brauzer', 'Shahar', 'Ichki izoh', 'Telegram'];
  const lines = [head.map(csvCell).join(';')];
  for (const r of rows) {
    const ans = r.answers || {};
    const d = String(r.phone_digits || '');
    const phone = d.length === 12 ? `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}` : d;
    lines.push([r.id, tashkentTime(r.ts), stName(r.status), r.name, phone, r.call_time, ...keys.map((k) => ans[k]),
      r.src, r.utm_campaign, r.utm_content, r.cta, r.ref_host, r.device, r.browser, r.city, r.note, r.sheet_ok ? 'yetkazildi' : 'yo\'q']
      .map(csvCell).join(';'));
  }
  const date = keyOf(Date.now(), false);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="arizalar-${date}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  res.end('﻿' + lines.join('\r\n'));
}

async function lead(query) {
  const id = parseInt(query.id, 10);
  if (!id) throw new UErr('Ariza topilmadi', 404);
  const rows = await q(`SELECT * FROM leads WHERE id = $1`, [id]);
  const l = rows[0];
  if (!l) throw new UErr('Ariza topilmadi', 404);
  const [log, ev] = await Promise.all([
    q(`SELECT ts, who, action, detail FROM lead_log WHERE lead_id = $1 ORDER BY ts DESC, id DESC`, [id]),
    l.vid || l.sid
      ? q(`SELECT ts, sid, type, name, section, num, src, meta->>'pv' AS pv FROM events
           WHERE (vid = $1 OR sid = $2) AND ts <= $3::timestamptz ORDER BY ts LIMIT 2000`,
        [l.vid, l.sid, new Date(new Date(l.ts).getTime() + 30 * 60000).toISOString()])
      : [],
  ]);
  // sessiyalar bo'yicha guruhlash
  const map = new Map();
  for (const e of ev) {
    if (!map.has(e.sid)) map.set(e.sid, { sid: e.sid, t0: e.ts, src: e.src, ev: [], pv: new Map() });
    const s = map.get(e.sid);
    if (e.type === 'leave') { s.pv.set(e.pv, Math.max(s.pv.get(e.pv) || 0, e.num || 0)); continue; }
    if (e.type === 'scroll' && e.num < 100) continue;
    if (HIDDEN.has(e.section)) continue;
    s.ev.push({ ts: e.ts, type: e.type, name: e.type === 'section' ? secName(e.section) : e.name, section: secName(e.section), num: e.num });
  }
  const path = [...map.values()].map((s) => ({ sid: s.sid, t0: s.t0, src: s.src, t: [...s.pv.values()].reduce((a, b) => a + b, 0), ev: s.ev }));
  return { lead: l, log, path };
}

async function leadUpdate(body, me) {
  const id = parseInt(body.id, 10);
  const rows = await q(`SELECT id, status, note FROM leads WHERE id = $1`, [id]);
  if (!rows[0]) throw new UErr('Ariza topilmadi', 404);
  const old = rows[0];
  const sets = [], p = [];
  if (body.status != null && body.status !== old.status) {
    const st = STATUSES.find((s) => s.k === body.status);
    if (!st) throw new UErr("Bunday status yo'q");
    p.push(st.k); sets.push(`status = $${p.length}`);
    const from = (STATUSES.find((s) => s.k === old.status) || {}).name || old.status;
    await q(`INSERT INTO lead_log (lead_id, who, action, detail) VALUES ($1, $2, 'status', $3)`, [id, me.login, `${from} → ${st.name}`]);
  }
  if (body.note != null) {
    const note = String(body.note).slice(0, 3000);
    if (note !== (old.note || '')) {
      p.push(note); sets.push(`note = $${p.length}`);
      await q(`INSERT INTO lead_log (lead_id, who, action, detail) VALUES ($1, $2, 'note', $3)`, [id, me.login, note ? 'Izoh: ' + note.slice(0, 200) : "Izoh o'chirildi"]);
    }
  }
  if (sets.length) {
    p.push(id);
    await q(`UPDATE leads SET ${sets.join(', ')}, updated_at = now() WHERE id = $${p.length}`, p);
  }
  return { ok: true };
}

async function links(c) {
  const p = [c.from.toISOString(), c.to.toISOString()];
  const [list, ev, ld] = await Promise.all([
    q(`SELECT id, name, code, created_by, created_at FROM utm_links ORDER BY id DESC`),
    q(`SELECT lower(utm_source) u, COUNT(DISTINCT sid)::int n FROM events WHERE ts >= $1 AND ts < $2 AND utm_source IS NOT NULL GROUP BY 1`, p),
    q(`SELECT lower(utm_source) u, COUNT(*)::int n FROM leads WHERE ts >= $1 AND ts < $2 AND utm_source IS NOT NULL GROUP BY 1`, p),
  ]);
  const em = new Map(ev.map((r) => [r.u, r.n])), lm = new Map(ld.map((r) => [r.u, r.n]));
  return {
    presets: PRESETS.map((x) => ({ name: x.name, code: x.code, sessions: em.get(x.utm) || 0, leads: lm.get(x.utm) || 0 })),
    list: list.map((x) => ({ ...x, sessions: em.get(x.code) || 0, leads: lm.get(x.code) || 0 })),
  };
}

const CODE = /^[a-z0-9_-]{2,40}$/;
async function linkAdd(body, me) {
  const name = String(body.name || '').trim().slice(0, 60);
  const code = String(body.code || '').trim().toLowerCase();
  if (name.length < 2) throw new UErr('Havola nomini yozing');
  if (!CODE.test(code)) throw new UErr("Kod 2–40 belgi: faqat lotin harflari, raqam, - va _");
  if (PRESETS.some((p) => p.code === code || p.utm === code)) throw new UErr('Bu kod tayyor havolalardan birida band');
  if (PRESETS.some((p) => p.name.toLowerCase() === name.toLowerCase()) || name === DIRECT) throw new UErr('Bu nom tayyor manbalardan birida band');
  const ex = await q(`SELECT 1 FROM utm_links WHERE code = $1 OR lower(name) = lower($2)`, [code, name]);
  if (ex.length) throw new UErr('Bunday kod yoki nom allaqachon bor');
  await q(`INSERT INTO utm_links (name, code, created_by) VALUES ($1, $2, $3)`, [name, code, me.login]);
  dropLinkCache();
  return { ok: true };
}

async function users() {
  return { list: await q(`SELECT login, created_by, created_at FROM users ORDER BY id`) };
}
const LOGIN = /^[a-z0-9_.-]{3,30}$/;
async function userAdd(body, me) {
  const l = String(body.login || '').trim().toLowerCase();
  if (!LOGIN.test(l) || l === 'admin') throw new UErr("Login 3–30 belgi: lotin harflari, raqam, . _ - ('admin' bo'lmaydi)");
  if (String(body.pass || '').length < 8) throw new UErr("Parol kamida 8 belgi bo'lsin");
  const ex = await q(`SELECT 1 FROM users WHERE login = $1`, [l]);
  if (ex.length) throw new UErr('Bunday login bor');
  await q(`INSERT INTO users (login, hash, created_by) VALUES ($1, $2, $3)`, [l, await hashPassword(body.pass), me.login]);
  return { ok: true };
}
async function userPass(body) {
  if (String(body.pass || '').length < 8) throw new UErr("Parol kamida 8 belgi bo'lsin");
  const r = await q(`UPDATE users SET hash = $1 WHERE login = $2 RETURNING login`, [await hashPassword(body.pass), String(body.login || '')]);
  if (!r.length) throw new UErr('Yordamchi topilmadi', 404);
  return { ok: true };
}

const ACTIONS = {
  head: { fn: ({ c }) => head(c) },
  overview: { fn: ({ c }) => overview(c) },
  funnel: { fn: ({ c }) => funnel(c) },
  sources: { fn: ({ c }) => sources(c) },
  behavior: { fn: ({ c }) => behavior(c) },
  visits: { fn: ({ c }) => visits(c) },
  leads: { fn: ({ c, query }) => leads(c, query) },
  leads_csv: { fn: ({ c, query, res }) => leadsCsv(c, query, res), raw: true },
  lead: { fn: ({ query }) => lead(query) },
  lead_update: { post: true, fn: ({ body, me }) => leadUpdate(body, me) },
  lead_delete: {
    post: true, owner: true,
    fn: async ({ body }) => {
      const id = parseInt(body.id, 10);
      const r = await q(`DELETE FROM leads WHERE id = $1 RETURNING id`, [id]);
      if (!r.length) throw new UErr('Ariza topilmadi', 404);
      await q(`DELETE FROM lead_log WHERE lead_id = $1`, [id]);
      return { ok: true };
    },
  },
  links: { fn: ({ c }) => links(c) },
  link_add: { post: true, fn: ({ body, me }) => linkAdd(body, me) },
  link_del: {
    post: true, owner: true,
    fn: async ({ body }) => { await q(`DELETE FROM utm_links WHERE id = $1`, [parseInt(body.id, 10)]); dropLinkCache(); return { ok: true }; },
  },
  users: { owner: true, fn: () => users() },
  user_add: { post: true, owner: true, fn: ({ body, me }) => userAdd(body, me) },
  user_pass: { post: true, owner: true, fn: ({ body }) => userPass(body) },
  user_del: {
    post: true, owner: true,
    fn: async ({ body }) => { await q(`DELETE FROM users WHERE login = $1`, [String(body.login || '')]); return { ok: true }; },
  },
  device_del: {
    post: true, owner: true,
    fn: async ({ body }) => {
      const vid = String(body.vid || '');
      if (!/^[a-z0-9]{8,40}$/.test(vid)) throw new UErr('Qurilma aniqlanmadi');
      const r = await q(`DELETE FROM events WHERE vid = $1 RETURNING 1`, [vid]);
      return { ok: true, deleted: r.length };
    },
  },
};

function config() {
  return {
    siteName: SITE_NAME, siteUrl: SITE_URL, statuses: STATUSES, crmFunnel: CRM_FUNNEL, answerLabels: ANSWER_LABELS,
    sections: SECTIONS.filter(([id]) => !HIDDEN.has(id)), areas: AREAS, presets: PRESETS.map((p) => ({ name: p.name, code: p.code })), direct: DIRECT,
  };
}

export default async function handler(req, res) {
  const query = getQuery(req);
  const a = String(query.a || '');
  try {
    const isPost = req.method === 'POST';
    if (isPost && !/application\/json/i.test(String((req.headers || {})['content-type'] || ''))) throw new UErr("Noto'g'ri so'rov", 415);
    if (a === 'login') {
      if (!isPost) throw new UErr("Noto'g'ri so'rov", 405);
      const b = (await readBody(req)) || {};
      const u = await login(req, res, b.login, b.pass);
      if (!u) throw new UErr("Login yoki parol noto'g'ri", 401);
      return sendJson(res, 200, { ok: true, ...u, config: config() });
    }
    if (a === 'logout') { logout(req, res); return sendJson(res, 200, { ok: true }); }

    const me = await session(req);
    if (!me) return sendJson(res, 401, { error: 'Avval tizimga kiring' });
    if (a === 'me') return sendJson(res, 200, { ...me, config: config() });

    const act = ACTIONS[a];
    if (!act) throw new UErr("Noma'lum amal", 404);
    if (act.post && !isPost) throw new UErr("Noto'g'ri so'rov", 405);
    if (act.owner && me.role !== 'owner') throw new UErr('Bu amal faqat egasiga ruxsat etilgan', 403);
    const body = act.post ? (await readBody(req)) || {} : null;
    const c = { ...bounds(String(query.range || '')), src: clip(query.src, 120) };
    const out = await act.fn({ c, query, body, me, req, res });
    if (!act.raw) sendJson(res, 200, out);
  } catch (e) {
    if (e instanceof UErr) return sendJson(res, e.code, { error: e.message });
    if (e instanceof AuthError) return sendJson(res, 500, { error: e.message });
    if (e && e.code === 'NO_DB') return sendJson(res, 503, { error: "Baza ulanmagan: Vercel → Storage → Neon Postgres yarating va loyihaga ulang" });
    console.error('admin error', a, e);
    return sendJson(res, 500, { error: "Serverda xato yuz berdi. Birozdan keyin qayta urinib ko'ring" });
  }
}
