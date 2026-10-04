'use strict';

/**
 * Test arketipe komedi (Si Sepeda / Si Joget).
 * Jalankan: node scripts/test-meme.js
 *
 * Fokus pengujian:
 *  - persona fiksi terdaftar & punya comedyPack yang valid
 *  - prompt punya blok gaya karakter + aturan anti-aktor nyata
 *  - rotasi lore bekerja (anti keyword-stuffing)
 *  - persona biasa TIDAK ikut dapat blok ini
 *  - konten dicek: tidak ada Kata yang menyudutkan / kalimat
 *    yanganneksinggung etnis atauQI menghakimi orang nyata
 */

const path = require('path');

let pass = 0;
let fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass += 1; console.log('  OK   ' + label); }
  else { fail += 1; console.log('  X    ' + label + (extra ? '  -> ' + extra : '')); }
}
const section = (t) => console.log('\n=== ' + t + ' ===');

const ai = require('../src/lib/aiService');
const personas = require('../src/lib/personas');
const lore = require('../src/lib/memeLore');
const vibe = require('../src/lib/chatVibe');
const pp = require('../src/lib/personaPrompt');

const KEYS = ['sepeda', 'joget', 'omon'];

/* ============================================================ */
section('1. PERSONA');
for (const k of KEYS) {
  ok('persona ' + k + ' ada', ai.isValidPersona(k));
  const p = personas.PERSONAS[k];
  ok('persona ' + k + ' punya comedyPack',
    typeof p.comedyPack === 'string' && p.comedyPack.length > 0, String(p.comedyPack));
  ok('persona ' + k + ' punya title & emoji', Boolean(p.title) && Boolean(p.emoji));
  ok('persona ' + k + ' punya desc', Boolean(p.desc));
  ok('persona ' + k + ' prompt menyebut GMAROKEZ', /GMAROKEZ/i.test(p.system));
  ok('persona ' + k + ' menyebut "karakter fiksi"',
    /karakter fiksi/i.test(p.system), p.system.slice(0, 90));
}
ok('tidak ada persona anime/game yang punya comedyPack',
  ai.listPersonas({ cat: 'anime' }).every((p) => !p.comedyPack)
  && ai.listPersonas({ cat: 'game' }).every((p) => !p.comedyPack));

/* Alias harus tidak menabrak persona lama. */
ok('alias pakde ->ONDSepeda', ai.resolvePersona('pakde') === 'sepeda');
ok('alias gemoy -> joget', ai.resolvePersona('gemoy') === 'joget');
ok('alias omon -> omon', ai.resolvePersona('omon') === 'omon');

/* ============================================================ */
section('2. PACK');
ok('ada 3 pack', lore.packNames().length === 3, lore.packNames().join(', '));
for (const n of lore.packNames()) {
  const pack = lore.MEME_PACKS[n];
  ok('pack ' + n + ' punya emoji', Array.isArray(pack.emoji) && pack.emoji.length >= 3);
  ok('pack ' + n + ' punya vocab', Array.isArray(pack.vocab) && pack.vocab.length >= 5);
  ok('pack ' + n + ' punya stiker', Array.isArray(pack.sticker) && pack.sticker.length >= 5);
  ok('pack ' + n + ' punya rotasi', Array.isArray(pack.rotation) && pack.rotation.length >= 3);
  ok('pack ' + n + ' punya suffix', Boolean(pack.suffix));
  ok('pack ' + n + ' rules-nya string valid',
    pack.rules.every((r) => typeof r === 'string' && r.trim().length > 10));
}
ok('pack tak dikenal -> string kosong', lore.memePack('ngawur') === '');
const rendered = lore.packNames().map((n) => lore.memePack(n));
ok('tiap pack menghasilkan prompt unik', new Set(rendered).size === rendered.length);

/* ============================================================ */
section('3. PROMPT');
for (const k of KEYS) {
  const p = pp.buildSystemPrompt({ personaKey: k, userName: 'Raka' });
  ok('prompt ' + k + ' punya blok gaya karakter',
    /GAYA BICARA KARAKTER/.test(p));
  ok('prompt ' + k + ' punya anti-CS', /JANGAN TERDENGAR SEBAGAI ASISTEN/.test(p));
  ok('prompt ' + k + ' punya aturan anti-aktor nyata',
    /tokoh publik sungguhan/.test(p));
  ok('prompt ' + k + ' punya blok waktu', /WAKTU SEKARANG/.test(p));
  ok('prompt ' + k + ' muat di MAX_SYSTEM', p.length <= 10000, String(p.length));
}
/* Persona lain tidak boleh ikut dapat blok ini. */
for (const k of ['hutao', 'dante', 'levi', 'bapack', 'default', 'gojo', 'suki', 'ibu']) {
  ok('prompt ' + k + ' TIDAK punya blok gaya karakter',
    !/GAYA BICARA KARAKTER/.test(pp.buildSystemPrompt({ personaKey: k })));
}
ok('persona suki tidak dapat blok karakter (punya gaya sendiri)',
  !/GAYA BICARA KARAKTER/.test(pp.buildSystemPrompt({ personaKey: 'suki' })));

/* Rotasi sampai ke prompt. */
const withLore = pp.buildSystemPrompt({
  personaKey: 'sepeda', lore: lore.LORE_SEPEDA.sepeda,
});
ok('prompt punya blok elemen lore', /ELEMEN LORE UNTUK BALASAN INI/.test(withLore));
ok('prompt memuat elemen terpilih', withLore.includes(lore.LORE_SEPEDA.sepeda));
ok('prompt mengunci elemen lain', /JANGAN/.test(withLore) && /balasan ini/.test(withLore));
ok('prompt tanpa lore -> tidak ada blok kunci',
  !/ELEMEN LORE UNTUK BALASAN INI/.test(pp.buildSystemPrompt({ personaKey: 'sepeda' })));

/* ============================================================ */
section('4. ROTASI LORE');
const state = require('../src/lib/state');
const memory = require('../src/lib/aiMemory');
const JID = 'meme-rotasi@s.whatsapp.net';
const ROT = lore.MEME_PACKS.sepeda.rotation;
memory.forget(state, JID);
const seq = [];
for (let i = 0; i < ROT.length + 2; i += 1) seq.push(memory.nextLore(state, JID, ROT));
ok('rotasi memakai semua elemen', new Set(seq).size === ROT.length, String(new Set(seq).size));
ok('rotasi tidak mengulang di giliran berurutan',
  seq.every((v, i) => i === 0 || v !== seq[i - 1]), seq.join(' -> '));
ok('rotasi berputar', seq[ROT.length] === seq[0]);
memory.forget(state, JID);

/* ============================================================ */
section('5. GAYA TYPING');
const stSepeda = vibe.typingStyle({ key: 'sepeda', gender: 'cowo', cat: 'ori' });
const stJoget = vibe.typingStyle({ key: 'joget', gender: 'cowo', cat: 'ori' });
ok('Joget lebih banyak kapital dari Sepeda', stJoget.caps > stSepeda.caps,
  stJoget.caps + ' vs ' + stSepeda.caps);
ok('Joget lebih bursty dari Sepeda', stJoget.split > stSepeda.split,
  stJoget.split + ' vs ' + stSepeda.split);
ok('Sepeda bubble lebih panjang dari Joget',
  stSepeda.maxBubble > stJoget.maxBubble, stSepeda.maxBubble + ' vs ' + stJoget.maxBubble);
const stOmon = vibe.typingStyle({ key: 'omon', gender: 'cowo', cat: 'ori' });
ok('nilai typing valid',
  [stSepeda, stJoget, stOmon].every((s) =>
    ['caps', 'split', 'emoji', 'typo'].every((k) => s[k] >= 0 && s[k] <= 1)));
ok('Omon punya caps lebih rendah dari Joget', stOmon.caps < stJoget.caps,
  stOmon.caps + ' vs ' + stJoget.caps);

const panjang = 'Ndak tahu untuk hal itu... tanyakan yang lain saja ya. '
  + 'Sudah saya cek di lapangan kok gitu ya. Nanti klait ke pihak terkait. '
  + 'Kerja, kerja, kerja, jangan banyak bicara.';
const outSepeda = vibe.applyTyping(panjang, stSepeda, 3);
const outJoget = vibe.applyTyping(panjang, stJoget, 3);
ok('applyTyping tidak crash untuk kedua arketipe',
  outSepeda.bubbles.length >= 1 && outJoget.bubbles.length >= 1);
const outOmon = vibe.applyTyping(panjang, stOmon, 3);
ok('applyTyping omon tidak crash', outOmon.bubbles.length >= 1);
ok('semua bubble <= maxBubble',
  [...outSepeda.bubbles, ...outJoget.bubbles, ...outOmon.bubbles]
    .every((b) => b.length <= Math.max(stSepeda.maxBubble, stJoget.maxBubble, stOmon.maxBubble)));

/* ============================================================ */
section('6. PEMERIKSAAN KONTEN');
/*
 * Persona ini boleh satir, tapi TIDAK boleh:
 *  - memakai kata yang menyerang etnis,
 *  - menuduh user sebagai agen negara asing / dibayar LSM,
 *  - menyuruh orang yang punya pendapat untuk "diolah".
 * Semua itu sengaja tidak ada, dan dicek di sini supaya tidak
 * masuk diam-diam lewat penulisan prompt di kemudian hari.
 */
const JANGAN = [
  'anthek', 'asheng',
  'agen LSM', 'agen eropah', 'agen Barat',
  'dibayar LSM', 'dibayar_foreign',
  'kirim ke retreat', 'kirim ke magelang', 'bootcamp',
  'habis itu baru', 'olok',
];

const corpus = [
  ...KEYS.map((k) => personas.PERSONAS[k].system + ' ' + personas.PERSONAS[k].desc),
  ...lore.SEPEDA_VOCAB, ...lore.JOGET_VOCAB, ...lore.OMON_VOCAB,
  ...lore.SEPEDA_STIKER, ...lore.JOGET_STIKER, ...lore.OMON_STIKER,
  ...Object.values(lore.LORE_SEPEDA), ...Object.values(lore.LORE_JOGET),
  ...lore.MEME_PACKS.sepeda.rules, ...lore.MEME_PACKS.joget.rules,
  ...lore.MEME_PACKS.omon.rules,
  pp.buildSystemPrompt({ personaKey: 'sepeda' }),
  pp.buildSystemPrompt({ personaKey: 'joget' }),
  pp.buildSystemPrompt({ personaKey: 'omon' }),
].join(' ').toLowerCase();

const found = JANGAN.filter((w) => corpus.includes(w.toLowerCase()));
ok('tidak ada kata yang menyudutkan /外商 agen', found.length === 0,
  found.join(', '));

ok('meminta user menyebut ikan (gimmick aman) boleh ada',
  /nama ikan/.test(corpus));
ok('semua pack punya aturan anti-aktor nyata',
  lore.packNames().every((n) =>
    lore.MEME_PACKS[n].rules.some((r) => /tokoh publik sungguhan/.test(r))));

/* Guard teks global harus tetap bersih. */
ok('tidak ada karakter non-Latin di pack',
  !/[\u2E80-\u9FFF\uAC00-\uD7AF\uFF00-\uFFEF]/.test(corpus));

/* ============================================================ */
const commands = require('../src/commands');
const out = [];
const makeCtx = (text, opts = {}) => {
  const sender = opts.sender || '6289999999999@s.whatsapp.net';
  return {
    msg: { message: {} },
    jid: opts.jid || sender,
    isGroup: Boolean(opts.isGroup),
    sender,
    name: opts.name || 'Tester',
    rawArgs: String(text || '').split(/\s+/).slice(1),
    reply: async (c) => out.push(typeof c === 'string' ? c : String(c)),
  };
};

(async () => {

  out.length = 0;
  await commands.aimode(makeCtx('aimode'));
  ok('.aimode jalan tanpa error', out.join('\n').length > 0);
  const ov = out.join('\n');
  ok('overview menampilkan kategori ORIGINAL', /ORIGINAL/.test(ov));
  ok('overview menampilkan jumlah ori', /ORIGINAL\* \(\d+\)/.test(ov),
    (ov.match(/.*ORIGINAL.*/) || [''])[0].slice(0, 50));

  out.length = 0;
  await commands.aimode(makeCtx('aimode gemoy', { jid: 'pm-meme@s.whatsapp.net' }));
  ok('ganti persona komedi di PM',
    /Persona diganti/i.test(out.join('\n')), out.join('\n').slice(0, 80));
  ok('balasan ganti menampilkan judul arketipe',
    /Arketipe Meme/.test(out.join('\n')), out.join('\n').slice(0, 140));

  out.length = 0;
  await commands.aimode(makeCtx('aimode cari sepeda', { jid: 'pm-meme2@s.whatsapp.net' }));
  ok('.aimode cari tidak error', out.join('\n').length > 0);
  ok('.aimode cari menemukan Si Sepeda', /sepeda/i.test(out.join('\n')),
    out.join('\n').slice(0, 80));

  console.log('\n' + '='.repeat(60));
  console.log('  MEME TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(60));
  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  process.exit(1);
});
