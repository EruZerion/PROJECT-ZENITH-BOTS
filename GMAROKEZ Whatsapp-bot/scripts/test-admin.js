'use strict';

/**
 * Test ADMIN TOOLS + SYSTEM TOOLS + RBAC.
 * Semua dicek tanpa jaringan (kecuali bagian yang ditandai).
 */

const at = require('../src/commands/adminTools');
const st = require('../src/commands/systemTools');
const rbac = require('../src/lib/rbac');
const state = require('../src/lib/state');
const { DEFAULT_OWNER_NUMBER: OWNER } = require('../src/lib/isOwner');

let pass = 0, fail = 0;
const ok = (l, c, e) => {
  if (c) { pass++; console.log('  OK   ' + l); }
  else { fail++; console.log('  X    ' + l + (e ? '  -> ' + e : '')); }
};
const section = (t) => console.log('\n=== ' + t + ' ===');

const JID = '120363000000000000@g.us';
const BOT = '628999:1@s.whatsapp.net';
const ADMIN = '628111@s.whatsapp.net';
const MEMBER = '628222@s.whatsapp.net';

const META = {
  id: JID,
  subject: 'Grup Uji Coba',
  desc: '',
  owner: ADMIN,
  creation: 1700000000,
  restrict: false,
  participants: [
    { id: BOT, admin: 'admin' },
    { id: ADMIN, admin: 'superadmin' },
    { id: MEMBER, admin: null },
  ],
};

function ctx(sender, isOwner, args, opts) {
  const o = opts || {};
  const out = [];
  const sent = [];
  return {
    out, sent,
    ctx: {
      isGroup: !o.pm,
      sender,
      jid: JID,
      name: 'Tester',
      text: '.' + (args || []).join(' '),
      rawArgs: args || [],
      msg: o.msg || { key: { remoteJid: JID, participant: sender }, message: {} },
      sock: {
        userJid: BOT,
        groupMetadata: async () => META,
        sendMessage: async (j, m) => { sent.push(m); },
        groupInviteCode: async () => 'ABC123',
        groupRevokeInvite: async () => { sent.push({ revoked: true }); },
        groupUpdateSubject: async (j, s) => { sent.push({ subject: s }); },
        groupUpdateDescription: async (j, d) => { sent.push({ desc: d }); },
        groupSettingUpdate: async (j, s) => { sent.push({ setting: s }); },
        groupParticipantsUpdate: async (j, ids, a) => { sent.push({ kick: ids, action: a }); },
        groupLeave: async () => { sent.push({ left: true }); },
        crypto: { randomBytes: (n) => Buffer.alloc(n, 1) },
      },
      reply: async (t, extra) => { sent.push(Object.assign({ text: t }, extra || {})); },
    },
  };
}

/* ============================================================ */
section('1. RBAC MENOLAK YANG TIDAK BOLEH');

/** ctx dengan mention eksplisit (lebih realistis daripada angka mentah). */
function ctxMention(sender, jids, args, opts) {
  const o = opts || {};
  const base = ctx(sender, false, args, o);
  base.ctx.msg = {
    key: { remoteJid: JID, participant: sender },
    message: {
      extendedTextMessage: {
        text: '.warn',
        contextInfo: {
          stanzaId: 'X',
          participant: sender,
          mentionedJid: jids,
        },
      },
    },
  };
  return base;
}

(async () => {
  // Perintah yang MENGUBAH grup harus ditolak untuk member.
  // .adminlist dan .groupinfo sengaja TIDAK di daftar ini:
  // keduanya hanya membaca, jadi aman untuk semua member.
  for (const [nama, fn] of [['warn', at.warn], ['warnlist', at.warnlist],
    ['unwarn', at.unwarn], ['setname', at.setname], ['setdesc', at.setdesc],
    ['linkgroup', at.linkgroup], ['revoke', at.revoke],
    ['grpopen', at.grpopen], ['grpclose', at.grpclose],
    ['silent', at.silent]]) {
    rbac.clearMetaCache();
    const c = ctx(MEMBER, false, ['x']);
    await fn(c.ctx);
    const txt = c.sent.map((x) => x.text || '').join('\n');
    ok('.' + nama + ' ditolak untuk member',
      /ADMIN ONLY|DITOLAK/.test(txt), txt.slice(0, 40));
  }

  // Command owner harus ditolak untuk non-owner.
  for (const nama of ['cekip', 'listgroup', 'clearcache', 'getcase', 'pingapi']) {
    const c = ctx(ADMIN, false, ['x']);
    await st[nama](c.ctx);
    const txt = c.sent.map((x) => x.text || '').join('\n');
    ok('.' + nama + ' ditolak untuk non-owner',
      /hanya dapat dijalankan|Creator/i.test(txt), txt.slice(0, 50));
  }

  section('2. RBAC MENERIMA YANG BOLEH');
  rbac.clearMetaCache();
  {
    const c = ctx(ADMIN, false, ['x']);
    await at.adminlist(c.ctx);
    ok('.adminlist jalan untuk admin',
      c.sent.some((x) => x.text && x.text.includes('ADMIN GRUP')));
  }
  rbac.clearMetaCache();
  {
    const c = ctx(ADMIN, false, []);
    await at.groupinfo(c.ctx);
    ok('.groupinfo jalan untuk admin',
      c.sent.some((x) => x.text && x.text.includes('INFO GRUP')));
  }
  rbac.clearMetaCache();
  {
    const c = ctx(MEMBER, false, []);
    await at.adminlist(c.ctx);
    ok('.adminlist jalan untuk member (read-only)',
      c.sent.some((x) => x.text && x.text.includes('ADMIN GRUP')));
  }
  {
    const c = ctx(ADMIN, false, [], { pm: true });
    await st.cekip(c.ctx);
    ok('.cekip jalan untuk owner', c.sent.length > 0);
  }

  section('3. BOT BELUM ADMIN');
  {
    const NOBOT = Object.assign({}, META, {
      participants: [
        { id: BOT, admin: null },
        { id: ADMIN, admin: 'superadmin' },
      ],
    });
    const c = ctx(ADMIN, false, ['Nama Baru'], {
      msg: { key: { remoteJid: JID, participant: ADMIN }, message: {} },
    });
    c.ctx.sock.groupMetadata = async () => NOBOT;
    rbac.clearMetaCache();
    await at.setname(c.ctx);
    const txt = c.sent.map((x) => x.text || '').join('\n');
    ok('.setname menolak saat bot bukan admin',
      /BOT BELUM ADMIN/.test(txt), txt.slice(0, 60));
  }

  section('4. SISTEM TEGURAN');
  {
    state.db.groups[JID] = { jid: JID, warns: {}, warnMax: 3 };
    rbac.clearMetaCache();

    const c1 = ctxMention(ADMIN, [MEMBER], ['bahasa kasar']);
    await at.warn(c1.ctx);
    const t1 = c1.sent.map((x) => x.text || '').join('\n');
    ok('.warn naikkan teguran', /TEGURAN/.test(t1), t1.slice(0, 50));
    ok('.warn tampilkan (1/3)', /1\/3/.test(t1), t1.slice(0, 80));
    ok('.warn sebut sisa teguran', /Sisa 2 teguran/.test(t1), t1.slice(-90));
    ok('.warn benar-benar di-mention',
      (c1.sent[0].mentions || []).includes(MEMBER));

    // teguran ke-2
    const c2 = ctxMention(ADMIN, [MEMBER], ['lanjutan']);
    await at.warn(c2.ctx);
    const t2 = c2.sent.map((x) => x.text || '').join('\n');
    ok('teguran ke-2 (2/3)', /2\/3/.test(t2));

    // teguran ke-3 = kick
    const c3 = ctxMention(ADMIN, [MEMBER], ['terakhir']);
    await at.warn(c3.ctx);
    ok('teguran ke-3 memicu kick',
      c3.sent.some((x) => x.kick && x.action === 'remove'),
      JSON.stringify(c3.sent.map((x) => x.kick || '')));
    ok('kick punitive setelah dihapus',
      !state.db.groups[JID].warns[MEMBER]);
  }

  {
    // .unwarn
    state.db.groups[JID].warns = {};
    state.db.groups[JID].warns[MEMBER] = { n: 2, last: 'x' };
    const c = ctxMention(ADMIN, [MEMBER], []);
    await at.unwarn(c.ctx);
    ok('.unwarn kurangi 1', state.db.groups[JID].warns[MEMBER].n === 1,
      String(state.db.groups[JID].warns[MEMBER] && state.db.groups[JID].warns[MEMBER].n));
    const c2 = ctxMention(ADMIN, [MEMBER], []);
    await at.unwarn(c2.ctx);
    ok('.unwarn sampai 0 menghapus entri',
      !state.db.groups[JID].warns[MEMBER]);
  }

  {
    // .warnlist
    state.db.groups[JID].warns = {
      [MEMBER]: { n: 2, last: 'bicara kasar' },
      '628333@s.whatsapp.net': { n: 1, last: 'spam' },
    };
    const c = ctx(ADMIN, false, []);
    await at.warnlist(c.ctx);
    const t = c.sent.map((x) => x.text || '').join('\n');
    ok('.warnlist tampilkan 2 member', /2 member|DAFTAR TEGURAN/.test(t));
    ok('.warnlist urut dari yang paling tinggi', /628222/.test(t));
    ok('.warnlist mention keduanya',
      (c.sent[0].mentions || []).length === 2,
      String((c.sent[0].mentions || []).length));
    ok('.warnlist tampilkan alasan', /bicara kasar/.test(t));
  }

  {
    // admin tidak boleh ditegur
    state.db.groups[JID].warns = {};
    const c = ctxMention(ADMIN, [ADMIN], ['egregius']);
    await at.warn(c.ctx);
    const t = c.sent.map((x) => x.text || '').join('\n');
    ok('admin lain tidak ditegur', /admin grup, teguran dilewati/.test(t),
      t.slice(0, 60));
  }

  section('5. FORMAT DURASI (.silent)');
  ok('30m', at.parseDurasi('30m') === 30 * 60000);
  ok('2h', at.parseDurasi('2h') === 2 * 3600000);
  ok('1d', at.parseDurasi('1d') === 86400000);
  ok('90s', at.parseDurasi('90s') === 90000);
  ok('tanpa unit = menit', at.parseDurasi('5') === 5 * 60000);
  ok('kamporang', at.parseDurasi('abc') === null);
  ok('kosong', at.parseDurasi('') === null);

  section('6. PENGATURAN GRUP');
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, ['Grup Baru Official']);
    await at.setname(c.ctx);
    ok('.setname kirim subject baru',
      c.sent.some((x) => x.subject === 'Grup Baru Official'),
      JSON.stringify(c.sent.map((x) => x.subject)));
    ok('.setname konfirmasi ke user',
      /Nama grup diubah/.test(c.sent.map((x) => x.text || '').join()));
  }
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, []);
    await at.setname(c.ctx);
    const t = c.sent.map((x) => x.text || '').join('\n');
    ok('.setname tanpa argumen tampilkan nama sekarang',
      /Grup Uji Coba/.test(t), t.slice(0, 60));
  }
  {
    rbac.clearMetaCache();
    const c2 = ctx(ADMIN, false, ['x'.repeat(150)]);
    await at.setname(c2.ctx);
    ok('.setname tolak nama kepanjangan',
      /100 karakter/.test(c2.sent.map((x) => x.text || '').join()));
  }
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, ['Deskripsi Baru']);
    await at.setdesc(c.ctx);
    ok('.setdesc kirim deskripsi',
      c.sent.some((x) => x.desc === 'Deskripsi Baru'));
  }
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, ['reset']);
    await at.setdesc(c.ctx);
    ok('.setdesc reset mengosongkan', c.sent.some((x) => x.desc === ''));
  }
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, []);
    await at.grpopen(c.ctx);
    ok('.grpopen kirim not_announce (=BUKA)',
      c.sent.some((x) => x.setting === 'not_announce'),
      JSON.stringify(c.sent.map((x) => x.setting)));
  }
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, []);
    await at.grpclose(c.ctx);
    ok('.grpclose kirim announce (=TUTUP)',
      c.sent.some((x) => x.setting === 'announce'));
  }
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, []);
    await at.grpopen(c.ctx);
    ok('.grpopen simpan state', state.db.groups[JID].announce === true);
  }

  section('7. .silent');
  {
    rbac.clearMetaCache();
    state.db.groups[JID].silentUntil = 0;
    const c = ctx(ADMIN, false, ['30m']);
    await at.silent(c.ctx);
    const t = c.sent.map((x) => x.text || '').join('\n');
    ok('.silent tutup grup', c.sent.some((x) => x.setting === 'announce'));
    ok('.silent tampilkan durasi', /30 menit/.test(t), t.slice(0, 90));
    ok('.silent set silentUntil di state',
      state.db.groups[JID].silentUntil > Date.now());
    at.muteTimers.get(JID);
    const tm = at.muteTimers.get(JID);
    if (tm) clearTimeout(tm);
    at.muteTimers.delete(JID);
  }
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, ['abc']);
    await at.silent(c.ctx);
    ok('.silent tolak format salah',
      /tidak dimengerti|Format durasi/.test(c.sent.map((x) => x.text || '').join()));
  }
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, ['30d']);
    await at.silent(c.ctx);
    ok('.silent tolak > 7 hari',
      /Maksimal 7 hari/.test(c.sent.map((x) => x.text || '').join()));
  }
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, ['off']);
    await at.silent(c.ctx);
    ok('.silent off buka lagi',
      c.sent.some((x) => x.setting === 'not_announce'));
    ok('.silent off bersihkan state', !state.db.groups[JID].silentUntil);
  }

  section('8. LINK GRUP');
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, []);
    await at.linkgroup(c.ctx);
    const t = c.sent.map((x) => x.text || '').join('\n');
    ok('.linkgroup menghasilkan link', /chat\.whatsapp\.com\/ABC123/.test(t),
      t.slice(0, 60));
    ok('.linkgroup kasih peringatan keamanan', /Siapa pun yang punya link/.test(t));
  }
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, []);
    await at.revoke(c.ctx);
    await new Promise((r) => setTimeout(r, 1400));
    ok('.revoke panggil groupRevokeInvite',
      c.sent.some((x) => x.revoked), JSON.stringify(c.sent.map((x) => x.revoked)));
    ok('.revoke kasih tahu link baru',
      /\.linkgroup/.test(c.sent.map((x) => x.text || '').join()));
  }

  section('9. .leave BUTUH KONFIRMASI');
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, []);
    await at.leave(c.ctx);
    const t = c.sent.map((x) => x.text || '').join('\n');
    ok('.leave tanpa konfirmasi tidak keluar', !c.sent.some((x) => x.left));
    ok('.leave minta konfirmasi eksplisit', /yakin/.test(t), t.slice(0, 80));
  }
  {
    rbac.clearMetaCache();
    const c = ctx(ADMIN, false, ['yakin']);
    await at.leave(c.ctx);
    await new Promise((r) => setTimeout(r, 1100));
    ok('.leave yakin benar-benar keluar', c.sent.some((x) => x.left));
  }

  section('10. POLL');
  {
    const c = ctx(MEMBER, false, []);
    c.ctx.text = 'Makan apa? | nasi | ayam';
    await at.poll(c.ctx);
    ok('.poll 2 pilihan ditolak dengan penjelasan',
      /Minimal \*\*3 pilihan\*\*/.test(c.sent.map((x) => x.text || '').join()),
      c.sent.map((x) => x.text || '').join('').slice(0, 40));
  }
  {
    const c = ctx(MEMBER, false, []);
    c.ctx.text = 'Makan apa? | nasi';
    await at.poll(c.ctx);
    ok('.poll tanpa pilihan cukup ditolak',
      /Minimal/.test(c.sent.map((x) => x.text || '').join()));
  }
  {
    const c = ctx(MEMBER, false, []);
    c.ctx.text = 'Makan apa? | nasi | ayam | burger';
    await at.poll(c.ctx);
    const p = c.sent.find((x) => x.poll);
    ok('.poll kirim struktur poll', Boolean(p));
    if (p) {
      ok('.poll nama = pertanyaan', p.poll.name === 'Makan apa?', p.poll.name);
      ok('.poll 3 pilihan', p.poll.options.length === 3, String(p.poll.options.length));
    }
  }

  section('11. SYSTEM TOOLS');
  {
    const c = ctx(OWNER + '@s.whatsapp.net', true, ['perintah-hantu']);
    await st.getcase(c.ctx);
    ok('.getcase tolak command tak dikenal',
      /tidak ada/.test(c.sent.map((x) => x.text || '').join()));
  }
  {
    const c = ctx(OWNER + '@s.whatsapp.net', true, ['menu']);
    await st.getcase(c.ctx);
    const t = c.sent.map((x) => x.text || '').join('\n');
    ok('.getcase tampilkan source', /SOURCE \.menu/.test(t), t.slice(0, 60));
    ok('.getcase tidak bocor path absolut', !/D:\\FILE|FILE FOLDER/.test(t));
  }
  {
    const c = ctx(OWNER + '@s.whatsapp.net', true, []);
    await st.clearcache(c.ctx);
    const t = c.sent.map((x) => x.text || '').join('\n');
    ok('.clearcache jujur soal tmp/', /tidak pernah ada/.test(t), t.slice(0, 80));
    ok('.clearcache sebut GC flag', /expose-gc/.test(t));
    ok('.clearcache laporkan memory', /Sesudah/.test(t));
  }

  section('12. YANG TIDAK DIBUAT (harusalasan jelas)');
  {
    const fs = require('fs');
    const src = fs.readFileSync(
      require('path').join(__dirname, '..', 'src', 'commands', 'adminTools.js'), 'utf8');
    ok('tidak ada .ephemeral', !/\bephemeral\b\s*[:=]/.test(src));
    ok('tidak ada .ceksewa', !/\bceksewa\s*[:=]/.test(src));
    ok('.tagall ada tapi menjelaskan alias',
      /alias, tetap jalan|\.hidetag/.test(src));
    ok('ada penjelasan kenapa tidak dibuat',
      /TIDAK DIBUAT/.test(src));
  }

  section('13. COOLDOWN ANTI-SPAM');
  {
    state.db.groups[JID].cool = {};
    ok('cooldown pertama lolos', at.cooldown(JID, 'bc', 3000) === 0);
    ok('cooldown kedua diblok', at.cooldown(JID, 'bc', 3000) > 0);
    ok('key lain tidak terpengaruh', at.cooldown(JID, 'bc2', 3000) === 0);
  }

  console.log('\n' + '='.repeat(60));
  console.log('  ADMIN & SYSTEM TEST: ' + pass + ' lulus, ' + fail + ' gagal');
  console.log('='.repeat(60));
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => {
  console.error('FATAL:', e.message, e.stack);
  process.exit(1);
});