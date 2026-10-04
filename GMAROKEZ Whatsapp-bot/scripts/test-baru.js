'use strict';
/*
 * Test persona baru (Endfield + WuWa) dan fitur kaomoji.
 *
 * Yang dijaga:
 *  - 21 persona baru ada, resolve bisa, prompt unik.
 *  - Kaomoji hanya untuk persona cewe, dan per-mood.
 *  - Aturan lore tetap hanya anime/game.
 *  - Tidak ada karakter asing yang bocor ke system prompt.
 */
const pp = require('../src/lib/personaPrompt');
const personas = require('../src/lib/personas');
const ai = require('../src/lib/aiService');
const mood = require('../src/lib/mood');

let pass = 0;
let fail = 0;
const ok = (label, cond, extra) => {
  if (cond) pass += 1;
  else { fail += 1; console.log('  X  ' + label + (extra ? ' -> ' + extra : '')); }
};

const BARU = [
  'perlica', 'laevatain', 'chenqianyu', 'wulfgard', 'avywenna',
  'ember', 'xaihi', 'gilberta', 'akash', 'ardashir',
  'carlotta', 'roccia', 'phoebe', 'brant', 'cantarella',
  'zani', 'phrolova', 'lynette', 'aemath', 'chisa', 'mornye',
];

console.log('=== 1. 21 PERSONA BARU ADA ===');
for (const k of BARU) {
  ok(k + ' terdaftar', Object.prototype.hasOwnProperty.call(personas.PERSONAS, k));
  ok(k + ' resolve ke diri sendiri', ai.resolvePersona(k) === k, String(ai.resolvePersona(k)));
}
ok('total persona 160', ai.listPersonas().length === 160,
  String(ai.listPersonas().length));
ok('semua persona baru kategori game',
  BARU.every((k) => personas.PERSONAS[k].cat === 'game'));
ok('semua punya title yang benar',
  BARU.every((k) => ['Arknights: Endfield', 'Wuthering Waves'].includes(personas.PERSONAS[k].title)));
ok('prompt unik', new Set(BARU.map((k) => personas.PERSONAS[k].system)).size === BARU.length);

console.log('\n=== 2. ALIAS ===');
ok('qianyu -> chenqianyu', ai.resolvePersona('qianyu') === 'chenqianyu');
ok('wuwa -> carlotta', ai.resolvePersona('wuwa') === 'carlotta');
ok('endfield -> perlica', ai.resolvePersona('endfield') === 'perlica');

console.log('\n=== 3. SYSTEM PROMPT SEHAT ===');
const ALLOW = '—–’‘“”…°◕‿✧ω\*)(；′⌒｡•́︿•̀。゜ｚＺ▽◔･●︶';
for (const k of BARU) {
  const sys = pp.buildSystemPrompt({ personaKey: k, lore: 'x' });
  const odd = [...sys].filter((c) => {
    const code = c.charCodeAt(0);
    return code > 127 && !ALLOW.includes(c);
  });
  ok(k + ': tidak ada karakter asing', odd.length === 0, [...new Set(odd)].join(' '));
  ok(k + ': ada aturan lore', /ANTI-HALUSINASI LORE/.test(sys));
  ok(k + ': nama ada di prompt', sys.toLowerCase().includes(personas.PERSONAS[k].label.split(' ')[0].toLowerCase()));
  ok(k + ': prompt wajar', sys.length > 3000 && sys.length < 6000, String(sys.length));
}

console.log('\n=== 4. KAOMOJI ===');
ok('KAOMOJI punya 7 mood', Object.keys(pp.KAOMOJI).length === 7,
  Object.keys(pp.KAOMOJI).join(','));
for (const k of ['emilia', 'perlica', 'carlotta', 'hutao', 'sagiri']) {
  ok(k + ' (cewe) dapat kaomoji',
    /GAYA KAOMOJI/.test(pp.buildSystemPrompt({ personaKey: k })));
}
for (const k of ['dante', 'kratos', 'brant', 'wulfgard', 'ardashir']) {
  ok(k + ' (cowo) TIDAK dapat kaomoji',
    !/GAYA KAOMOJI/.test(pp.buildSystemPrompt({ personaKey: k })));
}
ok('xaihi (campur) TIDAK dapat kaomoji',
  !/GAYA KAOMOJI/.test(pp.buildSystemPrompt({ personaKey: 'xaihi' })));
ok('aturan maksimal satu ada', /MAKSIMAL SATU per balasan/.test(pp.KAOMOJI_BLOCK));

for (const m of ['senang', 'kesal', 'capek']) {
  const sys = pp.buildSystemPrompt({ personaKey: 'emilia', mood: mood.moodPrompt(m) });
  ok('mood ' + m + ' punya kaomoji spesifik',
    /KAOMOJI YANG COCOK UNTUK MOOD SEKARANG: /.test(sys));
}

console.log('\n=== 5. ATURAN LORE TETAP SCOPED ===');
ok('anime dapat lore', /ANTI-HALUSINASI LORE/.test(pp.buildSystemPrompt({ personaKey: 'hutao' })));
ok('game dapat lore', /ANTI-HALUSINASI LORE/.test(pp.buildSystemPrompt({ personaKey: 'perlica' })));
ok('umum TIDAK dapat lore', !/ANTI-HALUSINASI LORE/.test(pp.buildSystemPrompt({ personaKey: 'bapack' })));
ok('ori TIDAK dapat lore', !/ANTI-HALUSINASI LORE/.test(pp.buildSystemPrompt({ personaKey: 'sepeda' })));
ok('suki TIDAK dapat lore', !/ANTI-HALUSINASI LORE/.test(pp.buildSystemPrompt({ personaKey: 'gorengan' })));
ok('relasi TIDAK dapat lore', !/ANTI-HALUSINASI LORE/.test(pp.buildSystemPrompt({ personaKey: 'ibu' })));

console.log('\n=== 6. TIDAK ADA ESCAPE GAGAL-RENDER ===');
const fs = require('fs');
const path = require('path');
for (const f of ['personas.js', 'personaPrompt.js']) {
  const s = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', f), 'utf8');
  const bad = s.match(/(?<![\\a-fA-F0-9])U\+[0-9A-F]{4,5}/g);
  ok(f + ' bersih', !bad, bad ? bad.join(',') : '');
}

console.log('\n' + '='.repeat(56));
console.log('  BARU & KAOMOJI: ' + pass + ' lulus, ' + fail + ' gagal');
console.log('='.repeat(56));
process.exit(fail ? 1 : 0);