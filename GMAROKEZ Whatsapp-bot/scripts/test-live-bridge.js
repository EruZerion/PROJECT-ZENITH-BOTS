'use strict';

/**
 * Uji end-to-end bridge lewat tunnel publik (ngrok / cloudflared).
 * Jalankan: node scripts/test-live-bridge.js
 *
 * Membaca .env seperti index.js, lalu memanggil API sungguhan.
 */

const fs = require('fs');
const path = require('path');

// --- muat .env (meniru index.js) ---
try {
  const raw = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)?\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = (m[2] || '').replace(/^["']|["']$/g, '');
    }
  }
} catch (e) {
  console.log('Gagal baca .env:', e.message);
}

const { bridgeExecute, bridgeUrl, isConfigured } = require('../src/lib/discordBridge');

(async () => {
  console.log('\n=== LIVE BRIDGE TEST (lewat tunnel publik) ===\n');
  console.log('URL     :', bridgeUrl() || '(kosong)');
  console.log('Configured:', isConfigured());
  if (!isConfigured()) {
    console.log('\nX  Bridge belum dikonfigurasi. Isi .env dulu.');
    process.exit(1);
  }

  const commands = ['profile', 'bank', 'inventory'];
  let pass = 0;
  let fail = 0;

  for (const cmd of commands) {
    process.stdout.write(`\n--- ${cmd} ---\n`);
    const r = await bridgeExecute(cmd, '6281234567890', []);
    if (r.ok) {
      pass += 1;
      console.log(`OK  ${cmd} (${r.chunks.length} chunk)`);
      const preview = r.chunks[0].split('\n').slice(0, 6).join('\n');
      console.log(preview);
    } else {
      fail += 1;
      console.log(`X   ${cmd} -> code=${r.code}`);
      console.log(`    ${r.message.split('\n')[0]}`);
      // Deteksi kasus khusus ERR_NGROK_6024 (butuh header skip warning).
      if (/visit|ngrok\.com|ERR_NGROK/i.test(r.message)) {
        console.log('    -> kemungkinan ERR_NGROK_6024: pastikan header');
        console.log('       ngrok-skip-browser-warning terkirim.');
      }
    }
  }

  console.log('\n--- command terlarang (harus ditolak) ---');
  const blocked = await bridgeExecute('hunt', '6281234567890', []);
  if (!blocked.ok) {
    pass += 1;
    console.log(`OK  hunt ditolak (code=${blocked.code})`);
  } else {
    fail += 1;
    console.log('X   hunt seharusnya ditolak tapi berhasil');
  }

  console.log('\n' + '='.repeat(56));
  console.log(`  LIVE TEST: ${pass} lulus, ${fail} gagal`);
  console.log('='.repeat(56));
  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});