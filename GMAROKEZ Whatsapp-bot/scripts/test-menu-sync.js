'use strict';
/*
 * Guard: tangkap kode escape Unicode yang tidak ter-render.
 *
 * Bug nyata: menu AI LAB menampilkan teks polos "U0001F97A *.panggil*"
 * karena penulisan \U0001F97A di dalam string JS tidak di-render
 * Node. Guard ini memastikan tidak ada pola seperti itu yang bocor
 * ke output user.
 *
 * Dicek dua lapis:
 *  1. Teks polos "U+xxxx" tidak boleh muncul di string sumber.
 *  2. Hasil render .menu tidak boleh memuat "U+xxxx".
 */
const fs = require('fs');
const path = require('path');
const commands = require('../src/commands');

const ROOT = path.join(__dirname, '..', 'src');
let pass = 0;
let fail = 0;
const ok = (label, cond, extra) => {
  if (cond) pass += 1;
  else { fail += 1; console.log('  X  ' + label + (extra ? ' -> ' + extra : '')); }
};

/* ---------- 1. Suma seluruh file src ---------- */
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = walk(ROOT);
const offenders = [];
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  // "U0001F97A" tanpa backslash = kode yang gagal render.
  const m = s.match(/(?<![\\a-fA-F0-9])U\+[0-9A-F]{4,5}/g);
  if (m) offenders.push(path.relative(path.join(__dirname, '..'), f) + ' ' + m.join(','));
}
ok('tidak ada kode escape gagal-render di src (' + files.length + ' file)',
  offenders.length === 0, offenders.join(' | '));

/* ---------- 2. Render nyata .menu ---------- */
const out = [];
const ctx = {
  name: 'Tester',
  sender: '628999@s.whatsapp.net',
  jid: '628999@s.whatsapp.net',
  isGroup: false,
  msg: { message: {} },
  rawArgs: [],
  reply: async (t) => out.push(typeof t === 'string' ? t : String(t)),
};

(async () => {
  await commands.menu(ctx);
  const m = out.join('\n');
  ok('.menu tidak memuat kode escape gagal-render', !/U\+[0-9A-F]{4,5}/.test(m));
  // Jumlah dibaca dari aiService, bukan ditulis tangan: menu harus
  // ikut berubah otomatis setiap kali persona ditambah.
  const total = require('../src/lib/aiService').listPersonas().length;
  ok('.menu menyebut jumlah persona terbaru',
    new RegExp('ganti persona \\(' + total + ' mode\\)').test(m),
    'harap ' + total + ', dapat ' + (m.match(/aimode[^\n]*/i) || [''])[0].slice(0, 44));
  ok('.menu punya .panggil', /\.\s*panggil/.test(m));
  ok('.menu punya .ingat', /\.\s*ingat/.test(m));
  ok('.menu punya .lupa', /\.\s*lupa/.test(m));
  ok('.menu tidak hardcode "30 persona"', !/30 persona/.test(m));
  ok('.menu tidak hardcode "5 persona"', !/5 persona/.test(m));
  ok('.menu pakai emoji asli (bukan teks U+)', !/U0001F97A|U0001F4DA|U0001F9F9/.test(m));

  /* Guard serupa untuk .aimode. */
  const out2 = [];
  await commands.aimode({
    name: 'Tester', sender: '628999@s.whatsapp.net', jid: '628999@s.whatsapp.net',
    isGroup: false, msg: { message: {} }, rawArgs: [], reply: async (t) => out2.push(String(t)),
  });
  const a = out2.join('\n');
  ok('.aimode tidak memuat kode escape gagal-render', !/U\+[0-9A-F]{4,5}/.test(a));

  console.log('\n' + '='.repeat(50));
  console.log('  MENU SYNC: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(50));
  process.exit(fail ? 1 : 0);
})();