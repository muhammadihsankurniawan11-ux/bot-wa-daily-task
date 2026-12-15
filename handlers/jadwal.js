import { Jadwal } from '../db.js';
import { parseHari, parseJam, namaHari, formatTanggal } from '../utils/time.js';

const USAGE = [
  '*Jadwal kuliah*',
  '/jadwal tambah <hari> | <mulai>-<selesai> | <matkul> | <ruang (opsional)>',
  '/jadwal hari ini',
  '/jadwal besok',
  '/jadwal <hari>        (mis. /jadwal kamis)',
  '/jadwal minggu ini    (semua jadwal)',
  '/jadwal hapus <id>',
  '',
  'Contoh: /jadwal tambah senin | 08:00-09:40 | Kalkulus | GK1-204',
].join('\n');

export function formatJadwalHari(hari, { withId = false } = {}) {
  const rows = Jadwal.byHari(hari);
  if (!rows.length) return null;
  return rows
    .map((j) => {
      const id = withId ? `#${j.id} ` : '';
      const ruang = j.ruang ? ` @ ${j.ruang}` : '';
      return `${id}🕘 ${j.jam_mulai}–${j.jam_selesai}  ${j.matkul}${ruang}`;
    })
    .join('\n');
}

function show(hari, label) {
  const body = formatJadwalHari(hari, { withId: true });
  return body ? `📅 *Jadwal ${label}*\n\n${body}` : `📅 ${label}: tidak ada kuliah. Santai dulu 😌`;
}

function semua() {
  const rows = Jadwal.all();
  if (!rows.length) return 'Belum ada jadwal. Tambah dengan:\n/jadwal tambah senin | 08:00-09:40 | Kalkulus | GK1-204';
  const out = ['📅 *Jadwal mingguan*'];
  for (const h of [1, 2, 3, 4, 5, 6, 0]) {
    const body = formatJadwalHari(h, { withId: true });
    if (body) out.push('', `*${namaHari(h)}*`, body);
  }
  return out.join('\n');
}

function tambah(text) {
  const parts = text.split('|').map((p) => p.trim());
  if (parts.length < 3 || parts.length > 4 || parts.slice(0, 3).some((p) => !p)) {
    return `Formatnya kurang pas.\n\n${USAGE}`;
  }
  const [hariRaw, jamRaw, matkul, ruang] = parts;
  const hari = parseHari(hariRaw);
  if (hari === null) return `Hari "${hariRaw}" tidak dikenal. Pakai senin, selasa, ..., minggu.`;

  const [mulaiRaw, selesaiRaw] = jamRaw.split(/\s*[-–]\s*|\s+s\.?d\.?\s+|\s+sampai\s+/);
  const mulai = parseJam(mulaiRaw);
  const selesai = parseJam(selesaiRaw);
  if (!mulai || !selesai) return `Jam "${jamRaw}" tidak kebaca. Contoh: 08:00-09:40`;
  if (selesai <= mulai) return 'Jam selesai harus setelah jam mulai.';

  const id = Jadwal.add(hari, mulai, selesai, matkul, ruang);
  return `✅ Jadwal #${id} ditambah: ${namaHari(hari)} ${mulai}–${selesai} ${matkul}${ruang ? ` @ ${ruang}` : ''}`;
}

function hapus(arg) {
  const id = Number(String(arg || '').replace(/^#/, ''));
  if (!Number.isInteger(id) || id <= 0) return 'Format: /jadwal hapus <id>\nLihat id di /jadwal minggu ini';
  return Jadwal.remove(id) ? `🗑️ Jadwal #${id} dihapus.` : `Jadwal #${id} tidak ditemukan.`;
}

export default {
  name: 'jadwal',
  aliases: ['j', 'jdw'],
  help: '/jadwal — jadwal kuliah',
  run({ args }) {
    const text = args.trim();
    const lower = text.toLowerCase();
    const [sub, ...rest] = text.split(/\s+/);
    const subLower = (sub || '').toLowerCase();
    const now = new Date();

    if (!text || lower === 'help') return USAGE;
    if (lower === 'hari ini' || lower === 'hariini' || lower === 'today') {
      return show(now.getDay(), `hari ini (${formatTanggal(now)})`);
    }
    if (lower === 'besok') {
      const b = new Date(now);
      b.setDate(b.getDate() + 1);
      return show(b.getDay(), `besok (${formatTanggal(b)})`);
    }
    if (lower === 'minggu ini' || lower === 'semua' || lower === 'all' || lower === 'list') return semua();
    if (subLower === 'tambah' || subLower === 'add') return tambah(rest.join(' '));
    if (subLower === 'hapus' || subLower === 'del') return hapus(rest[0]);

    const hari = parseHari(lower);
    if (hari !== null) return show(hari, namaHari(hari));

    return USAGE;
  },
};
