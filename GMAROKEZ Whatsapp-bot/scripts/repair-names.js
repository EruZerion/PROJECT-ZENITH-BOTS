'use strict';

/**
 * PERBAIKI NAMA TERCEMAR.
 *
 * User yang namanya sudah ketulis JID (dari versi bot lama) akan
 * dibersihkan supaya tidak tampil "Halo, 587...@lid!" lagi.
 *
 * Nama aslinya tidak bisa ditebak, jadi dibersihkan ke "Pemain".
 * Begitu user itu kirim pesan dengan pushName yang benar, bot akan
 * menyimpannya otomatis (userProfile.resolve).
 *
 * Jalankan: node scripts/repair-names.js
 */

const fs = require('fs');
const path = require('path');

const P = path.join(__dirname, '..', 'database', 'db.json');
const { looksLikeJid } = require('../src/lib/userProfile');

if (!fs.existsSync(P)) {
  console.log('db.json belum ada - tidak ada yang perlu diperbaiki.');
  process.exit(0);
}

const db = JSON.parse(fs.readFileSync(P, 'utf8'));
const rusak = [];

for (const [key, u] of Object.entries(db.users || {})) {
  if (u && looksLikeJid(u.name)) {
    rusak.push({ key, namaLama: u.name });
    // Jangan hapus user - hanya nama yang dirapikan.
    // Kalau dihapus, koin/profil/lencana mereka ikut hilang.
    u.name = 'Pemain';
    u.namaRusak = true;
  }
}

if (!rusak.length) {
  console.log('Semua nama bersih. Tidak ada yang perlu diperbaiki.');
} else {
  fs.writeFileSync(P, JSON.stringify(db, null, 2));
  console.log('Nama tercemar diperbaiki: ' + rusak.length);
  for (const r of rusak) {
    console.log('   ' + r.key + ': "' + r.namaLama + '" -> "Pemain"');
  }
  console.log('');
  console.log('Catatan: nama asli akan tersimpan otomatis begitu');
  console.log('user itu kirim pesan dan pushName-nya terbaca.');
}