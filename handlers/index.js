import { config } from '../config.js';
import tugas from './tugas.js';
import jadwal from './jadwal.js';
import brief from './brief.js';

// Tambah fitur baru: buat file di handlers/, lalu daftarkan di sini.
const handlers = [tugas, jadwal, brief];

const registry = new Map();
for (const h of handlers) {
  registry.set(h.name, h);
  for (const a of h.aliases || []) registry.set(a, h);
}

function helpText() {
  return [
    '🤖 *Bot Harian* — daftar perintah',
    '',
    ...handlers.map((h) => h.help),
    '/help — tampilkan pesan ini',
    '',
    'Ketik perintah tanpa argumen (mis. /tugas) untuk lihat cara pakainya.',
  ].join('\n');
}

/**
 * Parse teks & jalankan handler. Return string balasan, atau null kalau
 * pesannya bukan perintah (bot diam saja).
 */
export async function handleCommand(text, ctx = {}) {
  const trimmed = String(text || '').trim();
  if (!trimmed.startsWith(config.prefix)) return null;

  const body = trimmed.slice(config.prefix.length);
  const match = /^(\S+)\s*([\s\S]*)$/.exec(body);
  if (!match) return null;
  const cmd = match[1].toLowerCase();
  const args = match[2] || '';

  if (cmd === 'help' || cmd === 'menu' || cmd === 'start') return helpText();

  const handler = registry.get(cmd);
  if (!handler) return `Perintah /${cmd} tidak dikenal. Ketik /help.`;

  try {
    return await handler.run({ args, ...ctx });
  } catch (err) {
    ctx.logger?.error({ err, cmd }, 'handler error');
    return `⚠️ Error waktu menjalankan /${cmd}: ${err.message}`;
  }
}
