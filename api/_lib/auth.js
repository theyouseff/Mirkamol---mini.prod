// Login, sessiya cookie, parol hash
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { q } from './db.js';
import { sleep } from './util.js';

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'adm';
const DAYS = 30;

export class AuthError extends Error {}

function secret() {
  const s = process.env.SESSION_SECRET || '';
  if (s.length < 32) throw new AuthError("Server sozlanmagan: Vercel'da SESSION_SECRET (32+ belgi) qo'shing");
  return s;
}
function ownerPass() {
  const p = process.env.ADMIN_PASSWORD || '';
  if (!p) throw new AuthError("Server sozlanmagan: Vercel'da ADMIN_PASSWORD qo'shing");
  return p;
}
const hmac = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url');
const safeEq = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

export async function hashPassword(pass) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scrypt(String(pass), salt, 32);
  return `s1$${salt}$${key.toString('hex')}`;
}
async function checkHash(pass, stored) {
  const [v, salt, hex] = String(stored).split('$');
  if (v !== 's1' || !salt || !hex) return false;
  const key = await scrypt(String(pass), salt, 32);
  return crypto.timingSafeEqual(key, Buffer.from(hex, 'hex'));
}

// «barmoq izi»: parol almashsa yoki yordamchi o'chirilsa — eski cookie ishlamaydi
const fpOwner = () => hmac('owner:' + ownerPass()).slice(0, 16);
const fpUser = (hash) => hmac('user:' + hash).slice(0, 16);

function parseCookies(req) {
  const out = {};
  String((req.headers || {}).cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function cookieAttrs(req) {
  const host = String((req.headers || {}).host || '');
  const secure = !/^(localhost|127\.0\.0\.1)(:|$)/.test(host);
  return `Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export async function login(req, res, loginName, pass) {
  const l = String(loginName || '').trim().toLowerCase();
  const p = String(pass || '');
  let user = null;
  if (l === 'admin') {
    if (safeEq(p, ownerPass())) user = { u: 'admin', r: 'owner', fp: fpOwner() };
  } else if (l && p) {
    const rows = await q(`SELECT login, hash FROM users WHERE login = $1`, [l]);
    if (rows[0] && (await checkHash(p, rows[0].hash))) user = { u: rows[0].login, r: 'helper', fp: fpUser(rows[0].hash) };
  }
  if (!user) { await sleep(700); return null; }
  const payload = Buffer.from(JSON.stringify({ ...user, exp: Date.now() + DAYS * 86400000 })).toString('base64url');
  const token = payload + '.' + hmac(payload);
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Max-Age=${DAYS * 86400}; ${cookieAttrs(req)}`);
  return { login: user.u, role: user.r };
}

export function logout(req, res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Max-Age=0; ${cookieAttrs(req)}`);
}

export async function session(req) {
  const tok = parseCookies(req)[COOKIE];
  if (!tok) return null;
  const [payload, sig] = tok.split('.');
  if (!payload || !sig) return null;
  const good = hmac(payload);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  let s;
  try { s = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (!s || !s.exp || s.exp < Date.now()) return null;
  if (s.r === 'owner') return s.u === 'admin' && s.fp === fpOwner() ? { login: 'admin', role: 'owner' } : null;
  const rows = await q(`SELECT login, hash FROM users WHERE login = $1`, [s.u]);
  if (!rows[0] || fpUser(rows[0].hash) !== s.fp) return null;
  return { login: rows[0].login, role: 'helper' };
}
