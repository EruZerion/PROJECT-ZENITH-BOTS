'use strict';

const d = require('../src/lib/bridgeDiag');

const HTML_NGROK = '<!DOCTYPE html><html lang="en"><head><title>ngrok</title></head></html>';
const HTML_CF = '<!DOCTYPE html><html><head>cloudflare error</head></html>';

const cases = [
  ['404 + HTML ngrok', { status: 404, data: null, bodyText: HTML_NGROK }],
  ['404 kosong', { status: 404, data: null, bodyText: '' }],
  ['502 server mati', { status: 502, data: null, bodyText: '' }],
  ['503 belum siap', { status: 503, data: null, bodyText: '' }],
  ['401 token salah', { status: 401, data: null, bodyText: '' }],
  ['403 ditolak', { status: 403, data: null, bodyText: '' }],
  ['429 terlalu cepat', { status: 429, data: null, bodyText: '' }],
  ['500 error server', { status: 500, data: null, bodyText: '' }],
  ['HTML Cloudflare', { status: 530, data: null, bodyText: HTML_CF }],
  ['JSON deny', { status: 200, data: { status: 'fail', code: 'forbidden', response: 'Tidak boleh' } }],
  ['JSON sukses', { status: 200, data: { status: 'success' } }],
  ['null (timeout)', null],
];

let fail = 0;
for (const row of cases) {
  const label = row[0];
  const raw = row[1];
  const r = raw ? d.diagnose(raw) : { code: 'network', judul: 'timeout' };
  const msg = raw ? d.toMessage(r) : '';
  const okHint = raw ? (r.code === 'ok' || r.hint === '' || r.hint.length > 5) : true;
  if (!okHint) fail += 1;
  console.log(
    '  ' + label.padEnd(20)
    + '-> ' + String(r.code).padEnd(14)
    + '| ' + r.judul.padEnd(22)
    + (r.hint ? '| ada hint' : '')
  );
}

console.log('');
console.log('--- contoh pesan user ---');
console.log(d.toMessage(d.diagnose({ status: 404, data: null, bodyText: HTML_NGROK })));
console.log('');
console.log('--- contoh: server mati ---');
console.log(d.toMessage(d.diagnose({ status: 502, data: null, bodyText: '' })));
console.log('');
console.log('contoh pesan dengan bug: ' + fail);