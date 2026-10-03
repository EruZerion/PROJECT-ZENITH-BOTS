'use strict';

/**
 * Test untuk MEDIA, INFORMASI & UTILITY (.wiki .cuaca .ssweb .qr .ocr)
 * Jalankan: node scripts/test-media.js
 *
 * Test utama memakai STUB supaya deterministik & tidak bergantung internet.
 * Tambahkan `--live` untuk smoke test ke API sungguhan.
 */

const W = require('../src/lib/weather');
const SC = require('../src/lib/screenshot');
const M = require('../src/commands/media');
const O = require('../src/lib/ocr');

let pass = 0;
let fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass += 1; console.log('  OK   ' + label); }
  else { fail += 1; console.log('  X    ' + label + (extra ? '  -> ' + extra : '')); }
}
const section = (t) => console.log('\n=== ' + t + ' ===');

/* ---------- mock ctx ---------- */
function makeCtx(rawArgs = []) {
  const out = [];
  const sent = [];
  return {
    out, sent,
    ctx: {
      sock: { sendMessage: async (jid, m) => { sent.push({ jid, msg: m }); if (m.text) out.push(m.text); } },
      msg: { message: {} },
      jid: 'grp@s.whatsapp.net', isGroup: true,
      sender: '628999@s.whatsapp.net', name: 'Tester',
      rawArgs,
      reply: async (c) => out.push(c),
    },
  };
}

/* ============================================================ */
section('1. CUACA: KODE WMO');

// Open-Meteo memakai 28 kode WMO distinct (bukan 36 seperti yang biasa
// dikira orang — angka 4,5,6,7,8 dst. memang tidak dipakai).
const WMO_KEYS = Object.keys(W.WMO).map(Number);
ok('28 kode WMO terpetakan', WMO_KEYS.length === 28, String(WMO_KEYS.length));
ok('kode WMO unik', new Set(WMO_KEYS).size === WMO_KEYS.length);
ok('semua kode genap/known valid', WMO_KEYS.every((k) => k >= 0 && k <= 99), JSON.stringify(WMO_KEYS));
ok('kode 0 = Cerah', W.describeWeather(0)[0] === 'Cerah', W.describeWeather(0)[0]);
ok('kode 0 punya emoji', typeof W.describeWeather(0)[1] === 'string' && W.describeWeather(0)[1].length > 0);
ok('kode 61 = Hujan ringan', W.describeWeather(61)[0] === 'Hujan ringan', W.describeWeather(61)[0]);
ok('kode 95 = Badai petir', W.describeWeather(95)[0] === 'Badai petir', W.describeWeather(95)[0]);
ok('kode tak dikenal -> Tidak diketahui', W.describeWeather(999)[0] === 'Tidak diketahui');
// Number(null) = 0 dan 0 = "Cerah", jadi null harus dicek eksplisit.
ok('null TIDAK salah jadi Cerah', W.describeWeather(null)[0] === 'Tidak diketahui', W.describeWeather(null)[0]);
ok('undefined aman', W.describeWeather(undefined)[0] === 'Tidak diketahui');
ok('string kosong aman', W.describeWeather('')[0] === 'Tidak diketahui');
ok('NaN aman', W.describeWeather(NaN)[0] === 'Tidak diketahui');
ok('semua nilai array 2', Object.values(W.WMO).every((v) => Array.isArray(v) && v.length === 2));
ok('semua kondisi berawalan huruf kapital',
  Object.values(W.WMO).every((v) => /^[A-Z]/.test(v[0])), 'ADA YANG HURUF KECIL');

section('2. CUACA: ARAH ANGIN');
ok('0 deg = Utara', W.windDirection(0) === 'Utara', W.windDirection(0));
ok('90 deg = Timur', W.windDirection(90) === 'Timur', W.windDirection(90));
ok('180 deg = Selatan', W.windDirection(180) === 'Selatan', W.windDirection(180));
ok('270 deg = Barat', W.windDirection(270) === 'Barat', W.windDirection(270));
ok('360 deg = Utara (wrap)', W.windDirection(360) === 'Utara', W.windDirection(360));
ok('45 deg = Timur Laut', W.windDirection(45) === 'Timur Laut', W.windDirection(45));
ok('null aman', typeof W.windDirection(null) === 'string');

/* ============================================================ */
section('3. SCREENSHOT: VALIDASI URL (anti-SSRF)');

const BAD = [
  ['http://127.0.0.1:3000', 'blocked'],
  ['http://localhost:8080', 'blocked'],
  ['http://0.0.0.0', 'blocked'],
  ['http://169.254.169.254/latest/meta-data/', 'blocked'],
  ['http://metadata.google.internal/', 'blocked'],
  ['http://100.100.100.200/', 'blocked'],
  ['http://10.0.0.5/', 'blocked'],
  ['http://192.168.1.1/', 'blocked'],
  ['http://172.16.0.1/', 'blocked'],
  ['http://172.31.255.1/', 'blocked'],
  ['http://127.1.2.3/', 'blocked'],
  ['http://printer.local', 'blocked'],
  ['http://server.internal', 'blocked'],
  ['http://nas.lan', 'blocked'],
  ['http://db.corp', 'blocked'],
  ['file:///etc/passwd', 'protocol'],
  ['ftp://example.com', 'protocol'],
  ['javascript:alert(1)', 'protocol'],
  ['data:text/html,<h1>x', 'protocol'],
];
for (const [url, reason] of BAD) {
  const r = SC.validateUrl(url);
  ok('tolak ' + url.slice(0, 38), !r.ok && r.reason === reason,
    r.ok ? 'DITERIMA (BAHAYA)' : 'alasan=' + r.reason);
}

const GOOD = [
  ['https://google.com', 'google.com'],
  ['example.com', 'example.com'],
  ['http://wikipedia.org', 'wikipedia.org'],
  ['https://sub.domain.co.id/path?q=1', 'sub.domain.co.id'],
  ['https://8.8.8.8/', '8.8.8.8'],
  ['https://192.169.1.1/', '192.169.1.1'],
  ['https://www.youtube.com/watch?v=x', 'www.youtube.com'],
];
for (const [url, host] of GOOD) {
  const r = SC.validateUrl(url);
  ok('terima ' + url.slice(0, 38), r.ok && r.host === host,
    r.ok ? 'host=' + r.host : 'ditolak: ' + r.reason);
}

ok('URL kosong ditolak', SC.validateUrl('').reason === 'empty');
ok('null aman', SC.validateUrl(null).reason === 'empty');
ok('URL kepanjangan ditolak', SC.validateUrl('https://a.com/' + 'x'.repeat(600)).reason === 'toolong');
// Catatan: `new URL()` sudah menolak IP octet >255 lebih awal dengan
// reason "invalid", jadi jangan mengharap reason "invalidip" di sini.
ok('IP octet >255 ditolak', SC.validateUrl('http://999.999.999.999/').ok === false,
  SC.validateUrl('http://999.999.999.999/').reason);
ok('IP octet >255 tidak pernah ok', !SC.validateUrl('http://256.1.1.1/').ok,
  SC.validateUrl('http://256.1.1.1/').reason);
ok('IPv6 loopback diblokir', SC.validateUrl('http://[::1]/').ok === false);
ok('scheme otomatis ditambahkan', SC.validateUrl('example.com').url.startsWith('https://'));

section('4. SCREENSHOT: KONSTAN');
ok('MAX_BYTES <= 5MB', SC.MAX_BYTES <= 5 * 1024 * 1024, String(SC.MAX_BYTES));
ok('169.254.169.254 di blocklist', SC.BLOCKED_HOSTS.includes('169.254.169.254'));

/* ============================================================ */
section('5. OCR: STATUS & KONSTAN');

const st = O.status();
ok('tesseract terpasang', st.available === true, st.initError || 'tersedia');
ok('worker belum aktif sebelum dipakai', st.workerActive === false);
ok('idle timeout 5 menit', st.idleTimeoutMs === 5 * 60 * 1000, String(st.idleTimeoutMs));
ok('maks gambar 5MB', O.MAX_BYTES === 5 * 1024 * 1024, String(O.MAX_BYTES));
ok('bahasa ind+eng', st.langs === 'ind+eng', st.langs);

section('6. OCR: VALIDASI BUFFER');

(async () => {
  {
    const r = await O.recognize(null);
    ok('buffer null ditolak', !r.ok && r.reason === 'empty', r.reason);
  }
  {
    const r = await O.recognize(Buffer.alloc(0));
    ok('buffer kosong ditolak', !r.ok && r.reason === 'empty', r.reason);
  }
  {
    const r = await O.recognize(Buffer.alloc(6 * 1024 * 1024));
    ok('buffer kegedean ditolak', !r.ok && r.reason === 'toolarge', r.reason);
  }

  section('7. COMMAND: VALIDASI INPUT (tanpa network)');

  {
    const t = makeCtx([]);
    await M.wiki(t.ctx);
    ok('.wiki tanpa argumen = bantuan', t.out.join(' ').includes('Wikipedia'));
  }
  {
    const t = makeCtx([]);
    await M.cuaca(t.ctx);
    ok('.cuaca tanpa argumen = bantuan', t.out.join(' ').includes('Cek Cuaca'));
  }
  {
    const t = makeCtx([]);
    await M.ssweb(t.ctx);
    ok('.ssweb tanpa argumen = bantuan', t.out.join(' ').includes('Screenshot'));
  }
  {
    const t = makeCtx([]);
    await M.qr(t.ctx);
    ok('.qr tanpa argumen = bantuan', t.out.join(' ').includes('QR Code'));
  }
  {
    const t = makeCtx([]);
    await M.ocr(t.ctx);
    ok('.ocr tanpa reply = bantuan', t.out.join(' ').includes('reply'));
  }
  {
    const t = makeCtx(['x'.repeat(1000)]);
    await M.qr(t.ctx);
    ok('.qr teks kepanjangan ditolak', t.out.join(' ').includes('Terlalu panjang'));
  }
  {
    const t = makeCtx([]);
    t.ctx.msg.message = {
      extendedTextMessage: { text: '.ocr', contextInfo: { quotedMessage: { conversation: 'halo' } } },
    };
    await M.ocr(t.ctx);
    ok('.ocr reply non-gambar ditolak', t.out.join(' ').includes('bukan gambar'),
      t.out.join(' ').slice(0, 60));
  }
  {
    const t = makeCtx(['http://169.254.169.254/']);
    await M.ssweb(t.ctx);
    ok('.ssweb URL metadata diblokir', t.out.join(' ').includes('diblokir'),
      t.out.join(' ').slice(0, 60));
  }

section('8. .qr MEMANG MENGHASILKAN PNG');

  {
    const t = makeCtx(['https://gmarokez.my.id']);
    await M.qr(t.ctx);
    const img = t.sent.find((s) => s.msg && s.msg.image);
    ok('gambar QR terkirim', Boolean(img), JSON.stringify(t.sent.map((s) => Object.keys(s.msg))));
    ok('PNG signature benar', img && img.msg.image[0] === 0x89 && img.msg.image[1] === 0x50);
    ok('ukuran > 1KB', img && img.msg.image.length > 1024, img ? String(img.msg.image.length) : '0');
    ok('caption memuat isi QR', img && String(img.msg.caption).includes('gmarokez'));
  }
  {
    const t = makeCtx(['6281234567890']);
    await M.qr(t.ctx);
    ok('QR untuk nomor HP', t.sent.some((s) => s.msg && s.msg.image));
  }
  {
    const t = makeCtx(['Halo dunia']);
    await M.qr(t.ctx);
    ok('QR untuk teks biasa', t.sent.some((s) => s.msg && s.msg.image));
  }
  {
    const t = makeCtx(['a'.repeat(300)]);
    await M.qr(t.ctx);
    const img = t.sent.find((s) => s.msg && s.msg.image);
    ok('caption panjang dipotong', img && img.msg.caption.length < 100,
      img ? String(img.msg.caption.length) : '0');
  }

  section('9. UTILITAS TEKS');

  ok('tidy buang karakter kontrol', !/[\u0000-\u0008]/.test(M._tidy('a\u0000b\u0001c')));
  ok('tidy rapatkan baris kosong', !/\n{3,}/.test(M._tidy('a\n\n\n\n\nb')));
  ok('tidy trim', M._tidy('  x  ') === 'x');
  ok('tidy null aman', M._tidy(null) === '');
  ok('clip potong panjang', M._clip('a'.repeat(3000), 100).length <= 100);
  ok('clip teks pendek utuh', M._clip('halo', 100) === 'halo');
  ok('QR_MAX 900', M._QR_MAX === 900);

  section('10. TERDAFTAR DI REGISTRY');

  const commands = require('../src/commands');
  for (const k of ['wiki', 'cuaca', 'ssweb', 'qr', 'ocr']) {
    ok('.' + k + ' terdaftar', typeof commands[k] === 'function');
  }
  ok('alias wikipedia', typeof commands.wikipedia === 'function');
  ok('alias weather', typeof commands.weather === 'function');
  ok('alias screenshot', typeof commands.screenshot === 'function');
  ok('alias qrcode', typeof commands.qrcode === 'function');

  {
    const t = makeCtx([]);
    await commands.menu(t.ctx);
    const menu = t.out.join('\n');
    // Nama kategori diubah jadi "MEDIA & UTILITY" (tanpa ", INFO")
// karena .wiki dan .cuaca sudah dipindah ke CARI & INFO.
ok('menu punya blok MEDIA', menu.includes('MEDIA & UTILITY'),
  'kategori MEDIA tidak ketemu');
    ok('menu sebut wiki', menu.includes('wiki'));
    ok('menu sebut cuaca', menu.includes('cuaca'));
    ok('semua pesan menu < 3800', t.out.every((x) => x.length < 3800),
    'total ' + menu.length + ' dalam ' + t.out.length + ' pesan');
  }

  section('11. ATURAN: TIDAK ADA FILE DISK');

  const fs = require('fs');
  const pathMod = require('path');
  const read = (f) => fs.readFileSync(pathMod.join(__dirname, '..', f), 'utf8');
  const sources = {
    'commands/media.js': read('src/commands/media.js'),
    'lib/wiki.js': read('src/lib/wiki.js'),
    'lib/weather.js': read('src/lib/weather.js'),
    'lib/screenshot.js': read('src/lib/screenshot.js'),
    'lib/ocr.js': read('src/lib/ocr.js'),
  };
  for (const [name, src] of Object.entries(sources)) {
    const bad = /writeFileSync|createWriteStream|appendFile/.test(src);
    ok(name + ' tidak tulis file', !bad, bad ? 'ADA PENULISAN FILE' : '');
  }
  ok('media.js tidak pegang database', !/state\.|getUser|addCoins/.test(sources['commands/media.js']));

  console.log('\n' + '='.repeat(60));
  console.log('  MEDIA TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(60));

  /* ---- live smoke test ---- */
  if (process.argv.includes('--live')) {
    console.log('\n=== 12. LIVE SMOKE TEST ===');

    try {
      const w = await W.getWeather('Jakarta');
      if (w.ok) {
        console.log('  OK   cuaca Jakarta -> ' + w.weather.temperature + 'C ' + w.weather.condition);
        ok('live: cuaca ada suhu', typeof w.weather.temperature === 'number');
      } else {
        fail += 1;
        console.log('  X    cuaca live gagal: ' + w.reason);
      }
    } catch (e) { fail += 1; console.log('  X    cuaca live error: ' + e.message); }

    try {
      const wk = require('../src/lib/wiki');
      const r = await wk.lookup('Indonesia');
      if (r.ok) {
        console.log('  OK   wiki Indonesia -> ' + r.article.title + ' (' + r.article.lang + ') gambar=' + (r.article.image ? 'ada' : 'tidak'));
        ok('live: wiki ada extract', r.article.extract.length > 50);
      } else {
        fail += 1;
        console.log('  X    wiki live gagal: ' + r.reason);
      }
    } catch (e) { fail += 1; console.log('  X    wiki live error: ' + e.message); }

    try {
      const c = await SC.capture('https://example.com');
      if (c.ok) {
        console.log('  OK   ssweb example.com -> PNG ' + c.buffer.length + ' bytes');
        ok('live: screenshot PNG', c.buffer[0] === 0x89);
      } else {
        fail += 1;
        console.log('  X    ssweb live gagal: ' + c.reason + ' ' + (c.detail || ''));
      }
    } catch (e) { fail += 1; console.log('  X    ssweb live error: ' + e.message); }

    console.log('\n  SETELAH LIVE: ' + pass + ' lulus, ' + fail + ' gagal');
  }

  await O.shutdown();
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (err) => {
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  await O.shutdown();
  process.exit(1);
});