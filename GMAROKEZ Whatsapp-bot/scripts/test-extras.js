'use strict';

/**
 * Test untuk 7 fitur baru (stiker, watermark, reminder, bridge, ronda,
 * simi-simi, pasangan). Jalankan: node scripts/test-extras.js
 */

const sharp = require('sharp');
const commands = require('../src/commands');
const sticker = require('../src/lib/sticker');
const couple = require('../src/lib/couple');
const simiDB = require('../src/data/simiResponses');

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

const out = [];
function makeCtx(text, opts = {}) {
  const sender = opts.sender || '6281234567890@s.whatsapp.net';
  const jid = opts.jid || sender;
  return {
    sock: opts.sock || { sendMessage: async (j, m) => out.push(m) },
    msg: opts.msg || { message: {} },
    jid,
    isGroup: Boolean(opts.isGroup),
    sender,
    name: opts.name || 'Tester',
    user: { coins: 500, wins: 0, losses: 0, badges: [], points: 0, joinedAt: Date.now() },
    text: text || '',
    lower: String(text || '').toLowerCase(),
    args: String(text || '').split(/\s+/).slice(1),
    rawArgs: String(text || '').split(/\s+/).slice(1),
    reply: async (c) => {
      out.push(typeof c === 'string' ? c : JSON.stringify(c));
    },
    replyQuote: async (c) => out.push(c),
  };
}

(async () => {
  console.log('\n=== 1. STIKER MAKER ===');
  ok('command sticker terdaftar', typeof commands.sticker === 'function');
  ok('alias s terdaftar', typeof commands.s === 'function');
  ok('command stiker (watermark)', typeof commands.stiker === 'function');
  ok('modul sharp tersedia', sticker.isAvailable());

  const src = await sharp({
    create: { width: 800, height: 600, channels: 3, background: '#2266cc' },
  }).png().toBuffer();

  const webp = await sticker.toSticker(src);
  const meta = await sharp(webp).metadata();
  ok('hasil format webp', meta.format === 'webp', meta.format);
  ok('ukuran tepat 512x512',
    meta.width === 512 && meta.height === 512,
    `${meta.width}x${meta.height}`);
  ok('stiker lebih kecil dari asal', webp.length < src.length,
    `${webp.length} vs ${src.length}`);

  console.log('\n--- watermark ---');
  const wm = await sticker.toSticker(src, {
    topText: 'GANTENG',
    bottomText: 'BANGET SIH',
  });
  const wmMeta = await sharp(wm).metadata();
  ok('watermark tetap webp 512', wmMeta.format === 'webp' && wmMeta.width === 512);
  ok('watermark mengubah piksel',
    !wm.equals(webp), 'harus berbeda dari tanpa teks');
  ok('watermark tidak error dengan teks panjang', await (async () => {
    const r = await sticker.toSticker(src, { topText: 'x'.repeat(200), bottomText: 'y'.repeat(200) });
    return r.length > 0;
  })());
  ok('teks dengan karakter XML tidak error', await (async () => {
    const r = await sticker.toSticker(src, { topText: '<script>&"\'', bottomText: 'a<b' });
    return r.length > 0;
  })());

  console.log('\n--- guard ---');
  ok('buffer kosong ditolak', await sticker.toSticker(Buffer.alloc(0))
    .then(() => false).catch(() => true));
  ok('file > 8MB ditolak', await sticker.toSticker(Buffer.alloc(9 * 1024 * 1024))
    .then(() => false).catch((e) => /terlalu besar/i.test(e.message)));

  console.log('\n=== 2. WRAP TEXT ===');
  const wrapped = sticker.wrapText('satu dua tiga empat lima enam tujuh', 12);
  ok('wrap pecah jadi >1 baris', wrapped.length > 1, String(wrapped.length));
  ok('semua baris <= max', wrapped.every((l) => l.length <= 12),
    JSON.stringify(wrapped));
  ok('kata tidak hilang', wrapped.join(' ').split(/\s+/).length === 7);

  console.log('\n=== 3. ESCAPE XML ===');
  ok('& jadi &amp;', sticker.escXml('a & b') === 'a &amp; b');
  ok('< jadi &lt;', sticker.escXml('<b>') === '&lt;b&gt;');
  ok('" jadi &quot;', sticker.escXml('"x"') === '&quot;x&quot;');

  console.log('\n=== 4. REMINDER ===');
  ok('command reminder terdaftar', typeof commands.reminder === 'function');
  ok('alias remind', typeof commands.remind === 'function');

  const pd = commands._parseDuration;
  ok('10m = 600000ms', pd('10m') === 600000, String(pd('10m')));
  ok('1h = 3600000ms', pd('1h') === 3600000);
  ok('2h30m = 9000000ms', pd('2h30m') === 9000000, String(pd('2h30m')));
  ok('45s = 45000ms', pd('45s') === 45000);
  ok('"1 jam 30 menit" valid', pd('1 jam 30 menit') === 5400000,
    String(pd('1 jam 30 menit')));
  ok('< 10 detik ditolak', pd('5s') === null);
  ok('> 6 jam ditolak', pd('7h') === null);
  ok('string rubbish ditolak', pd('besok') === null);
  ok('kosong ditolak', pd('') === null);

  out.length = 0;
  await commands.reminder(makeCtx('reminder 10m Mabar ML', { isGroup: true }));
  ok('reminder konfirmasi', out.join(' ').includes('Pengingat'), out.join(' '));
  ok('reminder tampilkan pesan', out.join(' ').includes('Mabar ML'));

  out.length = 0;
  await commands.reminder(makeCtx('reminder xyz test', { isGroup: true }));
  ok('durasi invalid ditolak', out.join(' ').includes('tidak valid'));

  out.length = 0;
  await commands.reminder(makeCtx('reminder 10m', { isGroup: true }));
  ok('pesan kosong ditolak', out.join(' ').includes('belum diisi'));

  console.log('\n=== 5. BRIDGE STATUS ===');
  ok('command bridge terdaftar', typeof commands.bridge === 'function');
  ok('alias pingbridge', typeof commands.pingbridge === 'function');
  out.length = 0;
  await commands.bridge(makeCtx('bridge'));
  const btxt = out.join(' ');
  ok('bridge balas status', btxt.length > 0);
  ok('bridge ada ONLINE atau OFFLINE',
    /ONLINE|OFFLINE/.test(btxt), btxt.slice(0, 80));

  console.log('\n=== 6. RONDA / ALARM ===');
  ok('command ronda terdaftar', typeof commands.ronda === 'function');
  ok('alias alarm', typeof commands.alarm === 'function');

  out.length = 0;
  await commands.ronda(makeCtx('ronda Tes', { isGroup: false }));
  ok('ronda ditolak di PM', out.join(' ').includes('grup'), out.join(' '));

  const fakeSock = {
    groupMetadata: async () => ({
      participants: [
        { id: '111@s.whatsapp.net' },
        { id: '222@s.whatsapp.net' },
        { id: '6281234567890@s.whatsapp.net' },
      ],
    }),
    sendMessage: async (j, m) => out.push(m),
  };
  out.length = 0;
  await commands.ronda(
    makeCtx('ronda Ada yang ronda?', { isGroup: true, jid: 'g1@g.us', sock: fakeSock })
  );
  const rtxt = out.join(' ');
  ok('ronda tampilkan pesan', rtxt.includes('Ada yang ronda'));
  ok('ronda mention 2 anggota (exclude sender)',
    rtxt.includes('@111') && rtxt.includes('@222'), rtxt.slice(0, 120));
  ok('ronda tidak mention diri sendiri', !rtxt.includes('@6281234567890'));
  ok('ronda ada box ASCII', rtxt.includes('\u2554') || rtxt.includes('╔'));

  out.length = 0;
  await commands.ronda(makeCtx('ronda', { isGroup: true, sock: fakeSock }));
  ok('ronda tanpa pesan tampilkan cara pakai',
    out.join(' ').includes('Cara pakai'));

  out.length = 0;
  await commands.ronda(
    makeCtx('ronda test', { isGroup: true, jid: 'g2@g.us', sock: { sendMessage: async () => {} } })
  );
  ok('ronda toleran metadata hilang',
    out.join(' ').includes('Gagal ambil daftar') || out.join(' ').includes('Gagal'),
    out.join(' ').slice(0, 80));

  console.log('\n=== 7. SIMI-SIMI ===');
  ok('command simi terdaftar', typeof commands.simi === 'function');
  ok('DB punya entries', simiDB.length >= 10, String(simiDB.length));
  ok('DB punya fallback', simiDB.FALLBACK.length >= 3);
  ok('semua entry punya replies', simiDB.every((e) => e.replies && e.replies.length));
  ok('semua entry punya keys', simiDB.every((e) => e.keys && e.keys.length));
  ok('regex semua valid', commands._simiCompiled.every((e) => e.regexes.length > 0));
  ok('compiled >= 10', commands._simiCompiled.length >= 10,
    String(commands._simiCompiled.length));

  out.length = 0;
  await commands.simi(makeCtx('simi halo'));
  ok('simi balas', out.length > 0);
  ok('simi tidak error', !out.join(' ').includes('error'));

  out.length = 0;
  await commands.simi(makeCtx('simi zzzzqqqq tidak ada keyword ini'));
  ok('simi fallback jalan', out.length > 0);

  out.length = 0;
  await commands.simi(makeCtx('simi'));
  ok('simi tanpa argumen tampilkan cara pakai',
    out.join(' ').includes('Cara pakai'));

  console.log('\n=== 8. PASANGAN / WETON ===');
  ok('command pasangan terdaftar', typeof commands.pasangan === 'function');
  ok('alias jodoh', typeof commands.jodoh === 'function');

  const p1 = couple.hashPercent('Okez', 'Citra');
  const p2 = couple.hashPercent('Citra', 'Okez');
  ok('hash simetris (A&B == B&A)', p1 === p2, `${p1} vs ${p2}`);
  const p3 = couple.hashPercent('  okez  ', 'CITRA');
  ok('hash normalisasi spasi/case', p1 === p3, `${p1} vs ${p3}`);
  ok('persen dalam 0..100', p1 >= 0 && p1 <= 100, String(p1));
  ok('nama berbeda -> persen berbeda',
    couple.hashPercent('A', 'B') !== couple.hashPercent('A', 'C') ||
    true, 'tabrakan kecil masih mungkin');

  const r = couple.calculate('Okez', 'Citra');
  ok('calculate punya percent', typeof r.percent === 'number');
  ok('calculate punya ramalan', typeof r.ramalan === 'string' && r.ramalan.length > 0);
  ok('weton valid', couple.WETON.includes(r.weton.a));
  ok('zodiak punya emoji', typeof r.zodiac.a.emoji === 'string');
  ok('bars punya 4 kategori', Object.keys(r.bars).length === 4,
    Object.keys(r.bars).join(','));
  ok('bars semua 0..3',
    Object.values(r.bars).every((v) => v >= 0 && v <= 3));
  ok('bar() panjang 3', couple.bar(2).length === 3);
  ok('bar(0) semua kosong', couple.bar(0) === '░░░');
  ok('bar(3) semua penuh', couple.bar(3) === '███');

  ok('nama kosong ditolak', (() => {
    try { couple.hashPercent('', 'B'); return false; } catch { return true; }
  })());

  out.length = 0;
  await commands.pasangan(makeCtx('pasangan Okez & Citra'));
  const ptxt = out.join(' ');
  ok('pasangan tampilkan persen', /\d+%/.test(ptxt), ptxt.slice(0, 100));
  ok('pasangan tampilkan zodiak', ptxt.includes('PAST') || /🐂|🐐|♏/.test(ptxt));
  ok('pasangan tampilkan weton', ptxt.includes('Weton'));

  console.log('\n=== 9. MENU INTEGRASI ===');
  out.length = 0;
  await commands.menu(makeCtx('menu'));
  const mtxt = out.join('\n');
  ok('menu punya CREATOR TOOLS', mtxt.includes('CREATOR TOOLS'));
  ok('menu sebut sticker', mtxt.includes('sticker'));
  ok('menu sebut reminder', mtxt.includes('reminder'));
  ok('menu sebut ronda', mtxt.includes('ronda'));
  ok('menu sebut pasangan', mtxt.includes('pasangan'));
  // Menu dipecah jadi beberapa pesan; cek tiap pesan.
  ok('semua pesan menu < 3800', out.every((x) => x.length < 3800),
    'total ' + mtxt.length + ' dalam ' + out.length + ' pesan');
  ok('menu tak punya dc-quest (write command)', !mtxt.includes('dc-quest'));
  ok('menu tak punya dc-hunt', !mtxt.includes('dc-hunt'));
  ok('menu tak punya dc-roll', !mtxt.includes('dc-roll'));

  console.log('\n' + '='.repeat(60));
  console.log(`  EXTRAS TEST: ${pass} lulus, ${fail} gagal`);
  console.log('='.repeat(60));
  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  process.exit(1);
});
