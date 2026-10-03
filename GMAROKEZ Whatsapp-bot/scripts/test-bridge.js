'use strict';

/**
 * Test harness untuk Discord Cloud Bridge (GMAROKEZ -> GMARBINI).
 * Jalankan: node scripts/test-bridge.js
 *
 * Tidak butuh koneksi internet: fetch diarahkan ke server lokal dummy
 * untuk menguji parsing balasan dan jalur error.
 */

const http = require('http');

process.env.BRIDGE_SECRET_KEY = process.env.BRIDGE_SECRET_KEY || 'test-secret';
process.env.DISCORD_BRIDGE_URL = process.env.DISCORD_BRIDGE_URL || '';

let pass = 0;
let fail = 0;

function ok(label, condition, extra) {
  if (condition) {
    pass += 1;
    console.log('  OK   ' + label);
  } else {
    fail += 1;
    console.log('  X    ' + label + (extra ? '  -> ' + extra : ''));
  }
}

/* ---------- ctx tiruan (meniru scripts/test-gmarokez.js) ---------- */
const out = [];
function makeCtx(text, jid) {
  const sender = jid || '6281234567890@s.whatsapp.net';
  return {
    sock: { sendMessage: async () => {} },
    msg: {},
    jid: sender,
    isGroup: false,
    sender,
    name: 'Tester',
    user: { coins: 1000, wins: 0, losses: 0, badges: [], points: 0, joinedAt: Date.now() },
    text,
    lower: String(text).toLowerCase(),
    args: String(text).split(/\s+/).slice(1),
    rawArgs: String(text).split(/\s+/).slice(1),
    reply: async (c) => { out.push(c); },
    replyTo: async (c) => { out.push(c); },
  };
}

/* ---------- server dummy untuk menguji response parser ---------- */
let server = null;
let mode = 'success';

function startServer() {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        if (req.headers['x-bridge-token'] !== 'test-secret') {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'error', code: 'unauthorized', response: 'no' }));
          return;
        }
        if (mode === 'error401') {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'error', code: 'unauthorized', response: 'Token bridge tidak valid.' }));
          return;
        }
        if (mode === 'error403') {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'error', code: 'forbidden', response: 'Command tidak diizinkan.' }));
          return;
        }
        if (mode === 'error503') {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'error', code: 'bot_not_ready', response: 'Bot belum siap.' }));
          return;
        }
        if (mode === 'garbage') {
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end('<html>bukan json</html>');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: 'success',
          command: 'profile',
          response: ['*Kartu Hunter*', 'Koin: *1000*'],
        }));
      });
    });
    server.listen(0, '127.0.0.1', () => resolve());
  });
}

/* ---------- mulai ---------- */
(async () => {
  console.log('\n=== 1. KONFIGURASI & HELPER ===');

  const bridge = require('../src/lib/discordBridge');
  ok('modul termuat', !!bridge.bridgeExecute);
  ok('TIMEOUT 10 detik', bridge.TIMEOUT_MS === 10000, String(bridge.TIMEOUT_MS));
  ok('normalizeSender buang domain',
    bridge.normalizeSender('6281234567890@s.whatsapp.net') === '6281234567890');
  ok('normalizeSender buang non-digit',
    bridge.normalizeSender('+62 812-3456') === '628123456');
  ok('normalizeSender menangani undefined',
    bridge.normalizeSender(undefined) === '');
  ok('bridgeUrl() ada', typeof bridge.bridgeUrl() === 'string');

  console.log('\n=== 2. COMMAND TERSEDIA ===');
  const commands = require('../src/commands');
  const EXPECTED = [
    'dc-profile', 'dc-inventory', 'dc-bank', 'dc-shop', 'dc-recipes',
    'dc-ach', 'dc-lb', 'dc-title', 'dc-monster', 'dc-cmd', 'dc-help',
  ];
  for (const name of EXPECTED) {
    ok(`command ${name} terdaftar`, typeof commands[name] === 'function');
  }

  // Gerbang Opsi A: command yang mengubah koin/progress WAJIB tidak ada,
  // supaya tidak mungkin menyebabkan data dobel antara WA dan Discord.
  for (const name of ['dc-quest', 'dc-hunt', 'dc-roll']) {
    ok(`command tulis-state ${name} TIDAK diekspos`,
      typeof commands[name] !== 'function');
  }
  ok('help menjelaskan kenapa dc-quest/hunt/roll dibuang',
    commands.BRIDGE_ALIAS && /dc-quest/.test(require('../src/commands/discordBridge').HELP_TEXT));
  ok('alias dcz ada', commands.BRIDGE_ALIAS && commands.BRIDGE_ALIAS.dcz === 'dc-cmd');
  ok('alias dcg ada', commands.BRIDGE_ALIAS && commands.BRIDGE_ALIAS.dcg === 'dc-help');

  console.log('\n=== 3. KETIKA BELUM DIKONFIGURASI ===');
  out.length = 0;
  await commands['dc-profile'](makeCtx('dc-profile'));
  ok('balas pesan konfigurasi', out.join(' ').includes('belum dikonfigurasi'), out.join(' '));
  ok('tidak exception', true);

  console.log('\n=== 4. RESPONSE SUKSES (server dummy) ===');
  await startServer();
  const port = server.address().port;
  process.env.DISCORD_BRIDGE_URL = 'http://127.0.0.1:' + port;

  // Muat ulang modul agar konstanta BRIDGE_URL menangkap port baru.
  for (const key of Object.keys(require.cache)) {
    if (key.includes('discordBridge')) delete require.cache[key];
  }
  const bridge2 = require('../src/lib/discordBridge');
  ok('URL terbaca', bridge2.bridgeUrl() === process.env.DISCORD_BRIDGE_URL);
  ok('isConfigured true', bridge2.isConfigured() === true);

  let result = await bridge2.bridgeExecute('profile', '6281234567890@s.whatsapp.net', []);
  ok('ok = true', result.ok === true, JSON.stringify(result));
  ok('chunks dapat 2 bagian', result.chunks.length === 2, String(result.chunks.length));
  ok('isi chunks benar', result.chunks[0].includes('Kartu Hunter'));
  ok('command diteruskan', result.command === 'profile');

  console.log('\n=== 5. JALUR ERROR DISERAGANI ===');
  const cases = [
    ['error401', 'unauthorized'],
    ['error403', 'forbidden'],
    ['error503', 'bot_not_ready'],
    // Balasan HTML (bukan JSON) dulu dianggap 'network_error' yang generik.
    // Sekarang diagnosed 'html_response' supaya jelas itu halaman error
    // tunnel/edge, bukan masalah jaringan.
    ['garbage', 'html_response'],
  ];
  for (const [m, expectedCode] of cases) {
    mode = m;
    const r = await bridge2.bridgeExecute('profile', '6281234567890@s.whatsapp.net', []);
    ok(`${m} -> ok=false`, r.ok === false);
    ok(`${m} -> code ${expectedCode}`, r.code === expectedCode, r.code);
    ok(`${m} -> ada pesan aman`, typeof r.message === 'string' && r.message.length > 0);
    ok(`${m} -> pesan tanpa "undefined"`, !/undefined|null/.test(r.message), r.message);
  }

  console.log('\n=== 6. NOMOR PENGIRIM TIDAK VALID ===');
  mode = 'success';
  const rBad = await bridge2.bridgeExecute('profile', 'bukan-nomor', []);
  ok('ditolak sebelum request', rBad.ok === false);
  ok('code bad_request', rBad.code === 'bad_request', rBad.code);

  console.log('\n=== 7. COMMAND TIDAK BOCORKAN SECRET ===');
  const secret = process.env.BRIDGE_SECRET_KEY;
  out.length = 0;
  mode = 'error401';
  await commands['dc-profile'](makeCtx('dc-profile'));
  const text401 = out.join('\n');
  ok('secret tidak muncul di output', !text401.includes(secret), text401.slice(0, 80));
  ok('pesan error tetap informatif', text401.length > 0);

  console.log('\n=== 8. HANDLER + MENU ===');
  const gmarokez = require('../src/commands/gmarokez');
  out.length = 0;
  await commands.menu(makeCtx('menu'));
  const menu = out.join('\n');
  ok('menu memuat judul bridge', menu.includes('ZENITH GATEWAY'));
  ok('menu memuat dc-profile', menu.includes('dc-profile'));
  ok('menu memuat dc-cmd', menu.includes('dc-cmd'));
  ok('menu memuat credit Project Zenith', menu.includes('Project Zenith'));
  // Dulu: menu.includes('MENU') dari frame('MENU', ...).
  // Sekarang header-nya dekoratif, jadi yang dicek adalah strukturnya.
  ok('menu punya header dekoratif', menu.includes('G M A R O K E Z  B O T'));
  ok('menu punya kotak kategori', /╭━━━/.test(menu));
  // Dulu: !menu.includes('❌') sebagai deteksi error.
  // Sekarang ❌ dipakai sebagai emoji .tic (tic tac toe), jadi meaningless.
  // Deteksi error yang benar: cek pesan error dari bridge, bukan emoji.
  ok('menu tidak funded ERROR', !menu.includes('undefined') && !menu.includes('[object'),
    menu.split('\n').find((l) => l.includes('undefined') || l.includes('[object')) || '');
  ok('semua pesan menu < 3800', out.every((x) => x.length < 3800),
    'total ' + menu.length + ' dalam ' + out.length + ' pesan');

  const { stripPrefix } = require('../src/handler');
  ok('prefix . dibuang di chat pribadi', stripPrefix('.dc-profile', '.') === 'dc-profile');
  ok('prefix dibuang + spasi', stripPrefix('.  menu', '.') === 'menu');
  ok('tanpa prefix tetap utuh', stripPrefix('menu', '.') === 'menu');
  ok('prefix regex aman untuk karakter khusus',
    stripPrefix('!menu', '!') === 'menu');
  ok('prefix dibuang satu tingkat', stripPrefix('.menu', '.') === 'menu');
  ok('prefix dobel hanya satu tingkat',
    stripPrefix('..menu', '.') === '.menu');
  ok('prefix regex escape titik (tidak wildcard)',
    stripPrefix('.menu', '!') === '.menu');

  server.close();

  console.log('\n' + '='.repeat(58));
  console.log('  HASIL: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(58));
  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nFATAL test error:', err);
  process.exit(1);
});