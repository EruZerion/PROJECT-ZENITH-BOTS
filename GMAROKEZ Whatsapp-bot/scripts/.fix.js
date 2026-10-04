'use strict';
/* Ganti backslash fullwidth di test-baru.js dengan yang ASCII. */
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, 'test-baru.js');
let s = fs.readFileSync(F, 'utf8');

const before = s;
s = s.replace(/＼/g, '\\');   // fullwidth -> ASCII
fs.writeFileSync(F, s);
console.log('  berubah: ' + (before !== s));

const i = s.indexOf('const ALLOW');
console.log('  ' + s.slice(i, i + 92));