// Neon Postgres ulanishi. Jadvallar birinchi so'rovda o'zi yaratiladi.
import { RESET_KEYS } from './config.js';

let sql = null;
async function driver() {
  if (globalThis.__TEST_SQL__) return globalThis.__TEST_SQL__;
  if (sql) return sql;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw Object.assign(new Error('DATABASE_URL yo\'q'), { code: 'NO_DB' });
  const { neon } = await import('@neondatabase/serverless');
  const n = neon(url);
  sql = (text, params) => n.query(text, params || []);
  return sql;
}

async function raw(text, params) {
  const run = await driver();
  return run(text, params || []);
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT, ts TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS events (
    id BIGSERIAL PRIMARY KEY, ts TIMESTAMPTZ NOT NULL DEFAULT now(), vid TEXT NOT NULL, sid TEXT NOT NULL,
    type TEXT NOT NULL, name TEXT, section TEXT, num INT, src TEXT, path TEXT,
    utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, utm_content TEXT, ref_host TEXT, q TEXT,
    device TEXT, os TEXT, browser TEXT, country TEXT, city TEXT, meta JSONB)`,
  `CREATE INDEX IF NOT EXISTS events_ts ON events (ts)`,
  `CREATE INDEX IF NOT EXISTS events_type_ts ON events (type, ts)`,
  `CREATE INDEX IF NOT EXISTS events_sid ON events (sid)`,
  `CREATE INDEX IF NOT EXISTS events_vid ON events (vid)`,
  `CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY, login TEXT UNIQUE NOT NULL, hash TEXT NOT NULL, created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS utm_links (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL, code TEXT UNIQUE NOT NULL, created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS leads (
    id SERIAL PRIMARY KEY, ts TIMESTAMPTZ NOT NULL DEFAULT now(), status TEXT NOT NULL DEFAULT 'new',
    name TEXT, phone TEXT, phone_digits TEXT, call_time TEXT, comment TEXT, answers JSONB, lang TEXT,
    vid TEXT, sid TEXT, src TEXT, utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, utm_content TEXT, utm_term TEXT,
    ref_host TEXT, q TEXT, cta TEXT, cta_section TEXT, device TEXT, os TEXT, browser TEXT, city TEXT, country TEXT,
    note TEXT, sheet_ok BOOLEAN, updated_at TIMESTAMPTZ)`,
  `CREATE INDEX IF NOT EXISTS leads_ts ON leads (ts)`,
  `CREATE INDEX IF NOT EXISTS leads_phone ON leads (phone_digits)`,
  `CREATE TABLE IF NOT EXISTS lead_log (
    id SERIAL PRIMARY KEY, lead_id INT NOT NULL, ts TIMESTAMPTZ NOT NULL DEFAULT now(),
    who TEXT, action TEXT, detail TEXT)`,
  `CREATE INDEX IF NOT EXISTS lead_log_lead ON lead_log (lead_id)`,
];

let readyP = null;
function ready() {
  if (!readyP) {
    readyP = (async () => {
      let has = false;
      try { has = (await raw(`SELECT 1 FROM meta WHERE k = 'schema_v1'`)).length > 0; } catch { has = false; }
      if (!has) {
        for (const s of SCHEMA) await raw(s);
        await raw(`INSERT INTO meta (k, v) VALUES ('schema_v1', '1') ON CONFLICT (k) DO NOTHING`);
      }
      // statistikani 0 qilish kalitlari
      const done = new Set((await raw(`SELECT k FROM meta WHERE k = ANY($1)`, [RESET_KEYS])).map((r) => r.k));
      const fresh = RESET_KEYS.filter((k) => !done.has(k));
      if (fresh.length) {
        await raw(`DELETE FROM events`);
        for (const k of fresh) await raw(`INSERT INTO meta (k, v) VALUES ($1, 'reset') ON CONFLICT (k) DO NOTHING`, [k]);
      }
    })();
    readyP.catch(() => { readyP = null; });
  }
  return readyP;
}

// Faqat parametrli so'rovlar
export async function q(text, params) {
  await ready();
  return raw(text, params);
}

export function resetForTests() { readyP = null; sql = null; }
