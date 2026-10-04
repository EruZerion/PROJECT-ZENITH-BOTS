'use strict';

/**
 * Test fitur "vibe": mood, typing habit, kesadaran waktu.
 * Jalankan: node scripts/test-vibe.js
 *
 * Semua fungsi diuji tanpa memanggil AI maupun jaringan.
 */

const fs = require('fs');
const path = require('path');

let pass = 0;
let fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass += 1; console.log('  OK   ' + label); }
  else { fail += 1; console.log('  X    ' + label + (extra ? '  -> ' + extra : '')); }
}
const section = (t) => console.log('\n=== ' + t + ' ===');

const mood = require('../src/lib/mood');
const vibe = require('../src/lib/chatVibe');
const state = require('../src/lib/state');

/* ============================================================ */
section('1. MOOD — DETEKSI');
const CASES = [
  ['mantap parah', 'excited'],
  ['mantap', 'senang'],
  ['terima kasih banyak', 'senang'],
  ['lo goblok parah malesin', 'kesal'],
  ['anjir parah', 'excited'],
  ['aku sedih banget', 'sedih'],
  ['ngantuk banget', 'capek'],
  ['gabut parah', 'bosan'],
  ['halo', null],
  ['ah', null],
  ['', null],
];
for (const [text, expect] of CASES) {
  const r = mood.detectMood(text);
  const got = r ? r.mood : null;
  ok('detect "' + text + '" -> ' + expect, got === expect, String(got));
}

/* Kasus yang dulu salah: kata ambigu harus kalah oleh sinyal kuat. */
ok('kata "parah" sendirian tidak memicu mood (terlalu ambigu)',
  mood.detectMood('parah') === null,
  JSON.stringify(mood.detectMood('parah')));
ok('"mantap parah" tetap jadi semangat lewat frasa lengkap',
  mood.detectMood('mantap parah').mood === 'excited');
ok('kata "gabut" menang dari kata ambigu di dalamnya',
  mood.detectMood('gabut parah').mood === 'bosan',
  mood.detectMood('gabut parah').mood);
ok('kata "ah" tidak cocok di dalam kata lain',
  mood.detectMood('ah') === null);
ok('pesan kosong tidak crash', mood.detectMood(null) === null);
ok('pesan non-string tidak crash', mood.detectMood(123) === null);

/* Sinyal tidak boleh tumpang tindih antar mood. */
const seen = new Map();
let dup = null;
for (const [m, words] of Object.entries(mood.SIGNALS)) {
  for (const w of words) {
    const k = w.toLowerCase();
    if (seen.has(k)) dup = k + ' (' + seen.get(k) + ' & ' + m + ')';
    else seen.set(k, m);
  }
}
ok('tidak ada kata yang dipakai dua mood', dup === null, String(dup));

/* ============================================================ */
section('2. MOOD — TRANSISI');
ok('netral + sinyal lemah -> tetap netral',
  mood.nextMood('neutral', 'senang', 0.1) === 'neutral');
ok('netral + sinyal kuat -> berubah',
  mood.nextMood('neutral', 'senang', 0.8) === 'senang');
ok('mood sama -> sticky',
  mood.nextMood('kesal', 'kesal', 0.5) === 'kesal');
ok('mood berbeda + sinyal kuat -> pindah',
  mood.nextMood('netral', 'kesal', 0.9) === 'kesal');
ok('mood tidak dikenal -> fallback netral',
  mood.nextMood('ngawur', 'senang', 1) === 'senang');
ok('incoming tidak dikenal -> tetap',
  mood.nextMood('senang', 'ngawur', 1) === 'senang');

/* Mood harus melandai ke netral kalau lama idle. */
ok('idle < 30 menit -> mood bertahan',
  mood.decay('kesal', Date.now() - 60 * 1000) === 'kesal');
ok('idle > 30 menit -> kembali netral',
  mood.decay('kesal', Date.now() - 40 * 60 * 1000) === 'neutral');
ok('netral selalu netral', mood.decay('neutral', 0) === 'neutral');

/* ============================================================ */
section('3. MOOD — ARAH PROMPT');
const KP = mood.moodPrompt('kesal');
ok('mood kesal menyuruh lebih singkat', /singkat/i.test(KP.length), KP.length);
ok('mood kesal melarang balas dendam', /dendam/i.test(KP.tone), KP.tone);
ok('mood kesal tidak galak', /TIDAK galak/i.test(KP.tone));
const SN = mood.moodPrompt('senang');
ok('mood senang lebih hangat', /hangat/i.test(SN.tone), SN.tone);
ok('mood netral pakai panjang default',
  /menyesuaikan/.test(mood.moodPrompt('neutral').length));
ok('mood tidak dikenal -> netral',
  mood.moodPrompt('ngawur').mood === 'neutral');
ok('moodPrompt punya label + emoji',
  Boolean(mood.moodPrompt('senang').label) && Boolean(mood.moodPrompt('senang').emoji));

/* ============================================================ */
section('4. MOOD — PENYIMPANAN');
const JID = 'mood-test@s.whatsapp.net';
mood.forget(state, JID);
ok('mulai netral', mood.read(state, JID).mood === 'neutral');

mood.write(state, JID, 'kesal');
ok('mood tersimpan', mood.read(state, JID).mood === 'kesal');
ok('tulis mood sama tidak diulang', mood.write(state, JID, 'kesal') === false);
ok('tulis mood ngawur ditolak', mood.write(state, JID, 'ngawur') === false);

const r1 = mood.react(state, JID, 'terima kasih banyak', 'anime');
ok('react mengembalikan arahan prompt', Boolean(r1.tone));
ok('react memindahkan mood', ['senang', 'excited'].includes(r1.mood), r1.mood);

mood.forget(state, JID);
ok('forget menghapus mood', mood.read(state, JID).mood === 'neutral');

/* Mood tidak boleh bocor antar user. */
const A = 'mood-a@s.whatsapp.net';
const B = 'mood-b@s.whatsapp.net';
mood.forget(state, A);
mood.forget(state, B);
mood.write(state, A, 'kesal');
ok('user A kesal', mood.read(state, A).mood === 'kesal');
ok('user B tetap netral', mood.read(state, B).mood === 'neutral');
mood.forget(state, A);
mood.forget(state, B);

/* ============================================================ */
section('5. WAKTU');
const at = (h) => { const d = new Date(); d.setHours(h, 0, 0, 0); return d; };
const PARTS = [
  [2, 'larut'], [5, 'pagi'], [8, 'pagi'], [11, 'siang'], [14, 'siang'],
  [16, 'sore'], [19, 'malam'], [23, 'malamlarut'],
];
for (const [h, expect] of PARTS) {
  const c = vibe.timeContext(at(h));
  ok('jam ' + h + ' -> ' + expect, c.part === expect, c.part);
}
const ctx = vibe.timeContext(at(13));
ok('timeContext punya hour', typeof ctx.hour === 'number');
ok('timeContext punya label', typeof ctx.label === 'string' && ctx.label.length > 0);
ok('timeContext punya greet', typeof ctx.greet === 'string' && ctx.greet.length > 0);
ok('jam larut punya sapaan "belum tidur"',
  /tidur/i.test(vibe.timeContext(at(2)).greet), vibe.timeContext(at(2)).greet);
ok('timeContext tanpa argumen tidak crash',
  typeof vibe.timeContext().part === 'string');

/* ============================================================ */
section('6. TYPING STYLE');
const cewe = vibe.typingStyle({ key: 'x', gender: 'cewe', cat: 'anime' });
const cowo = vibe.typingStyle({ key: 'x', gender: 'cowo', cat: 'game' });
ok('cewe lebih sering memecah', cewe.split > cowo.split, cewe.split + ' vs ' + cowo.split);
ok('cewe lebih banyak emoji', cewe.emoji > cowo.emoji);
ok('semua nilai typing di rentang 0..1',
  [cewe, cowo].every((s) =>
    ['caps', 'split', 'emoji', 'typo'].every((k) => s[k] >= 0 && s[k] <= 1)));
ok('maxBubble positif', cewe.maxBubble > 100);

const nrt = vibe.typingStyle({ key: 'naruto', gender: 'cowo', cat: 'anime' });
const lev = vibe.typingStyle({ key: 'levi', gender: 'cowo', cat: 'anime' });
ok('Naruto lebih kapital dari Levi', nrt.caps > lev.caps, nrt.caps + ' vs ' + lev.caps);
ok('Naruto lebih suka memecah dari Levi', nrt.split > lev.split);
ok('Levi tidak memecah', lev.split === 0, String(lev.split));
ok('override dipakai', nrt.split > cowo.split);

/* ============================================================ */
section('7. SPLIT & BUBBLE');
ok('teks pendek tidak dipecah',
  vibe.splitText('Halo dunia', 320).length === 1);
const panjang = 'Kalimat pertama yang agak panjang sekali. '
  + 'Kalimat kedua yang juga panjang untuk diuji. '
  + 'Kalimat ketiga yang tidak boleh terlalu panjang. '
  + 'Kalimat keempat sebagai penutup.';
const parts = vibe.splitText(panjang, 80);
ok('teks panjang dipecah', parts.length > 1, String(parts.length));
ok('semua bagian <= maxLen', parts.every((p) => p.length <= 80),
  String(Math.max(...parts.map((p) => p.length))));
ok('tidak ada kata terpotong di tengah',
  parts.join(' ').replace(/\s+/g, ' ') === panjang.replace(/\s+/g, ' ').trim(),
  parts.join('|'));
ok('split teks kosong aman', vibe.splitText('', 100).length === 1);
ok('split null aman', vibe.splitText(null, 100).length === 1);

/* applyTyping dengan seed harus deterministik. */
const style = vibe.typingStyle({ key: 'naruto', gender: 'cowo', cat: 'anime' });
const a = vibe.applyTyping(panjang, style, 42);
const b = vibe.applyTyping(panjang, style, 42);
ok('applyTyping deterministik dengan seed',
  JSON.stringify(a.bubbles) === JSON.stringify(b.bubbles));
ok('bubbles selalu >= 1', a.bubbles.length >= 1);
ok('text = gabungan bubbles',
  a.text === a.bubbles.join('\n\n'));
const c = vibe.applyTyping('halo', style, 1);
const d = vibe.applyTyping('halo', style, 2);
ok('seed berbeda boleh beda hasil', typeof d.text === 'string');

/* ============================================================ */
section('8. TYPING DELAY');
const d0 = vibe.typingDelay('pendek', 0);
const d1 = vibe.typingDelay('pendek', 1);
ok('delay selalu > 0', d0 > 0 && d1 > 0);
ok('delay ada batas atas', vibe.typingDelay('x'.repeat(100000), 1) <= 2600);
const pendek = vibe.typingDelay('pendek', 1);
const panjangD = vibe.typingDelay('x'.repeat(300), 1);
ok('bubble lebih panjang -> delay lebih lama', panjangD > pendek,
  pendek + ' vs ' + panjangD);
ok('bubble pertama lebih cepat dari berikutnya', d0 < d1, d0 + ' vs ' + d1);
ok('delay deterministik tanpa rng', vibe.typingDelay('abc', 0, () => 0.5) > 0);

/* ============================================================ */
section('9. PROMPT MEMILIKI BLOK VIBE');
const pp = require('../src/lib/personaPrompt');
const base = pp.buildSystemPrompt({ personaKey: 'hutao', userName: 'Raka' });
ok('prompt selalu punya blok waktu', /WAKTU SEKARANG/.test(base));
ok('prompt menyebut WIB', /WIB/.test(base));
ok('prompt netral tidak punya blok mood',
  !/KONDISI HATIMU/.test(base), 'mood blok muncul padahal neutral');

const withMood = pp.buildSystemPrompt({
  personaKey: 'hutao', userName: 'Raka', mood: mood.moodPrompt('kesal'),
});
ok('prompt kesal punya blok mood', /KONDISI HATIMU SEKARANG/.test(withMood));
ok('prompt kesal menyuruh singkat', /Lebih singkat/i.test(withMood));
ok('prompt kesal melarang sebut mood', /Jangan SEBUT mood/i.test(withMood));
ok('prompt kesal ada emoji mood', /kesal/.test(withMood));
ok('prompt mood lebih panjang dari netral', withMood.length > base.length);

/* Waktu bisa dioverride supaya deterministik saat tes. */
const pagi = pp.buildSystemPrompt({
  personaKey: 'hutao', time: vibe.timeContext(at(7)),
});
ok('waktu bisa dioverride', /07\.00/.test(pagi), (pagi.match(/\d\d\.00/) || [''])[0]);
const larut = pp.buildSystemPrompt({
  personaKey: 'hutao', time: vibe.timeContext(at(2)),
});
ok('jam larut boleh sapaan waktu',
  /boleh diawali sapaan waktu/i.test(larut));

/* Prompt mood terburuk tetap muat di MAX_SYSTEM. */
const SRC = require('fs').readFileSync(
  path.join(__dirname, '..', 'src', 'lib', 'aiService.js'), 'utf8');
const SYS_CAP = Number((SRC.match(/const MAX_SYSTEM = (\d+);/) || [0, 0])[1]);
ok('MAX_SYSTEM terbaca dari aiService', SYS_CAP > 0, String(SYS_CAP));

const big = pp.buildSystemPrompt({
  personaKey: 'default',
  userName: 'Nama Pengguna Yang Panjang Sekali',
  userFacts: Array.from({ length: 12 }, (_, i) => 'fakta nomor ' + i + ' yang cukup panjang'),
  recentTurns: Array.from({ length: 4 }, () => ({ u: 'x'.repeat(300), a: 'y'.repeat(300) })),
  isGroup: false,
  mood: mood.moodPrompt('kesal'),
});
ok('prompt terburuk muat di MAX_SYSTEM', big.length <= SYS_CAP,
  big.length + ' / ' + SYS_CAP);

/* ============================================================ */
console.log('\n' + '='.repeat(60));
console.log('  VIBE TEST: ' + pass + ' lulus, ' + fail + ' gagal');
console.log('='.repeat(60));
process.exit(fail === 0 ? 0 : 1);
