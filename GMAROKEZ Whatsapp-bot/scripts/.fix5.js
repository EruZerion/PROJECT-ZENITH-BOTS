'use strict';
/*
 * Hapus contoh kaomoji dari komentar ALLOWED di check-text.js.
 *
 * Masalah: contoh yang memuat asterisk-slash-asterisk menutup
 * block comment lebih awal, sehingga sisa baris diperlakukan
 * sebagai kode dan node --check gagal.
 *
 * Fix: ganti 4 baris komentar dengan versi yang tidak memuat
 * contoh harfiah.
 */
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, '..', 'scripts', 'check-text.js');
const lines = fs.readFileSync(F, 'utf8').split('\n');

const i = lines.findIndex((l) => l.indexOf('kaomoji tradisional') !== -1);
if (i === -1) { console.log('  ! tidak ditemukan'); process.exit(1); }

console.log('  sebelum:');
for (let k = i - 1; k <= i + 3; k += 1) console.log('    ' + (k + 1) + ': ' + lines[k].slice(0, 70));

const BARU = [
  ' * ALLOWED diperluas untuk glyph kaomoji. Persona cewe memakai',
  ' * kaomoji tradisional, dan bentuk itu memang memakai tanda',
  ' * fullwidth serta halfwidth. Tanpa pengecualian ini guard akan',
  ' * salah menandai data persona sebagai karakter asing.',
];

lines.splice(i - 1, 4, ...BARU);
fs.writeFileSync(F, lines.join('\n'));

console.log('  sesudah:');
for (let k = i - 2; k <= i + 2; k += 1) console.log('    ' + (k + 1) + ': ' + lines[k].slice(0, 70));