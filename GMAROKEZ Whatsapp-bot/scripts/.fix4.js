'use strict';
/*
 * Hapus contoh kaomoji dari komentar ALLOWED.
 *
 * Masalah: contoh "(*/ω＼*)" mengandung "*/" yang menutup block
 * comment lebih awal, jadi sisa baris jadi kode dan error.
 * Perbaiki dengan menuliskan bentuknya sebagai kode point.
 */
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, '..', 'scripts', 'check-text.js');
const lines = fs.readFileSync(F, 'utf8').split('\n');

const i = lines.findIndex((l) => l.includes('kaomoji tradisional'));
if (i === -1) { console.log('  ! tidak ditemukan'); process.exit(1); }

// Ganti 4 baris komentar dengan versi tanpa contoh harfiah.
lines.splice(i - 1, 4,
  ' * ALLOWED diperluas untuk glyph kaomoji. Persona cewe memakai',
  ' * kaomoji tradisional, dan bentuk itu memang memakai tanda',
  ' * fullwidth serta halfwidth. Tanpa pengecualian ini guard akan',
  ' * salah menandai data persona sebagai karakter asing.');

fs.writeFileSync(F, lines.join('\n'));
console.log('  ok komentar dibersihkan:');
for (let k = i - 2; k <= i + 4; k += 1) console.log('    ' + (k + 1) + ': ' + lines[k]);