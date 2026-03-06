/**
 * ╔══════════════════════════════════════════════════════╗
 * ║          MUDASSAR BOT V1  ·  by Mudassar            ║
 * ║    Lightweight WhatsApp Social Media Downloader      ║
 * ║     Baileys · Pair Code · Session ID Support         ║
 * ╚══════════════════════════════════════════════════════╝
 */

'use strict';

const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  getContentType,
  proto,
} = require('@whiskeysockets/baileys');

const pino      = require('pino');
const NodeCache = require('node-cache');
const readline  = require('readline');
const { execFile } = require('child_process');
const fs        = require('fs');
const path      = require('path');
const mime      = require('mime-types');
const S         = require('./settings');
const { restoreSession } = require('./lib/restoreSession');

const TMP = path.join(__dirname, 'tmp');
if (!fs.existsSync(TMP)) fs.mkdirSync(TMP, { recursive: true });

const logger        = pino({ level: 'silent' });
const msgRetryCache = new NodeCache();

// ─────────────────────────────────────────────────────────────────
//  UTILS
// ─────────────────────────────────────────────────────────────────

function log(icon, text) {
  console.log(`[${new Date().toLocaleTimeString()}] ${icon}  ${text}`);
}

function getBody(msg) {
  const m = msg.message;
  if (!m) return '';
  const type = getContentType(m);
  if (type === 'conversation')           return m.conversation || '';
  if (type === 'extendedTextMessage')    return m.extendedTextMessage?.text || '';
  if (type === 'imageMessage')           return m.imageMessage?.caption || '';
  if (type === 'videoMessage')           return m.videoMessage?.caption || '';
  if (type === 'buttonsResponseMessage') return m.buttonsResponseMessage?.selectedButtonId || '';
  if (type === 'listResponseMessage')    return m.listResponseMessage?.singleSelectReply?.selectedRowId || '';
  return '';
}

function isOwner(sender) {
  return (sender || '').replace(/[^0-9]/g, '') === S.OWNER_NUMBER;
}

function detectSocialUrl(text) {
  const urls = text.match(/https?:\/\/[^\s]+/gi) || [];
  for (const url of urls) {
    for (const p of S.PLATFORMS) {
      if (p.regex.test(url)) return { url, platform: p.name };
    }
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────
//  DOWNLOADER
// ─────────────────────────────────────────────────────────────────

function runYtDlp(args, timeout = 120000) {
  return new Promise((resolve, reject) => {
    execFile('yt-dlp', args, { timeout }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr || err.message));
      resolve(stdout.trim());
    });
  });
}

async function downloadMedia(url) {
  const id  = Date.now().toString(36);
  const tpl = path.join(TMP, `${id}.%(ext)s`);

  let title = 'download';
  try { title = await runYtDlp(['--no-warnings','--get-title','--no-playlist', url], 15000); }
  catch (_) {}

  await runYtDlp([
    '--no-warnings','--no-playlist',
    '--max-filesize', `${S.MAX_SIZE_MB}m`,
    '-f', 'bestvideo[ext=mp4][height<=720]+bestaudio[ext=m4a]/best[ext=mp4][height<=720]/best',
    '--merge-output-format', 'mp4',
    '-o', tpl, url,
  ]);

  const files = fs.readdirSync(TMP).filter(f => f.startsWith(id)).map(f => path.join(TMP, f));
  if (!files.length) throw new Error('yt-dlp produced no output file.');
  return { filePath: files[0], title: title.slice(0, 80) };
}

// ─────────────────────────────────────────────────────────────────
//  SEND MEDIA
// ─────────────────────────────────────────────────────────────────

async function sendMedia(sock, jid, filePath, title, platform, quotedMsg) {
  const buf      = fs.readFileSync(filePath);
  const mimeType = mime.lookup(filePath) || 'application/octet-stream';
  const caption  = `*${title}*\n📥 ${platform}\n_${S.BOT_NAME}_`;
  const opts     = { quoted: quotedMsg };

  if (mimeType.startsWith('video/'))      await sock.sendMessage(jid, { video: buf, caption, mimetype: mimeType }, opts);
  else if (mimeType.startsWith('audio/')) await sock.sendMessage(jid, { audio: buf, mimetype: mimeType, ptt: false }, opts);
  else if (mimeType.startsWith('image/')) await sock.sendMessage(jid, { image: buf, caption, mimetype: mimeType }, opts);
  else await sock.sendMessage(jid, { document: buf, mimetype: mimeType, fileName: path.basename(filePath), caption }, opts);
}

// ─────────────────────────────────────────────────────────────────
//  COMMANDS
// ─────────────────────────────────────────────────────────────────

const commands = {
  async help({ sock, jid, msg }) {
    const p = S.PREFIX;
    await sock.sendMessage(jid, { text:
`╔══════════════════════════╗
║   *${S.BOT_NAME}*   
╚══════════════════════════╝

*📥 Auto-Download (no command!)*
Just paste any social media link:
  • YouTube / Shorts
  • TikTok · Instagram Reels
  • Twitter/X · Facebook
  • Reddit · Pinterest

*⚙️ Commands*
${p}help    — This menu
${p}dl <url> — Download a URL
${p}ping    — Latency check
${p}info    — Bot info

*👑 Owner only*
${p}restart — Restart bot
${p}uptime  — Show uptime

_Mode: ${S.MODE} | Prefix: ${p}_`
    }, { quoted: msg });
  },

  async ping({ sock, jid, msg }) {
    const t = Date.now();
    await sock.sendMessage(jid, { text: '🏓 Pong!' }, { quoted: msg });
    await sock.sendMessage(jid, { text: `⚡ *${Date.now() - t}ms*` }, { quoted: msg });
  },

  async info({ sock, jid, msg }) {
    const mem = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
    await sock.sendMessage(jid, { text:
`*🤖 ${S.BOT_NAME}*

• Prefix  : ${S.PREFIX}
• Mode    : ${S.MODE}
• Owner   : ${S.OWNER_NAME}
• Node    : ${process.version}
• Memory  : ${mem} MB
• Session : ${S.SESSION_ID ? 'ID-based ✅' : 'Local files'}
• Engine  : Baileys MD`
    }, { quoted: msg });
  },

  async dl({ sock, jid, msg, args }) {
    const url = args[0];
    if (!url || !url.startsWith('http')) {
      return sock.sendMessage(jid, { text: `❌ Usage: *${S.PREFIX}dl <url>*` }, { quoted: msg });
    }
    let platform = 'URL';
    for (const p of S.PLATFORMS) { if (p.regex.test(url)) { platform = p.name; break; } }

    await sock.sendMessage(jid, { text: `⏳ *Please wait...*\nDownloading from *${platform}*` }, { quoted: msg });
    if (S.AUTO_TYPING) await sock.sendPresenceUpdate('composing', jid).catch(() => {});

    let filePath;
    try {
      const r = await downloadMedia(url);
      filePath = r.filePath;
      const mb = fs.statSync(filePath).size / 1024 / 1024;
      if (mb > S.MAX_SIZE_MB) throw new Error(`File too large (${mb.toFixed(1)} MB)`);
      await sendMedia(sock, jid, filePath, r.title, platform, msg);
      await sock.sendMessage(jid, { react: { text: '✅', key: msg.key } });
    } catch (err) {
      log('❌', `[dl] ${err.message}`);
      await sock.sendMessage(jid, { text: `❌ ${err.message}` }, { quoted: msg });
      await sock.sendMessage(jid, { react: { text: '❌', key: msg.key } });
    } finally {
      if (filePath && S.AUTO_CLEANUP && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
  },

  async restart({ sock, jid, msg, sender }) {
    if (!isOwner(sender)) return sock.sendMessage(jid, { text: '🔒 Owner only.' }, { quoted: msg });
    await sock.sendMessage(jid, { text: '♻️ Restarting...' }, { quoted: msg });
    process.exit(0);
  },

  async uptime({ sock, jid, msg, sender }) {
    if (!isOwner(sender)) return sock.sendMessage(jid, { text: '🔒 Owner only.' }, { quoted: msg });
    const s = Math.floor(process.uptime());
    await sock.sendMessage(jid, {
      text: `⏱ *Uptime:* ${Math.floor(s/3600)}h ${Math.floor((s%3600)/60)}m ${s%60}s`
    }, { quoted: msg });
  },
};

commands.menu     = commands.help;
commands.h        = commands.help;
commands.download = commands.dl;
commands.get      = commands.dl;

// ─────────────────────────────────────────────────────────────────
//  MESSAGE HANDLER
// ─────────────────────────────────────────────────────────────────

async function handleMessage(sock, rawMsg) {
  const body = getBody(rawMsg);
  if (!body) return;

  const jid    = rawMsg.key.remoteJid;
  const isGrp  = jid?.endsWith('@g.us');
  const sender = isGrp ? (rawMsg.key.participant || rawMsg.participant) : jid;

  if (S.MODE === 'private' && !isOwner(sender)) return;

  if (body.startsWith(S.PREFIX)) {
    const parts = body.slice(S.PREFIX.length).trim().split(/\s+/);
    const cmd   = parts[0].toLowerCase();
    const args  = parts.slice(1);
    const fn    = commands[cmd];

    if (!fn) {
      return sock.sendMessage(jid, {
        text: `❓ Unknown: *${S.PREFIX}${cmd}*\nType *${S.PREFIX}help*`
      }, { quoted: rawMsg });
    }

    if (S.AUTO_TYPING) await sock.sendPresenceUpdate('composing', jid).catch(() => {});
    log('📨', `${S.PREFIX}${cmd} — ${sender}`);

    try { await fn({ sock, jid, msg: rawMsg, args, sender }); }
    catch (err) { sock.sendMessage(jid, { text: `⚠️ Error: ${err.message}` }, { quoted: rawMsg }); }
    return;
  }

  const found = detectSocialUrl(body);
  if (!found) return;

  if (S.AUTO_TYPING) await sock.sendPresenceUpdate('composing', jid).catch(() => {});
  await sock.sendMessage(jid, {
    text: `⏳ *Please wait...*\nDetected *${found.platform}* link, downloading...`
  }, { quoted: rawMsg });

  log('🔗', `[auto-dl] ${found.platform} — ${found.url.slice(0, 55)}`);

  let filePath;
  try {
    const r  = await downloadMedia(found.url);
    filePath = r.filePath;
    const mb = fs.statSync(filePath).size / 1024 / 1024;
    if (mb > S.MAX_SIZE_MB) throw new Error(`File too large (${mb.toFixed(1)} MB)`);
    await sendMedia(sock, jid, filePath, r.title, found.platform, rawMsg);
    await sock.sendMessage(jid, { react: { text: '✅', key: rawMsg.key } });
  } catch (err) {
    log('❌', `[auto-dl] ${err.message}`);
    await sock.sendMessage(jid, { text: `❌ Failed: ${err.message}` }, { quoted: rawMsg });
    await sock.sendMessage(jid, { react: { text: '❌', key: rawMsg.key } });
  } finally {
    if (filePath && S.AUTO_CLEANUP && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
}

// ─────────────────────────────────────────────────────────────────
//  CONNECTION
// ─────────────────────────────────────────────────────────────────

async function startBot() {
  const sessionDir = path.join(__dirname, S.SESSION);

  // ── Restore session from SESSION_ID if provided ──────────────
  restoreSession(sessionDir, S.SESSION_ID);

  const { version }          = await fetchLatestBaileysVersion();
  const { state, saveCreds } = await useMultiFileAuthState(sessionDir);

  const sock = makeWASocket({
    version,
    logger,
    printQRInTerminal: false,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    msgRetryCounterCache: msgRetryCache,
    generateHighQualityLinkPreview: false,
    getMessage: async () => undefined,
  });

  // ── Pair code (only if no session) ───────────────────────────
  if (!sock.authState.creds.registered) {
    let phone = process.env.PHONE_NUMBER || S.OWNER_NUMBER;
    if (!process.env.PHONE_NUMBER && !S.SESSION_ID) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      phone = await new Promise(res => {
        rl.question('📱 Enter WhatsApp number (with country code, no +): ', ans => {
          rl.close(); res(ans.trim());
        });
      });
    }
    phone = phone.replace(/[^0-9]/g, '');
    await new Promise(r => setTimeout(r, 3000));
    const code = await sock.requestPairingCode(phone);
    console.log('\n╔══════════════════════════════╗');
    console.log(`║  PAIR CODE:  ${(code || '').padEnd(16)}║`);
    console.log('╚══════════════════════════════╝');
    console.log('  → WhatsApp → Linked Devices → Link a Device\n');
  }

  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'open') {
      console.clear();
      console.log(`
╔══════════════════════════════════════╗
║       ${S.BOT_NAME.padEnd(32)}║
║       Connected ✅                   ║
╚══════════════════════════════════════╝
  Prefix  : ${S.PREFIX}
  Mode    : ${S.MODE}
  Owner   : ${S.OWNER_NAME} (${S.OWNER_NUMBER})
  Session : ${S.SESSION_ID ? 'ID-based (no local files needed)' : 'Local session/'}
`);
    } else if (connection === 'close') {
      const code  = lastDisconnect?.error?.output?.statusCode;
      const logout = code === DisconnectReason.loggedOut;
      log('🔌', `Closed (${code}). ${logout ? 'Logged out — delete session & restart.' : 'Reconnecting...'}`);
      if (!logout) setTimeout(startBot, 5000);
      else process.exit(1);
    }
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;
      try { await handleMessage(sock, msg); }
      catch (err) { log('❌', `Unhandled: ${err.message}`); }
    }
  });
}

console.log(`\n  Starting ${S.BOT_NAME}...\n`);
startBot().catch(err => { console.error('Fatal:', err); process.exit(1); });
