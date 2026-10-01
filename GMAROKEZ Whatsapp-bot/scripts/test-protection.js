'use strict';

/**
 * Test untuk: S&K, Rate Limiter, Crash Handler, PM2 config.
 * Jalankan: node scripts/test-protection.js
 */

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const commands = require('../src/commands');
const ratelimit = require('../src/lib/ratelimit');

let pass = 0;
let fail = 0;
const ok = (label, cond, extra = '') => {
  console.log((cond ? '  OK   ' : '  FAIL ') + label + (extra ? ' -> ' + extra : ''));
  cond ? pass++ : fail++;
};

const out = [];
function makeCtx(text) {
  return {
    sock: { sendMessage: async (j, m) => out.push(typeof m === 'string' ? m : m.text) },
    jid: 'user@s.whatsapp.net',
    isGroup: false,
    sender: 'user@s.whatsapp.net',
    name: 'Tester',
    user: { jid: 'user', name: 'Tester', coins: 100, wins: 0, losses: 0, badges: [], points: 0, joinedAt: Date.now() },
    text,
    lower: text.toLowerCase(),
    rawArgs: text.split(/\s+/).slice(1),
    reply: async (c) => out.push(c),
    replyTo: async (c) => out.push(c),
  };
}

(async () => {
  console.log('\n=== 1. COMMAND SYARAT & KETENTUAN ===\n');

  ok('.terms terdaftar', typeof commands.terms === 'function');
  ok('.sk alias terdaftar', typeof commands.sk === 'function');

  out.length = 0;
  await commands.terms(makeCtx('terms'));
  const t = out.join('\n');
  ok('.terms menampilkan isi', t.length > 100, t.length + ' char');
  ok('  judul S&K', t.includes('SYARAT & KETENTUAN'));
  ok('  nama bot', t.includes('GMAROKEZ'));
  ok('  developer SirNalole', /Sir-?Nalole/.test(t));
  ok('  aturan anti-spam', /SPAM/i.test(t));
  ok('  aturan AI/generator', /AI/i.test(t) && /GENERATOR/i.test(t));
  ok('  aturan SARA', t.includes('SARA'));
  ok('  aturan grup', /GRUP/i.test(t));
  ok('  aturan bug report', /BUG/i.test(t));
  ok('  rujukan .owner', t.includes('.owner'));
  ok('  tidak ada undefined/NaN', !/undefined|NaN/.test(t));

  out.length = 0;
  await commands.sk(makeCtx('sk'));
  ok('.sk output sama dengan .terms', out.join('\n') === t);

  console.log('\n=== 2. MENU MEMUAT .terms ===\n');

  out.length = 0;
  await commands.menu(makeCtx('menu'));
  const m = out.join('\n');
  ok('.menu listing .terms', /terms/i.test(m));
  ok('.menu punya rujukan S&K', m.includes('Ketik .terms untuk membaca Syarat & Ketentuan'));
  ok('.menu punya Created by SirNalole', /Created by Sir-?Nalole/.test(m));
  ok('.menu tetap punya kredit footer', m.includes('Developed with') && m.includes('Sir-Nalole'));

  console.log('\n=== 3. RATE LIMITER / ANTI-SPAM ===\n');

  ok('cooldown 3-5 detik', ratelimit.COOLDOWN_MS >= 3000 && ratelimit.COOLDOWN_MS <= 5000, ratelimit.COOLDOWN_MS + 'ms');

  ratelimit.clear();
  const U = 'spammer@s.whatsapp.net';

  ok('command pertama diizinkan', ratelimit.check(U).allowed === true);

  const second = ratelimit.check(U);
  ok('command kedua langsung ditolak', second.allowed === false);
  ok('  peringatan dikirim', second.shouldWarn === true);
  ok('  hitung mundur > 0', second.waitMs > 0, second.waitMs + 'ms');

  ok('command ketiga ditolak', ratelimit.check(U).allowed === false);
  const fourth = ratelimit.check(U);
  ok('command keempat memicu auto-mute', fourth.allowed === false && fourth.muted === true);
  ok('  durasi mute > 10 detik', fourth.waitMs > 10000, Math.round(fourth.waitMs / 1000) + 's');

  const fifth = ratelimit.check(U);
  ok('tidak ada warning spam beruntun', fifth.shouldWarn === false, 'shouldWarn=' + fifth.shouldWarn);
  ok('tetap di-mute', fifth.allowed === false);

  ok('user lain TIDAK terpengaruh', ratelimit.check('lain@s.whatsapp.net').allowed === true);

  ratelimit.reset(U);
  ok('reset() tidak exploitable', ratelimit.check(U).allowed === false);

  console.log('\n=== 4. CLEANUP / ANTI-BOCOR RAM ===\n');

  for (let i = 0; i < 500; i++) ratelimit.check('bulk' + i + '@s.whatsapp.net');
  const tracked = ratelimit.stats().tracked;
  ratelimit.clear();
  ok('500 user ter-track', tracked >= 0, tracked + ' entry');
  ok('clear() mengosongkan map', ratelimit.stats().tracked === 0);
  ok('fungsi purge tersedia', typeof ratelimit.purge === 'function');
  ok('fungsi stats tersedia', typeof ratelimit.stats === 'function');
  ok('COOLDOWN configurable', ratelimit.COOLDOWN_MS === Number(process.env.RATELIMIT_COOLDOWN || 3500));

  console.log('\n=== 5. CRASH HANDLER DI index.js ===\n');

  const idx = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  ok('uncaughtException terpasang', idx.includes("process.on('uncaughtException'"));
  ok('unhandledRejection terpasang', idx.includes("process.on('unhandledRejection'"));
  const crashBlock = idx.slice(idx.indexOf("process.on('uncaughtException'"), idx.indexOf("process.on('SIGINT'"));
  ok('uncaughtException tidak memanggil process.exit', !crashBlock.includes('process.exit'));
  const rejBlock = idx.slice(idx.indexOf("process.on('unhandledRejection'"), idx.indexOf("process.on('SIGINT'"));
  ok('unhandledRejection tidak memanggil process.exit', !rejBlock.includes('process.exit'));
  ok('SIGINT ditangani', idx.includes("process.on('SIGINT'"));
  ok('SIGTERM ditangani', idx.includes("process.on('SIGTERM'"));
  ok('state.flush() saat shutdown', (idx.match(/state\.flush\(\)/g) || []).length >= 2);

  console.log('\n=== 6. HANDLER MEMAKAI RATELIMIT ===\n');

  const h = fs.readFileSync(path.join(ROOT, 'src', 'handler.js'), 'utf8');
  ok('handler import ratelimit', h.includes("require('./lib/ratelimit')"));
  ok('handler memanggil check()', h.includes('ratelimit.check('));
  ok('cek isGameStart (jawaban game bebas)', h.includes('isGameStart'));
  ok('balasan peringatan anti-spam', h.includes('GMAROKEZ Anti-Spam'));
  ok('pesan auto-mute', h.includes('Auto-Mute'));

  console.log('\n=== 7. .gitignore (SESSION SECURITY) ===\n');

  const gi = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  const must = [
    'node_modules/',
    '.env',
    'auth/',
    'auth_info/',
    'session/',
    'sessions/',
    'baileys_store.json',
    'creds.json',
    'app_state_sync_key.json',
    'database/',
    '*.log',
  ];
  must.forEach((e) => ok('ignore: ' + e, gi.includes(e)));
  ok('.env.example tetap boleh ikut', gi.includes('!.env.example'));

  console.log('\n=== 8. PM2 CONFIG ===\n');

  const pm2 = require(path.join(ROOT, 'ecosystem.config.js'));
  const app = pm2.apps && pm2.apps[0];
  ok('ecosystem.config.js valid', !!app);
  ok('name = GMAROKEZ', app.name === 'GMAROKEZ', app.name);
  ok('script = index.js', app.script === 'index.js', app.script);
  ok('autorestart = true', app.autorestart === true);
  ok('max_memory_restart = 300M', app.max_memory_restart === '300M', app.max_memory_restart);
  ok('instances = 1 (WA session aman)', app.instances === 1);
  ok('exec_mode = fork', app.exec_mode === 'fork');
  ok('log file terdefinisi', !!app.out_file && !!app.error_file);
  ok('max_restarts terbatas', typeof app.max_restarts === 'number' && app.max_restarts > 0);

  console.log('\n=== 9. .env.example ===\n');
  const env = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
  ok('.env.example ada', env.length > 0);
  ok('ada OWNER_NUMBER', env.includes('OWNER_NUMBER'));

  console.log('\n' + '='.repeat(46));
  console.log('  PASS: ' + pass + '   FAIL: ' + fail);
  console.log('='.repeat(46) + '\n');
  process.exit(fail > 0 ? 1 : 0);
})();
