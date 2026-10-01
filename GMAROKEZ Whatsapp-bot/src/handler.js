'use strict';

const state = require('./lib/state');
const { clip } = require('./lib/format');
const games = require('./games');
const commands = require('./commands');
const ratelimit = require('./lib/ratelimit');
const { isOwner } = require('./lib/isOwner');
const bridgeCommands = require('./commands/discordBridge');

/* Ambil teks pesan apa pun (teks, reply, ReactionError diabaikan) */
function extractText(msg) {
  const m = msg.message;
  if (!m) return '';
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.buttonsResponseMessage?.selectedButtonId ||
    m.listResponseMessage?.singleSelectReply?.selectedRowId ||
    m.templateButtonReplyMessage?.selectedId ||
    ''
  );
}

function pushName(msg) {
  return (
    msg.pushName ||
    msg.participant ||
    msg.key.participant ||
    'Pemain'
  );
}

const sessionKey = (jid, game) => `g:${jid}:${game}`;

/* Buang prefix command di awal pesan.
   Berlaku untuk grup DAN chat pribadi: dulu prefix hanya dibuang di grup,
   sehingga di chat pribadi `.dc-profile` tetap membawa titik dan tidak
   cocok dengan key command `dc-profile`. */
function stripPrefix(text, prefix) {
  if (!prefix) return text;
  const escaped = String(prefix).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return String(text).replace(new RegExp('^' + escaped + '\\s*'), '');
}

async function handleMessage(sock, msg) {
  const jid = msg.key.remoteJid;
  if (!jid) return;
  if (msg.key.id?.startsWith('BAE5') || msg.key.id?.includes('NEGOTIATE')) return;

  const text = extractText(msg).trim();
  if (!text) return;

  const isGroup = jid.endsWith('@g.us');
  const group = isGroup ? state.getGroup(jid) : null;
  const activePrefix = (group && group.prefix) || process.env.PREFIX || '.';
  const body = stripPrefix(text, activePrefix).trim();
  if (!body) return;

  const lower = body.toLowerCase();
  const sender = isGroup ? msg.key.participant : jid;
  const name = pushName(msg);
  const user = state.getUser(sender, name);

  const ctx = {
    sock,
    msg,
    jid,
    isGroup,
    sender,
    name,
    user,
    text: body,
    lower,
    args: body.split(/\s+/).slice(1),
    rawArgs: body.split(/\s+/).slice(1),
    command: lower.split(/\s+/)[0],
    argsRaw: body,
    sessionKey: (game) => sessionKey(jid, game),
    getSession: (game) => state.getSession(sessionKey(jid, game)),
    setSession: (game, data, ttl, onExpire) => state.setSession(sessionKey(jid, game), data, ttl, onExpire),
    patchSession: (game, data) => state.patchSession(sessionKey(jid, game), data),
    clearSession: (game) => state.clearSession(sessionKey(jid, game)),
    endSession: () => state.clearGameTimer(`t:${jid}`),
    setTimer: (key, fn, ms) => state.setGameTimer(`t:${jid}:${key}`, fn, ms),
    clearTimer: (key) => state.clearGameTimer(`t:${jid}:${key}`),
    reply: (content, options = {}) => sock.sendMessage(jid, { text: clip(content), ...options }),
    replyQuote: (content) =>
      sock.sendMessage(jid, { text: clip(content), contextInfo: { quotedMessage: msg } }),
    replyTo: (target, content) =>
      sock.sendMessage(jid, {
        text: clip(typeof content === 'string' ? `@${target.replace(/@.*$/, '')} ${content}` : content),
        mentions: [target],
      }),
  };

  /* ---------------------------------------------------
   *  OWNER VIP + BLACKLIST
   *  Owner: bebas rate limit dan tidak bisa di-ban.
   *  User blacklist: semua command diblokir.
   * --------------------------------------------------- */
  const isBoss = isOwner(sender);
  if (!isBoss) {
    const banned = state.db.banned || [];
    if (banned.includes(sender.replace(/@.*$/, ''))) {
      await sock.sendMessage(jid, {
        text: clip('🚫 Kamu sedang di-blacklist owner.\nHubungi .owner kalau mau banding.'),
      });
      return;
    }
  }

  /* ---------------------------------------------------
   *  RATE LIMIT / ANTI-SPAM
   *  Hanya berlaku untuk COMMAND, bukan untuk jawaban game.
   *  Jadi ngobrol biasa & jawaban game tetap lancar.
   * --------------------------------------------------- */
  const firstWord = lower.split(/\s+/)[0];

  /* Alias bridge (dcz, dcg) dipetakan ke command aslinya. */
  const aliasTarget = bridgeCommands.BRIDGE_ALIAS[firstWord];
  const resolvedWord = aliasTarget || firstWord;
  const isCommand = !!(
    commands[firstWord] || commands[lower] || commands[resolvedWord] ||
    bridgeCommands[resolvedWord]
  );
  const isGameStart = games.some((g) => g.name === firstWord || (g.aliases || []).includes(firstWord));

  if (isCommand || isGameStart) {
    const rl = ratelimit.check(sender);
    if (!rl.allowed) {
      const secs = Math.max(1, Math.ceil((rl.waitMs || 0) / 1000));
      if (rl.shouldWarn !== false) {
        const msg = rl.muted
          ? '🚫 *GMAROKEZ Auto-Mute aktif*\nSantai bro! Bot di-mute ' +
            secs + ' detik karena spam command.\n(Developed by ' + (process.env.BOT_OWNER_NAME || 'SirNalole') + ')'
          : '⚠️ Santai bro! Tunggu ' + secs + ' detik sebelum pake command lagi. (GMAROKEZ Anti-Spam)';
        await ctx.reply(msg);
      }
      return;
    }
  }

  /* 1) Perintah umum (help, profile, dll) */
  const cmdEntry =
    commands[firstWord] || commands[lower] ||
    commands[resolvedWord] || bridgeCommands[resolvedWord];
  if (cmdEntry) {
    try {
      await cmdEntry(ctx);
      if (isCommand) ratelimit.reset(sender);
    } catch (err) {
      console.error('[command] error:', err);
      await ctx.reply(`❌ Command gagal: ${err.message}`);
    }
    return;
  }

  /* 2) Mulai game baru / perintah kontrol game (mis. "anagram stop") */
  const game = games.find((g) => g.name === firstWord || (g.aliases || []).includes(firstWord));

  if (game) {
    if (game.groupOnly && !isGroup) {
      await ctx.reply(`⛔ *${game.name}* hanya bisa dimainkan di dalam grup.`);
      return;
    }
    if (game.privateOnly && isGroup) {
      await ctx.reply(`⛔ *${game.name}* hanya bisa dimainkan di chat pribadi.`);
      return;
    }
    try {
      await game.execute(ctx);
    } catch (err) {
      console.error(`[game:${game.name}] error:`, err);
      await ctx.reply(`❌ Game gagal dijalankan: ${err.message}`);
    }
    return;
  }

  /* 3) Game yang sedang berjalan -> teruskan pesan ke game */
  for (const g of games) {
    const active = ctx.getSession(g.name);
    if (active && typeof g.onMessage === 'function') {
      try {
        const handled = await g.onMessage(ctx, active);
        if (handled !== false) return;
      } catch (err) {
        console.error(`[game:${g.name}] onMessage error:`, err);
        await ctx.reply(`❌ Game error: ${err.message}\nKetik *${g.name} stop* untuk mengakhiri.`);
      }
      return;
    }
  }

  /* 4) Sesi aktif dari game lain (misal ada game yang jalan tapi tidak punya onMessage) */
  const anySession = state.sessionKeys(`g:${jid}:`);
  if (anySession.length && games.some((g) => game.name === anySession[0].split(':').pop())) {
    // fallback: biarkan
  }
}

module.exports = { handleMessage, extractText, sessionKey, stripPrefix };
