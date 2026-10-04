'use strict';
/*
 * Audit SEMUA persona: cari cacat yang BENAR-BENAR merusak naturalitas.
 *
 * Catatan penting soal ambang batas: hitungan "jangan" pada blok
 * aturan wajar di angka 18-27 (median 22). Jadi angka itu BUKAN
 * tanda masalah -- ambang ini memakai batas relatif
 * terhadap median, bukan angka tebakan.
 *
 * Yang diuji di sini hanya cacat nyata:
 *  1. Aturan lore bocor ke persona yang tidak punya dunia fiksi.
 *  2. Aturan global bertabrakan dengan blok mood.
 *  3. Persona kehilangan identitas (label/fraksi).
 *  4. Prompt kosong atau terlalu pendek sampai tidak ada karakter.
 */
const pp = require('../src/lib/personaPrompt');
const personas = require('../src/lib/personas');
const mood = require('../src/lib/mood');

const keys = Object.keys(personas.PERSONAS);
let pass = 0;
let fail = 0;
const bad = [];
const ok = (label, cond, why) => {
  if (cond) pass += 1;
  else { fail += 1; bad.push(label + (why ? ' -> ' + why : '')); }
};

/* Batas relatif, bukan angka mati. */
const allJ = keys.map((k) => (pp.buildSystemPrompt({ personaKey: k, lore: 'x' }).match(/jangan/gi) || []).length);
const sortedJ = allJ.slice().sort((a, b) => a - b);
const MEDIAN_J = sortedJ[Math.floor(sortedJ.length / 2)];

console.log('=== AUDIT ' + keys.length + ' PERSONA ===');
console.log('  baseline "jangan": median=' + MEDIAN_J + ' maks=' + sortedJ[sortedJ.length - 1] + '\n');

for (const k of keys) {
  const p = personas.PERSONAS[k];
  const sys = pp.buildSystemPrompt({ personaKey: k, userName: 'Raka', lore: 'x' });

  /* 1. Aturan lore hanya untuk anime/game. */
  const hasLore = /ANTI-HALUSINASI LORE/.test(sys);
  const should = p.cat === 'anime' || p.cat === 'game';
  ok(k + ': aturan lore sesuai kategori', hasLore === should, 'cat=' + p.cat);

  /* 2. Persona harus menyebut dirinya sendiri. */
  const first = p.label.split(' ')[0];
  ok(k + ': nama persona muncul di prompt',
    sys.toLowerCase().includes(first.toLowerCase()), 'label=' + p.label);

  /* 3. Prompt harus punya isi. */
  ok(k + ': prompt tidak kosong', sys.length > 1500, 'len=' + sys.length);

  /* 4. Batas relatif: jangan jauh melebihi median. */
  const j = (sys.match(/jangan/gi) || []).length;
  ok(k + ': kepadatan aturan wajar', j <= MEDIAN_J + 6, j + ' vs median ' + MEDIAN_J);
}

/* 5. Mood tidak boleh bertabrakan dengan aturan global. */
for (const m of Object.keys(mood.MOODS)) {
  const mp = mood.moodPrompt(m);
  const sys = pp.buildSystemPrompt({ personaKey: 'emilia', mood: mp });
  ok('mood ' + m + ': ada arahan nada', Boolean(mp.tone && mp.tone.length > 5));
  ok('mood ' + m + ': ada arahan panjang', Boolean(mp.length && mp.length.length > 5), mp.length);
  ok('mood ' + m + ': tidak bentrok sama aturan global',
    !/lebih singkat dari biasanya/i.test(mp.length) || /KECUALI kalau mood/.test(sys));
}

/* 6. Instruksi "tanya" jangan menumpuk.
 * PENTING: hanya kata "tanya" yang dihitung, BUKAN "pertanyaan"
 * (yang hurufnya juga mengandung "tanya").
 */
const emi = pp.buildSystemPrompt({ personaKey: 'emilia' });
const nanya = (emi.match(/(?<![a-z])tanya/gi) || []).length;
ok('instruksi "tanya" tidak menumpuk', nanya <= 4, String(nanya) + ' kemunculan');

/* 7. Tiap persona tetap punya pack kalau memang persona pack. */
for (const k of keys) {
  const p = personas.PERSONAS[k];
  if (!p.memePack && !p.comedyPack && !p.relPack) continue;
  const sys = pp.buildSystemPrompt({ personaKey: k, lore: 'lore-x' });
  ok(k + ': pack ikut ter-suntik', sys.length > 2000, 'len=' + sys.length);
}

if (bad.length) {
  console.log('\n=== GAGAL ===');
  bad.slice(0, 30).forEach((b) => console.log('  X  ' + b));
  if (bad.length > 30) console.log('  ... +' + (bad.length - 30) + ' lagi');
}

console.log('\n=== PANJANG PROMPT PER KATEGORI ===');
for (const c of ['umum', 'ori', 'anime', 'game', 'suki']) {
  const ks = keys.filter((k) => personas.PERSONAS[k].cat === c);
  const lens = ks.map((k) => pp.buildSystemPrompt({ personaKey: k, lore: 'x' }).length);
  console.log('  ' + c.padEnd(7) + ' n=' + String(lens.length).padStart(3)
    + '  min=' + String(Math.min(...lens)).padStart(5)
    + '  maks=' + String(Math.max(...lens)).padStart(5));
}

console.log('\n' + '='.repeat(56));
console.log('  PERSONA AUDIT: ' + pass + ' lulus, ' + fail + ' gagal');
console.log('='.repeat(56));
process.exit(fail ? 1 : 0);