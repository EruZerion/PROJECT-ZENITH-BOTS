'use strict';

/**
 * ============================================================
 *  AI COMMANDS — .ai .ask .aimode .rekap .sidang .translate
 * ============================================================
 *
 *  Semua memakai pola `commands[nama](ctx)` yang sudah dipakai
 *  di folder ini. Provider AI: NVIDIA NIM -> Groq -> Gemini
 *  (lihat src/lib/aiService.js).
 */

const ai = require('../lib/aiService');
const history = require('../lib/chatHistory');
const state = require('../lib/state');
const { BRAND } = require('../lib/gmarokezData');
const { OFFICIAL_NAME, isOwner } = require('../lib/isOwner');
const { clip } = require('../lib/format');

const CREDIT = BRAND.credit;

/* ---------- Persona per-chat (disimpan di db, bukan global) ---------- */

function personaKey(ctx) {
  const g = state.getGroup(ctx.jid);
  return g.aiPersona && ai.isValidPersona(g.aiPersona) ? g.aiPersona : ai.DEFAULT_PERSONA;
}

/* ---------- Proteksi creator ---------- */

/** Nama yangtjadi forbidden target (roast/sidang). */
const OWNER_TARGET_RE = new RegExp(
  [
    'sir[\\s._-]*nalole?',
    '\\bnalole?\\b',
    '\\bsir\\b',
    OFFICIAL_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    String(process.env.OWNER_NUMBER || '6281282378763').split(',')[0],
  ].join('|'),
  'i'
);

function isProtectedTarget(input) {
  return OWNER_TARGET_RE.test(String(input || ''));
}

const NO_ROAST_OWNER =
  '🚫 *Akses Ditolak!*\nGua gak bakal nge-roast ' + OFFICIAL_NAME +
  '. Dia yang nyiptain gua, bro! Coba target lain.';

/* ---------- Helper ---------- */

/** Ambil daftar @mention dari pesan (Baileys simpan di contextInfo). */
function mentionedJids(ctx) {
  const m = ctx.msg?.message || {};
  const ctxInfo =
    m.extendedTextMessage?.contextInfo ||
    m.imageMessage?.contextInfo ||
    m.videoMessage?.contextInfo;
  const list = ctxInfo?.mentionedJid || [];
  return list.filter((j) => j && typeof j === 'string');
}

/** Buang leading '@' dan ambil nomor/nama dari argumen biasa. */
function parseTargets(ctx) {
  const fromMention = mentionedJids(ctx);
  if (fromMention.length) {
    return fromMention.map((jid) => ({
      jid,
      label: jid.split('@')[0],
    }));
  }
  // Fallback: nama diketik manual. Token "@nama" DIBERSIHKAN (bukan dibuang),
  // kalau difilter maka ".sidang @a @b" tanpa mentionedJid dapat 0 target.
  return (ctx.rawArgs || [])
    .map((t) => String(t || '').replace(/^@+/, '').trim())
    .filter((t) => t.length > 0)
    .map((label) => ({ jid: null, label }))
}

/* ============================================================
 *  1. .ai / .ask — chat bebas dengan persona aktif
 * ============================================================ */

async function aiChat(ctx) {
  try {
    const prompt = (ctx.rawArgs || []).join(' ').trim();
    if (!prompt) {
      return ctx.reply(
        '🤖 *Cara pakai*: `.ai <pertanyaan>`\n' +
          'Contoh: `.ai kenapa humans suka begadang?`\n' +
          'Persona aktif: `' + personaKey(ctx) + '`\n' +
          'Ganti persona: `.aimode <mode>`'
      );
    }
    if (!ai.isConfigured()) {
      return ctx.reply(ai.ask('x', 'y').message);
    }

    await ctx.reply('🤖 *Mikroto…*');
    const res = await ai.ask(ai.systemFor(personaKey(ctx)), prompt, {
      maxTokens: 500,
    });
    if (!res.ok) return ctx.reply(res.message);

    await ctx.reply(`${res.text}\n\n_${res.engine} · ${clip('', 0)}${CREDIT}_`);
  } catch (err) {
    console.error('[ai] error:', err.message);
    await ctx.reply(`❌ Error: ${err.message}`);
  }
}

/* ============================================================
 *  2. .aimode — ganti persona per grup/chat
 * ============================================================ */

async function aimodeCmd(ctx) {
  try {
    const arg = String((ctx.rawArgs || [])[0] || '').toLowerCase();

    if (!arg) {
      const list = ai.listPersonas()
        .map((p) => `${p.emoji} *${p.key}* — ${p.desc}`)
        .join('\n');
      return ctx.reply(
        '🎭 *PERSONA AI*\n\n' + list +
          `\n\nAktif sekarang: *${personaKey(ctx)}*\n` +
          'Ganti: `.aimode <mode>`\n' +
          '_Owner-only untuk mengubah setting grup._'
      );
    }

    if (arg === 'list' || arg === 'cek' || arg === 'cek2') {
      const list = ai.listPersonas().map((p) => `${p.emoji} *${p.key}*`).join(' · ');
      return ctx.reply(`🎭 Mode tersedia: ${list}`);
    }

    if (!ai.isValidPersona(arg)) {
      return ctx.reply(
        `❌ Persona \`${arg}\` tidak dikenal.\n` +
          'Bisa: ' + ai.listPersonas().map((p) => `\`${p.key}\``).join(' · ')
      );
    }

    // Hanya owner boleh mengubah persona grup (bisa_reset untuk semua).
    if (ctx.isGroup && !isOwner(ctx.sender)) {
      return ctx.reply(
        '🔐 *Owner-only.*\n' +
          'Persona AI untuk grup cuma bisa diubah owner.\n' +
          'Kalau mau personal, chat pribadi dulu ya.'
      );
    }

    const g = state.getGroup(ctx.jid);
    g.aiPersona = arg;
    state.save();

    const meta = ai.PERSONAS[arg];
    await ctx.reply(
      `🎭 Persona diganti ke *${meta.label}* ${meta.emoji}\n` +
        `_${meta.desc}_\n\nCoba: \`.ai halo\``
    );
  } catch (err) {
    console.error('[aimode] error:', err.message);
    await ctx.reply(`❌ Error: ${err.message}`);
  }
}

/* ============================================================
 *  3. .rekap — ringkasan chat grup (grup only)
 * ============================================================ */

async function rekapCmd(ctx) {
  try {
    if (!ctx.isGroup) {
      return ctx.reply('📊 *Rekap cuma buat di grup.*');
    }

    const limit = Math.min(60, Math.max(10, parseInt(ctx.rawArgs?.[0], 10) || 40));
    const digest = history.digest(ctx.jid, limit);
    const act = history.activity(ctx.jid);

    if (!digest) {
      return ctx.reply(
        '📭 *Belum ada chat yang bisa dirangkum.*\n' +
          'Bot cuma menyimpan chat **3 jam terakhir** di memori (bukan disk).\n' +
          'Jadi pakai command ini setelah grup/obrolan berjalan awhile.'
      );
    }

    if (!ai.isConfigured()) {
      return ctx.reply(ai.ask('x', 'y').message);
    }

    await ctx.reply('📊 *Ngerangkum…*');

    const statsLine = act.top.length
      ? '\nPaling aktif: ' + act.top.map((t) => `${t.name} (${t.count})`).join(', ')
      : '';

    const system =
      'Kamu hakim kocak di persidangan grup WhatsApp. Dengarkan argumen ' +
      'kedua pihak lalu vonis dengan gaya drama tapi lucu.\n' +
      'Format jawaban PERSIS 3 baris bernomor, tanpa pengantar apa pun:\n' +
      '(1) Lebih siapa: <nama>\n' +
      '(2) Vonis: <satu kalimat punchy>\n' +
      '(3) Sanksi: <satu kalimat komedis>\n' +
      'Pakai bahasa Indonesia gaul.\n' +
      'Langsung keluarkan 3 baris itu. Jangan menulis analisis, draft, ' +
      'hitungan kalimat, atau penjelasan tambahan.';
      ai.systemFor(personaKey(ctx)) +
      ' Kamu sekarang jadi sekretaris grup. Rangkum percakapan berikut: ' +
      'sebut topik utama, siapa yang paling aktif, keputusan/rencana yang muncul, ' +
      'dan satu kalimat kesimpulan. Gaya tetap kocak tapi ringkas.';

    const res = await ai.ask(
      system,
      `Rangkum ${limit} pesan terakhir dari grup.\n\n${statsLine}\n\nHISTORI:\n${digest}`,
      { maxTokens: 700 }
    );
    if (!res.ok) return ctx.reply(res.message);

    await ctx.reply(
      [
        '╭━━━〔 *📊 REKAP GRUP* 〕━━━╮',
        '',
        `*PERIODE* : ${limit} pesan terakhir`,
        `*TOTAL*   : ${act.total} pesan tercatat`,
        act.top.length
          ? `*TOP AKTIF* : ${act.top.slice(0, 3).map((t) => `${t.name}(${t.count})`).join(', ')}`
          : '',
        '',
        res.text,
        '',
        `_${res.engine}_`,
        CREDIT,
      ]
        .filter(Boolean)
        .join('\n')
    );
  } catch (err) {
    console.error('[rekap] error:', err.message);
    await ctx.reply(`❌ Error: ${err.message}`);
  }
}

/* ============================================================
 *  4. .sidang - courtroom kocak dua member (grup only)
 * ============================================================ */

async function sidangCmd(ctx) {
  try {
    if (!ctx.isGroup) {
      return ctx.reply('⚖️ *Sidang cuma buat di grup.*');
    }

    const targets = parseTargets(ctx).slice(0, 2);

    if (targets.length < 2) {
      return ctx.reply(
        '⚖️ *Cara pakai*: `.sidang @orang1 @orang2`\n' +
          'Bot akan mengadili "perselisihan" antara mereka.\n' +
          '_Mention 2 orang sekaligus._'
      );
    }

    const [a, b] = targets;

    // Proteksi creator: jangan pernah mengadili pencipta.
    for (const t of targets) {
      if (isProtectedTarget(t.label) || (t.jid && isOwner(t.jid))) {
        return ctx.reply(
          '⚖️ *Sidang Dibatalkan!*\n' +
            OFFICIAL_NAME + ' punya imunitas hukum. Tidak bisa disidangkan.\n' +
            'Coba target lain.'
        );
      }
    }

    if (!ai.isConfigured()) {
      return ctx.reply(ai.ask('x', 'y').message);
    }

    // Konteks pesan dari masing-masing (kalau ada di histori).
    const ctxA = history.messagesBy(ctx.jid, a.label).slice(-8).join(' | ');
    const ctxB = history.messagesBy(ctx.jid, b.label).slice(-8).join(' | ');

    await ctx.reply('⚖️ *Sidang dimulai…*');
    const system =
      'Kamu hakim kocak di persidangan grup WhatsApp. Dengarkan argumen ' +
      'kedua pihak lalu vonis dengan gaya drama tapi lucu.\n' +
      'Format jawaban PERSIS 3 baris bernomor, tanpa pengantar:\n' +
      '(1) Lebih siapa: <nama>\n' +
      '(2) Vonis: <satu kalimat punchy>\n' +
      '(3) Sanksi: <satu kalimat komedis>\n' +
      'Bahasa Indonesia gaul.\n' +
      'Langsung keluarkan 3 baris itu, tanpa analisis atau draft.';
    const user = [
      `Terdakwa 1: ${a.label}`,
      ctxA ? `Argumen 1 (chat terbaru): ${ctxA}` : 'Argumen 1: (tidak ada chat tercatat)',
      '',
      `Terdakwa 2: ${b.label}`,
      ctxB ? `Argumen 2 (chat terbaru): ${ctxB}` : 'Argumen 2: (tidak ada chat tercatat)',
    ].join('\n');

    // Temperature 0.8 (bukan 1.0): model reasoning-first jadi lebih ringkas
    // dan tidak memuntahkan rantai berpikir yang bocor ke user.
    const res = await ai.ask(system, user, {
      maxTokens: 250,
      temperature: 0.8,
    });
    if (!res.ok) return ctx.reply(res.message);

    await ctx.reply(
      [
        '╔══════════════════════════════╗',
        '║      ⚖️  SIDANG AI  ⚖️       ║',
        '╠══════════════════════════════╣',
        `║ Terdakwa 1: ${a.label}`,
        `║ Terdakwa 2: ${b.label}`,
        '╚══════════════════════════════╝',
        '',
        res.text,
        '',
        `_${res.engine} · vonis oleh GMAROKEZ_`,
      ].join('\n')
    );
  } catch (err) {
    console.error('[sidang] error:', err.message);
    await ctx.reply(`❌ Error: ${err.message}`);
  }
}

/* ============================================================
 *  5. .translate / .gaul — translate & slang decoder
 * ============================================================ */

async function translateCmd(ctx) {
  try {
    const text = (ctx.rawArgs || []).join(' ').trim();
    if (!text) {
      return ctx.reply(
        '🌐 *Cara pakai*: `.translate <teks>`\n' +
          'Contoh: `.translate good morning everyone`\n' +
          'AI akan menerjemahkan ke bahasa gaul Indonesia, atau menjelaskan ' +
          'istilah mabar yang bingung.'
      );
    }
    if (!ai.isConfigured()) {
      return ctx.reply(ai.ask('x', 'y').message);
    }

    await ctx.reply('🌐 *Menerjemahkan…*');
    const res = await ai.ask(
      'Kamu penerjemah gaul. Kalau teks/wiki berbahasa Inggris, ' +
        'terjemahkan ke bahasa Indonesia SANTAI (bukan formal). ' +
        'Kalau teks sudah Indonesia tapi ada istilah slang/mabar yang aneh, ' +
        'JELASKAN artinya. Kalau teks bahasa lain, terjemahkan ke Indonesia. ' +
        'Jawab singkat: terjemahan dulu, lalu 1 baris catatan kalau perlu.',
      text,
      { maxTokens: 400, temperature: 0.5 }
    );
    if (!res.ok) return ctx.reply(res.message);

    await ctx.reply(`🌐 ${res.text}\n\n_${res.engine}_`);
  } catch (err) {
    console.error('[translate] error:', err.message);
    await ctx.reply(`❌ Error: ${err.message}`);
  }
}

/* ============================================================
 *  6. .cekhalu — detektor "halu" dari gaya chat (grup)
 * ============================================================ */

async function cekhaluCmd(ctx) {
  try {
    if (!ctx.isGroup) {
      return ctx.reply('🔍 *Cek Halu cuma buat di grup.*');
    }

    const targets = parseTargets(ctx).slice(0, 3);
    if (!targets.length) {
      return ctx.reply(
        '🔍 *Cara pakai*: `.cekhalu @orang`\n' +
          'Bot akan analisis gaya chat orang dari pesan-pesan terakhir.'
      );
    }

    // Proteksi creator.
    for (const t of targets) {
      if (isProtectedTarget(t.label) || (t.jid && isOwner(t.jid))) {
        return ctx.reply(
          '🔍 *Cek Halu: SKIP!*\n' + OFFICIAL_NAME +
            ' dijamin tidak pernah halu. Legenda.'
        );
      }
    }

    const blocks = [];
    for (const t of targets) {
      const msgs = history.messagesBy(ctx.jid, t.label).slice(-10);
      blocks.push(
        `${t.label}:\n${msgs.length ? msgs.join(' | ') : '(tidak ada chat tercatat)'}`
      );
    }

    if (blocks.every((b) => b.includes('tidak ada chat tercatat'))) {
      return ctx.reply(
        '📭 *Belum ada chat dari mereka* dalam 3 jam terakhir.\n' +
          'Bot cuma menyimpan chat baru di memori.'
      );
    }

    if (!ai.isConfigured()) {
      return ctx.reply(ai.ask('x', 'y').message);
    }

    await ctx.reply('🔍 *Menganalisis…*');
    const res = await ai.ask(
      'Kamu analis gaya chat yang lucu. Dari cuplikan pesan berikut, ' +
        'nilai "level halu" tiap orang (0-100), lalu kasih alasan kocak ' +
        'singkat. Format: "Nama: NN/100 — alasan". Maksimal 3 kalimat.',
      blocks.join('\n\n'),
      { maxTokens: 400, temperature: 0.8 }
    );
    if (!res.ok) return ctx.reply(res.message);

    await ctx.reply(
      ['╭━━━〔 *🔍 CEK HALU* 〕━━━╮', '', res.text, '', `_${res.engine}_`, CREDIT].join('\n')
    );
  } catch (err) {
    console.error('[cekhalu] error:', err.message);
    await ctx.reply(`❌ Error: ${err.message}`);
  }
}

module.exports = {
  ai: aiChat,
  ask: aiChat,
  aimode: aimodeCmd,
  rekap: rekapCmd,
  summary: rekapCmd,
  sidang: sidangCmd,
  translate: translateCmd,
  gaul: translateCmd,
  cekhalu: cekhaluCmd,
  // helpers untuk test
  _isProtectedTarget: isProtectedTarget,
  _mentionedJids: mentionedJids,
  _personaKey: personaKey,
};
