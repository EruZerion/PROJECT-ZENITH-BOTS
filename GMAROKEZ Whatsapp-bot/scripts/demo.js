'use strict';
/* Tampilkan contoh output nyata dari command GMAROKEZ. */
const commands = require('../src/commands');

const out = [];
const ctx = {
  sock: { sendMessage: async () => {} },
  jid: 'demo@s.whatsapp.net',
  isGroup: false,
  sender: 'demo@s.whatsapp.net',
  name: 'Nalole',
  user: { jid: 'demo', name: 'Nalole', coins: 2500, wins: 12, losses: 3, points: 480, badges: ['Kuis Master'], joinedAt: Date.now() - 86400000 },
  rawArgs: [],
  reply: async (c) => out.push(c),
  replyTo: async (c) => out.push(c),
};

function withArgs(args) {
  ctx.rawArgs = args;
}

(async () => {
  const demos = [
    ['menu', []],
    ['owner', []],
    ['info', []],
    ['cekkhodam', ['Raka']],
    ['redflag', ['Raka']],
    ['roastwa', ['Raka yang sok alpha']],
  ];

  for (const [cmd, args] of demos) {
    withArgs(args);
    out.length = 0;
    console.log('\n' + '='.repeat(52));
    console.log('>>> ' + [cmd, ...args].join(' '));
    console.log('='.repeat(52));
    await commands[cmd](ctx);
    console.log(out.join('\n\n'));
  }
  process.exit(0);
})();
