'use strict';

/**
 * Test untuk HOOKS, GAME HUB, dan listener.
 * Jalankan: node scripts/test-hooks.js
 * Tambahkan --live untuk uji API sungguhan.
 */

const cache = require('../src/lib/hookCache');
const hooks = require('../src/listeners/hooks');
const embed = require('../src/lib/embed');
const tr = require('../src/lib/transcribe');
const hub = require('../src/commands/gameHub');
const H = require('../src/commands/smartHooks');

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
  return {
    out,
    ctx: {
      sock: {
        sendMessage: async (jid, m) => { out.push(m); },
        groupMetadata: async () => ({ participants: [{ id: '1@s.whatsapp.net', admin: 'admin' }] }),
      },
      msg: o.msg || { message: {} },
      jid: o.jid || 'hook-grup@g.us',
      isGroup: o.isGroup !== false,
      sender: o.sender || '628999@s.whatsapp.net',
      name: 'Tester',
      rawArgs: args || [],
      reply: async (c) => out.push({ text: c }),
    },
  };
}

/* ============================================================ */
section('1. HOOK CACHE: LRU + TTL');

cache.clear();
cache.put('b', 'k1', { a: 1 });
ok('put lalu get', cache.get('b', 'k1').a === 1);
ok('get key tak ada', cache.get('b', 'nope') === undefined);
ok('bucket tak ada', cache.get('bx', 'k1') === undefined);

{
  // Batas per bucket.
  cache.clear();
  for (let i = 0; i < hub ? 0 : 0; i++) { /* noop */ }
  const max = cache.DEFAULTS.max;
  for (let i = 0; i < max + 20; i++) cache.put('lim', 'k' + i, i);
  ok('batas per bucket dihormati', cache.recent('lim', 999).length <= max,
    String(cache.recent('lim', 999).length));
  ok('entri terbaru dipertahankan', cache.get('lim', 'k' + (max + 19)) !== undefined);
  ok('entri lama dibuang', cache.get('lim', 'k0') === undefined);
}

// (blok TTL dipindah ke dalam async IIFE)

{
  cache.clear();
  cache.put('x', 'a', 1);
  cache.put('x', 'b', 2);
  cache.put('x', 'c', 3);
  const r = cache.recent('x', 2);
  ok('recent urut dari terbaru', r[0].key === 'c' && r[1].key === 'b',
    r.map((i) => i.key).join(','));
  ok('recent hormati limit', cache.recent('x', 1).length === 1);
}

ok('stats punya fields', ['buckets', 'entries', 'maxBuckets', 'maxPerBucket', 'ttlMs']
  .every((k) => k in cache.stats()));
ok('del mengembalikan bool', cache.del('x', 'a') === true);
ok('del key hilang false', cache.del('x', 'zzz') === false);
ok('clear() semua', cache.clear() === true);

/* ============================================================ */
section('2. EMBED: DETEKSI PLATFORM');

{
  const x = embed.detectPlatform('https://x.com/a/status/1');
  ok('X terdeteksi', x && x.name === 'x', x && x.name);
  ok('X didukung', x && x.supported !== false);

  const tw = embed.detectPlatform('https://twitter.com/a/status/1');
  ok('Twitter = X', tw && tw.name === 'x');

  const ig = embed.detectPlatform('https://www.instagram.com/p/ABC/');
  ok('IG terdeteksi', ig && ig.name === 'instagram');
  ok('IG ditandai tidak didukung', ig && ig.supported === false,
    'IG OG diblokir');
  ok('IG ada alasan', ig && typeof ig.reason === 'string' && ig.reason.length > 10);

  ok('situs lain null', embed.detectPlatform('https://wikipedia.org') === null);
  ok('URL tak valid null', embed.detectPlatform('bukan url') === null);
}

section('3. EMBED: EKSTRAKSI URL');
ok('ambil URL pertama', embed.extractUrl('lihat https://x.com/a/status/1Wg ya')
  === 'https://x.com/a/status/1Wg', embed.extractUrl('lihat https://x.com/a/status/1Wg ya'));
ok('buang tanda baca akhir',
  embed.extractUrl('cek https://x.com/a/status/1.') === 'https://x.com/a/status/1',
  embed.extractUrl('cek https://x.com/a/status/1.'));
ok('tanpa URL -> null', embed.extractUrl('tidak ada link') === null);
ok('kosong -> null', embed.extractUrl('') === null);
ok('http juga', embed.extractUrl('http://x.com/a') === 'http://x.com/a');

section('4. EMBED: CARD TEXT');
{
  const t = embed.cardText({
    title: 'Judul Post', description: 'Isi ringkas',
    author: 'SomeUser', publisher: 'X', url: 'https://x.com/a/status/1',
  }, { label: 'X (Twitter)' });
  ok('judul masuk', t.includes('Judul Post'));
  ok('desc masuk', t.includes('Isi ringkas'));
  ok('platform masuk', t.includes('X (TWITTER)'));
  ok('link masuk', t.includes('x.com/a/status/1'));
  ok('catat tidak download video', /tidak ada video/i.test(t));
}
{
  const t = embed.cardText({ title: 'X'.repeat(600) }, null);
  ok('desc dipotong', t.length < 900, String(t.length));
}

section('5. TRANSKRIPSI: HELPER');
{
  ok('deteksi OGG', tr.guessMime(Buffer.from('OggS....')) === 'audio/ogg; codecs=opus',
    tr.guessMime(Buffer.from('OggS....')));
  ok('deteksi WAV', tr.guessMime(Buffer.from('RIFF....')) === 'audio/wav');
  ok('deteksi MP3 (ID3)', tr.guessMime(Buffer.from('ID3.....')) === 'audio/mpeg');
  // MP4 butuh signature "ftyp" di byte 4-8.
  const mp4 = Buffer.alloc(12);
  mp4.write('ftyp', 4, 'ascii');
  ok('deteksi MP4 (ftyp)', tr.guessMime(mp4) === 'audio/mp4',
    tr.guessMime(mp4));
  ok('buffer kosong -> opus', tr.guessMime(Buffer.alloc(0)) === 'audio/ogg; codecs=opus');
  ok('pakai hint', tr.guessMime(Buffer.alloc(4), 'audio/mpeg') === 'audio/mpeg');
  ok('default opus', tr.guessMime(Buffer.alloc(2)) === 'audio/ogg; codecs=opus');

  ok('buang fence', tr.cleanTranscript('```\nhalo\n```') === 'halo');
  ok('buang fence+lang', tr.cleanTranscript('```id\nhalo\n```') === 'halo');
  ok('buang label', tr.cleanTranscript('Transkripsi: halo dunia') === 'halo dunia');
  ok('null aman', tr.cleanTranscript(null) === '');
}
// (blok transkripsi async dipindah ke IIFE)

/* ============================================================ */
section('6. BADWORD GUARD');

ok('deteksi angkir', hooks.scanBadwords('anjir kamu').includes('anjir'));
ok('teks bersih', hooks.scanBadwords('halo semua').length === 0);
ok('batas kata dihormati', hooks.scanBadwords('bajingaGrammar').length === 0,
  JSON.stringify(hooks.scanBadwords('bajingaGrammar')));
ok('batas kata 2', hooks.scanBadwords('xxxxxxxxbabiyyyy').length === 0,
  JSON.stringify(hooks.scanBadwords('xxxxxxxxbabiyyyy')));
ok('kata di tengah kata terdeteksi', hooks.scanBadwords('itu bajingan sekali').length > 0);
ok('huruf besar terdeteksi', hooks.scanBadwords('ANJIR').length > 0);
ok('duplikat dihitung sekali',
  hooks.scanBadwords('anjir anjir anjir').filter((x) => x === 'anjir').length === 1);
ok('kosong aman', hooks.scanBadwords('').length === 0);
ok('null aman', hooks.scanBadwords(null).length === 0);
ok('daftar kata >= 15', hooks.BAD_WORDS.length >= 15, String(hooks.BAD_WORDS.length));
{
  const joined = hooks.BAD_WORDS.join(' ').toLowerCase();
  ok('TIDAK ada kata agama/SARA',
    !/(allah|muhammad|jesus|islam|christian|yahudi|hindu|kristen|nabi)/.test(joined),
    'ditemukan kata agama');
}

/* ============================================================ */
section('7. FLAG LISTENER');

{
  const jid = 'flag-grup@g.us';
  ok('default semua mati', Object.values(hooks.flags(jid)).every((v) => v === false),
    JSON.stringify(hooks.flags(jid)));
  hooks.setFlag(jid, 'antiDelete', true);
  ok('flag bisa dinyalakan', hooks.flagOn(jid, 'antiDelete') === true);
  hooks.setFlag(jid, 'antiDelete', false);
  ok('flag bisa dimatikan', hooks.flagOn(jid, 'antiDelete') === false);
  ok('4 flag dikenal', Object.keys(hooks.FLAG_DEFAULT).length === 4);
}

/* ============================================================ */
section('7b. .hook RESOLVE FLAG (regression casing)');

/*
 * BUG LAMA: `.hook` men-lowercase input lalu membandingkannya
 * langsung ke key FLAG_LABEL yang camelCase (linkEmbed, antiDelete,
 * autoSticker). Akibatnya 3 dari 4 listener tidak bisa dinyalakan
 * dari chat - padahal pesan errornya menyebut nama yang "tersedia".
 *
 * Untuk setiap listener, SEMUA variasi ejaan harus jalan.
 */
const flagResolve = (async () => {
  const GRUP = 'flag-resolve@g.us';
  const reset = () => {
    for (const k of Object.keys(hooks.FLAG_DEFAULT)) hooks.setFlag(GRUP, k, false);
  };
  const input = ['linkEmbed', 'linkembed', 'LINKEMBED', 'LinkEmbed',
    'antiDelete', 'antidelete', 'ANTI-DELETE',
    'autoSticker', 'autosticker', 'badword', 'BADWORD'];
  const expect = ['linkEmbed', 'linkEmbed', 'linkEmbed', 'linkEmbed',
    'antiDelete', 'antiDelete', 'antiDelete',
    'autoSticker', 'autoSticker', 'badword', 'badword'];

  for (let i = 0; i < input.length; i++) {
    reset();
    const t = makeCtx([input[i], 'on'], { jid: GRUP });
    await H.hook(t.ctx);
    const txt = t.out.map((x) => x.text || '').join('\n');
    ok('.hook ' + input[i] + ' -> ' + expect[i],
      txt.includes(expect[i]) && !/tidak dikenal/.test(txt), txt.slice(0, 60));
    ok('  flag benar-benar nyala', hooks.flagOn(GRUP, expect[i]) === true);
  }

  const alias = [['link', 'linkEmbed'], ['preview', 'linkEmbed'],
    ['stiker', 'autoSticker'], ['sticker', 'autoSticker'],
    ['kasar', 'badword'], ['hapus', 'antiDelete']];
  for (const a of alias) {
    reset();
    const t = makeCtx([a[0], 'on'], { jid: GRUP });
    await H.hook(t.ctx);
    ok('alias .hook ' + a[0] + ' -> ' + a[1],
      hooks.flagOn(GRUP, a[1]) === true
      && !/tidak dikenal/.test(t.out.map((x) => x.text || '').join('')));
  }

  reset();
  let t = makeCtx(['badword', 'aktif'], { jid: GRUP });
  await H.hook(t.ctx);
  ok('mode "aktif" = nyala', hooks.flagOn(GRUP, 'badword') === true);
  t = makeCtx(['badword', 'mati'], { jid: GRUP });
  await H.hook(t.ctx);
  ok('mode "mati" = mati', hooks.flagOn(GRUP, 'badword') === false);

  t = makeCtx(['ngawur', 'on'], { jid: GRUP });
  await H.hook(t.ctx);
  ok('nama asing tetap ditolak',
    /tidak dikenal/.test(t.out.map((x) => x.text || '').join('')));

  reset();
  for (const k of ['antiDelete', 'linkEmbed', 'autoSticker', 'badword']) {
    const tt = makeCtx([k, 'on'], { jid: GRUP });
    await H.hook(tt.ctx);
  }
  ok('keempat listener bisa dinyalakan dari chat',
    ['antiDelete', 'linkEmbed', 'autoSticker', 'badword']
      .every((k) => hooks.flagOn(GRUP, k) === true),
    JSON.stringify(hooks.flags(GRUP)));
  reset();
})();

/* ============================================================ */
(async () => {
  // Section 7b jalan async; tunggu dulu supaya angkanya masuk
  // sebelum rekap dicetak.
  await flagResolve;

  section('8. REAKSI EMOJI');

  ok('dadu punya reaksi', Boolean(hooks.reactionFor('dadu')));
  ok('suit punya reaksi', Boolean(hooks.reactionFor('suit')));
  ok('command tak dikenal -> null', hooks.reactionFor('tidak-ada') === null);
  {
    const sent = [];
    const sock = { sendMessage: async (j, m) => { sent.push(m); } };
    const okr = await hooks.react(sock, 'g@g.us', { id: 'X' }, '\u{1F3B2}');
    ok('reaksi terkirim', okr === true);
    ok('payload benar', sent[0] && sent[0].react && sent[0].react.text === '\u{1F3B2}',
      JSON.stringify(sent[0]));
  }
  {
    const sock = { sendMessage: async () => { throw new Error('gagal'); } };
    const r = await hooks.react(sock, 'g@g.us', { id: 'X' }, '\u{1F3B2}');
    ok('reaksi gagal = diam, bukan crash', r === false);
  }
  {
    const r = await hooks.react(null, 'g@g.us', { id: 'X' }, '\u{1F3B2}');
    ok('sock null aman', r === false);
  }
  {
    const r = await hooks.onCommandResult(null, 'g@g.us', {}, 'dadu', true);
    ok('onCommandResult tanpa sock aman', r === false);
  }

  /* ============================================================ */
})();

section('9. GAME HUB');

ok('18 game terdaftar', hub._GAMES.length === 18, String(hub._GAMES.length));
ok('.king masuk hub', hub._GAMES.some((g) => g.cmd === 'king'));
ok('semua punya cmd', hub._GAMES.every((g) => Boolean(g.cmd)));
ok('semua punya mood', hub._GAMES.every((g) => Boolean(g.mood)));
ok('semua punya tip', hub._GAMES.every((g) => Boolean(g.tip)));
ok('energi 1-3', hub._GAMES.every((g) => g.energy >= 1 && g.energy <= 3));
ok('cmd unik', new Set(hub._GAMES.map((g) => g.cmd)).size === hub._GAMES.length);

ok('energi 3 = 3 bar', hub._energyBar(3).length === 3);
ok('energi 1 = 3 bar', hub._energyBar(1).length === 3);
ok('energi 2 = 2 isi', hub._energyBar(2).charCodeAt(0) === 0x25b0);

{
  const t = hub._buildHub('');
  ok('judul HUB GAMES', t.includes('HUB GAMES'));
  ok('kelompok mood', t.includes('SERU') && t.includes('GRUP'));
  ok('ada bar energi', t.includes('\u25B0'));
  ok('ada kunci .games acak', t.includes('.games acak'));
  ok('tidak ada undefined', !t.includes('undefined'));
  ok('panjang wajar', t.length > 400 && t.length < 2000, String(t.length));
}
{
  const t = hub._buildHub('grup');
  ok('filter mood jalan', t.includes('familyfeud') && !t.includes('.dadu'));
}
{
  const t = hub._buildHub('dadu');
  ok('filter cmd jalan', t.includes('dadu'));
}
{
  const t = hub._buildHub('zzzz');
  ok('filter tak ketemu', t.includes('tidak ditemukan'));
}
{
  const r = hub._buildRandom();
  ok('rekomendasi ada judul', r.includes('REKOMENDASI'));
  // Kartu = 1 baris "  `.cmd` - tips" (diawali spasi + backtick).
  // Kartu = baris yang DIMAULAI spasi lalu `.cmd` - tips.
  // Footer ".games" tidak ikut karena tidak di awal baris.
  const cards = r.split(String.fromCharCode(10))
    .filter((l) => l.trimStart().startsWith(String.fromCharCode(96) + ".")).length;
  ok('rekomendasi punya 3 kartu', cards === 3, String(cards));
  ok('rekomendasi < 1200 char', r.length < 1200, String(r.length));
}

/* ============================================================ */
section('10. COMMAND VALIDASI');

(async () => {
  {
    // TTL cache.
    cache.clear();
    cache.put('ttl', 'k', 'v', 1);
    await new Promise((r) => setTimeout(r, 30));
    ok('cache kedaluwarsa setelah TTL', cache.get('ttl', 'k') === undefined);
  }
  {
    const r = await tr.transcribe(null);
    ok('buffer null ditolak', !r.ok && r.reason === 'empty');
  }
  {
    const r = await tr.transcribe(Buffer.alloc(0));
    ok('buffer kosong ditolak', !r.ok && r.reason === 'empty');
  }
  {
    const r = await tr.transcribe(Buffer.alloc(13 * 1024 * 1024));
    ok('buffer kegedean ditolak', !r.ok && r.reason === 'toolarge', r.reason);
  }
  {
    const r = await tr.transcribe(Buffer.alloc(100), { key: '' });
    ok('tanpa key ditolak', !r.ok && r.reason === 'nokey');
  }
  {
    const t = makeCtx([]);
    await H.transcribe(t.ctx);
    ok('.transcribe tanpa reply = bantuan', t.out.map((x) => x.text || '').join('').includes('reply'));
  }
  {
    const t = makeCtx([]);
    await H.sum(t.ctx);
    ok('.sum tanpa argumen minimal jalan', t.out.length > 0);
  }
  {
    const t = makeCtx([]);
    await H.format(t.ctx);
    ok('.format tanpa kode = bantuan', t.out.map((x) => x.text || '').join('').includes('Kode'));
  }
  {
    const t = makeCtx(['xyz12345678901234']);
    await H.mentions(t.ctx);
    ok('.mentions non-owner ditolak', t.out.map((x) => x.text || '').join('').includes('owner'));
  }
  {
    const t = makeCtx([]);
    await H.hook(t.ctx);
    ok('.hook status menampilkan 4 flag', t.out.map((x) => x.text || '').join('').includes('antiDelete'));
  }
  {
    const t = makeCtx(['bukumboh']);
    await H.hook(t.ctx);
    ok('.hook nama tak dikenal ditolak', t.out.map((x) => x.text || '').join('').includes('tidak dikenal'));
  }
  {
    const t = makeCtx(['antiDelete', 'on']);
    await H.hook(t.ctx);
    ok('.hook nyalakan flag', t.out.map((x) => x.text || '').join('').includes('antiDelete'));
    hooks.setFlag('hook-grup@g.us', 'antiDelete', false);
  }
  {
    const t = makeCtx([]);
    await H.badword(t.ctx);
    ok('.badword status jujur soal SARA', t.out.map((x) => x.text || '').join('').includes('SARA'));
  }

  section('11. LISTERASI');
  const commands = require('../src/commands');
  for (const k of ['transcribe', 'stt', 'sum', 'format', 'mentions', 'hook', 'badword', 'games']) {
    ok('.' + k + ' terdaftar', typeof commands[k] === 'function');
  }

  section('12. YANG TIDAK DIBAWAIN (perlu disadari)');
  {
    const fs = require('fs');
    const pm = require('path');
    const src = fs.readFileSync(
      pm.join(__dirname, '..', 'src', 'listeners', 'hooks.js'), 'utf8');
    ok('tidak ada viewOnceMessage handler',
      !/viewOnceMessage/.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '')),
      'viewOnce masih di kode');
    // Buang komentar dulu: dokumentasi kita sendiri membahas istilah
    // ghost-tag dan pelaku sebagai penjelasan kenapa TIDAK dibuat.
    const code = src
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
    ok('tidak ada ghost-tag di kode',
      !/ghost/i.test(code), 'ghost-tag masih ada');
    // Hanya fungsi anti-delete yang diperiksa.
    // (Handler badword memang menyebut pelaku - itu fitur moderasi
    //  yang berbeda dan memang harus menyebut.)
    const fn = code.slice(
      code.indexOf('async function handleRevoke'),
      code.indexOf('const MENTION_BUCKET')
    );
    ok('antiDelete tidak menyebut pelaku',
      !/pelaku|whoDeleted|nama yang menghapus/i.test(fn),
      'menyebut pelaku');
    ok('antiDelete hanya menampilkan isi pesan',
      fn.includes('saved.text') && !/pushName|participant|\.sender/.test(fn),
      'menyebut pengirim');
    ok('tidak ada tulis file di listeners',
      !/writeFileSync|createWriteStream|mkdtemp|tmp\//.test(src));
  }
  {
    // Reply anti-delete hanya isi pesan, tanpa identitas.
    const jid = 'revoke-grup@g.us';
    hooks.setFlag(jid, 'antiDelete', true);
    hooks.rememberMessage({
      key: { id: 'MSG1', remoteJid: jid, participant: '628111@s.whatsapp.net' },
      message: { conversation: 'pesan yang terhapus' },
      pushName: 'Siapa Saja',
    });
    const sent = [];
    await hooks.handleRevoke(
      { sendMessage: async (j, m) => sent.push(m) },
      { key: { id: 'MSG1', remoteJid: jid } }
    );
    ok('pesan terhapus dikirim', sent.length === 1);
    const teks = sent[0] ? sent[0].text : '';
    ok('isi pesan dipulihkan', teks.includes('pesan yang terhapus'));
    ok('TIDAK menyebut nama pengirim', !teks.includes('Siapa Saja'), teks.slice(0, 80));
    ok('TIDAK menyebut nomor', !/628111/.test(teks));
    hooks.setFlag(jid, 'antiDelete', false);
  }

  console.log('\n' + '='.repeat(60));
  console.log('  HOOKS TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(60));

  if (process.argv.includes('--live')) {
    console.log('\n=== 13. LIVE ===');
    try {
      process.loadEnvFile('.env');
    } catch (_) { /* ignore */ }

    const res = await embed.preview('https://x.com/Interior/status/1796333188375917067');
    ok('live: preview X', res.ok === true, res.reason + ' ' + (res.detail || ''));
    if (res.ok) console.log('       ' + res.meta.title);

    const ig = await embed.preview('https://www.instagram.com/p/C4xgSFLOw5B/');
    ok('live: IG ditolak dengan jelas', !ig.ok && ig.reason === 'blocked', ig.reason);

    if (process.env.GEMINI_API_KEY) {
      const g = require('../scripts/gen-sounds');
      const wav = g.PRESETS.win.build();
      const t = await tr.transcribe(wav, { key: process.env.GEMINI_API_KEY });
      ok('live: transkripsi jalan', t.ok === true, (t.reason || '') + ' ' + (t.detail || ''));
      if (t.ok) console.log('       ' + t.text.slice(0, 70));
    } else {
      console.log('       (transkripsi dilewati: tanpa GEMINI_API_KEY)');
    }

    console.log('\n  SETELAH LIVE: ' + pass + ' lulus, ' + fail + ' gagal');
  }

  cache.stopSweeper();
  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  process.exit(1);
});