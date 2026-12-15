// Helper tanggal. Asumsi: process.env.TZ = 'Asia/Jakarta' (diset di config.js).
// Deadline disimpan sebagai string lokal WIB "YYYY-MM-DD HH:mm" supaya
// gampang dibaca & bisa dibandingkan langsung sebagai string.

export const HARI = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const ALIAS_HARI = {
  min: 0, minggu: 0, ahad: 0,
  sen: 1, senin: 1,
  sel: 2, selasa: 2,
  rab: 3, rabu: 3,
  kam: 4, kamis: 4,
  jum: 5, jumat: 5, "jum'at": 5,
  sab: 6, sabtu: 6,
};

const pad = (n) => String(n).padStart(2, '0');

export function toDateStr(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toDateTimeStr(d) {
  return `${toDateStr(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDateTimeStr(s) {
  const [date, time = '00:00'] = s.split(' ');
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return new Date(y, mo - 1, d, h, mi);
}

/** Selisih hari kalender (bukan 24 jam) antara dua Date. */
export function dayDiff(from, to) {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86400000);
}

/** "senin" / "Sen" / "1" -> 1. Return null kalau tidak dikenali. */
export function parseHari(input) {
  const s = String(input || '').trim().toLowerCase();
  if (s in ALIAS_HARI) return ALIAS_HARI[s];
  return null;
}

/** "8", "08.00", "8:30" -> "08:00"/"08:30". Return null kalau tidak valid. */
export function parseJam(input) {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(String(input || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2] || 0);
  if (h > 23 || mi > 59) return null;
  return `${pad(h)}:${pad(mi)}`;
}

function validDate(y, mo, d, h, mi) {
  const dt = new Date(y, mo - 1, d, h, mi);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

/**
 * Parse deadline dari input user. Jam default 23:59.
 * Format yang didukung:
 *   2026-12-20 | 2026-12-20 13:00
 *   20/12 | 20/12/2026 | 20-12-2026 | 20/12 13.00
 *   hari ini | besok | lusa (+ jam opsional)
 *   senin..minggu (hari terdekat ke depan; hari ini kalau namanya sama) (+ jam opsional)
 */
export function parseDeadline(input, now = new Date()) {
  let s = String(input || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;

  // Pisahkan jam di akhir (opsional): "... 13:00", "... jam 13.00", "... pukul 9"
  let h = 23;
  let mi = 59;
  const jamMatch = /(?:^|\s)(?:jam |pukul |pkl )?(\d{1,2})[:.](\d{2})$/.exec(s)
    || /(?:^|\s)(?:jam|pukul|pkl) (\d{1,2})$/.exec(s);
  if (jamMatch) {
    h = Number(jamMatch[1]);
    mi = Number(jamMatch[2] || 0);
    if (h > 23 || mi > 59) return null;
    s = s.slice(0, jamMatch.index).trim();
  }

  let m;
  // ISO: 2026-12-20
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) {
    return validDate(+m[1], +m[2], +m[3], h, mi);
  }
  // 20/12, 20/12/2026, 20-12-26
  if ((m = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/.exec(s))) {
    const d = +m[1];
    const mo = +m[2];
    let y = m[3] ? +m[3] : now.getFullYear();
    if (y < 100) y += 2000;
    let dt = validDate(y, mo, d, h, mi);
    // Tanpa tahun & tanggalnya sudah lewat → anggap tahun depan (mis. input 5/1 di bulan Desember)
    if (dt && !m[3] && dayDiff(now, dt) < 0) dt = validDate(y + 1, mo, d, h, mi);
    return dt;
  }

  // Jam doang tanpa tanggal (mis. "20.12") ditolak biar tidak ketuker sama tanggal 20/12.
  if (s === '') return null;

  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, mi);
  if (s === 'hari ini' || s === 'hariini' || s === 'today') return base;
  if (s === 'besok') { base.setDate(base.getDate() + 1); return base; }
  if (s === 'lusa') { base.setDate(base.getDate() + 2); return base; }

  const hari = parseHari(s);
  if (hari !== null) {
    const diff = (hari - now.getDay() + 7) % 7;
    base.setDate(base.getDate() + diff);
    return base;
  }
  return null;
}

/** "Sen, 21 Des 23:59" */
export function formatDeadline(str) {
  const d = fromDateTimeStr(str);
  const hari = HARI[d.getDay()];
  return `${hari[0].toUpperCase()}${hari.slice(1, 3)}, ${d.getDate()} ${BULAN[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Label relatif: "hari ini", "besok", "3 hari lagi", "lewat 2 hari". */
export function relativeLabel(str, now = new Date()) {
  const d = fromDateTimeStr(str);
  const diff = dayDiff(now, d);
  if (d < now) return diff === 0 ? 'lewat (hari ini)' : `lewat ${-diff} hari`;
  if (diff === 0) return 'hari ini';
  if (diff === 1) return 'besok';
  return `${diff} hari lagi`;
}

export function namaHari(idx) {
  const h = HARI[idx];
  return h[0].toUpperCase() + h.slice(1);
}

export function formatTanggal(d = new Date()) {
  return `${namaHari(d.getDay())}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
}
