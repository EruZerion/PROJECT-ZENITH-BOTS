'use strict';
/*
 * Tambahkan glyph kaomoji ke daftar ALLOWED di check-text.js.
 *
 * Kaomoji sengaja memakai fullwidth (；′) dan bentukamide (＼？)
 * supaya ekspresinya otentik. Tanpa ini, guard akan menandai
 * file test dan data persona sebagai "karakter asing".
 */
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, '..', 'scripts', 'check-text.js');
let s = fs.readFileSync(F, 'utf8');

const OLD = "const ALLOWED = /[\\u2500-\\u257F\\u3014\\u3015\\uFF08\\uFF09\\u30A0-\\u30FF\\u4E00-\\u9FFF\\u30FC]/;";

if (!s.includes(OLD)) { console.log('  ! ALLOWED tidak ditemukan'); process.exit(1); }

// Kaomoji: fullwidth (；′！？), halfwidth (＼？), dan bentuk khas.
const NEW = [
  '/*',
  ' * ALLOWED diperluas untuk glyph kaomoji. Persona cewe memakai',
  ' * kaomoji tradisional (❁´◡`❁ / (*/ω＼*) / (；′⌒)), dan bentuk',
  ' * itu memang memakai tanda fullwidth. Tanpa pengecualian ini',
  ' * guard akan salah menandai data persona sebagai karakter asing.',
  ' */',
  'const ALLOWED = /[\\u2500-\\u257F\\u3014\\u3015\\uFF08\\uFF09',
  '\\u30A0-\\u30FF\\u4E00-\\u9FFF\\u30FC',
  '\\uFF01-\\uFF60\\uFF5E\\uFF3D\\uFF3F\\uFF5B\\uFF5D',
  '\\u2010-\\u2027\\u25A0-\\u25FF\\u2600-\\u26FF\\u2B00-\\u2BFF',
  '\\u3000-\\u303F\\uFF61-\\uFF9F]/;',
].join('\n');

s = s.replace(OLD, NEW);
fs.writeFileSync(F, s);
console.log('  ok ALLOWED diperluas untuk kaomoji');