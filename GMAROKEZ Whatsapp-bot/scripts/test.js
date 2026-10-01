'use strict';

/**
 * Harness test: memanggil setiap game dengan ctx tiruan,
 * tanpa perlu koneksi WhatsApp.
 * Jalankan: node scripts/test.js
 */

const fs = require('fs');
const path = require('path');

// reset database agar test selalu dari kondisi bersih
const DB = path.join(__dirname, '..', 'database', 'db.json');
if (fs.existsSync(DB)) fs.unlinkSync(DB);

const games = require('../src/games');
const state = require('../src/lib/state');

const sent = [];
let groupName = 'Test Grup';

function makeCtx(jid, sender, text, isGroup = true) {
  const lower = text.toLowerCase();
  const user = state.getUser(sender, groupName);
  return {
    jid,
    isGroup,
    sender,
    name: groupName,
    user,
    text,
    lower,
    args: text.split(/\s+/).slice(1),
    rawArgs: text.split(/\s+/).slice(1),
    getSession: (g) => state.getSession(`g:${jid}:${g}`),
    setSession: (g, d, ttl, cb) => state.setSession(`g:${jid}:${g}`, d, ttl, cb),
    patchSession: (g, d) => state.patchSession(`g:${jid}:${g}`, d),
    clearSession: (g) => state.clearSession(`g:${jid}:${g}`),
    setTimer: () => {},
    clearTimer: () => {},
    reply: async (c) => { sent.push(c); },
    replyTo: async (c) => { sent.push(c); },
    replyQuote: async (c) => { sent.push(c); },
  };
}

const GROUP = 'test@g.us';
const P1 = 'p1@s.whatsapp.net';
const P2 = 'p2@s.whatsapp.net';

const byName = (n) => games.find((g) => g.name === n);

async function run(name, player, text, jid = GROUP) {
  const game = byName(name);
  if (!game) return console.log(`  ?? game "${name}" tidak ditemukan`);
  const ctx = makeCtx(jid, player, text);
  const before = sent.length;
  try {
    if (ctx.getSession(name) && typeof game.onMessage === 'function') {
      const handled = await game.onMessage(ctx, ctx.getSession(name));
      if (handled === false && !game.aliases.includes(text.toLowerCase().split(' ')[0])) {
        await game.execute(ctx);
      }
    } else {
      await game.execute(ctx);
    }
  } catch (err) {
    console.log(`  ✗ ${name} (${text}) ERROR: ${err.message}`);
    console.log(err.stack.split('\n').slice(1, 3).join('\n'));
    return;
  }
  const out = sent.slice(before).join(' | ');
  console.log(`  ✓ ${name.padEnd(12)} "${text}" -> ${out.slice(0, 110).replace(/\n/g, ' ')}`);
}

(async () => {
  console.log(`\n=== Menguji ${games.length} game ===\n`);

  // 1. suit 1v1 penuh
  console.log('-- suit');
  await run('suit', P1, 'suit 50');
  await run('suit', P2, 'join');
  for (let i = 0; i < 8; i++) {
    await run('suit', P1, 'k');
    await run('suit', P2, 'g');
  }

  // 2. game acak tanpa wager
  console.log('\n-- game acak');
  await run('dadu', P1, 'dadu');
  await run('dadu', P1, 'dadu 100 besar');
  await run('dadu', P1, 'dadu 100 blackjack');
  await run('koin', P1, 'koin 50 h');
  await run('koin', P1, 'h');
  await run('slot', P1, 'slot 100');
  await run('slot', P1, 'slot 100 turbo');
  await run('tebak', P1, 'tebak 200');
  await run('tebak', P1, '50');
  await run('tebak', P1, 'stop');
  await run('matematika', P1, 'matematika 100');
  await run('tic', P1, 'tic');
  await run('tic', P1, '1');
  await run('tic', P1, '5');
  await run('hangman', P1, 'hangman');
  await run('hangman', P1, 'a');
  await run('anagram', P1, 'anagram');
  await run('anagram', P1, 'zzz');
  await run('anagram', P1, 'stop');
  await run('memory', P1, 'memory');
  await run('memory', P1, '1');
  await run('memory', P1, '2');
  await run('kuis', P1, 'kuis');
  await run('kuis', P1, '1');
  await run('kuis', P1, 'stop');
  await run('truthdare', P1, 'truthdare');
  await run('truthdare', P1, 'done');
  await run('siapa', P1, 'siapa');
  await run('siapa', P1, 'soekarno');
  await run('undian', P1, 'undian 2');
  await run('undian', P2, 'join');
  await run('undian', P1, 'ciuman');
  await run('ciuman', P1, 'ciuman Budi');
  await run('cake', P1, 'cake ultah Budi 21');
  await run('rate', P1, 'rate 7/10');
  await run('bowling', P1, 'bowling');

  // 3. game grup butuh 2 pemain
  console.log('\n-- game grup 1v1');
  await run('familyfeud', P1, 'familyfeud');
  await run('familyfeud', P2, 'join');
  await run('balapan', P1, 'balapan 50');
  await run('balapan', P2, 'join');

  // 4. PvPtic
  console.log('\n-- tic 1v1');
  await run('tic', P1, 'tic 2p 50');
  await run('tic', P2, 'join');
  await run('tic', P1, '1');
  await run('tic', P2, '2');
  await run('tic', P1, '3');

  console.log('\n=== Selesai ===\n');
  state.flush();
  process.exit(0);
})();
