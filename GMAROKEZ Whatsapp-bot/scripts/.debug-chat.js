'use strict';
const fs = require('fs');
const path = require('path');
const root = 'd:\\FILE FILE FOLDER\\PROJECT ZENITH BOTS\\GMAROKEZ Whatsapp-bot';
const svc = path.join(root, 'src', 'lib', 'aiService.js');
let s = fs.readFileSync(svc, 'utf8');
const lines = s.split('\n');
console.log('total lines:', lines.length);
let count = 0;
for (let ln = 0; ln < lines.length; ln++) {
  const l = lines[ln];
  if (l.includes('CHAT_STYLE') || l.match(/\.join\('\\\\n'\);/) || l.includes("'.join")) {
    console.log('line ' + (ln + 1), ':', JSON.stringify(l));
  }
}