'use strict';

/**
 * ============================================================
 *  GENERATOR WAV — buat file suara pendek tanpa dependency
 * ============================================================
 *
 *  Kenapa perlu?
 *  ------------
 *  Command `.sound` butuh file audio. Menunduh file meme dari
 *  internet itu:
 *    - fragile (link bisa mati),
 *    - belum tentu sah secara hak cipta,
 *    - butuh koneksi saat bot start.
 *
 *  Jadi bot membawa GENERATOR WAV sendiri. Ini menghasilkan nada pendek
 *  yang kompleks dari nol, murni Node (tidak perlu ffmpeg / canvas / sharp),
 *  dan hasilnya langsung bisa dikirim sebagai Voice Note.
 *
 *  Format WAV: PCM 16-bit mono, 22.05 kHz — format yang diterima WhatsApp.
 */

const fs = require('fs');
const path = require('path');

const SAMPLE_RATE = 22050;
const CHANNELS = 1;
const BITS = 16;

/**
 * Tulis header WAV RIFF.
 */
function wavHeader(dataLength) {
  const header = Buffer.alloc(44);
  const byteRate = (SAMPLE_RATE * CHANNELS * BITS) / 8;
  const blockAlign = (CHANNELS * BITS) / 8;

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataLength, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);          // ukuran blok fmt
  header.writeUInt16LE(1, 20);           // PCM
  header.writeUInt16LE(CHANNELS, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(BITS, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataLength, 40);
  return header;
}

/** Ubah detik ke jumlah sample. */
const secondsToSamples = (sec) => Math.floor(sec * SAMPLE_RATE);

/**
 * Render nada WAV dari fungsi generator sample.
 * @param {number} durationSec
 * @param {(t:number)=>number} fn  t dalam detik (0..durationSec) -> amplitudo -1..1
 * @returns {Buffer}
 */
function renderWav(durationSec, fn) {
  const n = secondsToSamples(durationSec);
  const data = Buffer.alloc(n * 2);

  for (let i = 0; i < n; i += 1) {
    const t = i / SAMPLE_RATE;
    let amp = fn(t);
    // Batasi agar tidak clipping.
    if (amp > 1) amp = 1;
    if (amp < -1) amp = -1;
    data.writeInt16LE(Math.round(amp * 32767), i * 2);
  }

  return Buffer.concat([wavHeader(data.length), data]);
}

/** Amplitude envelope: attack-decay supaya tidak ada "pop" di awal/akhir. */
function envelope(t, duration, attack = 0.01, release = 0.08) {
  if (t < attack) return t / attack;
  const tailStart = duration - release;
  if (t > tailStart) return Math.max(0, (duration - t) / release);
  return 1;
}

/** Sine. */
const sine = (freq, t) => Math.sin(2 * Math.PI * freq * t);

/** Square wave (lebih "8-bit"). */
const square = (freq, t) => (Math.sin(2 * Math.PI * freq * t) >= 0 ? 0.5 : -0.5);

/** Noise deterministik (LCG), supaya hasilnya sama tiap run. */
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

/**
 * Katalog nada bawaan.
 * Setiap entri: { key, label, emoji, build(): Buffer }
 */
const PRESETS = {
  dangdut: {
    label: 'Dangdut',
    emoji: '\uD83C\uDFB5',
    duration: 1.4,
    build() {
      const notes = [220, 247, 262, 220, 196, 220, 247, 262];
      const step = 0.16;
      return renderWav(notes.length * step, (t) => {
        const idx = Math.min(notes.length - 1, Math.floor(t / step));
        const local = t - idx * step;
        const f = notes[idx];
        return sine(f, local) * 0.5 * envelope(t, notes.length * step, 0.01, 0.1);
      });
    },
  },
  gong: {
    label: 'Gong',
    emoji: '\uD83D\uDD1E',
    duration: 2.2,
    build() {
      const noise = lcg(42);
      const n = secondsToSamples(2.2);
      return renderWav(2.2, (t) => {
        const damp = Math.exp(-t * 1.6);
        const partial =
          sine(180, t) * 0.5 + sine(320, t) * 0.25 + sine(540, t) * 0.15;
        return (partial + noise() * 0.12 * Math.exp(-t * 9)) * damp;
      });
    },
  },
  nope: {
    label: 'Nope',
    emoji: '\uD83D\uDEAB',
    duration: 0.6,
    build() {
      return renderWav(0.6, (t) => {
        const step = Math.floor(t / 0.15);
        const freq = [440, 380, 320, 260][step % 4];
        return square(freq, t) * 0.35 * envelope(t, 0.6, 0.005, 0.06);
      });
    },
  },
  win: {
    label: 'Win',
    emoji: '\uD83C\uDF89',
    duration: 1.0,
    build() {
      const notes = [523, 659, 784, 1047];
      const step = 0.22;
      return renderWav(notes.length * step, (t) => {
        const idx = Math.min(notes.length - 1, Math.floor(t / step));
        const local = t - idx * step;
        return sine(notes[idx], local) * 0.4 *
          envelope(t, notes.length * step, 0.01, 0.12);
      });
    },
  },
  lose: {
    label: 'Lose',
    emoji: '\uD83D\uDE14',
    duration: 1.0,
    build() {
      const notes = [523, 466, 415, 392];
      const step = 0.22;
      return renderWav(notes.length * step, (t) => {
        const idx = Math.min(notes.length - 1, Math.floor(t / step));
        const local = t - idx * step;
        return square(notes[idx], local) * 0.3 *
          envelope(t, notes.length * step, 0.01, 0.12);
      });
    },
  },
  alarm: {
    label: 'Alarm',
    emoji: '\u23F0',
    duration: 2.0,
    build() {
      return renderWav(2.0, (t) => {
        const on = Math.floor(t / 0.25) % 2 === 0;
        if (!on) return 0;
        return square(880, t) * 0.32 * envelope(t, 2.0, 0.005, 0.05);
      });
    },
  },
  laugh: {
    label: 'Laugh',
    emoji: '\uD83D\uDE02',
    duration: 1.2,
    build() {
      const noise = lcg(7);
      return renderWav(1.2, (t) => {
        const pulse = Math.abs(Math.sin(Math.PI * t * 7));
        return noise() * 0.28 * pulse * Math.exp(-t * 0.8);
      });
    },
  },
  knock: {
    label: 'Knock',
    emoji: '\uD83D\uDD53',
    duration: 1.0,
    build() {
      const noise = lcg(99);
      const knockTimes = [0, 0.28, 0.56];
      return renderWav(1.0, (t) => {
        for (const start of knockTimes) {
          if (t >= start && t < start + 0.12) {
            const local = t - start;
            return noise() * 0.4 * Math.exp(-local * 26);
          }
        }
        return 0;
      });
    },
  },
};

/**
 * Tulis semua preset ke folder target + buat manifest list.json.
 * @param {string} dir  folder tujuan (default assets/sound)
 * @returns {{written:string[], manifest:object}}
 */
function buildAll(dir) {
  fs.mkdirSync(dir, { recursive: true });

  const written = [];
  const sounds = [];

  for (const [key, preset] of Object.entries(PRESETS)) {
    const buf = preset.build();
    const file = path.join(dir, `${key}.wav`);
    fs.writeFileSync(file, buf);
    written.push(file);
    sounds.push({
      key,
      label: preset.label,
      emoji: preset.emoji,
      file: `${key}.wav`,
      bytes: buf.length,
      durationSec: preset.duration,
      builtin: true,
    });
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    count: sounds.length,
    sounds,
  };
  fs.writeFileSync(
    path.join(dir, 'list.json'),
    JSON.stringify(manifest, null, 2) + '\n',
    'utf8'
  );

  return { written, manifest };
}

module.exports = {
  buildAll,
  renderWav,
  wavHeader,
  PRESETS,
  SAMPLE_RATE,
};
