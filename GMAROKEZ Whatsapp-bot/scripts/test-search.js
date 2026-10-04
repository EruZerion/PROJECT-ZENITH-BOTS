'use strict';

/**
 * Test untuk SEARCH & LOOKUP + GROUP TOOLS.
 * Jalankan: node scripts/test-search.js
 *
 * Offline (stub) secara default. Tambahkan --live untuk API sungguhan.
 */

const A = require('../src/lib/animeSearch');
const S = require('../src/lib/sholat');
const K = require('../src/lib/kamus');
const L = require('../src/commands/lookup');
const G = require('../src/commands/groupTools');
const GA = require('../src/commands/groupAdmin');
const SCH = require('../src/lib/scheduler');
const state = require('../src/lib/state');

let pass = 0;
let fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass += 1; console.log('  OK   ' + label); }
  else { fail += 1; console.log('  X    ' + label + (extra ? '  -> ' + extra : '')); }
}
const section = (t) => console.log('\n=== ' + t + ' ===');

function makeCtx(args, opts) {
  const o = opts || {};
  const out = [];
  const sent = [];
  return {
    out, sent,
    ctx: {
      sock: {
        sendMessage: async (jid, m) => { sent.push({ jid, msg: m }); if (m.text) out.push(m.text); },
        groupMetadata: async () => ({ participants: [
          { id: '628111@s.whatsapp.net', admin: 'admin' },
          { id: '628222@s.whatsapp.net' },
          { id: '628333@s.whatsapp.net' },
        ] }),
        profilePictureUrl: async () => null,
      },
      msg: o.msg || { message: {} },
      jid: o.jid || 'grup@g.us',
      isGroup: o.isGroup !== false,
      sender: o.sender || '628222@s.whatsapp.net',
      name: 'Tester',
      rawArgs: args || [],
      reply: async (c) => out.push(c),
    },
  };
}

/* ============================================================ */
section('1. ANIME: BERSIHKAN TEKS');

ok('buang <br>', A.cleanDesc('satu<br>dua') === 'satu\ndua', JSON.stringify(A.cleanDesc('satu<br>dua')));
ok('buang <b>', A.cleanDesc('<b>tebal</b>') === 'tebal');
ok('buang &quot;', A.cleanDesc('&quot;kata&quot;') === '"kata"');
ok('buang &amp;', A.cleanDesc('a &amp; b') === 'a & b');
ok('buang &#039;', A.cleanDesc('it&#039;s') === "it's");
ok('rapatkan baris kosong', !/\n{3,}/.test(A.cleanDesc('a\n\n\n\n\nb')));
ok('null aman', A.cleanDesc(null) === '');

section('2. ANIME: PILIH JUDUL');
ok('English punya prioritas', A.pickTitle({ english: 'EN', romaji: 'RO', native: 'JP' }) === 'EN');
ok('fallback romaji', A.pickTitle({ romaji: 'RO', native: 'JP' }) === 'RO');
ok('fallback native', A.pickTitle({ native: 'JP' }) === 'JP');
ok('tanpa judul aman', A.pickTitle(null) === 'Tanpa Judul');

section('3. ANIME: NORMALISASI ENTRI');
{
  const m = A.fromAnilist({
    id: 1, title: { romaji: 'Naruto', english: 'Naruto', native: 'ナルト' },
    averageScore: 80, episodes: 220, duration: 23, status: 'FINISHED',
    seasonYear: 2002, season: 'FALL', format: 'TV',
    genres: ['Action', 'Adventure'], popularity: 100,
    coverImage: { large: 'https://img/large.jpg' },
    description: 'Deskripsi <b>anime</b>.<br>Baris kedua.',
    studios: { nodes: [{ name: 'Pierrot' }] },
    trailer: { id: 'abc', site: 'youtube' },
    siteUrl: 'https://anilist.co/anime/20',
    nextAiringEpisode: { airingAt: 1, timeUntilAiring: 3600, episode: 221 },
  });
  ok('judul benar', m.title === 'Naruto', m.title);
  ok('skor 0-100', m.score === 80, String(m.score));
  ok('episode', m.episodes === 220);
  ok('status', m.status === 'FINISHED');
  ok('durasi episode', m.episodeDuration === 23);
  ok('genre jadi array', Array.isArray(m.genres) && m.genres.length === 2);
  ok('studio diambil', m.studio === 'Pierrot', m.studio);
  ok('trailer youtube', m.trailer === 'https://www.youtube.com/watch?v=abc', m.trailer);
  ok('sinopsis bersih', !/<[^>]+>/.test(m.synopsis), m.synopsis.slice(0, 40));
  ok('episode berikutnya', m.nextEpisode && m.nextEpisode.episode === 221);
  ok('source anilist', m.source === 'anilist');
}
{
  const m = A.fromAnilist({ id: 2, title: { romaji: 'X' }, trailer: { id: 'z', site: 'dailymotion' }, studios: { nodes: [] } });
  ok('trailer non-youtube diabaikan', m.trailer === null, String(m.trailer));
  ok('studio kosong jadi null', m.studio === null);
}

section('4. SHOLAT: BANTUAN TEKS');
ok('buang KOTA', S.stripPrefix('KOTA JAKARTA') === 'JAKARTA');
ok('buang KAB.', S.stripPrefix('KAB. BANDUNG') === 'BANDUNG');
ok('sudah bersih', S.stripPrefix('JAKARTA') === 'JAKARTA');
ok('null aman', S.stripPrefix(null) === '');
{
  const rows = S.wajib({ subuh: '04:22', dzuhur: '11:46', ashar: '14:50', maghrib: '17:50', isya: '18:59', imsak: '04:12' });
  ok('5 waktu wajib', rows.length === 5, String(rows.length));
  ok('nama waktu benar', rows[0][0] === 'Subuh' && rows[4][0] === 'Isya');
  ok('waktu ikut', rows[0][1] === '04:22');
  ok('imsak tidak masuk wajib', !rows.some((r) => r[0] === 'Imsak'));
}
ok('wajib filter kosong', S.wajib({ subuh: '04:22' }).length === 1);
ok('tanggal WIB format YYYY-MM-DD', /^\d{4}-\d{2}-\d{2}$/.test(S.todayWIB()), S.todayWIB());

section('5. KAMUS: KELAS KATA');
ok('nomina dipetakan', K.POS_PREFIX.Q7391292.code === 'n');
ok('verba dipetakan', K.POS_PREFIX.Q24905.code === 'v');
ok('adjektiva dipetakan', K.POS_PREFIX.Q3524167.code === 'adj');
ok('semua punya label', Object.values(K.POS_PREFIX).every((v) => Boolean(v.label)));
ok('semua punya emoji', Object.values(K.POS_PREFIX).every((v) => Boolean(v.emoji)));
ok('tidy buang CR', K.tidy('a\r\nb') === 'a\nb');

section('6. AFK: PER-CHAT');
{
  const S1 = '628999@s.whatsapp.net';
  const GRUP = 'afk-grup@g.us';
  const PM = 'afk-pm@s.whatsapp.net';

  G._setAfkKey(S1, GRUP, 'ke worship');
  ok('set di grup', Boolean(G._getAfkKey(S1, GRUP)));
  ok('reason tersimpan', G._getAfkKey(S1, GRUP).reason === 'ke worship');
  ok('TIDAK AFK di PM (per-chat)', G._getAfkKey(S1, PM) === null,
    JSON.stringify(G._getAfkKey(S1, PM)));
  ok('clear di grup', G._clearAfkKey(S1, GRUP) === true);
  ok('sudah tidak ada', G._getAfkKey(S1, GRUP) === null);
  ok('clear ulang = false', G._clearAfkKey(S1, GRUP) === false);

  ok('kunci AFK unik per chat',
    G._afkKey(S1, GRUP) !== G._afkKey(S1, PM));
  ok('grup jadi key apa adanya', G._afkKey(S1, GRUP).includes(GRUP));
  ok('PM dapat prefix pm:', G._afkKey(S1, PM).includes('pm:'));

  G._setAfkKey(S1, GRUP, 'x');
  ok('AFK ada sebelum kadaluwarsa', Boolean(G._getAfkKey(S1, GRUP)));
  ok('TTL 6 jam', G._AFK_TTL_MS === 6 * 60 * 60 * 1000, String(G._AFK_TTL_MS));
}

section('7. AFK: SINCE TEXT');
ok('baru saja', G._sinceText(Date.now()) === 'baru saja');
ok('menit', G._sinceText(Date.now() - 5 * 60 * 1000) === '5 menit lalu');
ok('jam', G._sinceText(Date.now() - 3 * 3600 * 1000) === '3 jam lalu');
ok('hari', G._sinceText(Date.now() - 2 * 86400 * 1000) === '2 hari lalu');

section('8. ANTILINK: DETEKSI POLA');
{
  ok('link grup invite', GA.hasGroupLink('join sini chat.whatsapp.com/ABCDEFGHIJKLMNOP'), 'harus true');
  ok('link grup lowercase', GA.hasGroupLink('chat.whatsapp.com/abcdefghijkl'));
  ok('link grup ada kapital', GA.hasGroupLink('CHAT.WHATSAPP.COM/ABCDEFGHIJKLMN'));
  ok('group.whatsapp.com', GA.hasGroupLink('group.whatsapp.com/xyz123'));
  ok('wa.me invite', GA.hasGroupLink('wa.me/abcdefghijklmnop'), 'harus true');
  ok('nomor HP biasa BUKAN link', !GA.hasGroupLink('wa.me/628123456789'), 'harus false');
  ok('teks biasa aman', !GA.hasGroupLink('halo semua apa kabar'));
  ok('URL lain aman', !GA.hasGroupLink('https://google.com'));
  ok('kosong aman', !GA.hasGroupLink(''));
  ok('null aman', !GA.hasGroupLink(null));
}

section('9. SCHEDULER');
ok('node-cron terpasang', SCH.isAvailable() === true);
{
  const p = SCH.cronExpr(7, 0);
  ok('cron expr 2 bagian', typeof p.minute === 'number' && typeof p.hour === 'number',
    JSON.stringify(p));
  ok('delta positif', p.deltaMinutes > 0, String(p.deltaMinutes));
  ok('delta <= 24 jam', p.deltaMinutes <= 1440, String(p.deltaMinutes));
  ok('label WIB', p.human === '07:00 WIB', p.human);
}
{
  const st = SCH.status();
  ok('status punya available', typeof st.available === 'boolean');
  ok('status punya active', typeof st.active === 'boolean');
  ok('status punya expr', 'expr' in st);
}
{
  const s2 = SCH.cronExpr(23, 30);
  ok('jam lain valid', s2.human === '23:30 WIB', s2.human);
}

/* ============================================================ */
section('10. COMMAND: VALIDASI INPUT');

(async () => {
  {
    const t = makeCtx([]);
    await L.anime(t.ctx);
    ok('.anime tanpa argumen = bantuan', t.out.join(' ').includes('Cari Anime'));
  }
  {
    const t = makeCtx([]);
    await L.kbbi(t.ctx);
    const txt = t.out.join(' ').toLowerCase();
    ok('.kbbi tanpa argumen = bantuan', txt.includes('arti kata'));
    ok('.kbbi jujur soal KBBI', txt.includes('wikipedia') || txt.includes('tidak punya api'));
  }
  {
    const t = makeCtx([]);
    await L.jadwalsholat(t.ctx);
    ok('.jadwalsholat tanpa argumen = bantuan', t.out.join(' ').includes('Jadwal Sholat'));
  }
  // Bersihkan sisa AFK dari run sebelumnya supaya test tidak bergantung.
  G._clearAfkKey('628222@s.whatsapp.net', 'grup@g.us');
  {
    const t = makeCtx([]);
    await G.afk(t.ctx);
    ok('.afk tanpa alasan = bantuan', t.out.join(' ').includes('Away From Keyboard'));
  }
  {
    const t = makeCtx(['ke worship']);
    await G.afk(t.ctx);
    ok('.afk dengan alasan', t.out.join(' ').includes('ke worship'));
  }
  {
    const t = makeCtx([], { isGroup: false });
    await G.hidetag(t.ctx);
    ok('.hidetag ditolak di PM', t.out.join(' ').includes('grup'));
  }
  {
    const t = makeCtx(['halo semua!']);
    await G.hidetag(t.ctx);
    const sent = t.sent.find((s) => s.msg && s.msg.mentions);
    ok('.hidetag mention semua', Boolean(sent));
    ok('.hidetag 3 anggota', sent && sent.msg.mentions.length === 3,
      sent ? String(sent.msg.mentions.length) : '0');
    ok('.hidetag nama tidak tampil di teks',
      sent && !/628111|628222|628333/.test(sent.msg.text));
  }
  {
    const t = makeCtx([], { msg: { message: { extendedTextMessage: {
      text: '.totag', contextInfo: { mentionedJid: ['628222@s.whatsapp.net'] },
    } } } });
    await G.totag(t.ctx);
    const sent = t.sent.find((s) => s.msg && s.msg.mentions);
    ok('.totag mention sebagian', sent && sent.msg.mentions.length === 1,
      sent ? String(sent.msg.mentions.length) : '0');
  }
  {
    const t = makeCtx([]);
    await G.totag(t.ctx);
    ok('.totag tanpa mention = bantuan', t.out.join(' ').includes('Tag Sebagian'));
  }
  {
    const t = makeCtx([]);
    await GA.welcomer(t.ctx);
    ok('.welcomer tanpa argumen = status', t.out.join(' ').includes('Welcomer'));
  }
  {
    const t = makeCtx(['on']);
    await GA.welcomer(t.ctx);
    ok('.welcomer on', t.out.join(' ').includes('aktif'));
  }
  {
    const t = makeCtx([]);
    await GA.antilink(t.ctx);
    ok('.antilink tanpa argumen = status', t.out.join(' ').includes('Anti Link'));
  }
  {
    const t = makeCtx(['on']);
    await GA.antilink(t.ctx);
    ok('.antilink on', t.out.join(' ').includes('aktif'));
  }
  {
    const t = makeCtx(['set', '99']);
    await GA.antilink(t.ctx);
    ok('.antilink set di luar jangkauan ditolak', t.out.join(' ').includes('1 sampai 10'));
  }

  section('11. CARD ANIME');
  {
    const card = L._buildAnimeCard({
      title: 'Cowboy Bebop', titleNative: 'CowboyBebopJP',
      score: 86, episodes: 26, status: 'FINISHED',
      year: 1998, season: 'SPRING', format: 'TV', episodeDuration: 24,
      studio: 'Sunrise', genres: ['Action', 'Drama'],
      synopsis: 'Cerita Originally.', url: 'https://anilist.co/anime/1',
      trailer: 'https://youtube.com/x', source: 'anilist',
    });
    ok('judul tampil', card.includes('Cowboy Bebop'));
    ok('judul native tampil', card.includes('CowboyBebopJP'));
    ok('skor jadi 8.6/10', card.includes('8.6/10'), card.split('\n')[1]);
    ok('episode tampil', card.includes('26'));
    ok('status diterjemahkan', card.includes('Selesai'));
    ok('musim diterjemahkan', card.includes('Spring'));
    ok('studio tampil', card.includes('Sunrise'));
    ok('sinopsis tampil', card.includes('Cerita'));
    ok('link tampil', card.includes('anilist.co'));
    ok('sumber disebut', card.includes('AniList'));
    ok('card < 1500 char', card.length < 1500, String(card.length));
  }
  ok('status RELEASING', L._statusID('RELEASING') === 'Sedang tayang');
  ok('status CANCELLED', L._statusID('CANCELLED') === 'Dibatalkan');
  ok('status tak dikenal apa adanya', L._statusID('APACHE') === 'APACHE');

  section('12. LISTERASI');
  const commands = require('../src/commands');
  const NEWCMDS = ['anime', 'kbbi', 'jadwalsholat', 'afk', 'hidetag',
    'totag', 'welcomer', 'antilink'];
  for (const k of NEWCMDS) {
    ok('.' + k + ' terdaftar', typeof commands[k] === 'function');
  }
  ok('alias manga', typeof commands.manga === 'function');
  ok('alias arti', typeof commands.arti === 'function');
  ok('alias sholat', typeof commands.sholat === 'function');
  ok('alias welcome', typeof commands.welcome === 'function');

  {
    const t = makeCtx([]);
    await commands.menu(t.ctx);
    const m = t.out.join('\n');
    ok('menu punya CARI & INFO', m.includes('CARI & INFO'));
    ok('menu punya GRUP TOOLS', m.includes('GRUP TOOLS'));
    for (const c2 of ['anime', 'kbbi', 'jadwalsholat', 'afk', 'hidetag',
      'welcomer', 'antilink']) {
      ok('menu menyebut .' + c2, m.includes('*.' + c2 + '*'));
    }
    // Menu dipecah jadi beberapa pesan; cek tiap pesan, bukan total.
    ok('semua pesan menu < 3800', t.out.every((x) => x.length < 3800),
      'total ' + m.length + ' dalam ' + t.out.length + ' pesan: '
      + t.out.map((x) => x.length).join(', '));
    ok('menu jadi > 1 pesan', t.out.length > 1, String(t.out.length));
  }

  section('13. KODE BERSIH');
  const fs = require('fs');
  const pm = require('path');
  const read = (f) => fs.readFileSync(pm.join(__dirname, '..', f), 'utf8');
  const FILES = [
    'src/lib/animeSearch.js', 'src/lib/sholat.js', 'src/lib/kamus.js',
    'src/lib/scheduler.js', 'src/commands/lookup.js',
    'src/commands/groupTools.js', 'src/commands/groupAdmin.js',
  ];
  for (const f of FILES) {
    ok(f + ' tanpa file sementara',
      !/tmp\/|\.tmp['"]|mkdtemp|tempfile/i.test(read(f)));
  }
  ok('tidak ada ffmpeg di kode baru',
    !FILES.some((f) => /ffmpeg|fluent-ffmpeg/.test(read(f))));

  const idx = read('index.js');
  ok('index.js punya listener welcomer', /groupAdmin\.handleParticipantUpdate/.test(idx));
  ok('index.js punya listener antilink', /groupAdmin\.handleMessage/.test(idx));
  ok('index.js nyalakan scheduler', /scheduler\.start\(sock\)/.test(idx));
  ok('index.js punya auto-un-AFK', /Auto-un-AFK/.test(idx));

  console.log('\n' + '='.repeat(60));
  console.log('  SEARCH TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(60));

  if (process.argv.includes('--live')) {
    console.log('\n=== 14. LIVE ===');
    try {
      const r = await A.searchAnime('Cowboy Bebop');
      ok('live: anime ketemu', r.found === true, r.reason);
      if (r.found) console.log('       ' + r.track.title + ' | skor '
        + r.track.score + ' | ' + r.track.status);
    } catch (e) { fail += 1; console.log('  X anime:', e.message); }

    try {
      const r = await S.getJadwal('jakarta');
      ok('live: jadwal ketemu', r.ok === true, r.reason);
      if (r.ok) console.log('       ' + r.city.name + ' | subuh '
        + r.jadwal.subuh + ' | isya ' + r.jadwal.isya);
    } catch (e) { fail += 1; console.log('  X sholat:', e.message); }

    try {
      const r = await K.defineWord('air');
      ok('live: kamus ketemu', r.ok === true, r.reason);
      if (r.ok) console.log('       ' + r.word + ' | '
        + (r.pos ? r.pos.label : 'tanpa kelas kata'));
    } catch (e) { fail += 1; console.log('  X kamus:', e.message); }

    console.log('\n  SETELAH LIVE: ' + pass + ' lulus, ' + fail + ' gagal');
  }

  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  process.exit(1);
});
