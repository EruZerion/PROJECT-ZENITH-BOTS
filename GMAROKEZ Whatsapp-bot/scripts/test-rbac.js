'use strict';

// Uji RBAC dengan metadata yang benar-benar realistis.
const r = require('../src/lib/rbac');

let pass = 0, fail = 0;
const ok = (l, c, e) => {
  if (c) { pass++; console.log('  OK   ' + l); }
  else { fail++; console.log('  X    ' + l + (e ? ' -> ' + e : '')); }
};

const { DEFAULT_OWNER_NUMBER: OWNER } = require('../src/lib/isOwner');
const BOT = '6281234567890:12@s.whatsapp.net';
const JID = '120363000000000000@g.us';

function meta(botAdmin, participants) {
  return {
    id: JID,
    participants: [
      { id: BOT, admin: botAdmin ? 'admin' : null },
      ...participants,
    ],
  };
}

const ctxOf = (m, sender, extra) => ({
  isGroup: true, sender, jid: JID, name: 'X',
  sock: { userJid: BOT, groupMetadata: async () => m },
  ...(extra || {}),
});

(async () => {
  const adminP = { id: '111@s.whatsapp.net', admin: 'admin' };
  const superP = { id: '444@s.whatsapp.net', admin: 'superadmin' };
  const memberP = { id: '222@s.whatsapp.net', admin: null };

  console.log('=== LEVEL MEMBER ===');
  r.clearMetaCache();
  ok('admin boleh', (await r.resolve(ctxOf(meta(true, [adminP]), adminP.id), { need: 'member' })).ok);
  r.clearMetaCache();
  ok('member boleh', (await r.resolve(ctxOf(meta(true, [memberP]), memberP.id), { need: 'member' })).ok);
  r.clearMetaCache();
  ok('superadmin boleh', (await r.resolve(ctxOf(meta(true, [superP]), superP.id), { need: 'member' })).ok);

  console.log('');
  console.log('=== LEVEL ADMIN ===');
  r.clearMetaCache();
  ok('admin grup boleh', (await r.resolve(ctxOf(meta(true, [adminP]), adminP.id), { need: 'admin' })).ok);
  r.clearMetaCache();
  ok('superadmin boleh', (await r.resolve(ctxOf(meta(true, [superP]), superP.id), { need: 'admin' })).ok);
  r.clearMetaCache();
  const m1 = await r.resolve(ctxOf(meta(true, [memberP]), memberP.id), { need: 'admin' });
  ok('member DITOLAK', !m1.ok && m1.reason === 'admin', m1.reason);
  r.clearMetaCache();
  ok('pengirim di luar grup DITOLAK',
    (await r.resolve(ctxOf(meta(true, [adminP]), '999@other'), { need: 'admin' })).ok === false);

  console.log('');
  console.log('=== LEVEL BOTADMIN ===');
  r.clearMetaCache();
  const b1 = await r.resolve(ctxOf(meta(true, [adminP]), adminP.id), { need: 'botadmin' });
  ok('admin + bot admin -> BOLEH', b1.ok === true, b1.reason);
  // Level yang dilaporkan ke user minimal 'admin' (bot memang admin),
  // karena yang relevan bagi user adalah "boleh jalan atau tidak".
  ok('  minimal level admin', b1.level === 'admin' || b1.level === 'botadmin', b1.level);
  ok('  isBotAdmin true', b1.isBotAdmin === true);

  r.clearMetaCache();
  const b2 = await r.resolve(ctxOf(meta(false, [adminP]), adminP.id), { need: 'botadmin' });
  ok('admin tapi bot BUKAN admin -> DITOLAK', b2.ok === false, 'ok=' + b2.ok);
  ok('  alasan = botadmin', b2.reason === 'botadmin', b2.reason);

  r.clearMetaCache();
  // Level botadmin yang gagal karena pengirim bukan admin dilaporkan
  // sebagai 'admin' - itu masalah haknya, bukan hak bot.
  const b3 = await r.resolve(ctxOf(meta(true, [memberP]), memberP.id), { need: 'botadmin' });
  ok('member -> DITOLAK', b3.ok === false && b3.reason === 'admin', b3.reason);

  console.log('');
  console.log('=== LEVEL OWNER ===');
  r.clearMetaCache();
  const o1 = await r.resolve(ctxOf(meta(true, [adminP]), '628999@s.whatsapp.net'), { need: 'owner' });
  ok('non-owner DITOLAK', o1.ok === false && o1.reason === 'owner', o1.reason);
  r.clearMetaCache();
  const o2 = await r.resolve({ isGroup: false, sender: OWNER + '@s.whatsapp.net', sock: {} }, { need: 'owner' });
  ok('owner di PM boleh', o2.ok === true, o2.reason);

  console.log('');
  console.log('=== EDGE CASE ===');
  r.clearMetaCache();
  const e1 = await r.resolve(ctxOf(meta(true, [adminP]), adminP.id), { need: 'ngawur' });
  ok('level ngawur -> jatuh ke member', e1.ok === true, e1.reason);
  r.clearMetaCache();
  const e2 = await r.resolve({
    isGroup: true, sender: adminP.id, jid: JID,
    sock: { groupMetadata: async () => { throw new Error('timeout'); } },
  }, { need: 'admin' });
  ok('metadata gagal -> alasan "meta"', !e2.ok && e2.reason === 'meta', e2.reason);
  ok('metadata gagal BUKAN dianggap admin', e2.isAdmin === false);

  console.log('');
  console.log('  RBAC: ' + pass + ' lulus, ' + fail + ' gagal');
  process.exit(fail === 0 ? 0 : 1);
})();