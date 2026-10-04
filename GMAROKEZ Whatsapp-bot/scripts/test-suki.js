'use strict';

/**
 * Test persona komunitas (Suki / Ngawi / Idol).
 * Jalankan: node scripts/test-suki.js
 *
 * Yang diuji:
 *  - roster persona kategori `suki` lengkap & konsisten
 *  - pack (sukiLore) punya kosakata, emoji, dan aturan yang valid
 *  - pack tersuntik ke system prompt hanya untuk persona yang punya
 *  - gaya typing persona komunitas (bubble pendek, emoji tinggi)
 *  - alias persona komunitas resolve ke key yang benar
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
const lore = require('../src/lib/sukiLore');
const vibe = require('../src/lib/chatVibe');
const pp = require('../src/lib/personaPrompt');

const SUKI_KEYS = ['suki', 'sepuh', 'ngawi', 'gorengan', 'jmk48',
  'rusdi', 'amba', 'ironi', 'imut', 'gatot', 'faiz'];

/* ============================================================ */
section('1. KATEGORI SUKI');
ok('kategori suki terdaftar',
  Object.prototype.hasOwnProperty.call(personas.PERSONA_CATS, 'suki'));
ok('kategori suki punya label + emoji',
  Boolean(personas.PERSONA_CATS.suki.label) && Boolean(personas.PERSONA_CATS.suki.emoji));

const sukiList = ai.listPersonas({ cat: 'suki' });
ok('ada 11 persona suki', sukiList.length === 11, String(sukiList.length));
for (const k of SUKI_KEYS) {
  ok('persona ' + k + ' ada', ai.isValidPersona(k));
  const p = personas.PERSONAS[k];
  ok('persona ' + k + ' punya memePack',
    typeof p.memePack === 'string' && p.memePack.length > 0, String(p.memePack));
  ok('persona ' + k + ' punya title & gender',
    Boolean(p.title) && Boolean(p.gender));
  ok('persona ' + k + ' punya emoji', Boolean(p.emoji));
  ok('persona ' + k + ' punya desc', Boolean(p.desc));
}
ok('semua persona suki punya pack yang dikenal',
  SUKI_KEYS.every((k) => lore.packNames().includes(personas.PERSONAS[k].memePack)));
ok('persona non-suki tidak punya memePack',
  ai.listPersonas({ cat: 'anime' }).every((p) => !p.memePack));

/* ============================================================ */
section('2. PACK — STRUKTUR');
const packs = lore.packNames();
ok('ada 10 pack', packs.length === 10, packs.join(', '));
ok('pack standalone ada',
  ['rusdi', 'amba', 'ironi', 'imut', 'gatot', 'faiz'].every((p) => packs.includes(p)),
  packs.join(', '));
for (const name of packs) {
  const pack = lore.SUKI_PACKS[name];
  ok('pack ' + name + ' punya emoji', Array.isArray(pack.emoji) && pack.emoji.length >= 3);
  ok('pack ' + name + ' punya vocab', Array.isArray(pack.vocab) && pack.vocab.length >= 10);
  ok('pack ' + name + ' punya rules', Array.isArray(pack.rules) && pack.rules.length >= 3);
  ok('pack ' + name + ' punya suffix', typeof pack.suffix === 'string' && pack.suffix.length > 0);
  ok('pack ' + name + ' punya rotation', Array.isArray(pack.rotation) && pack.rotation.length >= 3,
    String(pack.rotation && pack.rotation.length));
  ok('pack ' + name + ' punya sticker', Array.isArray(pack.sticker) && pack.sticker.length >= 1,
    String(pack.sticker && pack.sticker.length));
  for (const rule of pack.rules) {
    if (typeof rule !== 'string' || rule.length < 5) {
      ok('rule pack ' + name + ' valid', false, JSON.stringify(rule));
    }
  }
  ok('semua rule pack ' + name + ' bertipe string',
    pack.rules.every((r) => typeof r === 'string' && r.trim().length > 5));
}

/* Dua pack tidak boleh identik. */
const rendered = packs.map((n) => lore.sukiPack(n));
ok('tiap pack menghasilkan prompt unik', new Set(rendered).size === packs.length);
ok('pack tak dikenal -> string kosong', lore.sukiPack('ngawur') === '');
ok('sukiPack selalu berisi blok gaya',
  rendered.every((r) => /GAYA BICARA KOMUNITAS/.test(r)));

/* ============================================================ */
section('3. KOSAKATA');
ok('ada sapaan', lore.SAPAAN.length >= 5);
ok('ada istilah gacha', lore.GACHA_TERMS.length >= 10);
ok('ada frasa reaksi', lore.REAKSI.length >= 5);
ok('ada tokoh Ngawi', lore.NGAWI_TOKOH.includes('Mas Rusdi'));
ok('ada istilah idol', lore.IDOL_TERMS.length >= 5);
ok('emoji kucing ada di CAT_EMOJI',
  lore.CAT_EMOJI.includes('😹') && lore.CAT_EMOJI.includes('😼'));
ok('emoji inti ada di BASE_EMOJI',
  ['🗿', '💀', '😭', '🙏'].every((e) => lore.BASE_EMOJI.includes(e)));

/* Istilah yang sama BOLEH dipakai dua pack kalau pack-nya memang
 * berbagi dunia (ngawi & idol sama-sama memakai ritual Ngawi).
 * Yang dilarang: satu pack punya kata yang sama dua kali sendiri. */
const allVocab = new Map();
let dup = null;
for (const n of packs) {
  const seenInPack = new Set();
  for (const w of lore.SUKI_PACKS[n].vocab) {
    const k = w.toLowerCase();
    if (seenInPack.has(k)) dup = k + ' (duplikat di dalam pack ' + n + ')';
    seenInPack.add(k);
  }
}
ok('tidak ada istilah duplikat di dalam satu pack', dup === null, String(dup));

/* Pack gacha (suki) tidak boleh memakai istilah khas Ngawi
 * (tokoh & ritual). Sapaan boleh sama karena memang dipakai
 * semua pack — itu yang bikin satu grup terasa satu. */
const ngawiKhas = new Set(
  [...lore.NGAWI_TOKOH, ...lore.NGAWI_RITUAL].map((w) => w.toLowerCase())
);
const ngawiVocab = new Set(lore.SUKI_PACKS.ngawi.vocab.map((w) => w.toLowerCase()));
const sukiPackVocab = new Set(lore.SUKI_PACKS.suki.vocab.map((w) => w.toLowerCase()));
const leaks = [...sukiPackVocab].filter((w) => ngawiKhas.has(w));
ok('pack suki tidak memakai istilah khas Ngawi', leaks.length === 0,
  leaks.slice(0, 5).join(', '));
ok('pack ngawi memang memakai tokoh Ngawi',
  [...ngawiKhas].some((w) => ngawiVocab.has(w)));

/* ============================================================ */
section('4. PROMPT');
for (const k of SUKI_KEYS) {
  const p = pp.buildSystemPrompt({ personaKey: k, userName: 'Raka' });
  ok('prompt ' + k + ' punya blok komunitas',
    /GAYA BICARA KOMUNITAS/.test(p));
  ok('prompt ' + k + ' punya daftar istilah',
    /Istilah yang boleh dipakai/.test(p));
  ok('prompt ' + k + ' punya aturan main', /ATURAN MAIN/.test(p));
  ok('prompt ' + k + ' tetap punya blok waktu', /WAKTU SEKARANG/.test(p));
  ok('prompt ' + k + ' muat di MAX_SYSTEM', p.length <= 8000, String(p.length));
}

/* Persona biasa tidak boleh ikut dapat blok komunitas. */
for (const k of ['hutao', 'dante', 'default', 'bapack']) {
  const p = pp.buildSystemPrompt({ personaKey: k });
  ok('prompt ' + k + ' TIDAK punya blok komunitas',
    !/GAYA BICARA KOMUNITAS/.test(p));
}

/* Prompt suki harus lebih panjang dari persona biasa. */
const biasa = pp.buildSystemPrompt({ personaKey: 'hutao' });
const kom = pp.buildSystemPrompt({ personaKey: 'suki' });
ok('prompt komunitas lebih panjang dari persona biasa', kom.length > biasa.length,
  kom.length + ' vs ' + biasa.length);

/* Prompt harus muat di MAX_SYSTEM (dicek dari sumber). */
const fs = require('fs');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', 'aiService.js'), 'utf8');
const CAP = Number((src.match(/const MAX_SYSTEM = (\d+);/) || [0, 0])[1]);
ok('MAX_SYSTEM terbaca', CAP > 0, String(CAP));
const worst = pp.buildSystemPrompt({
  personaKey: 'jmk48',
  userName: 'Nama Pengguna Yang Panjang Sekali',
  userFacts: Array.from({ length: 12 }, (_, i) => 'fakta panjang nomor ' + i),
  recentTurns: Array.from({ length: 4 }, () => ({ u: 'x'.repeat(300), a: 'y'.repeat(300) })),
  isGroup: true,
});
ok('prompt terburuk komunitas muat di MAX_SYSTEM', worst.length <= CAP,
  worst.length + ' / ' + CAP);

/* ============================================================ */
section('5. GAYA TYPING');
  /* Tokoh yang SENGAJA tenang/dingin tidak ikut ambang "split tinggi":
   * justru itu yang bikin Rusdi dan Ironi terasa beda dari Amba/Imut. */
  const CALM = { rusdi: 1, ironi: 1, gatot: 1 };
  for (const k of SUKI_KEYS) {
    const st = vibe.typingStyle({
      key: k,
      gender: personas.PERSONAS[k].gender,
      cat: personas.PERSONAS[k].cat,
    });
    const calm = Object.prototype.hasOwnProperty.call(CALM, k);
    ok(k + ' split sesuai karakternya', st.split >= (calm ? 0.05 : 0.6), String(st.split));
    ok(k + ' emoji sesuai karakternya', st.emoji >= (calm ? 0.12 : 0.4), String(st.emoji));
    ok(k + ' maxBubble sesuai karakternya', st.maxBubble <= (calm ? 320 : 220), String(st.maxBubble));
    ok(k + ' nilai typing valid',
      ['caps', 'split', 'emoji', 'typo'].every((x) => st[x] >= 0 && st[x] <= 1));
  }

  /* Yang dibedakan harus terasa benar-benar berbeda. */
  const stAmba = vibe.typingStyle({ key: 'amba', gender: 'cowo', cat: 'suki' });
  const stIroni = vibe.typingStyle({ key: 'ironi', gender: 'cowo', cat: 'suki' });
  ok('Amba jauh lebih heboh dari Ironi (split)', stAmba.split > stIroni.split * 5,
    stAmba.split + ' vs ' + stIroni.split);
  ok('Amba lebih banyak emoji dari Ironi', stAmba.emoji > stIroni.emoji * 3,
    stAmba.emoji + ' vs ' + stIroni.emoji);

  /* ============================================================ */
(async () => {

  section('6. ALIAS');
  const ALIAS = [
    ['sukiliar', 'suki'], ['gulong', 'suki'],
    ['sepuhsuki', 'sepuh'], ['master', 'sepuh'],
    ['ngawii', 'ngawi'], ['masrusdi', 'rusdi'], ['rusdi', 'rusdi'],
    ['kanggoreng', 'gorengan'], ['kompor', 'gorengan'],
    ['jomok', 'jmk48'], ['idol', 'jmk48'], ['idolngawi', 'jmk48'],
    ['cukur', 'rusdi'], ['fuad', 'amba'], ['gatot', 'gatot'], ['oli', 'faiz'],
  ];
  for (const [alias, key] of ALIAS) {
    ok('alias ' + alias + ' -> ' + key, ai.resolvePersona(alias) === key,
      String(ai.resolvePersona(alias)));
  }
  ok('nama persona suki langsung ketemu', ai.isValidPersona('suki liar') === true);

  /* ============================================================ */
  section('7. .aimode — KATEGORI SUKI');
  const commands = require('../src/commands');
  const out2 = [];
  const makeCtx = (text, opts = {}) => {
    const sender = opts.sender || '6289999999999@s.whatsapp.net';
    return {
      msg: { message: {} },
      jid: opts.jid || sender,
      isGroup: Boolean(opts.isGroup),
      sender,
      name: opts.name || 'Tester',
      rawArgs: String(text || '').split(/\s+/).slice(1),
      reply: async (c) => out2.push(typeof c === 'string' ? c : String(c)),
    };
  };

  out2.length = 0;
  await commands.aimode(makeCtx('aimode'));
  const ov = out2.join('\n');
  ok('overview menampilkan kategori SUKI', /SUKI/.test(ov));
  ok('overview menampilkan jumlah suki', /SUKI\* \(11\)/.test(ov),
    (ov.match(/.*SUKI.*/) || [''])[0].slice(0, 60));

  out2.length = 0;
  await commands.aimode(makeCtx('aimode suki'));
  const lst = out2.join('\n');
  ok('.aimode suki menampilkan semua persona',
    SUKI_KEYS.every((k) => lst.includes(k)), lst.slice(0, 100));
  ok('.aimode suki tidak error', !/tidak dikenal/i.test(lst));
  ok('.aimode suki muat WhatsApp',
    out2.every((m) => m.length <= 3500), String(Math.max(...out2.map((m) => m.length))));

  out2.length = 0;
  await commands.aimode(makeCtx('aimode ngawi', { jid: 'pm-suki@s.whatsapp.net' }));
  ok('ganti persona suki di PM',
    /Persona diganti/i.test(out2.join('\n')), out2.join('\n').slice(0, 80));
  ok('balasan ganti menampilkan judul',
    /Lore Ngawi/.test(out2.join('\n')), out2.join('\n').slice(0, 140));

  /* ============================================================ */
  section('8. ANTI-CS');
  const cs = lore.antiCsBlock();
  ok('antiCsBlock tidak kosong', cs.length > 100, String(cs.length));
  ok('anti-CS melarang penutup CS',
    /Ada yang mau ditanyain lagi/.test(cs));
  ok('anti-CS melarang "semoga membantu"', /Semoga membantu/.test(cs));
  ok('anti-CS melarang saran serius', /terlalu serius dan/.test(cs));
  ok('anti-CS melarang layanan resmi',
    /memperlakukan lore Ngawi seperti layanan bisnis/.test(cs));
  ok('anti-CS menyuruh tutup dengan menggantung',
    /menggantung atau peleset/.test(cs));

  // Hanya persona komunitas yang dapat anti-CS.
  const sukiPrompt = pp.buildSystemPrompt({ personaKey: 'suki' });
  ok('prompt suki punya anti-CS',
    /JANGAN TERDENGAR SEBAGAI ASISTEN/.test(sukiPrompt));
  for (const k of ['hutao', 'dante', 'bapack', 'default', 'levi']) {
    ok('prompt ' + k + ' tetap tanpa anti-CS',
      !/JANGAN TERDENGAR SEBAGAI ASISTEN/.test(pp.buildSystemPrompt({ personaKey: k })));
  }
  console.log('\n' + '='.repeat(60));
  console.log('  SUKI TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(60));
  section('9. PARTIKEL JATIM');
  ok('partikel utama = cik & rek',
    lore.PARTIKEL_UTAMA.includes('cik') && lore.PARTIKEL_UTAMA.includes('rek'),
    lore.PARTIKEL_UTAMA.join(', '));
  ok('partikel tambahan ada',
    ['cak', 'ta', "po'o"].every((p) => lore.PARTIKEL_TAMBAHAN.includes(p)),
    lore.PARTIKEL_TAMBAHAN.join(', '));
  const pSuki = pp.buildSystemPrompt({ personaKey: 'suki' });
  ok('prompt menyebut partikel utama', /cik \/ rek/.test(pSuki));
  ok('prompt menyebut partikel tambahan', /cak, ta, po'o/.test(pSuki));
  ok('prompt mewajibkan partikel', /WAJIB pakai satu partikel/.test(pSuki));

  ok('stiker reaksi ada', lore.STIKER_REAKSI.includes('ape tu woi'));
  ok('stiker roast punya frasa skrinsut',
    lore.STIKER_ROAST.some((x) => /skrinsut/.test(x)));
  ok('stiker pasrah ada', lore.STIKER_PASRAH.length >= 3);
  ok('stiker pantun ada', lore.STIKER_PANTUN.length >= 3);
  ok('DreamBull dihapus dari lore',
    !lore.NGAWI_TOKOH.includes('DreamBull'), lore.NGAWI_TOKOH.join(', '));
  ok('Ambatukam ada di lore', lore.NGAWI_TOKOH.includes('Ambatukam'));

  /* ============================================================ */
  section('10. ROTASI LORE (anti keyword-stuffing)');
  const state = require('../src/lib/state');
  const memory = require('../src/lib/aiMemory');
  const ROT = ['satu', 'dua', 'tiga', 'empat'];
  const JID = 'rotasi-test@s.whatsapp.net';
  memory.forget(state, JID);

  const seq = [];
  for (let i = 0; i < 8; i += 1) seq.push(memory.nextLore(state, JID, ROT));
  ok('rotasi memberi elemen berbeda tiap giliran',
    seq[0] !== seq[1] && seq[1] !== seq[2], seq.slice(0, 3).join(' -> '));
  ok('rotasi berputar setelah habis', seq[4] === seq[0], seq.join(' -> '));
  ok('rotasi tidak mengulang di giliran berurutan',
    seq.every((v, i) => i === 0 || v !== seq[i - 1]), seq.join(' -> '));
  ok('rotasi memakai semua elemen', new Set(seq).size === ROT.length, String(new Set(seq).size));
  ok('rotasi tersimpan di state',
    memory.lastLore(state, JID) === seq[seq.length - 1]);
  ok('rotasi list kosong -> string kosong', memory.nextLore(state, JID, []) === '');
  ok('rotasi list bukan array -> string kosong', memory.nextLore(state, JID, null) === '');
  memory.forget(state, JID);
  ok('setelah forget rotasi mulai dari awal',
    memory.nextLore(state, JID, ROT) === ROT[0]);

  // Rotation harus benar-benar sampai ke prompt.
  const withLore = pp.buildSystemPrompt({
    personaKey: 'suki', lore: lore.LORE.rusdi,
  });
  ok('prompt punya blok elemen lore',
    /ELEMEN LORE UNTUK BALASAN INI/.test(withLore));
  ok('prompt memuat elemen terpilih', withLore.includes(lore.LORE.rusdi));
  ok('prompt menyuruh elemen lain dihindari',
    /JANGAN/.test(withLore) && /balasan ini/.test(withLore));
  ok('prompt tanpa lore -> tidak ada blok kunci',
    !/ELEMEN LORE UNTUK BALASAN INI/.test(
      pp.buildSystemPrompt({ personaKey: 'suki' })));

  /* ============================================================ */

  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  process.exit(1);
});
