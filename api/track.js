// Saytdagi hodisalarni qabul qiladi. Doim 204 qaytaradi: xatolar faqat logga yoziladi.
import { q } from './_lib/db.js';
import { isBot, clip, sourceName, linkNames, parseUA, geo, hostOf, ownHost, readBody, ua, reqHost } from './_lib/util.js';

const TYPES = new Set(['pageview', 'section', 'scroll', 'cta', 'telegram', 'phone', 'click', 'faq', 'video', 'form_open', 'form_step', 'form_submit', 'leave']);
const ID = /^[a-z0-9]{8,40}$/;
const COLS = ['ts', 'vid', 'sid', 'type', 'name', 'section', 'num', 'src', 'path', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'ref_host', 'q', 'device', 'os', 'browser', 'country', 'city', 'meta'];

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return end(res);
    const agent = ua(req);
    if (isBot(agent)) return end(res);
    const b = await readBody(req);
    if (!b || !ID.test(String(b.vid)) || !ID.test(String(b.sid)) || !Array.isArray(b.ev)) return end(res);

    const ctx = b.ctx && typeof b.ctx === 'object' ? b.ctx : {};
    const c = {
      utm_source: clip(ctx.utm_source, 100), utm_medium: clip(ctx.utm_medium, 100),
      utm_campaign: clip(ctx.utm_campaign, 100), utm_content: clip(ctx.utm_content, 100),
      ref: clip(ctx.ref, 300), q: clip(ctx.q, 300),
    };
    const host = reqHost(req);
    const rh = hostOf(c.ref || '');
    const refHost = rh && !ownHost(rh, host) ? rh.replace(/^www\./, '').slice(0, 100) : null;
    const src = sourceName(c, await linkNames(), agent, host);
    const { device, os, browser } = parseUA(agent);
    const { city, country } = geo(req);
    const now = Date.now();

    const rows = [];
    for (const e of b.ev.slice(0, 50)) {
      if (!e || !TYPES.has(e.type)) continue;
      const d = Math.min(3600000, Math.max(0, Number(e.d) || 0));
      let meta = null;
      if (e.meta && typeof e.meta === 'object' && !Array.isArray(e.meta)) {
        const m = JSON.stringify(e.meta);
        if (m.length <= 1500) meta = JSON.parse(m);
      }
      let num = e.num == null || e.num === '' ? null : Math.round(Number(e.num));
      if (!Number.isFinite(num) || Math.abs(num) > 1e7) num = null;
      rows.push([
        new Date(now - d).toISOString(), b.vid, b.sid, e.type, clip(e.name, 200), clip(e.section, 60), num, src,
        clip(b.path, 200), c.utm_source, c.utm_medium, c.utm_campaign, c.utm_content, refHost, c.q,
        device, os, browser, country, city, meta,
      ]);
    }
    if (!rows.length) return end(res);

    const params = [];
    const values = rows.map((r) => '(' + r.map((v) => { params.push(v); return '$' + params.length; }).join(',') + ')');
    await q(`INSERT INTO events (${COLS.join(',')}) VALUES ${values.join(',')}`, params);
  } catch (e) {
    console.error('track error', e && e.message);
  }
  return end(res);
}

function end(res) {
  res.statusCode = 204;
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}
