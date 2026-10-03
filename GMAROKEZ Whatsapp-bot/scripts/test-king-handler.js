'use strict';

/**
 * Integrasi: .king lewat handler sungguhan.
 * Cek bahwa:
 *  - `.king` benar-benar terkirim ke game (bukan diam)
 *  - alias .king / .raja / .kerajaan jalan
 *  - aktivitas chat TERHITUNG, tapi command TIDAK dihitung
 *  - pesan bot sendiri tidak dihitung
 *
 * Jalankan: node scripts/test-king-handler.js
 */

const path = require('path');
const ROOT = path.join(__dirname, '..');
const handler = require(path.join(ROOT, 'src/handler'));
const store = require(path.join(ROOT, 'src/games/kingStore'));
const ratelimit = require(path.join(ROOT, 'src/lib/ratelimit'));
const ownerLib = require(path.join(ROOT, 'src/lib/isOwner'));

let pass = 0;
let fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FAIL ' + n); } };

const G = '120363000000000000@g.us';
const BOT = '62899999999@s.whatsapp.net';
const USER = '6281111111111@s.whatsapp.net';
const USER_KEY = '6281111111111';
const BOT_KEY = '62899999999';

// Sender owner bot => bebas rate limit.
const OWNERS = ownerLib.ownerList();
const OWNER = OWNERS[0] + '@s.whatsapp.net';
const OWNER2 = (OWNERS[1] || '6281282378764') + '@s.whatsapp.net';

let sent = [];
const sock = {
  sendMessage: async (jid, payload) => { sent.push(payload); return payload; },
  groupMetadata: async () => ({ participants: [] }),
  groupRequestMetadata: async () => ({ participants: [] }),
  user: { id: BOT, name: 'GMAROKEZ' },
  ev: { on: () => {} },
};

/** Bersihkan rate limit + singgasana + antrean sebelum tiap blok. */
const fresh = () => { ratelimit.clear(); store.reset(G); sent = []; };

function pesan(teks, participant, extra) {
  return Object.assign({
    key: { remoteJid: G, id: 'ID' + Math.random().toString(36).slice(2), participant },
    message: { conversation: teks },
    pushName: participant === BOT ? 'GMAROKEZ' : 'Andi',
    messageTimestamp: { low: Math.floor(Date.now() / 1000), high: 0, unsigned: true },
  }, extra || {});
}

/** Pesan yang dikirim bot sendiri (fromMe = true). */
function pesanBot(teks) {
  const m = pesan(teks, BOT);
  m.key.fromMe = true;
  return m;
}

const teks = () => sent.map((x) => x.text || '').join('\n');

(async () => {
  console.log('\n=== KING HANDLER ===');

  /* --- .king jalan --- */
  fresh();
  await handler.handleMessage(sock, pesan('.king', OWNER));
  ok('.king tidak diam', sent.length > 0, String(sent.length));
  ok('.king menampilkan papan', /RAJA GRUP/.test(teks()), teks().slice(0, 60));

  /* --- alias --- */
  const aliasList = ['.king', '.raja', '.kerajaan'];
  const pengirim = [OWNER, OWNER2, USER];
  for (let i = 0; i < aliasList.length; i++) {
    fresh();
    await handler.handleMessage(sock, pesan(aliasList[i], pengirim[i]));
    ok('alias ' + aliasList[i] + ' jalan', /RAJA GRUP/.test(teks()), teks().slice(0, 60));
  }

  /* --- .king join --- */
  fresh();
  await handler.handleMessage(sock, pesan('.king join', USER));
  ok('.king join jalan', teks().length > 0);
  ok('member tercatat', !!store.getMember(G, USER_KEY));

  /* --- aktivitas chat biasa TERHITUNG --- */
  fresh();
  await handler.handleMessage(sock, pesan('.king join', USER));
  const sebelum = store.getMember(G, USER_KEY).messages;
  for (let i = 0; i < 5; i++) {
    await handler.handleMessage(sock, pesan('halo semua', USER));
  }
  const sesudah = store.getMember(G, USER_KEY).messages;
  ok('chat biasa dihitung', sesudah === sebelum + 5, sebelum + ' -> ' + sesudah);

  /* --- command TIDAK dihitung (anti farm) --- */
  const m2 = store.getMember(G, USER_KEY).messages;
  for (let i = 0; i < 5; i++) {
    await handler.handleMessage(sock, pesan('.king daily', USER));
    // Fokus tes: filter command vs pesan biasa, bukan rate limiter.
    ratelimit.clear();
  }
  ok('command tidak menambah messages',
    store.getMember(G, USER_KEY).messages === m2,
    m2 + ' -> ' + store.getMember(G, USER_KEY).messages);

  /* --- pesan bot sendiri (fromMe) TIDAK dihitung --- */
  fresh();
  await handler.handleMessage(sock, pesan('.king join', USER));
  const mBot = store.getMember(G, USER_KEY).messages;
  for (let i = 0; i < 5; i++) {
    await handler.handleMessage(sock, pesanBot('halo dari bot'));
  }
  ok('pesan bot (fromMe) tidak dihitung',
    store.getMember(G, USER_KEY).messages === mBot,
    mBot + ' -> ' + store.getMember(G, USER_KEY).messages);

  /* --- pesan tanpa fromMe tapi dari JID bot juga tidak dihitung --- */
  fresh();
  await handler.handleMessage(sock, pesan('.king join', BOT));
  const m3 = store.getMember(G, BOT_KEY).messages;
  for (let i = 0; i < 5; i++) {
    await handler.handleMessage(sock, pesan('halo', BOT));
  }
  ok('pesan dari JID bot tidak dihitung',
    store.getMember(G, BOT_KEY).messages === m3,
    m3 + ' -> ' + store.getMember(G, BOT_KEY).messages);

  /* --- daily --- */
  fresh();
  await handler.handleMessage(sock, pesan('.king daily', USER));
  ok('.king daily jalan', /Upeti|Sudah klaim/.test(teks()), teks().slice(0, 60));

  /* --- top & siapa --- */
  fresh();
  await handler.handleMessage(sock, pesan('.king top', USER));
  ok('.king top jalan', /WARGA TERATAS|Singgasana/.test(teks()), teks().slice(0, 60));
  fresh();
  await handler.handleMessage(sock, pesan('.king siapa', USER));
  ok('.king siapa jalan', /RAJA GRUP|Belum ada raja/.test(teks()), teks().slice(0, 60));

  /* --- chat pribadi ditolak dengan baik --- */
  fresh();
  await handler.handleMessage(sock, {
    key: { remoteJid: USER, id: 'X' + Math.random() },
    message: { conversation: '.king' },
    pushName: 'Andi',
  });
  ok('chat pribadi: .king ditolak dengan ramah', /grup/i.test(teks()), teks().slice(0, 70));

  /* --- tidak crash pada pesan aneh --- */
  fresh();
  let crash = false;
  try {
    await handler.handleMessage(sock, pesan('.king join extra argumen aneh', USER));
    ratelimit.clear();
    await handler.handleMessage(sock, pesan('.king zzz', USER));
    ratelimit.clear();
    await handler.handleMessage(sock, pesan('.king top', USER));
  } catch (e) { crash = true; console.log('   ' + e.message); }
  ok('tidak crash pada input aneh', !crash);

  /* --- registry command utuh --- */
  fresh();
  const commands = require(path.join(ROOT, 'src/commands'));
  ok('commands tetap punya .hook', typeof commands.hook === 'function');
  ok('commands punya .badword', typeof commands.badword === 'function');

  store._flush();
  console.log('\n=== KING HANDLER: ' + pass + ' passed, ' + fail + ' failed ===\n');
  process.exit(fail ? 1 : 0);
})();
