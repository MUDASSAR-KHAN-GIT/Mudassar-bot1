// ════════════════════════════════════════════
//   MUDASSAR BOT V1  ·  settings.js
// ════════════════════════════════════════════

module.exports = {
  BOT_NAME:     'Mudassar BOT V1',
  PREFIX:       '.',
  OWNER_NUMBER: '923477262704',
  OWNER_NAME:   'Mudassar',
  MODE:         'public',       // 'public' | 'private'
  SESSION:      'session',      // session folder name
  MAX_SIZE_MB:  50,
  AUTO_TYPING:  true,
  AUTO_CLEANUP: true,

  // ── Paste your Session ID here (from the web generator) ──────
  // Leave empty '' to use pair code on first run instead
  SESSION_ID: process.env.SESSION_ID || '',

  PLATFORMS: [
    { name: 'YouTube',   regex: /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)/i },
    { name: 'TikTok',    regex: /tiktok\.com\//i },
    { name: 'Instagram', regex: /instagram\.com\/(?:p|reel|reels|tv)\//i },
    { name: 'Twitter/X', regex: /(?:twitter\.com|x\.com)\/\w+\/status\//i },
    { name: 'Facebook',  regex: /(?:facebook\.com|fb\.watch)\//i },
    { name: 'Reddit',    regex: /reddit\.com\/r\/.+\/comments\//i },
    { name: 'Pinterest', regex: /pinterest\.com\/pin\//i },
    { name: 'Snapchat',  regex: /snapchat\.com\/spotlight\//i },
  ],
};
