/**
 * Pola drift. SEMUA hanya berlaku di dalam literal string ('...' atau
 * "..."), bukan di seluruh baris — kalau tidak, kode biasa seperti
 * run('game', P1) akan dianggap rusak.
 */
const DRIFT = [
  // Kurung/kutip nyasar di dalam teks.
  { re: /(['"])[^'"]*\(\s*["']/g, name: 'kurung+kutip nyasar' },
  { re: /(['"])[^'"]*\)\s*["']/g, name: 'kutip Setelah kurung' },
  // Pagar (#) di dalam string biasa —_weUse_ untuk warna ANSI
  // memang disengaja, jadi hanya yang bukan '#fff'/'#0'/'rgb'.
  { re: /(['"])[^'"]*[^#\w]#[0-9a-z]{4,}[^'"]*\1/g, name: 'pagar nyasar' },
  // Underscore ganda tanpa spasi (miring yang gagal).
  { re: /(['"])[^'"]*__[^_'\n]+__[^'"]*\1/g, name: 'underscore ganda' },
  // Sisa penanda markdown yang gagal dilepas.
  { re: /(['"])\s*[-*+]\s*\*\*/g, name: 'bullet markdown nyasar' },
];

'use strict';

/**
 * Cek file sumber untuk teks yang rusak.
 * Jalankan: node scripts/check-text.js [file ...]
 *
 * Menangkap dua kelas kesalahan yang sering lolos review:
 *
 *  1. KARAKTER ASING — CJK, kana, hangul, fullwidth, sungg, atau
 *     arab yang nyasar ke dalam kalimat Indonesia. Ini yang bikin
 *     prompt persona terbaca aneh oleh model.
 *
 *  2. STRING RUSAK — literal string yang kutipnya tidak seimbang
 *     atau contains token aneh hasil penulisan yang terpotong.
 *     Ini kelas yang paling berbahaya karena membuat `node --check`
 *     gagal ATAU (lebih buruk) lolos tapi menghasilkan teks aneh.
 *
 * Semua file di src/ dan scripts/ dicek kalau tidak ada argumen.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

const CJK = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/;
const CYR_ARAB = /[\u0400-\u04FF\u0600-\u06FF]/;

/* Karakter yang memang dipakai: box-art menu dan test data
 * bahasa Jepang. Tidak dianggap rusak. */
/*
 * ALLOWED diperluas untuk glyph kaomoji. Persona cewe memakai
 * kaomoji tradisional (❁´◡❁ / (*/ω＼*) / (；′⌒)), dan bentuk
 * itu memang memakai tanda fullwidth. Tanpa pengecualian ini
 * guard akan salah menandai data persona sebagai karakter asing.
 */
const ALLOWED = /[\u2500-\u257F\u3014\u3015\uFF08\uFF09
\u30A0-\u30FF\u4E00-\u9FFF\u30FC
\uFF01-\uFF60\uFF5E\uFF3D\uFF3F\uFF5B\uFF5D
\u2010-\u2027\u25A0-\u25FF\u2600-\u26FF\u2B00-\u2BFF
\u3000-\u303F\uFF61-\uFF9F]/;

/* Token sisa penulisan yang tidak mungkin muncul di kode ini. */
const JUNK = [
  /#['"]/,          // pagar menempel kutip
  /\(\s*\(\s*\)/,   // kurung kosong
  /\u2018\u2019/,  // kutip_guard ""
  /\u201C\u201D/,
  /[a-z][\u4E00-\u9FFF]/,
  /[\u4E00-\u9FFF][a-z]/,
];

/** Cek satu baris string literal: kutip berpasangan & bersih. */
function stringIssues(line) {
  // Ambil isi setiap literal sederhana.
  const re = /(['"])((?:\\.|(?!\1)[^\\])*)\1/g;
  let m;
  const found = [];
  while ((m = re.exec(line)) !== null) found.push(m[2]);
  // Hitung kutip akhir yang tidak tertutup: kurung kurung() patterns.
  const single = (line.match(/'/g) || []).length;
  const dbl = (line.match(/"/g) || []).length;
  // Kutip di dalam komentar/ escaped diabaikan kalau jumlahnya genap.
  if (single % 2 === 1 && !/['"].*\\['"]/.test(line)) found.push('kutip tunggal ganjil');
  if (dbl % 2 === 1 && !/".*\\"/.test(line)) found.push('kutip ganda ganjil');
  for (const s of found) {
    for (const j of JUNK) {
      if (j.test(s)) return j.source;
    }
  }
  return null;
}

function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(js|md|json)$/.test(name) && !name.endsWith('.min.js')) out.push(full);
  }
  return out;
}

const args = process.argv.slice(2);
const files = args.length
  ? args
  : [path.join(ROOT, 'src'), path.join(ROOT, 'scripts')].flatMap((d) =>
    fs.existsSync(d) ? walk(d, []) : []);

let bad = 0;
for (const f of files) {
  if (!fs.existsSync(f)) { console.log('  ! tidak ada: ' + f); continue; }
  const rel = path.relative(ROOT, f);
  fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
    const clean = l.replace(new RegExp(ALLOWED.source, 'g'), '');
    if (CJK.test(clean)) {
      console.log('  X ' + rel + ':' + (i + 1) + '  karakter asing ' + JSON.stringify(clean.match(CJK)[0]));
      console.log('      ' + l.trim().slice(0, 100));
      bad += 1;
      return;
    }
    if (CYR_ARAB.test(l)) {
      console.log('  X ' + rel + ':' + (i + 1) + '  karakter asing (sungg/arab)');
      bad += 1;
      return;
    }
    const issue = stringIssues(l);
    if (issue) {
      console.log('  X ' + rel + ':' + (i + 1) + '  string rusak: ' + issue);
      console.log('      ' + l.trim().slice(0, 100));
      bad += 1;
    }
  });
}

console.log(
  bad
    ? '\n  ' + bad + ' baris perlu diperbaiki.'
    : '\n  TEKS BERSIH — ' + files.length + ' file diperiksa.'
);
process.exit(bad ? 1 : 0);  for (const d of DRIFT) {
    if (/['"]/.test(l) && d.re.test(l)) {
      console.log('  X ' + rel + ':' + i + '  ' + d.name);
      console.log('      ' + l.trim().slice(0, 100));
      bad += 1;
      break;
    }
  }

