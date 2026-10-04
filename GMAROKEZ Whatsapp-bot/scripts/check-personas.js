'use strict';

/**
 * Guard kualitas data persona.
 * Jalankan: node scripts/check-personas.js
 *
 * Menangkap kelas kesalahan yang nyata terjadi saat roster diisi:
 *  1. Karakter non-Latin (CJK, kana, hangul, fullwidth, sungg).
 *  2. Kata Inggris/asing nyempel di kalimat Indonesia.
 *  3. Field kosong, kategori/gender tak dikenal.
 *  4. Prompt tidak unik / tidak menyebut GMAROKEZ.
 *  5. Aturan panjang kaku (menabrak CHAT_STYLE).
 */

const path = require('path');
const mod = require(path.join(__dirname, '..', 'src', 'lib', 'personas'));
const { PERSONAS, PERSONA_CATS, PERSONA_GENDERS, DEFAULT_PERSONA, PERSONA_ALIASES } = mod;

let bad = 0;
const fail = (m) => { bad += 1; console.log('  X    ' + m); };
const pass = (m) => console.log('  OK   ' + m);

const CJK = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/;
const CYR_ARAB = /[\u0400-\u04FF\u0600-\u06FF]/;

/* Kata asing yang benar-benar pernah muncul saat penulisan. */
const SUSPICIOUS = [
  'thinking', 'thoughts', 'surprisingly', 'brave', 'practitioner',
  'succeed', 'sharpen', 'wombung', 'sharingake', 'kingdom', 'complex',
  'single', 'quare', 'lsx', 'cube', 'trouble', 'groundbreaking',
  'storybook', 'impeccably', 'quietly', 'momentarily', 'catch',
];

const entries = Object.entries(PERSONAS);

for (const [key, p] of entries) {
  for (const field of ['label', 'desc', 'system', 'title', 'emoji']) {
    const v = String(p[field] || '');
    if (!v.trim()) fail(`${key}.${field} kosong`);
    if (CJK.test(v)) {
      const m = v.match(CJK);
      fail(`${key}.${field} karakter asing ${JSON.stringify(m[0])}`);
    }
    if (CYR_ARAB.test(v)) fail(`${key}.${field} karakter asing`);
  }
  if (!Object.prototype.hasOwnProperty.call(PERSONA_CATS, p.cat)) {
    fail(`${key}.cat tidak dikenal: ${p.cat}`);
  }
  if (!Object.prototype.hasOwnProperty.call(PERSONA_GENDERS, p.gender)) {
    fail(`${key}.gender tidak dikenal: ${p.gender}`);
  }
  if (!/GMAROKEZ/i.test(p.system)) fail(`${key}.system tidak menyebut GMAROKEZ`);
  if (/Maksimal\s+\d+/i.test(p.system)) fail(`${key}.system punya aturan panjang kaku`);
  if (/[<>{}]/.test(String(p.system))) fail(`${key}.system punya karakter bukan teks`);

  const blob = `${p.desc} ${p.system}`;
  for (const w of SUSPICIOUS) {
    if (new RegExp(`\\b${w}\\b`, 'i').test(blob)) fail(`${key} kata mencurigakan "${w}"`);
  }
}

/* Unik. */
const seen = new Set();
const dupes = entries.filter(([, p]) => (seen.has(p.system) ? true : (seen.add(p.system), false)));
if (dupes.length) fail('prompt duplikat: ' + dupes.map(([k]) => k).join(', '));
else pass(`${entries.length} prompt unik`);

const seenLabel = new Set();
const dupLabel = entries.filter(([, p]) => (seenLabel.has(p.label) ? true : (seenLabel.add(p.label), false)));
if (dupLabel.length) fail('label duplikat: ' + dupLabel.map(([k]) => k).join(', '));

if (!Object.prototype.hasOwnProperty.call(PERSONAS, DEFAULT_PERSONA)) {
  fail(`DEFAULT_PERSONA "${DEFAULT_PERSONA}" tidak ada`);
}
for (const [a, k] of Object.entries(PERSONA_ALIASES || {})) {
  if (!Object.prototype.hasOwnProperty.call(PERSONAS, k)) fail(`alias "${a}" -> "${k}" tidak ada`);
}

if (!bad) {
  console.log(`\n  PERSONA DATA OK — ${entries.length} persona, 0 masalah.`);
  const byCat = {}, byG = {};
  for (const [, p] of entries) {
    byCat[p.cat] = (byCat[p.cat] || 0) + 1;
    byG[p.gender] = (byG[p.gender] || 0) + 1;
  }
  console.log('  kategori:', JSON.stringify(byCat));
  console.log('  gender :', JSON.stringify(byG));
  console.log('  judul  :', new Set(entries.map(([, p]) => p.title)).size);
} else {
  console.log(`\n  PERSONA DATA: ${bad} masalah.`);
}
process.exit(bad === 0 ? 0 : 1);
