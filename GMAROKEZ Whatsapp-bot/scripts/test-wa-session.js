'use strict';

/**
 * Test untuk modul session repair / decrypt self-heal.
 * Jalankan: node scripts/test-wa-session.js
 *
 * Menguji dengan file auth FAKE di folder sementara, sehingga
 * aman dan tidak menyentuh session asli.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  TtlMapCache,
  MessageStore,
  SessionRepair,
  sessionFileNameFor,
  isDesync,
  isFatal,
} = require('../src/lib/waSession');

let pass = 0;
let fail = 0;
const ok = (m) => { pass++; console.log('  OK ' + m); };
const bad = (m) => { fail++; console.log('  X ' + m); };

/* ---------- 1. Deteksi pola error ---------- */
console.log('\n=== TEST WA SESSION REPAIR ===\n');
console.log('-- 1. Deteksi pola error libsignal');

const desyncCases = [
  ['Over 2000 messages into the future!', true],
  ['Session error:SessionError: Over 2000 messages into the future!', true],
  ['failed to decrypt message: Bad MAC', true],
  ['Key used already or never filled', true],
  ['Missing pre-key', true],
  ['chain closed', true],
  ['connected to server', false],
  ['message received', false],
];
for (const [text, expected] of desyncCases) {
  const got = isDesync(text);
  if (got === expected) ok(`isDesync("${text.slice(0, 42)}") = ${got}`);
  else bad(`isDesync("${text.slice(0, 42)}") = ${got}, harusnya ${expected}`);
}

const fatalCases = [
  ['Over 2000 messages into the future!', true],
  ['Bad MAC', true],
  ['connected to server', false],
];
for (const [text, expected] of fatalCases) {
  const got = isFatal(text);
  if (got === expected) ok(`isFatal("${text.slice(0, 34)}") = ${got}`);
  else bad(`isFatal("${text.slice(0, 34)}") = ${got}, harusnya ${expected}`);
}

/* ---------- 2. TtlMapCache (msgRetryCounterCache) ---------- */
console.log('\n-- 2. msgRetryCounterCache (CacheStore interface)');
const cache = new TtlMapCache(50, 3);
cache.set('a', 1);
cache.set('b', 2);
if (cache.get('a') === 1) ok('get() membaca nilai');
else bad('get() gagal');
const mg = cache.mget(['a', 'b', 'zzz']);
if (mg.a === 1 && mg.b === 2 && mg.zzz === undefined) ok('mget() benar');
else bad('mget() salah: ' + JSON.stringify(mg));
if (cache.get('zzz') === undefined) ok('key hilang -> undefined');
else bad('key hilang tidak undefined');
if (cache.del('a') === true && cache.get('a') === undefined) ok('del() menghapus');
else bad('del() gagal');
cache.set('x', 9); cache.reset();
if (cache.get('x') === undefined) ok('reset() mengosongkan');
else bad('reset() gagal');
// TTL
const c2 = new TtlMapCache(10);
c2.set('ttl', 1);
setTimeout(() => {
  if (c2.get('ttl') === undefined) ok('TTL enforced (nilai kadaluarsa)');
  else bad('TTL tidak bekerja');
  // max/evict
  const c3 = new TtlMapCache(60000, 3);
  c3.set('1', 1); c3.set('2', 2); c3.set('3', 3); c3.set('4', 4);
  if (c3.m.size <= 3) ok('batas max evict (size=' + c3.m.size + ')');
  else bad('evict tidak bekerja, size=' + c3.m.size);

  part3();
}, 80);

function part3() {
  /* ---------- 3. MessageStore (getMessage) ---------- */
  console.log('\n-- 3. MessageStore untuk getMessage');
  const ms = new MessageStore(3, 60000);
  const k1 = { id: 'ABC', remoteJid: '628@s.whatsapp.net' };
  ms.save(k1, { conversation: 'halo' });
  if (ms.get(k1) && ms.get(k1).conversation === 'halo') ok('getMessage menemukan pesan');
  else bad('getMessage gagal');
  if (ms.get({ id: 'ZZZ', remoteJid: '628@s.whatsapp.net' }) === undefined) ok('pesan tak dikenal -> undefined');
  else bad('pesan tak dikenal salah');
  // evict
  ms.save({ id: 'D1', remoteJid: 'x' }, { c: 1 });
  ms.save({ id: 'D2', remoteJid: 'x' }, { c: 2 });
  ms.save({ id: 'D3', remoteJid: 'x' }, { c: 3 });
  if (ms.m.size <= 3) ok('MessageStore evict (size=' + ms.m.size + ')');
  else bad('MessageStore evict gagal');

  /* ---------- 4. Nama file session ---------- */
  console.log('\n-- 4. Format nama file session');
  const fn = sessionFileNameFor('628123@s.whatsapp.net', 0);
  if (fn.startsWith('session-') && fn.endsWith('.json') && !fn.includes('/') && !fn.includes(':')) {
    ok('nama file valid: ' + fn);
  } else {
    bad('nama file tidak valid: ' + fn);
  }

  /* ---------- 5. Auto-repair: hapus session, JAGA creds.json ---------- */
  console.log('\n-- 5. Auto-repair (hapus session, creds.json aman)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'warepair-'));
  // Isi folder auth fake
  fs.writeFileSync(path.join(dir, 'creds.json'), '{"noiseKey":"KEEP"}');
  fs.writeFileSync(path.join(dir, 'pre-key-1.json'), '{"preKey":"KEEP"}');
  fs.writeFileSync(path.join(dir, 'pre-key-2.json'), '{"preKey":"KEEP"}');
  fs.writeFileSync(path.join(dir, 'app-state-sync-key-xyz.json'), '{"k":"KEEP"}');
  fs.writeFileSync(path.join(dir, 'session-628@s.whatsapp.net-0.json'), '{"session":1}');
  fs.writeFileSync(path.join(dir, 'session-628@s.whatsapp.net-1.json'), '{"session":2}');

  const logs = [];
  const fakeLog = { warn: (m) => logs.push(m), log: (m) => logs.push(m) };
  const repair = new SessionRepair({ authDir: dir, logger: fakeLog, maxFixes: 5, cooldownMs: 0 });

  // Spike error terus-menerus
  for (let i = 0; i < 5; i++) {
    repair.observe('Session error:SessionError: Over 2000 messages into the future!');
  }

  const remaining = fs.readdirSync(dir);
  const credsStill = remaining.includes('creds.json');
  const preKeysStill = remaining.some((f) => f.startsWith('pre-key-'));
  const sessionsGone = !remaining.some((f) => f.startsWith('session-'));

  if (credsStill) ok('creds.json TIDAK dihapus (login aman)');
  else bad('creds.json terhapus! BAHAYA');
  if (preKeysStill) ok('pre-key*.json dipertahankan');
  else bad('pre-key terhapus');
  if (sessionsGone) ok('session-*.json yang desync dihapus');
  else bad('session tidak dihapus, tersisa: ' + remaining.filter((f) => f.startsWith('session-')).join(','));
  if (logs.some((l) => /session di-reset/.test(l))) ok('repair memberi log info');
  else bad('tidak ada log repair: ' + JSON.stringify(logs));

  // Status
  const st = repair.status();
  if (st.fixesDone >= 1) ok('status() melaporkan fixesDone=' + st.fixesDone);
  else bad('status fixesDone salah');

  /* ---------- 6. Anti-loop: batas maxFixes ---------- */
  console.log('\n-- 6. Anti-loop (batas perbaikan)');
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'warepair2-'));
  fs.writeFileSync(path.join(dir2, 'creds.json'), '{}');
  fs.writeFileSync(path.join(dir2, 'session-a.json'), '{}');
  const r2 = new SessionRepair({ authDir: dir2, logger: fakeLog, maxFixes: 2, cooldownMs: 0 });
  let fixed = 0;
  for (let i = 0; i < 40; i++) {
    fs.writeFileSync(path.join(dir2, 'session-a.json'), '{}');
    if (r2.repair()) fixed++;
  }
  if (fixed <= 2) ok('repair berhenti setelah maxFixes (dipanggil ' + fixed + 'x)');
  else bad('repair tidak membatasi diri: ' + fixed);

  /* ---------- 7. Error takmerz & folder tak ada tidak crash ---------- */
  console.log('\n-- 7. Robustness');
  const r3 = new SessionRepair({ authDir: path.join(dir, 'TIDAK_ADA'), logger: fakeLog });
  let threw = false;
  try { r3.observe('Over 2000 messages into the future!'); r3.observe('Over 2000 messages into the future!'); r3.observe('Over 2000 messages into the future!'); r3.observe('Over 2000 messages into the future!'); r3.observe('Over 2000 messages into the future!'); } catch (e) { threw = true; }
  if (!threw) ok('auth folder hilang -> tidak crash');
  else bad('crash saat auth folder hilang');
  let threw2 = false;
  try { r3.observe(null); r3.observe(undefined); r3.observe(''); r3.observe(12345); } catch (e) { threw2 = true; }
  if (!threw2) ok('input-null/angka tidak crash');
  else bad('crash pada input junk');

  // fs.rmdir removal
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(dir2, { recursive: true, force: true });

  console.log('\n===================================');
  console.log(`PASS: ${pass}  FAIL: ${fail}`);
  console.log('===================================\n');
  process.exit(fail > 0 ? 1 : 0);
}
