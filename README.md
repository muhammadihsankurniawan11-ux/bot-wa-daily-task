# Bot WhatsApp Harian (Mahasiswa)

Bot WA pribadi: deadline tugas, jadwal kuliah, dan morning brief.
Node.js + Baileys v7 (Linked Devices / pairing code) + SQLite + node-cron. Timezone Asia/Jakarta.

## Struktur

```
wa-bot/
├── index.js          # koneksi Baileys, pairing code, terima pesan, whitelist
├── config.js         # baca .env, set TZ=Asia/Jakarta
├── db.js             # SQLite (better-sqlite3): tabel tugas, jadwal, sent_log
├── scheduler.js      # node-cron tiap menit: morning brief + reminder H-3/H-1/H
├── handlers/
│   ├── index.js      # router /perintah -> handler
│   ├── tugas.js      # /tugas
│   ├── jadwal.js     # /jadwal
│   └── brief.js      # /brief + builder morning brief
├── utils/time.js     # parser tanggal/jam (bahasa Indonesia)
└── test/bot.test.js  # tes parser, command, dan aturan scheduler
```

## Setup

1. Node.js 20+ (disarankan 22 LTS).
2. Install:
   ```bash
   npm install
   ```
3. Salin `.env.example` jadi `.env`, isi `OWNER_NUMBER` (nomor WA pribadimu) dan `BOT_NUMBER` (nomor eSIM XL), format `62xxx`.
4. Jalankan:
   ```bash
   npm start
   ```
5. Pertama kali, terminal menampilkan **PAIRING CODE**. Di HP yang pakai nomor bot:
   WhatsApp → Perangkat tertaut → Tautkan perangkat → *Tautkan dengan nomor telepon saja* → masukkan kode.
   Sesi disimpan di `auth/`, jadi berikutnya tidak perlu pairing lagi.
6. Dari nomor pribadimu, chat ke nomor bot: `/help`.

> Kalau sesi rusak / logout: hapus folder `auth/` lalu `npm start` lagi.

## Perintah

| Perintah | Fungsi |
|---|---|
| `/tugas <matkul> \| <judul> \| <deadline>` | catat tugas |
| `/tugas list` | tugas belum selesai, urut deadline |
| `/tugas done <id>` / `/tugas hapus <id>` | tandai selesai / hapus |
| `/jadwal tambah <hari> \| <mulai>-<selesai> \| <matkul> \| <ruang>` | tambah jadwal (ruang opsional) |
| `/jadwal hari ini` / `/jadwal besok` / `/jadwal kamis` | lihat jadwal |
| `/jadwal minggu ini` / `/jadwal hapus <id>` | semua jadwal / hapus |
| `/brief` | morning brief manual |

Format deadline: `20/12`, `20/12 13:00`, `20/12/2026`, `2026-12-20 08:30`, `hari ini 17:00`, `besok`, `lusa jam 9`, `jumat 10:00`. Tanpa jam → 23:59.

## Jadwal notifikasi (WIB)

- **Morning brief** (`MORNING_TIME`, default 06:00): jadwal hari ini + tugas yang deadline-nya ≤ 3 hari.
- **H-3 dan H-1**: dikirim jam `REMINDER_TIME` (default 19:00).
- **Hari H**: dikirim jam `MORNING_TIME`, selama deadline belum lewat.

Scheduler cek tiap menit, dan setiap notifikasi yang terkirim dicatat di tabel `sent_log`. Jadi tidak ada yang terkirim dobel, dan notifikasi yang kelewat karena bot mati tetap dikirim begitu bot nyala lagi di hari yang sama. Brief yang telat hanya dikirim sampai jam 12.

## Keamanan

- Bot hanya merespons pesan dari `OWNER_NUMBER`. Pesan lain (termasuk grup) diabaikan tanpa balasan.
- WhatsApp kadang mengirim ID `@lid` alih-alih nomor HP. Bot mencoba memetakan ID itu ke nomor HP dulu. Kalau `/help` tidak dibalas dan log menunjukkan `pesan dari nomor non-whitelist`, salin angka `xxxx@lid` dari log ke `OWNER_LID` di `.env`.
- Jangan commit `auth/`, `.env`, `data/` (sudah ada di `.gitignore`).
- Baileys bukan API resmi WhatsApp. Pakai wajar (bot pribadi, tidak spam) supaya nomor bot aman.

## Menjalankan 24/7

Contoh dengan pm2 di VPS atau PC yang selalu nyala:
```bash
npm i -g pm2 && pm2 start npm --name wa-bot -- start && pm2 save
```

## Menambah fitur (mis. /todo, /keluar)

1. Buat `handlers/todo.js` yang export `{ name, aliases, help, run({ args }) }`. `run` me-return teks balasan.
2. Tambah tabel di `db.js`.
3. Daftarkan di array `handlers` pada `handlers/index.js`.
4. Kalau butuh notifikasi terjadwal, tambahkan aturannya di `collectDue()` di `scheduler.js` dengan `key` unik.

## Tes

```bash
npm test
```
