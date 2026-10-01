'use strict';

/**
 * Test harness untuk modul GOD EATER.
 * Jalankan: node scripts/test-godeater.js
 */

const fs = require('fs');
const path = require('path');

const DB_DIR = path.join(__dirname, '..', 'database');
const DB = path.join(DB_DIR, 'godeater.json');
if (fs.existsSync(DB)) fs.unlinkSync(DB);

const commands = require('../src/commands');
const store = require('../src/godeater/store');

const out = [];
let jid = 'tester@s.whatsapp.net';
let groupJid = 'testgroup@g.us';

function makeCtx(text, opts = {}) {
  const j = opts.group ? groupJid : jid;
  const sender = opts.group ? `member${opts.as || 1}@s.whatsapp.net` : j;
  return {
    sock: { sendMessage: async () => {} },
    msg: {},
    jid: j,
    isGroup: !!opts.group,
    sender,
    name: opts.name || 'Tester',
    user: { jid: sender, name: opts.name || 'Tester', coins: 1000, wins: 0, losses: 0, badges: [], points: 0, joinedAt: Date.now() },
    text,
    lower: text.toLowerCase(),
    args: text.split(/\s+/).slice(1),
    rawArgs: text.split(/\s+/).slice(1),
    reply: async (c) => out.push(c),
    replyTo: async (c) => out.push(c),
  };
}

async function run(name, text, opts) {
  const fn = commands[name];
  if (typeof fn !== 'function') {
    console.log('  X ' + name + ' TIDAK ADA');
    return false;
  }
  out.length = 0;
  try {
    await fn(makeCtx(text, opts));
    const first = (out[0] || '(kosong)').split('\n');
    console.log(
      '  OK ' + name.padEnd(11) + ' "' + text + '"\n     ' +
      first.slice(0, 4).join(' | ').slice(0, 150)
    );
    return true;
  } catch (err) {
    console.log('  X ' + name + ' ERROR: ' + err.message);
    console.log(err.stack.split('\n').slice(1, 4).join('\n'));
    return false;
  }
}

(async () => {
  console.log('\n=== TEST GOD EATER ENGINE ===\n');

  console.log('-- MODULE 5: Fenrir Counter & NORN Terminal');
  await run('counter', 'counter');
  await run('fenrir', 'fenrir');
  await run('norn', 'norn');

  console.log('\n-- MODULE 2/3: NORN database Aragami');
  await run('aragami', 'aragami');
  await run('aragami', 'aragami page 2');
  await run('aragami', 'aragami 5');
  await run('aragami', 'aragami ogretail');
  await run('aragami', 'aragami dyaus-pita');
  await run('aragami', 'aragami hera');
  await run('aragami', 'aragami bogus-name');

  console.log('\n-- MODULE 2/3: HUNT (solo + NPC fallback)');
  await run('hunt', 'hunt');
  await run('hunt', 'hunt ogretail');
  await run('hunt', 'hunt zygote');
  await run('hunt', 'hunt hera'); // harus ACCESS DENIED (rank kurang)

  console.log('\n-- MODULE 1: NPC party management');
  await run('party', 'party');
  await run('party', 'party list');
  await run('party', 'party add soma');
  await run('party', 'party add kota');
  await run('party', 'party add sakuya');
  await run('party', 'party add lindow');
  await run('party', 'party add bogus');
  await run('party', 'party remove soma');

  console.log('\n-- MODULE 5: Side activities');
  await run('supply', 'supply');
  await run('supply', 'supply'); // harus cooldown
  await run('train', 'train');
  await run('train', 'train'); // harus cooldown
  await run('inv', 'inv');
  await run('rest', 'rest');
  await run('rest', 'rest'); // FC kurang / penuh

  console.log('\n-- MODULE 4: Craft & Loadout');
  await run('craft', 'craft');
  await run('craft', 'craft long_blade'); // material kurang
  await run('loadout', 'loadout');
  await run('loadout', 'loadout blade');
  await run('loadout', 'loadout blade short_blade');
  await run('loadout', 'loadout blade long_blade'); // belum punya
  await run('loadout', 'loadout bogus short_blade');

  console.log('\n-- MODULE 1/2: Lobby CO-OP (group only)');
  await run('lobby', 'lobby create', { group: true, as: 1 });
  await run('lobby', 'lobby create', { group: true, as: 2 }); // sudah ada
  await run('lobby', 'lobby join', { group: true, as: 2, name: 'Friend' });
  await run('lobby', 'lobby join', { group: true, as: 3, name: 'Friend2' });
  await run('lobby', 'lobby status', { group: true, as: 1 });
  await run('lobby', 'lobby status'); // private harus tolak
  await run('hunt', 'hunt ogretail', { group: true, as: 1 }); // co-op: party 2 human
  await run('lobby', 'lobby leave', { group: true, as: 2 });
  await run('lobby', 'lobby close', { group: true, as: 1 });

  console.log('\n=== CEK ENGINE (deterministik & formula) ===');
  const engine = require('../src/godeater/engine');
  const { ARAGAMI, ELEMENTS, GUN_TYPES } = require('../src/godeater/data');

  // 1) Element multiplier
  const vajra = ARAGAMI.vajra;
  const em = engine.elementMultiplier(vajra, 'freeze');
  console.log(em === 1.5 ? '  OK weakness freeze vajra = 1.5x' : '  X weakness salah: ' + em);
  const em2 = engine.elementMultiplier(vajra, 'spark');
  console.log(em2 === 0.5 ? '  OK resist spark vajra = 0.5x' : '  X resist salah: ' + em2);
  const em3 = engine.elementMultiplier(vajra, 'blaze');
  console.log(em3 === 1 ? '  OK neutral blaze vajra = 1.0x' : '  X neutral salah: ' + em3);
  const em4 = engine.elementMultiplier(ARAGAMI['dyaus-pita'], 'divine');
  console.log(em4 === 0.25 ? '  OK immune divine dyaus-pita = 0.25x' : '  X immune salah: ' + em4);

  // 2) Party scaling formula
  const p1 = store.getPlayer('scale1@x', 'Solo');
  const p2 = store.getPlayer('scale2@x', 'Friend');
  const solo = engine.simulate({ leader: p1, members: [], npcOrder: [], aragamiId: 'ogretail', rankInfo: store.rankInfo(1) });
  const duo = engine.simulate({ leader: p1, members: [p2], npcOrder: [], aragamiId: 'ogretail', rankInfo: store.rankInfo(1) });
  const expectRatio = 1.5;
  const realRatio = duo.aragami.maxHp / solo.aragami.maxHp;
  console.log(
    Math.abs(realRatio - expectRatio) < 0.001
      ? `  OK party scaling: solo ${solo.aragami.maxHp} HP → 2 human ${duo.aragami.maxHp} HP (x${realRatio})`
      : `  X scaling salah: ${realRatio} (harus ${expectRatio})`
  );

  // 3) Variance dalam ±10% (hanya golpe pertama LEADER, non-crit)
  // Catatan: damage di-round ke integer, jadi toleransi +1 untuk pembulatan.
  const spreads = [];
  for (let i = 0; i < 60; i++) {
    const r = engine.simulate({ leader: p1, members: [], npcOrder: [], aragamiId: 'ogretail', rankInfo: store.rankInfo(1) });
    const first = r.log.find(
      (l) => l.turn === 1 && l.text.startsWith('Solo attacks with') && !l.text.includes('CRIT')
    );
    const dmg = first ? parseInt(String(first.text).match(/\[(\d+) DMG\]/)?.[1] || '0', 10) : 0;
    if (dmg > 0) spreads.push(dmg);
  }
  const avg = spreads.reduce((a, b) => a + b, 0) / spreads.length;
  const lo = Math.floor(avg * 0.9) - 1;
  const hi = Math.ceil(avg * 1.1) + 1;
  const withinBand = spreads.every((d) => d >= lo && d <= hi);
  console.log(
    withinBand
      ? `  OK variance damage dalam ±10% + pembulatan (n=${spreads.length}, avg ${avg.toFixed(1)}, rentang ${Math.min(...spreads)}-${Math.max(...spreads)}, batas ${lo}-${hi})`
      : `  X variance terlalu lebar: ${Math.min(...spreads)}-${Math.max(...spreads)} (avg ${avg.toFixed(1)}, batas ${lo}-${hi})`
  );

  // 4) Simulasi boss besar tetap terminated (batas turn dinamis per rank target)
  const ace = store.getPlayer('endgame@x', 'Ace');
  ace.rank = 10;
  ace.loadout = { blade: 'sariel_wingblade', gun: 'blast_gun', shield: 'aegis_shield' };
  const boss = engine.simulate({ leader: ace, members: [], npcOrder: ['alisa', 'lindow', 'soma'], aragamiId: 'dyaus-pita', rankInfo: store.rankInfo(10) });
  const cap = engine.maxTurnsFor(ARAGAMI['dyaus-pita'].rank);
  console.log(
    boss.turns <= cap
      ? `  OK simulasi boss Dyaus Pita terminated (${boss.result}, ${boss.turns}/${cap} turns)`
      : `  X simulasi boss melewati batas turn (${boss.turns} > ${cap})`
  );

  // 5) Semua aragami bisa di-simulate tanpa error
  let allOk = true;
  for (const key of Object.keys(ARAGAMI)) {
    try {
      const god = store.getPlayer('sim@x', 'God');
      god.rank = 10;
      engine.simulate({ leader: god, members: [], npcOrder: [], aragamiId: key, rankInfo: store.rankInfo(7) });
    } catch (e) {
      allOk = false;
      console.log('  X aragami ' + key + ' error: ' + e.message);
    }
  }
  if (allOk) console.log('  OK semua aragami bisa disimulasikan tanpa error');

  // 6) Rank up
  const up = store.getPlayer('rankup@x', 'Fresh');
  const before = up.rank;
  store.addExp(up, 99999);
  console.log(up.rank > before ? `  OK rank up bekerja (${before} → ${up.rank})` : '  X rank up gagal');

  // 7) Endurance gate
  const gate = store.getPlayer('gate@x', 'Tired');
  gate.endurance = 0;
  const spent = store.useEndurance(gate, 15);
  console.log(spent === false ? '  OK endurance gate menolak hunt saat 0' : '  X endurance gate bocor');

  store.flush();
  const mem = process.memoryUsage().heapUsed / 1024 / 1024;
  console.log('\nHeap setelah test: ' + mem.toFixed(1) + ' MB');
  console.log('DB ditulis ke: ' + DB);
  process.exit(0);
})();
