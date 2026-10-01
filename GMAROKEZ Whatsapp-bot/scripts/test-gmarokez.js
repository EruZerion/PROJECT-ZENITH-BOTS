'use strict';

/**
 * Test harness untuk modul GMAROKEZ.
 * Jalankan: node scripts/test-gmarokez.js
 */

const fs = require('fs');
const path = require('path');

const DB = path.join(__dirname, '..', 'database', 'db.json');
if (fs.existsSync(DB)) fs.unlinkSync(DB);

const commands = require('../src/commands');
const { cacheClear } = require('../src/lib/api');

const out = [];
function makeCtx(text, jid = 'test@s.whatsapp.net') {
  const lower = text.toLowerCase();
  return {
    sock: { sendMessage: async (j, m) => out.push('[IMAGE] bytes=' + (m.image?.length || 0)) },
    msg: {},
    jid,
    isGroup: false,
    sender: jid,
    name: 'Tester',
    user: { coins: 1000, wins: 0, losses: 0, badges: [], points: 0, joinedAt: Date.now() },
    text,
    lower,
    args: text.split(/\s+/).slice(1),
    rawArgs: text.split(/\s+/).slice(1),
    reply: async (c) => out.push(c),
    replyTo: async (c) => out.push(c),
  };
}

async function run(name, text) {
  const fn = commands[name];
  if (typeof fn !== 'function') {
    console.log('  X ' + name + ' TIDAK ADA');
    return;
  }
  out.length = 0;
  const t0 = Date.now();
  try {
    await fn(makeCtx(text));
    const ms = Date.now() - t0;
    const first = (out[0] || '(kosong)').split('\n');
    console.log(
      '  OK ' + name.padEnd(11) + ' "' + text + '" (' + ms + 'ms)\n     ' +
      first.slice(0, 3).join(' | ').slice(0, 120)
    );
  } catch (err) {
    console.log('  X ' + name + ' ERROR: ' + err.message);
  }
}

(async () => {
  console.log('\n=== TEST GMAROKEZ ===\n');

  console.log('-- branding');
  await run('menu', 'menu');
  await run('help', 'help');
  await run('owner', 'owner');
  await run('creator', 'creator');
  await run('developer', 'developer');
  await run('info', 'info');
  await run('status', 'status');
  await run('ping', 'ping');

  console.log('\n-- fitur vibe');
  await run('cekkhodam', 'cekkhodam Budi');
  await run('cekkhodam', 'cekkhodam Budi'); // harus sama (deterministik)
  await run('cekkhodam', 'cekkhodam Sarah');
  await run('redflag', 'redflag Budi');
  await run('redflag', 'redflag Sarah');

  console.log('\n-- AI (fallback lokal, tanpa API key)');
  await run('roastwa', 'roastwa Budi');
  await run('roast', 'roast Budi Sok Paling Pintar');

  console.log('\n-- brat (endpoint publik)');
  await run('brat', 'brat kamu sigma');

  console.log('\n-- utilitas');
  await run('games', 'games');
  await run('profile', 'profile');
  await run('top', 'top');
  await run('saldo', 'saldo');

  // deterministik check
  console.log('\n=== CEK DETERMINISTIK ===');
  out.length = 0;
  await commands.cekkhodam(makeCtx('cekkhodam Budi'));
  const a = out[0];
  out.length = 0;
  await commands.cekkhodam(makeCtx('cekkhodam Budi'));
  const b = out[0];
  console.log(a === b ? '  OK khodam konsisten untuk nama sama' : '  X khodam TIDAK konsisten');

  out.length = 0;
  await commands.redflag(makeCtx('redflag Budi'));
  const c = out[0];
  out.length = 0;
  await commands.redflag(makeCtx('redflag Budi'));
  const d = out[0];
  console.log(c === d ? '  OK redflag konsisten untuk nama sama' : '  X redflag TIDAK konsisten');

  // credit check
  console.log('\n=== CEK KREDIT DEVELOPER ===');
  for (const cmd of ['menu', 'help', 'owner', 'info', 'status', 'ping']) {
    out.length = 0;
    await commands[cmd](makeCtx(cmd));
    const has = out.join(' ').includes('Sir-Nalole');
    console.log((has ? '  OK ' : '  X ') + cmd + ' memuat kredit Sir-Nalole');
  }

  cacheClear();
  const mem = process.memoryUsage().heapUsed / 1024 / 1024;
  console.log('\nHeap setelah test: ' + mem.toFixed(1) + ' MB');
  process.exit(0);
})();
