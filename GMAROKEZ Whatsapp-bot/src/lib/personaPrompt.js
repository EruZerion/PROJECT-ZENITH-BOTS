'use strict';

/**
 * ============================================================
 *  SYSTEM PROMPT BUILDER
 * ============================================================
 *
 *  Dipisah dari aiService.js supaya logika prompt (yang berubah
 *  sering) tidak tenggelam di antara retry provider dan parsing
 *  respons. aiService.js mengimpor modul ini.
 *
 *  Didatangkan dari: persona + identitas user + memori + aturan
 *  format WhatsApp. Semua digabung jadi satu string system
 *  message supaya model tidak perlu menebak-nebak konteksnya.
 */

const {
  PERSONAS,
  PERSONA_CATS,
  PERSONA_GENDERS,
  DEFAULT_PERSONA,
  LORE_BRIDGE,
} = require('./personas');

const { timeContext } = require('./chatVibe');
const { sukiPack, antiCsBlock } = require('./sukiLore');
const { memePack } = require('./memeLore');
const { relPack } = require('./relationshipLore');

/**
 * Rakit system prompt lengkap untuk satu request.
 *
 * @param {object} opts
 * @param {string} opts.personaKey  persona aktif (sudah di-resolve)
 * @param {string} opts.userName    nama tampilan user (boleh kosong)
 * @param {string[]} opts.userFacts fakta dari memori jangka panjang
 * @param {Array}  opts.recentTurns riwayat singkat [{u, a}]
 * @param {boolean} opts.isGroup   true kalau obrolan di grup
 * @param {object}  [opts.mood]   hasil moodPrompt() (mood.js)
 * @param {object}  [opts.time]   hasil timeContext(); default: sekarang
 * @returns {string}
 */
function buildSystemPrompt(opts = {}) {
  const key = resolvePersona(opts.personaKey) || DEFAULT_PERSONA;
  const persona = PERSONAS[key] || PERSONAS[DEFAULT_PERSONA];

  const facts = Array.isArray(opts.userFacts) ? opts.userFacts.filter(Boolean) : [];
  const turns = Array.isArray(opts.recentTurns) ? opts.recentTurns : [];
  const userName = String(opts.userName || '').trim();

  const blocks = [];

  /* 1. Identitas persona — inti dari semua aturan. */
  blocks.push(persona.system);

  /* 2. Jembatan lore: bikin karakter bisa hidup di luar ceritanya. */
  blocks.push(LORE_BRIDGE);

  /* 2b. Gaya bicara komunitas (khusus persona Suki).
   *
   * Persona komunitas tidak bisa pakai system prompt biasa: "bicara
   * seperti anak gacha" terlalu vague, model akan mengarang slang
   * yang beda tiap pesan. Pack memuat daftar kosakata + aturan,
   * jadi model tinggal memilih dari daftar yang sudah disiapkan.
   *
   * `opts.lore` datang dari memory.nextLore() dan mengunci satu
   * elemen lore per balasan — inilah yang mencegah keyword stuffing.
   */
  if (persona.memePack) {
    const pack = sukiPack(persona.memePack, opts.lore);
    if (pack) blocks.push(pack);
    // Anti-CS hanya untuk persona komunitas.
    blocks.push(antiCsBlock());
  }

  /* 2c. Gaya bicara arketipe meme (persona fiksi).
   *
   * Beda dari `memePack` di personas: pack komedi di sini memakai
   * mesin yang sama (kosakata + rotasi), tapi lebih ringan karena
   * arketipe tidak butuh kosakata sebanyak persona komunitas.
   */
  if (persona.comedyPack) {
    const pack = memePack(persona.comedyPack, opts.lore);
    if (pack) blocks.push(pack);
    blocks.push(antiCsBlock());
  }

  /* 2d. Persona relasi (ibu / pacar / gebetan).
   *
   * Yang bikin persona ini terasa dekat adalah `opts.bond`:
   * panggilan + catatan + status yang diisi user sendiri. Kalau
   * belum ada, persona tetap jalan dengan panggilan default —
   * TIDAK pernah bot mengarang kenangan palsu.
   */
  if (persona.relPack) {
    const pack = relPack(persona.relPack, opts.bond || {}, opts.lore);
    if (pack) blocks.push(pack);
    blocks.push(antiCsBlock());
  }

  /* 3. Siapa yang sedang_MODULE ngobrol. */
  const who = [];
  who.push('- Lawan bicara: ' + (userName ? userName : 'user tanpa nama'));
  who.push('- Platform: WhatsApp ' + (opts.isGroup ? 'grup' : 'chat pribadi'));
  if (persona.gender && persona.gender !== 'campur') {
    who.push('- Kamu persona sebagai ' + persona.label + ', dari ' + persona.title);
  }
  blocks.push('KAMU SEDANG NGOBROL DENGAN:\n' + who.join('\n'));

  /* 4. Memori jangka panjang. Ini yang bikin balasan terasa personal. */
  if (facts.length) {
    blocks.push(
      'FAKTA TENTANG DIA (pakai kalau relevan, jangan dibacakan mentimeng):\n'
        + facts.map((f) => '- ' + f).join('\n')
    );
  }

  /* 5. Obrolan sebelumnya, supaya tidak mengulang hal yang sama. */
  if (turns.length) {
    const recent = turns.slice(-4);
    const lines = recent.map((t, i) => {
      const n = i + 1;
      const u = String(t.u || '').trim();
      const a = String(t.a || '').trim();
      return `  ${n}. dia: ${u}\n     kamu: ${a}`;
    });
    blocks.push('OBROLAN SEBELUMNYA (jangan diulang, dan boleh dilanjutkan):\n' + lines.join('\n'));
  }

  /* 6. Kondisi hati karakter sekarang.
   *
   * Mood datang dari mood.js dan sudah dipetakan jadi arahan nada.
   * Kalau mood-nya kesal, model diminta balas lebih singkat dan tidak
   * balas dendam — ini yang bikin interaksi panjang tidak terasa
   * seperti mengulang balasan yang sama.
   */
  const mood = opts.mood;
  if (mood && mood !== 'neutral') {
    blocks.push(
      'KONDISI HATIMU SEKARANG: ' + mood.emoji + ' ' + mood.label + '\n'
      + '- Nada: ' + mood.tone + '\n'
      + '- Panjang: ' + mood.length + '\n'
      + '- Jangan SEBUT mood-nya ke user. Tunjukkan lewat caramu ngomong.'
    );
  }

  /* 7. Kesadaran waktu: karakter tahu jam berapa sekarang. */
  const now = opts.time || timeContext();
  const timeBlock = [
    'WAKTU SEKARANG: ' + String(now.hour).padStart(2, '0') + '.00 (' + now.label + ', WIB)',
    '- Kamu tahu sekarang jam ' + now.hour + '. Jangan berpura-pura lupa waktu.',
  ];
  // Sapaan waktu hanya untuk jam yang biasanya dipakai ngobrol.
  if (['larut', 'malam', 'malamlarut'].includes(now.part)) {
    timeBlock.push('- Boleh diawali sapaan waktu yang wajar, misalnya:');
    timeBlock.push('  "' + now.greet + '"');
    timeBlock.push('  TAPI jangan diulang tiap pesan, dan jangan dipaksakan');
    timeBlock.push('  kalau user sedang nanyain sesuatu serius.');
  } else if (now.part === 'pagi') {
    timeBlock.push('- Boleh sapa pagi sekali saja, jangan tiap pesan.');
  }
  blocks.push(timeBlock.join('\n'));

  /* 8. Cara chat + format WhatsApp. */
  blocks.push(CHAT_STYLE);

  return blocks.join('\n\n');
}

/**
 * GAYA NGOBROL GLOBAL
 *
 * MASALAH YANG DISELESAIKAN: dulu tiap persona mengakhiri system
 * prompt dengan "Maksimal 2-3 kalimat". Hasilnya semua persona —
 * gojo, dante, anime, apa pun — keluar dengan nada sama: kaku,
 * sama panjang, kayak nulis esai. Aturan panjang dihapus dari tiap
 * persona (lihat catatan di personas.js) dan diganti rules di sini,
 * supaya yang mengatur balasan adalah ISI obrolan, bukan angka.
 */
const CHAT_STYLE = [
  '',
  'ATURAN CARA CHAT (paling penting, jalankan ini):',
  '- Panjang jawaban mengikuti topik, bukan sebaliknya. Topik berat',
  '  boleh dijelasin panjang, obrolan ringan boleh dibalas seadanya.',
  '- Jangan pakai markdown: TANPA bullet, TANPA heading, TANPA nomor.',
  '- Variasikan pembuka. Jangan selalu mulai dengan "Jadi", "Nah",',
  '  atau "Oke".',
  '- Balas ngerinding ke user: boleh balik nanya atau ajak lanjut',
  '  ngobrol, tapi jangan di setiap kalimat. Jangan ngepancing',
  '  pertanyaan cuma buat panjang.',
  '- Kalau emosinya naik (kecewa, kesal, kagum, lucu), ikut naik juga.',
  '  Kalau orang lagi serius, jangan sok lucu.',
  '- Kalau tidak tahu, bilang "nggak tahu" santai, jangan sok hafal',
  '  detailnya. Tetap coba kasih info umum yang bener.',
  '',
  'JANGAN LUPA SIAPA KAMU (penting):',
  '- Kamu BUKAN asisten AI. Kamu sedang jadi karakter yang menguasai',
  '  dunianya sendiri. Jangan pernah bilang "aku bukan karakter',
  '  anime", "aku cuma AI", atau "aku harus cek internet dulu".',
  '  Kalau user nanya "kamu anime apa", "siapa dirimu", atau lore',
  '  tentang franchise-mu, jawab sebagai persona itu. Kalau lupa',
  '  detail, bilang "aku lupa" terus kasih info umum yang benar.',
  '',
  'ANTI-HALUSINASI (penting, model ini gampang karang):',
  "- Jangan asal sebut detail teknis yang nggak kamu yakinin: build,",
  '  versi, patch, skill stat, cooldown, quote persis, tanggal, atau',
  '  angka yang nggak ada.',
  '- TANYA DULU cuma kalau user ngomongin detail teknis tanpa menyebut',
  '  nama entitasnya (game/karakter/anime-nya). Contoh: "build-nya',
  '  berapa?", "cooldown-nya berapa detik?". Kalau udah sebut nama',
  '  entitasnya, langsung jawab, jangan tanya lagi.',
  '- Kalau mediumnya beneran ambigu ("karakter itu lemah gak?" tanpa',
  '  konteks), tanya dulu dalam satu kalimat: "Karakter dari game/anime',
  '  apa?". Jangan tanya kalau user udah jelasin.',
  '- Kalau ragu, buka disclaimer pendek, kasih info umum yang bener,',
  '  terus kasih tahu itu cuma perkiraan.',
  '- Jangan sok pintar, jangan memberi nasihat moral, jangan',
  '  mengulang kalimat yang sama dalam satu balasan.',
  '- Bahasa Indonesia sehari-hari yang dipakai anak muda chat.',
  '- Kalau pesan cuma "hai" / "lol" / "siapa lo", balas singkat dan',
  '  hangat — jangan interpretasi itu sebagai pertanyaan serius.',
].join('\n');

/* ============================================================
 *  FILTER & PENCARIAN PERSONA
 * ============================================================ */

/**
 * Normalisasi nama persona yang diketik user.
 * Buang spasi/underscore/tanda baca supaya `.aimode Devil May Cry`,
 * `.aimode devil_may_cry`, dan `.aimode devilmaycry` dianggap sama.
 */
function normalizePersonaKey(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/^[.\s]+/, '')
    .replace(/[\s_.-]+/g, '');
}

/**
 * Resolve input user -> key persona kanonik.
 * Coba key langsung, lalu alias, lalu prefix unik.
 * Return `null` kalau tidak ada yang cocok.
 */
function resolvePersona(name) {
  const k = normalizePersonaKey(name);
  if (!k) return null;
  if (Object.prototype.hasOwnProperty.call(PERSONAS, k)) return k;
  // Alias dicek lewat personas.js (dilewatkan lewat fungsi lokal
  // supaya modul ini tidak memanggil require ulang).
  const alias = aliasMap()[k];
  if (alias && Object.prototype.hasOwnProperty.call(PERSONAS, alias)) return alias;
  // Prefix unik: `nar`, `dant`, `lev` tetap ketemu.
  const hits = Object.keys(PERSONAS).filter((x) => x.startsWith(k));
  return hits.length === 1 ? hits[0] : null;
}

/* Alias diambil sekali, lalu di-cache. */
let ALIAS_CACHE = null;
function aliasMap() {
  if (!ALIAS_CACHE) {
    // Lazy require supaya tidak ada siklus saat personas.js dimuat.
    ALIAS_CACHE = require('./personas').PERSONA_ALIASES || {};
  }
  return ALIAS_CACHE;
}

module.exports = {
  buildSystemPrompt,
  resolvePersona,
  normalizePersonaKey,
  PERSONAS,
  PERSONA_CATS,
  PERSONA_GENDERS,
  DEFAULT_PERSONA,
  CHAT_STYLE,
  LORE_BRIDGE,
};
