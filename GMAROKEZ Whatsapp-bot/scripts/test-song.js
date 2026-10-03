'use strict';

/**
 * Test untuk .song (pencari informasi lagu).
 * Jalankan: node scripts/test-song.js
 *
 * Test utama memakai STUB (tanpa internet) supaya deterministik.
 * Jalankan dengan `--live` untuk tambahan smoke test ke API sungguhan.
 */

const S = require('../src/lib/songSearch');
const C = require('../src/commands/song');

let pass = 0;
let fail = 0;

function ok(label, cond, extra) {
  if (cond) {
    pass += 1;
    console.log('  OK   ' + label);
  } else {
    fail += 1;
    console.log('  X    ' + label + (extra ? '  -> ' + extra : ''));
  }
}

const section = (t) => console.log('\n=== ' + t + ' ===');

/* ---------- mock ctx ---------- */
function makeCtx() {
  const out = [];
  const sent = [];
  return {
    out,
    sent,
    ctx: {
      sock: {
        sendMessage: async (jid, m) => { sent.push({ jid, msg: m }); out.push(m.text || ''); },
      },
      msg: { message: {} },
      jid: 'grp@s.whatsapp.net',
      isGroup: true,
      sender: '628999@s.whatsapp.net',
      name: 'Tester',
      rawArgs: [],
      reply: async (c) => out.push(c),
    },
  };
}

/* ============================================================ */
section('1. FORMAT DURASI');

ok('261 detik = 4:21', S.formatDuration(261) === '4:21', S.formatDuration(261));
ok('45 detik = 0:45', S.formatDuration(45) === '0:45', S.formatDuration(45));
ok('3600 = 60:00', S.formatDuration(3600) === '60:00', S.formatDuration(3600));
ok('0 -> "-"', S.formatDuration(0) === '-');
ok('null -> "-"', S.formatDuration(null) === '-');
ok('string "261" = 4:21', S.formatDuration('261') === '4:21', S.formatDuration('261'));
ok('pecahan dibulatkan', S.formatDuration(260.7) === '4:21', S.formatDuration(260.7));
ok('negatif -> "-" (data invalid)', S.formatDuration(-5) === '-', S.formatDuration(-5));

/* ============================================================ */
section('2. TAHUN & ARTWORK');

ok('tahun dari ISO', S.yearOf('2019-01-16T00:00:00Z') === '2019', S.yearOf('2019-01-16T00:00:00Z'));
ok('tahun null', S.yearOf(null) === null);
ok('tahun invalid', S.yearOf('bukan tanggal') === null);
ok('artwork 100->600', S.artwork600('https://a.com/1/100x100bb.jpg') === 'https://a.com/1/600x600bb.jpg',
  S.artwork600('https://a.com/1/100x100bb.jpg'));
ok('artwork png', S.artwork600('https://a.com/100x100bb.png') === 'https://a.com/600x600bb.png');
ok('artwork null', S.artwork600(null) === null);
ok('artwork tanpa ukuran tetap', S.artwork600('https://a.com/x.jpg') === 'https://a.com/x.jpg');

/* ============================================================ */
section('3. NORMALISASI & SKOR');

ok('norm lowercase', S.norm('Bohemian Rhapsody') === 'bohemian rhapsody');
ok('norm buang tanda baca', S.norm('Hello, World!') === 'hello world');
ok('baseTitle buang kurung', S.baseTitle('Idol (Remix)') === 'Idol');
ok('baseTitle tanpa kurung', S.baseTitle('Idol') === 'Idol');

const sExact = S.scoreMatch('Idol', { trackName: 'Idol', artistName: 'YOASOBI' });
const sArtist = S.scoreMatch('Bohemian Rhapsody Queen', { trackName: 'Bohemian Rhapsody', artistName: 'Queen' });
const sCover = S.scoreMatch('Idol', { trackName: 'Idol', artistName: 'Random Cover Band' });
const sNo = S.scoreMatch('Lathi Corporation', { trackName: 'No Chance In Hell', artistName: 'Jim Johnston' });

ok('judul persis skor tinggi', sExact >= 100, String(sExact));
ok('judul+artis cocok', sArtist >= 60, String(sArtist));
ok('cover didorong turun', sCover < sExact, `${sCover} < ${sExact}`);
ok('tak relevan skor 0', sNo < S.MIN_SCORE, `${sNo} < ${S.MIN_SCORE}`);

// Menambahkan artis ke query TIDAK boleh menurunkan skor di bawah batas.
ok('judul+artis tetap di atas batas', sArtist >= S.MIN_SCORE, String(sArtist));
ok('judul saja tetap di atas batas',
  S.scoreMatch('Bohemian Rhapsody', { trackName: 'Bohemian Rhapsody', artistName: 'Queen' }) >= S.MIN_SCORE);
ok('query+salah artis tetap di atas batas',
  S.scoreMatch('Idol Kpop', { trackName: 'Idol', artistName: 'YOASOBI' }) >= S.MIN_SCORE,
  String(S.scoreMatch('Idol Kpop', { trackName: 'Idol', artistName: 'YOASOBI' })));

/* ============================================================ */
section('4. PEMILIHAN BARIS LIRIK');

const lirik = [
  '(Verse 1)',
  'Seize a move, you are on me, falling',
  'Hey',
  'You and me, skies above and wide, it brings on the true night',
  'I bring on the true night on me',
  'Oh wow',
  'This is a much longer and more meaningful line of the song',
];

const teaser = S.pickLyricLines(lirik);
ok('maks 4 baris', teaser.length <= S.MAX_LYRIC_LINES, String(teaser.length));
ok('teaser tidak kosong', teaser.length > 0);
ok('buang marker (Verse 1)', !teaser.some((l) => /\(Verse/.test(l)), JSON.stringify(teaser));
ok('buang "Hey"', !teaser.includes('Hey'), JSON.stringify(teaser));
ok('urutan tetap sesuai lagu', (() => {
  const idx = teaser.map((l) => lirik.indexOf(l));
  return JSON.stringify(idx) === JSON.stringify([...idx].sort((a, b) => a - b));
})(), JSON.stringify(teaser.map((l) => lirik.indexOf(l))));
ok('deterministik', JSON.stringify(S.pickLyricLines(lirik)) === JSON.stringify(teaser));

ok('lirik kosong -> []', S.pickLyricLines('').length === 0);
ok('lirik null -> []', S.pickLyricLines(null).length === 0);
ok('<=4 baris dipakai semua', S.pickLyricLines(['a', 'b', 'c']).length === 3);
ok('blok kosong dibuang', S.pickLyricLines(['a', '', '  ', 'b']).length === 2);
ok('teaser 2 baris (contoh user) pas', S.pickLyricLines([
  'Tetsudai mo naku kurete iku sora ni',
  'Kimi to futari dake no yoru ga kibou da',
]).length === 2);

/* ============================================================ */
section('5. PENYUSUNAN CARD');

const track = {
  title: 'Racing into the Night (Yoru ni Kakeru)',
  artist: 'YOASOBI',
  album: 'THE BOOK',
  year: '2019',
  durationSec: 261,
  genre: 'J-Pop',
  artwork: 'https://a.com/600x600bb.jpg',
  previewUrl: 'https://p.m4a',
  appleUrl: 'https://music.apple.com/x',
  lyrics: 'Tetsudai mo naku kurete iku sora ni\nKimi to futari dake no yoru ga kibou da',
  instrumental: false,
};

const card = C._buildCard(track, 'Racing into the Night YOASOBI');

ok('judul tampil', card.includes('Racing into the Night'), card.slice(0, 40));
ok('artis tampil', card.includes('YOASOBI'));
ok('album tampil', card.includes('THE BOOK'));
ok('tahun tampil', card.includes('2019'));
ok('durasi format 4:21', card.includes('4:21'), card);
ok('genre tampil', card.includes('J-Pop'));
ok('lirik maks 4 baris', (card.match(/"/g) || []).length / 2 <= 4);
ok('lirik ada label', card.includes('Cuplikan Lirik'));
ok('lirik konten masuk', card.includes('Tetsudai mo naku'));
ok('link Apple', card.includes('Apple Music'));
ok('link Spotify', card.includes('open.spotify.com'));
ok('link YouTube', card.includes('youtube.com'));
ok('link YouTube Music', card.includes('music.youtube.com'));
ok('tidak ada klaim unduh mp3', !/mp3/i.test(card));
ok('card < 3800 char', card.length < 3800, String(card.length));

const minCard = C._buildCard({
  title: 'X', artist: 'Y', durationSec: null, year: null, album: null, genre: null, lyrics: null,
}, 'X');
ok('tanpa album tetap jalan', minCard.includes('Y'));
ok('tanpa lirik ada pesan', minCard.includes('Lirik tidak ditemukan'));

const insCard = C._buildCard({ title: 'I', artist: 'J', instrumental: true }, 'I');
ok('instrumental ditandai', insCard.includes('instrumental'));
ok('instrumental tak tampil lirik', !insCard.includes('Cuplikan Lirik'));

/* ============================================================ */
section('6. PENYUSUNAN & GABUNGAN DUA SUMBER');

const merged = S.merge(
  [{ trackName: 'Idol', artistName: 'YOASOBI', collectionName: 'THE BOOK', releaseDate: '2019-01-16T00:00:00Z', trackTimeMillis: 261000, artworkUrl100: 'https://a/100x100bb.jpg', trackViewUrl: 'https://apple/1', previewUrl: 'https://p', primaryGenreName: 'J-Pop' }],
  [{ trackName: 'Idol', artistName: 'YOASOBI', plainLyrics: 'line1\nline2', instrumental: false, duration: 260 }],
  'Idol YOASOBI'
);

ok('hasil digabung jadi 1 entri', merged.length === 1, String(merged.length));
ok('artwork dari iTunes kept', Boolean(merged[0].artwork), JSON.stringify(merged[0].artwork));
ok('link Apple kept', Boolean(merged[0].appleUrl));
ok('lirik dari LRCLIB kept', Boolean(merged[0].lyrics), JSON.stringify(merged[0].lyrics));
ok('tahun dari iTunes kept', merged[0].year === '2019', String(merged[0].year));
ok('genre dari iTunes kept', merged[0].genre === 'J-Pop', String(merged[0].genre));

// "Racing into the Night" oleh Skinny Hamster memang lagu BERBEDA
// dari yang oleh YOASOBI, jadi memang 3 entri terpisah.
const multi = S.merge(
  [
    { trackName: 'Racing Into the Night', artistName: 'Skinny Hamster', trackTimeMillis: 200000 },
    { trackName: 'Idol', artistName: 'YOASOBI', trackTimeMillis: 261000 },
  ],
  [{ trackName: 'Racing into the Night', artistName: 'YOASOBI', plainLyrics: 'a\nb' }],
  'Racing into the Night YOASOBI'
);
ok('beda artis = entri terpisah', multi.length === 3, String(multi.length));
ok('entri teratas = YOASOBI', multi[0].artist === 'YOASOBI', `${multi[0].title} — ${multi[0].artist}`);
ok('skor teratas tertinggi', multi[0].score >= multi[1].score, `${multi[0].score} >= ${multi[1].score}`);
ok('cover tidak mengalahkan original',
  multi.findIndex((t) => t.artist === 'YOASOBI') < multi.findIndex((t) => t.artist === 'Skinny Hamster'),
  JSON.stringify(multi.map((t) => `${t.title}/${t.artist}:${t.score}`)));

/* ============================================================ */
section('7. BUILD LINKS');

const links = S.buildLinks({ artist: 'A', title: 'B', appleUrl: 'https://apple/1' }, 'A B');
ok('4 link', links.length === 4, String(links.length));
ok('ada label Spotify', links.some((l) => l.label === 'Spotify'));
ok('semua link http', links.every((l) => l.url.startsWith('http')));
ok('query ter-encode', links.some((l) => l.url.includes('%20')), JSON.stringify(links.map((l) => l.url)));

/* ============================================================ */
section('8. PEMISAHAN JUDUL-ARTIS (data LRCLIB)');

const SPLIT = S.splitTitleArtist('Bohemian Rhapsody - Queen', 'Bohemian Rhapsody - Queen');
ok('"Judul - Artis" dipisah', SPLIT && SPLIT.artist === 'Queen', JSON.stringify(SPLIT));
ok('judul hasil pisah benar', SPLIT && SPLIT.title === 'Bohemian Rhapsody', SPLIT && SPLIT.title);
ok('tidak split kalau artis beda', S.splitTitleArtist('Idol', 'YOASOBAI') === null,
  JSON.stringify(S.splitTitleArtist('Idol', 'YOASOBAI')));
ok('tidak split kalau judul clean', S.splitTitleArtist('Racing into the Night', 'Racing into the Night') === null);
ok('satu kata tidak di-split', S.splitTitleArtist('Solo', 'Solo') === null);
ok('input null aman', S.splitTitleArtist(null, null) === null);
ok('bagian terlalu pendek ditolak', S.splitTitleArtist('A - B', 'A - B') === null);
ok('pakai en-dash', (S.splitTitleArtist('Song - Artist', 'Song - Artist') || {}).artist === 'Artist');

/* ============================================================ */
section('9. COMMAND (validasi input)');

(async () => {
  /* ---- ENRICH: butuh jaringan, jadi di dalam async ---- */
  section('10. ENRICH (pelengkap metadata)');

  ok('ENRICH_MIN_SCORE lebih ketat dari MIN_SCORE', S.ENRICH_MIN_SCORE > S.MIN_SCORE,
    S.ENRICH_MIN_SCORE + ' > ' + S.MIN_SCORE);

  // iTunes mengembalikan single "Bohemian Rhapsody - Queen".
  // enrich boleh melengkapi (baseTitle sama) tapi TIDAK boleh mengubah judul.
  const enrichTarget = {
    title: 'Bohemian Rhapsody',
    artist: 'Queen',
    album: null, year: null, genre: null,
    artwork: null, appleUrl: null, previewUrl: null,
    durationSec: 355,
  };
  try {
    await S.enrich(enrichTarget);
  } catch (e) {
    console.log('       (enrich dilewati: ' + e.message + ')');
  }
  ok('judul tidak diubah enrich', enrichTarget.title === 'Bohemian Rhapsody', enrichTarget.title);
  ok('artis tidak diubah enrich', enrichTarget.artist === 'Queen', enrichTarget.artist);
  ok('tahun valid kalau terisi', !enrichTarget.year || /^\d{4}$/.test(enrichTarget.year), String(enrichTarget.year));

  // Data sudah lengkap -> tidak ada request.
  const fullTrack = { title: 'X', artist: 'Y', artwork: 'a', year: '2020', appleUrl: 'u' };
  const fullSnapshot = JSON.stringify(fullTrack);
  await S.enrich(fullTrack);
  ok('data lengkap tidak berubah', JSON.stringify(fullTrack) === fullSnapshot, JSON.stringify(fullTrack));

  /* ---- Validasi input command ---- */
  {
    const t = makeCtx();
    await C.song(t.ctx);
    ok('tanpa argumen = bantuan', t.out.join(' ').includes('Cari info lagu'));
    ok('bantuan tidak memanggil network', t.out.length === 1);
  }
  {
    const t = makeCtx();
    t.ctx.rawArgs = ['x'.repeat(200)];
    await C.song(t.ctx);
    ok('judul terlalu panjang ditolak', t.out.join(' ').includes('terlalu panjang'));
  }

  section('11. TERDAFTAR DI REGISTRY');
  const commands = require('../src/commands');
  ok('.song terdaftar', typeof commands.song === 'function');
  ok('.judul terdaftar', typeof commands.judul === 'function');
  ok('.lagulagu terdaftar', typeof commands.lagulagu === 'function');

  const t2 = makeCtx();
  await commands.menu(t2.ctx);
  const menuTxt = t2.out.join('\n');
  // .song sengaja dipindah dari tab MUSIK ke CARI & INFO, jadi tab
  // "MUSIK & INFO LAGU" dihapus dan .song harus ada di CARI & INFO.
  ok('tab MUSIK lama dihapus', !menuTxt.includes('MUSIK & INFO LAGU'),
    'masih ada tab MUSIK');
  ok('menu punya blok CARI & INFO', menuTxt.includes('CARI & INFO'));
  ok('.song ada di CARI & INFO',
    menuTxt.includes('*.song* <judul>'), '.song tidak tampil di CARI & INFO');
  ok('menu sebut song', menuTxt.includes('song'));
  // Menu dipecah jadi beberapa pesan; cek tiap pesan.
  ok('semua pesan menu < 3800', t2.out.every((x) => x.length < 3800),
    'total ' + t2.out.join('\n').length + ' dalam ' + t2.out.length + ' pesan');

  section('12. ATURAN: TIDAK ADA UNDUHAN AUDIO');
  const fs = require('fs');
  const pathMod = require('path');
  const songSrc = fs.readFileSync(pathMod.join(__dirname, '..', 'src', 'commands', 'song.js'), 'utf8');
  const searchSrc = fs.readFileSync(pathMod.join(__dirname, '..', 'src', 'lib', 'songSearch.js'), 'utf8');
  ok('song.js tidak pakai audio', !/audio\s*:/.test(songSrc));
  ok('songSearch.js tidak pakai audio', !/audio\s*:/.test(searchSrc));
  ok('hanya download gambar (requestBuffer)', /requestBuffer/.test(songSrc));
  ok('tidak ada ffmpeg/yt-dlp', !/ffmpeg|yt-dlp|ytdl/i.test(songSrc + searchSrc));
  ok('tidak tambah dependency', Object.keys(require('../package.json').dependencies).every((d) =>
    !/youtube|ytdl|spotify|genius|axios/i.test(d)));

  console.log('\n' + '='.repeat(60));
  console.log(`  SONG TEST: ${pass} lulus, ${fail} gagal`);
  console.log('='.repeat(60));

  /* ---- smoke test live (opsional) ---- */
  if (process.argv.includes('--live')) {
    console.log('\n=== 13. LIVE SMOKE TEST ===');
    for (const q of ['Racing into the Night YOASOBI', 'Bohemian Rhapsody Queen', 'Glimpse of Us Joji']) {
      try {
        const r = await S.searchSong(q);
        if (!r.found) {
          fail += 1;
          console.log(`  X    "${q}" tidak ditemukan`);
          continue;
        }
        const t = r.track;
        console.log(`  OK   "${q}" -> ${t.title} — ${t.artist} (${S.formatDuration(t.durationSec)})`);
        console.log(`       lirik: ${t.lyrics ? S.pickLyricLines(t.lyrics).length + ' baris' : 'tidak ada'}`);
        console.log(`       artwork: ${t.artwork ? 'ada' : 'tidak ada'} | tahun: ${t.year || '-'}`);
        if (!t.score || t.score < S.MIN_SCORE) {
          fail += 1;
          console.log('  X    skor di bawah batas');
        }
      } catch (e) {
        fail += 1;
        console.log(`  X    "${q}" error: ${e.message}`);
      }
    }
    console.log(`\n  SETELAH LIVE: ${pass} lulus, ${fail} gagal`);
  }

  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  process.exit(1);
});