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

    await ctx.reply('🤖 *Berpendidikan Tinggi…*');
    // Token besar + temperature 1 supaya jawabannya varied dan tidak
    // terasa dibatasi (model reasoning butuh ruang berpikir juga).
    const res = await ai.ask(ai.systemFor(personaKey(ctx)), prompt, {
      maxTokens: 700,
      temperature: 1,
    });
    if (!res.ok) return ctx.reply(res.message);

    await ctx.reply(
      ai.stripMarkdown(res.text) + '\n\n_' + res.engine + ' · ' + CREDIT + '_'
    );
  } catch (err) {
    console.error('[ai] error:', err.message);
    await ctx.reply(`❌ Error: ${err.message}`);
  }
}

/* ============================================================
 *  2. .aimode — ganti persona per grup/chat
 *
 * Sekarang ada 30 persona dalam 4 kategori (umum / anime / game / ori).
 * Daftar panjang dipecah per kategori supaya satu pesan WhatsApp tidak
 * kena limit. Alias dan prefix unik juga diterima (resolvePersona).
 * ============================================================ */

/** Batas aman satu pesan WhatsApp (lihat clip() di src/lib/format.js). */
const AIMODE_PAGE = 3500;

/** Body daftar persona satu kategori (dipakai overview & paginasi). */
function personaLines(catKey, page, total, activeKey) {
  const meta = ai.PERSONA_CATS[catKey];
  const items = ai.listPersonas(catKey);
  const head = meta.emoji + ' *PERSONA ' + meta.label + '* (' + page + '/' + total + ')';
  const tag = activeKey && items.some((p) => p.key === activeKey)
    ? '\n_Aktif: ' + activeKey + '_'
    : '';
  return head + tag + '\n\n'
    + items.map((p) => p.emoji + ' *' + p.key + '* — ' + p.desc).join('\n');
}

/** Ringkasan semua kategori (`.aimode` tanpa argumen). */
function personaOverview(activeKey) {
  const lines = ai.personasByCat().map((c) => {
    const keys = c.items.map((p) => p.emoji + p.key).join(' · ');
    return c.emoji + ' *' + c.label + '* (' + c.items.length + ')\n' + keys;
  });
  return [
    '🎭 *PERSONA AI* — ' + ai.listPersonas().length + ' mode\n',
    lines.join('\n\n'),
    '',
    'Aktif sekarang: *' + activeKey + '*',
    'Detail: `.aimode anime` / `.aimode game` / `.aimode ori` / `.aimode umum`',
    'Ganti: `.aimode <nama>`',
    '_Owner-only untuk mengubah setting grup._',
  ].join('\n');
}

async function aimodeCmd(ctx) {
  try {
    const arg = String((ctx.rawArgs || [])[0] || '').toLowerCase();
    const active = personaKey(ctx);

    // Tanpa argumen -> ringkasan semua kategori.
    if (!arg) {
      return ctx.reply(personaOverview(active));
    }

    // .aimode list -> daftar kategori saja.
    if (arg === 'list' || arg === 'cek' || arg === 'cek2') {
      const cats = Object.entries(ai.PERSONA_CATS)
        .map(([k, c]) => c.emoji + ' ' + k + ' (' + ai.listPersonas(k).length + ')')
        .join(' · ');
      return ctx.reply('🎭 Kategori persona: ' + cats
        + '\nDetail: `.aimode <kategori>`');
    }

    // .aimode <kategori> -> daftar persona di kategori itu.
    const catKey = arg.replace(/[^a-z]/g, '');
    if (ai.PERSONA_CATS[catKey]) {
      const items = ai.listPersonas(catKey);
      const one = personaLines(catKey, 1, 1, active);
      if (one.length <= AIMODE_PAGE) return ctx.reply(one);

      // Kalau tetap kegedean (nanti persona nambah lagi), pecah 12 per pesan.
      const per = 12;
      const total = Math.ceil(items.length / per);
      for (let k = 0; k < total; k += 1) {
        const slice = ai.listPersonas(catKey).slice(k * per, k * per + per);
        const meta = ai.PERSONA_CATS[catKey];
        const head = meta.emoji + ' *PERSONA ' + meta.label + '* (' + (k + 1) + '/' + total + ')'
          + (active && slice.some((p) => p.key === active) ? '\n_Aktif: ' + active + '_' : '');
        await ctx.reply(head + '\n\n'
          + slice.map((p) => p.emoji + ' *' + p.key + '* — ' + p.desc).join('\n'));
      }
      return undefined;
    }

    // .aimode <persona> -> ganti persona.
    const key = ai.resolvePersona(arg);
    if (!key) {
      return ctx.reply(
        '❌ Persona `' + arg + '` tidak dikenal.\n'
        + 'Kategori: ' + Object.keys(ai.PERSONA_CATS).join(' · ')
        + '\nCek daftar lengkap: `.aimode`'
      );
    }

    // Hanya owner boleh mengubah persona grup.
    if (ctx.isGroup && !isOwner(ctx.sender)) {
      return ctx.reply(
        '🔐 *Owner-only.*\n'
        + 'Persona AI untuk grup cuma bisa diubah owner.\n'
        + 'Kalau mau personal, chat pribadi dulu ya.'
      );
    }

    const g = state.getGroup(ctx.jid);
    g.aiPersona = key;
    state.save();

    const meta = ai.PERSONAS[key];
    await ctx.reply(
      '🎭 Persona diganti ke *' + meta.label + '* ' + meta.emoji + '\n'
      + '_' + meta.desc + '_\n\nCoba: `.ai halo`'
    );
  } catch (err) {
    console.error('[aimode] error:', err.message);
    await ctx.reply('❌ Error: ' + err.message);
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

    // Prompt rekap = gaya sekretaris grup + persona aktif.
    // (Dulu ada titik koma salah sampai baris ini jadi kode mati.)
    const system =
      ai.systemFor(personaKey(ctx)) +
      ' Kamu sekarang jadi sekretaris grup. Rangkum percakapan berikut: ' +
      'sebut topik utama, siapa yang paling aktif, keputusan/rencana yang ' +
      'muncul, dan satu kalimat kesimpulan. Gaya tetap kocak tapi ringkas. ' +
      'Jangan menulis analisis atau draft, langsung keluarkan rangkuman.';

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
