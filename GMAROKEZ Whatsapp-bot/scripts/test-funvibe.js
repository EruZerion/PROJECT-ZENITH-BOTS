'use strict';

/**
 * Test FUN & VIBE: nge-tag beneran + variasi per orang.
 * Jalankan: node scripts/test-funvibe.js
 */

const fv = require('../src/commands/funVibe');
const commands = require('../src/commands');

let pass = 0;
let fail = 0;
const ok = (l, c, e) => {
  if (c) { pass += 1; console.log('  OK   ' + l); }
  else { fail += 1; console.log('  X    ' + l + (e ? '  -> ' + e : '')); }
};
const section = (t) => console.log('\n=== ' + t + ' ===');

/** ctx dengan mention. */
function ctxMention(mentionJid) {
  const out = [];
  return {
    out,
    ctx: {
      isGroup: true,
      jid: 'grup@g.us',
      sender: '628999@s.whatsapp.net',
      name: 'Raka',
      rawArgs: [],
      msg: {
        key: { remoteJid: 'grup@g.us' },
        message: {
          extendedTextMessage: {
            text: '.rate',
            contextInfo: {
              stanzaId: 'X',
              participant: mentionJid,
              mentionedJid: [mentionJid],
            },
          },
        },
      },
      sock: { sendMessage: async (j, m) => { out.push(m); } },
      reply: async (t) => { out.push({ text: t }); },
    },
  };
}

/** ctx tanpa target (fallback ke diri sendiri). */
function ctxKosong() {
  const out = [];
  return {
    out,
    ctx: {
      isGroup: true,
      jid: 'grup@g.us',
      sender: '628999@s.whatsapp.net',
      name: 'Raka',
      rawArgs: [],
      msg: { key: { remoteJid: 'grup@g.us' }, message: {} },
      sock: { sendMessage: async (j, m) => { out.push(m); } },
      reply: async (t) => { out.push({ text: t }); },
    },
  };
}

const TEKS = (o) => o.map((x) => x.text || '').join('\n');

const CMDS = ['cekkhodam', 'rate', 'redflag', 'ciuman', 'cake'];

(async () => {
  section('1. SEMUA PERINTAH ADA DI REGISTRY');
  for (const k of [...CMDS, 'roastwa', 'brat']) {
    ok('.' + k + ' terdaftar', typeof commands[k] === 'function');
  }

  section('2. MENTION BENERAN DI-KIRIM');
  for (const nama of CMDS) {
    const c = ctxMention('628111@s.whatsapp.net');
    await fv[nama](c.ctx);
    const pesan = c.out[0];
    ok('.' + nama + ' kirim mention',
      Array.isArray(pesan.mentions) && pesan.mentions.includes('628111@s.whatsapp.net'),
      JSON.stringify(pesan.mentions));
    ok('.' + nama + ' tulis @tag di teks',
      pesan.text.includes('@628111'), pesan.text.slice(0, 60));
  }

  section('3. TANPA TARGET -> FALLBACK KE DIRI SENDIRI');
  for (const nama of CMDS) {
    const c = ctxKosong();
    await fv[nama](c.ctx);
    const pesan = c.out[0];
    ok('.' + nama + ' fallback mention diri sendiri',
      Array.isArray(pesan.mentions) && pesan.mentions.includes('628999@s.whatsapp.net'),
      JSON.stringify(pesan.mentions));
  }

  section('4. RESOLVE TARGET');
  {
    const a = fv._resolveTarget(ctxMention('628111@s.whatsapp.net').ctx);
    ok('mention jadi sumber', a.sumber === 'mention', a.sumber);
    ok('jid terbaca', a.jid === '628111@s.whatsapp.net', a.jid);

    const b = fv._resolveTarget(ctxKosong().ctx);
    ok('kosong -> diri sendiri', b.sumber === 'diri-sendiri', b.sumber);
    ok('nama dipakai sebagai fallback', b.nama === 'Raka', b.nama);

    const c = ctxKosong();
    c.ctx.rawArgs = ['Budi'];
    const d = fv._resolveTarget(c.ctx);
    ok('teks jadi sumber', d.sumber === 'teks', d.sumber);
    ok('teks tanpa JID tidak nge-mention', d.mentions.length === 0);
    ok('tag teks tetap tampil', fv._tag(d) === 'Budi', fv._tag(d));
  }

  section('5. KONSISTENSI (orang sama = hasil sama)');
  {
    for (const nama of CMDS) {
      const a = ctxMention('628999@s.whatsapp.net');
      const b = ctxMention('628999@s.whatsapp.net');
      await fv[nama](a.ctx);
      await fv[nama](b.ctx);
      ok('.' + nama + ' konsisten untuk orang yang sama',
        TEKS(a.out) === TEKS(b.out));
    }
  }

  section('6. VARIASI (orang beda = hasil beda)');
  {
    for (const nama of CMDS) {
      const hasil = [];
      for (const o of ['628111', '628222', '628333', '628444', '628555']) {
        const c = ctxMention(o + '@s.whatsapp.net');
        await fv[nama](c.ctx);
        hasil.push(TEKS(c.out));
      }
      const unik = new Set(hasil).size;
      ok('.' + nama + ' punya variasi', unik >= 3, unik + '/5 unik');
    }
  }

  section('6b. VARIASI DALAM SATU ORANG');
  {
    //struk bar harus beda berdasarkan skor
    const skor = new Set();
    for (let i = 0; i < 40; i++) {
      const c = ctxMention('628' + String(100 + i) + '@s.whatsapp.net');
      await fv.rate(c.ctx);
      const m = TEKS(c.out).match(/\*(\d+) \/ 100\*/);
      if (m) skor.add(m[1]);
    }
    ok('.rate menghasilkan banyak skor berbeda', skor.size >= 20,
      skor.size + ' nilai unik dari 40 target');
  }

  section('7. RATE: BAND SESUAI SKOR');
  {
    const B = fv._RATE_BANDS;
    let lengkap = true;
    let overlap = false;
    for (let s = 0; s <= 100; s++) {
      if (!B.find((b) => s >= b.min && s <= b.max)) lengkap = false;
    }
    for (let i = 1; i < B.length; i++) {
      if (B[i].min <= B[i - 1].max) overlap = true;
    }
    ok('semua skor 0-100 punya band', lengkap);
    ok('tidak ada band overlap', !overlap);
    ok('band urut naik', B.every((b, i) => i === 0 || b.min > B[i - 1].min));

    // Cek label benar-benar cocok dengan skor.
    let salah = 0;
    for (let i = 0; i < 30; i++) {
      const c = ctxMention('628' + String(200 + i) + '@s.whatsapp.net');
      await fv.rate(c.ctx);
      const t = TEKS(c.out);
      const sk = Number((t.match(/\*(\d+) \/ 100\*/) || [])[1]);
      const label = (t.match(/\*(LEGENDARY|ELITE|BAGUS|CUKUP|BISA DITOLERANSI|RIBEK)\*/) || [])[1];
      const expect = B.find((b) => sk >= b.min && sk <= b.max);
      if (!expect || !expect.label.includes('*' + label + '*')) salah += 1;
    }
    ok('label selalu cocok dengan skor', salah === 0, salah + ' salah dari 30');
  }

  section('8. ISI PESAN');
  {
    const specs = [
      ['cekkhodam', ['KHODAM', 'AURA', 'TARGET']],
      ['rate', ['SKOR', 'RATING', 'NAMA']],
      ['redflag', ['SKOR', 'VERDICT', 'TARGET']],
      ['ciuman', ['CIUMAN TERKIRIM', 'TARGET']],
      ['cake', ['KUE DATANG', 'TARGET']],
    ];
    for (const [nama, wajib] of specs) {
      const c = ctxMention('628111@s.whatsapp.net');
      await fv[nama](c.ctx);
      const t = TEKS(c.out);
      for (const w of wajib) {
        ok('.' + nama + ' memuat "' + w + '"', t.includes(w));
      }
      ok('.' + nama + ' ada petunjuk cara pakai', /Ketik `\./.test(t));
      ok('.' + nama + ' tidak ada undefined', !t.includes('undefined'));
    }
  }

  section('9. PESAN TIDAK KELAMPARU BAWAH');
  {
    for (const nama of CMDS) {
      const c = ctxMention('628111@s.whatsapp.net');
      await fv[nama](c.ctx);
      const t = TEKS(c.out);
      ok('.' + nama + ' < 1500 karakter', t.length < 1500, String(t.length));
    }
  }

  section('10. TIDAK BOCOR KARAKTER ASING');
  {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'commands', 'funVibe.js'), 'utf8');
    const bad = src.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g);
    ok('tidak ada karakter CJK di source', !bad, bad ? [...new Set(bad)].join(' ') : '');
  }

  console.log('\n' + '='.repeat(60));
  console.log('  FUN & VIBE TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(60));
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => {
  console.error('FATAL:', e.message, e.stack);
  process.exit(1);
});
