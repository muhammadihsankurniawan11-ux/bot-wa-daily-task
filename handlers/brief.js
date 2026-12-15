import { Tugas } from '../db.js';
import { formatTanggal, toDateTimeStr } from '../utils/time.js';
import { formatJadwalHari } from './jadwal.js';
import { formatTugasLine } from './tugas.js';

// Tugas yang masuk morning brief: deadline-nya <= 3 hari dari sekarang (termasuk yang telat).
const BRIEF_DAYS_AHEAD = 3;

function sapaan(now) {
  const h = now.getHours();
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 18) return 'Selamat sore';
  return 'Selamat malam';
}

export function buildMorningBrief(now = new Date()) {
  const out = [`☀️ *${sapaan(now)}!* ${formatTanggal(now)}`, ''];

  const jadwal = formatJadwalHari(now.getDay());
  out.push('📅 *Jadwal hari ini*', jadwal || 'Tidak ada kuliah hari ini.', '');

  const limit = new Date(now.getFullYear(), now.getMonth(), now.getDate() + BRIEF_DAYS_AHEAD, 23, 59);
  const tugas = Tugas.dueBefore(toDateTimeStr(limit));
  out.push(`📚 *Tugas ≤ ${BRIEF_DAYS_AHEAD} hari ke depan*`);
  out.push(tugas.length ? tugas.map((t) => formatTugasLine(t, now)).join('\n') : 'Aman, tidak ada deadline dekat 👍');

  const totalPending = Tugas.pending().length;
  if (totalPending > tugas.length) {
    out.push('', `(+${totalPending - tugas.length} tugas lain dengan deadline lebih jauh — /tugas list)`);
  }
  return out.join('\n');
}

export default {
  name: 'brief',
  aliases: ['pagi', 'today'],
  help: '/brief — ringkasan jadwal + tugas dekat (sama seperti kiriman pagi)',
  run() {
    return buildMorningBrief();
  },
};
