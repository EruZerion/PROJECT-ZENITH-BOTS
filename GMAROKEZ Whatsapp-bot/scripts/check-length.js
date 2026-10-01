'use strict';

/**
 * CARD 4 check #2 - PANJANG PESAN
 * Semua view NORN / Maintenance Bay harus muat di satu pesan WhatsApp
 * (clip() di src/lib/format.js memotong pada 3800 karakter).
 * Jalankan: node scripts/check-length.js
 */

const report = require('../src/godeater/report');
const data = require('../src/godeater/data');

const WA_LIMIT = 3800;
let bad = 0;
const check = (name, text) => {
  const len = String(text).length;
  const okLen = len <= WA_LIMIT;
  if (!okLen) bad++;
  console.log(`  ${okLen ? 'OK' : 'X '} ${name.padEnd(30)} ${String(len).padStart(5)} chars${okLen ? '' : '  <-- MELEBIHI LIMIT!'}`);
};

console.log('\n=== CARD 4: PANJANG PESAN (limit ' + WA_LIMIT + ') ===\n');

const richPlayer = {
  name: 'God Eater Test', rank: 10, exp: 500, fc: 99999, endurance: 100,
  loadout: { blade: 'zeus_lance', gun: 'hera_beam_gun', shield: 'hannibal_bulwark' },
  npcs: ['alisa', 'lindow', 'soma', 'sakuya'],
  inventory: Object.fromEntries(Object.keys(data.MATERIALS).map((k) => [k, 99])),
  stats: { hunts: 99, wins: 90, losses: 9, kills: { vajra: 5, hera: 1 }, partBreaks: 40 },
};
const rankInfo = data.RANKS[9];

/* Daftar & database (harus dipaginasi) */
check('aragamiList p1', report.aragamiList(data.ARAGAMI, 10, 1));
check('aragamiList p2', report.aragamiList(data.ARAGAMI, 10, 2));
check('aragamiList p3', report.aragamiList(data.ARAGAMI, 10, 3));
check('aragamiList p5', report.aragamiList(data.ARAGAMI, 10, 5));
check('aragamiList p99(clamp)', report.aragamiList(data.ARAGAMI, 10, 99));
check('craftList p1', report.craftList(richPlayer, 1));
check('craftList p6', report.craftList(richPlayer, 6));
check('craftList p99(clamp)', report.craftList(richPlayer, 99));

/* File & profil per-entitas (nama terpanjang = 'Fallen Camlann (Spark)') */
for (const a of Object.values(data.ARAGAMI)) {
  if (a.name.length > 20) check('aragamiFile: ' + a.name, report.aragamiFile(a, 10));
}

check('nornProfile', report.nornProfile(richPlayer, rankInfo));
check('inventoryView', report.inventoryView(richPlayer));
check('loadoutView', report.loadoutView(richPlayer));
check('partyView', report.partyView(richPlayer));
check('npcCatalog', report.npcCatalog());
check('ownedList blade', report.ownedList(richPlayer, 'blade'));
check('ownedList gun', report.ownedList(richPlayer, 'gun'));
check('ownedList shield', report.ownedList(richPlayer, 'shield'));
check('lobbyView kosong', report.lobbyView(null));
check('lobbyView aktif', report.lobbyView({
  host: '1', members: [
    { jid: '1', name: 'Pemain Satu' }, { jid: '2', name: 'Pemain Dua' },
    { jid: '3', name: 'Pemain Tiga' }, { jid: '4', name: 'Pemain Empat' },
  ],
}));

console.log('\n' + (bad === 0 ? 'OK semua view muat dalam 1 pesan WhatsApp' : `X ${bad} view MELEBIHI limit`));
process.exit(bad === 0 ? 0 : 1);
