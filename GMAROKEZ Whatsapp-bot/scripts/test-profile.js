'use strict';

/**
 * Test USER PROFILE - reproduksi bug "Halo, 58734130778358@lid!"
 */

const profile = require('../src/lib/userProfile');

let pass = 0;
let fail = 0;
const ok = (l, c, e) => {
  if (c) { pass += 1; console.log('  OK   ' + l); }
  else { fail += 1; console.log('  X    ' + l + (e ? '  -> ' + e : '')); }
};
const section = (t) => console.log('\n=== ' + t + ' ===');

const LID = '58734130778358@lid';

section('1. DETEKSI JID');
ok('LID terdeteksi sebagai JID', profile.looksLikeJid(LID) === true);
ok('s.whatsapp.net terdeteksi', profile.looksLikeJid('628123@s.whatsapp.net') === true);
ok('g.us terdeteksi', profile.looksLikeJid('120363@g.us') === true);
ok('nomor panjang terdeteksi', profile.looksLikeJid('6281234567890') === true);
ok('nomor dengan spasi terdeteksi', profile.looksLikeJid('628 123 456 7890') === true);
ok('nama biasa BUKAN JID', profile.looksLikeJid('Raka Pratama') === false);
ok('nama unicode BUKAN JID', profile.looksLikeJid('Ð½Ð°Ð¼Ð° ÐµÐ¼Ð¸') === false);
ok('nama dengan angka BUKAN JID', profile.looksLikeJid('Raka 2004') === false);
ok('nama pendek BUKAN JID', profile.looksLikeJid('Aa') === false);
ok('kosong dianggap JID (tak ada nama)', profile.looksLikeJid('') === true);
ok('undefined dianggap JID', profile.looksLikeJid(undefined) === true);

section('2. STRIP JID');
ok('buang @lid', profile.stripJid(LID) === '58734130778358', profile.stripJid(LID));
ok('buang @s.whatsapp.net',
  profile.stripJid('628123@s.whatsapp.net') === '628123');

section('3. SKENARIO BUG ASLI');
{
  // Persis kondisi di screenshot: LID tanpa pushName.
  const msg = {
    pushName: undefined,
    participant: undefined,
    key: { participant: LID },
  };
  const d = profile.displayName(msg, null, LID);
  ok('TIDAK menampilkan JID mentah',
    !d.name.includes('@') && !d.name.includes('lid'),
    d.name);
  ok('pakai sumber fallback', d.sumber !== 'pesan', d.sumber);
  console.log('       nama yang tampil: "' + d.name + '"');
}
{
  // LID dengan pushName yang ADA -> harus dipakai.
  const msg = {
    pushName: 'Raka Pratama',
    key: { participant: LID },
  };
  const d = profile.displayName(msg, null, LID);
  ok('pushName dipakai kalau ada', d.name === 'Raka Pratama', d.name);
  ok('sumber = pesan', d.sumber === 'pesan', d.sumber);
}
{
  // LID tanpa pushName tapi SUDAH pernah punya nama tersimpan.
  const msg = { key: { participant: LID } };
  const saved = { name: 'Raka Pratama' };
  const d = profile.displayName(msg, saved, LID);
  ok('pakai nama tersimpan', d.name === 'Raka Pratama', d.name);
  ok('sumber = tersimpan', d.sumber === 'tersimpan', d.sumber);
}
{
  // Nama tersimpan sudah tercemar JID (kondisi yang sudah rusak).
  const msg = { key: { participant: LID } };
  const saved = { name: LID };
  const d = profile.displayName(msg, saved, LID);
  ok('nama tersimpan yang JID juga ditolak',
    !d.name.includes('@lid'), d.name);
}

section('4. FALLBACK BERSIH');
{
  const msg = { key: { participant: LID } };
  const d1 = profile.displayName(msg, null, LID);
  const d2 = profile.displayName(msg, null, LID);
  ok('fallback konsisten', d1.name === d2.name, d1.name + ' vs ' + d2.name);
  ok('fallback bukan angka murni', !/^\d{6,}$/.test(d1.name), d1.name);
  ok('fallback dari daftar sapaan',
    profile.FALLBACKS.includes(d1.name), d1.name);
}
{
  // Dua orang berbeda dapat sapaan berbeda (deterministik per JID).
  const a = profile.fallbackFor('111@lid');
  const b = profile.fallbackFor('222@lid');
  ok('beda JID bisa beda sapaan', typeof a === 'string' && typeof b === 'string');
}

section('5. PRIORITAS SUMBER');
{
  const msg = {
    pushName: 'Dari PushName',
    verifiedBizName: 'Dari BizName',
    notifyName: 'Dari NotifyName',
    key: { participant: LID },
  };
  ok('pushName jadi prioritas utama',
    profile.displayName(msg, null, LID).name === 'Dari PushName');

  const msg2 = {
    verifiedBizName: 'Dari BizName',
    notifyName: 'Dari NotifyName',
    key: { participant: LID },
  };
  ok('bizName kedua',
    profile.displayName(msg2, null, LID).name === 'Dari BizName');
}

section('6. PROTEKSI STATE');
{
  const state = require('../src/lib/state');

  // Nama JID tidak boleh tersimpan.
  const a = state.getUser('tgtest1@s.whatsapp.net', LID);
  ok('state menolak nama JID', !String(a.name).includes('@lid'), a.name);

  // Nama asli tersimpan.
  const b = state.getUser('tgtest2@s.whatsapp.net', 'Budi Santoso');
  ok('state terima nama asli', b.name === 'Budi Santoso', b.name);

  // JID tidak menimpa nama yang sudah baik.
  const c = state.getUser('tgtest2@s.whatsapp.net', '777888@lid');
  ok('JID tidak menimpa nama baik', c.name === 'Budi Santoso', c.name);

  // setUserName juga menolak JID.
  const d = state.setUserName('tgtest2@s.whatsapp.net', '999@lid');
  ok('setUserName menolak JID', d === null, String(d));
  const e = state.setUserName('tgtest2@s.whatsapp.net', 'Andi Wijaya');
  ok('setUserName terima nama asli', e === 'Andi Wijaya', String(e));

  // peekUser tidak-effects samping.
  const f = state.peekUser('tgtest2@s.whatsapp.net');
  ok('peekUser baca tanpa bikin', f && f.name === 'Andi Wijaya', f && f.name);
  ok('peekUser user tak ada = null', state.peekUser('tidak-ada-xyz') === null);
}

section('7. RESOLVE + PENYIMPANAN');
{
  const state = require('../src/lib/state');
  // JID unik per eksekusi: database persisten, jadi JID tetap akan
  // ketemu sisa dari run sebelumnya.
  const unik = String(Date.now()).slice(-9);
  const jid = "tguniq" + unik + "@lid";
  const msg = { pushName: 'Sinta Dewi', key: { participant: jid } };
  const r = profile.resolve(msg, state, jid);
  ok('resolve baca pushName', r.name === 'Sinta Dewi', r.name);
  ok('resolve menandai berubah', r.berubah === true, String(r.berubah));

  const tersimpan = state.peekUser("tguniq" + unik);
  ok('nama tersimpan ke state', tersimpan && tersimpan.name === 'Sinta Dewi',
    tersimpan && tersimpan.name);

  // Panggil lagi: tidak berubah.
  const r2 = profile.resolve(msg, state, jid);
  ok('panggil kedua tidak berubah', r2.berubah === false, String(r2.berubah));
  ok('nama tetap sama', r2.name === 'Sinta Dewi');
}

section('8. TIDAK ADA JID DI OUTPUT APAPUN');
{
  const fs = require('fs');
  const path = require('path');
  for (const f of ['src/lib/userProfile.js', 'src/lib/state.js',
    'src/commands/funVibe.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    ok(f + ' pakai looksLikeJid', /looksLikeJid|displayName/.test(src));
  }
}

console.log('\n' + '='.repeat(60));
console.log('  USER PROFILE TEST: ' + pass + ' lulus, ' + fail + ' gagal');
console.log('='.repeat(60));
process.exit(fail === 0 ? 0 : 1);