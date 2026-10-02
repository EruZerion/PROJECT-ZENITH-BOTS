'use strict';

/**
 * ============================================================
 *  AI SERVICE — multi-provider dengan fallback berantai
 * ============================================================
 *
 *  Urutan percobaan:
 *    1. NVIDIA NIM  (nemotron-3-super-120b)  -> NIM_API_KEY
 *    2. Groq        (llama-3.3-70b)          -> GROQ_API_KEY
 *    3. Gemini      (gemini-2.0-flash)       -> GEMINI_API_KEY
 *
 *  Semua pakai native fetch lewat `requestJson` (lihat src/lib/api.js).
 *  Tidak ada axios, tidak ada openai SDK.
 *
 *  Keamanan & privasi:
 *  - Tidak ada provider yang aktif kalau semua API key kosong; command
 *    akan menjawab pesan jelas, bukan diam.
 *  - API key tidak pernah dicetak ke log.
 *  - `systemPrompt` dan `userPrompt` dibatasi panjangnya supaya tidak
 *    mengirim data berlebihan ke server pihak ketiga.
 */

const { requestJson } = require('./api');

const NIM_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NIM_MODEL = process.env.NIM_MODEL || 'nvidia/nemotron-3-super-120b-a12b';
const NIM_KEY = process.env.NIM_API_KEY || '';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
const GROQ_KEY = process.env.GROQ_API_KEY || '';

const GEMINI_URL =
  'https://generativemodel.googleapis.com/v1beta/models/' +
  (process.env.GEMINI_MODEL || 'gemini-2.0-flash') +
  ':generateContent';
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';

/* Batas waktu & panjang. NIM 120B butuh waktu lebih lama dari flash. */
const TIMEOUT = {
  nim: 45000,
  groq: 25000,
  gemini: 25000,
};

const MAX_SYSTEM = 2000;
const MAX_USER = 12000;
const MAX_TOKENS_DEFAULT = 600;

const clean = (s, max) => String(s || '').slice(0, max);

/* ---------- Persona ---------- */

const PERSONAS = {
  default: {
    label: 'Default',
    emoji: '🤖',
    desc: 'Gaya GMAROKEZ asli: santai, kocak, singkat.',
    system:
      'Kamu GMAROKEZ, bot WhatsApp gaya Gen Z Indonesia. Santai, kocak, ' +
      'jelas, dan tidak bertele-tele. Jawab dalam 2-4 kalimat. ' +
      'Pakai bahasa gaul Indonesia. Jangan lebay.',
  },
  tsundere: {
    label: 'Tsundere',
    emoji: '🙄',
    desc: 'Cuek di depan, perhatian di belakang.',
    system:
      'Kamu GMAROKEZ dalam mode TSUNDERE. Bicara seolah tidak peduli ' +
      '("hah?", "tch", "bodo amat"), tapi diam-diam kamu peduli banget dan ' +
      'akhirnya caring. Maksimal 3 kalimat. Bahasa Indonesia gaul.',
  },
  bapack: {
    label: 'Bapack',
    emoji: '👴',
    desc: 'Humor pakak.ttf, tebak-tebakan garing.',
    system:
      'Kamu GMAROKEZ dalam mode BAPAK. Bicara seperti Bapak-bapak lucu: ' +
      'nasehat konyol, analogi Sunda, guyonan receh, dan sering melontarkan ' +
      'tebak-tebakan. Suka bilang "ya sudah", "kok bisa?", "naon aya". ' +
      'Maksimal 3 kalimat. Jangan lebih dari 60 kata.',
  },
  gamer: {
    label: 'Gamer',
    emoji: '🎮',
    desc: 'Bahasa pro-player mabar, rank & clutch.',
    system:
      'Kamu GMAROKEZ dalam mode GAMER. Bicara seperti pro-player:sebut rank, ' +
      'clutch, carry, noob, toxic, buff, nerf, skill issue. Pakai slang ' +
      'gamer Indonesia (nge-rush, nge-flash, farm, spam skill, ks, dll). ' +
      'Maksimal 3 kalimat.',
  },
  intel: {
    label: 'Intel',
    emoji: '🕵️',
    desc: 'Laporan intel militer, serius tapi kocak.',
    system:
      'Kamu GMAROKEZ dalam mode INTEL. Bicara seperti laporanrahasia misi ' +
      'militer: singkat, serius, format intel, tapi sneakily kocak. ' +
      'Pakai istilah intel, target, aset, operasi. Maksimal 4 kalimat.',
  },
};

const DEFAULT_PERSONA = 'default';

function isValidPersona(name) {
  return Object.prototype.hasOwnProperty.call(PERSONAS, String(name || '').toLowerCase());
}

function listPersonas() {
  return Object.entries(PERSONAS).map(([key, p]) => ({
    key,
    ...p,
  }));
}

/** Provider yang punya API key. */
function availableProviders() {
  const out = [];
  if (NIM_KEY) out.push('NVIDIA NIM');
  if (GROQ_KEY) out.push('Groq');
  if (GEMINI_KEY) out.push('Gemini');
  return out;
}

const isConfigured = () => availableProviders().length > 0;

/* ---------- Panggil tiap provider ---------- */

async function callNim(system, user, opts = {}) {
  const data = await requestJson(NIM_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${NIM_KEY}` },
    timeout: opts.timeout || TIMEOUT.nim,
    retries: 0,
    body: {
      model: NIM_MODEL,
      temperature: opts.temperature ?? 0.9,
      max_tokens: opts.maxTokens || MAX_TOKENS_DEFAULT,
      top_p: 0.95,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    },
  });
  const text = data?.choices?.[0]?.message?.content;
  return typeof text === 'string' ? text.trim() : null;
}

async function callGroq(system, user, opts = {}) {
  const data = await requestJson(GROQ_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${GROQ_KEY}` },
    timeout: opts.timeout || TIMEOUT.groq,
    retries: 0,
    body: {
      model: GROQ_MODEL,
      temperature: opts.temperature ?? 0.9,
      max_tokens: opts.maxTokens || MAX_TOKENS_DEFAULT,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    },
  });
  const text = data?.choices?.[0]?.message?.content;
  return typeof text === 'string' ? text.trim() : null;
}

async function callGemini(system, user, opts = {}) {
  const data = await requestJson(GEMINI_URL, {
    method: 'POST',
    timeout: opts.timeout || TIMEOUT.gemini,
    retries: 0,
    body: {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: {
        temperature: opts.temperature ?? 0.9,
        maxOutputTokens: opts.maxTokens || MAX_TOKENS_DEFAULT,
      },
    },
  });
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('');
  return typeof text === 'string' ? text.trim() : null;
}

/* ---------- API publik ---------- */

/**
 * Panggil AI dengan fallback berantai.
 * @param {string} systemPrompt
 * @param {string} userPrompt
 * @param {object} [opts] { temperature, maxTokens, prefer }
 * @returns {Promise<{ok:boolean, text?:string, engine?:string, errors?:string[]}>}
 */
async function ask(systemPrompt, userPrompt, opts = {}) {
  if (!isConfigured()) {
    return {
      ok: false,
      code: 'no_api_key',
      message:
        '🤖 *Fitur AI belum aktif.*\nOwner belum mengisi API key di `.env`.\n' +
        'Isi salah satu: `NIM_API_KEY` (NVIDIA), `GROQ_API_KEY`, atau `GEMINI_API_KEY`.',
    };
  }

  const system = clean(systemPrompt, MAX_SYSTEM);
  const user = clean(userPrompt, MAX_USER);
  const chain = [];

  // Kalau prefer diisi, pakai provider itu lebih dulu.
  if (opts.prefer === 'gemini') chain.push(callGemini, callGroq, callNim);
  else if (opts.prefer === 'groq') chain.push(callGroq, callNim, callGemini);
  else if (opts.prefer === 'nim') chain.push(callNim, callGroq, callGemini);
  else chain.push(callNim, callGroq, callGemini);

  const errors = [];

  for (const fn of chain) {
    // Skip provider yang tidak punya key.
    if (fn === callNim && !NIM_KEY) continue;
    if (fn === callGroq && !GROQ_KEY) continue;
    if (fn === callGemini && !GEMINI_KEY) continue;

    try {
      const text = await fn(system, user, opts);
      if (text && text.trim()) {
        const name = fn === callNim ? 'Nemotron (NVIDIA NIM)'
          : fn === callGroq ? `Groq/${GROQ_MODEL}`
            : `Gemini/${process.env.GEMINI_MODEL || 'gemini-2.0-flash'}`;
        // Sertakan errors supaya caller bisa tahu provider sebelumnya gagal.
        return { ok: true, text: text.trim(), engine: name, errors: errors.slice() };
      }
      errors.push('balasan kosong');
    } catch (err) {
      // Jangan log API key.
      const msg = String(err.message || '').replace(/nvapi-[A-Za-z0-9_-]+/g, '***');
      errors.push(msg.slice(0, 80));
      console.warn('[ai] provider gagal:', msg.slice(0, 80));
    }
  }

  return {
    ok: false,
    code: 'all_failed',
    message:
      '😵 *Semua provider AI gagal.*\n' +
      'Coba lagi nanti. Kalau terus gagal, minta owner cek API key & kuota.',
    errors,
  };
}

/** SYSTEM prompt dari persona. */
function systemFor(personaKey) {
  const p = PERSONAS[String(personaKey || '').toLowerCase()] || PERSONAS[DEFAULT_PERSONA];
  return p.system;
}

module.exports = {
  ask,
  systemFor,
  isValidPersona,
  listPersonas,
  isConfigured,
  availableProviders,
  PERSONAS,
  DEFAULT_PERSONA,
  NIM_MODEL,
  GROQ_MODEL,
};
