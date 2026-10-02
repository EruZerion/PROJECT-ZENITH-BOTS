'use strict';
/**
 * Test untuk GROUP INTERACTION & UTILITY.
 * Jalankan: node scripts/test-utility.js
 */
const fs = require('fs');
const path = require('path');
let pass = 0;
let fail = 0;
function ok(label, cond, extra) {
  if (cond) {
    pass += 1;
    console.log('  OK   ' + label);
  } else {
    fail += 1;
    console.log('  X    ' + label + (extra ? '  -> ' + extra : ''));
  }
}
const out = [];
const sent = [];
function makeCtx(text, opts = {}) {
  const sender = opts.sender || '6289999999999@s.whatsapp.net';
  return {
    sock: opts.sock || {
      sendMessage: async (j, m) => { sent.push({ jid: j, msg: m }); out.push(m.text || m); },
      groupMetadata: async () => null,
      profilePictureUrl: async () => null,
    },
    msg: opts.msg || { message: opts.message || {} },
    jid: opts.jid || sender,
    isGroup: Boolean(opts.isGroup),
    sender,
    name: opts.name || 'Tester',
    user: { coins: 500, wins: 0, losses: 0, badges: [], points: 0, joinedAt: Date.now() },
    text: text || '',
    lower: String(text || '').toLowerCase(),
    args: String(text || '').split(/\s+/).slice(1),
    rawArgs: String(text || '').split(/\s+/).slice(1),
    reply: async (c) => out.push(c),
    replyQuote: async (c) => out.push(c),
  };
}
function reset() {
  out.length = 0;
  sent.length = 0;
}
(async () => {
  // Bersihkan state test agar hasil tidak bergantung run sebelumnya.
  // (lobby & gossipset & piket disimpan di database, jadi persisten)
  {
    const state = require('../src/lib/state');
    for (const key of Object.keys(state.db.sessions || {})) {
      if (key.startsWith('mabar:')) state.clearSession(key);
    }
    for (const jid of Object.keys(state.db.groups || {})) {
      delete state.db.groups[jid].gossipGroup;
      delete state.db.groups[jid].piket;
    }
    for (const jid of Object.keys(state.db.users || {})) {
      delete state.db.users[jid].lastGroup;
    }
    state.save();
  }

  console.log('\n=== 1. GENERATOR SOUND (WAV) ===');
  const gen = require('../scripts/gen-sounds');
  ok('8 preset tersedia', Object.keys(gen.PRESETS).length === 8,
    String(Object.keys(gen.PRESETS).length));
  ok('sample rate 22050', gen.SAMPLE_RATE === 22050);
  for (const [key, preset] of Object.entries(gen.PRESETS)) {
    const buf = preset.build();
    const isWav =
      buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WAVE';
    ok(`preset ${key} menghasilkan WAV valid`, isWav && buf.length > 1000,
      `${buf.length}b`);
  }
  // Header WAV: cek ukuran file dari panjang data.
  const w = gen.PRESETS.nope.build();
  ok('header RIFF', w.readUInt32LE(4) === w.length - 8, String(w.readUInt32LE(4)));
  ok('header data size benar', w.readUInt32LE(40) === w.length - 44);
  ok('PCM format', w.readUInt16LE(20) === 1);
  ok('16-bit', w.readUInt16LE(34) === 16);
  ok('mono', w.readUInt16LE(22) === 1);
  console.log('\n--- file di disk ---');
  const U = require('../src/commands/utility');
  const sounds = U._readSounds();
  ok('manifest terbaca', sounds.length === 8, String(sounds.length));
  for (const s of sounds) {
    const f = path.join(U._SOUND_DIR, s.file);
    ok(`file ${s.file} ada`, fs.existsSync(f));
  }
  ok('list.json ada', fs.existsSync(path.join(U._SOUND_DIR, 'list.json')));
  console.log('\n=== 2. SLUGIFY ===');
  ok('"Suara Dangdut" -> dangdut', U._slugify('Suara Dangdut') === 'dangdut');
  ok('"Jarjit" -> jarjit', U._slugify('Jarjit') === 'jarjit');
  ok('"suara jarjit!" -> jarjit', U._slugify('suara jarjit!') === 'jarjit');
  ok('"Gong-Gong!!" -> gonggong', U._slugify('Gong-Gong!!') === 'gonggong');
  ok('koscok', U._slugify('KOS-KOS!!!') === 'koskos');
  ok('empty -> empty', U._slugify('') === '');
  console.log('\n=== 3. .sound / .listsound ===');
  reset();
  await U.sound(makeCtx('sound'));
  ok('.sound tanpa argumen = daftar', out.join(' ').includes('SOUNDBOARD'));
  reset();
  await U.listsound(makeCtx('listsound'));
  ok('.listsound jalan', out.join(' ').includes('SOUNDBOARD'));
  reset();
  await U.sound(makeCtx('sound dangdut', {
    jid: 'g1@g.us', isGroup: true,
  }));
  const snd = sent.find((s) => s.msg && s.msg.audio);
  ok('kirim file audio', Boolean(snd), JSON.stringify(sent[0] || {}).slice(0, 60));
  ok('ptt = true (Voice Note)', snd && snd.msg.ptt === true);
  ok('mimetype audio/mp4', snd && snd.msg.mimetype === 'audio/mp4');
  ok('audio berupa Buffer', snd && Buffer.isBuffer(snd.msg.audio));
  ok('audio > 1KB', snd && snd.msg.audio.length > 1000);
  reset();
  await U.sound(makeCtx('sound SUARA Dangdut', {
    jid: 'g2@g.us', isGroup: true,
  }));
  ok('slug case-insensitive', sent.some((s) => s.msg && s.msg.audio));
  reset();
  await U.sound(makeCtx('sound tidakada'));
  ok('sound tak dikenal ditolak', out.join(' ').includes('tidak ada'));
  console.log('\n=== 4. .gossip ===');
  reset();
  await U.gossip(makeCtx('gossip @62812 halo', { isGroup: true, jid: 'gg@g.us' }));
  ok('ditolak di grup', out.join(' ').includes('harus dari PM'), out.join(' ').slice(0, 60));
  reset();
  await U.gossip(makeCtx('gossip @62812 halo', { isGroup: false }));
  ok('belum set grup tujuan', out.join(' ').includes('grup mana'), out.join(' ').slice(0, 70));
  reset();
  await U.gossipset(makeCtx('gossipset', { isGroup: true, jid: 'gtar@g.us' }));
  ok('gossipset berhasil', out.join(' ').includes('diset'), out.join(' ').slice(0, 60));
  reset();
  await U.gossip(makeCtx('gossip @6281234567890 mabar jam berapa?', {
    isGroup: false, jid: 'pm@s.whatsapp.net',
  }));
  const g = sent.find((s) => s.jid === 'gtar@g.us');
  ok('terkirim ke grup tujuan', Boolean(g), JSON.stringify(sent.map((s) => s.jid)));
  ok('teksnya rahasia', g && /SESEORANG MENGIRIM PESAN RAHASIA/.test(g.msg.text));
  ok('isi pesan masuk', g && g.msg.text.includes('mabar jam berapa'));
  ok('tidak kirim nama pengirim', g && !g.msg.text.includes('Tester'), g && g.msg.text);
  ok('pakai array mentions', g && Array.isArray(g.msg.mentions) && g.msg.mentions.length === 1);
  reset();
  await U.gossip(makeCtx('gossip', { isGroup: false, jid: 'pm@s.whatsapp.net' }));
  ok('tanpa argumen jelas', out.join(' ').includes('Cara pakai'));
  reset();
  await U.gossip(makeCtx('gossip tanpaatsign', { isGroup: false, jid: 'pm@s.whatsapp.net' }));
  ok('format salah ditolak', out.join(' ').includes('Format salah'));
  console.log('\n=== 5. .mabar / .join ===');
  reset();
  await U.mabar(makeCtx('mabar', { isGroup: false }));
  ok('ditolak di PM', out.join(' ').includes('grup'));
  reset();
  await U.mabar(makeCtx('mabar', { isGroup: true, jid: 'lob@g.us' }));
  ok('tanpa argumen jelas', out.join(' ').includes('Cara pakai'));
  reset();
  await U.mabar(makeCtx('mabar MH Wilds 4', { isGroup: true, jid: 'lob@g.us', name: 'Budi' }));
  ok('lobby dibuat', out.join(' ').includes('LOBBY MABAR DIBUKA'), out.join(' ').slice(0, 60));
  ok('nama game tampil', out.join(' ').includes('MH Wilds'));
  ok('4 slot', out.join(' ').includes('1️⃣') && out.join(' ').includes('4️⃣'));
  reset();
  await U.mabar(makeCtx('mabar ML 4', { isGroup: true, jid: 'lob@g.us', name: 'Orang lain' }));
  ok('lobby ganda ditolak', out.join(' ').includes('Sudah ada lobby'));
  reset();
  await U.join(makeCtx('join', { isGroup: true, jid: 'lob@g.us', name: 'Siti' }));
  ok('join masuk slot 2', out.join(' ').includes('slot 2'), out.join(' ').slice(0, 60));
  ok('nama Siti masuk board', out.join(' ').includes('Siti'));
  reset();
  await U.join(makeCtx('join', { isGroup: true, jid: 'lob@g.us', name: 'Siti' }));
  ok('ganti join ditolak', out.join(' ').includes('sudah ada'));
  reset();
  await U.join(makeCtx('join', { isGroup: true, jid: 'lob@g.us', name: 'Riko' }));
  ok('slot 3 terisi', out.join(' ').includes('slot 3'));
  reset();
  await U.join(makeCtx('join', { isGroup: true, jid: 'lob@g.us', name: 'Andi' }));
  ok('lobby penuh -> PENGUMUMAN', out.join(' ').includes('LOBBY PENUH'), out.join(' ').slice(0, 70));
  ok('mention dikirim', sent.some((s) => Array.isArray(s.msg.mentions)));
  reset();
  await U.mabarstop(makeCtx('mabarstop', { isGroup: true, jid: 'lob@g.us', name: 'Andi', sender: '6285550000001@s.whatsapp.net' }));
  ok('non-pembuat tidak bisa bubarkan', out.join(' ').includes('pembuat lobby'),
    out.join(' ').slice(0, 70));
  reset();
  await U.mabarstop(makeCtx('mabarstop', { isGroup: true, jid: 'lob@g.us', name: 'Budi', sender: '6285550000002@s.whatsapp.net' }));
  ok('pembuat bisa bubarkan', out.join(' ').includes('dibubarkan'));
  reset();
  await U.join(makeCtx('join', { isGroup: true, jid: 'lob@g.us' }));
  ok('join tanpa lobby ditolak', out.join(' ').includes('Belum ada lobby'));
  console.log('\n=== 6. .splitbill ===');
  reset();
  await U.splitbill(makeCtx('splitbill', { isGroup: false }));
  ok('ditolak di PM', out.join(' ').includes('grup'));
  reset();
  await U.splitbill(makeCtx('splitbill', { isGroup: true, jid: 'sb@g.us' }));
  ok('tanpa argumen jelas', out.join(' ').includes('Cara pakai'));
  reset();
  await U.splitbill(makeCtx('splitbill abc @111 @222', { isGroup: true, jid: 'sb@g.us' }));
  ok('total tak valid ditolak', out.join(' ').includes('tidak valid'));
  reset();
  await U.splitbill(makeCtx('splitbill 150000', { isGroup: true, jid: 'sb@g.us' }));
  ok('perlu min 2 orang', out.join(' ').includes('minimal 2 orang'));
  // 150000 / 3 = 50000 tepat.
  reset();
  await U.splitbill(makeCtx('splitbill 150000 @111 @222 @333', {
    isGroup: true, jid: 'sb2@g.us',
  }));
  const sbText = sent.map((s) => s.msg.text || '').join('\n');
  ok('pembagian tampil', sbText.includes('50.000'), sbText.slice(0, 120));
  ok('3 orang dihitung', sbText.includes('3 orang'));
  ok('total dicek benar', /150\.000/.test(sbText));
  ok('mention semua orang', (sent[0] && sent[0].msg.mentions || []).length === 3,
    JSON.stringify(sent[0] && sent[0].msg.mentions));
  // 100 / 3 = 33 remainder 1 -> 34, 33, 33
  reset();
  await U.splitbill(makeCtx('splitbill 100 @111 @222 @333', {
    isGroup: true, jid: 'sb3@g.us',
  }));
  const sb2 = sent.map((s) => s.msg.text || '').join('\n');
  ok('sisa dibagi rata', sb2.includes('34') && sb2.includes('33'), sb2.slice(0, 140));
  ok('total tetap 100', /34[\s\S]*33[\s\S]*33[\s\S]*100/.test(sb2) || sb2.includes('✅'));
  console.log('\n=== 7. .qc ===');
  const quote = require('../src/lib/quote');
  ok('sharp tersedia', quote.isAvailable());
  reset();
  await U.qc(makeCtx('qc', { isGroup: true, jid: 'q@g.us' }));
  ok('tanpa reply ditolak', out.join(' ').includes('reply pesan'));
  reset();
  await U.qc(makeCtx('qc', {
    isGroup: true, jid: 'q2@g.us', name: 'Budi',
    message: {
      extendedTextMessage: {
        text: 'qc',
        contextInfo: {
          participant: '628777@s.whatsapp.net',
          timestamp: '1730000000',
          quotedMessage: { conversation: 'Halo semua, mabar ML malam ini!' },
        },
      },
    },
  }));
  const img = sent.find((s) => s.msg && s.msg.image);
  ok('gambar quote dikirim', Boolean(img), JSON.stringify(sent.map((s) => Object.keys(s.msg))));
  ok('gambar > 5KB', img && img.msg.image.length > 5000);
  ok('caption ada', img && typeof img.msg.caption === 'string');
  reset();
  await U.qc(makeCtx('qc', {
    isGroup: true, jid: 'q3@g.us',
    message: {
      extendedTextMessage: {
        text: 'qc',
        contextInfo: { quotedMessage: { imageMessage: {} } },
      },
    },
  }));
  ok('reply tanpa teks ditolak', out.join(' ').includes('tidak punya teks'));
  console.log('\n=== 8. QUOTE HELPER ===');
  ok('truncate memotong', quote.truncate('a'.repeat(500)).length <= 320);
  ok('truncate pendek tetap', quote.truncate('halo') === 'halo');
  ok('truncate pakai "..."', quote.truncate('a'.repeat(500)).endsWith('...'));
  ok('escXml & jadi &amp;', quote.escXml('a & b') === 'a &amp; b');
  ok('wrapText pecah baris', quote.wrapText('satu dua tiga empat lima', 10).length > 1);
  ok('formatTime tidak crash', typeof quote.formatTime(1730000000000) === 'string');
  console.log('\n=== 9. .piket ===');
  ok('normalizeDay senin', U._normalizeDay('senin') === 'senin');
  ok('normalizeDay jumat (tanpa apostrof)', U._normalizeDay('jum') === 'jumat');
  ok('normalizeDay jumat (tanpa apostrof)', U._normalizeDay('jum') === 'jumat');
  ok('normalizeDay angka 1', U._normalizeDay('1') === 'senin');
  ok('normalizeDay 0 = minggu', U._normalizeDay('0') === 'minggu');
  ok('normalizeDay xyzy -> null', U._normalizeDay('xyzy') === null);
  reset();
  await U.piket(makeCtx('piket', { isGroup: false }));
  ok('ditolak di PM', out.join(' ').includes('grup'));
  reset();
  await U.piket(makeCtx('piket', { isGroup: true, jid: 'pk@g.us' }));
  ok('tampilkan 7 hari', U._HARI.every((h) => out.join(' ').includes(h)));
  ok('tandai HARI INI', out.join(' ').includes('HARI INI'));
  reset();
  await U.piket(makeCtx('piket senin', { isGroup: true, jid: 'pk@g.us' }));
  ok('piket per hari', out.join(' ').includes('Piket senin'));
  reset();
  await U.piket(makeCtx('piket xyzzy', { isGroup: true, jid: 'pk@g.us' }));
  ok('hari tak valid ditolak', out.join(' ').includes('tidak dikenal'));
  reset();
  await U.piket(makeCtx('piket set senin', { isGroup: true, jid: 'pk@g.us' }));
  ok('set tanpa mention ditolak', out.join(' ').includes('Mention orangnya'));
  reset();
  await U.piket(makeCtx('piket set senin @628777', {
    isGroup: true, jid: 'pk2@g.us',
    message: {
      extendedTextMessage: {
        text: 'piket set senin @628777',
        contextInfo: { mentionedJid: ['628777@s.whatsapp.net'] },
      },
    },
  }));
  ok('piket tersimpan', out.join(' ').includes('ditambahkan'), out.join(' ').slice(0, 70));
  reset();
  await U.piket(makeCtx('piket senin', { isGroup: true, jid: 'pk2@g.us' }));
  ok('piket tampil setelah set', out.join(' ').includes('@628777'), out.join(' ').slice(0, 90));
  reset();
  await U.piket(makeCtx('piket del senin @628777', {
    isGroup: true, jid: 'pk2@g.us',
    message: {
      extendedTextMessage: {
        text: 'piket del senin @628777',
        contextInfo: { mentionedJid: ['628777@s.whatsapp.net'] },
      },
    },
  }));
  ok('piket terhapus', out.join(' ').includes('dihapus'));
  console.log('\n=== 10. COMMAND TERDAFTAR ===');
  const commands = require('../src/commands');
  const want = ['sound', 's', 'listsound', 'gossip', 'gossipset',
    'mabar', 'join', 'mabarstop', 'splitbill', 'qc', 'piket'];
  for (const k of want) {
    ok(`command ${k}`, typeof commands[k] === 'function');
  }
  console.log('\n=== 11. MENU ===');
  reset();
  await commands.menu(makeCtx('menu', { name: 'T' }));
  const menu = out.join('\n');
  ok('menu punya GROUP & COMMUNITY', menu.includes('GROUP & COMMUNITY'));
  ok('menu sebut sound', menu.includes('sound'));
  ok('menu sebut gossip', menu.includes('gossip'));
  ok('menu sebut mabar', menu.includes('mabar'));
  ok('menu sebut splitbill', menu.includes('splitbill'));
  ok('menu sebut qc', menu.includes('qc'));
  ok('menu sebut piket', menu.includes('piket'));
  // Menu dipecah jadi beberapa pesan; cek tiap pesan, bukan total.
  ok('semua pesan menu < 3800', out.every((x) => x.length < 3800),
    'total ' + menu.length + ' dalam ' + out.length + ' pesan: '
    + out.map((x) => x.length).join(', '));
  ok('menu jadi > 1 pesan', out.length > 1, String(out.length));
  console.log('\n=== 12. ISOLASI DARI GAME ===');
  // Fitur utility tidak boleh menyentuh koin/poin/RPG.
  const state = require('../src/lib/state');
  const before = JSON.stringify(state.getUser('6289999999999@s.whatsapp.net'));
  reset();
  await U.mabar(makeCtx('mabar ML 4', { isGroup: true, jid: 'iso@g.us' }));
  await U.piket(makeCtx('piket', { isGroup: true, jid: 'iso@g.us' }));
  await U.splitbill(makeCtx('splitbill 1000 @111 @222', {
    isGroup: true, jid: 'iso@g.us',
  }));
  const after = JSON.stringify(state.getUser('6289999999999@s.whatsapp.net'));
  ok('koin user tidak berubah', before === after,
    'utility tidak boleh mengubah ekonomi');
  console.log('\n' + '='.repeat(60));
  console.log(`  UTILITY TEST: ${pass} lulus, ${fail} gagal`);
  console.log('='.repeat(60));
  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('\nFATAL:', err.message);
  console.error(err.stack);
  process.exit(1);
});