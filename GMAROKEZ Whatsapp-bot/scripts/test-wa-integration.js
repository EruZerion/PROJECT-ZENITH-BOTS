'use strict';

/**
 * Uji INTEGRASI: apakah interceptor logger di index.js benar-benar
 * mendeteksi pesan error Baileys dan menjalankan auto-repair?
 *
 * Disimulasikan dengan membuat folder auth sementara berisi
 * session-*.json, lalu memanggil observeLog() dengan error asli
 * yang muncul di log Discloud.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const { SessionRepair, isDesync } = require('../src/lib/waSession');

let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log('  OK ' + m); };
const bad = (m) => { fail++; console.log('  X ' + m); };

console.log('\n=== TEST INTEGRASI SELF-HEAL (index.js) ===\n');

// Siapkan auth folder fake
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waint-'));
fs.writeFileSync(path.join(dir, 'creds.json'), '{"me":"KEEP","noiseKey":"KEEP"}');
fs.writeFileSync(path.join(dir, 'pre-key-1.json'), '{"KEEP":1}');
fs.writeFileSync(path.join(dir, 'session-628@s.whatsapp.net-0.json'), '{"corrupt":true}');
fs.writeFileSync(path.join(dir, 'session-628@s.whatsapp.net-1.json'), '{"corrupt":true}');

// Replika observeLog() dari index.js
const logs = [];
const repair = new SessionRepair({
  authDir: dir,
  logger: { warn: (m) => logs.push(m), log: (m) => logs.push(m) },
  maxFixes: 3,
  cooldownMs: 0,
});

function observeLog(args) {
  const parts = [];
  for (const a of args) {
    if (!a) continue;
    if (typeof a === 'string') parts.push(a);
    else if (a.err) parts.push(a.err.message || String(a.err));
    else if (a.reason) parts.push(a.reason);
    else if (a.message) parts.push(a.message);
  }
  repair.observe(parts.join(' '));
}

/* Bentuk argumen logger yang BENAR-BENAR dipakai Baileys:
 * logger.error({ key, err }, 'failed to decrypt message')
 * dan logger.error({...err obj...}, 'Session error:...')
 */
const realErrorObj = {
  err: Object.assign(new Error('Over 2000 messages into the future!'), {
    constructor: { name: 'SessionError' },
  }),
};

console.log('-- A. Bentuk logger.error(obj, msg) ala Baileys');
for (let i = 0; i < 6; i++) {
  observeLog([{ key: { id: 'X' + i, remoteJid: '628@s.whatsapp.net' }, err: new Error('Over 2000 messages into the future!') }, 'failed to decrypt message']);
}

const after = fs.readdirSync(dir);
if (after.includes('creds.json')) ok('creds.json tetap ada (tidak logout)');
else bad('creds.json hilang! logout paksa');
if (after.some((f) => f.startsWith('pre-key'))) ok('pre-key tetap ada');
else bad('pre-key hilang');
if (!after.some((f) => f.startsWith('session-'))) ok('session corrupt terhapus (perbaikan berjalan)');
else bad('session masih ada: ' + after.filter((f) => f.startsWith('session-')).join(','));
if (logs.some((l) => /session di-reset/.test(l))) ok('log announces repair');
else bad('tidak ada log repair');

/* ---- B. Error hanya string ---- */
console.log('\n-- B. Bentuk string polos');
const logs2 = [];
const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'waint2-'));
fs.writeFileSync(path.join(dir2, 'creds.json'), '{}');
fs.writeFileSync(path.join(dir2, 'session-x.json'), '{}');
const r2 = new SessionRepair({ authDir: dir2, logger: { warn: (m) => logs2.push(m) }, cooldownMs: 0, maxFixes: 2 });
for (let i = 0; i < 6; i++) r2.observe('Session error:SessionError: Over 2000 messages into the future!');
if (!fs.readdirSync(dir2).some((f) => f.startsWith('session-'))) ok('string path juga memperbaiki');
else bad('string path tidak memperbaiki');
if (fs.readdirSync(dir2).includes('creds.json')) ok('creds.json aman (string path)');
else bad('creds.json hilang (string path)');

/* ---- C. Log tenang / tidak crash ---- */
console.log('\n-- C. Log normal tidak memicu repair');
const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'waint3-'));
fs.writeFileSync(path.join(dir3, 'session-keep.json'), '{}');
const r3 = new SessionRepair({ authDir: dir3, logger: { warn: () => {} }, cooldownMs: 0 });
const noise = [
  'server nice', 'connection closed', 'sock ws on', 'get message', 'clear',
  'recv: msg', 'updated presence', 'blocklist set', 'connection lost',
];
let crashed = false;
try { for (let i = 0; i < 50; i++) r3.observe(pick(noise)); } catch (e) { crashed = true; }
if (!crashed) ok('50 log normal tidak crash');
else bad('crash saat log normal');
if (fs.readdirSync(dir3).some((f) => f.startsWith('session-'))) ok('session TIDAK dihapus saat log normal');
else bad('session terhapus padahal tidak ada error dekripsi');

function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

/* ---- D. Anti-spam log ---- */
console.log('\n-- D. Log error tidak membanjiri panel');
const logs4 = [];
const dir4 = fs.mkdtempSync(path.join(os.tmpdir(), 'waint4-'));
const r4 = new SessionRepair({ authDir: dir4, logger: { warn: (m) => logs4.push(m) }, cooldownMs: 999999999, maxFixes: 99 });
for (let i = 0; i < 500; i++) r4.observe('Over 2000 messages into the future!');
if (logs4.length <= 25) ok('500 error -> hanya ' + logs4.length + ' baris log (throttled)');
else bad('log membanjiri: ' + logs4.length + ' baris dari 500 error');

/* ---- E. Repair refused saat cooldown ---- */
console.log('\n-- E. Cooldown mencegah repair berulang');
const dir5 = fs.mkdtempSync(path.join(os.tmpdir(), 'waint5-'));
fs.writeFileSync(path.join(dir5, 'session-a.json'), '{}');
const r5 = new SessionRepair({ authDir: dir5, logger: { warn: () => {} }, cooldownMs: 60000, maxFixes: 99 });
const first = r5.repair();
const second = r5.repair();
if (first === true && second === false) ok('repair pertama jalan, kedua kena cooldown');
else bad(`cooldown salah: first=${first} second=${second}`);

[dir, dir2, dir3, dir4, dir5].forEach((d) => fs.rmSync(d, { recursive: true, force: true }));

console.log('\n===================================');
console.log(`PASS: ${pass}  FAIL: ${fail}`);
console.log('===================================\n');
process.exit(fail > 0 ? 1 : 0);
