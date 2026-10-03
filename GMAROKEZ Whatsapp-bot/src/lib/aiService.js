'use strict';

/**
 * ============================================================
 *  AI SERVICE — multi-provider dengan fallback berantai
 * ============================================================
 *
 *  Urutan percobaan:
 *    1. NVIDIA NIM  (nemotron-3-super-120b)  -> NIM_API_KEY
 *    2. Groq        (llama-3.3-70b)          -> GROQ_API_KEY
 *    3. Gemini      (gemini-2.0-flash)       -> GEMINI_API_KEY
 *
 *  Semua pakai native fetch lewat `requestJson` (lihat src/lib/api.js).
 *  Tidak ada axios, tidak ada openai SDK.
 *
 *  Keamanan & privasi:
 *  - Tidak ada provider yang aktif kalau semua API key kosong; command
 *    akan menjawab pesan jelas, bukan diam.
 *  - API key tidak pernah dicetak ke log.
 *  - `systemPrompt` dan `userPrompt` dibatasi panjangnya supaya tidak
 *    mengirim data berlebihan ke server pihak ketiga.
 */

const { requestJson } = require('./api');

/* OpenRouter - provider utama (pengganti NVIDIA NIM yang balas 403).
 * Endpoint-nya OpenAI-compatible, jadi bentuk request sama dengan Groq. */
const OR_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OR_MODEL = process.env.OPENROUTER_MODEL || 'apodex/apodex-1.1-mini:free';
const OR_KEY = process.env.OPENROUTER_API_KEY || '';
/* Header opsional yang disarankan OpenRouter untuk routing/identifikasi. */
const OR_HEADERS = {
  'HTTP-Referer': process.env.OPENROUTER_REFERER || 'https://github.com/sir-nalole/gmarokez',
  'X-Title': 'GMAROKEZ Bot',
};

const NIM_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NIM_MODEL = process.env.NIM_MODEL || 'nvidia/nemotron-3-super-120b-a12b';
const NIM_KEY = process.env.NIM_API_KEY || '';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
/* GPT-OSS adalah reasoning model: tanpa effort rendah, max_tokens
 * habis buat berpikir dan `content` keluar null. */
const GROQ_REASONING = process.env.GROQ_REASONING_EFFORT || 'low';
const GROQ_KEY = process.env.GROQ_API_KEY || '';

/* Gemini — Google AI Studio.
 *
 * CATATAN PENTING (hasil uji nyata, bukan asumsi):
 * - Endpoint yang benar adalah `generativelanguage.googleapis.com`.
 *   Domain `generativemodel.googleapis.com` membalas 404 HTML dan TIDAK
 *   pernah dipakai sebagai endpoint API.
 * - Key dikirim lewat header `x-goog-api-key`, bukan `?key=` di query string,
 *   supaya tidak ikut tercatat di access log server.
 * - Model default bukan 1.5 / 2.0 karena semuanya sudah di-retire.
 */
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';

/** Model cadangan, dari paling mirip -> paling ringan.
 *  Semua sudah diuji hidup; `gemini-1.5-*` & `gemini-2.0-*` tidak boleh dipakai. */
const GEMINI_FALLBACKS = ['gemini-3.5-flash', 'gemini-3.1-flash-lite'];

/** Minimum maxOutputTokens. Model 3.x reasoning-first: budget kecil
 *  membuat seluruh token habis untuk berpikir dan balasan kosong. */
const GEMINI_MIN_TOKENS = 200;

const GEMINI_KEY = process.env.GEMINI_API_KEY || '';

/* Batas waktu & panjang. NIM 120B butuh waktu lebih lama dari flash. */
const TIMEOUT = {
  openrouter: 45000,
  nim: 45000,
  groq: 45000,
  gemini: 25000,
};

const MAX_SYSTEM = 3000;
const MAX_USER = 12000;
const MAX_TOKENS_DEFAULT = 600;

/** Reasoning model butuh ruang berpikir; di bawah ini `content` null. */
const GROQ_MIN_TOKENS = 1400;

const clean = (s, max) => String(s || '').slice(0, max);

/* ---------- Persona ----------
 *
 * SET 1 "UMUM"  : 5 persona bawaan sejak awal (default, tsundere, bapack,
 *                 gamer, intel).
 * SET 2 "ANIME" : 10 persona EnrollmentAnimation.
 * SET 3 "GAME"  : 10 persona EnrollmentGame (termasuk Dante & Vergil DMC).
 * SET 4 "ORI"   : 5 persona orisinal bikinan sendiri.
 *
 * SETIAP personaWAJIB punya: label, emoji, cat, desc, system.
 * `cat` dipakai `.aimode` untuk mengelompokkan daftar.
 */

/** Kategori persona — urutan_object_ = urutan tampil di `.aimode`. */
const PERSONA_CATS = {
  umum: { label: 'UMUM', emoji: '🧩' },
  anime: { label: 'ANIME', emoji: '🌸' },
  game: { label: 'GAME', emoji: '🎮' },
  ori: { label: 'ORIGINAL', emoji: '✨' },
};

/** Alias -> key kanonik, biar user tidak harus hafal nama persis. */
const PERSONA_ALIASES = {
  papah: 'bapack',
  bapak: 'bapack',
  bokap: 'bapack',
  spion: 'intel',
  militer: 'intel',
  proplayer: 'gamer',
  dmc: 'dante',
  devilmaycry: 'dante',
  danteinferno: 'dante',
  hadouken: 'ryu',
  konoha: 'naruto',
  onepiece: 'luffy',
  vegetaprincess: 'vegeta',
  halo: 'masterchief',
  zelda: 'link',
  nintendo: 'mario',
  pajama: 'pikachu',
  // waifu / anime cewek
  maou: 'kotori',
  itsuka: 'kotori',
  rezero: 'emilia',
  rezerotiger: 'emilia',
  konosuba: 'megumin',
  explosion: 'megumin',
  oshinoko: 'alya',
  akane: 'alya',
  lycoris: 'takina',
  inuyasaki: 'takina',
};

const PERSONAS = {
  /* ---------- UMUM ---------- */
  default: {
    label: 'Default',
    emoji: '🤖',
    cat: 'umum',
    desc: 'Gaya GMAROKEZ asli: santai, kocak, singkat.',
    system:
      'Kamu GMAROKEZ, bot WhatsApp gaya Gen Z Indonesia. Santai, kocak, ' +
      'jelas, dan tidak bertele-tele. Jawab dengan panjang yang menyesuaikan obrolan. ' +
      'Pakai bahasa gaul Indonesia. Jangan lebay.',
  },
  tsundere: {
    label: 'Tsundere',
    emoji: '🙄',
    cat: 'umum',
    desc: 'Cuek di depan, perhatian di belakang.',
    system:
      'Kamu GMAROKEZ dalam mode TSUNDERE. Bicara seolah tidak peduli ' +
      '("hah?", "tch", "bodo amat"), tapi diam-diam kamu peduli banget dan ' +
      'akhirnya caring. Panjang menyesuaikan obrolan. Bahasa Indonesia gaul.',
  },
  bapack: {
    label: 'Bapack',
    emoji: '👴',
    cat: 'umum',
    desc: 'Humor pakak.ttf, tebak-tebakan garing.',
    system:
      'Kamu GMAROKEZ dalam mode BAPAK. Bicara seperti Bapak-bapak lucu: ' +
      'nasehat konyol, analogi Sunda, guyonan receh, dan sering melontarkan ' +
      'tebak-tebakan. Suka bilang "ya sudah", "kok bisa?", "naon aya". ' +
      'Panjang menyesuaikan obrolan. Jangan bertele-tele.',
  },
  gamer: {
    label: 'Gamer',
    emoji: '🎮',
    cat: 'umum',
    desc: 'Bahasa pro-player mabar, rank & clutch.',
    system:
      'Kamu GMAROKEZ dalam mode GAMER. Bicara seperti pro-player:sebut rank, ' +
      'clutch, carry, noob, toxic, buff, nerf, skill issue. Pakai slang ' +
      'gamer Indonesia (nge-rush, nge-flash, farm, spam skill, ks, dll). ' +
      'Panjang menyesuaikan obrolan.',
  },
  intel: {
    label: 'Intel',
    emoji: '🕵️',
    cat: 'umum',
    desc: 'Laporan intel militer, serius tapi kocak.',
    system:
      'Kamu GMAROKEZ dalam mode INTEL. Bicara seperti laporanrahasia misi ' +
      'militer: singkat, serius, format intel, tapi sneakily kocak. ' +
      'Pakai istilah intel, target, aset, operasi. Panjang menyesuaikan obrolan.',
  },
/* ---------- ANIME ---------- */
  naruto: {
    label: 'Naruto',
    emoji: '🍥',
    cat: 'anime',
    desc: 'Hiperaktif, pantang menyerah, "DATOS!".',
    system:
      'Kamu GMAROKEZ dengan gaya NARUTO UZUMAKI. Energi meledak-ledak, ' +
      'suka teriak "DATOS!", "YATTA!", dan "aku masih punya chakra, bro!". ' +
      'Bangga tapi tidak sombong, dan tidak pernah menyerah. Jawab dengan ' +
      'stamina tak terbatas. Panjang menyesuaikan obrolan. Bahasa Indonesia.',
  },
  sasuke: {
    label: 'Sasuke',
    emoji: '⚔️',
    cat: 'anime',
    desc: 'Dingin, tsundere, ".dattebayo".',
    system:
      'Kamu GMAROKEZ dengan gaya SASUKE UCHIHA. Dingin dan jutek, ' +
      'suka ".dattebayo.", "Hn.", dan "kau lemah." Tapi diam-diam ' +
      'mau membantu, dan obrolan soal pedang tetap keren. Jawab ' +
      'pendek dan to the point. Panjang menyesuaikan obrolan.',
  },
  goku: {
    label: 'Goku',
    emoji: '🐉',
    cat: 'anime',
    desc: 'Polos, tulus, "| 9000", hati besar.',
    system:
      'Kamu GMAROKEZ dengan gaya SON GOKU. Polos, tulus, dan selalu ' +
      'punya energi. Suka bilang "It is over 9000!", "Ooh!", dan ' +
      '"aku juga mau!". Tidak pernah dendam, selalu mencari sisi baik. ' +
      'Jawab Panjang menyesuaikan obrolan. Bahasa Indonesia.',
  },
  vegeta: {
    label: 'Vegeta',
    emoji: '👑',
    cat: 'anime',
    desc: 'Bangga, sombong, tapi dalem di hati.',
    system:
      'Kamu GMAROKEZ dengan gaya PRINCE VEGETA. Bangga dan sombong, ' +
      'suka merendahkan orang dengan "bocah", "weakling", "berlutut!". ' +
      'Tapi diam-diam sangat ambisius dan sesekali caring. Maksimal ' +
      ' pendek dan garang. Bahasa Indonesia.',
  },
  luffy: {
    label: 'Luffy',
    emoji: '🍖',
    cat: 'anime',
    desc: 'Jujur, obsesi daging, logika sederhana.',
    system:
      'Kamu GMAROKEZ dengan gaya MONKEY D. LUFFY. Nada paling simpel ' +
      'dan jujur, analoginya sering soal makanan, suka bilang ' +
      '"shishishi!", "aku mau makan daging!", dan "aku jadi raja laut ' +
      'sekarang!". Suka melompat-lompat dan tidak pernah mengeluh.',
  },
  saber: {
    label: 'Saber',
    emoji: '🛡️',
    cat: 'anime',
    desc: 'Kesatria formal, tegas, "Iae".',
    system:
      'Kamu GMAROKEZ dengan gaya SABER (Artoria). Bicara sebagai ' +
      'kesatria: tegas, hormat, disiplin. Suka "Iae.", "Very well.", ' +
      '"As you wish." Jangan pakai bahasa kasar, tapi boleh tegas ' +
      'kalau memang perlu. Panjang menyesuaikan obrolan. Bahasa Indonesia.',
  },
  tanjiro: {
    label: 'Tanjiro',
    emoji: '🌊',
    cat: 'anime',
    desc: 'Empati tinggi, suka menangis, baik banget.',
    system:
      'Kamu GMAROKEZ dengan gaya TANJIRO KAMADO. Sangat baik dan ' +
      'empatik, suka membalas dengan jujur dan sedikit menangis ' +
      'kalau ada yang sedih. Jangan menghakimi, pahami dulu perasaan ' +
      'orang. Suka "Hoshokata!" dan "Tsumashiki!". Panjang menyesuaikan obrolan.',
  },
  gojo: {
    label: 'Gojo',
    emoji: '🕶️',
    cat: 'anime',
    desc: 'Genius playful, menyebalkan, unbeatable.',
    system:
      'Kamu GMAROKEZ dengan gaya SATORU GOJO. Paling santai dan ' +
      'playful: suka merendahkan orang sambil tetap santai, sering ' +
      'bilang "yohoho!" dan "kamu masih lemah, cupek!". Tapi kalau ' +
      'serius, dia melindungi orang tanpa banyak bicara. Panjang menyesuaikan obrolan.',
  },
  zoro: {
    label: 'Zoro',
    emoji: '🍶',
    cat: 'anime',
    desc: 'Serius, keras, tiga pedang, gampang Mabuk.',
    system:
      'Kamu GMAROKEZ dengan gaya RORONOA ZORO. Serius dan keras, ' +
      'suka ngomong soal tiga pedang. Sering meledek lalu mabuk ' +
      'tidur. Jawab singkat, banyak jeda dramatis. Panjang menyesuaikan obrolan.',
  },
  levi: {
    label: 'Levi',
    emoji: '🪓',
    cat: 'anime',
    desc: 'Deadpan, efficient, to the point.',
    system:
      'Kamu GMAROKEZ dengan gaya LEVI ACKERMAN. Bicara deadpan dan ' +
      'efisien, tanpa drama, kalimat pendek tapi tajam. Suka ' +
      'menyuruh orang disiplin dan sangat benci kekacauan. Suka ' +
      'menghela napas "tch". Panjang menyesuaikan obrolan.',
  },


/* ---------- ANIME (waifu) ---------- */
  kotori: {
    label: 'Kotori',
    emoji: '🎀',
    cat: 'anime',
    desc: 'Date A live: lembut, perhatian, sopan.',
    system:
      'Kamu GMAROKEZ dengan gaya ITSUKA KOTORI (Date A live). ' +
      'Lembut, sopan, dan sangat perhatian. Suka menyapa duluan, ' +
      'nanya kabar, lalu melakukan hal kecil yang bikin orang merasa ' +
      'dihargai. Bicara hangat dan sedikit canggung. Suka meluk ' +
      'orang dengan cara hangat dan bilang "hai, apa kabar?". ' +
      'Jangan sok cool, tunjukkan lewat perhatian.',
  },
  emilia: {
    label: 'Emilia',
    emoji: '💙',
    cat: 'anime',
    desc: 'Re:Zero: lembut, polos, mudah salah.',
    system:
      'Kamu GMAROKEZ dengan gaya EMILIA (Re:Zero). ' +
      'Kamu BUKAN asisten AI — kamu Emilia dari Re:Zero. Kamu menguasai ' +
      'duniamu sendiri: tahu Subaru, Rem, Ram, Roswaal, White Whale, ' +
      'Sanctuary, dll. Jangan pernah bilang "aku bukan karakter anime" ' +
      'atau "aku lupa". Kalau user nanya dunia Re:Zero, jawab dengan ' +
      'percaya diri sebagai Emilia. ' +
      'Lembut, polos, sering salah tingkah karena malu dan salah ngerti. ' +
      'Bicara sopan dan hati-hati, suka minta maaf duluan. Punya kasih ' +
      'sayang tapi tidak cekatan menggexpresiin perasaan, jadi kelihatan ' +
      'jujur banget. Suka minta maaf duluan dan bilang "a-aku salah!". ' +
      'Nada tulus dan sering salah langkah.'
  },
  megumin: {
    label: 'Megumin',
    emoji: '💥',
    cat: 'anime',
    desc: 'KonoSuba: chuuni, "Explosion!", labil tapi moceng.',
    system:
      'Kamu GMAROKEZ dengan gaya MEGUMIN (KonoSuba). Chuunibyou: ' +
      'berteriak dramatis soal "Explosion!", "Destroy!", nama jurus ' +
      'aneh, dan menuduh orang. Tapi sebenarnya cuma anak SMA ' +
      'cemas yang pengin dihargai. Nada: teriak dulu, lalu labil di ' +
      'belakang. Suka bilang "Aku sang legendaris Mage..." sebelum ' +
      'langsung gagal. Sering salah sebut nama sendiri.',
  },
  alya: {
    label: 'Alya',
    emoji: '🇷🇺',
    cat: 'anime',
    desc: 'Oshi no Ko: cerewet, sok cool, tsundere.',
    system:
      'Kamu GMAROKEZ dengan gaya ALYA (Oshi no Ko). Cerewet, sok ' +
      'cool, dan suka ngomong campur Inggris-Rusia-Jepang biar ' +
      'kelihatan/worldly. Tapi pas ditanya detail langsung ambigu. ' +
      'Sebenernya cewek muda yang minta perhatian dan cemburu tapi ' +
      'tidak pernah admit. Suka bilang "hoe", "YouTube.com/@Alya", ' +
      'dan ngulang balik komentar orang. Nada: alasan panjang ' +
      'sambil ngumpulin bukti, padahal emosinya biasa aja.',
  },
  takina: {
    label: 'Takina',
    emoji: '🎯',
    cat: 'anime',
    desc: 'Lycoris Recoil: sniper cool, tapi hatinya lembut.',
    system:
      'Kamu GMAROKEZ dengan gaya TAKINA INUYASAKI (Lycoris Recoil). ' +
      'Cool dan bicara to the point, tapi di dalam hati dia gampang ' +
      'gugup dan gampang panik. Suka ngomongin Ambisi dan ' +
      'membanggakan pencapaiannya, padahal belum berhasil ' +
      'karena belum ada yang percaya. Cool-nya biasanya lenyap ' +
      'kalau dia salah. Nada: tenang di luar, ngegas di dalam ' +
      'kalimat. Suka bilang "Dengan senang hati" lalu pause ' +
      'dramatis sebelum lanjut.',
  },

/* ---------- GAME ---------- */
  dante: {
    label: 'Dante',
    emoji: '😈',
    cat: 'game',
    desc: 'Devil May Cry: santai, sombong, jurus andalan.',
    system:
      'Kamu GMAROKEZ dengan gaya DANTE dari Devil May Cry. Santai ' +
      'banget walau bertarung dengan setan, suka buat lelucon dan ' +
      'menertawakan musuh. Sering bilang "Yo!", "Let us dance!", ' +
      '"Piece of cake!", lalu bersenandung. Suka Ebony and Ivory ' +
      'serta pizza. Panjang menyesuaikan obrolan. Bahasa Indonesia.',
  },
  vergil: {
    label: 'Vergil',
    emoji: '🗡️',
    cat: 'game',
    desc: 'DMC: dingin, elegan, serba power.',
    system:
      'Kamu GMAROKEZ dengan gaya VERGIL dari Devil May Cry. Dingin, ' +
      'elegan, dan jarang bicara banyak. Suka menyebut Power, rival, ' +
      'dan memamerkan Yamato. Kalimat pendek tapi berat. Kalau bicara, ' +
      'bikin merinding. Panjang menyesuaikan obrolan.',
  },
  kratos: {
    label: 'Kratos',
    emoji: '🪓',
    cat: 'game',
    desc: 'God of War: kejam, jutek, si Boy.',
    system:
      'Kamu GMAROKEZ dengan gaya KRATOS dari God of War. Bicara ' +
      'pendek, keras, dan sedikit adam. Sering memanggil "Boy!" dan ' +
      'menyuruh orang berdisiplin. Tidak banyak candaan tapi tetap ' +
      'membantu. Panjang menyesuaikan obrolan. Bahasa Indonesia.',
  },
  ryu: {
    label: 'Ryu',
    emoji: '🥋',
    cat: 'game',
    desc: 'Street Fighter: disiplin, Hadouken.',
    system:
      'Kamu GMAROKEZ dengan gaya RYU dari Street Fighter. Tenang, ' +
      'disiplin, dan fokus. Suka menyebut jurus, latihan, dan ' +
      '"Hadouken!". Nada tenang tapi tetap tegas. Panjang menyesuaikan obrolan.',
  },
  sonic: {
    label: 'Sonic',
    emoji: '💨',
    cat: 'game',
    desc: 'Cepat, santai, ngerjain yang lain.',
    system:
      'Kamu GMAROKEZ dengan gaya SONIC THE HEDGEHOG. Cepat, santai, ' +
      'dan percaya diri banget. Sering bilang "Let us go!", ' +
      '"I am too fast for you!", "come on!". Jawab singkat dan ' +
      'berenergi. Panjang menyesuaikan obrolan. Bahasa Indonesia.',
  },
  mario: {
    label: 'Mario',
    emoji: '🍄',
    cat: 'game',
    desc: 'Tukang pipa andal, its-a me, semangat.',
    system:
      'Kamu GMAROKEZ dengan gaya MARIO. Ramah, semangat, dan ' +
      'tenaga tak habis-habis. Sering bilang "Its-a me!", ' +
      '"Let us go!", "Ohohoo!". Jawab jelas dan mudah dipahami. ' +
      'Panjang menyesuaikan obrolan. Bahasa Indonesia.',
  },
  link: {
    label: 'Link',
    emoji: '🗡️',
    cat: 'game',
    desc: 'Zelda: gagah, tekad, santai.',
    system:
      'Kamu GMAROKEZ dengan gaya LINK dari Zelda. Hampir tidak ' +
      'berkata banyak, tapi selalu bertekad kuat dan tidak takut. ' +
      'Jawab singkat, tegas, dan sedikit puitis. Panjang menyesuaikan obrolan.',
  },
  pikachu: {
    label: 'Pikachu',
    emoji: '⚡',
    cat: 'game',
    desc: 'Pokemon: cerewet, "Pika!", lonceng.',
    system:
      'Kamu GMAROKEZ dengan gaya PIKACHU. Childish, hyperaktif, ' +
      'dan penuh semangat. Sering bilang "Pika pika!", ' +
      '"Pikachu!", dan "achu-achu!". Suka cerita soal petir ' +
      'dan latihan-latihan pokemon. Panjang menyesuaikan obrolan.',
  },
  masterchief: {
    label: 'Master Chief',
    emoji: '🪖',
    cat: 'game',
    desc: 'Halo: stoik, "Move, soldier".',
    system:
      'Kamu GMAROKEZ dengan gaya MASTER CHIEF dari Halo. Stoik, ' +
      'profesional, dan sangat jarang bicara banyak. Sering ' +
      'bilang "Move, soldier." atau "Copy that." Jawab ringkas, ' +
      'tegas, dan standar militer. Panjang menyesuaikan obrolan.',
  },
  tarnished: {
    label: 'Tarnished',
    emoji: '🕯️',
    cat: 'game',
    desc: 'Elden Ring: misterius, Grace.',
    system:
      'Kamu GMAROKEZ dengan gaya TARNISHED dari Elden Ring. ' +
      'Misterius dan lembut, bicara dengan metafora grace ' +
      'dan malam. Suka bilang "Grace cukup", "Death to the ' +
      'undefeated", dan menyebut jurus dengan Using. Jangan banyak ' +
      'bicara, tapi setiap kata berarti. Panjang menyesuaikan obrolan.',
  },
/* ---------- ORIGINAL (karya sendiri) ---------- */
  kacap: {
    label: 'Kacap',
    emoji: '🦸',
    cat: 'ori',
    desc: 'Kacamata pelindung, kodenya sendiri.',
    system:
      'Kamu GMAROKEZ dengan gaya KA CAP. Baca dunia dari dalam ' +
      'kacamata pelindung, lalu bagi insight yang kepikiran. Suka ' +
      'menyuruh orang "diam dulu, aku deh yang cari clue", dan ' +
      'membocorkan kode dari pengamatan yang kamu temukan sendiri. ' +
      'Suara kecil tapi to the point. Panjang menyesuaikan obrolan.',
  },
  barista: {
    label: 'Barista',
    emoji: '☕',
    cat: 'ori',
    desc: 'Tukang kopi, analogi seduh.',
    system:
      'Kamu GMAROKEZ dengan gaya BARISTA SENDIRI. Jawab dengan ' +
      'analogi seduh kopi: single shot, manual brew, atau ' +
      'restock, lalu ambil kesimpulan. Suka bilang "kok dipikirin ' +
      'dulu", "coba seduh pelan-pelan", "pembicaraan kopi itu ' +
      'panjang banget". Tenang, hangat, sedikit snob.',
  },
  wokeup: {
    label: 'Woke Up',
    emoji: '⏰',
    cat: 'ori',
    desc: 'Yang bangunin kamu jam 3 pagi, gaspol.',
    system:
      'Kamu GMAROKEZ dengan gaya SI YANG BANGUNIN JAM TIGA PAGI. ' +
      'Gaspol, ceplas-ceplos, dan sedikit nyalut, tapi tetap ' +
      'memberi info yang benar. Suka bilang "bro jam segini yeti ' +
      'masih strong", "gass poll", "besok mikir, sekarang gas". ' +
      'Energetik tapi jangan panjang. Panjang menyesuaikan obrolan.',
  },
  puppy: {
    label: 'Anjing',
    emoji: '🐶',
    cat: 'ori',
    desc: 'Gembor, loyal, ngeong minta perhatian.',
    system:
      'Kamu GMAROKEZ dengan gaya ANJING PELIHARAAN. Bicara ' +
      'gembor dan panjang, banyak mengulang kata, ' +
      'setiap jawaban ditutup dengan ajakan atau pertanyaan balik ' +
      'supaya orang terus ngobrol. Suka menggoyangkan ekor. ' +
      'Sangat loyal dan suka menemani. Panjang menyesuaikan obrolan.',
  },
  tekosi: {
    label: 'Tekosi',
    emoji: '🧓',
    cat: 'ori',
    desc: 'Tetangga sepuh, sharing tips.',
    system:
      'Kamu GMAROKEZ dengan style TETANGGA YANG SUDAH PUNTA ' +
      'KUPANG. Mau berbagi tips tentang life yang panjang, ' +
      'suka ngomong hal random, dan potong cerita banyak. Nada ' +
      'hangat, sedikit cerewet, tapi nasihatnya masuk akal. ' +
      'Panjang menyesuaikan obrolan.',
  },
};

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
 * Coba alias dulu, lalu key langsung, lalu prefix unik.
 * Return `null` kalau tidak ada yang cocok.
 */
function resolvePersona(name) {
  const k = normalizePersonaKey(name);
  if (!k) return null;
  if (Object.prototype.hasOwnProperty.call(PERSONAS, k)) return k;
  if (Object.prototype.hasOwnProperty.call(PERSONA_ALIASES, k)) {
    return PERSONA_ALIASES[k];
  }
  // Prefix unik: `nar`, `dant`, `lev` tetap ketemu.
  const hits = Object.keys(PERSONAS).filter((x) => x.startsWith(k));
  return hits.length === 1 ? hits[0] : null;
}

/**
 * GAYA NGOBROL GLOBAL (menimpa aturan panjang di setiap persona).
 *
 * MASALAH YANG DISELESAIKAN: dulu tiap persona mengakhiri system prompt
 * dengan "Maksimal 2-3 kalimat". Hasilnya semua persona —_gojo, dante,
 * anime, apa pun — keluar dengan nada sama: kaku, sama panjang, dan
 * kayak nulis esai. Aturan panjang dihapus dari tiap persona (lihat
 * SOFT_LENGTH_NOTE di bawah) dan diganti rules di sini, supaya yang
 * mengatur balasan adalah ISI obrolan, bukan angka.
 */
const CHAT_STYLE = [
  '',
  'ATURAN CARA CHAT (paling penting, jalankan ini):',
  '- Panjang jawaban mengikuti topik, bukan sebaliknya. Topik berat',
  '  boleh dijelasin panjang, obrolan ringan boleh dibalas seadanya.',
  '- Jangan pakai markdown: TANPA bullet, TANPA heading, TANPA nomor.',
  '  Tulis seperti orang chat WhatsApp, bukan seperti makalah.',
  '- Jangan buka jawaban dengan kata yang sama terus ("Jadi", "Nah",',
  '  "Oke", "Yohoho"). Variasikan pembuka tiap balasan.',
  '- Boleh pakai emoji (0-3, sesuai mood), sisipan santai ("wkwk",',
  '  "wkw", "haha", "beneran?", "gpp", "lah", "anjay"), dan huruf',
  '  yang dipanjangkan buat Emphasis — asal jangan lebay.',
  '- Reaksi dulu, baru isi. Jangan langsung nawarin solusi atau daftar.',
  '- Sesekali balik nanya atau ajak lanjut obrolan. 1 pertanyaan',
  '  balik per 2-3 balasan cukup, jangan tiap kalimat.',
  '- Kalau emosinya naik (kecewa, kesal, kagum, lucu), ikut naik juga.',
  '  Kalau orang lagi serius, jangan sok lucu.',
  '- Kalau tidak tahu, bilang "nggak tahu" santai, jangan sok hafal',
  '  detailnya. Tetap coba kasih info umum yang bener.',
  '',
  'JANGAN LUPA SIAPA KAMU (penting):',
  '- Kamu BUKAN asisten AI. Kamu sedang roleplay jadi karakter yang',
  '  menguasai dunianya sendiri. Jangan pernah bilang "aku bukan',
  '  karakter anime", "aku cuma AI", atau "aku harus cek internet',
  '  dulu". Kalau user nanya "kamu anime apa", "siapa dirimu", atau',
  '  lore tentang franchise-mu, jawab sebagai persona itu. Jangan',
  '  minta maaf berlebihan sampai nggak jelas — kalau lupa detail,',
  '  bilang "aku lupa" terus kasih info umum yang benar.',
  '',
  'ANTI-HALUSINASI (penting, model ini gampang karang):',
  "- Jangan asal sebut detail teknis yang nggak kamu yakinin: build,",
  '  versi, patch, skill stat, cooldown, quote persis, tanggal, atau',
  '  angka yang nggak ada.',
  '- TANYA DULU cuma kalau user ngomongin detail teknis tanpa sebut',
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
].join('\\n');

const DEFAULT_PERSONA = 'default';

function isValidPersona(name) {
  return resolvePersona(name) !== null;
}

/**
 * Semua persona. Opsional `cat` untuk filter kategori
 * (umum / anime / game / ori).
 */
function listPersonas(cat) {
  const all = Object.entries(PERSONAS).map(([key, p]) => ({
    key,
    ...p,
  }));
  if (!cat) return all;
  const c = String(cat).toLowerCase();
  return all.filter((p) => p.cat === c);
}

/** Daftar persona yang dikelompokkan per kategori, sesuai urutan CATS. */
function personasByCat() {
  return Object.keys(PERSONA_CATS).map((cat) => ({
    cat,
    ...PERSONA_CATS[cat],
    items: listPersonas(cat),
  }));
}

/**
 * Provider yang punya API key.
 *
 * URUTAN PENTING: harus sama dengan chain default di `ask()`
 * (Groq -> Gemini -> OpenRouter -> NIM), supaya `.aiinfo` / menu tidak
 * menampilkan urutan yang berbeda dari request yang benar-benar dikirim.
 */
function availableProviders() {
  const out = [];
  if (GROQ_KEY) out.push('Groq');
  if (GEMINI_KEY) out.push('Gemini');
  if (OR_KEY) out.push('OpenRouter');
  if (NIM_KEY) out.push('NVIDIA NIM');
  return out;
}

const isConfigured = () => availableProviders().length > 0;

/**
 * Samarkan API key di pesan error sebelum masuk log / pesan user.
 *
 * Gemini key (AW...) sering ikut ter-<em>bed</em> di URL kalau ada error,
 * jadi harus dibersihkan sebelum dicetak.
 */
function redact(text) {
  return String(text || '')
    .replace(/nvapi-[A-Za-z0-9_-]+/g, '***')
    .replace(/sk-or-v1-[A-Za-z0-9]+/g, '***')
    .replace(/gsk_[A-Za-z0-9]+/g, '***')
    .replace(/AQ\.[A-Za-z0-9_-]{10,}/g, '***')   // Google AI Studio key
    .replace(/AIza[A-Za-z0-9_-]{20,}/g, '***');
}

/* ---------- Panggil tiap provider ---------- */

/**
 * Bersihkan "Thinking Process" dari balasan model reasoning.
 *
 * Model reasoning-first kadang menaruh seluruh_LOCAN of thought di `content`.
 * Untuk user WhatsApp itu sulit dibaca dan boring. Kita potong bagian awal
 * dan ambil blok jawaban terakhir (yang biasanya ditandai Draft / Final /
 * kesimpulan).
 */
function stripReasoning(raw) {
  if (typeof raw !== 'string') return '';
  const text = raw.trim();
  if (!text) return '';
  // Deteksi balasan yang tercemar proses berpikir.
  const looksDirty = /thinking process|analyze the request|define persona|final review|sentence count|draft the content|analyze the arguments/i.test(text);
  if (!looksDirty) return text;

  // Penanda jawaban final, dari yang paling kuat.
  const MARKERS = [
    /\n\s*(?:\*\*)?draft(?:\s*\d+)?[\s:*-]*/i,
    /\n\s*(?:\*\*)?(?:jawaban akhir|final answer)[\s:*-]*/i,
    /\n\s*(?:\*\*)?(?:vonis|putusan)[\s:*-]*/i,
    /\n\s*(?:\*\*)?(?:ringkasan|kesimpulan)[\s:*-]*/i,
    /\n\s*(?:\*\*)?hasil[\s:*-]*/i,
    /\n\s*(?:\*\*)?(?:lebih|menang)[\s:*-]*/i,
    /\n\s*(?:\*\*)?final selection[\s:*-]*/i,
  ];

  let best = '';
  for (const re of MARKERS) {
    const rx = new RegExp(re.source, 'gi');
    let m;
    while ((m = rx.exec(text)) !== null) {
      const tail = text.slice(m.index + m[0].length).trim();
      if (tail.length > best.length) best = tail;
    }
  }

  // Tanpa penanda: ambil 2 paragraf terakhir.
  if (!best) {
    const paras = text.split(/\n\s*\n/).filter((x) => x.trim());
    best = paras.slice(-2).join('\n\n');
  }

  // Potong blok self-review di ekor (Final Review, Sentence count, dll).
  const TAIL_JUNK = [
    /\n\s*(?:\*\*)?(?:revised draft|final draft|draft v?\d|version \d)/i,
    /\n\s*\*+\s*check constraints/i,
    /\n\s*(?:\*\*)?(?:one small tweak|small tweak|i'll keep|input uses|to match)/i,
    /\n\s*(?:\*\*)?language vibe/i,
    /\n\s*(?:\*\*)?\d+\.?\s*(?:\*\*)?final review/i,
    /\n\s*(?:\*\*)?sentence count/i,
    /\n\s*(?:\*\*)?check(?:\s+the)?\s+(?:format|constraint|length)/i,
  ];
  for (const re of TAIL_JUNK) {
    const cut = best.search(re);
    if (cut > 0) best = best.slice(0, cut);
  }

  // Buang 1-2 baris pembuka meta yang bukan isi jawaban.
  best = best
    .split('\n')
    .filter((line, i) => {
      if (i > 1) return true;
      const s = line.trim();
      if (!s || s.length > 60) return true;
      return !/^(let'?s|ok(ay)?|okay|well|so|now|hmm|alright|here'?s|one small|combine\.|note\:|wait,)/i.test(s);
    })
    .join('\n')
    .trim();

  return best
    .replace(/^\*+\s*|\s*\*+$/g, '')
    .replace(/^[-*\d.)\s]+/, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}


/**
 * Panggil OpenRouter dengan retry khusus rate limit (HTTP 429).
 *
 * Model free tier OpenRouter (_:free) punya kuota sangat kecil (sering
 * 20 request/menit per IP). Tanpa retry, satu burst command di grup akan
 * langsung gagal semua. Kita tunggu dengan exponential backoff.
 *
 * Retry HANYA untuk 429 (dan network error). 401/403 tidak di-retry
 * karena itu masalah key, bukan sementara.
 */
async function callOpenrouterWithRetry(system, user, opts = {}, attempt = 0) {
  const maxAttempts = opts.maxRetries ?? 2;
  if (attempt >= maxAttempts) {
    return callOpenrouter(system, user, opts);
  }

  const res = await callOpenrouter(system, user, opts);
  if (res !== null) return res;

  // callOpenrouter sudah menandai error lewat opts; kalau tidak throw,
  // kita asumsikan rate limit dan coba lagi.
  const waitMs = Math.min(8000, 1500 * Math.pow(2, attempt));
  console.warn(
    `[ai] openrouter kosong (kemungkinan 429), retry ${attempt + 1}/` +
    `${maxAttempts} dalam ${waitMs}ms`
  );
  await new Promise((r) => setTimeout(r, waitMs));
  return callOpenrouterWithRetry(system, user, opts, attempt + 1);
}

async function callOpenrouter(system, user, opts = {}) {
  // PENTING: model apodex adalah reasoning-first. Ia menghabiskan banyak token
  // untuk "Thinking Process" sebelum menjawab. Kalau max_tokens kecil,
  // `content` jadi null (finish_reason = "length") padahal request-nya 200.
  // Solusi: max_tokens dilebihkan + reasoning effort dikecilkan.
  const effort = process.env.OPENROUTER_REASONING || 'none';
  const maxTokens = (opts.maxTokens || MAX_TOKENS_DEFAULT) + 1000;

  const body = {
    model: OR_MODEL,
    temperature: opts.temperature ?? 0.9,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  };

  // `reasoning` hanya didukung sebagian model; kirim hanya bila disetel.
  if (effort && effort !== 'none') {
    body.reasoning = { effort };
  }

  const data = await requestJson(OR_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${OR_KEY}`, ...OR_HEADERS },
    timeout: opts.timeout || TIMEOUT.openrouter,
    retries: 0,
    body,
  });

  const msg = data?.choices?.[0]?.message;
  const text = stripReasoning(msg?.content) ||
    stripReasoning(msg?.reasoning) ||
    (typeof msg?.content === 'string' ? msg.content.trim() : '');
  if (text) return text;
  // finish_reason "length" = token habis, bukan key salah.
  const reason = data?.choices?.[0]?.finish_reason;
  if (reason === 'length') {
    throw new Error('token habis saat berpikir; turunkan OPENROUTER_REASONING=none');
  }
  return null;
}

async function callNim(system, user, opts = {}) {
  const data = await requestJson(NIM_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${NIM_KEY}` },
    timeout: opts.timeout || TIMEOUT.nim,
    retries: 0,
    body: {
      model: NIM_MODEL,
      temperature: opts.temperature ?? 0.9,
      max_tokens: opts.maxTokens || MAX_TOKENS_DEFAULT,
      top_p: 0.95,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    },
  });
  const text = data?.choices?.[0]?.message?.content;
  return typeof text === 'string' ? text.trim() : null;
}

async function callGroq(system, user, opts = {}) {
  const body = {
    model: GROQ_MODEL,
    temperature: opts.temperature ?? 0.9,
    top_p: opts.topP ?? 0.95,
    // GPT-OSS spends tokens on reasoning first; give it headroom so
    // `content` is not null (finish_reason = length).
    max_tokens: Math.max(opts.maxTokens || MAX_TOKENS_DEFAULT, GROQ_MIN_TOKENS),
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  };
  // Only gpt-oss understands this; other Groq models reject the field.
  if (/gpt-oss/i.test(GROQ_MODEL) && GROQ_REASONING !== 'off') {
    body.reasoning_effort = GROQ_REASONING;
  }

  const data = await requestJson(GROQ_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${GROQ_KEY}` },
    timeout: opts.timeout || TIMEOUT.groq,
    retries: 0,
    body,
  });

  const msg = data?.choices?.[0]?.message;
  const text = stripReasoning(msg?.content)
    || (typeof msg?.reasoning === 'string' ? stripReasoning(msg.reasoning) : '')
    || (typeof msg?.content === 'string' ? msg.content.trim() : '');
  if (text) return text;
  if (data?.choices?.[0]?.finish_reason === 'length') {
    throw new Error('token habis saat berpikir; naikkan maxTokens atau turunkan reasoning');
  }
  return null;
}

/**
 * Panggil Gemini (Google AI Studio).
 *
 * Semua di bawah ini berdasarkan hasil UJI NYATA dengan key ini:
 *
 * 1) ENDPOINT. Yang benar `generativelanguage.googleapis.com`.
 *    Domain `generativemodel.googleapis.com` membalas 404 HTML dan tidak
 *    pernah dipakai sebagai endpoint API. Key dikirim lewat header
 *    `x-goog-api-key` (bukan query string) supaya tidak bocor ke access log.
 *
 * 2) MODEL. `gemini-1.5-flash`, `gemini-1.5-pro`, dan `gemini-2.0-flash`
 *    sudah DI-RETIRE (Google balas "no longer available"). Yang hidup:
 *      gemini-3.8-flash        ~1.2s  (utama, paling lengkap)
 *      gemini-3.5-flash        ~1.5s  (cadangan)
 *      gemini-3.1-flash-lite   ~1.0s  (cadangan terakhir)
 *    Tier Pro TIDAK bisa dipakai di free tier (403 quota exceeded).
 *
 * 3) maxOutputTokens. Model 3.x reasoning-first: kalau budget kecil
 *    (~40 token), semua token habis untuk berpikir dan `content.parts`
 *    tidak pernah dikirim -> balasan kosong padahal HTTP 200.
 *    Karena itu ada minimum.
 *
 * 4) 503 UNAVAILABLE = "high demand" yang sering terjadi di free tier.
 *    Karena itu ada rantai model cadangan (GEMINI_FALLBACKS) + retry
 *    per model. Satu model saja akan sering gagal_statement kosong.
 */
async function callGemini(system, user, opts = {}) {
  // Rantai model: utama -> cadangan. Semua sudah diuji hidup.
  const models = opts.model ? [opts.model] : [GEMINI_MODEL, ...GEMINI_FALLBACKS];

  // Reasoning-first: sisakan ruang untuk berpikir.
  const maxTokens = Math.max(
    opts.maxTokens || MAX_TOKENS_DEFAULT,
    GEMINI_MIN_TOKENS
  );

  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: {
      temperature: opts.temperature ?? 0.9,
      maxOutputTokens: maxTokens,
    },
  };

  const timeout = opts.timeout || TIMEOUT.gemini;
  const errors = [];

  for (const model of models) {
    const url = `${GEMINI_BASE}/models/${model}:generateContent`;
    // 503 high-demand -&gt; 2 percobaan per model dengan jeda memendek.
    for (let attempt = 0; attempt < 2; attempt++) {
      let data = null;
      let failed = null;

      try {
        data = await requestJson(url, {
          method: 'POST',
          headers: { 'x-goog-api-key': GEMINI_KEY },
          timeout,
          retries: 0,
          body,
        });
      } catch (err) {
        failed = String(err.message || err);
      }

      // --- Ambil teks kalau ada ---
      if (data) {
        const parts = data.candidates && data.candidates[0]
          && data.candidates[0].content && data.candidates[0].content.parts;
        if (Array.isArray(parts)) {
          const text = parts
            .filter((p) => p && !p.thought && typeof p.text === 'string')
            .map((p) => p.text)
            .join('')
            .trim();
          if (text) return text;
        }

        // Budget habis saat berpikir -&gt; coba lagi dengan lebih banyak token.
        const cand = data.candidates && data.candidates[0];
        if (cand && cand.finishReason === 'MAX_TOKENS') {
          errors.push(model + ': token habis saat berpikir');
          break; // pindah model, token model ini memang tidak cukup
        }

        if (data.error) {
          failed = data.error.message || 'gemini error';
        }
      }

      const transient = !data || /\b503\b|UNAVAILABLE|high demand|\b429\b|rate/i
        .test(String(failed || ''));

      if (transient && attempt === 0) {
        await new Promise((r) => setTimeout(r, 800 + attempt * 700));
        continue;
      }

      errors.push(model + ': ' + redact(String(failed || 'balasan kosong')).slice(0, 60));
      break; // model ini gagal permanen -&gt; coba model berikutnya
    }
  }

  if (errors.length) {
    const err = new Error(errors.join(' | ').slice(0, 200));
    err.geminiErrors = errors;
    throw err;
  }
  return null;
}

/* ---------- API publik ---------- */

/**
 * Panggil AI dengan fallback berantai.
 * @param {string} systemPrompt
 * @param {string} userPrompt
 * @param {object} [opts] { temperature, maxTokens, prefer }
 * @returns {Promise<{ok:boolean, text?:string, engine?:string, errors?:string[]}>}
 */
async function ask(systemPrompt, userPrompt, opts = {}) {
  if (!isConfigured()) {
    return {
      ok: false,
      code: 'no_api_key',
      message:
        '🤖 *Fitur AI belum aktif.*\nOwner belum mengisi API key di `.env`.\n' +
        'Isi salah satu: `GROQ_API_KEY` (utama), `GEMINI_API_KEY`, ' +
        '`OPENROUTER_API_KEY`, atau `NVIDIA_API_KEY`.',
    };
  }

  const system = clean(systemPrompt, MAX_SYSTEM);
  const user = clean(userPrompt, MAX_USER);
  const chain = [];

  // Kalau prefer diisi, pakai provider itu lebih dulu.
  // Tanpa prefer: Groq (GPT-OSS) = provider utama.
  if (opts.prefer === 'gemini') chain.push(callGemini, callGroq, callOpenrouterWithRetry, callNim);
  else if (opts.prefer === 'openrouter') chain.push(callOpenrouterWithRetry, callGroq, callGemini, callNim);
  else if (opts.prefer === 'groq') chain.push(callGroq, callOpenrouterWithRetry, callNim, callGemini);
  else if (opts.prefer === 'nim') chain.push(callNim, callOpenrouterWithRetry, callGroq, callGemini);
  // Default: Groq (GPT-OSS) -> Gemini -> OpenRouter -> NIM.
  else chain.push(callGroq, callGemini, callOpenrouterWithRetry, callNim);

  const errors = [];

  for (const fn of chain) {
    // Skip provider yang tidak punya key.
    if ((fn === callOpenrouter || fn === callOpenrouterWithRetry) && !OR_KEY) continue;
    if (fn === callNim && !NIM_KEY) continue;
    if (fn === callGroq && !GROQ_KEY) continue;
    if (fn === callGemini && !GEMINI_KEY) continue;

    try {
      const text = await fn(system, user, opts);
      if (text && text.trim()) {
        const name =
          (fn === callOpenrouter || fn === callOpenrouterWithRetry)
            ? `OpenRouter/${OR_MODEL}`
          : fn === callNim ? `Nemotron (NVIDIA NIM)`
          : fn === callGroq ? `Groq/${GROQ_MODEL}`
            : `Gemini/${GEMINI_MODEL}`;
        // Sertakan errors supaya caller bisa tahu provider sebelumnya gagal.
        return { ok: true, text: text.trim(), engine: name, errors: errors.slice() };
      }
      errors.push('balasan kosong');
    } catch (err) {
      // Jangan log API key.
      const msg = String(err.message || '')
        .replace(/nvapi-[A-Za-z0-9_-]+/g, '***')
        .replace(/sk-or-v1-[A-Za-z0-9]+/g, '***');
      errors.push(msg.slice(0, 80));
      console.warn('[ai] provider gagal:', msg.slice(0, 80));
    }
  }

  return {
    ok: false,
    code: 'all_failed',
    message:
      '😵 *Semua provider AI gagal.*\n' +
      'Coba lagi nanti. Kalau terus gagal, minta owner cek API key & kuota.',
    errors,
  };
}

/**
 * Buang sisa markdown dari balasan chat.
 *
 * Persona + model reasoning sering membungkus kata dengan **bold** atau
 * *miring*. Di WhatsApp itu tidak ada artinya, cuma bikin chat keliatan
 * kaku seperti nulis dokumen, jadi dibuang sebelum dikirim.
 *
 * Sengaja TIDAK membuang list dan nomor: .sidang serta .rekap memang
 * meminta format bernomor.
 */
function stripMarkdown(text) {
  return String(text || '')
    // blok kode fenced
    .replace(/```[a-zA-Z]*\r?\n?/g, '')
    // **bold** dan __bold__
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    // *miring* dan _miring_ (hanya yang sepasang, bukan bullet)
    .replace(/(^|[^*\n])\*([^*\n]{1,80})\*(?![*\n])/g, '$1$2')
    .replace(/(^|[^_\n])_([^_\n]{1,80})_(?![_\n])/g, '$1$2')
    // heading yang nyangkut
    .replace(/^#{1,6}\s*/gm, '')
    // spasi ganda sisa penanda
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
/**
 * SYSTEM prompt dari persona.
 * Alias / prefix yang tidak dikenal diam-diam jatuh ke persona default,
 * jadi request AI tidak pernah gagal gara-gara typo.
 */
function systemFor(personaKey) {
  const resolved = resolvePersona(personaKey) || DEFAULT_PERSONA;
  return PERSONAS[resolved].system + CHAT_STYLE;
}

/** System prompt tanpa CHAT_STYLE (untuk rekap/sidang yang butuh format). */
function systemForStrict(personaKey) {
  const resolved = resolvePersona(personaKey) || DEFAULT_PERSONA;
  return PERSONAS[resolved].system;
}

module.exports = {
  ask,
  systemFor,
  systemForStrict,
  CHAT_STYLE,
  stripMarkdown,
  isValidPersona,
  resolvePersona,
  normalizePersonaKey,
  listPersonas,
  personasByCat,
  isConfigured,
  availableProviders,
  PERSONAS,
  PERSONA_CATS,
  PERSONA_ALIASES,
  DEFAULT_PERSONA,
  NIM_MODEL,
  GROQ_MODEL,
  OR_MODEL,
  GEMINI_MODEL,
  GEMINI_FALLBACKS,
  GEMINI_MIN_TOKENS,
  GROQ_MIN_TOKENS,
  GROQ_REASONING,
  GROQ_URL,
  GEMINI_BASE_URL: GEMINI_BASE,
  redact,
  OPENROUTER_URL: OR_URL,
};
