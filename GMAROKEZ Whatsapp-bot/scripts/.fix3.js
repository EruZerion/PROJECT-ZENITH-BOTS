'use strict';
/* Buah backtick dari komentar ALLOWED (menutup block comment). */
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, '..', 'scripts', 'check-text.js');
let s = fs.readFileSync(F, 'utf8');

const lines = s.split('\n');
const i = lines.findIndex((l) => l.includes('kaomoji tradisional'));
console.log('  lama: ' + lines[i]);
lines[i] = ' * kaomoji tradisional (❁´◡❁ / (*/ω＼*) / (；′⌒)), dan bentuk';
fs.writeFileSync(F, lines.join('\n'));
console.log('  baru: ' + lines[i]);