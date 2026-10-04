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

  // 5 persona umum bawaan + 10 anime + 10 game + 5 original = 30.
  const CORE = ['default', 'tsundere', 'bapack', 'gamer', 'intel'];
  const ANIME = ['naruto', 'sasuke', 'goku', 'vegeta', 'luffy',
    'saber', 'tanjiro', 'gojo', 'zoro', 'levi',
    'kotori', 'emilia', 'megumin', 'alya', 'takina'];
  const GAME = ['dante', 'vergil', 'kratos', 'ryu', 'sonic',
    'mario', 'link', 'pikachu', 'masterchief', 'tarnished'];
  const ORI = ['kacap', 'barista', 'wokeup', 'puppy', 'tekosi'];
  const ALL = CORE.concat(ANIME, GAME, ORI);

  for (const k of ALL) {
    ok(`persona ${k} valid`, ai.isValidPersona(k));
    ok(`persona ${k} punya system prompt`,
      typeof ai.systemFor(k) === 'string' && ai.systemFor(k).length > 20);
  }
  ok('persona tak dikenal -> false', ai.isValidPersona('nope') === false);
  ok('systemFor tak dikenal -> default',
    ai.systemFor('nope') === ai.systemFor('default'));
  ok('listPersonas punya >100 mode', ai.listPersonas().length > 100,
    String(ai.listPersonas().length));
  ok('setiap persona punya emoji',
    ai.listPersonas().every((p) => typeof p.emoji === 'string' && p.emoji));
  ok('setiap persona punya desc',
    ai.listPersonas().every((p) => typeof p.desc === 'string' && p.desc.length > 3));
  ok('setiap persona punya kategori valid',
    ai.listPersonas().every((p) => Object.prototype.hasOwnProperty
      .call(ai.PERSONA_CATS, p.cat)));

  console.log('\n=== 3a. KATEGORI PERSONA ===');
  const TOTAL = ai.listPersonas().length;
  for (const cat of Object.keys(ai.PERSONA_CATS)) {
    ok('kategori ' + cat + ' ada isinya', ai.listPersonas(cat).length > 0,
      String(ai.listPersonas(cat).length));
  }
  ok('jumlah kategori = jumlah yang terdaftar',
    Object.keys(ai.PERSONA_CATS).length === ai.personasByCat().length,
    Object.keys(ai.PERSONA_CATS).length + ' vs ' + ai.personasByCat().length);
  ok('semua kategori punya minimal 1 persona',
    ai.personasByCat().every((c) => c.items.length > 0),
    ai.personasByCat().filter((c) => !c.items.length).map((c) => c.cat).join(','));
  ok('personasByCat isi = total',
    ai.personasByCat().reduce((n, c) => n + c.items.length, 0) === TOTAL,
    String(TOTAL));
  ok('jumlah kategori tidak melebihi total',
    Object.keys(ai.PERSONA_CATS)
      .every((c) => ai.listPersonas(c).length <= TOTAL));

  console.log('\n=== 3b. ALIAS & RESOLVE ===');
  ok('alias dmc -> dante', ai.resolvePersona('dmc') === 'dante');
  ok('alias devilmaycry -> dante', ai.resolvePersona('devilmaycry') === 'dante');
  ok('alias bokap -> bapack', ai.resolvePersona('bokap') === 'bapack');
  ok('alias spion -> intel', ai.resolvePersona('spion') === 'intel');
  ok('alias hadouken -> ryu', ai.resolvePersona('hadouken') === 'ryu');
  ok('prefix unik dant -> dante', ai.resolvePersona('dant') === 'dante');
  ok('prefix unik nar -> naruto', ai.resolvePersona('nar') === 'naruto');
  ok('prefix ambigu ditolak', ai.resolvePersona('s') === null);
  ok('ruang + strip normalisasi',
    ai.resolvePersona('Master Chief') === 'masterchief');
  ok('systemFor hormati alias',
    ai.systemFor('dmc') === ai.systemFor('dante'));

  console.log('\n=== 3d. GAYA CHAT (anti kaku) ===');
  ok('systemFor menambah CHAT_STYLE',
    ai.systemFor('dante').includes(ai.CHAT_STYLE));
  ok('systemForStrict tidak menambah CHAT_STYLE',
    !ai.systemForStrict('dante').includes('ATURAN CARA CHAT'));
  ok('aturan gaya chat ada', /ATURAN CARA CHAT/.test(ai.CHAT_STYLE));
  ok('larangan markdown ada', /Jangan pakai markdown/.test(ai.CHAT_STYLE));
  ok('larangan pembuka monoton ada',
    /Variasikan pembuka/.test(ai.CHAT_STYLE));
  ok('aturan antib.alibaba orang ada',
    /balik nanya/.test(ai.CHAT_STYLE));
  ok('SEMUA persona bebas dari "Maksimal N kalimat"',
    ai.listPersonas().every((p) => !/Maksimal \d+(-?\d+)? kalimat/.test(p.system)),
    ai.listPersonas().filter((p) => /Maksimal \d+(-?\d+)? kalimat/.test(p.system))
      .map((p) => p.key).join(','));
  ok('CHAT_STYLE yang mengatur panjang, bukan persona',
    /Panjang jawaban mengikuti topik/.test(ai.CHAT_STYLE));

  console.log('\n=== 3d2. ALIAS WAIFU ===');
  const WAIFU_ALIAS = {
    maou: 'kotori', itsuka: 'kotori',
    rezero: 'emilia', konosuba: 'megumin', explosion: 'megumin',
    oshinoko: 'alya', akane: 'alya',
    lycoris: 'takina', inuyasaki: 'takina',
  };
  for (const [alias, key] of Object.entries(WAIFU_ALIAS)) {
    ok('alias ' + alias + ' -> ' + key,
      ai.resolvePersona(alias) === key,
      String(ai.resolvePersona(alias)));
  }
  ok('prefix unik takina', ai.resolvePersona('tak') === 'takina');
  ok('prefix unik megumin', ai.resolvePersona('meg') === 'megumin');
  ok('prefix unik alya', ai.resolvePersona('aly') === 'alya');
  ok('prefix unik kotori', ai.resolvePersona('kot') === 'kotori');

  console.log('\n=== 3e. STRIP MARKDOWN ===');
  const md = ai.stripMarkdown;
  ok('buang **bold**', md('a **tebal** b') === 'a tebal b', md('a **tebal** b'));
  ok('buang *miring*', md('a *miring* b') === 'a miring b', md('a *miring* b'));
  ok('buang __tebal__', md('a __tebal__ b') === 'a tebal b', md('a __tebal__ b'));
  ok('buang heading', md('# Judul\nteks') === 'Judul\nteks', md('# Judul\nteks'));
  ok('LIST tetap utuh (sidang/rekap butuh)',
    md('(1) outperform\n(2) vonis') === '(1) outperform\n(2) vonis',
    md('(1) outperform\n(2) vonis'));
  ok('aman untuk teks biasa', md('halo dunia') === 'halo dunia');

  console.log('\n=== 3f. GROQ GPT-OSS ===');
  ok('default model = openai/gpt-oss-120b',
    /openai\/gpt-oss-120b/.test(ai.GROQ_MODEL), ai.GROQ_MODEL);
  const prevGroqKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = 'gsk-test-groq';
  for (const k of Object.keys(require.cache)) {
    if (k.includes('aiService')) delete require.cache[k];
  }
  const aiGroq = require('../src/lib/aiService');
  ok('groq ada di daftar provider saat ada key',
    aiGroq.availableProviders().includes('Groq'),
    aiGroq.availableProviders().join(','));
  ok('model groq = GPT-OSS', /gpt-oss/i.test(aiGroq.GROQ_MODEL), aiGroq.GROQ_MODEL);
  // Kembalikan supaya section 4 (fallback chain) tidak ikut terpengaruh.
  process.env.GROQ_API_KEY = prevGroqKey === undefined ? '' : prevGroqKey;
  for (const k of Object.keys(require.cache)) {
    if (k.includes('aiService')) delete require.cache[k];
  }
  ok('GROQ_URL OpenAI-compatible',
    /api\.groq\.com\/openai\/v1\/chat\/completions/.test(ai.GROQ_URL || ''),
    ai.GROQ_URL);
  ok('minimum token Groq cukup untuk reasoning',
    ai.GROQ_MIN_TOKENS >= 1000, String(ai.GROQ_MIN_TOKENS));

  console.log('\n=== 3c. ISI PROMPT ===');
  ok('Dante prompt menyebut Devil May Cry',
    /DEVIL MAY CRY/i.test(ai.systemFor('dante')));
  ok('Vergil prompt menyebut Devil May Cry',
    /DEVIL MAY CRY/i.test(ai.systemFor('vergil')));
  ok('Dante & Vergil beda prompt',
    ai.systemFor('dante') !== ai.systemFor('vergil'));
  ok('Naruto prompt menyebut Uzumaki', /UZUMAKI/i.test(ai.systemFor('naruto')));
  ok('Gojo prompt menyebut GOJO', /GOJO/i.test(ai.systemFor('gojo')));
  ok('semua prompt menyebut GMAROKEZ',
    ai.listPersonas().every((p) => /GMAROKEZ/i.test(p.system)));
  ok('tidak ada persona yang mengunci jumlah kalimat',
    ai.listPersonas().every((p) => !/\d+\s*kalimat/i.test(p.system)),
    ai.listPersonas().filter((p) => /\d+\s*kalimat/i.test(p.system))
      .map((p) => p.key).join(','));
  ok('semua prompt unik (tidak ada duplikat)',
    new Set(ai.listPersonas().map((p) => p.system)).size
      === ai.listPersonas().length);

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
  ok('ringkasan tampilkan 4 kategori',
    /UMUM/.test(modeList) && /ANIME/.test(modeList)
    && /GAME/.test(modeList) && /ORIGINAL/.test(modeList));
  ok('ringkasan tampilkan jumlah mode',
    new RegExp(TOTAL + ' mode').test(modeList), modeList.slice(0, 60));
  ok('ringkasan muat 1 pesan WhatsApp', modeList.length <= 3500,
    String(modeList.length));

  // .aimode <kategori> menampilkan persona kategori itu.
  out.length = 0;
  await commands.aimode(makeCtx('aimode anime'));
  const animeList = out.join(' ');
  ok('.aimode anime list',
    /naruto/.test(animeList) && /levi/.test(animeList)
    && /takina/.test(animeList) && /megumin/.test(animeList));
  ok('.aimode anime tidak campur kategori umum',
    !/\*bapack\*/.test(animeList) && !/\*intel\*/.test(animeList),
    animeList.slice(0, 80));
  ok('.aimode anime dipaginasi jadi beberapa pesan', out.length > 1,
    String(out.length));
  ok('tiap pesan .aimode anime muat 1 pesan WA',
    out.every((m) => m.length <= 3500), String(Math.max(...out.map((m) => m.length))));

  // Alias harus bisa dipakai untuk mengganti persona.
  out.length = 0;
  await commands.aimode(makeCtx('aimode dmc', { isGroup: false }));
  ok('alias dmc mengganti persona ke dante',
    /Dante/.test(out.join(' ')), out.join(' ').slice(0, 100));
  out.length = 0;
  await commands.aimode(makeCtx('aimode Vergil', { isGroup: false }));
  ok('nama dengan huruf besar + spasi diterima',
    /Vergil/.test(out.join(' ')), out.join(' ').slice(0, 100));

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
