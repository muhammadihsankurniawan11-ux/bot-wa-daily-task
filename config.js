import 'dotenv/config';

// Semua tanggal/jam di bot ini pakai WIB. Diset sedini mungkin supaya
// Date lokal (getHours, getDate, dst.) langsung dalam Asia/Jakarta.
process.env.TZ = 'Asia/Jakarta';

const digits = (s) => String(s || '').replace(/\D/g, '');

function parseTime(value, fallback) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(value || '').trim());
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return fallback;
  return { h, m: min, str: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` };
}

const ownerNumbers = String(process.env.OWNER_NUMBER || '')
  .split(',')
  .map(digits)
  .filter(Boolean);

// Cadangan whitelist: ID LID WhatsApp owner (angka sebelum @lid). Biasanya tidak perlu;
// isi hanya kalau log bilang pesanmu diabaikan dan nomormu tidak terbaca.
const ownerLids = String(process.env.OWNER_LID || '')
  .split(',')
  .map(digits)
  .filter(Boolean);

export const config = {
  timezone: 'Asia/Jakarta',
  ownerNumbers,
  ownerLids,
  // Nomor utama untuk kirim reminder/brief
  ownerJid: ownerNumbers[0] ? `${ownerNumbers[0]}@s.whatsapp.net` : null,
  botNumber: digits(process.env.BOT_NUMBER),
  morningTime: parseTime(process.env.MORNING_TIME, { h: 6, m: 0, str: '06:00' }),
  reminderTime: parseTime(process.env.REMINDER_TIME, { h: 19, m: 0, str: '19:00' }),
  dbPath: process.env.DB_PATH || './data/bot.db',
  authDir: process.env.AUTH_DIR || './auth',
  logLevel: process.env.LOG_LEVEL || 'info',
  prefix: '/',
};
