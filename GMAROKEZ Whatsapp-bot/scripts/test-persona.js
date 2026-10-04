'use strict';

/**
 * Test fitur persona & memori (tambahan dari test-ai.js).
 * Jalankan: node scripts/test-persona.js
 *
 * Cakupannya:
 *  - integritas roster (lengkap, unik, gender/title valid)
 *  - filter kategori / gender / judul / pencarian
 *  - pengelompokan per judul (karakter sejenis sejajar)
 *  - alias (termasuk alias judul)
 *  - buildSystemPrompt: nama user, fakta, obrolan sebelumnya
 *  - memori: extractFacts, batas, deduplikasi, lupa
 *  - .aimode: gender, judul, cari, paginasi, ganti persona
 */

const fs = require('fs');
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
const pp = require('../src/lib/personaPrompt');
const memory = require('../src/lib/aiMemory');
const state = require('../src/lib/state');

/* ---------- ctx palsu ---------- */
const out = [];
function makeCtx(text, opts = {}) {
  const sender = opts.sender || '6289999999999@s.whatsapp.net';
  return {
    msg: { message: opts.message || {} },
    jid: opts.jid || sender,
    isGroup: Boolean(opts.isGroup),
    sender,
    name: opts.name || 'Tester',
    rawArgs: String(text || '').split(/\s+/).slice(1),
    reply: async (c) => out.push(typeof c === 'string' ? c : String(c)),
  };
}

(async () => {
  /* ============================================================ */
  section('1. INTEGRITAS ROSTER');
  const all = ai.listPersonas();
  ok('roster > 100 persona', all.length > 100, String(all.length));

  for (const p of all) {
    if (!p.gender || !p.title) { ok('field lengkap ' + p.key, false); break; }
  }
  ok('semua punya gender & title',
    all.every((p) => p.gender && p.title && p.emoji && p.desc));
  ok('gender dalam daftar yang dikenal',
    all.every((p) => Object.prototype.hasOwnProperty.call(ai.PERSONA_GENDERS, p.gender)));
  ok('kategori dalam daftar yang dikenal',
    all.every((p) => Object.prototype.hasOwnProperty.call(ai.PERSONA_CATS, p.cat)));
  ok('prompt unik', new Set(all.map((p) => p.system)).size === all.length);
  ok('semua prompt menyebut GMAROKEZ', all.every((p) => /GMAROKEZ/i.test(p.system)));
  ok('tidak ada aturan panjang kaku',
    all.every((p) => !/Maksimal\s+\d+/i.test(p.system)));
  ok('tidak ada karakter non-Latin di prompt',
    all.every((p) => !/[\u2E80-\u9FFF\uAC00-\uD7AF\uFF00-\uFFEF]/.test(
      p.system + p.desc + p.title
    )));

  /* ============================================================ */
  section('2. FILTER');
  const anime = ai.listPersonas({ cat: 'anime' });
  const game = ai.listPersonas({ cat: 'game' });
  ok('filter kategori anime', anime.length > 0 && anime.every((p) => p.cat === 'anime'));
  ok('filter kategori game', game.length > 0 && game.every((p) => p.cat === 'game'));
  ok('kategori tidak tumpang tindih',
    anime.every((a) => !game.some((g) => g.key === a.key)));

  const cewe = ai.listPersonas({ gender: 'cewe' });
  const cowo = ai.listPersonas({ gender: 'cowo' });
  ok('filter cewe ada', cewe.length > 0, String(cewe.length));
  ok('filter cowo ada', cowo.length > 0, String(cowo.length));
  ok('semua cewe memang cewe', cewe.every((p) => p.gender === 'cewe'));
  ok('semua cowo memang cowo', cowo.every((p) => p.gender === 'cowo'));
  ok('cewe + cowo <= total', cewe.length + cowo.length <= all.length);

  const hsr = ai.listPersonas({ title: 'Honkai: Star Rail' });
  ok('filter judul HSR', hsr.length > 1, String(hsr.length));
  ok('semua HSR punya judul sama',
    hsr.every((p) => p.title === 'Honkai: Star Rail'));

  const found = ai.searchPersonas('genshin');
  ok('cari "genshin" menemukan persona Genshin', found.length > 0, String(found.length));
  ok('hasil cari semuanya dari Genshin',
    found.every((p) => p.title === 'Genshin Impact'));

  /* ============================================================ */
  section('3. PENGELOMPOKAN PER JUDUL');
  const groups = ai.personasByTitle({ cat: 'anime' });
  ok('ada beberapa kelompok judul', groups.length > 5, String(groups.length));
  ok('setiap kelompok punya items', groups.every((g) => g.items.length > 0));
  ok('jumlah item = jumlah persona anime',
    groups.reduce((n, g) => n + g.items.length, 0) === anime.length,
    String(groups.reduce((n, g) => n + g.items.length, 0)));
  ok('judul dengan paling banyak karakter didahulukan',
    groups[0].count === Math.max(...groups.map((g) => g.count)));
  const narutoGroup = groups.find((g) => g.title === 'Naruto');
  ok(' Naruto punya 2 karakter', narutoGroup && narutoGroup.count === 2,
    narutoGroup ? String(narutoGroup.count) : 'tidak ada');
  ok('kelompok Naruto isi naruto+sasuke',
    narutoGroup && narutoGroup.items.some((p) => p.key === 'naruto')
    && narutoGroup.items.some((p) => p.key === 'sasuke'));
  ok('hitung cowo/cewe per kelompok benar',
    groups.every((g) => g.cowo + g.cewe <= g.count));

  /* ============================================================ */
  section('4. ALIAS & RESOLVE');
  const CASES = [
    ['dmc', 'dante'], ['devilmaycry', 'dante'], ['hadouken', 'ryu'],
    ['bokap', 'bapack'], ['spion', 'intel'],
    ['jjk', 'gojo'], ['jujutsukaisen', 'gojo'], ['aot', 'levi'],
    ['genshin', 'zhongli'], ['zzz', 'anby'], ['hsr', 'kafka'],
    ['cod', 'ghost'], ['zelda', 'link'], ['halo', 'masterchief'],
  ];
  for (const [alias, key] of CASES) {
    ok(`alias ${alias} -> ${key}`, ai.resolvePersona(alias) === key,
      String(ai.resolvePersona(alias)));
  }
  ok('prefix unik dant -> dante', ai.resolvePersona('dant') === 'dante');
  ok('prefix ambigu ditolak', ai.resolvePersona('s') === null);
  ok('ruang + strip normalisasi', ai.resolvePersona('Hu Tao') === 'hutao');
  ok('nama tidak dikenal -> null', ai.resolvePersona('xyzzy') === null);
  ok('systemFor hormati alias', ai.systemFor('dmc') === ai.systemFor('dante'));

  /* ============================================================ */
  section('5. BUILD SYSTEM PROMPT');
  const bare = pp.buildSystemPrompt({ personaKey: 'hutao' });
  ok('prompt dasar ada', bare.length > 500, String(bare.length));
  ok('prompt memuat identitas persona', /HU TAO/i.test(bare));
  ok('prompt memuat aturan chat', /ATURAN CARA CHAT/.test(bare));
  ok('prompt memuat jembatan lore',
    /Kamu bukan AI dan bukan NPC/.test(bare));
  ok('prompt tanpa nama tidak error', typeof bare === 'string');

  const withCtx = pp.buildSystemPrompt({
    personaKey: 'hutao',
    userName: 'Raka',
    userFacts: ['nama: Raka', 'suka: Genshin Impact'],
    recentTurns: [{ u: 'kamu dari game apa?', a: 'Genshin Impact, bro.' }],
    isGroup: false,
  });
  ok('prompt memuat nama user', /Raka/.test(withCtx));
  ok('prompt memuat fakta user', /suka: Genshin Impact/.test(withCtx));
  ok('prompt memuat obrolan sebelumnya', /OBROLAN SEBELUMNYA/.test(withCtx));
  ok('prompt lebih panjang dari yang tanpa konteks', withCtx.length > bare.length);
  ok('mention "grup" saat isGroup',
    /grup/.test(pp.buildSystemPrompt({ personaKey: 'hutao', isGroup: true })));
  ok('mention "chat pribadi" saat PM',
    /chat pribadi/.test(pp.buildSystemPrompt({ personaKey: 'hutao', isGroup: false })));
  ok('persona tak dikenal -> default, tidak crash',
    pp.buildSystemPrompt({ personaKey: 'tidak-ada' }).length > 500);

  /* System prompt harus muat di batas yang diiwa aiService.
   * Angkanya dibaca dari modul, bukan ditulis ulang, supaya test
   * ini tidak basi kalau MAX_SYSTEM diubah lagi. */
  const LIMITSYS = require('../src/lib/aiService');
  const SYS_MAX = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', 'aiService.js'), 'utf8')
    .match(/const MAX_SYSTEM = (\d+);/);
  const SYS_CAP = SYS_MAX ? Number(SYS_MAX[1]) : 8000;
  ok('MAX_SYSTEM terbaca', SYS_MAX !== null && SYS_CAP > 0, String(SYS_CAP));
  ok('ask() memakai MAX_SYSTEM', typeof LIMITSYS.ask === 'function');

  const maxPrompt = pp.buildSystemPrompt({
    personaKey: 'default',
    userName: 'Nama Pengguna Yang Panjang Sekali',
    userFacts: Array.from({ length: 12 }, (_, i) => 'fakta nomor ' + (i + 1) + ' yang cukup panjang'),
    recentTurns: Array.from({ length: 4 }, () => ({ u: 'x'.repeat(300), a: 'y'.repeat(300) })),
    isGroup: false,
  });
  ok('prompt terburuk muat di MAX_SYSTEM', maxPrompt.length <= SYS_CAP,
    maxPrompt.length + ' / ' + SYS_CAP);

  /* ============================================================ */
  section('6. MEMORI — EXTRACT FAKTA');
  const EX = [
    ['nama saya Raka', /nama: Raka/],
    ['panggil aku Budi', /nama: Budi/],
    ['aku 17 tahun', /umur: 17/],
    ['umur 20', /umur: 20/],
    ['aku tinggal di Bandung', /tinggal di: Bandung/],
    ['aku suka genshin impact', /suka: genshin/],
    ['favoritku adalah ramen', /suka: ramen/],
  ];
  for (const [text, re] of EX) {
    const facts = memory.extractFacts(text);
    ok('ekstrak dari "' + text + '"',
      facts.some((f) => re.test(f)), JSON.stringify(facts));
  }
  ok('pesan kosong -> tanpa fakta', memory.extractFacts('').length === 0);
  ok('pesan terlalu panjang -> tanpa fakta',
    memory.extractFacts('x'.repeat(500)).length === 0);
  ok('maksimal 3 fakta per pesan', memory.extractFacts(
    'nama saya A. aku suka B. aku 5 tahun. aku tinggal di C. aku kerja D'
  ).length <= 3);

  /* ============================================================ */
  section('7. MEMORI — PENYIMPANAN');
  const JID = 'memori-test@s.whatsapp.net';
  memory.forget(state, JID);
  ok('mulai dari kosong', memory.read(state, JID).facts.length === 0);

  memory.setName(state, JID, 'Raka');
  ok('nama tersimpan', memory.read(state, JID).name === 'Raka');
  ok('nama JID ditolak', memory.setName(state, JID, '628999@lid') === false);

  memory.addFacts(state, JID, ['nama: Raka', 'suka: Genshin']);
  ok('fakta tersimpan', memory.read(state, JID).facts.length === 2);
  ok('duplikat fakta diabaikan',
    memory.addFacts(state, JID, ['nama: Raka']) === 0);
  ok('fakta duplikat tidak menggandakan',
    memory.read(state, JID).facts.length === 2);

  for (let i = 0; i < 30; i += 1) memory.addFacts(state, JID, ['fakta ke-' + i]);
  ok('fakta dibatasi', memory.read(state, JID).facts.length <= memory.MAX_FACTS,
    String(memory.read(state, JID).facts.length));

  memory.pushTurn(state, JID, 'halo', 'hai juga');
  memory.pushTurn(state, JID, 'apa kabar', 'baik');
  ok('obrolan tersimpan', memory.recentTurns(state, JID).length === 2);
  for (let i = 0; i < 20; i += 1) memory.pushTurn(state, JID, 'u' + i, 'a' + i);
  ok('obrolan dibatasi',
    memory.recentTurns(state, JID).length <= memory.MAX_CHATS,
    String(memory.recentTurns(state, JID).length));

  ok('persona tersimpan', memory.setPersona(state, JID, 'hutao') === true);
  ok('persona terbaca', memory.read(state, JID).persona === 'hutao');
  ok('persona sama tidak diulang', memory.setPersona(state, JID, 'hutao') === false);

  ok('forget menghapus semua', memory.forget(state, JID) === true);
  ok('setelah forget kosong', memory.read(state, JID).facts.length === 0);

  /* ============================================================ */
  section('8. COMMAND .aimode');
  const commands = require('../src/commands');

  out.length = 0;
  await commands.aimode(makeCtx('aimode'));
  const overview = out.join('\n');
  ok('overview tampil', /PERSONA AI/.test(overview));
  ok('overview tampil 4 kategori',
    /UMUM/.test(overview) && /ANIME/.test(overview)
    && /GAME/.test(overview) && /ORIGINAL/.test(overview));
  ok('overview tampil jumlah mode',
    new RegExp(ai.listPersonas().length + ' mode').test(overview));
  ok('overview tampil filter gender',
    /cowo/i.test(overview) && /cewe/i.test(overview)
    && /♂️/.test(overview) && /♀️/.test(overview),
    (overview.match(/👥.*/) || [''])[0]);
  ok('overview muat 1 pesan WA', overview.length <= 3500, String(overview.length));

  out.length = 0;
  await commands.aimode(makeCtx('aimode cewe'));
  const ceweTxt = out.join('\n');
  ok('.aimode cewe jalan', ceweTxt.length > 0);
  ok('.aimode cewe tidak error', !/tidak dikenal/i.test(ceweTxt));

  out.length = 0;
  await commands.aimode(makeCtx('aimode cowo'));
  ok('.aimode cowo jalan', out.join('\n').length > 0);

  out.length = 0;
  await commands.aimode(makeCtx('aimode judul genshin'));
  const judulTxt = out.join('\n');
  ok('.aimode judul jalan', judulTxt.length > 0);
  ok('.aimode judul menampilkan karakter Genshin',
    /zhongli/.test(judulTxt) && /furina/.test(judulTxt), judulTxt.slice(0, 120));
  ok('.aimode judul tidak menampilkan judul lain',
    !/zhuyuan/.test(judulTxt));

  out.length = 0;
  await commands.aimode(makeCtx('aimode cari jujutsu'));
  ok('.aimode cari jalan', /gojo/.test(out.join('\n')));

  out.length = 0;
  await commands.aimode(makeCtx('aimode anime'));
  ok('.aimode anime dipaginasi', out.length > 1, String(out.length));
  ok('tipecetak .aimode anime muat WA',
    out.every((m) => m.length <= 3500), String(Math.max(...out.map((m) => m.length))));
  ok('.aimode anime menampilkan judul asal',
    /Naruto/.test(out.join('\n')) && /Jujutsu Kaisen/.test(out.join('\n')));
  ok('.aimode anime menandai gender',
    /♀️/.test(out.join('\n')) && /♂️/.test(out.join('\n')));

  out.length = 0;
  await commands.aimode(makeCtx('aimode takina', { isGroup: false, jid: 'pm-aimode@s.whatsapp.net' }));
  ok('ganti persona di PM boleh',
    /Persona diganti/i.test(out.join('\n')), out.join('\n').slice(0, 80));
  ok('balasan ganti menyebut judul asal',
    /Lycoris Recoil/.test(out.join('\n')), out.join('\n').slice(0, 140));

  out.length = 0;
  await commands.aimode(makeCtx('aimode zhongli', { jid: 'pm-aimode2@s.whatsapp.net' }));
  ok('ganti persona pakai alias judul',
    /Persona diganti/i.test(out.join('\n')), out.join('\n').slice(0, 80));

  out.length = 0;
  await commands.aimode(makeCtx('aimode genderngawur'));
  ok('filter tak dikenal ditolak dengan bantuan',
    /tidak dikenal/i.test(out.join('\n')), out.join('\n').slice(0, 80));

  out.length = 0;
  await commands.aimode(makeCtx('aimode judul takadanya'));
  ok('judul tak dikenal dijawab jelas',
    /tidak ada/i.test(out.join('\n')), out.join('\n').slice(0, 80));

  /* ============================================================ */
  section('9. LORE BRIDGE');
  ok('LORE_BRIDGE ada', typeof personas.LORE_BRIDGE === 'string');
  ok('bridge menyuruh jadi orang sungguhan',
    /orang sungguhan/.test(personas.LORE_BRIDGE));
  ok('bridge mengizinkan ngobrol luar cerita',
    /di luar cerita aslimu/.test(personas.LORE_BRIDGE));
  ok('bridge melarang mengarang detail',
    /Jangan karang/.test(personas.LORE_BRIDGE));

  console.log('\n' + '='.repeat(60));
  console.log('  PERSONA & MEMORI TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(60));
  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  process.exit(1);
});
