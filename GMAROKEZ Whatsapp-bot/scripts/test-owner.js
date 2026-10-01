'use strict';

/**
 * Test fitur Owner Custom Treatment / VIP Protocol.
 * Jalankan: node scripts/test-owner.js
 */

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const commands = require('../src/commands');
const owner = require('../src/lib/isOwner');
const state = require('../src/lib/state');

const OWNER_JID = '6281282378763@s.whatsapp.net';
const USER_JID = '6289998887771@s.whatsapp.net';

let pass = 0;
let fail = 0;
const ok = (label, cond, extra = '') => {
  console.log((cond ? '  OK   ' : '  FAIL ') + label + (extra ? ' -> ' + extra : ''));
  cond ? pass++ : fail++;
};

const out = [];
function ctxFor(sender, rawArgs = []) {
  return {
    sock: { sendMessage: async (j, m) => out.push('[SOCK] ' + (typeof m === 'string' ? m : m.text)) },
    msg: { key: { participant: sender, remoteJid: sender } },
    jid: sender,
    isGroup: false,
    sender,
    name: 'Tester',
    user: state.getUser(sender, 'Tester'),
    text: rawArgs.join(' '),
    lower: rawArgs.join(' ').toLowerCase(),
    rawArgs,
    reply: async (c) => out.push(c),
    replyTo: async (c) => out.push(c),
  };
}

(async () => {
  console.log('\n=== 1. IDENTIFIER OWNER ===\n');

  ok('nama resmi = Sir-Nalole', owner.OFFICIAL_NAME === 'Sir-Nalole', owner.OFFICIAL_NAME);
  ok('default nomor = 6281282378763', owner.DEFAULT_OWNER_NUMBER === '6281282378763');
  ok('isOwner(JID lengkap)', owner.isOwner(OWNER_JID) === true);
  ok('isOwner(nomor mentah)', owner.isOwner('6281282378763') === true);
  ok('isOwner(@lid)', owner.isOwner('6281282378763@lid') === true);
  ok('isOwner(user lain) = false', owner.isOwner(USER_JID) === false);
  ok('isOwner(kosong) = false', owner.isOwner('') === false);
  ok('isOwner(null) = false', owner.isOwner(null) === false);
  ok('isOwner status@broadcast = false', owner.isOwner('status@broadcast') === false);
  ok('isOwnerMsg dari ctx', owner.isOwnerMsg(ctxFor(OWNER_JID)) === true);
  ok('isOwnerMsg user lain = false', owner.isOwnerMsg(ctxFor(USER_JID)) === false);
  ok('digitsOf mengambil digit', owner.digitsOf('6281282378763@s.whatsapp.net') === '6281282378763');
  ok('deny text ada', typeof owner.DENY_TEXT === 'string' && owner.DENY_TEXT.includes('Akses ditolak'));
  ok('deny text sebut Sir-Nalole', owner.DENY_TEXT.includes('Sir-Nalole'));

  console.log('\n=== 2. MENU VIP UNTUK OWNER ===\n');

  out.length = 0;
  await commands.menu(ctxFor(OWNER_JID));
  const om = out.join('\n');
  ok('owner lihat salam hormat', om.includes('SALAM HORMAT, CREATOR SIR-NALOLE'));
  ok('owner lihat status 100% optimal', om.includes('100% optimal'));
  ok('owner lihat bypass rate limiter', om.includes('Bypass Rate Limiter: ACTIVE'));
  ok('owner lihat FULL ACCESS', om.includes('FULL ACCESS'));
  ok('owner lihat secret menu', om.includes('OWNER SECRET MENU'));
  ok('secret menu ada .stats', /\*stats\*/.test(om));
  ok('secret menu ada .restart', /\*restart\*/.test(om));
  ok('secret menu ada .broadcast', /\*broadcast\*/.test(om));
  ok('secret menu ada .whois', /\*whois\*/.test(om));
  ok('owner tetap lihat list game', om.includes('HUB GAMES'));

  out.length = 0;
  await commands.menu(ctxFor(USER_JID));
  const um = out.join('\n');
  ok('user biasa TIDAK lihat salam hormat', !um.includes('SALAM HORMAT'));
  ok('user biasa TIDAK lihat secret menu', !um.includes('OWNER SECRET MENU'));
  ok('user biasa TIDAK lihat bypass', !um.includes('Bypass Rate Limiter'));
  ok('user biasa tetap lihat menu normal', um.includes('HUB GAMES') && um.includes('VIBE'));

  console.log('\n=== 3. OWNER COMAND: AKSES ===\n');

  const ownerCmds = [
    ['stats', []],
    ['restart', []],
    ['broadcast', ['halo dunia']],
    ['bc', ['halo dunia']],
    ['whois', ['628123']],
    ['ban', ['628123']],
    ['unban', ['628123']],
  ];

  for (const [name] of ownerCmds) {
    ok('command .' + name + ' terdaftar', typeof commands[name] === 'function');
  }

  // user biasa harus ditolak
  for (const [name, args] of ownerCmds) {
    if (name === 'restart') continue; // skip, ada side effect
    out.length = 0;
    await commands[name](ctxFor(USER_JID, args));
    const t = out.join('\n');
    ok('.command ' + name + ' tolak user biasa', t.includes('Akses ditolak'));
  }

  // owner boleh akses
  out.length = 0;
  await commands.stats(ctxFor(OWNER_JID));
  const st = out.join('\n');
  ok('.stats owner berhasil', !st.includes('Akses ditolak') && st.includes('STATS'));
  ok('.stats tampilkan RAM', st.includes('heapUsed') && st.includes('MB'));
  ok('.stats tampilkan uptime', st.includes('Uptime'));
  ok('.stats tampilkan total grup', st.includes('Total grup'));
  ok('.stats tampilkan total user', st.includes('Total user'));

  out.length = 0;
  await commands.whois(ctxFor(OWNER_JID, ['628123456789']));
  ok('.whois owner berhasil', out.join('\n').includes('WHOIS'));

  out.length = 0;
  await commands.ban(ctxFor(OWNER_JID, ['628111222333']));
  ok('.ban owner berhasil', out.join('\n').includes('diblokir'));

  out.length = 0;
  await commands.unban(ctxFor(OWNER_JID, ['628111222333']));
  ok('.unban owner berhasil', out.join('\n').includes('dibebaskan'));

  out.length = 0;
  await commands.broadcast(ctxFor(OWNER_JID));
  ok('.broadcast tanpa teks = usage', out.join('\n').includes('Usage'));

  console.log('\n=== 4. PROTEKSI ROAST CREATOR ===\n');

  const badTargets = [
    'Sir-Nalole',
    'sirnalole',
    'SIRNALOLE',
    'sir nalole',
    'Sir_Nalole',
    'nalol',
    'nalole',
    '6281282378763',
    'roast Sir-Nalole dong',
    'yang paling alpha Sir-Nalole',
  ];

  for (const t of badTargets) {
    out.length = 0;
    await commands.roastwa(ctxFor(USER_JID, t.split(' ')));
    const r = out.join('\n');
    ok('blokir "' + t + '"', r.includes('Akses Ditolak') && r.includes('Dia yang nyiptain gua'));
  }

  out.length = 0;
  await commands.roastwa(ctxFor(USER_JID, ['Budi', 'Sok', 'Pintar']));
  const good = out.join('\n');
  ok('target biasa TIDAK diblokir', !good.includes('Akses Ditolak'));
  ok('target biasa dapat roast', good.includes('ROAST'));

  console.log('\n=== 5. EJAAN NAMA ===\n');

  const fsx = require('fs');
  const pathx = require('path');
  for (const f of ['src/commands/gmarokez.js', 'src/commands/terms.js', '.env.example']) {
    const txt = fsx.readFileSync(pathx.join(__dirname, '..', f), 'utf8');
    ok(f + ' tanpa "SirNalole"', !txt.includes('SirNalole'));
  }

  out.length = 0;
  await commands.owner(ctxFor(USER_JID));
  ok('.owner ejaan Sir-Nalole', out.join('\n').includes('Sir-Nalole'));

  out.length = 0;
  await commands.terms(ctxFor(USER_JID));
  ok('.terms ejaan Sir-Nalole', out.join('\n').includes('Sir-Nalole'));

  console.log('\n' + '='.repeat(46));
  console.log('  PASS: ' + pass + '   FAIL: ' + fail);
  console.log('='.repeat(46) + '\n');
  process.exit(fail > 0 ? 1 : 0);
})();

