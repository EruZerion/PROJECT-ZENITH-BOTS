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

const menu = (ctx) => {
  const isBoss = isOwnerMsg(ctx);

  const body = [
    isBoss ? OWNER_VIP : '',
    '',
    '*HUB GAMES*',
    '• *suit* — suit duel 1v1',
    '• *dadu* — lempar dadu + betting',
    '• *koin* — coin flip + streak',
    '• *slot* — mesin jackpot',
    '• *tebak* — tebak angka 1-100',
    '• *matematika* — duel hitung cepat',
    '• *tic* — tic tac toe',
    '• *hangman* — tebak kata',
    '• *anagram* — susun kata',
    '• *memory* — memory card',
    '• *kuis* — kuis pengetahuan',
    '• *truthdare* — truth or dare',
    '• *familyfeud* — family feud',
    '• *siapa* — tebak tokoh',
    '• *balapan* — balapan kecepatan',
    '• *undian* — undian / give away',
    '• *bowling* — bowling 10 frame',
    '',
    '*GOD EATER — FENRIR DIVISION*',
    '• *counter* — meja resepsionis Fenrir',
    '• *hunt* <aragami> — sortie battle',
    '• *lobby* create/join/leave — co-op 4 player',
    '• *party* add/remove <npc> — partner Lindow/Alisa/Soma',
    '• *norn* — terminal NORN (profil lengkap)',
    '• *aragami* [nama] — database kelemahan',
    '• *craft* <nama> — rakit God Arc',
    '• *loadout* <blade/gun/shield> — pasang senjata',
    '• *inv* — Supply Depot',
    '• *rest* / *canteen* — pulihkan Field Energy',
    '• *supply* — jatah harian Fenrir',
    '• *train* — simulasi VR Anagura',
    '',
    '*🎵 MUSIK & INFO LAGU*',
    '• *song* <judul> — info lagu: album, tahun, lirik, link',
    '',
    '*📢 GROUP INTERACTION & UTILITY*',
    '• *sound* <nama> — kirim VN meme soundboard',
    '• *listsound* — daftar suara yang tersedia',
    '• *gossip* @target <pesan> — kirim pesan anonim',
    '• *mabar* <game> <slot> — buat lobby mabar, *join* ikut',
    '• *splitbill* <total> <tag> — hitung patungan nongkrong',
    '• *qc* — ubah reply chat jadi gambar quote',
    '• *piket* — jadwal piket mingguan grup',
    '',
    '*🤖 AI LAB (NVIDIA NIM)*',
    '• *ai* / *ask* <teks> — chat AI (persona aktif)',
    '• *aimode* <mode> — ganti persona AI (grup: owner)',
    '• *rekap* [n] — ringkas chat grup (grup only)',
    '• *sidang* @a @b — sidang kocak 2 member (grup)',
    '• *cekhalu* @user — analisis gaya chat (grup)',
    '• *translate* <teks> — translate & decode slang',
    '_Persona: default · tsundere · bapack · gamer · intel_',
    '_Chat grup disimpan 3 jam di RAM, hanya untuk rekap._',
    '',
    '*CREATOR TOOLS*',
    '• *sticker* / *s* — gambar jadi stiker WebP',
    '• *stiker* <atas> | <bawah> — stiker watermark',
    '• *reminder* <waktu> <pesan> — pengingat grup',
    '• *ronda* <pesan> — tag semua anggota (grup)',
    '• *simi* <pesan> — chatbot kocak',
    '• *pasangan* <A> & <B> — hitung weton & jodoh',
    '• *bridge* — status koneksi Discord cloud',
    '',
    '*🌌 ZENITH GATEWAY — DISCORD CLOUD BRIDGE*',
    '• *dc-profile* — kartu citizen ZGSX',
    '• *dc-inventory* — tas & resource',
    '• *dc-bank* — saldo dompet vs bank',
    '• *dc-shop* — daftar item toko',
    '• *dc-lb* — leaderboard hunter',
    '• *dc-cmd* — menu lengkap GMARBINI',
    '_GMAROKEZ ⇄ GMARBINI • Project Zenith_',
    '',
    '*VIBE & UTILITAS*',
    '• *cekkhodam* <nama> — aura khodam',
    '• *roastwa* <target> — roasting AI',
    '• *redflag* <nama> — cek red flag',
    '• *brat* <teks> — stiker brat',
    '• *rate* <nama> — rate 0-10',
    '• *ciuman* <nama> — ciuman virtual',
    '• *cake* <nama> — kue + ucapan',
    '• *owner* — profil pembuat',
    '• *info* — status bot',
    '• *terms* / *sk* — Syarat & Ketentuan',
    '',
    TERMS_REF,
    isBoss ? OWNER_SECRET : '',
  ]
    .filter((v, i, arr) => !(v === '' && arr[i - 1] === ''))
    .join('\n');

  const sub = isBoss
    ? 'Salam, Creator ' + OFFICIAL_NAME + '. Semua nyala, tidak ada yang kacau.'
    : 'hai ' + ctx.name + ', mau ngerjain apa hari ini?';

  return ctx.reply(frame('MENU', body, sub));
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

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
const GROQ_KEY = process.env.GROQ_API_KEY || '';
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
const GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/' + GEMINI_MODEL + ':generateContent';

const SYSTEM_PROMPT =
  'Kamu adalah GMAROKEZ, bot ciptaan Sir-Nalole. ' +
  'Persona: anak muda Gen Z Indonesia yang santai, kocak, sarkas/savage, ' +
  'paham tren dan meme internet (brainrot, skena, sigma, rizz). ' +
  'Gunakan bahasa gaul Indonesia, singkat, punchy. ' +
  'Jangan pakai bahasa formal, jangan pakai emoji berlebihan. ' +
  'Selalu jawab dalam 2-3 kalimat saja.';

async function roastGroq(target) {
  if (!GROQ_KEY) return null;
  const data = await requestJson(GROQ_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + GROQ_KEY },
    timeout: 20000,
    retries: 0,
    body: {
      model: GROQ_MODEL,
      temperature: 1.0,
      max_tokens: 220,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: 'Berikan roasting pedas tapi menghibur dalam 2-3 kalimat untuk target: ' + target,
        },
      ],
    },
  });
  return data?.choices?.[0]?.message?.content?.trim() || null;
}

async function roastGemini(target) {
  if (!GEMINI_KEY) return null;
  const data = await requestJson(GEMINI_URL, {
    method: 'POST',
    timeout: 20000,
    retries: 0,
    body: {
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: 'Roast target ini: ' + target }] }],
      generationConfig: { temperature: 1.0, maxOutputTokens: 220 },
    },
  });
  return data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim() || null;
}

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

  try {
    text = await roastGroq(target);
    if (text) engine = 'Groq / ' + GROQ_MODEL;
  } catch (err) {
    console.warn('[roastwa] groq error:', err.message);
  }

  if (!text) {
    try {
      text = await roastGemini(target);
      if (text) engine = 'Gemini / ' + GEMINI_MODEL;
    } catch (err) {
      console.warn('[roastwa] gemini error:', err.message);
    }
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
