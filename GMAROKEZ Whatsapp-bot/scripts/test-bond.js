'use strict';
/*
 * Uji command .panggil / .ingat / .lupa + integrasi prompt.
 *
 * PENTING: `ctx.rawArgs` di handler.js = argumen TANPA nama command
 * (`body.split(/\s+/).slice(1)`). Jadi `.panggil Mas` menghasilkan
 * rawArgs = ['Mas'], BUKAN ['panggil', 'Mas'].
 *
 * Karena .panggil/.ingat/.lupa dipetakan ke fungsi yang sama, dan
 * fungsi itu membaca rawArgs[0] sebagai SUBCOMMAND, pemanggilannya
 * harus menyertakan subcommand di rawArgs[0]. Contoh:
 *   .panggil           -> rawArgs = []              (buka bantuan)
 *   .panggil Mas       -> rawArgs = ['panggil','Mas']
 *   .ingat <catatan>   -> rawArgs = ['ingat','<catatan>']
 */
const commands = require('../src/commands');
const state = require('../src/lib/state');
const memory = require('../src/lib/aiMemory');

const out = [];
const makeCtx = (args, opts = {}) => {
  const sender = opts.sender || '6289999999999@s.whatsapp.net';
  return {
    msg: { message: {} },
    jid: opts.jid || sender,
    isGroup: false,
    sender,
    name: opts.name || 'Raka',
    rawArgs: Array.isArray(args) ? args : [args].filter(Boolean),
    reply: async (c) => out.push(typeof c === 'string' ? c : String(c)),
  };
};

const JID = '6289999999999@s.whatsapp.net';
state.db.ai = {};
state.flush();

const run = async (fn, args) => {
  out.length = 0;
  await fn(makeCtx(args, { jid: JID }));
  return out.join('\n');
};

let pass = 0;
let fail = 0;
const ok = (label, cond, extra) => {
  if (cond) { pass += 1; console.log('  OK   ' + label); }
  else { fail += 1; console.log('  X    ' + label + (extra ? '  -> ' + extra : '')); }
};

(async () => {
  console.log('=== 1. DITOLAK DI PERSONA BIASA ===');
  await commands.aimode(makeCtx(['hutao'], { jid: JID }));
  let t = await run(commands.panggil, ['panggil', 'Mas']);
  ok('ditolak saat persona bukan relasi', /bukan persona relasi/.test(t), t.slice(0, 60));

  console.log('\n=== 2. GANTI KE IBU ===');
  t = await run(commands.aimode, ['ibu']);
  ok('persona diganti ke Ibu', /Persona diganti ke \*Ibu\*/.test(t), t.slice(0, 60));
  ok('relPersonaKey mengenali ibu',
    commands._relPersonaKey(makeCtx([], { jid: JID })) === 'ibu');

  console.log('\n=== 3. SET PANGGILAN ===');
  t = await run(commands.panggil, ['panggil', 'Mas']);
  ok('panggilan tersimpan', /manggil kamu: Mas/.test(t), t.slice(0, 70));
  ok('tersimpan di memori',
    memory.readBond(state, JID, 'ibu').panggil === 'Mas');
  t = await run(commands.panggil, ['panggil']);
  ok('baca panggilan menampilkan Mas', /_Mas_/.test(t), t.slice(0, 70));

  console.log('\n=== 4. CATATAN ===');
  await run(commands.ingat, ['ingat', 'suka begadang']);
  await run(commands.ingat, ['ingat', 'lupa makan siang']);
  t = await run(commands.ingat, ['ingat']);
  ok('dua catatan tersimpan',
    memory.readBond(state, JID, 'ibu').catatan.length === 2,
    String(memory.readBond(state, JID, 'ibu').catatan.length));
  ok('daftar catatan tampil', /suka begadang/.test(t) && /lupa makan siang/.test(t));

  await run(commands.ingat, ['ingat', 'suka begadang']);
  ok('duplikat tidak digandakan',
    memory.readBond(state, JID, 'ibu').catatan.length === 2);

  console.log('\n=== 5. BOND KE PROMPT ===');
  const pp = require('../src/lib/personaPrompt');
  const bond = memory.readBond(state, JID, 'ibu');
  const prompt = pp.buildSystemPrompt({
    personaKey: 'ibu', userName: 'Raka', bond: { ...bond, nama: 'Raka' },
  });
  ok('ada blok INGATAN', /INGATAN TENTANG DIA/.test(prompt));
  ok('panggilan ikut', /Panggilan darimu: Mas/.test(prompt));
  ok('catatan ikut', /suka begadang/.test(prompt));
  ok('gaya IBU ikut', /GAYA BICARA IBU/.test(prompt));
  ok('anti-CS ikut', /JANGAN TERDENGAR SEBAGAI ASISTEN/.test(prompt));

  console.log('\n=== 6. TANPA BOND ===');
  memory.clearBond(state, JID, 'ibu');
  const kosong = pp.buildSystemPrompt({
    personaKey: 'ibu', userName: 'Raka', bond: { nama: 'Raka' },
  });
  ok('tetap ada blok INGATAN', /INGATAN TENTANG DIA/.test(kosong));
  ok('melarang mengarang kenangan', /Jangan mengarang kenangan/.test(kosong));
  ok('pakai panggilan bawaan', /Panggilan darimu: anak/.test(kosong));

  console.log('\n=== 7. LUPA ===');
  await run(commands.ingat, ['ingat', 'test']);
  await run(commands.panggil, ['panggil', 'Tes']);
  t = await run(commands.lupa, ['lupa']);
  ok('lupa membalas konfirmasi', /sudah bersih/.test(t), t.slice(0, 60));
  ok('bond bersih', memory.readBond(state, JID, 'ibu').panggil === '');
  t = await run(commands.lupa, ['lupa']);
  ok('lupa kedua aman', /Belum ada/.test(t), t.slice(0, 60));

  console.log('\n=== 8. ISOLASI ===');
  const lain = pp.buildSystemPrompt({ personaKey: 'hutao', userName: 'Raka' });
  ok('hutao tanpa blok INGATAN', !/INGATAN TENTANG DIA/.test(lain));
  ok('hutao tanpa GAYA IBU', !/GAYA BICARA IBU/.test(lain));
  ok('hutao tanpa GAYA PACAR', !/GAYA BICARA PACAR/.test(lain));

  console.log('\n=== 9. BATAS CATATAN ===');
  for (let i = 0; i < 15; i += 1) {
    await run(commands.ingat, ['ingat', 'catatan nomor ' + i]);
  }
  const b = memory.readBond(state, JID, 'ibu');
  ok('catatan dibatasi', b.catatan.length <= memory.MAX_BOND_NOTES,
    String(b.catatan.length));
  memory.clearBond(state, JID, 'ibu');

  console.log('\n' + '='.repeat(56));
  console.log('  BOND TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(56));
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
