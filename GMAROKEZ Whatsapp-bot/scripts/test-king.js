'use strict';

/**
 * Regression: aturan & keseimbangan (.king / Raja Grup).
 * Jalankan: node scripts/test-king.js
 *
 * CATATAN: key member adalah JID TANPA suffix (@s.whatsapp.net /
 * @lid dibuang). Jadi assertion memakai angka polos, bukan '628..@...'.
 */

const path = require('path');

const ROOT = path.join(__dirname, '..');
const store = require(path.join(ROOT, 'src/games/kingStore'));

let pass = 0;
let fail = 0;
const G = '120363000000000000@g.us';
const ok = (n, c) => { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FAIL ' + n); } };

const fresh = () => store.reset(G);
const HARI = 24 * 3600 * 1000;

console.log('\n=== KING STORE ===');

/* --- join --- */
fresh();
{
  const r = store.join(G, '628111', 'Andi');
  ok('join pertama dapat bonus', r.joined && r.bonus === store.BALANCE.JOIN_BONUS);
  const r2 = store.join(G, '628111', 'Andi');
  ok('join kedua tidak dapat bonus lagi', !r2.joined && r2.bonus === 0);
  ok('nama member tersimpan', store.getMember(G, '628111').name === 'Andi');
}

/* --- belum eligible: terlalu sedikit pesan --- */
fresh();
{
  store.join(G, '628111', 'Andi');
  for (let i = 0; i < 3; i++) store.onMessage(G, '628111', 'Andi');
  ok('belum eligible (< 10 pesan)', store.rank(G, '628111') === null);
  for (let i = 0; i < 7; i++) store.onMessage(G, '628111', 'Andi');
  ok('eligible setelah 10 pesan', store.rank(G, '628111') === 1);
  ok('jadi raja otomatis', store.stats(G).king.jid === '628111');
}

/* --- pengamat bisa merebut takhta --- */
fresh();
{
  store.join(G, '628111', 'Andi');
  store.join(G, '628222', 'Budi');
  for (let i = 0; i < 10; i++) store.onMessage(G, '628111', 'Andi');
  ok('Andi awal jadi raja', store.stats(G).king.jid === '628111');

  // Budi harus PUNYA poin lebih tinggi, bukan cuma ikut. 15 pesan
  // = 20 (join) + 30 = 50 poin, melewati Andi's 40.
  for (let i = 0; i < 15; i++) store.onMessage(G, '628222', 'Budi');
  ok('Budi rebut takhta (poin lebih tinggi)', store.stats(G).king.jid === '628222');
  ok('riwayat raja tersimpan', store.throneHistory(G, 5).length === 1);
  ok('riwayat menyimpan pendahulu Andi', store.throneHistory(G, 5)[0].name === 'Andi');
}

/* --- daily claim: sekali sehari + streak --- */
fresh();
{
  store.join(G, '628111', 'Andi');
  const c1 = store.claim(G, '628111', 'Andi');
  ok('claim pertama berhasil', c1.claimed && c1.gained === store.BALANCE.DAILY_CLAIM_BASE);
  const c2 = store.claim(G, '628111', 'Andi');
  ok('claim kedua di hari sama ditolak', !c2.claimed && c2.reason === 'already');

  const m = store.getMember(G, '628111');
  // Klaim "keesokan hari": 24 jam lalu. Masih < 36 jam, jadi streak
  // TIDAK putus (beda dengan kasus telat di bawah).
  m.lastClaimDay = Date.now() - HARI;
  const c3 = store.claim(G, '628111', 'Andi');
  ok('claim hari ke-2 dapat bonus streak', c3.claimed && c3.streak === 2
    && c3.gained === store.BALANCE.DAILY_CLAIM_BASE + store.BALANCE.DAILY_STREAK_BONUS);

  m.lastClaimDay = Date.now() - 3 * HARI;
  const c4 = store.claim(G, '628111', 'Andi');
  ok('streak telat >36 jam = putus', c4.streak === 1 && c4.bonus === 0);
}

/* --- anti spam: daily chat cap --- */
fresh();
{
  store.join(G, '628111', 'Spammer');
  const hari = store.BALANCE.DAILY_CHAT_CAP / store.BALANCE.POINTS_PER_MESSAGE;
  for (let i = 0; i < hari; i++) store.onMessage(G, '628111', 'Spammer');
  const poinAwal = store.getMember(G, '628111').points;
  for (let i = 0; i < 500; i++) store.onMessage(G, '628111', 'Spammer');
  const m = store.getMember(G, '628111');
  ok('chat cap menahan spam', m.points === poinAwal);
  ok('messages tetap dihitung walau poin cap', m.messages === hari + 500);
}

/* --- cap reset di hari berikutnya --- */
fresh();
{
  store.join(G, '628111', 'Andi');
  for (let i = 0; i < 60; i++) store.onMessage(G, '628111', 'Andi');
  const cap = store.getMember(G, '628111').points;
  store.getMember(G, '628111')._chatDay = Date.now() - 2 * HARI;
  store.onMessage(G, '628111', 'Andi');
  ok('cap harian reset keesokan hari', store.getMember(G, '628111').points > cap);
}

/* --- decay: raja AFK kehilangan takhta --- */
fresh();
{
  store.join(G, '628111', 'Raja');
  store.join(G, '628222', 'Pendatang');
  for (let i = 0; i < 20; i++) store.onMessage(G, '628111', 'Raja');
  ok('Raja punya takhta', store.stats(G).king.jid === '628111');

  const raja = store.getMember(G, '628111');
  raja.lastActive = Date.now() - 60 * HARI;
  for (let i = 0; i < 20; i++) store.onMessage(G, '628222', 'Pendatang');

  const k = store.stats(G).king;
  ok('raja AFK kehilangan takhta ke pendatang', !!k && k.jid === '628222');
  ok('poin raja AFK benar-benar turun', raja.points < store.BALANCE.JOIN_BONUS + 40);
}

/* --- weekly global decay --- */
fresh();
{
  store.join(G, '628111', 'Andi');
  for (let i = 0; i < 10; i++) store.onMessage(G, '628111', 'Andi');
  const sebelum = store.getMember(G, '628111').points;
  store.group(G).meta.lastDecay = Date.now() - (store.BALANCE.DECAY_INTERVAL_MS + 1000);
  store.evaluateKing(G);
  ok('weekly decay memotong 10%', store.getMember(G, '628111').points === Math.floor(sebelum * 0.9));
}

/* --- tie-break: yang join duluan menang --- */
fresh();
{
  store.join(G, '628111', 'First');
  store.join(G, '628222', 'Second');
  const g = store.group(G);
  g.members['628111'].messages = 10; g.members['628111'].points = 100; g.members['628111'].joinedAt = 1000;
  g.members['628222'].messages = 10; g.members['628222'].points = 100; g.members['628222'].joinedAt = 2000;
  ok('tie-break: yang lebih lama join di atas', store.leaderboard(G, 10, true)[0].jid === '628111');
}

/* --- singgasana kosong saat tak ada yang eligible --- */
fresh();
{
  store.join(G, '628111', 'Anak Baru');
  const k = store.evaluateKing(G);
  ok('tidak ada raja saat belum ada yang eligible', k.king === null && store.stats(G).king === null);
}

/* --- eligibility gap --- */
fresh();
{
  store.join(G, '628111', 'Anak Baru');
  for (let i = 0; i < 4; i++) store.onMessage(G, '628111', 'Anak Baru');
  const gap = store.eligibilityGap(G, '628111');
  ok('gap laporan sisa pesan yang dibutuhkan', gap.haveMessages === 4 && gap.needMessages === 6 && !gap.ready);
}

/* --- reset --- */
fresh();
{
  store.join(G, '628111', 'Andi');
  store.reset(G);
  ok('reset menghapus semua member', store.stats(G).members === 0);
}

/* --- normalisasi JID --- */
{
  store.reset(G);
  store.join(G, '58734130778358', 'Pemain');
  ok('key normalisasi buang suffix @', store.getMember(G, '58734130778358@s.whatsapp.net').name === 'Pemain');
}

store._flush();
console.log('\n=== KING: ' + pass + ' passed, ' + fail + ' failed ===\n');
process.exit(fail ? 1 : 0);
