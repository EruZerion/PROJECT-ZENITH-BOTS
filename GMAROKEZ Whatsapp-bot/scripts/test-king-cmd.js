'use strict';

/**
 * Regression end-to-end: output perintah .king dirender dengan benar,
 * dengan ctx tiruan (tidak butuh koneksi WhatsApp).
 * Jalankan: node scripts/test-king-cmd.js
 */

const path = require('path');
const ROOT = path.join(__dirname, '..');
const store = require(path.join(ROOT, 'src/games/kingStore'));
const king = require(path.join(ROOT, 'src/games/king'));

let pass = 0;
let fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FAIL ' + n); } };

const G = '120363000000000000@g.us';

function mockCtx(sender, name, args) {
  const out = { text: '', mentions: [] };
  return {
    jid: G,
    isGroup: true,
    sender,
    name,
    rawArgs: args || [],
    lower: (args || []).join(' ').toLowerCase(),
    user: { coins: 500 },
    sock: {
      sendMessage: async (jid, payload) => {
        out.text = payload.text || '';
        out.mentions = payload.mentions || [];
        return out;
      },
    },
    reply: async (t) => { out.text = t; return out; },
    getSession: () => null,
    setSession: () => {},
    patchSession: () => {},
    clearSession: () => {},
    _out: out,
  };
}

console.log('\n=== KING COMMAND ===');

/* --- registrasi game --- */
{
  const games = require(path.join(ROOT, 'src/games'));
  const found = games.find((g) => g.name === 'king');
  ok('game king terdaftar di registry', !!found);
  ok('alias raja & kerajaan ada', found && found.aliases.includes('raja') && found.aliases.includes('kerajaan'));
  ok('groupOnly = true', found && found.groupOnly === true);
  ok('punya execute', found && typeof found.execute === 'function');
}

/* --- .king di chat pribadi ditolak --- */
(async () => {
  {
    const c = mockCtx('628111', 'Andi', []);
    c.isGroup = false;
    await king.execute(c);
    ok('chat pribadi ditolak dengan pesan ramah', /grup/i.test(c._out.text));
  }

  /* --- .king join --- */
  store.reset(G);
  {
    const c = mockCtx('628111', 'Andi', ['join']);
    await king.execute(c);
    ok('.king join memberi bonus', /Bergabung/.test(c._out.text) && /\+20 poin/.test(c._out.text));
    ok('mention beneran ke pemanggil', c._out.mentions.includes('628111'));
  }

  /* --- join kedua kali --- */
  {
    const c = mockCtx('628111', 'Andi', ['join']);
    await king.execute(c);
    ok('join ulang tidak memberi bonus lagi', /sudah tercatat/.test(c._out.text));
  }

  /* --- .king daily --- */
  {
    const c = mockCtx('628111', 'Andi', ['daily']);
    await king.execute(c);
    ok('.king daily memberi upeti', /Upeti harian/.test(c._out.text));
  }
  {
    const c = mockCtx('628111', 'Andi', ['daily']);
    await king.execute(c);
    ok('daily kedua ditolak', /Sudah klaim/.test(c._out.text));
  }

  /* --- .king top --- */
  {
    const c = mockCtx('628111', 'Andi', ['top']);
    await king.execute(c);
    ok('.king top menampilkan warga', /WARGA TERATAS/.test(c._out.text) && /Andi/.test(c._out.text));
  }

  /* --- .king siapa tanpa raja --- */
  {
    store.reset(G);
    const c = mockCtx('628111', 'Andi', ['siapa']);
    await king.execute(c);
    ok('.king siapa saat takhta kosong', /Belum ada raja/.test(c._out.text));
  }

  /* --- jadi raja, lalu .king siapa men-tag dia --- */
  {
    store.reset(G);
    store.join(G, '628111', 'Andi');
    for (let i = 0; i < 10; i++) store.onMessage(G, '628111', 'Andi');
    const c = mockCtx('628222', 'Budi', ['siapa']);
    await king.execute(c);
    ok('.king siapa menyebut raja', /RAJA GRUP/.test(c._out.text) && /Andi/.test(c._out.text));
    ok('mention ke raja', c._out.mentions.some((m) => m.startsWith('628111')));
  }

  /* --- status menampilkan dirinya sebagai raja --- */
  {
    const c = mockCtx('628111', 'Andi', []);
    await king.execute(c);
    ok('.king status pakai sub-perintah default', /RAJA GRUP/.test(c._out.text));
    ok('raja melihat dirinya bercorak', /INDAH KAU RAJA/.test(c._out.text));
  }

  /* --- .king riwayat --- */
  {
    const c = mockCtx('628111', 'Andi', ['riwayat']);
    await king.execute(c);
    ok('.king riwayat kosong = pesan jelas', /Belum ada riwayat/.test(c._out.text));
  }

  /* --- SUB-command tak dikenal jatuh ke status --- */
  {
    const c = mockCtx('628111', 'Andi', ['ngawur']);
    await king.execute(c);
    ok('sub-perintah asing jatuh ke status', /RAJA GRUP/.test(c._out.text));
  }

  /* --- help --- */
  {
    const c = mockCtx('628111', 'Andi', ['help']);
    await king.execute(c);
    const t = c._out.text;
    ok('.king help menjelaskan cara main', /CARA MAIN/.test(t));
    ok('help menyebut aturan minimal pesan', /Minimal \*10\* pesan/.test(t) || /10 \* pesan/.test(t));
    ok('help menyebut decay', /decay|twirkis|dipotong/i.test(t));
  }

  /* --- balance。数 yang tampil sesuai store --- */
  {
    const c = mockCtx('628111', 'Andi', ['help']);
    await king.execute(c);
    ok('help memakai angka BALANCE',
      c._out.text.includes('+' + store.BALANCE.POINTS_PER_MESSAGE + '/pesan')
      && c._out.text.includes(store.BALANCE.DECAY_PERCENT + '%'));
  }

  /* --- tidak ada karakter aneh / tidak ada kata asing --- */
  {
    const c = mockCtx('628111', 'Andi', ['help']);
    await king.execute(c);
    const aneh = c._out.text.match(/[\u4E00-\u9FFF\u3040-\u30FF]/g);
    ok('tidak ada karakter CJK di output', !aneh);
  }

  store._flush();
  console.log('\n=== KING CMD: ' + pass + ' passed, ' + fail + ' failed ===\n');
  process.exit(fail ? 1 : 0);
})();
