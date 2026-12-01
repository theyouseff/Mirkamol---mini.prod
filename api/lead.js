/*
  Anketani Telegram guruhga yuboradi.
  Vercel → Project → Settings → Environment Variables:
    TELEGRAM_BOT_TOKEN — @BotFather bergan token
    TELEGRAM_CHAT_ID   — guruh ID raqami (odatda -100… bilan boshlanadi)
    TELEGRAM_THREAD_ID — (ixtiyoriy) guruhdagi mavzu (topic) ID raqami
*/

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

const esc = (v) => String(v ?? "").slice(0, 600).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function buildMessage(l) {
  const pains = Array.isArray(l.pains) ? l.pains.slice(0, 6) : [];
  const lines = ["🆕 <b>Yangi anketa — FESS kursi</b>", ""];
  const row = (label, v) => { if (v) lines.push(`<b>${label}:</b> ${esc(v)}`); };
  row("👤 Ism", l.name);
  row("📞 Telegram/telefon", l.contact);
  row("💳 Tanlangan tarif", l.tarif);
  lines.push("");
  row("📍 Hudud", l.region);
  row("🩺 Mutaxassisligi", l.specialty);
  row("🔪 FESS tajribasi", l.experience);
  if (pains.length) lines.push("<b>😟 Qiynayotgani:</b>", ...pains.map((p) => "• " + esc(p)));
  row("✍️ Boshqa", l.pain_other);
  row("🎯 Kutuvi", l.goal);
  row("🔥 Tayyorligi", l.ready);
  const offers = [...new Set(pains.map((p) => OFFERS[p]).filter(Boolean))];
  if (l.pain_other) offers.push("Yozgan muammosini o'qib, ehtiyojini aniqlang");
  if (offers.length) lines.push("", "💡 <b>Menejer uchun taklif:</b>", ...offers.map((o) => "• " + esc(o)));
  return lines.join("\n");
}

module.exports = async (req, res) => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  const threadId = Number(process.env.TELEGRAM_THREAD_ID) || undefined;

  if (req.method === "GET") return res.status(200).json({ configured: Boolean(token && chatId) });
  if (req.method !== "POST") return res.status(405).json({ ok: false });

  let lead = req.body;
  if (typeof lead === "string") { try { lead = JSON.parse(lead); } catch { lead = null; } }
  if (!lead || typeof lead !== "object") return res.status(400).json({ ok: false });
  if (lead.website) return res.status(200).json({ ok: true }); // bot tuzog'i
  if (String(lead.name || "").trim().length < 2 || String(lead.contact || "").trim().length < 4) {
    return res.status(400).json({ ok: false, error: "invalid" });
  }
  if (!token || !chatId) return res.status(503).json({ ok: false, error: "not_configured" });

  try {
    const tg = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, message_thread_id: threadId, text: buildMessage(lead), parse_mode: "HTML", disable_web_page_preview: true }),
    });
    const data = await tg.json().catch(() => ({}));
    if (tg.ok && data.ok) return res.status(200).json({ ok: true });
    console.error("Telegram error", tg.status, data.description);
  } catch (e) {
    console.error("Send failed", e.message);
  }
  return res.status(502).json({ ok: false, error: "not_delivered" });
};

module.exports.buildMessage = buildMessage;
