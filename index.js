import { config } from './config.js'; // import pertama: set TZ + baca .env
import readline from 'node:readline/promises';
import pino from 'pino';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  isLidUser,
  isPnUser,
  jidDecode,
  normalizeMessageContent,
  Browsers,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { handleCommand } from './handlers/index.js';
import { startScheduler } from './scheduler.js';

const logger = pino({ level: config.logLevel });
const baileysLogger = pino({ level: 'warn' }); // log internal Baileys sangat berisik

if (!config.ownerNumbers.length) {
  logger.fatal('OWNER_NUMBER belum diisi di .env');
  process.exit(1);
}

let currentSock = null; // socket yang sedang terkoneksi (dipakai scheduler)
let schedulerStarted = false;
let pairingRequested = false;

async function askBotNumber() {
  if (config.botNumber) return config.botNumber;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ans = await rl.question('Nomor WA bot (format 62xxx): ');
  rl.close();
  return ans.replace(/\D/g, '');
}

/** Ambil teks dari berbagai tipe pesan (chat biasa, reply, caption gambar, dll). */
function getText(msg) {
  const m = normalizeMessageContent(msg.message);
  if (!m) return '';
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    ''
  );
}

/**
 * Cari nomor HP pengirim. Di Baileys v7 WhatsApp sering pakai LID (xxx@lid)
 * alih-alih nomor HP, jadi coba beberapa sumber.
 */
async function senderNumber(sock, key) {
  const candidates = [key.remoteJid, key.remoteJidAlt];
  for (const jid of candidates) {
    if (jid && isPnUser(jid)) return jidDecode(jid)?.user;
  }
  const lid = candidates.find((j) => j && isLidUser(j));
  if (lid) {
    try {
      const pn = await sock.signalRepository?.lidMapping?.getPNForLID(lid);
      if (pn) return jidDecode(pn)?.user;
    } catch {
      /* mapping belum ada */
    }
  }
  return null;
}

async function connect() {
  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

  const sock = makeWASocket({
    version,
    auth: state,
    logger: baileysLogger,
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false, // biar notifikasi di HP bot tetap muncul
    syncFullHistory: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    // Belum login → minta pairing code (sekali saja per proses)
    if (qr && !sock.authState.creds.registered && !pairingRequested) {
      pairingRequested = true;
      try {
        const number = await askBotNumber();
        const code = await sock.requestPairingCode(number);
        const pretty = code?.match(/.{1,4}/g)?.join('-') ?? code;
        logger.info('========================================');
        logger.info(`PAIRING CODE: ${pretty}`);
        logger.info('Di HP bot (eSIM XL): WhatsApp > Perangkat tertaut > Tautkan perangkat');
        logger.info('> "Tautkan dengan nomor telepon saja" > masukkan kode di atas');
        logger.info('========================================');
      } catch (err) {
        pairingRequested = false;
        logger.error({ err: err.message }, 'gagal minta pairing code');
      }
    }

    if (connection === 'open') {
      currentSock = sock;
      logger.info(`✅ Terhubung sebagai ${sock.user?.id}`);
      if (!schedulerStarted) {
        startScheduler(() => currentSock, logger);
        schedulerStarted = true;
      }
    }

    if (connection === 'close') {
      if (currentSock === sock) currentSock = null;
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        logger.fatal(`Sesi logout. Hapus folder "${config.authDir}" lalu jalankan ulang untuk pairing lagi.`);
        process.exit(1);
      }
      // restartRequired (515) normal terjadi sekali setelah pairing berhasil
      logger.warn({ code }, 'koneksi terputus, reconnect dalam 3 detik...');
      setTimeout(() => connect().catch((e) => logger.error(e, 'reconnect gagal')), 3000);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return; // abaikan sinkronisasi history

    for (const msg of messages) {
      try {
        const { key } = msg;
        if (!msg.message || key.fromMe) continue;
        if (!key.remoteJid || key.remoteJid.endsWith('@g.us') || key.remoteJid === 'status@broadcast') continue;

        const text = getText(msg);
        if (!text.startsWith(config.prefix)) continue; // bukan perintah, diam saja

        // Whitelist: cuma nomor owner yang dilayani. Selain itu diabaikan tanpa balasan.
        const number = await senderNumber(sock, key);
        const lidUser = [key.remoteJid, key.remoteJidAlt].filter((j) => j && isLidUser(j)).map((j) => jidDecode(j)?.user)[0];
        const allowed =
          (number && config.ownerNumbers.includes(number)) || (lidUser && config.ownerLids.includes(lidUser));
        if (!allowed) {
          logger.warn({ from: key.remoteJid, alt: key.remoteJidAlt, number }, 'pesan dari nomor non-whitelist, diabaikan (kalau ini kamu, isi OWNER_LID di .env)');
          continue;
        }

        const reply = await handleCommand(text, { logger });
        if (!reply) continue;

        await sock.readMessages([key]).catch(() => {});
        await sock.sendMessage(key.remoteJid, { text: reply }, { quoted: msg });
      } catch (err) {
        logger.error({ err }, 'gagal memproses pesan');
      }
    }
  });
}

process.on('unhandledRejection', (err) => logger.error({ err }, 'unhandledRejection'));

connect().catch((err) => {
  logger.fatal({ err }, 'gagal start bot');
  process.exit(1);
});
