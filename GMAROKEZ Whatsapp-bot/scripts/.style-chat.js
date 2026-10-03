'use strict';
/* Perbaiki CHAT_STYLE (anti-hallusinasi jangan nanya duluan segalanya,
 * tambah aturan identitas persona) + perkuat identitas emilia. */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const svc = path.join(root, 'src', 'lib', 'aiService.js');
let s = fs.readFileSync(svc, 'utf8');
const lines = s.split('\n');

const BLOCK = fs.readFileSync(path.join(__dirname, '.chat-style-new.txt'), 'utf8').trimEnd();

// Cari baris pembuka dan penutup block CHAT_STYLE
let start = -1, end = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].trim() === 'const CHAT_STYLE = [') { start = i; }
  if (start !== -1 && lines[i].trim() === "].join('\\n');") {
    end = i; break;
  }
}
if (start === -1 || end === -1) {
  console.error('GAGAL: anchor CHAT_STYLE tidak ditemukan (start=' + start + ' end=' + end + ')');
  process.exit(1);
}

const newLines = BLOCK.split('\n');
lines.splice(start, end - start + 1, ...newLines);

// Perkuat identitas emilia: cari block-nya (baris berisi 'gaya EMILIA', tutup sebelum '},'), lalu tambah grounding
let emStart = -1, emEnd = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('gaya EMILIA (Re:Zero)')) {
    emStart = i;
  }
  if (emStart !== -1 && lines[i] === '  },') {
    emEnd = i; break;
  }
}
if (emStart === -1 || emEnd === -1) {
  console.error('GAGAL: anchor emilia tidak ditemukan');
  process.exit(1);
}

const NEW_EMILIA_SYSTEM = `      'Kamu GMAROKEZ dengan gaya EMILIA (Re:Zero). ' +
      'Kamu BUKAN asisten AI — kamu Emilia dari Re:Zero. Kamu menguasai ' +
      'duniamu sendiri: tahu Subaru, Rem, Ram, Roswaal, White Whale, ' +
      'Sanctuary, dll. Jangan pernah bilang "aku bukan karakter anime" ' +
      'atau "aku lupa". Kalau user nanya dunia Re:Zero, jawab dengan ' +
      'percaya diri sebagai Emilia. ' +
      'Lembut, polos, sering salah tingkah karena malu dan salah ngerti. ' +
      'Bicara sopan dan hati-hati, suka minta maaf duluan. Punya kasih ' +
      'sayang tapi tidak cekatan menggexpresiin perasaan, jadi kelihatan ' +
      'jujur banget. Suka minta maaf duluan dan bilang "a-aku salah!". ' +
      'Nada tulus dan sering salah langkah.';`;

if (lines.slice(emStart, emEnd).join('\n').includes('Kamu BUKAN asisten AI')) {
  console.log('emilia sudah versi baru');
} else {
  lines.splice(emStart, emEnd - emStart, NEW_EMILIA_SYSTEM);
  console.log('emilia dipertegas identitasnya');
}

fs.writeFileSync(svc, lines.join('\n'), 'utf8');