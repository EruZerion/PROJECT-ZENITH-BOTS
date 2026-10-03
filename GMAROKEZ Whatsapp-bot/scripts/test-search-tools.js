'use strict';

/**
 * Test untuk SEARCH TOOLS (.deal .game .resep .manga .manhwa .sauce .spec)
 * Jalankan:        node scripts/test-search-tools.js
 * Dengan API live: node scripts/test-search-tools.js --live
 */

const ss = require('../src/lib/searchScraper');
const st = require('../src/commands/searchTools');

let pass = 0;
let fail = 0;
const ok = (l, c, e) => {
  if (c) { pass += 1; console.log('  OK   ' + l); }
  else { fail += 1; console.log('  X    ' + l + (e ? '  -> ' + e : '')); }
};
const section = (t) => console.log('\n=== ' + t + ' ===');

function makeCtx(args, opts) {
  const o = opts || {};
  const out = [];
  return {
    out,
    ctx: {
      sock: { sendMessage: async (jid, m) => out.push(m) },
      msg: o.msg || { message: {} },
      jid: o.jid || 'grup@g.us',
      isGroup: true,
      sender: '628999@s.whatsapp.net',
      name: 'Tester',
      rawArgs: args || [],
      reply: async (t) => out.push({ text: t }),
    },
  };
}
const textOf = (out) => out.map((x) => x.text || '').join('\n');

/* ============================================================ */
section('1. VALIDASI INPUT (tanpa jaringan)');

(async () => {
  const t1 = makeCtx([]);
  await st.deal(t1.ctx);
  ok('.deal kosong -> cara pakai', textOf(t1.out).includes('Cara pakai'));
  ok('.deal kosong -> ada contoh', textOf(t1.out).includes('.deal'));

  const t2 = makeCtx([]);
  await st.game(t2.ctx);
  ok('.game kosong -> cara pakai', textOf(t2.out).includes('Cara pakai'));

  const t3 = makeCtx([]);
  await st.resep(t3.ctx);
  ok('.resep kosong -> cara pakai', textOf(t3.out).includes('Cara pakai'));
  ok('.resep jujur soal/TheMealDB', textOf(t3.out).includes('TheMealDB'));

  const t4 = makeCtx([]);
  await st.manga(t4.ctx);
  ok('.manga kosong -> cara pakai', textOf(t4.out).includes('Cara pakai'));

  const t5 = makeCtx([]);
  await st.manhwa(t5.ctx);
  ok('.manhuaş kosong -> cara pakai', textOf(t5.out).includes('Cara pakai'));

  const t6 = makeCtx([]);
  await st.sauce(t6.ctx);
  ok('.sauce tanpa reply -> cara pakai', textOf(t6.out).includes('Reply'));
  ok('.sauce jelas harus reply', textOf(t6.out).includes('.sauce'));

  const t7 = makeCtx([]);
  await st.spec(t7.ctx);
  const s7 = textOf(t7.out);
  ok('.spec jujur dimatikan', s7.includes('sengaja dimatikan'));
  ok('.spec jelas alasan (GSMArena)', s7.includes('GSMArena'));
  ok('.spec kasih jalan keluar', s7.includes('.ai'));

  section('2. PESAN KOSONG DARI SCRAPER');
  ok('gameDeals("") ditolak',
    (await ss.gameDeals('')).reason === 'empty');
  ok('recipe("") ditolak',
    (await ss.recipe('')).reason === 'empty');
  ok('manga("") ditolak',
    (await ss.manga('')).reason === 'empty');
  ok('sauce("") ditolak',
    (await ss.sauceByUrl('')).reason === 'empty');
  ok('phoneSpec selalu notavailable',
    (await ss.phoneSpec('apa saja')).reason === 'notavailable');

  section('3. CACHE');
  ss.clearCache();
  ok('cache kosong setelah clear', ss.cacheStats().size === 0);
  await ss.recipe('carbonara');
  const s1 = ss.cacheStats().size;
  ok('cache terisi setelah request', s1 > 0, String(s1));
  await ss.recipe('carbonara');
  ok('cache tidak bertambah untuk query sama',
    ss.cacheStats().size === s1, String(ss.cacheStats().size));
  ok('cache punya batas', ss.cacheStats().max === 120);
  ss.clearCache();

  section('4. FORMAT KOTAK');
  const box = st._box;
  const b = box('JUDUL', ['baris 1', 'baris 2']);
  ok('kotak punya atas', b.includes('╭━━━ JUDUL ━━━╮'));
  ok('kotak punya bawah', b.includes('╰────────────────────'));
  const bn = box('J', ['a'], 'CATATAN');
  ok('note tampil di bawah kotak', bn.indexOf('CATATAN') > bn.indexOf('╰──'));
  const bf = box('J', ['a'], null, 'HINT');
  ok('fungsi tetap jalan tanpa note', typeof bf === 'string' && bf.length > 0);

  const f = st._foot('ketik .deal elden ring');
  ok('foot punya langkah lanjut', f.includes('Lanjut'));
  ok('foot menyebut perintah konkret', f.includes('.deal elden ring'));

  section('5. PETUNJUK "LANJUT" DI SETIAP COMMAND');
  const wajib = ['deal', 'game', 'resep', 'manga', 'sauce', 'spec'];
  for (const k of wajib) {
    const t = makeCtx([]);
    await st[k](t.ctx);
    const s = textOf(t.out);
    ok('.' + k + ' punya petunjuk',
      s.includes('Lanjut') || s.includes('Cara pakai') || s.includes(' alternately')
      || s.includes(' alternatively'), s.slice(0, 60));
  }

  section('6. LISTERASI');
  const commands = require('../src/commands');
  for (const k of ['deal', 'game', 'resep', 'recipe', 'manga', 'manhwa',
    'comic', 'sauce', 'spec', 'gsm']) {
    ok('.' + k + ' terdaftar', typeof commands[k] === 'function');
  }

  section('7. YANG SENGAJA TIDAK DIBUAT');
  {
    const fs = require('fs');
    const src = fs.readFileSync(
      require('path').join(__dirname, '..', 'src', 'commands', 'searchTools.js'), 'utf8');
    ok('tidak ada fetch langsung (semua lewat scraper)',
      !/\bfetch\(/.test(src), 'ada fetch di controller');
    ok('tidak ada key API hardcoded',
      !/[a-f0-9]{32,}/.test(src), 'ada string mirip key');
    for (const name of ['TMDB', 'OMDb', 'RAWG', 'Unsplash', 'SauceNAO', 'Jikan']) {
      ok('tidak ada stub API mati: ' + name,
        !new RegExp('async function ' + name).test(src));
    }
  }
  {
    // pinterest/unsplash tidak dibangun -> tidak boleh ada stub-nya
    const scraper = require('../src/lib/searchScraper');
    ok('scraper tidak punya wallpaper/pin',
      typeof scraper.wallpaper === 'undefined' && typeof scraper.pin === 'undefined');
  }

  console.log('\n' + '='.repeat(60));
  console.log('  SEARCH TOOLS TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(60));

  /* ============================================================ */
  if (process.argv.includes('--live')) {
    section('8. LIVE');
    try { process.loadEnvFile('.env'); } catch (_) { /* ignore */ }

    const d = await ss.gameDeals('hades');
    ok('live: .deal', d.ok === true, d.reason + ' ' + (d.detail || ''));
    if (d.ok) {
      console.log('       ' + d.deals[0].title + ' $' + d.deals[0].sale
        + ' dari $' + d.deals[0].normal + ' (' + d.deals[0].store + ')');
      ok('live: harga masuk akal', d.deals[0].sale <= d.deals[0].normal);
      ok('live: ada link', typeof d.deals[0].link === 'string');
    }

    const r = await ss.recipe('carbonara');
    ok('live: .resep', r.ok === true, r.reason);
    if (r.ok) {
      console.log('       ' + r.title + ' - ' + r.ingredients.length
        + ' bahan, ' + r.steps.length + ' langkah');
      ok('live: bahan tidak kosong', r.ingredients.length > 0);
      ok('live: langkah tidak kosong', r.steps.length > 0);
    }

    const m = await ss.manga('one piece');
    ok('live: .manga', m.ok === true, m.reason);
    if (m.ok) {
      console.log('       ' + m.results[0].title + ' (' + m.results[0].status + ')');
      ok('live: judul bukan "Tanpa judul"',
        m.results[0].title !== 'Tanpa judul', m.results[0].title);
      ok('live: ada cover', Boolean(m.results[0].cover));
    }

    const t = await ss.sauceByUrl('https://cdn.myanimelist.net/images/anime/6/73245.jpg');
    ok('live: .sauce', t.ok === true, t.reason);
    if (t.ok) console.log('       ' + t.title + ' ep' + t.episode);

    const g = await ss.gameInfo('hollow knight');
    ok('live: .game judul benar',
      g.ok && /hollow/i.test(g.title), g.reason);

    console.log('\n  SETELAH LIVE: ' + pass + ' lulus, ' + fail + ' gagal');
  }

  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  process.exit(1);
});