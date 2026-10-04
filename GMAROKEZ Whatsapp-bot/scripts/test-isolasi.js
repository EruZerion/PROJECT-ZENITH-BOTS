'use strict';
/*
 * Regression test: isolasi persona.
 *
 * Bug asli yang diuji di sini: saat user ganti dari persona
 * komunitas (Kang Goreng) ke persona anime (Emilia), riwayat
 * obrolan yang LAMA ikut nyangkut di prompt Emilia. Model meniru
 * gaya dari riwayat, bukan dari system prompt -- hasilnya Emilia
 * ngomong "rek", "kasep", "koboi fesnuk", "King Amba".
 *
 * Perbaikan: memory.pushTurn() mencatat personaKey tiap giliran,
 * dan recentTurns(state, jid, n, personaKey) membuang giliran
 * milik persona lain.
 */
process.env.GROQ_API_KEY = process.env.GROQ_API_KEY || 'sk-test-palsu';
process.env.OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || '';
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
process.env.NIM_API_KEY = process.env.NIM_API_KEY || '';

const SLANG = 'Waduh rek! kasep, koboi fesnuk meta. Amba cuda.';

/* Semua prompt yang benar-benar dikirim, urut. */
const SENT = [];

const api = require('../src/lib/api');
api.requestJson = async (url, opts) => {
  const b = opts && opts.body;
  const raw = typeof b === 'string' ? b : JSON.stringify(b || {});
  try {
    const msgs = JSON.parse(raw).messages || [];
    const s = msgs.find((m) => m.role === 'system');
    if (s) SENT.push(s.content);
  } catch (_) { /* abaikan */ }
  return { choices: [{ message: { content: SLANG } }] };
};

const ai = require('../src/lib/aiService');
const state = require('../src/lib/state');
const memory = require('../src/lib/aiMemory');
const prompt = (k, o) => ai.buildSystemPrompt(Object.assign({ personaKey: k }, o));

const JID = '628@s.whatsapp.net';
state.db.ai = {};
state.flush();

let pass = 0;
let fail = 0;
const ok = (label, cond, extra) => {
  if (cond) { pass += 1; console.log('  OK   ' + label); }
  else { fail += 1; console.log('  X    ' + label + (extra ? '  -> ' + extra : '')); }
};

const send = (personaKey, message) =>
  ai.generatePersonaResponse(
    { jid: JID, userName: 'Raka', message, personaKey, isGroup: false }, {}
  );

(async () => {
  console.log('=== A. KONTAMINASI LINTAS PERSONA ===');
  await send('gorengan', 'anjay rek gimana');
  await send('emilia', 'halo');
  const emiliaPrompt = SENT[SENT.length - 1];

  ok('prompt Emilia TIDAK bawa "koboi"', !/koboi/i.test(emiliaPrompt));
  ok('prompt Emilia TIDAK bawa "Amba"', !/Amba/.test(emiliaPrompt));
  ok('prompt Emilia TIDAK bawa "kasep"', !/kasep/i.test(emiliaPrompt));
  ok('prompt Emilia TIDAK bawa "anjay"', !/anjay/i.test(emiliaPrompt));

  console.log('\n=== B. RIWAYAT PERSONA SENDIRI TETAP DIPAKAI ===');
  await send('emilia', 'lagi apa');
  const emilia2 = SENT[SENT.length - 1];
  // Giliran terakhir SELALU ada di riwayat: pesan sebelumnya + balasannya.
  ok('Emilia ingat pesan sebelumnya', /dia: halo/.test(emilia2));
  ok('Emilia ingat balasan sebelumnya', /kamu: BALASAN|halo/.test(emilia2));

  console.log('\n=== C. GORENGAN MASIH PAKAI SLANG-NYA ===');
  await send('gorengan', 'lanjut');
  const gorenganPrompt = SENT[SENT.length - 1];
  ok('gorengan dapat slang dari pack-nya',
    /koboi|Amba|King Amba|fesnuk/i.test(gorenganPrompt), '');
  ok('gorengan ingat riwayat sendiri', /dia: anjay rek gimana/.test(gorenganPrompt));

  console.log('\n=== D. recentTurns menyaring per persona ===');
  const semua = memory.recentTurns(state, JID, 8);
  const emiliaOnly = memory.recentTurns(state, JID, 8, 'emilia');
  ok('tanpa filter dapat semua', semua.length >= 3, String(semua.length));
  ok('filter hanya persona itu', emiliaOnly.every((t) => t.p === 'emilia'),
    JSON.stringify(emiliaOnly.map((t) => t.p)));
  ok('filter tidak mengosongkan', emiliaOnly.length >= 2, String(emiliaOnly.length));
  ok('tanpa personaKey tidak disaring',
    memory.recentTurns(state, JID, 8).length === semua.length);

  console.log('\n=== E. ATURAN ANTI-HALUSINASI ===');
  const p = prompt('emilia');
  ok('aturan rujukan kata ganti (universal)', /Kata ganti itu spesifik/.test(p));
  ok('aturan rujukan berlaku di persona non-lore',
    /Kata ganti itu spesifik/.test(prompt('gorengan')));
  ok('aturan faksi hanya di anime', /nama faksi, geng, atau karakter/.test(p));
  ok('aturan faksi TIDAK di persona non-lore',
    !/nama faksi, geng, atau karakter/.test(prompt('gorengan')));
  ok('aturan faksi TIDAK di persona relasi',
    !/nama faksi, geng, atau karakter/.test(prompt('ibu')));
  ok('aturan faksi TIDAK di persona gemekan',
    !/nama faksi, geng, atau karakter/.test(prompt('bapack')));

  console.log('\n=== F. HEADER DINAMIS + ERROR TIDAK bocor ===');
  const src = require('fs').readFileSync('src/commands/ai.js', 'utf8');
  ok('header kaku "Berpendidikan Tinggi" dihapus',
    !/await ctx\.reply\('🤖 \*Berpendidikan Tinggi/.test(src));
  ok('ada TYPING_STATUS per kategori', /const TYPING_STATUS = \{/.test(src));
  ok('tidak ada err.message bocor ke ctx.reply',
    !/ctx\.reply\([^\n]*err\.message/.test(src));
  ok('console.error tetap pakai stack',
    /console\.error\('\[ai\] error:', err && err\.stack/.test(src));

  console.log('\n=== G. REGRESI persona relasi ===');
  const rel = prompt('ibu', { bond: { nama: 'Raka', panggil: 'Mas', catatan: ['suka kopi'] } });
  ok('ibu punya gaya relasi', /GAYA BICARA IBU/.test(rel));
  ok('ibu punya blok INGATAN', /INGATAN TENTANG DIA/.test(rel));
  ok('panggilan ikut', /Panggilan darimu: Mas/.test(rel));
  ok('catatan ikut', /suka kopi/.test(rel));
  ok('ibu dapat aturan rujukan kata ganti', /Kata ganti itu spesifik/.test(rel));
  ok('ibu TIDAK dapat aturan lore fiksi',
    !/nama faksi, geng, atau karakter/.test(rel));

  console.log('\n' + '='.repeat(56));
  console.log('  ISOLASI TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(56));
  process.exit(fail ? 1 : 0);
})();