'use strict';

// Demo card .song untuk beberapa lagu.
const C = require('../src/commands/song');

async function demo(q) {
  const sent = [];
  const out = [];
  const ctx = {
    sock: { sendMessage: async (jid, m) => { sent.push(m); if (m.text) out.push(m.text); } },
    msg: { message: {} }, jid: 'grp@s.whatsapp.net', isGroup: true,
    sender: '628999@s.whatsapp.net', name: 'Tester',
    rawArgs: q.split(' '), reply: async (c) => out.push(c),
  };
  require('../src/lib/api').cacheClear();
  await C.song(ctx);
  const imgs = sent.filter((m) => m.image);
  console.log('\n########## .song ' + q + ' ##########');
  console.log('cover terkirim: ' + imgs.length + (imgs[0] ? ' (' + imgs[0].image.length + ' bytes)' : ''));
  console.log(out.join('\n').replace(/Developed with[^\n]*/g, ''));
}

(async () => {
  await demo('Racing into the Night YOASOBI');
  await demo('Bohemian Rhapsody Queen');
  await demo('Glimpse of Us Joji');
})();