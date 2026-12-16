/*
  Anketa: avval CRM bazaga yoziladi, keyin Telegram guruhga yuboriladi.
  Vercel → Project → Settings → Environment Variables:
    TELEGRAM_BOT_TOKEN — @BotFather bergan token
    TELEGRAM_CHAT_ID   — guruh ID raqami (odatda -100… bilan boshlanadi)
    TELEGRAM_THREAD_ID — (ixtiyoriy) guruhdagi mavzu (topic) ID raqami
    DATABASE_URL       — Neon Postgres (CRM uchun)
*/
import { q } from './_lib/db.js';
import { clip, sourceName, linkNames, parseUA, geo, hostOf, ownHost, readBody, sendJson, ua, reqHost, tashkentTime } from './_lib/util.js';
import { PHONE_PREFIX, PHONE_DIGITS, SITE_URL } from './_lib/config.js';

// 4-savol javobiga qarab menejer uchun taklif
const OFFERS = {
  "KT'da xavfli zonalarni va anatomik variantlarni aniq ayta olmayman":
    "KT tahlili: Radiant'da amaliy MSKT darslari + 5 ta check-list (Premium)",
  "Operatsiyada ko'z va miya ichi asoratlaridan xavotirdaman":
    "\"Asoratsiz FESS\" mini kursi (Premium va VIP'da sovg'a)",
  "Murakkab holatlarda ikkilanib, adashib ketaman":
    "VIP: shaxsiy klinik tahlil, 2 marta operatsiyada ishtirok, 1 yil qo'llab-quvvatlash",
  "Operatsiyadan keyin qaytalanish yoki bo'sh burun sindromi (empty nose) xavotirga soladi":
    "Bonus darslar: bo'sh burun sindromining oldini olish, 15 qoida, EPOS 2020",
};

const esc = (v) => String(v ?? '').slice(0, 600).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function buildMessage(l, info = {}) {
  const pains = Array.isArray(l.pains) ? l.pains.slice(0, 6) : [];
  const lines = ['🆕 <b>Yangi anketa — FESS kursi</b>' + (info.id ? ` · CRM #${info.id}` : ''), ''];
  const row = (label, v) => { if (v) lines.push(`<b>${label}:</b> ${esc(v)}`); };
  row('👤 Ism', l.name);
  row('📞 Telefon', l.contact);
  row('💳 Tanlangan tarif', l.tarif);
  lines.push('');
  row('📍 Hudud', l.region);
  row('🩺 Mutaxassisligi', l.specialty);
  row('🔪 FESS tajribasi', l.experience);
  if (pains.length) lines.push('<b>😟 Qiynayotgani:</b>', ...pains.map((p) => '• ' + esc(p)));
  row('✍️ Boshqa', l.pain_other);
  row('🎯 Kutuvi', l.goal);
  row('🔥 Tayyorligi', l.ready);
  const offers = [...new Set(pains.map((p) => OFFERS[p]).filter(Boolean))];
  if (l.pain_other) offers.push("Yozgan muammosini o'qib, ehtiyojini aniqlang");
  if (offers.length) lines.push('', '💡 <b>Menejer uchun taklif:</b>', ...offers.map((o) => '• ' + esc(o)));
  lines.push('');
  row('📊 Manba', info.src);
  row('🔘 Bosilgan tugma', info.cta);
  const utm = [info.utm_campaign, info.utm_content].filter(Boolean).join(' / ');
  row('🏷 Kampaniya', utm);
  row('🕒 Vaqt (Toshkent)', info.time);
  if (info.id) lines.push(`🗂 <a href="${SITE_URL}/admin#tab=crm&lead=${info.id}">CRM'da ochish</a>`);
  return lines.join('\n');
}

async function sendTelegram(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  const threadId = Number(process.env.TELEGRAM_THREAD_ID) || undefined;
  if (!token || !chatId) return false;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 8000);
  try {
    const tg = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, message_thread_id: threadId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: ac.signal,
    });
    const data = await tg.json().catch(() => ({}));
    if (tg.ok && data.ok) return true;
    console.error('Telegram error', tg.status, data.description);
  } catch (e) {
    console.error('Telegram send failed', e.message);
  } finally {
    clearTimeout(t);
  }
  return false;
}

export default async function handler(req, res) {
  if (req.method === 'GET') return sendJson(res, 200, { configured: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) });
  if (req.method !== 'POST') return sendJson(res, 405, { ok: false });

  const lead = await readBody(req);
  if (!lead || typeof lead !== 'object') return sendJson(res, 400, { ok: false, error: 'invalid' });
  if (lead.website) return sendJson(res, 200, { ok: true, crm: true, telegram: true }); // bot tuzog'i

  const name = String(lead.name || '').trim();
  const digits = String(lead.contact || '').replace(/\D/g, '');
  const phoneOk = digits.startsWith(PHONE_PREFIX) ? digits.length === PHONE_DIGITS : digits.length >= 9 && digits.length <= 15;
  if (name.length < 2 || !phoneOk || /^(\d)\1+$/.test(digits.slice(PHONE_PREFIX.length))) {
    return sendJson(res, 400, { ok: false, error: 'invalid' });
  }

  const t = lead.trk && typeof lead.trk === 'object' ? lead.trk : {};
  const agent = ua(req);
  const host = reqHost(req);
  const ctx = {
    utm_source: clip(t.utm_source, 100), utm_medium: clip(t.utm_medium, 100), utm_campaign: clip(t.utm_campaign, 100),
    utm_content: clip(t.utm_content, 100), utm_term: clip(t.utm_term, 100), ref: clip(t.ref, 300), q: clip(t.q, 300),
  };
  const rh = hostOf(ctx.ref || '');
  const refHost = rh && !ownHost(rh, host) ? rh.replace(/^www\./, '').slice(0, 100) : null;
  let src = "To'g'ridan-to'g'ri";
  try { src = sourceName(ctx, await linkNames(), agent, host); } catch {}
  const { device, os, browser } = parseUA(agent);
  const { city, country } = geo(req);
  const tarif = clip(lead.tarif, 40);
  const cta = clip(t.cta, 200) || (tarif ? 'Tarif: ' + tarif : null);
  const answers = {
    tarif, region: clip(lead.region, 120), specialty: clip(lead.specialty, 120), experience: clip(lead.experience, 120),
    pains: Array.isArray(lead.pains) ? lead.pains.slice(0, 8).map((p) => clip(p, 200)).filter(Boolean) : [],
    pain_other: clip(lead.pain_other, 400), goal: clip(lead.goal, 800), ready: clip(lead.ready, 200),
  };
  const phone = '+' + digits;
  const vid = /^[a-z0-9]{8,40}$/.test(String(t.vid)) ? t.vid : null;
  const sid = /^[a-z0-9]{8,40}$/.test(String(t.sid)) ? t.sid : null;

  // 1) CRM
  let id = null, crm = false;
  try {
    const dup = await q(`SELECT id, sheet_ok FROM leads WHERE phone_digits = $1 AND ts > now() - interval '5 minutes' ORDER BY id DESC LIMIT 1`, [digits]);
    if (dup[0]) return sendJson(res, 200, { ok: true, crm: true, telegram: dup[0].sheet_ok !== false, id: dup[0].id, dup: true });
    const r = await q(
      `INSERT INTO leads (name, phone, phone_digits, call_time, comment, answers, lang, vid, sid, src, utm_source, utm_medium, utm_campaign,
        utm_content, utm_term, ref_host, q, cta, cta_section, device, os, browser, city, country)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24) RETURNING id`,
      [clip(name, 80), phone, digits, clip(lead.call_time, 80), answers.goal, answers, clip(t.lang, 10) || 'uz', vid, sid, src,
        ctx.utm_source, ctx.utm_medium, ctx.utm_campaign, ctx.utm_content, ctx.utm_term, refHost, ctx.q, cta, clip(t.cta_section, 60),
        device, os, browser, city, country]
    );
    id = r[0].id;
    crm = true;
    await q(`INSERT INTO lead_log (lead_id, who, action, detail) VALUES ($1, 'sayt', 'created', $2)`, [id, 'Ariza saytdan keldi · ' + src]);
  } catch (e) {
    console.error('CRM save failed', e.message);
  }

  // 2) Telegram
  const msgLead = { ...answers, name, contact: phone };
  const telegram = await sendTelegram(buildMessage(msgLead, { id, src, cta, utm_campaign: ctx.utm_campaign, utm_content: ctx.utm_content, time: tashkentTime() }));
  if (id) {
    try { await q(`UPDATE leads SET sheet_ok = $1 WHERE id = $2`, [telegram, id]); } catch {}
  }

  if (!crm && !telegram) return sendJson(res, 502, { ok: false, crm, telegram, error: 'not_delivered' });
  return sendJson(res, 200, { ok: true, crm, telegram, id });
}
