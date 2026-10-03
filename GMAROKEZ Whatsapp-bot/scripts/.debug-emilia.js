'use strict';
const fs = require('fs');
const path = require('path');
const root = 'd:\\FILE FILE FOLDER\\PROJECT ZENITH BOTS\\GMAROKEZ Whatsapp-bot';
const svc = path.join(root, 'src', 'lib', 'aiService.js');
let s = fs.readFileSync(svc, 'utf8');
const lines = s.split('\n');
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('gaya EMILIA (Re:Zero)')) {
    console.log('first line index:', i, 'content:', JSON.stringify(lines[i]));
    for (let j = i; j <= i + 6 && j < lines.length; j++) {
      console.log('  ' + j, JSON.stringify(lines[j]));
    }
  }
}