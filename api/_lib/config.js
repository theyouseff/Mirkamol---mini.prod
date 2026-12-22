// Loyihaga xos sozlamalar: shu faylni o'zgartirsangiz panel ham o'zgaradi

export const SITE_NAME = 'Xavfsiz FESS';
export const SITE_URL = 'https://xavfsizfess.vercel.app';
// O'z domenlarimiz: bulardan kelish "tashqi sayt" hisoblanmaydi (*.vercel.app va localhost ham)
export const OWN_HOSTS = ['xavfsizfess.vercel.app'];
export const TZ_OFFSET_H = 5; // Toshkent, UTC+5
export const PHONE_PREFIX = '998';
export const PHONE_DIGITS = 12;

// Tayyor reklama manbalari: qisqa havola /go/<code>
export const PRESETS = [
  { utm: 'instagram_stories', name: 'Instagram storis', code: 'is', medium: 'stories' },
  { utm: 'instagram_bio', name: 'Instagram bio', code: 'ib', medium: 'bio' },
  { utm: 'instagram_direct', name: 'Instagram direct', code: 'id', medium: 'direct' },
  { utm: 'instagram_ads', name: 'Instagram reklama', code: 'ia', medium: 'cpc' },
  { utm: 'telegram_channel', name: 'Telegram kanal', code: 'tg', medium: 'post' },
  { utm: 'youtube_video', name: 'YouTube video', code: 'yt', medium: 'video' },
  { utm: 'youtube_bio', name: 'YouTube bio', code: 'yb', medium: 'bio' },
];
export const DIRECT = "To'g'ridan-to'g'ri";

// Saytdagi section[id] lar tartibi bilan + odam tushunadigan nomlar
export const SECTIONS = [
  ['top', 'Bosh ekran'],
  ['kimlar', 'Kimlar uchun'],
  ['muallif', 'Muallif haqida'],
  ['sharhlar', 'Hamkasblar fikri (video)'],
  ['dastur', 'Dastur: 7 modul'],
  ['natija', 'Kursdan keyingi natija'],
  ['qiymat', 'Qancha turadi'],
  ['bonus', 'Bonus: mini kurs'],
  ['narx', 'Chegirma narxi'],
  ['kafolat', 'Pulni qaytarish kafolati'],
  ['nega', 'Nega chegirma (hikoya)'],
  ['tanlov', "Ikki yo'l (taqqoslash)"],
  ['natijalar', 'Haqiqiy natijalar (YouTube)'],
  ['tarif', 'Tariflar'],
  ['ps', 'P.S. 14 kun kafolat'],
  ['faq', "Ko'p beriladigan savollar"],
  ['yakun', 'Oxirgi chaqiruv'],
];
// Saytdan olib tashlangan bo'limlar: eski yozuvlari panelda ko'rinmaydi
export const REMOVED_SECTIONS = [];
// Sahifaning bo'lim bo'lmagan joylari (bosishlar uchun)
export const AREAS = { modal: 'Anketa oynasi', sticky: 'Suzuvchi taymer', header: 'Yuqori panel', footer: 'Pastki qism' };
export const PRICE_SECTION = 'narx'; // «narxni ko'rdi»
export const FORM_SECTION = 'tarif'; // «tariflarni (ariza bo'limini) ko'rdi»
export const THANKS_PATH = ''; // alohida «rahmat» sahifasi yo'q

// CRM bosqichlari. stage: 0 — hali gaplashilmagan, 1 — bog'lanildi, 2 — to'lovga yaqin, 3 — sotildi
export const STATUSES = [
  { k: 'new', name: 'Yangi', color: '#e8b04a', stage: 0 },
  { k: 'no_answer', name: 'Javob bermadi', color: '#8a8f99', stage: 0 },
  { k: 'contacted', name: "Bog'lanildi", color: '#5aa9ff', stage: 1 },
  { k: 'thinking', name: "O'ylayapti", color: '#b48cff', stage: 1 },
  { k: 'waiting_pay', name: "To'lov kutilmoqda", color: '#ff9f43', stage: 2 },
  { k: 'paid', name: 'Sotildi', color: '#3ddc97', stage: 3 },
  { k: 'rejected', name: 'Rad etdi', color: '#ff5d5d', stage: 1 },
];
export const CRM_FUNNEL = [
  { name: "Bog'lanildi", min: 1 },
  { name: "To'lov kutilmoqda", min: 2 },
  { name: 'Sotildi', min: 3 },
];

// Anketa javoblari nomlari (CRM kartochkasi va CSV uchun)
export const ANSWER_LABELS = {
  tarif: 'Tanlagan tarifi',
  region: 'Hudud',
  specialty: 'Mutaxassisligi',
  experience: 'FESS tajribasi',
  pains: 'Qiynayotgani',
  pain_other: 'Boshqa muammo',
  goal: 'Kutuvi va maqsadi',
  ready: 'Tayyorligi',
};

// «Statistikani 0 qilish»: yangi kalit qo'shilsa, bir marta barcha tashriflar o'chadi (arizalar qoladi).
// Eski kalitlarni o'chirmang.
export const RESET_KEYS = ['reset_2026_12_launch'];
