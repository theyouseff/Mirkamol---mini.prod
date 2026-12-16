// Qisqa havolalar: /go/<kod>?c=kampaniya&k=kontent → saytga UTM bilan (302)
import { q } from './_lib/db.js';
import { getQuery } from './_lib/util.js';
import { PRESETS } from './_lib/config.js';

const tidy = (v) => String(v || '').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 60);

export default async function handler(req, res) {
  const query = getQuery(req);
  const code = String(query.code || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  let utm = null, medium = null;
  const p = PRESETS.find((x) => x.code === code);
  if (p) { utm = p.utm; medium = p.medium; }
  else if (code) {
    try {
      const rows = await q(`SELECT code FROM utm_links WHERE code = $1`, [code]);
      if (rows[0]) { utm = rows[0].code; medium = 'link'; }
    } catch (e) {
      console.error('go lookup failed', e.message);
    }
  }
  let loc = '/';
  if (utm) {
    const sp = new URLSearchParams({ utm_source: utm, utm_medium: medium });
    const c = tidy(query.c), k = tidy(query.k);
    if (c) sp.set('utm_campaign', c);
    if (k) sp.set('utm_content', k);
    loc = '/?' + sp.toString();
  }
  res.statusCode = 302;
  res.setHeader('Location', loc);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.end();
}
