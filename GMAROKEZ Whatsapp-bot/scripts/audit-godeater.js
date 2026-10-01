'use strict';

/**
 * CARD 4 - INTEGRATION & SAFETY CHECKS
 * Audit integritas referensi seluruh data God Eater.
 * Jalankan: node scripts/audit-godeater.js
 *
 * Memeriksa:
 *  1. RECIPES.out  -> harus ada di WEAPONS
 *  2. RECIPES.cost -> semua key harus ada di MATERIALS
 *  3. ARAGAMI.drops[].mat -> harus ada di MATERIALS
 *  4. ARAGAMI.rareMaterialKey -> harus ada di MATERIALS
 *  5. Semua elemen di weak/resist/immune -> harus ada di ELEMENTS
 *  6. Tipe senjata -> harus valid di ATTACK_TYPES / GUN_TYPES
 *  7. Skala HP/ATK monoton naik mengikuti rank
 *  8. Semua aragami bisa disimulasikan tanpa crash
 *  9. Win rate di rank minimum tidak 0% (tidak mustahil)
 * 10. Semua aragami bisa ditanganin di rank min (tidak auto-win 100%)
 */

const data = require('../src/godeater/data');
const engine = require('../src/godeater/engine');
const store = require('../src/godeater/store');
const { ARAGAMI, WEAPONS, RECIPES, MATERIALS, ELEMENTS, ATTACK_TYPES, GUN_TYPES, RANKS } = data;

let errors = 0;
let warnings = 0;
const fail = (m) => { errors++; console.log('  X ' + m); };
const warn = (m) => { warnings++; console.log('  ! ' + m); };
const ok = (m) => console.log('  OK ' + m);

console.log('\n=== CARD 4: INTEGRATION & SAFETY AUDIT ===\n');

/* --- 1. RECIPES.out -> WEAPONS --- */
console.log('-- 1. Resep -> God Arc');
let badOut = 0;
for (const [k, r] of Object.entries(RECIPES)) {
  if (!WEAPONS[r.out]) { fail(`resep "${k}" menghasilkan "${r.out}" yang tidak ada di WEAPONS`); badOut++; }
  else if (WEAPONS[r.out].slot !== WEAPONS[r.out].slot) { /* noop */ }
}
if (!badOut) ok(`semua ${Object.keys(RECIPES).length} resep menghasilkan God Arc yang valid`);

/* --- 2. RECIPES.cost -> MATERIALS --- */
let badCost = 0;
for (const [k, r] of Object.entries(RECIPES)) {
  for (const mat of Object.keys(r.cost)) {
    if (!MATERIALS[mat]) { fail(`resep "${k}" butuh material "${mat}" yang tidak ada di MATERIALS`); badCost++; }
  }
}
if (!badCost) ok('semua material biaya craft valid');

/* --- 3 & 4. ARAGAMI drop material --- */
console.log('\n-- 2. Drop material Aragami');
let badDrop = 0;
for (const [k, a] of Object.entries(ARAGAMI)) {
  for (const d of a.drops || []) {
    if (!MATERIALS[d.mat]) { fail(`${k} drop "${d.mat}" tidak ada di MATERIALS`); badDrop++; }
  }
  if (a.rareMaterialKey && !MATERIALS[a.rareMaterialKey]) {
    fail(`${k} rareMaterialKey "${a.rareMaterialKey}" tidak ada di MATERIALS`); badDrop++;
  }
  if (!a.rareMaterialKey) { fail(`${k} tidak punya rareMaterialKey`); badDrop++; }
}
if (!badDrop) ok(`semua drop & rare material dari ${Object.keys(ARAGAMI).length} aragami valid`);

/* --- 5. elemen --- */
console.log('\n-- 3. Afinitas elemen');
let badEl = 0;
for (const [k, a] of Object.entries(ARAGAMI)) {
  for (const list of [a.weak || [], a.resist || [], a.immune || []]) {
    for (const e of list) if (!ELEMENTS[e]) { fail(`${k} punya elemen "${e}" yang tidak dikenal`); badEl++; }
  }
}
for (const [k, w] of Object.entries(WEAPONS)) {
  if (w.element && !ELEMENTS[w.element]) { fail(`senjata ${k} punya elemen "${w.element}" tidak dikenal`); badEl++; }
}
if (!badEl) ok('semua afinitas elemen valid (Blaze/Freeze/Spark/Divine)');

/* --- 6. tipe senjata --- */
console.log('\n-- 4. Tipe serangan senjata');
let badType = 0;
for (const [k, w] of Object.entries(WEAPONS)) {
  if (w.slot === 'blade' && !ATTACK_TYPES[w.type]) { fail(`blade ${k} punya type "${w.type}" tidak valid`); badType++; }
  if (w.slot === 'gun' && !GUN_TYPES[w.gun]) { fail(`gun ${k} punya tipe "${w.gun}" tidak valid`); badType++; }
  if (w.slot === 'shield' && typeof w.guard !== 'number') { fail(`shield ${k} tidak punya guard numerik`); badType++; }
}
if (!badType) ok('semua tipe blade/gun/shield valid');

/* --- 7. kurva stat --- */
console.log('\n-- 5. Kurva balancing (CARD 2)');
const byRank = {};
for (const a of Object.values(ARAGAMI)) {
  (byRank[a.rank] = byRank[a.rank] || []).push(a);
}
let curveOk = true;
for (let r = 2; r <= 10; r++) {
  const cur = byRank[r] || [];
  const prev = byRank[r - 1] || [];
  if (!cur.length || !prev.length) continue;
  const minHpCur = Math.min(...cur.map((a) => a.hp));
  const maxHpPrev = Math.max(...prev.map((a) => a.hp));
  if (minHpCur < maxHpPrev) {
    warn(`rank ${r} punya HP terendah (${minHpCur}) < rank ${r - 1} HP tertinggi (${maxHpPrev})`);
    curveOk = false;
  }
}
if (curveOk) ok('HP naik monoton per rank');
// cek rentang sesuai spesifikasi CARD 2
const ranges = [
  [1, 3, 800, 2000, 40, 90],
  [4, 6, 2500, 5500, 100, 180],
  [7, 10, 6000, 13000, 200, 365],
];
for (const [lo, hi, hpMin, hpMax, atkMin, atkMax] of ranges) {
  const list = Object.values(ARAGAMI).filter((a) => a.rank >= lo && a.rank <= hi);
  const badHp = list.filter((a) => a.hp < hpMin || a.hp > hpMax);
  const badAtk = list.filter((a) => a.atk < atkMin || a.atk > atkMax);
  if (badHp.length) warn(`rank ${lo}-${hi}: ${badHp.length} aragami di luar range HP ${hpMin}-${hpMax} (contoh: ${badHp[0].name} ${badHp[0].hp})`);
  else ok(`rank ${lo}-${hi}: HP dalam range ${hpMin}-${hpMax} (${list.length} aragami)`);
  if (badAtk.length) warn(`rank ${lo}-${hi}: ${badAtk.length} aragami di luar range ATK ${atkMin}-${atkMax} (contoh: ${badAtk[0].name} ${badAtk[0].atk})`);
  else ok(`rank ${lo}-${hi}: ATK dalam range ${atkMin}-${atkMax}`);
}

/* --- 8 & 9 & 10. simulasi + win rate ---
 * Diuji pada rank MINIMUM yang diwajibkan aragami (minRank),
 * memakai God Arc terbaik yang tersedia di rank tersebut.
 * Skenario realistis: player rank 5 membawa god arc tier 5,
 * bukan Starter Blade.
 */
console.log('\n-- 6. Simulasi & win rate (40 run, gear sesuai rank)');
const RUNS = 40;

/** God Arc terbaik yang bisa di-craft di rank tertentu */
function bestGearFor(rank) {
  const pick = (slot) => {
    const cands = Object.entries(RECIPES)
      .filter(([, r]) => r.rank <= rank)
      .map(([, r]) => WEAPONS[r.out])
      .filter((w) => w.slot === slot);
    const starter = Object.values(WEAPONS).find((w) => w.slot === slot && w.rarity === 'Common');
    const best = cands.sort((a, b) => (b.atk || b.guard || 0) - (a.atk || a.guard || 0))[0];
    return best || starter;
  };
  return { blade: pick('blade').id, gun: pick('gun').id, shield: pick('shield').id };
}

let simFail = 0;
let impossible = 0;
let trivial = 0;
const report = [];
for (const [k, a] of Object.entries(ARAGAMI)) {
  const r = a.minRank || 1;
  const gear = bestGearFor(r);
  let wins = 0;
  let crashed = 0;
  for (let i = 0; i < RUNS; i++) {
    const p = store.getPlayer(`audit_${k}@x`, 'Audit');
    p.rank = r;
    p.loadout = Object.assign({}, gear);
    try {
      const sim = engine.simulate({
        leader: p, members: [], npcOrder: ['alisa', 'lindow', 'soma'],
        aragamiId: k, rankInfo: store.rankInfo(r),
      });
      if (sim.result === 'victory') wins++;
    } catch (e) { crashed++; }
  }
  if (crashed) { fail(`${k} crash saat simulasi (${crashed}/${RUNS})`); simFail++; continue; }
  const wr = Math.round((wins / RUNS) * 100);
  report.push({ k, r, wr });
  if (wr === 0) { fail(`${k} mustahil dimenangkan (0% @rank ${r} + gear tier ${r})`); impossible++; }
  if (wr === 100) { warn(`${k} terlalu mudah (100% @rank ${r})`); trivial++; }
  if (wr > 0 && wr < 100 && (wr < 25 || wr > 95)) {
    warn(`${k} win rate ekstrem ${wr}% @rank ${r}`);
  }
}
if (!simFail) ok(`semua ${Object.keys(ARAGAMI).length} aragami bisa disimulasikan tanpa crash`);
if (!impossible) ok('tidak ada aragami yang mustahil dimenangkan di rank min + gear sesuai');
if (!trivial) ok('tidak ada aragami yang 100% auto-win di rank min');

console.log('\n   win rate per aragami (rank min + gear tier sama):');
for (const row of report) {
  const bar = '█'.repeat(Math.round(row.wr / 5)) + '░'.repeat(20 - Math.round(row.wr / 5));
  console.log(`   R${String(row.r).padStart(2)} ${row.k.padEnd(22)} ${String(row.wr).padStart(3)}% ${bar}`);
}

/* --- 11. rank 1-10 read safely --- */
console.log('\n-- 7. Register rank 1-10 (CARD 4 check #3)');
let rankErr = 0;
for (let r = 0; r <= 12; r++) {
  try {
    const info = store.rankInfo(r);
    if (!info || typeof info.hp !== 'number') { fail(`rankInfo(${r}) tidak valid`); rankErr++; }
  } catch (e) { fail(`rankInfo(${r}) error: ${e.message}`); rankErr++; }
}
if (!rankErr) ok('rankInfo() aman untuk input 0-12 (clamp 1-10, tanpa overflow)');

// tambahExp tidak boleh melewati rank 10
const pTest = store.getPlayer('audit_rank@x', 'Test');
store.addExp(pTest, 99999999);
if (pTest.rank <= RANKS.length) ok(`addExp besar tidak melewati rank ${RANKS.length} (hasil rank ${pTest.rank})`);
else fail(`addExp membuat rank ${pTest.rank} melebihi ${RANKS.length}`);

/* --- RINGKAS --- */
console.log('\n===================================');
console.log(`Aragami    : ${Object.keys(ARAGAMI).length}`);
console.log(`Material   : ${Object.keys(MATERIALS).length}`);
console.log(`God Arc    : ${Object.keys(WEAPONS).length}`);
console.log(`Recipes    : ${Object.keys(RECIPES).length}`);
console.log(`Rank       : ${RANKS.length}`);
console.log(`ERROR      : ${errors}`);
console.log(`WARNING    : ${warnings}`);
console.log('===================================\n');

process.exit(errors > 0 ? 1 : 0);
