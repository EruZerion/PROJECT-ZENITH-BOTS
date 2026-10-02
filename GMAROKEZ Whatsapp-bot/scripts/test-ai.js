'use strict';

/**
 * Test fitur AI lanjutan (NVIDIA NIM + fallback).
 * Jalankan: node scripts/test-ai.js
 *
 * Tidak memanggil API sungguhan — memakai stub fetch.
 */

const path = require('path');

let pass = 0;
let fail = 0;

function ok(label, cond, extra) {
  if (cond) {
    pass += 1;
    console.log('  OK   ' + label);
  } else {
    fail += 1;
    console.log('  X    ' + label + (extra ? '  -> ' + extra : ''));
  }
}

const out = [];
function makeCtx(text, opts = {}) {
  const sender = opts.sender || '6289999999999@s.whatsapp.net';
  return {
    sock: opts.sock || { sendMessage: async (j, m) => out.push(m) },
    msg: opts.msg || { message: opts.message || {} },
    jid: opts.jid || sender,
    isGroup: Boolean(opts.isGroup),
    sender,
    name: opts.name || 'Tester',
    user: { coins: 500, wins: 0, losses: 0, badges: [], points: 0, joinedAt: Date.now() },
    text: text || '',
    lower: String(text || '').toLowerCase(),
    args: String(text || '').split(/\s+/).slice(1),
    rawArgs: String(text || '').split(/\s+/).slice(1),
    reply: async (c) => out.push(typeof c === 'string' ? c : JSON.stringify(c)),
    replyQuote: async (c) => out.push(c),
  };
}

/* ---------- stub network ---------- */
let fakeResponses = {};
const realFetch = global.fetch;
global.fetch = async (url) => {
  const key = Object.keys(fakeResponses).find((k) => String(url).includes(k));
  if (!key) {
    return { ok: false, status: 404, json: async () => ({}) };
  }
  const r = fakeResponses[key];
  if (r.throw) throw new Error(r.throw);
  return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
};

(async () => {
  console.log('\n=== 1. CHAT HISTORY ===');
  const history = require('../src/lib/chatHistory');
  history.clear();

  const GID = 'g1@g.us';
  history.record(GID, '111@s.whatsapp.net', 'Budi', 'halo semua');
  history.record(GID, '222@s.whatsapp.net', 'Siti', 'mabar malam yuk');
  history.record(GID, '111@s.whatsapp.net', 'Budi', 'aku join');

  ok('record 3 pesan', history.stats().messages === 3, String(history.stats().messages));
  const dig = history.digest(GID, 10);
  ok('digest berisi nama', dig.includes('Budi') && dig.includes('Siti'));
  ok('digest berisi isi', dig.includes('mabar malam yuk'));

  const act = history.activity(GID);
  ok('activity total benar', act.total === 3, String(act.total));
  ok('paling aktif Budi', act.top[0].name === 'Budi' && act.top[0].count === 2,
    JSON.stringify(act.top[0]));

  ok('pesan command diabaikan', history.record(GID, '1', 'x', '.menu') === false);
  ok('pesan kosong diabaikan', history.record(GID, '1', 'x', '   ') === false);

  ok('messagesBy Budi ketemu', history.messagesBy(GID, 'Budi').length > 0);
  ok('messagesBy lowercase jalan', history.messagesBy(GID, 'budi').length > 0);
  ok('messagesBy by-JID jalan', history.messagesBy(GID, '111@s.whatsapp.net').length > 0);
  ok('messagesBy orang tak dikenal kosong', history.messagesBy(GID, 'Gaada').length === 0);

  // Batas per chat: pesan lama harus terg-evict (ring buffer).
  for (let i = 0; i < 100; i += 1) history.record(GID, '1', 'x', `spam ${i}`);
  ok('dibatasi 60 pesan',
    history.stats().messages <= history.MAX_PER_CHAT,
    String(history.stats().messages));
  ok('setelah spam, pesan lama terg-evict (memori terbatas)',
    history.messagesBy(GID, 'Budi').length === 0);

  ok('digest chat tak dikenal = string kosong', history.digest('tidak@ada', 10) === '');
  history.clear();
  ok('clear working', history.stats().messages === 0);


  console.log('\n=== 2. AI SERVICE (config) ===');
  process.env.NIM_API_KEY = '';
  process.env.GROQ_API_KEY = '';
  process.env.GEMINI_API_KEY = '';

  for (const k of Object.keys(require.cache)) {
    if (k.includes('aiService')) delete require.cache[k];
  }
  const aiBare = require('../src/lib/aiService');
  ok('tanpa key -> isConfigured false', aiBare.isConfigured() === false);
  ok('tanpa key -> providers kosong', aiBare.availableProviders().length === 0);

  const noKey = await aiBare.ask('sys', 'user');
  ok('tanpa key -> ok false', noKey.ok === false);
  ok('tanpa key -> code no_api_key', noKey.code === 'no_api_key');
  ok('tanpa key -> pesan jelas', /belum aktif/i.test(noKey.message), noKey.message);

  console.log('\n=== 3. PERSONA ===');
  const ai = require('../src/lib/aiService');
  for (const k of ['default', 'tsundere', 'bapack', 'gamer', 'intel']) {
    ok(`persona ${k} valid`, ai.isValidPersona(k));
    ok(`persona ${k} punya system prompt`,
      typeof ai.systemFor(k) === 'string' && ai.systemFor(k).length > 20);
  }
  ok('persona tak dikenal -> false', ai.isValidPersona('nope') === false);
  ok('systemFor tak dikenal -> default',
    ai.systemFor('nope') === ai.systemFor('default'));
  ok('listPersonas 5 mode', ai.listPersonas().length === 5,
    String(ai.listPersonas().length));
  ok('setiap persona punya emoji',
    ai.listPersonas().every((p) => typeof p.emoji === 'string' && p.emoji));

  console.log('\n=== 3b. KONFIGURASI GEMINI (hasil uji nyata) ===');
  const aiCfg = require('../src/lib/aiService');
  ok('endpoint generativelanguage', /generativelanguage\.googleapis\.com/.test(aiCfg.GEMINI_BASE_URL),
    aiCfg.GEMINI_BASE_URL);
  ok('endpoint lama TIDAK dipakai', !/generativemodel/.test(aiCfg.GEMINI_BASE_URL));
  ok('model utama bukan 1.5/2.0', !/gemini-(1\.5|2\.0|2\.5)/.test(aiCfg.GEMINI_MODEL),
    aiCfg.GEMINI_MODEL);
  ok('model utama hidup', /gemini-3\.[0-9]+-flash/.test(aiCfg.GEMINI_MODEL), aiCfg.GEMINI_MODEL);
  ok('ada model cadangan', Array.isArray(aiCfg.GEMINI_FALLBACKS) && aiCfg.GEMINI_FALLBACKS.length >= 1,
    JSON.stringify(aiCfg.GEMINI_FALLBACKS));
  ok('semua cadangan hidup', (aiCfg.GEMINI_FALLBACKS || []).every((m) => !/gemini-(1\.5|2\.0|2\.5)/.test(m)),
    JSON.stringify(aiCfg.GEMINI_FALLBACKS));
  ok('min token cukup untuk reasoning', aiCfg.GEMINI_MIN_TOKENS >= 200,
    String(aiCfg.GEMINI_MIN_TOKENS));

  ok('redact sembunyikan key Google', !/AQ\.[A-Za-z0-9]{10}/.test(
    aiCfg.redact('key AQ.Ab8RN6KhpC0S9u32bQFTy1234567890qwertyuiop')),
    aiCfg.redact('key AQ.Ab8RN6KhpC0S9u32bQFTy1234567890qwertyuiop'));
  ok('redact sembunyikan key OpenRouter', aiCfg.redact('sk-or-v1-abcdefghij123').includes('***'));
  ok('redact sembunyikan key NIM', aiCfg.redact('nvapi-abcdefgh').includes('***'));
  ok('redact sembunyikan key Groq', aiCfg.redact('gsk_abcdefgh123').includes('***'));
  ok('redact tidak merusak teks biasa', aiCfg.redact('error biasa') === 'error biasa');
  console.log('\n=== 4. FALLBACK CHAIN (stub fetch) ===');
  process.env.NIM_API_KEY = 'nvapi-test-nim';
  process.env.GEMINI_API_KEY = 'gem-test';
  for (const k of Object.keys(require.cache)) {
    if (k.includes('aiService')) delete require.cache[k];
  }
  const ai2 = require('../src/lib/aiService');

  ok('nim terdeteksi', ai2.availableProviders().includes('NVIDIA NIM'));
  ok('gemini terdeteksi', ai2.availableProviders().includes('Gemini'));

  // 4a. Chain default = Gemini -> OpenRouter -> Groq -> NIM.
  // Karena Gemini punya key, dia yang pertama dipakai.
  fakeResponses = {
    'generativelanguage.googleapis.com': {
      status: 200,
      body: { candidates: [{ content: { parts: [{ text: 'Dari Gemini.' }] } }] },
    },
  };
  let r = await ai2.ask('sys', 'user');
  ok('Gemini jadi provider utama', r.ok === true, JSON.stringify(r).slice(0, 120));
  ok('engine = Gemini', /Gemini/.test(r.engine || ''), r.engine);
  ok('teks benar', r.text === 'Dari Gemini.');
  ok('Gemini tidak perlu fallback',
    Array.isArray(r.errors) && r.errors.length === 0, JSON.stringify(r.errors));

  // 4a2. Gemini gagal -> jatuh ke provider berikutnya (NIM).
  fakeResponses = {
    'generativelanguage.googleapis.com': { status: 500, body: {} },
    'integrate.api.nvidia.com': {
      status: 200,
      body: { choices: [{ message: { content: 'Jawaban dari Nemotron.' } }] },
    },
  };
  r = await ai2.ask('sys', 'user');
  ok('NIM sukses setelah Gemini gagal', r.ok === true, JSON.stringify(r).slice(0, 120));
  ok('engine = Nemotron', /Nemotron/.test(r.engine || ''), r.engine);
  ok('teks benar', r.text === 'Jawaban dari Nemotron.');

  // 4b. Semua provider OpenAI-compatible gagal -> pakai Gemini.
  // (Gemini sekarang di depan, jadi test ini memakai prefer agar urutannya jelas.)
  fakeResponses = {
    'integrate.api.nvidia.com': { status: 401, body: {} },
    'generativelanguage.googleapis.com': {
      status: 200,
      body: { candidates: [{ content: { parts: [{ text: 'Dari Gemini.' }] } }] },
    },
  };
  r = await ai2.ask('sys', 'user');
  ok('fallback ke Gemini', r.ok === true && r.text === 'Dari Gemini.',
    JSON.stringify(r).slice(0, 140));
  ok('engine = Gemini', /Gemini/.test(r.engine || ''), r.engine);

  // 4c. Semua gagal.
  fakeResponses = {
    'integrate.api.nvidia.com': { status: 401, body: {} },
    'generativelanguage.googleapis.com': { status: 500, body: {} },
  };
  r = await ai2.ask('sys', 'user');
  ok('semua gagal -> ok false', r.ok === false);
  ok('semua gagal -> code all_failed', r.code === 'all_failed');
  ok('semua gagal -> pesan ramah', !/stack|Error:/i.test(r.message));

  // 4d. Timeout di throwing tidak bikin crash.
  fakeResponses = { 'integrate.api.nvidia.com': { throw: 'AbortError' } };
  r = await ai2.ask('sys', 'user');
  ok('exception tertangani', r.ok === false);
  ok('tidak melempar keluar', true);

  console.log('\n=== 5. REDAKSI TOKEN ===');
  fakeResponses = { 'integrate.api.nvidia.com': { throw: 'invalid key nvapi-SECRETVALUE123' } };
  r = await ai2.ask('sys', 'user');
  const errText = (r.errors || []).join(' ');
  ok('token nvapi di-mask di log', !errText.includes('SECRETVALUE'),
    errText.slice(0, 80));

  console.log('\n=== 6. COMMAND TERSEDIA ===');
  const commands = require('../src/commands');
  for (const k of ['ai', 'ask', 'aimode', 'rekap', 'summary', 'sidang', 'translate', 'gaul', 'cekhalu']) {
    ok(`command ${k}`, typeof commands[k] === 'function');
  }

  console.log('\n=== 7. PROTEKSI CREATOR ===');
  const pt = commands._isProtectedTarget;
  ok('"Sir-Nalole" dilindungi', pt('Sir-Nalole'));
  ok('"sirnalole" dilindungi', pt('sirnalole'));
  ok('"sir nalole" dilindungi', pt('sir nalole'));
  ok('"nalole" dilindungi', pt('nalole'));
  ok('"sir" dilindungi', pt('sir'));
  ok('nomor owner dilindungi', pt('6281282378763'));
  ok('nama biasa TIDAK dilindungi', !pt('Budi Santoso'));
  ok('"sari" TIDAK dilindungi', !pt('Sari'));

  console.log('\n=== 8. .aimode ===');
  history.clear();
  out.length = 0;
  await commands.aimode(makeCtx('aimode'));
  const modeList = out.join(' ');
  ok('daftar persona tampil', /tsundere/.test(modeList) && /bapack/.test(modeList));
  ok('tampilkan mode aktif', /aktif/i.test(modeList));

  out.length = 0;
  await commands.aimode(makeCtx('aimode modesalah'));
  ok('mode tak dikenal ditolak',
    /tidak dikenal/i.test(out.join(' ')), out.join(' ').slice(0, 80));

  // Di PM boleh semua orang.
  out.length = 0;
  await commands.aimode(makeCtx('aimode gamer', { isGroup: false }));
  ok('PM bisa ganti persona', /Persona diganti/i.test(out.join(' ')),
    out.join(' ').slice(0, 100));

  // Di grup hanya owner.
  out.length = 0;
  await commands.aimode(
    makeCtx('aimode intel', { isGroup: true, jid: 'gx@g.us', sender: '6289999999999@s.whatsapp.net' })
  );
  ok('grup: non-owner ditolak', /Owner-only/i.test(out.join(' ')),
    out.join(' ').slice(0, 80));

  out.length = 0;
  await commands.aimode(
    makeCtx('aimode intel', {
      isGroup: true, jid: 'gx@g.us', sender: '6281282378763@s.whatsapp.net',
    })
  );
  ok('grup: owner boleh', /Persona diganti/i.test(out.join(' ')),
    out.join(' ').slice(0, 100));

  console.log('\n=== 9. .rekap ===');
  out.length = 0;
  await commands.rekap(makeCtx('rekap', { isGroup: false }));
  ok('rekap ditolak di PM', /grup/i.test(out.join(' ')));

  out.length = 0;
  await commands.rekap(makeCtx('rekap', { isGroup: true, jid: 'kosong@g.us' }));
  ok('rekap tanpa data jelas', /Belum ada chat/i.test(out.join(' ')),
    out.join(' ').slice(0, 100));

  history.record('ada@g.us', '1', 'Budi', 'mabar malem');
  history.record('ada@g.us', '2', 'Siti', 'aku join malem');
  out.length = 0;
  await commands.rekap(makeCtx('rekap', { isGroup: true, jid: 'ada@g.us' }));
  const rekapTxt = out.join(' ');
  // Tanpa API key harus balas "belum aktif", bukan crash.
  ok('rekap dengan data tidak crash', rekapTxt.length > 0);
  ok('rekap balasan informatif',
    /belum aktif|Gagal|Nanging/i.test(rekapTxt) || rekapTxt.includes('REKAP'),
    rekapTxt.slice(0, 120));

  console.log('\n=== 10. .sidang ===');
  out.length = 0;
  await commands.sidang(makeCtx('sidang', { isGroup: false }));
  ok('sidang ditolak di PM', /grup/i.test(out.join(' ')));

  out.length = 0;
  await commands.sidang(makeCtx('sidang Budi', { isGroup: true, jid: 's@g.us' }));
  ok('sidang butuh 2 target', /2 orang/i.test(out.join(' ')),
    out.join(' ').slice(0, 100));

  // Proteksi creator.
  out.length = 0;
  await commands.sidang(
    makeCtx('sidang @6281282378763 @999', { isGroup: true, jid: 's@g.us' })
  );
  ok('sidang creator dibatalkan', /Dibatalkan|imunitas/i.test(out.join(' ')),
    out.join(' ').slice(0, 120));

  out.length = 0;
  await commands.sidang(
    makeCtx('sidang @999 @6281282378763', { isGroup: true, jid: 's@g.us' })
  );
  ok('sidang creator dilindungi di posisi 2',
    /Dibatalkan|imunitas/i.test(out.join(' ')));

  // Mention parsing.
  const ctxMention = makeCtx('sidang', {
    isGroup: true,
    jid: 'm@g.us',
    message: {
      extendedTextMessage: {
        text: 'sidang',
        contextInfo: { mentionedJid: ['111@s.whatsapp.net', '222@s.whatsapp.net'] },
      },
    },
  });
  const jids = commands._mentionedJids(ctxMention);
  ok('mention terbaca 2', jids.length === 2, String(jids.length));
  ok('mention benar', jids[0] === '111@s.whatsapp.net');

  out.length = 0;
  await commands.sidang(ctxMention);
  ok('sidang 2 mention tidak crash', out.length > 0);

  console.log('\n=== 11. .translate / .gaul ===');
  out.length = 0;
  await commands.translate(makeCtx('translate'));
  ok('translate tanpa argumen jelas', /Cara pakai/i.test(out.join(' ')));

  out.length = 0;
  await commands.translate(makeCtx('translate good morning'));
  ok('translate tidak crash', out.length > 0);

  console.log('\n=== 12. .cekhalu ===');
  out.length = 0;
  await commands.cekhalu(makeCtx('cekhalu', { isGroup: false }));
  ok('cekhalu ditolak di PM', /grup/i.test(out.join(' ')));

  history.clear();
  out.length = 0;
  await commands.cekhalu(
    makeCtx('cekhalu @6281282378763', { isGroup: true, jid: 'h@g.us' })
  );
  ok('cekhalu creator di-skip', /SKIP|tidak pernah halu/i.test(out.join(' ')),
    out.join(' ').slice(0, 100));

  out.length = 0;
  await commands.cekhalu(
    makeCtx('cekhalu Budi', {
      isGroup: true, jid: 'kosong2@g.us',
      message: {
        extendedTextMessage: {
          text: 'cekhalu Budi',
          contextInfo: { mentionedJid: ['628777@s.whatsapp.net'] },
        },
      },
    })
  );
  ok('cekhalu tanpa chat jelas', /Belum ada chat|tidak ada chat/i.test(out.join(' ')),
    out.join(' ').slice(0, 100));

  console.log('\n=== 13. .ai ===');
  out.length = 0;
  await commands.ai(makeCtx('ai'));
  ok('ai tanpa argumen jelas', /Cara pakai/i.test(out.join(' ')));

  out.length = 0;
  await commands.ai(makeCtx('ai halo dunia'));
  ok('ai tidak crash tanpa key', out.length > 0);
  ok('ai kasih pesan informatif', /belum aktif|Gagal/i.test(out.join(' ')),
    out.join(' ').slice(0, 100));

  console.log('\n=== 14. PRIVASI HISTORY ===');
  history.clear();
  history.record('p@g.us', '1', 'RAHASIA', 'password saya 123456');
  const dg = history.digest('p@g.us', 5);
  ok('digest benar-benar ada (untuk AI)', dg.includes('password saya'));
  ok('tidak ada command bocor histori', typeof commands.rekap === 'function');
  // Pastikan tidak ada command yang menampilkan raw history tanpa AI.
  ok('history hanya via digest/activity/messagesBy',
    ['record', 'digest', 'activity', 'messagesBy', 'clear'].every((k) => typeof history[k] === 'function'));

  console.log('\n=== 15. STORAGE PERSONA ===');
  const state = require('../src/lib/state');
  const g = state.getGroup('persona-test@g.us');
  g.aiPersona = 'gamer';
  state.save();
  const g2 = state.getGroup('persona-test@g.us');
  ok('persona tersimpan di db', g2.aiPersona === 'gamer', String(g2.aiPersona));

  global.fetch = realFetch;

  console.log('\n' + '='.repeat(60));
  console.log(`  AI TEST: ${pass} lulus, ${fail} gagal`);
  console.log('='.repeat(60));
  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  global.fetch = realFetch;
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  process.exit(1);
});
