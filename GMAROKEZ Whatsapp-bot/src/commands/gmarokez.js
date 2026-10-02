'use strict';

/**
 * ============================================================
 *  GMAROKEZ COMMAND MODULE
 *  Bot persona: Gen Z Indonesia, santai, sarkas, brainrot.
 *  Semua fitur dibuat TANPA library berat:
 *   - AI  -> REST API (Groq / Gemini) via native fetch
 *   - Gambar -> endpoint brat publik (buffer kecil)
 *   - Logika -> hash string lokal (deterministik, RAM minim)
 * ============================================================
 */

const { requestJson, requestBuffer } = require('../lib/api');
const { BRAND, KHODAM, KHODAM_INTRO, KHODAM_OUTRO, FLAGS, ROAST_FALLBACK, BRAT_TONES } =
  require('../lib/gmarokezData');
const { hashCode, pick, clip } = require('../lib/format');
const { availableProviders: aiProviders } = require('../lib/aiService');
const { isOwnerMsg, ownerName, OFFICIAL_NAME } = require('../lib/isOwner');

const BOT_VERSION = '1.0.0';
const UPTIME_START = Date.now();

/* ---------- template pesan wajib (kredit developer) ---------- */

const CREDIT = BRAND.credit;
const TERMS_REF = 'Ketik .terms untuk membaca Syarat & Ketentuan | Created by Sir-Nalole';

function header(title, sub = '') {
  return [
    '╭━━━━━━〔 *' + BRAND.name + '* 〕━━━━━━╮',
    '*' + title + '*' + (sub ? '\n_' + sub + '_' : ''),
    '╰━━━━━━━╮',
  ].join('\n');
}

function footer() {
  return ['╰━━━━━━━━━━━━━━━━━━━━', CREDIT].join('\n');
}

function frame(title, body, sub = '') {
  return [header(title, sub), body, footer()].join('\n\n');
}

/** Batas aman 1 pesan WhatsApp. */
const MENU_LIMIT = 3700;

/**
 * Pecah isi menu jadi beberapa pesan pada batas kategori.
 *
 * Menu GMAROKEZ terus bertambah (sekarang 11 kategori), dan WhatsApp
 * membatasi satu pesan sekitar 3800 karakter. Daripada memangkas
 * deskripsi command sampai tidak berguna lagi, menu dipecah:
 * bagian 1 = header + sapaan + kategori separuh pertama,
 * bagian 2 = sisanya + footer.
 *
 * @returns {string[]} 1 elemen = muat 1 pesan, lebih dari 1 = pecah.
 */
function splitMenu(blocks, limit) {
  const max = limit || MENU_LIMIT;
  const out = [];
  let cur = [];
  let len = 0;

  for (const b of blocks) {
    const size = b.length + 2;
    // Boleh pecah kalau isi saat ini sudah berisi sesuatu.
    if (len + size > max && cur.length > 0) {
      out.push(cur.join("\n\n"));
      cur = [];
      len = 0;
    }
    cur.push(b);
    len += size;
  }
  if (cur.length) out.push(cur.join("\n\n"));
  return out;
}

/** Footer menu (selalu di bagian terakhir). */
const FOOTER = [
  '╭━━━━━━━━━━━━━━━━━━━━━━╮',
  '  Ketik *.terms* untuk membaca S&K',
  '  ' + CREDIT,
  '╰━━━━━━━━━━━━━━━━━━━━━━╯',
].join('\n');

/** Pecah daftar kategori jadi blok terpisah (kotak + catatannya). */
function catBlocks(cats) {
  return cats.map((cat) => box([cat]));
}

/**
 * Kotak dekoratif untuk menu.
 *
 *   ╭━━━ 🎮 *HUB GAMES* ━━━╮
 *    ├ ⚔️ *.suit* — suit duel
 *    ╰ 🎳 *.bowling* — bowling
 *
 * Baris terakhir memakai ╰ (bukan ├) supaya ujung kotak terlihat rapi.
 * `cats` = [{ title, items: string[], note?: string }].
 */
function box(cats) {
  const out = [];
  for (const cat of cats) {
    const items = (cat.items || []).filter(Boolean);
    if (!items.length) continue;

    out.push("╭━━━ " + cat.title + " ━━━╮");
    items.forEach((line, i) => {
      out.push((i === items.length - 1 ? " ╰ " : " ├ ") + line);
    });
    out.push("╰━━━━━━━━━━━━━━━━━━━━━━━━");
    // Catatan kategori (mis. credit bridge) ditaruh tepat di bawah kotaknya.
    if (cat.note) out.push(cat.note);
    out.push("");
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

/* ============================================================
 *  BRANDING & INFO
 * ============================================================ */

/* ============================================================
 *  MENU UTAMA
 *  Kalau dipanggil Sir-Nalole -> VIP Protocol + menu rahasia
 * ============================================================ */

const OWNER_VIP = [
  '👑 *SALAM HORMAT, CREATOR SIR-NALOLE!* 👑',
  'Sistem GMAROKEZ beroperasi 100% optimal.',
  'Bypass Rate Limiter: ACTIVE | Status: FULL ACCESS',
].join('\n');

const OWNER_SECRET = [
  '',
  '🔐 *OWNER SECRET MENU*',
  '• *stats* — statistik RAM, uptime, grup, user',
  '• *restart* — restart proses bot',
  '• *broadcast* <teks> / *bc* — kirim ke semua grup',
  '• *whois* <nomor> — data user',
  '• *ban* / *unban* — blacklist',
].join('\n');

const menu = async (ctx) => {
  const isBoss = isOwnerMsg(ctx);
  const geminiOn = aiProviders().includes('Gemini');

  const head = [
    '╭━━━━━━━━━━━━━━━━━━━━━━╮',
    '  🌟 *G M A R O K E Z  B O T* 🌟',
    '╰━━━━━━━━━━━━━━━━━━━━━━╯',
  ].join('\n');

  // Owner dapat VIP Protocol + secret menu (dihapus saat refactor box,
  // sekarang dipulihkan).
  const greet = isBoss
    ? OWNER_VIP + "\n👋 Halo, *Creator " + OFFICIAL_NAME + "*!\n_Sistem aktif 100%, tidak ada yang kacau._"
    : '👋 Halo, *' + ctx.name + '*!\n_Ada yang bisa dibantu untuk diproses hari ini?_';

  const personaNote = geminiOn
    ? '🤖 _Gemini AI Studio aktif_\n_Persona: default · tsundere · bapack · gamer · intel_\n_Log chat grup: RAM, 3 jam, hanya untuk .rekap_'
    : '_Persona: default · tsundere · bapack · gamer · intel_';

  const cats = [
    {
      title: "🎮 *HUB GAMES*",
      items: [
        "⚔️ *.suit* — suit duel 1v1",
        "🎲 *.dadu* — lempar dadu + betting",
        "🪙 *.koin* — coin flip + streak",
        "🎰 *.slot* — mesin jackpot",
        "🔢 *.tebab* — tebak angka 1-100",
        "🧮 *.matematika* — duel hitung cepat",
        "❌ *.tic* — tic tac toe",
        "🪢 *.hangman* — tebak kata",
        "🔤 *.anagram* — susun kata",
        "🧠 *.memory* — memory card",
        "💡 *.kuis* — kuis pengetahuan",
        "🎭 *.truthdare* — truth or dare",
        "👥 *.familyfeud* — family feud",
        "👤 *.siapa* — tebak tokoh",
        "🏎️ *.balapan* — balapan kecepatan",
        "🎁 *.undian* — undian / giveaway",
        "🎳 *.bowling* — bowling 10 frame",
      ],
    },
    {
      title: "🗡️ *GOD EATER — FENRIR*",
      items: [
        "🏢 *.counter* — meja resepsionis",
        "👾 *.hunt* <aragami> — sortie battle",
        "🏛️ *.lobby* create/join — co-op 4p",
        "👥 *.party* add/remove",
        "💻 *.norn* — terminal NORN (profil)",
        "📖 *.aragami* [nama] — db kelemahan",
        "🛠️ *.craft* <nama> — rakit God Arc",
        "⚙️ *.loadout* <slot> — pasang senjata",
        "📦 *.inv* — Supply Depot",
        "☕ *.rest* — pulihkan Field Energy",
        "🪖 *.supply* — jatah harian",
        "🎮 *.train* — simulasi VR Anagura",
      ],
    },
    {
      title: "🖼️ *MEDIA, INFO & UTILITY*",
      items: [
        "📚 *.wiki* <topik> — artikel + gambar",
        "🌤️ *.cuaca* <kota> — cuaca realtime",
        "🌐 *.ssweb* <url> — screenshot web",
        "📲 *.qr* <teks> — buat QR Code",
        "🔍 *.ocr* — teks dari reply gambar",
      ],
    },
    {
      title: "🔎 *CARI & INFO*",
      items: [
        "🎬 *.anime* <judul> — info anime",
        "📖 *.kbbi* <kata> — arti kata + kelas kata",
        "🕌 *.jadwalsholat* <kota> — jadwal sholat",
      ],
    },
    {
      title: "👥 *GRUP TOOLS*",
      items: [
        "💤 *.afk* <alasan> — status AFK otomatis",
        "📢 *.hidetag* <pesan> — tag semua",
        "🎯 *.totag* — reply + mention",
        "👋 *.welcomer* on/off — sapaan join/leave",
        "🚫 *.antilink* on/off — hapus link",
        "⏰ *.piket* remind on — auto 07:00",
      ],
    },
    {
      title: "🎵 *MUSIK & INFO LAGU*",
      items: [
        "🎧 *.song* <judul> — info & lirik",
      ],
    },
    {
      title: "📢 *GROUP & COMMUNITY*",
      items: [
        "🔊 *.sound* <nama> — VN soundboard",
        "📜 *.listsound* — daftar suara",
        "🕵️ *.gossip* @t <pesan> — pesan anonim",
        "🎮 *.mabar* <game> <slot> — lobby",
        "💸 *.splitbill* <total> @tag — patungan",
        "💬 *.qc* — reply jadi gambar quote",
        "📅 *.piket* — jadwal piket grup",
      ],
    },
    {
      title: "🤖 *AI LAB* 🌟",
      items: [
        "💬 *.ai* / *.ask* <teks> — chat AI",
        "🎭 *.aimode* <mode> — ganti persona",
        "📝 *.rekap* [n] — ringkas chat grup",
        "⚖️ *.sidang* @a @b — sidang kocak",
        "🔮 *.cekhalu* @user — analisis chat",
        "🌐 *.translate* <teks> — decode slang",
      ],
      note: personaNote,
    },
    {
      title: "🎨 *CREATOR TOOLS*",
      items: [
        "🖼️ *.sticker* / *.s* — gambar jadi stiker",
        "🏷️ *.stiker* <atas> | <bawah> — watermark",
        "⏰ *.reminder* <waktu> <pesan>",
        "📢 *.ronda* <pesan> — tag semua",
        "🤖 *.simi* <pesan> — chatbot kocak",
        "👩‍❤️‍👨 *.pasangan* <A> & <B> — weton",
        "🌉 *.bridge* — status Discord",
      ],
    },
    {
      title: '🌌 *ZENITH GATEWAY (DISCORD)*',
      items: [
        '💳 *.dc-profile* — kartu citizen ZGSX',
        '🎒 *.dc-inventory* — tas & resource',
        '🏦 *.dc-bank* — dompet vs bank',
        '🛒 *.dc-shop* — daftar item toko',
        '🏆 *.dc-lb* — leaderboard hunter',
        '📑 *.dc-cmd* — menu lengkap GMARBINI',
      ],
      note: '_GMAROKEZ ⇄ GMARBINI • Project Zenith_',
    },
    {
      title: "🎭 *FUN & VIBE*",
      items: [
        "👻 *.cekkhodam* <nama> — aura khodam",
        "🔥 *.roastwa* <target> — roasting AI",
        "🚩 *.redflag* <nama> — cek red flag",
        "🟩 *.brat* <teks> — stiker brat",
        "📊 *.rate* <nama> — rate 0-10",
        "💋 *.ciuman* <nama> — ciuman virtual",
        "🎂 *.cake* <nama> — kue + ucapan",
        "👑 *.owner* — profil pembuat",
        "ℹ️ *.info* — status bot",
        "📜 *.terms* / *.sk* — S&K",
      ],
    },
  ];

  // Menu dipecah per kategori supaya tidak pernah melewati 1 pesan.
  // Header + sapaan di bagian pertama, footer di bagian terakhir.
  const blocks = [head, greet].concat(catBlocks(cats));
  if (personaNote) blocks.push(personaNote);

  const chunks = splitMenu(blocks);
  for (let i = 0; i < chunks.length; i++) {
    const last = i === chunks.length - 1;
    const parts = [];
    if (last) parts.push(FOOTER);
    if (isBoss && last) parts.push(OWNER_SECRET);
    parts.push(chunks[i]);
    await ctx.reply(parts.join('\n\n'));
  }
  return undefined;
};

const owner = (ctx) =>
  ctx.reply(
    frame(
      'CREATOR',
      [
        '*Nama* : Sir-Nalole',
        '*Handle* : Sir-Nalole',
        '*Peran* : Developer & Owner',
        '',
        'Gue yang nge-*code* dari nol, nge-*deploy*,',
        'sampai bot ini bisa ngobrol sama lu.',
        '',
        'Stack: Node.js + Baileys (WhatsApp Web multi-device).',
        'Ramping, ringan, dan anti drama.',
        '',
        'Butuh Bot Telegram/WhatsApp custom? DM aja.',
      ].join('\n'),
      'orang di balik layar'
    )
  );

const info = (ctx) => {
  const uptime = Math.floor((Date.now() - UPTIME_START) / 1000);
  const ram = process.memoryUsage();
  const ramMB = (ram.heapUsed / 1024 / 1024).toFixed(1);
  const net = process.uptime();

  return ctx.reply(
    frame(
      'STATUS',
      [
        '*Bot*      : ' + BRAND.name + ' v' + BOT_VERSION,
        '*Creator*  : ' + BRAND.creator,
        '*Prefix*   : .',
        '*Games*    : 20 minigame',
        '*Runtime*  : ' + Math.floor(uptime / 60) + ' menit',
        '*Uptime*   : ' + Math.floor(net / 60) + ' menit',
        '*RAM Heap* : ' + ramMB + ' MB',
        '*AI*       : ' + aiProviders(),
        '*Platform* : ' + process.platform,
        '',
        '_semua server-side, nol canvas, nol puppeteer._',
      ].join('\n'),
      'live check'
    )
  );
};

const ping = async (ctx) => {
  const t0 = Date.now();
  await ctx.reply('Pinging...');
  const ms = Date.now() - t0;
  return ctx.reply(
    frame('PING', ['*Roundtrip* : ' + ms + ' ms', '*Creator*  : ' + BRAND.creator, '*Status*   : LOADED ✅'].join('\n'))
  );
};

/* ============================================================
 *  .cekkhodam <nama>
 *  Hash string -> pilih khodam. Konsisten untuk nama yang sama.
 *  Tidak ada request jaringan, RAM minimal.
 * ============================================================ */

const cekkhodam = (ctx) => {
  const target = (ctx.rawArgs.join(' ') || ctx.name).trim();
  const seed = hashCode(target.toLowerCase());

  const k = KHODAM[seed % KHODAM.length];
  const intro = KHODAM_INTRO[seed % KHODAM_INTRO.length];
  const outro = KHODAM_OUTRO[(seed >> 3) % KHODAM_OUTRO.length];
  const power = 40 + (seed % 60);
  const bar = '█'.repeat(Math.round(power / 10)) + '░'.repeat(10 - Math.round(power / 10));

  return ctx.reply(
    frame(
      'CEK KHODAM',
      [
        '*Target* : ' + target,
        '*Khodam* : ' + k[0],
        '*Tier*   : ' + k[1],
        '*Sifat*  : ' + k[2],
        '',
        '*Aura*   : [' + bar + '] ' + power + '%',
        '',
        '_' + k[3] + '_',
        '',
        '> ' + intro,
        '> ' + outro,
      ].join('\n'),
      'cek aura via hash lokal'
    )
  );
};

/* ============================================================
 *  .redflag <nama>
 *  Persentase konsisten dari hash + progress bar.
 * ============================================================ */

const redflag = (ctx) => {
  const target = (ctx.rawArgs.join(' ') || ctx.name).trim();
  const seed = hashCode('redflag:' + target.toLowerCase());
  const pct = seed % 101;

  const tier = FLAGS.find((f) => pct <= f[0]) || FLAGS[FLAGS.length - 1];
  const reason = tier[3][(seed >> 2) % tier[3].length];
  const filled = Math.round(pct / 10);

  return ctx.reply(
    frame(
      'RED FLAG CHECK',
      [
        '*Target*   : ' + target,
        '*Skor*     : [' + '█'.repeat(filled) + '░'.repeat(10 - filled) + '] ' + pct + '%',
        '*Status*   : ' + tier[2] + ' ' + tier[1],
        '',
        '_' + reason + '_',
      ].join('\n'),
      'green flag atau red flag? cek dulu'
    )
  );
};

/* ============================================================
 *  .roastwa <target>
 *  AI via Groq (Llama 3) -> fallback Gemini -> fallback lokal.
 *  Semua request punya timeout, tidak pernah bikin bot crash.
 * ============================================================ */

const SYSTEM_PROMPT =
  'Kamu adalah GMAROKEZ, bot ciptaan Sir-Nalole. ' +
  'Persona: anak muda Gen Z Indonesia yang santai, kocak, sarkas/savage, ' +
  'paham tren dan meme internet (brainrot, skena, sigma, rizz). ' +
  'Gunakan bahasa gaul Indonesia, singkat, punchy. ' +
  'Jangan pakai bahasa formal, jangan pakai emoji berlebihan. ' +
  'Selalu jawab dalam 2-3 kalimat saja.';

// CATATAN: klien Groq/Gemini yang dulu ada di file ini sudah DIHAPUS.
// Alasannya: duplikatnya memakai `gemini-2.0-flash` yang sudah di-retire,
// jadi .roastwa tidak akan pernah dapat balasan dari Gemini.
// Sekarang semuanya lewat aiService.ask() yang sudah diperbaiki & diuji.
/* ---------- PROTEKSI LOYALITAS ----------
 * Bot ini TIDAK PERNAH me-roast penciptanya sendiri.
 * Dicek di sisi server sebelum request AI dikirim,
 * jadi tidak ada "//comment" atau "try harder" yg bisa lolos.
 * ------------------------------------ */

/* Nama creator + nomornya. Semua ejaan & spasi ditangani. */
const OWNER_NAME_RE = new RegExp(
  [
    'sir[\\s._-]*nalole', // sirnalole / sir-nalole / sir nalole
    'sir[\\s._-]*nalol', // sirnalol
    '\\bnalole\\b', // nalole
    '\\bnalol\\b', // nalol
    '\\bsir\\b', // "sir" doang
    '28[\\s-]*128[\\s-]*237[\\s-]*8763', // nomor dipisah spasi
    '6281282378763', // nomor utuh
  ].join('|'),
  'i'
);

function targetsOwner(input) {
  return OWNER_NAME_RE.test(String(input || ''));
}

const LOYALTY_REPLY =
  '🚫 *Akses Ditolak!* ' +
  'Gua gak bakal nge-roast ' + OFFICIAL_NAME + '. ' +
  'Dia yang nyiptain gua, bro! Coba target lain.';

async function roastwa(ctx) {
  const target = (ctx.rawArgs.join(' ') || ctx.name).trim();
  if (!target) return ctx.reply('Usage: *roastwa <nama>*');

  // loyalitas creator dicek lebih dulu, sebelum AI dipanggil
  if (targetsOwner(target)) {
    console.log('[roastwa] percobaan roast creator diblokir, target=' + target);
    return ctx.reply(LOYALTY_REPLY);
  }

  let text = null;
  let engine = null;

  // Satu jalur saja lewat aiService (rantai: Gemini -> OpenRouter -> Groq -> NIM).
  // roastGroq/roastGemini yang dulu ada sudah dihapus karena klien Gemini-nya
  // memakai model yang sudah di-retire.
  try {
    const ai = require('../lib/aiService');
    if (ai.isConfigured()) {
      const res = await ai.ask(
        SYSTEM_PROMPT,
        'Berikan roasting pedas tapi menghibur dalam 2-3 kalimat untuk target: ' + target,
        { temperature: 1.0, maxTokens: 400 }
      );
      if (res.ok && res.text) {
        text = res.text;
        engine = res.engine;
      }
    }
  } catch (err) {
    console.warn('[roastwa] ai error:', err.message);
  }

  // fallback lokal: tetap jalan walau API mati / belum ada key
  if (!text) {
    const seed = hashCode(target.toLowerCase());
    text = pick(ROAST_FALLBACK).replace('{target}', target);
    engine = 'GMAROKEZ lokal (AI offline)';
  }

  return ctx.reply(
    frame('ROAST', ['*Target* : ' + target, '', text, '', '_engine: ' + engine + '_'].join('\n'), 'savage mode on')
  );
}
/* ============================================================
 *  .brat <teks>
 *  Panggil endpoint brat publik -> download buffer ringan ->
 *  kirim sebagai gambar. Nol canvas, nol image processing lokal.
 *  Kalau API mati, kirim fallback teks brat.
 * ============================================================ */

const BRAT_APIS = (
  process.env.BRAT_API_URLS ||
  '' /* isi sendiri, contoh: https://domain-kamu.com/api/brat?text= */
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

async function brat(ctx) {
  const raw = (ctx.rawArgs.join(' ') || '').trim();
  if (!raw) return ctx.reply('Usage: *brat <teks>*');

  // batasi panjang biar request & gambar tetap ringan
  const text = clip(raw, 120).replace(/[<>]/g, '');

  // coba endpoint brat yang dikonfigurasi user
  for (const base of BRAT_APIS) {
    const url = base.includes('{text}') ? base.replace('{text}', encodeURIComponent(text)) : base + encodeURIComponent(text);
    try {
      const buf = await requestBuffer(url, { timeout: 15000, maxBytes: 3 * 1024 * 1024 });
      if (buf && buf.length > 1000) {
        return ctx.sock.sendMessage(ctx.jid, {
          image: buf,
          caption: clip('*BRAT* \uD83D\uDFE9\n> ' + text + '\n\n' + CREDIT),
          mimetype: 'image/png',
        });
      }
    } catch (err) {
      console.warn('[brat] endpoint gagal:', err.message);
    }
  }

  // fallback brat teks (selalu jalan, tanpa dependency gambar)
  const seed = hashCode(text.toLowerCase());
  const tone = BRAT_TONES[seed % BRAT_TONES.length].replace('{t}', text);
  return ctx.reply(
    frame('BRAT (text)', ['> ' + tone, '', '_Brat image API belum diset. Set env BRAT_API_URLS untuk aktifkan gambar._'].join('\n'))
  );
}

/* ============================================================
 *  EXPORT
 * ============================================================ */

module.exports = {
  // branding & info
  menu,
  help: menu,
  owner,
  creator: owner,
  developer: owner,
  info,
  status: info,
  ping,
  // fitur utama
  cekkhodam,
  khodam: cekkhodam,
  roastwa,
  roast: roastwa,
  redflag,
  red: redflag,
  brat,
};
