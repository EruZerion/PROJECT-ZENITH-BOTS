'use strict';

/**
 * Test untuk refactor menu (box dekoratif) + integrasi Gemini.
 * Jalankan: node scripts/test-menu-ai.js
 *
 * Semua test memakai STUB (tanpa internet). Tambahkan `--live` untuk
 * memanggil Gemini sungguhan.
 */

/* Muat .env DULU: aiService membaca process.env saat modul di-load,
 * jadi kalau require dulu lalu .env dimuat, key-nya ikut kosong. */
try {
  if (typeof process.loadEnvFile === 'function') process.loadEnvFile('.env');
} catch (_) { /* .env opsional untuk test offline */ }

const ai = require('../src/lib/aiService');
const gm = require('../src/commands/gmarokez');

let pass = 0;
let fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass += 1; console.log('  OK   ' + label); }
  else { fail += 1; console.log('  X    ' + label + (extra ? '  -> ' + extra : '')); }
}
const section = (t) => console.log('\n=== ' + t + ' ===');
/**
 * Buang komentar sebelum menguji isi kode.
 *
 * WAJIB: dokumentasi kita sendiri menyebut "gemini-2.0-flash" dan
 * "generativemodel.googleapis.com" sebagai penjelasan kenapa model itu
 * DIHAPUS. Kalau komentar ikut diuji, test akan gagal terus padahal
 * kodenya sudah benar.
 */
function stripComments(src) {
  return String(src)
    .replace(/\/\*[\s\S]*?\*\//g, '')      // blok /* ... */
    .replace(/(^|[^:])\/\/.*$/gm, '$1')    // // baris komentar
    ;
}


function makeCtx(name, opts) {
  const o = opts || {};
  const out = [];
  return {
    out,
    ctx: {
      sock: { sendMessage: async () => {} },
      msg: { message: {} },
      jid: 'g@s.whatsapp.net', isGroup: true,
      sender: o.sender || '628999@s.whatsapp.net',
      name, rawArgs: [], reply: async (c) => out.push(c),
    },
  };
}

/* ============================================================ */
section('1. STRUKTUR KOTAK');

(async () => {
  const t = makeCtx('Raka');
  await gm.menu(t.ctx);
  const menu = t.out.join('\n');

  ok('menu tidak kosong', menu.length > 500, String(menu.length));
  ok('ada header GMAROKEZ', menu.includes('G M A R O K E Z  B O T'));
  ok('ada garis atas header', menu.includes('╭━━━━━━━━━━━━━━━━━━━━━━╮'));
  ok('ada garis bawah header', menu.includes('╰━━━━━━━━━━━━━━━━━━━━━━╯'));

  // Header/footer juga memakai ╭/╰ tapi berakhiran ╮/╯, jadi hanya
  // kotak kategori (yang polos ╭━━━ ... ━━━╮ / ╰━━━) yang dihitung.
  const opens = (menu.match(/╭━━━ [^\n]*━+╮/g) || []).length;
  const closes = (menu.match(/^╰━+$/gm) || []).length;
  ok('kotak buka = kotak tutup', opens === closes, opens + ' / ' + closes);
  ok('ada minimal 8 kategori', opens >= 8, String(opens));
  ok('pakai konektor tengah', menu.includes(' ├ '));
  ok('pakai ujung kotak di baris akhir', menu.includes(' ╰ '));

  section('2. KATEGORI WAJIB ADA');
  // .song sengaja dipindah ke CARI & INFO, jadi tab MUSIK dihapus.
  const CATS = ['HUB GAMES', 'GOD EATER', 'MEDIA & UTILITY',
    'CARI & INFO', 'GRUP TOOLS', 'GROUP & COMMUNITY', 'AI LAB',
    'CREATOR TOOLS', 'ZENITH GATEWAY', 'FUN & VIBE'];
  for (const name of CATS) {
    ok('kategori ' + name, menu.includes(name));
  }
  ok('tab MUSIK lama sudah tidak ada',
    !menu.includes('MUSIK & INFO LAGU'), 'masih ada tab lama');

  section('2b. COMMAND BARU MUNCUL DI MENU');
  const BARU = ['games', 'hook', 'badword', 'transcribe', 'stt', 'sum',
    'format', 'mentions', 'deal', 'game', 'resep', 'manga', 'manhwa',
    'sauce'];
  for (const c of BARU) {
    ok('menu menyebut .' + c, menu.includes('*.' + c + '*'),
      'tidak ada di menu');
  }

  section('2c. SETIAP KATEGORI PUNYA PETUNJUK LANJUT');
  // Semua kategori harus punya `hint` supaya user tahu harus ngapain
  // setelah baca. Kotak yang tanpa petunjuk = daftar yang tidak membantu.
  const kotak = menu.split('╭━━━ ').slice(1);
  let tanpaHint = 0;
  for (const k of kotak) {
    if (!/↪ /.test(k)) {
      tanpaHint += 1;
      console.log('      (tanpa hint: ' + k.slice(0, 40).replace(/\n/g, ' ') + ')');
    }
  }
  ok('tidak ada kategori tanpa petunjuk', tanpaHint === 0,
    tanpaHint + ' kategori tanpa hint');

  section('3. COMMAND PENTING MUNCUL');
  const CMDS = ['wiki', 'cuaca', 'ssweb', 'qr', 'ocr', 'song',
    'sound', 'gossip', 'mabar', 'splitbill', 'qc', 'piket',
    'ai', 'aimode', 'rekap', 'sidang', 'cekhalu', 'translate',
    'sticker', 'reminder', 'ronda', 'bridge',
    'dc-profile', 'dc-cmd', 'terms'];
  for (const c of CMDS) {
    ok('menu menyebut .' + c, menu.includes('*.' + c + '*'));
  }

  section('4. SAPAAN & FOOTER');
  ok('sapa dengan nama user', menu.includes('Raka'), menu.slice(0, 180));
  ok('ada kalimat ajakan', menu.includes('diproses hari ini'));
  ok('ada kredit developer', menu.includes('Sir-Nalole'));
  ok('ada rujukan terms', menu.includes('*.terms*'));
  ok('tidak ada NVIDIA NIM di header', !menu.includes('NVIDIA NIM'));

  section('5. BATAS PANJANG WHATSAPP');
  const LIMIT = 3800;
  // Menu dipecah jadi beberapa pesan; cek tiap pesan.
  ok('semua pesan menu muat', t.out.every((x) => x.length < LIMIT),
    'total ' + menu.length + ' dalam ' + t.out.length + ' pesan: '
    + t.out.map((x) => x.length).join(', '));
  ok('tidak ada baris kosong dobel berlebih', !/\n{3,}/.test(menu),
    String((menu.match(/\n{3,}/g) || []).length));

  section('6. MENU DENGAN NAMA LAIN');
  {
    const t2 = makeCtx('Budi');
    await gm.menu(t2.ctx);
    const m2 = t2.out.join('\n');
    ok('sapa sesuai nama', m2.includes('Budi'));
    ok('tidak ikut nama sebelumnya', !m2.includes('Raka'));
    ok('semua pesan tetap muat', t2.out.every((x) => x.length < LIMIT),
      'total ' + m2.length + ' dalam ' + t2.out.length + ' pesan');
  }

  section('7. BARIS BERSIH');
  {
    const baris = menu.split('\n');
    ok('tidak ada baris undefined',
      !baris.some((l) => l.includes('undefined')),
      baris.filter((l) => l.includes('undefined'))[0] || '');
    ok('tidak ada [object Object]',
      !baris.some((l) => l.includes('[object Object]')));
    ok('tidak ada baris kosong di awal', baris[0].length > 0);
  }

  section('8. KONFIGURASI GEMINI');
  ok('endpoint generativelanguage',
    /generativelanguage\.googleapis\.com/.test(ai.GEMINI_BASE_URL), ai.GEMINI_BASE_URL);
  ok('endpoint lama tidak dipakai',
    !/generativemodel/.test(ai.GEMINI_BASE_URL), ai.GEMINI_BASE_URL);
  ok('model utama hidup',
    /gemini-3\.[0-9]+-flash/.test(ai.GEMINI_MODEL), ai.GEMINI_MODEL);
  ok('model utama bukan 1.5/2.0/2.5',
    !/gemini-(1\.5|2\.0|2\.5)/.test(ai.GEMINI_MODEL), ai.GEMINI_MODEL);
  ok('punya model cadangan',
    Array.isArray(ai.GEMINI_FALLBACKS) && ai.GEMINI_FALLBACKS.length >= 1,
    JSON.stringify(ai.GEMINI_FALLBACKS));
  ok('semua cadangan hidup',
    (ai.GEMINI_FALLBACKS || []).every((m) => !/gemini-(1\.5|2\.0|2\.5)/.test(m)),
    JSON.stringify(ai.GEMINI_FALLBACKS));
  ok('cadangan tidak sama dengan utama',
    !(ai.GEMINI_FALLBACKS || []).includes(ai.GEMINI_MODEL));
  ok('min token cukup untuk reasoning', ai.GEMINI_MIN_TOKENS >= 200,
    String(ai.GEMINI_MIN_TOKENS));

  section('9. REDACT API KEY');
  const SECRETS = [
    ['key Google (AQ.)', 'kunci AQ.Ab8RN6KhpC0S9u32bQFTy1abcdefgh'],
    ['key AIza', 'AIzaSy' + 'A'.repeat(30)],
    ['key OpenRouter', 'sk-or-v1-abcdef123456'],
    ['key NIM', 'nvapi-abcdef123'],
    ['key Groq', 'gsk_abcdef123'],
  ];
  for (const pair of SECRETS) {
    const redacted = ai.redact(pair[1]);
    ok('redact ' + pair[0], redacted.includes('***'), redacted.slice(0, 40));
  }
  ok('teks biasa tidak berubah', ai.redact('error biasa') === 'error biasa');
  ok('redact null aman', ai.redact(null) === '');

  section('10. KODE BERSIH');
  const fs = require('fs');
  const pmod = require('path');
  const gmRaw = fs.readFileSync(pmod.join(__dirname, '..', 'src', 'commands', 'gmarokez.js'), 'utf8');
  const aiRaw = fs.readFileSync(pmod.join(__dirname, '..', 'src', 'lib', 'aiService.js'), 'utf8');
  // UJI KODE SAJA, tanpa komentar.
  const gmSrc = stripComments(gmRaw);
  const aiSrc = stripComments(aiRaw);

  ok('gmarokez.js tanpa model Gemini mati',
    !/gemini-2\.0-flash|gemini-1\.5/.test(gmSrc),
    (gmSrc.match(/gemini-[0-9.]+/g) || []).join(','));
  ok('gmarokez.js tidak punya klien Gemini sendiri',
    !/generativelanguage|generativemodel/.test(gmSrc));
  ok('gmarokez.js tidak panggil roastGroq/roastGemini',
    !/roastGroq|roastGemini/.test(gmSrc));
  ok('aiService.js tanpa endpoint mati',
    !/generativemodel\.googleapis/.test(aiSrc));
  ok('aiService.js pakai header x-goog-api-key',
    /x-goog-api-key/.test(aiSrc));
  ok('tidak ada key di query string',
    !/generateContent\?key=/.test(aiSrc));
  ok('komentar dokumentasi tetap ada (tidak ikut ter-strip)',
    /gemini-2\.0-flash/.test(gmRaw),
    'komentar penjelasan model mati hilang?');
  ok('persona tetap lengkap',
    ai.listPersonas().length > 100, String(ai.listPersonas().length));
  ok('menu tidak hardcode jumlah persona lama',
    !/default . tsundere . bapack . gamer . intel_/.test(gmRaw),
    'masih ada daftar persona hardcode di menu');
  ok('menu menyebut jumlah persona',
    new RegExp('aimode.*' + ai.listPersonas().length + ' mode').test(menu),
    (menu.match(/aimode[^\n]*/i) || [''])[0].slice(0, 60));

  console.log('\n' + '='.repeat(60));
  console.log('  MENU & AI TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(60));

  if (process.argv.includes('--live')) {
    console.log('\n=== 11. LIVE GEMINI ===');

    if (!ai.isConfigured()) {
      console.log('  (dilewati: GEMINI_API_KEY kosong)');
    } else {
      try {
        const r = await ai.ask('Kamu GMAROKEZ. Santai, kocak, 1 kalimat.', 'halo! kamu hidup?');
        console.log('  ok     :', r.ok, '|', r.engine);
        console.log('  teks   :', (r.text || '').slice(0, 110));
        ok('live: dapat balasan', r.ok === true && Boolean(r.text));
        ok('live: engine Gemini', /Gemini/.test(r.engine || ''), r.engine);
        if (r.errors && r.errors.length) console.log('  errors :', r.errors);
      } catch (e) {
        fail += 1;
        console.log('  X live error:', e.message);
      }
      console.log('\n  SETELAH LIVE: ' + pass + ' lulus, ' + fail + ' gagal');
    }
  }

  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  process.exit(1);
});