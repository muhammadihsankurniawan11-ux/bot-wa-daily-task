import { Tugas } from '../db.js';
import { parseDeadline, toDateTimeStr, formatDeadline, relativeLabel } from '../utils/time.js';

const USAGE = [
  '*Tugas*',
  '/tugas <matkul> | <judul> | <deadline>',
  '/tugas list',
  '/tugas done <id>',
  '/tugas hapus <id>',
  '',
  'Contoh deadline: 20/12, 20/12 13:00, 2026-12-20 23:00, besok, lusa, jumat 10:00',
  'Kalau jam tidak ditulis, deadline = 23:59.',
].join('\n');

export function formatTugasLine(t, now = new Date()) {
  return `#${t.id} [${t.matkul}] ${t.judul}\n    ⏰ ${formatDeadline(t.deadline)} (${relativeLabel(t.deadline, now)})`;
}

function list() {
  const rows = Tugas.pending();
  if (!rows.length) return '🎉 Tidak ada tugas yang belum selesai.';
  const now = new Date();
  return [`📚 *Tugas belum selesai* (${rows.length})`, '', ...rows.map((t) => formatTugasLine(t, now))].join('\n');
}

function parseId(s) {
  const id = Number(String(s || '').replace(/^#/, ''));
  return Number.isInteger(id) && id > 0 ? id : null;
}

function done(arg) {
  const id = parseId(arg);
  if (!id) return 'Format: /tugas done <id>\nLihat id di /tugas list';
  const t = Tugas.get(id);
  if (!t) return `Tugas #${id} tidak ditemukan.`;
  if (t.done) return `Tugas #${id} sudah ditandai selesai sebelumnya.`;
  Tugas.markDone(id);
  return `✅ Mantap! Tugas #${id} selesai: [${t.matkul}] ${t.judul}`;
}

function hapus(arg) {
  const id = parseId(arg);
  if (!id) return 'Format: /tugas hapus <id>';
  const t = Tugas.get(id);
  if (!t) return `Tugas #${id} tidak ditemukan.`;
  Tugas.remove(id);
  return `🗑️ Tugas #${id} dihapus: [${t.matkul}] ${t.judul}`;
}

function add(text) {
  const parts = text.split('|').map((p) => p.trim());
  if (parts.length !== 3 || parts.some((p) => !p)) {
    return `Formatnya kurang pas.\n\n${USAGE}`;
  }
  const [matkul, judul, deadlineRaw] = parts;
  const d = parseDeadline(deadlineRaw);
  if (!d) return `Deadline "${deadlineRaw}" tidak kebaca.\nContoh: 20/12, 20/12 13:00, besok, jumat 10:00`;

  const deadline = toDateTimeStr(d);
  const id = Tugas.add(matkul, judul, deadline);
  const warn = d < new Date() ? '\n⚠️ Deadline ini sudah lewat, cek lagi ya.' : '';
  return `📝 Tugas #${id} dicatat\n[${matkul}] ${judul}\n⏰ ${formatDeadline(deadline)} (${relativeLabel(deadline)})${warn}\n\nReminder: H-3, H-1, dan pagi hari H.`;
}

export default {
  name: 'tugas',
  aliases: ['t', 'tgs'],
  help: '/tugas — deadline tracker tugas kuliah',
  run({ args }) {
    const text = args.trim();
    const [sub, ...rest] = text.split(/\s+/);
    switch ((sub || '').toLowerCase()) {
      case '':
      case 'help':
        return USAGE;
      case 'list':
      case 'ls':
        return list();
      case 'done':
      case 'selesai':
        return done(rest[0]);
      case 'hapus':
      case 'del':
        return hapus(rest[0]);
      default:
        return add(text);
    }
  },
};
