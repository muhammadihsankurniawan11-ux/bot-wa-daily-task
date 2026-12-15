import cron from 'node-cron';
import { config } from './config.js';
import { Tugas, SentLog } from './db.js';
import { dayDiff, fromDateTimeStr, toDateStr, formatDeadline } from './utils/time.js';
import { buildMorningBrief } from './handlers/brief.js';

// Morning brief hanya dikirim sampai jam ini. Kalau bot baru nyala jam 13:00,
// brief hari itu dilewati (sudah tidak relevan).
const BRIEF_CUTOFF_HOUR = 12;

const atOrAfter = (now, t) => now.getHours() * 60 + now.getMinutes() >= t.h * 60 + t.m;

/**
 * Hitung notifikasi yang harus dikirim sekarang. Fungsi murni terhadap waktu
 * (`now`) + isi DB, supaya gampang dites. Yang sudah ada di sent_log dilewati.
 *
 * Aturan:
 *  - Morning brief: sekali sehari, mulai MORNING_TIME s/d jam 12.
 *  - H-3 & H-1: dikirim mulai REMINDER_TIME pada hari itu.
 *  - Hari H: dikirim mulai MORNING_TIME, selama deadline belum lewat.
 * Karena syaratnya "sudah lewat jam X" (bukan "tepat jam X"), notifikasi yang
 * kelewat karena bot mati/putus akan tetap terkirim begitu bot nyala lagi di hari yang sama.
 */
export function collectDue(now = new Date()) {
  const due = [];
  const today = toDateStr(now);

  const briefKey = `brief:${today}`;
  if (atOrAfter(now, config.morningTime) && now.getHours() < BRIEF_CUTOFF_HOUR && !SentLog.has(briefKey)) {
    due.push({ key: briefKey, text: buildMorningBrief(now) });
  }

  for (const t of Tugas.pending()) {
    const dl = fromDateTimeStr(t.deadline);
    if (dl <= now) continue; // sudah lewat, tidak di-remind lagi

    const daysLeft = dayDiff(now, dl);
    let kind = null;
    let header = null;
    if (daysLeft === 3 && atOrAfter(now, config.reminderTime)) {
      kind = 'H-3';
      header = '⏳ *Reminder H-3*';
    } else if (daysLeft === 1 && atOrAfter(now, config.reminderTime)) {
      kind = 'H-1';
      header = '⚠️ *Reminder H-1 — deadline besok!*';
    } else if (daysLeft === 0 && atOrAfter(now, config.morningTime)) {
      kind = 'H';
      header = '🚨 *Deadline HARI INI!*';
    }
    if (!kind) continue;

    const key = `tugas:${t.id}:${kind}`;
    if (SentLog.has(key)) continue;
    due.push({
      key,
      text: `${header}\n#${t.id} [${t.matkul}] ${t.judul}\n⏰ ${formatDeadline(t.deadline)}\n\nKalau sudah beres: /tugas done ${t.id}`,
    });
  }
  return due;
}

let running = false;

async function tick(getSock, logger) {
  if (running) return; // tick sebelumnya belum selesai (mis. koneksi lambat)
  running = true;
  try {
    const sock = getSock();
    if (!sock || !config.ownerJid) return; // belum konek: coba lagi menit depan

    for (const item of collectDue()) {
      try {
        await sock.sendMessage(config.ownerJid, { text: item.text });
        SentLog.mark(item.key); // tandai hanya kalau benar-benar terkirim
        logger.info({ key: item.key }, 'notifikasi terkirim');
      } catch (err) {
        logger.warn({ err: err.message, key: item.key }, 'gagal kirim, dicoba lagi menit depan');
        break;
      }
    }
  } catch (err) {
    logger.error({ err }, 'scheduler tick error');
  } finally {
    running = false;
  }
}

/**
 * @param {() => import('@whiskeysockets/baileys').WASocket | null} getSock
 *   fungsi yang mengembalikan socket yang sedang aktif (atau null kalau belum konek).
 *   Pakai getter supaya scheduler tetap jalan walau socket dibuat ulang saat reconnect.
 */
export function startScheduler(getSock, logger) {
  cron.schedule('* * * * *', () => tick(getSock, logger), { timezone: config.timezone });
  // Bersih-bersih sent_log lama tiap jam 03:00
  cron.schedule('0 3 * * *', () => SentLog.pruneOlderThan(60), { timezone: config.timezone });
  logger.info(
    `Scheduler aktif (brief ${config.morningTime.str}, reminder H-3/H-1 ${config.reminderTime.str}, ${config.timezone})`,
  );
}
