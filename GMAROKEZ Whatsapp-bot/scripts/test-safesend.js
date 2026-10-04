'use strict';

/**
 * Test untuk src/lib/safeSend.js
 * Jalankan: node scripts/test-safesend.js
 *
 * Fokus: error "chat ditutup" (403 forbidden) yang dulu naik jadi
 * unhandledRejection harus jadi diam-diam dilewati.
 */

const path = require('path');
const ss = require('../src/lib/safeSend');

let pass = 0;
let fail = 0;
const ok = (label, cond, extra = '') => {
  console.log((cond ? '  OK   ' : '  FAIL ') + label + (extra ? ' -> ' + extra : ''));
  cond ? pass++ : fail++;
};

/** Socket yang bisa disuruh gagal dengan error tertentu. */
function makeSock(errToThrow) {
  const sent = [];
  const self = {
    sent,
    calls: 0,
  };
  // Sengaja pakai function (bukan arrow) lalu rujuk `self`, supaya
  // tidak bergantung pada `this` yang tidak di-bind saat dipanggil
  // sebagai method Baileys.
  self.sendMessage = async (jid, payload) => {
    self.calls += 1;
    if (errToThrow) throw errToThrow;
    sent.push({ jid, payload });
    return { key: { id: 'ok' } };
  };
  return self;
}

/** Error dengan bentuk seperti Baileys: nested output.statusCode. */
function baileysError(statusCode, message) {
  const e = new Error(message);
  e.output = { statusCode };
  return e;
}

(async () => {
  console.log('\n=== 1. KLASIFIKASI ERROR ===\n');

  ok('403 forbidden = permanen',
    ss.isPermanent(baileysError(403, 'forbidden')));
  ok('404 item-not-found = permanen',
    ss.isPermanent(baileysError(404, 'item-not-found')));
  ok('410 gone = permanen',
    ss.isPermanent(baileysError(410, 'gone')));
  ok('not-authorized = permanen',
    ss.isPermanent(new Error('not-authorized')));
  ok('timeout BUKAN permanen',
    !ss.isPermanent(new Error('timeout after 45000ms')));
  ok('rate limit BUKAN permanen',
    !ss.isPermanent(baileysError(429, 'too many requests')));

  console.log('\n=== 2. KIRIM NORMAL ===\n');
  ss.reset();

  const good = makeSock(null);
  const r = await ss.safeSend(good, 'a@s.whatsapp.net', { text: 'halo' });
  ok('balasan normal terkirim', r !== null && good.sent.length === 1);
  ok('payload utuh', good.sent[0].payload.text === 'halo');

  const r2 = await ss.sendText(good, 'b@s.whatsapp.net', 'hai', { mentions: ['x@s.whatsapp.net'] });
  ok('sendText dasar jalan', r2 !== null);
  ok('mentions MASUK payload (bukan argumen 3)',
    good.sent[1].payload.mentions[0] === 'x@s.whatsapp.net');
  ok('text tetap ada walau opts ada',
    good.sent[1].payload.text === 'hai');

  console.log('\n=== 3. ERROR PERMANEN TIDAK MELEMPAR ===\n');
  ss.reset();

  const forb = makeSock(baileysError(403, 'forbidden'));
  let dilempar = null;
  try {
    await ss.safeSend(forb, 'grup@x', { text: 'test' });
  } catch (e) {
    dilempar = e;
  }
  ok('403 tidak melempar (tidak jadi unhandledRejection)', dilempar === null,
    dilempar ? dilempar.message : '');
  ok('JID 403 di-block setelah percobaan', ss.isBlocked('grup@x') === true);
  ok('alasannya tersimpan', String(ss.reason('grup@x')).includes('forbidden'));

  console.log('\n=== 4. JID DI-BLOCK DILEWATI (anti-spam) ===\n');
  const percobaanSebelum = forb.calls;
  await ss.safeSend(forb, 'grup@x', { text: 'percobaan kedua' });
  await ss.safeSend(forb, 'grup@x', { text: 'percobaan ketiga' });
  ok('tidak menembak server lagi setelah di-block',
    forb.calls === percobaanSebelum,
    'calls=' + forb.calls + ' (sebelumnya ' + percobaanSebelum + ')');

  console.log('\n=== 5. JID LAIN MASIH BISA KIRIM ===\n');
  const lain = makeSock(null);
  const r5 = await ss.safeSend(lain, 'grup2@x', { text: 'masih jalan' });
  ok('grup lain tidak terpengaruh blokir', r5 !== null && lain.sent.length === 1);

  console.log('\n=== 6. RESET MEMBERSIHKAN BLOKIR ===\n');
  ss.reset('grup@x');
  ok('reset per-JID membuka akses', ss.isBlocked('grup@x') === false);

  const forb2 = makeSock(baileysError(403, 'forbidden'));
  const before = forb2.calls;
  await ss.safeSend(forb2, 'grup@x', { text: 'percobaan setelah reset' });
  ok('setelah reset JID dicoba lagi', forb2.calls === before + 1,
    'calls=' + forb2.calls);

  console.log('\n=== 7. ERROR TRANSIEN TIDAK DI-BLOCK ===\n');
  ss.reset();
  const slow = makeSock(new Error('timeout after 45000ms'));
  const r7 = await ss.safeSend(slow, 'grup3@x', { text: 'test' });
  ok('timeout tidak melempar', r7 === null);
  ok('timeout tidak memblokir JID (bisa dicoba lagi)',
    ss.isBlocked('grup3@x') === false);

  console.log('\n=== 8. EDGE CASE ===\n');
  ss.reset();
  const sock = makeSock(null);
  ok('jid kosong -> null, tidak error',
    (await ss.safeSend(sock, '', { text: 'x' })) === null);
  ok('sock tanpa sendMessage -> null',
    (await ss.safeSend({}, 'a@s', { text: 'x' })) === null);
  ok('payload kosong -> null',
    (await ss.safeSend(sock, 'a@s', null)) === null);
  ok('socket tetap utuh setelah error (tidak perlu reset)', typeof sock.sendMessage === 'function');

  /* ---- 9. INTEGRASI: ctx.reply tidak melempar ---- */
  console.log('\n=== 9. INTEGRASI HANDLER ===\n');
  const fs = require('fs');
  const handlerSrc = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'handler.js'), 'utf8'
  );
  ok('handler.js mengimpor safeSend',
    /require\('\.\/lib\/safeSend'\)/.test(handlerSrc));
  ok('ctx.reply memakai safeSend',
    /reply:[\s\S]{0,120}safeSend\(/.test(handlerSrc));
  ok('tidak ada ctx.reply yang memanggil sock.sendMessage langsung',
    !/reply:[\s\S]{0,120}sock\.sendMessage/.test(handlerSrc));

  const idx = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  ok('index.js tidak lagi kirim welCOME tanpa penjaga',
    !/await sock\.sendMessage\(ev\.id/.test(idx));
  ok('index.js memakai safeSend/sendText',
    /require\('\.\/src\/lib\/safeSend'\)/.test(idx));
  ok('welcomer bawaan hormati .welcomer (anti sapaan ganda)',
    /if \(!g\.welcomerOn\)/.test(idx));

  console.log('\n' + '='.repeat(40));
  console.log(
    'SAFESEND TEST: ' + pass + ' lulus, ' + fail + ' gagal'
  );
  console.log('='.repeat(40));
  process.exit(fail ? 1 : 0);
})();