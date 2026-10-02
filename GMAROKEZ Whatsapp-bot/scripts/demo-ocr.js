'use strict';

// Demo: .ocr beneran baca teks Indonesia dari gambar, dan cek RAM lifecycle.
const O = require('../src/lib/ocr');
const sharp = require('sharp');

const mem = (l) => {
  const m = process.memoryUsage();
  console.log('  ' + l.padEnd(26) + 'rss=' + Math.round(m.rss / 1048576) + 'MB');
};

(async () => {
  console.log('=== SEBELUM (worker belum dibuat) ===');
  console.log('  status:', JSON.stringify(O.status()));
  mem('baseline');

  // Bikin gambar struk bahasa Indonesia.
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="420">' +
      '<rect width="800" height="420" fill="white"/>' +
      '<text x="30" y="70" font-family="Arial" font-size="38" fill="black">NOTA PEMBELIAN</text>' +
      '<text x="30" y="140" font-family="Arial" font-size="30" fill="black">Kopi Susu   Rp 28.000</text>' +
      '<text x="30" y="200" font-family="Arial" font-size="30" fill="black">Roti Bakar  Rp 15.500</text>' +
      '<text x="30" y="260" font-family="Arial" font-size="30" fill="black">Total      Rp 43.500</text>' +
      '<text x="30" y="340" font-family="Arial" font-size="28" fill="black">Terima kasih sudah mencoba</text>' +
      '</svg>'
  );
  const img = await sharp(svg).png().toBuffer();
  console.log('\n  gambar uji: ' + img.length + ' bytes');

  console.log('\n=== OCR #1 (membuat worker) ===');
  const t1 = Date.now();
  const r1 = await O.recognize(img);
  console.log('  waktu   : ' + ((Date.now() - t1) / 1000).toFixed(2) + 's');
  console.log('  status  : ' + JSON.stringify(O.status()));
  console.log('  keyakinan: ' + Math.round(r1.confidence) + '%');
  console.log('  teks    :\n---\n' + r1.text + '\n---');
  mem('setelah OCR #1');

  console.log('\n=== OCR #2 & #3 (pakai worker yang sama) ===');
  for (const n of [2, 3]) {
    const t = Date.now();
    const r = await O.recognize(img);
    console.log('  #' + n + ': ' + ((Date.now() - t) / 1000).toFixed(2) + 's keyakinan=' + Math.round(r.confidence));
  }
  mem('setelah OCR #3');
  console.log('  worker masih aktif? ' + O.status().workerActive);

  console.log('\n=== 5 OCR paralel (uji antrean) ===');
  const t0 = Date.now();
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => O.recognize(img)));
  console.log('  5x paralel: ' + ((Date.now() - t0) / 1000).toFixed(2) + 's');
  console.log('  semua ok? ' + results.every((r) => r.ok));
  console.log('  keyakinan: ' + results.map((r) => Math.round(r.confidence)).join(', '));

  console.log('\n=== SHUTDOWN (lepas RAM) ===');
  await O.shutdown();
  console.log('  status: ' + JSON.stringify(O.status()));
  mem('setelah shutdown');

  console.log('\n=== SETELAH SHUTDOWN, OCR LAGI (worker dibuat ulang) ===');
  const t2 = Date.now();
  const r4 = await O.recognize(img);
  console.log('  waktu: ' + ((Date.now() - t2) / 1000).toFixed(2) + 's | teks ok? ' + (r4.text.length > 10));
  await O.shutdown();
  mem('akhir');
})();