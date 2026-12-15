import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

fs.mkdirSync(path.dirname(path.resolve(config.dbPath)), { recursive: true });

export const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS tugas (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    matkul      TEXT NOT NULL,
    judul       TEXT NOT NULL,
    deadline    TEXT NOT NULL,             -- 'YYYY-MM-DD HH:mm' (WIB)
    done        INTEGER NOT NULL DEFAULT 0,
    done_at     TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_tugas_pending ON tugas(done, deadline);

  CREATE TABLE IF NOT EXISTS jadwal (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    hari        INTEGER NOT NULL,          -- 0=Minggu ... 6=Sabtu
    jam_mulai   TEXT NOT NULL,             -- 'HH:mm'
    jam_selesai TEXT NOT NULL,             -- 'HH:mm'
    matkul      TEXT NOT NULL,
    ruang       TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_jadwal_hari ON jadwal(hari, jam_mulai);

  -- Catatan notifikasi yang sudah terkirim, supaya scheduler (yang jalan tiap menit)
  -- tidak mengirim hal yang sama dua kali, termasuk setelah bot restart.
  -- key contoh: 'brief:2026-12-15', 'tugas:12:H-3'
  CREATE TABLE IF NOT EXISTS sent_log (
    key      TEXT PRIMARY KEY,
    sent_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
`);

// ---------- Tugas ----------

const stmt = {
  addTugas: db.prepare('INSERT INTO tugas (matkul, judul, deadline) VALUES (?, ?, ?)'),
  pendingTugas: db.prepare('SELECT * FROM tugas WHERE done = 0 ORDER BY deadline ASC, id ASC'),
  getTugas: db.prepare('SELECT * FROM tugas WHERE id = ?'),
  doneTugas: db.prepare("UPDATE tugas SET done = 1, done_at = datetime('now', 'localtime') WHERE id = ? AND done = 0"),
  deleteTugas: db.prepare('DELETE FROM tugas WHERE id = ?'),
  tugasUntil: db.prepare('SELECT * FROM tugas WHERE done = 0 AND deadline <= ? ORDER BY deadline ASC, id ASC'),

  addJadwal: db.prepare('INSERT INTO jadwal (hari, jam_mulai, jam_selesai, matkul, ruang) VALUES (?, ?, ?, ?, ?)'),
  jadwalByHari: db.prepare('SELECT * FROM jadwal WHERE hari = ? ORDER BY jam_mulai ASC, id ASC'),
  allJadwal: db.prepare('SELECT * FROM jadwal ORDER BY hari ASC, jam_mulai ASC, id ASC'),
  deleteJadwal: db.prepare('DELETE FROM jadwal WHERE id = ?'),

  wasSent: db.prepare('SELECT 1 FROM sent_log WHERE key = ?'),
  markSent: db.prepare('INSERT OR IGNORE INTO sent_log (key) VALUES (?)'),
  pruneSent: db.prepare("DELETE FROM sent_log WHERE sent_at < datetime('now', 'localtime', ?)"),
};

export const Tugas = {
  add: (matkul, judul, deadline) => stmt.addTugas.run(matkul, judul, deadline).lastInsertRowid,
  pending: () => stmt.pendingTugas.all(),
  get: (id) => stmt.getTugas.get(id),
  markDone: (id) => stmt.doneTugas.run(id).changes > 0,
  remove: (id) => stmt.deleteTugas.run(id).changes > 0,
  /** Tugas belum selesai dengan deadline <= batas (string 'YYYY-MM-DD HH:mm'). */
  dueBefore: (limit) => stmt.tugasUntil.all(limit),
};

export const Jadwal = {
  add: (hari, mulai, selesai, matkul, ruang) =>
    stmt.addJadwal.run(hari, mulai, selesai, matkul, ruang || null).lastInsertRowid,
  byHari: (hari) => stmt.jadwalByHari.all(hari),
  all: () => stmt.allJadwal.all(),
  remove: (id) => stmt.deleteJadwal.run(id).changes > 0,
};

export const SentLog = {
  has: (key) => !!stmt.wasSent.get(key),
  mark: (key) => stmt.markSent.run(key),
  pruneOlderThan: (days) => stmt.pruneSent.run(`-${days} days`),
};
