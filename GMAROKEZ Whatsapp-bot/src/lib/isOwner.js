'use strict';

/**
 * ============================================================
 *  OWNER IDENTIFIER  —  GMAROKEZ
 *  Creator: Sir-Nalole
 * ============================================================
 *  Mengambil nomor Sir-Nalole dari:
 *    1. process.env.OWNER_NUMBER  (dipisah koma)
 *    2. fallback DEFAULT_OWNER_NUMBER
 *
 *  Mendukung format:
 *    - 6281282378763          (mentah)
 *    - 6281282378763@s.whatsapp.net
 *    - 6281282378763@lid      (WhatsApp baru)
 * ============================================================
 */

const DEFAULT_OWNER_NUMBER = '6281282378763';
const OFFICIAL_NAME = 'Sir-Nalole';

/* Buang semua karakter non-digit */
const digitsOnly = (v) => String(v).replace(/\D/g, '');

/* Kumpulan nomor owner, bentuk digit saja */
const OWNER_NUMBERS = new Set(
  (process.env.OWNER_NUMBER || DEFAULT_OWNER_NUMBER)
    .split(',')
    .map((s) => digitsOnly(s))
    .filter((s) => s.length >= 10)
);

/** Ambil digit dari JID apa pun (s.whatsapp.net / lid / dsb) */
function digitsOf(jid) {
  return digitsOnly(String(jid || '').split('@')[0]);
}

/**
 * Apakah JID ini milik owner?
 * @param {string} jid contoh: 6281282378763@s.whatsapp.net
 */
function isOwner(jid) {
  if (!jid) return false;
  const d = digitsOf(jid);
  if (!d) return false;
  if (OWNER_NUMBERS.has(d)) return true;
  // tolerate satu digit typo di depan (mis. 0 di awal)
  return [...OWNER_NUMBERS].some((n) => d.endsWith(n) || n.endsWith(d));
}

/**
 * Cek pengirim pesan. Di grup, identitas diambil dari participant.
 * @param {object} ctx
 * @param {object} msg pesan mentah Baileys (opsional)
 */
function isOwnerMsg(ctx, msg) {
  const candidates = [
    msg?.key?.participant,
    msg?.key?.remoteJid,
    ctx?.sender,
    ctx?.msg?.key?.participant,
  ];
  return candidates.some((c) => c && c !== 'status@broadcast' && isOwner(c));
}

/** Nama resmi developer */
function ownerName() {
  return OFFICIAL_NAME;
}

/** Balasan penolak standar */
const DENY_TEXT =
  '⚠️ Akses ditolak!\n' +
  'Perintah ini hanya dapat dijalankan oleh\n' +
  'Creator ' + OFFICIAL_NAME + '.';

/**
 * Guard untuk command owner.
 * @returns {boolean} true kalau HARUS lanjut (owner)
 */
function requireOwner(ctx, msg) {
  if (isOwnerMsg(ctx, msg)) return true;
  ctx.reply(DENY_TEXT);
  return false;
}

function ownerList() {
  return [...OWNER_NUMBERS];
}

module.exports = {
  isOwner,
  isOwnerMsg,
  requireOwner,
  ownerName,
  ownerList,
  digitsOf,
  DENY_TEXT,
  OFFICIAL_NAME,
  DEFAULT_OWNER_NUMBER,
};
