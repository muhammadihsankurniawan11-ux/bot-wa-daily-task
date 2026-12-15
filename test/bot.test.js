import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

// DB sementara, diset sebelum modul bot di-import
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wabot-'));
process.env.DB_PATH = path.join(tmp, 'test.db');
process.env.OWNER_NUMBER = '6281200000000';
process.env.MORNING_TIME = '06:00';
process.env.REMINDER_TIME = '19:00';

let time, handleCommand, collectDue, db;
before(async () => {
  time = await import('../utils/time.js');
  ({ handleCommand } = await import('../handlers/index.js'));
  ({ collectDue } = await import('../scheduler.js'));
  ({ db } = await import('../db.js'));
});

// Selasa, 15 Des 2026 10:00 WIB
const NOW = new Date(2026, 11, 15, 10, 0);

test('timezone WIB', () => {
  assert.equal(new Date('2026-12-15T00:00:00Z').getHours(), 7);
});

test('parseDeadline', () => {
  const p = (s) => { const d = time.parseDeadline(s, NOW); return d && time.toDateTimeStr(d); };
  assert.equal(p('20/12'), '2026-12-20 23:59');
  assert.equal(p('20/12 13.00'), '2026-12-20 13:00');
  assert.equal(p('2026-12-20 08:30'), '2026-12-20 08:30');
  assert.equal(p('5/1'), '2027-01-05 23:59');
  assert.equal(p('besok'), '2026-12-16 23:59');
  assert.equal(p('lusa jam 9'), '2026-12-17 09:00');
  assert.equal(p('jumat 10:00'), '2026-12-18 10:00');
  assert.equal(p('selasa'), '2026-12-15 23:59');
  assert.equal(p('hari ini 17:00'), '2026-12-15 17:00');
  assert.equal(p('31/2'), null);
  assert.equal(p('20.12'), null);
  assert.equal(p('kapan2'), null);
});

test('command /tugas & /jadwal', async () => {
  let r = await handleCommand('/tugas Kalkulus | Latihan bab 3 | 18/12/2026 23:00');
  assert.match(r, /Tugas #1 dicatat/);
  r = await handleCommand('/tugas Basis Data | ERD | 2026-12-16 08:00');
  assert.match(r, /#2/);
  r = await handleCommand('/tugas Fisika | Laporan | 2026-12-25');
  r = await handleCommand('/tugas cuma | dua');
  assert.match(r, /kurang pas/);
  r = await handleCommand('/tugas list');
  assert.match(r, /Tugas belum selesai\* \(3\)/);
  assert.ok(r.indexOf('#2') < r.indexOf('#1'), 'urut deadline');

  r = await handleCommand('/jadwal tambah selasa | 08:00-09:40 | Kalkulus | GK1-204');
  assert.match(r, /Jadwal #1 ditambah: Selasa 08:00–09:40 Kalkulus @ GK1-204/);
  r = await handleCommand('/jadwal tambah rabu | 13.00 - 15.30 | Basis Data');
  assert.match(r, /Rabu 13:00–15:30/);
  r = await handleCommand('/jadwal tambah rabu | 10:00-09:00 | X');
  assert.match(r, /harus setelah/);
  r = await handleCommand('/jadwal rabu');
  assert.match(r, /Basis Data/);
  r = await handleCommand('/jadwal minggu ini');
  assert.match(r, /\*Selasa\*[\s\S]*\*Rabu\*/);
  assert.match(await handleCommand('/halo'), /tidak dikenal/);
  assert.equal(await handleCommand('halo bot'), null);
  assert.match(await handleCommand('/help'), /\/tugas/);
});

test('scheduler: brief + reminder H-3 / H-1 / H', async () => {
  const keys = (now) => collectDue(now).map((d) => d.key);
  const mark = (now) => collectDue(now).forEach((d) => db.prepare('INSERT OR IGNORE INTO sent_log(key) VALUES (?)').run(d.key));

  // Selasa 15/12 05:59 → belum apa-apa
  assert.deepEqual(keys(new Date(2026, 11, 15, 5, 59)), []);
  // 06:00 → brief (tugas #1 18/12 = H-3 tapi baru jam 19)
  const at6 = collectDue(new Date(2026, 11, 15, 6, 0));
  assert.deepEqual(at6.map((d) => d.key), ['brief:2026-12-15']);
  assert.match(at6[0].text, /Kalkulus @ GK1-204/);
  assert.match(at6[0].text, /#2 \[Basis Data\] ERD/);
  assert.match(at6[0].text, /#1 \[Kalkulus\]/);
  assert.doesNotMatch(at6[0].text, /Fisika/);
  assert.match(at6[0].text, /\+1 tugas lain/);
  mark(new Date(2026, 11, 15, 6, 0));
  assert.deepEqual(keys(new Date(2026, 11, 15, 6, 1)), [], 'brief tidak dobel');

  // 19:00 → H-3 untuk #1 (18/12) dan H-1 untuk #2 (16/12)
  assert.deepEqual(keys(new Date(2026, 11, 15, 19, 0)).sort(), ['tugas:1:H-3', 'tugas:2:H-1']);
  mark(new Date(2026, 11, 15, 19, 0));
  assert.deepEqual(keys(new Date(2026, 11, 15, 19, 1)), []);

  // Rabu 16/12 07:30 (bot baru nyala) → brief + hari H untuk #2 (08:00)
  assert.deepEqual(keys(new Date(2026, 11, 16, 7, 30)).sort(), ['brief:2026-12-16', 'tugas:2:H']);
  // Rabu 13:00 → brief sudah lewat cutoff, #2 sudah lewat deadline
  assert.deepEqual(keys(new Date(2026, 11, 16, 13, 0)), []);

  // Tugas selesai → tidak di-remind
  await handleCommand('/tugas done 1');
  assert.match(await handleCommand('/tugas done 1'), /sudah ditandai/);
  const k = keys(new Date(2026, 11, 17, 19, 0)); // H-1 #1 kalau belum done
  assert.ok(!k.includes('tugas:1:H-1'));
});
