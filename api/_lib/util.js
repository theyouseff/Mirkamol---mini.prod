// Yordamchilar: bot filtri, manbani aniqlash, User-Agent tahlili, geo, javob yuborish
import { PRESETS, DIRECT, OWN_HOSTS, TZ_OFFSET_H } from './config.js';
import { q } from './db.js';

// track.js dagi bilan bir xil
export const BOT = /bot|crawl|spider|slurp|preview|lighthouse|headless|phantom|puppeteer|playwright|selenium|webdriver|vercel|screenshot|facebookexternalhit|telegrambot|whatsapp|python|curl|wget|httpclient|okhttp|go-http|axios|node-fetch|java\/|pingdom|uptime|gtmetrix|pagespeed|embedly|quora|slackbot|discordbot|skypeuripreview|vkshare|pinterest|linkedinbot|twitterbot|applebot|ahrefs|semrush|mj12|petalbot|bytespider|gptbot|claudebot|ccbot|amazonbot|yandex(bot|metrika|images)|bingpreview|google-inspectiontool|prerender/i;
export const isBot = (ua) => !ua || BOT.test(ua);

export const clip = (v, max = 200) => {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
};

export function ownHost(host, reqHost) {
  if (!host) return true;
  const h = String(host).toLowerCase().replace(/:\d+$/, '');
  if (reqHost && h === String(reqHost).toLowerCase().replace(/:\d+$/, '')) return true;
  return OWN_HOSTS.includes(h) || h.endsWith('.vercel.app') || h === 'localhost' || h === '127.0.0.1' || h.endsWith('.localhost');
}

export function hostOf(url) {
  try { return new URL(url).host.toLowerCase(); } catch { return ''; }
}

// O'zim qo'shgan havolalar: 60 s kesh
let linkCache = { t: 0, map: new Map() };
export async function linkNames() {
  if (Date.now() - linkCache.t < 60000) return linkCache.map;
  try {
    const rows = await q(`SELECT code, name FROM utm_links`);
    linkCache = { t: Date.now(), map: new Map(rows.map((r) => [r.code, r.name])) };
  } catch {
    linkCache = { t: Date.now(), map: linkCache.map };
  }
  return linkCache.map;
}
export function dropLinkCache() { linkCache = { t: 0, map: new Map() }; }

export function refName(host) {
  const h = host.replace(/^www\.|^m\.|^l\.|^lm\./, '');
  if (/(^|\.)instagram\.com$/.test(h)) return "Instagram (UTM'siz)";
  if (/(^|\.)(t\.me|telegram\.org|telegram\.me)$/.test(h)) return "Telegram (UTM'siz)";
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(h)) return "YouTube (UTM'siz)";
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(h)) return 'Facebook';
  if (/(^|\.)google\.[a-z.]+$/.test(h)) return 'Google';
  if (/(^|\.)(yandex\.[a-z.]+|ya\.ru)$/.test(h)) return 'Yandex';
  return h;
}

// Manba nomi: utm → tashqi sayt → ilova ichidagi brauzer → parametrli → to'g'ridan-to'g'ri
export function sourceName(ctx, links, ua, reqHost) {
  const utm = String(ctx.utm_source || '').trim();
  if (utm) {
    const p = PRESETS.find((x) => x.utm === utm.toLowerCase());
    if (p) return p.name;
    if (links && links.has(utm.toLowerCase())) return links.get(utm.toLowerCase());
    return utm.slice(0, 100);
  }
  const rh = hostOf(ctx.ref || '');
  if (rh && !ownHost(rh, reqHost)) return refName(rh);
  const br = ua ? parseUA(ua).browser : '';
  if (br === 'Instagram ichida') return "Instagram (UTM'siz)";
  if (br === 'Telegram ichida') return "Telegram (UTM'siz)";
  if (br === 'Facebook ichida') return 'Facebook';
  if (ctx.q) return 'Boshqa havola (parametrli)';
  return DIRECT;
}

export function parseUA(ua = '') {
  const u = String(ua);
  let device = 'Kompyuter';
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(u)) device = 'Planshet';
  else if (/Mobi|iPhone|iPod|Android|Opera Mini|IEMobile/i.test(u)) device = 'Telefon';
  let os = 'Boshqa';
  if (/iPhone|iPad|iPod/i.test(u)) os = 'iOS';
  else if (/Android/i.test(u)) os = 'Android';
  else if (/Windows/i.test(u)) os = 'Windows';
  else if (/CrOS/i.test(u)) os = 'ChromeOS';
  else if (/Mac OS X|Macintosh/i.test(u)) os = 'macOS';
  else if (/Linux/i.test(u)) os = 'Linux';
  let browser = 'Boshqa';
  if (/Instagram/i.test(u)) browser = 'Instagram ichida';
  else if (/Telegram/i.test(u)) browser = 'Telegram ichida';
  else if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(u)) browser = 'Facebook ichida';
  else if (/YaBrowser|YaApp|Yandex/i.test(u)) browser = 'Yandex';
  else if (/SamsungBrowser/i.test(u)) browser = 'Samsung';
  else if (/OPR\/|Opera|OPT\//i.test(u)) browser = 'Opera';
  else if (/Edg\/|EdgA|EdgiOS/i.test(u)) browser = 'Edge';
  else if (/Firefox|FxiOS/i.test(u)) browser = 'Firefox';
  else if (/CriOS|Chrome\//i.test(u)) browser = 'Chrome';
  else if (/Safari/i.test(u)) browser = 'Safari';
  return { device, os, browser };
}

const COUNTRIES = { UZ: "O'zbekiston", KZ: "Qozog'iston", KG: "Qirg'iziston", TJ: 'Tojikiston', TM: 'Turkmaniston', RU: 'Rossiya', TR: 'Turkiya', US: 'AQSH', DE: 'Germaniya', GB: 'Britaniya', AE: 'BAA', KR: 'Koreya', UA: 'Ukraina', BY: 'Belarus', AZ: 'Ozarbayjon', PL: 'Polsha' };
export function geo(req) {
  const h = req.headers || {};
  let city = h['x-vercel-ip-city'] || '';
  try { city = decodeURIComponent(city); } catch {}
  const cc = String(h['x-vercel-ip-country'] || '').toUpperCase();
  return { city: clip(city, 60), country: cc ? (COUNTRIES[cc] || cc) : null };
}

export function getQuery(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  try { return Object.fromEntries(new URL(req.url, 'http://x').searchParams); } catch { return {}; }
}

const LIMIT = 300 * 1024;
export async function readBody(req) {
  let b;
  try { b = req.body; } catch { b = undefined; }
  if (b === undefined) {
    b = await new Promise((resolve) => {
      let s = '';
      req.on('data', (c) => { s += c; if (s.length > LIMIT) { resolve(null); req.destroy?.(); } });
      req.on('end', () => resolve(s));
      req.on('error', () => resolve(null));
    });
  }
  if (b == null) return null;
  if (Buffer.isBuffer(b)) b = b.toString('utf8');
  if (typeof b === 'string') {
    if (b.length > LIMIT) return null;
    try { return JSON.parse(b); } catch { return null; }
  }
  if (typeof b === 'object') return JSON.stringify(b).length > LIMIT ? null : b;
  return null;
}

export function sendJson(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

export const ua = (req) => String((req.headers || {})['user-agent'] || '');
export const reqHost = (req) => String((req.headers || {})['x-forwarded-host'] || (req.headers || {}).host || '');

// Toshkent vaqti: "16.12.2026 14:05"
export function tashkentTime(d = new Date()) {
  const t = new Date(new Date(d).getTime() + TZ_OFFSET_H * 3600000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(t.getUTCDate())}.${p(t.getUTCMonth() + 1)}.${t.getUTCFullYear()} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
