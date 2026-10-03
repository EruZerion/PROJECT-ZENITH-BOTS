'use strict';

/**
 * Regression: identitas LID (WhatsApp identitas baru).
 *
 * BUG YANG DIPERBAIKI:
 *  1) rbac membaca `sock.userJid` yang TIDAK ADA di Baileys
 *     (yang ada `sock.user.id`). Akibatnya `botIsAdmin()` selalu
 *     false -> `.linkgroup` dsb. bilang "BOT BELUM ADMIN" padahal
 *     bot memang admin di grup itu.
 *
 *  2) `botIsAdmin`/`senderIsAdmin` mencocokkan JID dengan cara
 *     membandingkan digit yang saling "endsWith". Untuk akun LID
 *     ini salah, dan bisa salah positif antar akun.
 *
 *  3) `isOwner()` hanya mengenali owner lewat nomor telepon. Akun
 *     owner berformat LID tidak punya nomor telepon di JID-nya,
 *     jadi selalu ditolak ("hanya untuk owner").
 *
 * Jalankan: node scripts/test-identity.js
 */

const path = require('path');
const ROOT = path.join(__dirname, '..');

process.loadEnvFile(path.join(ROOT, '.env'));
const isOwnerLib = require(path.join(ROOT, 'src/lib/isOwner'));
const rbac = require(path.join(ROOT, 'src/lib/rbac'));

let pass = 0;
let fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FAIL ' + n); } };
const section = (t) => console.log('\n=== ' + t + ' ===');

const OWNER_PN = (process.env.OWNER_NUMBER || '6281282378763').split(',')[0].trim();
const BOT_LID = '213845000111222@lid';
const ASING_LID = '999888777666@lid';
const GRUP = '120363000000000000@g.us';

/* ============================================================ */
section('1. botJidOf (sock.userJid tidak pernah ada)');

{
  ok('baca sock.user.id',
    rbac.botJidOf({ user: { id: '628111@s.whatsapp.net' } }) === '628111@s.whatsapp.net');

  // Inilah bentuk yang dipakai test lama, dan TIDAK ada di Baileys nyata.
  ok('sock tanpa user -> null (tidak crash)',
    rbac.botJidOf({}) === null);

  ok('fallback dipakai kalau socket kosong',
    rbac.botJidOf(null, 'fallback@lid') === 'fallback@lid');

  ok('userJid lama tetap dihormati',
    rbac.botJidOf({ userJid: 'legacy@s.whatsapp.net' }) === 'legacy@s.whatsapp.net');
}

/* ============================================================ */
section('2. botIsAdmin dengan identitas LID');

{
  const meta = {
    id: GRUP,
    participants: [
      { id: BOT_LID, admin: 'admin' },
      { id: ASING_LID, admin: 'superadmin' },
      { id: '628999@s.whatsapp.net', admin: null },
    ],
  };

  ok('bot LID terdeteksi admin', rbac.botIsAdmin(meta, BOT_LID) === true);
  ok('bot LID + device suffix terdeteksi',
    rbac.botIsAdmin(meta, '213845000111222:7@lid') === true);
  ok('bukan admin -> false',
    rbac.botIsAdmin(meta, '628999@s.whatsapp.net') === false);
  ok('meta null aman', rbac.botIsAdmin(null, BOT_LID) === false);
  ok('sockJid null aman', rbac.botIsAdmin(meta, null) === false);
}

/* ============================================================ */
section('3. Anti false-positive antar akun');

{
  ok('dua LID berbeda tidak dianggap sama',
    rbac.sameIdentity('213845000111222@lid', '999888777666@lid') === false);

  ok('LID yang berakhiran sama tidak dianggap sama',
    rbac.sameIdentity('123456@lid', '2123456@lid') === false);

  ok('nomor vs nomor sama = true',
    rbac.sameIdentity('628111@s.whatsapp.net', '628111@lid') === true);

  ok('looksPhone: nomor realistis', rbac.looksPhone('6281282378763') === true);

  // CATATAN: LID dan nomor telepon sama-samaSusunan digit, jadi
  // PANJANG saja tidak bisa membedakan keduanya - dan memang tidak
  // perlu. Yang mencegah false positive adalah sameIdentity() yang
  // menuntut digit PERSIS SAMA, bukan "endsWith".
  ok('looksPhone: 12 digit dianggap phone (see catatan)',
    rbac.looksPhone('213845000111') === true);
  ok('looksPhone: terlalu pendek bukan phone', rbac.looksPhone('12345') === false);
  ok('looksPhone: terlalu panjang bukan phone', rbac.looksPhone('213845000111222333') === false);
}

/* ============================================================ */
section('4. senderIsAdmin lintas format');

{
  const meta = {
    id: GRUP,
    participants: [{ id: BOT_LID, admin: 'admin' }],
  };
  ok('pengirim LID yang sama dikenali',
    rbac.senderIsAdmin(meta, BOT_LID) === true);
  ok('pengirim lain tidak',
    rbac.senderIsAdmin(meta, ASING_LID) === false);
  ok('pengirim kosong aman',
    rbac.senderIsAdmin(meta, '') === false);
}

/* ============================================================ */
section('5. rbac.resolve: bot LID admin lolos guard');

(async () => {
  const meta = {
    id: GRUP,
    participants: [
      { id: BOT_LID, admin: 'admin' },
      { id: ASING_LID, admin: 'superadmin' },
      { id: '628999@s.whatsapp.net', admin: null },
    ],
  };
  const sock = { user: { id: BOT_LID }, groupMetadata: async () => meta };
  const ctx = { jid: GRUP, isGroup: true, sender: BOT_LID, sock, msg: { key: { participant: BOT_LID } } };

  rbac.clearMetaCache();
  const res = await rbac.resolve(ctx, { need: 'botadmin' });
  ok('bot admin LID -> guard LOLOS', res.ok === true, res.reason);
  ok('  isBotAdmin true', res.isBotAdmin === true);

  // Bot admin, tapi pengirim bukan admin -> harus tetap ditolak.
  const ctxMember = { ...ctx, sender: '628999@s.whatsapp.net', msg: { key: { participant: '628999@s.whatsapp.net' } } };
  rbac.clearMetaCache();
  const res2 = await rbac.resolve(ctxMember, { need: 'botadmin' });
  ok('member tetap ditolak walau bot admin', res2.ok === false);
  ok('  alasan = admin (bukan botadmin)', res2.reason === 'admin', res2.reason);

  /* --- REGRESI: owner TIDAK boleh melewati syarat "bot admin" --- */
  section('5b. Owner tidak boleh bypass syarat botadmin');

  const OWNER_LID_TEST = '210987654321000@lid';
  const ctxOwnerLid = {
    jid: GRUP,
    isGroup: true,
    sender: OWNER_LID_TEST,
    sock,
    msg: {
      key: {
        participant: OWNER_LID_TEST,
        participantPn: OWNER_PN,
        remoteJid: GRUP,
      },
    },
  };
  // Pastikan owner LID dikenali lebih dulu.
  isOwnerLib.rememberOwnerJid(ctxOwnerLid.msg);

  // Bot BUKAN admin -> owner pun harus ditolak.
  const metaNoBot = {
    id: GRUP,
    participants: [
      { id: BOT_LID, admin: null },
      { id: OWNER_LID_TEST, admin: 'superadmin' },
    ],
  };
  const sockNoBot = { user: { id: BOT_LID }, groupMetadata: async () => metaNoBot };

  rbac.clearMetaCache();
  const resOwnerNoBot = await rbac.resolve(
    { ...ctxOwnerLid, sock: sockNoBot },
    { need: 'botadmin' }
  );
  ok('owner + bot bukan admin -> DITOLAK', resOwnerNoBot.ok === false,
    'ok=' + resOwnerNoBot.ok);
  ok('  alasan = botadmin', resOwnerNoBot.reason === 'botadmin', resOwnerNoBot.reason);

  // Bot admin -> owner boleh.
  rbac.clearMetaCache();
  const resOwnerBot = await rbac.resolve(ctxOwnerLid, { need: 'botadmin' });
  ok('owner + bot admin -> LOLOS', resOwnerBot.ok === true, resOwnerBot.reason);

  // Owner-only tetap lewat walau di luar grup.
  rbac.clearMetaCache();
  const resOwnerPm = await rbac.resolve(
    { ...ctxOwnerLid, isGroup: false },
    { need: 'owner' }
  );
  ok('owner tetap boleh untuk level owner', resOwnerPm.ok === true);

  /* --- .mentions: owner LID harus boleh --- */
  section('6. .mentions untuk owner berformat LID');

  const LID_FILE = path.join(ROOT, 'database', 'owner-lid.json');
  const fs = require('fs');
  if (fs.existsSync(LID_FILE)) fs.unlinkSync(LID_FILE);
  delete require.cache[require.resolve(path.join(ROOT, 'src/lib/isOwner'))];
  const io = require(path.join(ROOT, 'src/lib/isOwner'));

  const OWNER_LID = '210987654321000@lid';
  const msgOwner = {
    key: { participant: OWNER_LID, participantPn: OWNER_PN, remoteJid: GRUP },
  };

  ok('LID owner belum dikenal -> bukan owner', io.isOwner(OWNER_LID) === false);

  // Inilah yang terjadi di handler: pesan owner sampai ke bot.
  io.rememberOwnerJid(msgOwner);
  ok('setelah pesan owner, LID-nya jadi owner', io.isOwner(OWNER_LID) === true);
  ok('device suffix tetap dikenali',
    io.isOwner('210987654321000:9@lid') === true);

  const ctxOwner = { sender: OWNER_LID, msg: { key: msgOwner.key } };
  ok('isOwnerMsg: owner LID terdeteksi', io.isOwnerMsg(ctxOwner) === true);

  // Orang lain: tidak boleh ikut jadi owner.
  const msgAsing = {
    key: { participant: ASING_LID, participantPn: '999888777666', remoteJid: GRUP },
  };
  ok('JID asing tidak dihafal', io.rememberOwnerJid(msgAsing) === false);
  ok('LID asing bukan owner', io.isOwner(ASING_LID) === false);

  const ctxAsing = { sender: ASING_LID, msg: { key: msgAsing.key } };
  ok('isOwnerMsg: asing ditolak', io.isOwnerMsg(ctxAsing) === false);

  ok('JID grup tidak pernah jadi owner', io.isOwner(GRUP) === false);
  ok('status broadcast tidak pernah jadi owner', io.isOwner('status@broadcast') === false);

  // group JID tidak boleh ikut tersimpan.
  const tersimpan = JSON.parse(fs.readFileSync(LID_FILE, 'utf8')).lids;
  ok('group JID tidak tersimpan di owner-lid.json',
    !tersimpan.some((j) => j.includes('@g.us')), JSON.stringify(tersimpan));

  /* --- jalur lama harus tetap jalan --- */
  section('7. Jalur nomor telepon tidak rusak');
  ok('nomor owner penuh', io.isOwner(OWNER_PN + '@s.whatsapp.net') === true);
  ok('nomor owner mentah', io.isOwner(OWNER_PN) === true);
  ok('1 digit typo di depan', io.isOwner('0' + OWNER_PN + '@s.whatsapp.net') === true);
  ok('nomor asing ditolak', io.isOwner('999888777666@s.whatsapp.net') === false);
  ok('normalizeJid: device suffix dibuang, domain utuh',
    io.normalizeJid('213:45@lid') === '213@lid');
  ok('normalizeJid tolak grup', io.normalizeJid(GRUP) === null);

  console.log('\n' + '='.repeat(58));
  console.log('  IDENTITY TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(58) + '\n');
  process.exit(fail === 0 ? 0 : 1);
})();
