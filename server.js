const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');

const PORT = parseInt(process.env.PORT, 10) || 3080;
const PUBLIC_DIR = __dirname;

// =========================================================================
// MOPH Provider ID / Health ID OAuth Configuration (Official MOPH PRD)
// =========================================================================
const MOPH_CONFIG = {
  // Health ID (ส่วนที่ 1)
  HEALTH_ID_CLIENT_ID: process.env.HEALTH_ID_CLIENT_ID || '01a0faf5-2888-758a-a1c3-d885143cf2e4',
  HEALTH_ID_SECRET: process.env.HEALTH_ID_SECRET || 'a92c05aeec078f4cd9da04d34dd3e5ebe1ea0942',
  AUTH_REDIRECT_URL: 'https://moph.id.th/oauth/redirect',
  TOKEN_URL: 'https://moph.id.th/api/v1/token',

  // Provider ID (ส่วนที่ 2)
  PROVIDER_ID_CLIENT_ID: process.env.PROVIDER_ID_CLIENT_ID || '68fdef16-2121-451b-952c-07a9aaf4d1f0',
  PROVIDER_ID_SECRET: process.env.PROVIDER_ID_SECRET || '6bFJzxrV1SnBwEwphUK9vcAPXiWFlzX8',
  PROVIDER_TOKEN_URL: 'https://provider.id.th/api/v1/services/token',
  PROVIDER_PROFILE_URL: 'https://provider.id.th/api/v1/services/profile',

  HOSPCODE: '11101',
  HOSPITAL_NAME: 'โรงพยาบาลโคกศรีสุพรรณ'
};

// =========================================================================
// HOSxP MySQL Database Pool (opduser)
// =========================================================================
let dbPool = null;
try {
  const mysql = require('mysql2/promise');
  dbPool = mysql.createPool({
    host: process.env.DB_HOST || '192.168.2.254',
    user: process.env.DB_USER || 'opd',
    password: process.env.DB_PASSWORD || 'opd',
    database: process.env.DB_NAME || 'hos',
    charset: 'utf8mb4',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
  });
  console.log('[HOSxP Database] MySQL pool connected to 192.168.2.254 (hos)');
} catch (e) {
  console.warn('[HOSxP Database] MySQL pool init warning:', e.message);
}

async function queryHOSxP(sql, params = []) {
  if (!dbPool) return [];
  try {
    const [rows] = await dbPool.query(sql, params);
    return rows;
  } catch (err) {
    console.error('[HOSxP Query Error]', err.message);
    return [];
  }
}

// =========================================================================
// Sessions Persistence (moph_sessions.json)
// =========================================================================
const SESSIONS_FILE = path.join(__dirname, 'moph_sessions.json');
let sessions = {};
try {
  if (fs.existsSync(SESSIONS_FILE)) {
    sessions = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
  }
} catch (e) {
  sessions = {};
}

function saveSessions() {
  try {
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(sessions, null, 2), 'utf8');
  } catch (e) {
    console.error('[Session Save Error]', e.message);
  }
}

function parseCookies(req) {
  const list = {};
  const rc = req.headers.cookie;
  if (!rc) return list;
  rc.split(';').forEach(c => {
    const parts = c.split('=');
    const key = parts[0].trim();
    if (key) list[key] = decodeURIComponent(parts.slice(1).join('=').trim());
  });
  return list;
}

function getCallbackUrl(req) {
  // Registered Callback Endpoint in MOPH Developer Console is strictly http://147.50.107.211:3080/
  return process.env.MOPH_CALLBACK_URL || 'http://147.50.107.211:3080/';
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8'
};

function runCommand(cmd) {
  return new Promise((resolve, reject) => {
    exec(cmd, { cwd: __dirname, timeout: 30000 }, (error, stdout, stderr) => {
      if (error) {
        return reject(error);
      }
      resolve((stdout || '').trim());
    });
  });
}

const server = http.createServer(async (req, res) => {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(parsedUrl.pathname);

  // API: Health check
  if (pathname === '/api/ping') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', port: PORT, uptime: Math.floor(process.uptime()) }));
    return;
  }

  // =========================================================================
  // MOPH Provider ID Authentication Flow
  // =========================================================================

  // Step 1 (Redirect Login): Redirect user to MOPH Health ID OAuth (ตามคู่มือทางการ)
  if (pathname === '/api/auth/moph/login' && (req.method === 'GET' || req.method === 'HEAD')) {
    const callbackUrl = getCallbackUrl(req);
    const state = crypto.randomBytes(16).toString('hex');
    const targetUrl = `${MOPH_CONFIG.AUTH_REDIRECT_URL}?client_id=${MOPH_CONFIG.HEALTH_ID_CLIENT_ID}&redirect_uri=${encodeURIComponent(callbackUrl)}&response_type=code&state=${state}`;
    console.log(`[MOPH Auth] Redirecting user to: ${targetUrl}`);
    res.writeHead(302, { 'Location': targetUrl });
    res.end();
    return;
  }

  // Step 2, 3, 4, 5: MOPH OAuth Callback Handler (handles /api/auth/moph/callback AND /?code=...)
  const isAuthCallback = (pathname === '/api/auth/moph/callback') ||
    ((pathname === '/' || pathname === '/index.html') && (parsedUrl.searchParams.has('code') || parsedUrl.searchParams.has('error')));

  if (isAuthCallback && req.method === 'GET') {
    const code = parsedUrl.searchParams.get('code');
    const state = parsedUrl.searchParams.get('state');
    const error = parsedUrl.searchParams.get('error') || parsedUrl.searchParams.get('error_description');

    if (error || !code) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <title>เข้าสู่ระบบไม่สำเร็จ - MOPH Provider ID</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; background: #0f172a; color: #f8fafc; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 32px; max-width: 440px; text-align: center; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.5); }
    h2 { color: #f87171; margin-top: 0; }
    p { color: #cbd5e1; font-size: 14px; line-height: 1.6; }
    a { display: inline-block; margin-top: 20px; background: #059669; color: white; padding: 10px 24px; border-radius: 8px; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <h2>⚠️ การยืนยันตัวตนไม่สำเร็จ</h2>
    <p>${error || 'ไม่ได้รับ Authorization Code จากระบบ MOPH Provider ID'}</p>
    <a href="/api/auth/moph/login">เข้าสู่ระบบด้วย Provider ID อีกครั้ง</a>
  </div>
</body>
</html>`);
      return;
    }

    try {
      const callbackUrl = getCallbackUrl(req);
      const userAgent = req.headers['user-agent'] || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

      // Step 2: Exchange Health ID Token (ตามคู่มือทางการ ใช้ application/x-www-form-urlencoded)
      console.log(`[MOPH Auth] Exchanging code: ${code.substring(0, 10)}... via ${MOPH_CONFIG.TOKEN_URL}`);
      const bodyParams = new URLSearchParams({
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: callbackUrl,
        client_id: MOPH_CONFIG.HEALTH_ID_CLIENT_ID,
        client_secret: MOPH_CONFIG.HEALTH_ID_SECRET
      });

      let tokenRes = await fetch(MOPH_CONFIG.TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': userAgent
        },
        body: bodyParams.toString()
      });

      let tokenText = await tokenRes.text();
      let tokenData = {};
      try {
        tokenData = JSON.parse(tokenText);
      } catch (e) {
        // Fallback to JSON body if necessary
        const jsonRes = await fetch(MOPH_CONFIG.TOKEN_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': userAgent
          },
          body: JSON.stringify({
            client_id: MOPH_CONFIG.HEALTH_ID_CLIENT_ID,
            client_secret: MOPH_CONFIG.HEALTH_ID_SECRET,
            code: code,
            redirect_uri: callbackUrl,
            grant_type: 'authorization_code'
          })
        });
        tokenText = await jsonRes.text();
        tokenData = JSON.parse(tokenText);
      }

      if (tokenData.status === 'fail' || tokenData.error) {
        throw new Error(tokenData.message || tokenData.error_description || tokenData.error || 'Health ID Token exchange failed');
      }

      const healthToken = (tokenData.data && (tokenData.data.access_token || tokenData.data.token))
                       || tokenData.access_token
                       || tokenData.token;

      if (!healthToken) {
        throw new Error('ไม่พบ access_token ในผลลัพธ์ของ Health ID Token');
      }

      // Step 3: Exchange Provider ID Token (ตามคู่มือทางการ: POST {Provider-URL}/api/v1/services/token)
      console.log(`[MOPH Auth] Exchanging Health ID token for Provider ID access token...`);
      const pRes = await fetch(MOPH_CONFIG.PROVIDER_TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': userAgent
        },
        body: JSON.stringify({
          client_id: MOPH_CONFIG.PROVIDER_ID_CLIENT_ID,
          secret_key: MOPH_CONFIG.PROVIDER_ID_SECRET,
          token_by: 'Health ID',
          token: healthToken
        })
      });

      const pText = await pRes.text();
      let pJson = {};
      try {
        pJson = JSON.parse(pText);
      } catch (e) {
        throw new Error(`Provider Token endpoint HTTP ${pRes.status}: ${pText.substring(0, 150)}`);
      }

      const providerAccessToken = pJson && pJson.data && pJson.data.access_token;
      if (!providerAccessToken) {
        throw new Error(pJson.message || pJson.message_th || 'ไม่สามารถรับ Provider ID Access Token ได้');
      }

      // Step 4: Get Provider Profile (ตามคู่มือทางการ: GET {Provider-URL}/api/v1/services/profile)
      console.log(`[MOPH Auth] Fetching Provider profile from ${MOPH_CONFIG.PROVIDER_PROFILE_URL}...`);
      const profRes = await fetch(MOPH_CONFIG.PROVIDER_PROFILE_URL, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${providerAccessToken}`,
          'client-id': MOPH_CONFIG.PROVIDER_ID_CLIENT_ID,
          'secret-key': MOPH_CONFIG.PROVIDER_ID_SECRET,
          'User-Agent': userAgent
        }
      });

      const profText = await profRes.text();
      let profJson = {};
      try {
        profJson = JSON.parse(profText);
      } catch (e) {
        throw new Error(`Provider Profile endpoint HTTP ${profRes.status}: ${profText.substring(0, 150)}`);
      }

      const pData = profJson.data || {};
      const hashCid = pData.hash_cid || null;
      const name_th = pData.name_th || `${pData.firstname_th || ''} ${pData.lastname_th || ''}`.trim() || null;
      let licenseId = null;
      if (Array.isArray(pData.organization) && pData.organization.length > 0) {
        licenseId = pData.organization[0].license_id || null;
      }

      console.log(`[MOPH Auth] Profile received: Name="${name_th}", hash_cid="${hashCid}", license="${licenseId}"`);

      // Step 5: Match User in HOSxP Database (opduser)
      let matchedUser = null;

      // A. Match strictly by hash_cid (SHA-256 of Thai National ID without dashes)
      if (hashCid) {
        console.log(`[MOPH Auth] Matching HOSxP opduser by hash_cid: ${hashCid}`);
        const rows = await queryHOSxP(`
          SELECT u.loginname, u.name, u.doctorcode, u.groupname, u.department, u.cid, u.account_disable
          FROM opduser u
          WHERE SHA2(REPLACE(u.cid, '-', ''), 256) = ? AND (u.account_disable IS NULL OR u.account_disable != 'Y')
          LIMIT 1
        `, [hashCid]);
        if (rows.length > 0) matchedUser = rows[0];
      }

      // B. Fallback: Match by Doctor License ID (เลข ว.)
      if (!matchedUser && licenseId) {
        console.log(`[MOPH Auth] Matching HOSxP opduser by doctor license: ${licenseId}`);
        const rows = await queryHOSxP(`
          SELECT u.loginname, u.name, u.doctorcode, u.groupname, u.department, u.cid, u.account_disable
          FROM opduser u
          LEFT JOIN doctor d ON d.code = u.doctorcode
          WHERE (d.licenseno = ? OR u.doctorcode = ?) AND (u.account_disable IS NULL OR u.account_disable != 'Y')
          LIMIT 1
        `, [licenseId, licenseId]);
        if (rows.length > 0) matchedUser = rows[0];
      }

      // C. Fallback: Match by Thai Name
      if (!matchedUser && name_th) {
        console.log(`[MOPH Auth] Matching HOSxP opduser by name: ${name_th}`);
        const rows = await queryHOSxP(`
          SELECT u.loginname, u.name, u.doctorcode, u.groupname, u.department, u.cid, u.account_disable
          FROM opduser u
          WHERE (u.name = ? OR u.name LIKE ?) AND (u.account_disable IS NULL OR u.account_disable != 'Y')
          LIMIT 1
        `, [name_th, `%${name_th}%`]);
        if (rows.length > 0) matchedUser = rows[0];
      }

      // Step 6: Construct Session User
      const sessionUser = {
        loginname: matchedUser ? matchedUser.loginname : 'moph_provider',
        name: matchedUser ? matchedUser.name : (name_th || 'เจ้าหน้าที่สาธารณสุข'),
        doctorcode: matchedUser ? matchedUser.doctorcode : null,
        groupname: matchedUser ? matchedUser.groupname : 'บุคลากรทางการแพทย์',
        department: matchedUser ? matchedUser.department : MOPH_CONFIG.HOSPITAL_NAME,
        license_id: licenseId,
        hash_cid: hashCid,
        provider_id: pData.provider_id || null,
        provider_type: pData.provider_type || null,
        organizations: pData.organization || [],
        auth_provider: 'MOPH Provider ID (หมอพร้อม)',
        verified_hosxp: Boolean(matchedUser),
        login_at: new Date().toISOString()
      };

      const sessionId = crypto.randomUUID();
      sessions[sessionId] = { user: sessionUser, createdAt: Date.now() };
      saveSessions();

      console.log(`[MOPH Auth] Login success! User: ${sessionUser.name} (${sessionUser.loginname}), Session: ${sessionId}`);

      // Respond with Content-Type: text/html; charset=utf-8
      const b64User = Buffer.from(JSON.stringify(sessionUser), 'utf-8').toString('base64');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': `moph_session=${sessionId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`
      });
      res.end(`<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>เข้าสู่ระบบสำเร็จ - โรงพยาบาลโคกศรีสุพรรณ</title>
  <style>
    body {
      margin: 0; padding: 0; display: flex; align-items: center; justify-content: center; min-height: 100vh;
      background: #0f172a; color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .card {
      background: #1e293b; border: 1px solid #334155; border-radius: 20px; padding: 36px 32px; text-align: center; max-width: 420px; width: 90%;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
    }
    .icon { font-size: 54px; margin-bottom: 12px; }
    h2 { margin: 0 0 8px; color: #34d399; font-size: 22px; }
    p { margin: 6px 0; color: #94a3b8; font-size: 14px; }
    .user-box {
      background: #0f172a; border: 1px solid #334155; border-radius: 12px; padding: 14px; margin: 18px 0; text-align: left;
    }
    .user-name { font-weight: 700; color: #f8fafc; font-size: 15px; }
    .user-sub { font-size: 12px; color: #6ee7b7; margin-top: 4px; }
    .loader {
      display: inline-block; width: 20px; height: 20px; border: 3px solid rgba(52, 211, 153, 0.3); border-radius: 50%;
      border-top-color: #34d399; animation: spin 1s ease-in-out infinite; margin-top: 14px;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">🩺</div>
    <h2>เข้าสู่ระบบสำเร็จ</h2>
    <p>ยืนยันตัวตนผ่าน MOPH Provider ID เรียบร้อย</p>
    <div class="user-box">
      <div class="user-name">คุณ${sessionUser.name}</div>
      <div class="user-sub">${sessionUser.groupname || 'บุคลากร'} • ${sessionUser.department || 'รพ.โคกศรีสุพรรณ'} ${sessionUser.doctorcode ? '[ว.' + sessionUser.doctorcode + ']' : ''}</div>
    </div>
    <div class="loader"></div>
    <p style="font-size: 12px; color: #64748b; margin-top: 12px;">กำลังนำท่านเข้าสู่ระบบ Digital Twin...</p>
  </div>
  <script>
    try {
      const user = JSON.parse(atob("${b64User}"));
      localStorage.setItem('moph_user', JSON.stringify(user));
    } catch (e) {
      console.warn('localStorage save warning:', e);
    }
    setTimeout(() => {
      window.location.replace('/');
    }, 1200);
  </script>
</body>
</html>`);
    } catch (err) {
      console.error('[MOPH Auth Callback Exception]', err);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <title>เข้าสู่ระบบไม่สำเร็จ - MOPH Provider ID</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; background: #0f172a; color: #f8fafc; }
    .card { background: #1e293b; border: 1px solid #ef4444; border-radius: 16px; padding: 32px; max-width: 440px; text-align: center; }
    h2 { color: #f87171; margin-top: 0; }
    p { color: #cbd5e1; font-size: 14px; line-height: 1.6; }
    a { display: inline-block; margin-top: 20px; background: #059669; color: white; padding: 10px 24px; border-radius: 8px; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <h2>❌ เกิดข้อผิดพลาดในการเชื่อมต่อ</h2>
    <p>${err.message}</p>
    <a href="/api/auth/moph/login">เข้าสู่ระบบด้วย Provider ID อีกครั้ง</a>
  </div>
</body>
</html>`);
    }
    return;
  }

  // API: Get Current Authenticated MOPH User
  if (pathname === '/api/auth/moph/me' && req.method === 'GET') {
    const cookies = parseCookies(req);
    const sid = cookies.moph_session;
    if (sid && sessions[sid]) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ authenticated: true, user: sessions[sid].user }));
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ authenticated: false, user: null }));
    }
    return;
  }

  // API: MOPH Logout
  if (pathname === '/api/auth/moph/logout' && req.method === 'POST') {
    const cookies = parseCookies(req);
    const sid = cookies.moph_session;
    if (sid && sessions[sid]) {
      delete sessions[sid];
      saveSessions();
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': 'moph_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT'
    });
    res.end(JSON.stringify({ success: true }));
    return;
  }

  // API: Check GitHub git status
  if (pathname === '/api/git-status' && req.method === 'GET') {
    try {
      // Get local commit
      const localCommitFull = await runCommand('git rev-parse HEAD');
      const localCommit = localCommitFull.substring(0, 7);
      const localMsg = await runCommand('git log -1 --format=%s');
      const localDate = await runCommand('git log -1 --format=%cd --date=relative');

      // Check remote commit from GitHub without modifying working tree
      let remoteCommitFull = '';
      let remoteCommit = '';
      let hasUpdate = false;
      let errorMsg = null;

      try {
        const lsRemoteOut = await runCommand('git ls-remote origin -h refs/heads/main');
        if (lsRemoteOut) {
          const parts = lsRemoteOut.split(/\s+/);
          remoteCommitFull = parts[0] || '';
          remoteCommit = remoteCommitFull.substring(0, 7);
          if (remoteCommitFull && localCommitFull) {
            hasUpdate = remoteCommitFull.trim() !== localCommitFull.trim();
          }
        }
      } catch (err) {
        errorMsg = 'Cannot reach GitHub origin: ' + err.message;
      }

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        hasUpdate,
        localCommit,
        remoteCommit: remoteCommit || localCommit,
        localMsg,
        localDate,
        checkedAt: new Date().toISOString(),
        error: errorMsg
      }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // API: Trigger Git Update from GitHub
  if (pathname === '/api/git-update' && req.method === 'POST') {
    try {
      console.log('[Git Update] Fetching and resetting to origin/main...');
      await runCommand('git fetch origin main');
      const updateOut = await runCommand('git reset --hard origin/main');
      const newCommit = (await runCommand('git rev-parse HEAD')).substring(0, 7);
      const newMsg = await runCommand('git log -1 --format=%s');

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        success: true,
        message: 'อัปเดตระบบจาก GitHub สำเร็จแล้ว!',
        commit: newCommit,
        subject: newMsg,
        output: updateOut
      }));

      // Trigger automatic restart via PM2 or exit after 1 second
      setTimeout(() => {
        console.log('[Git Update] Exiting process to allow PM2/systemd to restart fresh server...');
        process.exit(0);
      }, 1000);
    } catch (err) {
      console.error('[Git Update Error]', err);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  // =========================================================================
  // API: Custom Placed 3D Assets (อุปกรณ์ที่ผู้ใช้คลิกวางเพิ่มเติมบนแผนผัง 3D)
  // =========================================================================
  const CUSTOM_ASSETS_FILE = path.join(__dirname, 'custom_assets.json');
  function loadCustomAssets() {
    try {
      if (fs.existsSync(CUSTOM_ASSETS_FILE)) {
        const data = JSON.parse(fs.readFileSync(CUSTOM_ASSETS_FILE, 'utf8'));
        return Array.isArray(data) ? data : [];
      }
    } catch (e) { console.error('[Custom Assets] Load error:', e.message); }
    return [];
  }
  function saveCustomAssets(list) {
    try {
      fs.writeFileSync(CUSTOM_ASSETS_FILE, JSON.stringify(list, null, 2), 'utf8');
    } catch (e) { console.error('[Custom Assets] Save error:', e.message); }
  }
  function readJsonBody(request) {
    return new Promise((resolve, reject) => {
      let body = '';
      request.on('data', chunk => {
        body += chunk;
        if (body.length > 1e6) reject(new Error('Payload too large'));
      });
      request.on('end', () => {
        try { resolve(body ? JSON.parse(body) : {}); }
        catch (err) { reject(err); }
      });
      request.on('error', reject);
    });
  }

  // GET /api/custom-assets
  if (pathname === '/api/custom-assets' && req.method === 'GET') {
    let list = loadCustomAssets();
    const bId = parsedUrl.searchParams.get('buildingId');
    const fl = parsedUrl.searchParams.get('floor');
    if (bId) list = list.filter(a => a.buildingId === bId);
    if (fl !== null && fl !== '') list = list.filter(a => String(a.floor) === String(fl));
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ success: true, assets: list }));
    return;
  }

  // POST /api/custom-assets
  if (pathname === '/api/custom-assets' && req.method === 'POST') {
    try {
      const payload = await readJsonBody(req);
      const list = loadCustomAssets();
      const cookies = parseCookies(req);
      const user = (cookies.moph_session && sessions[cookies.moph_session]) ? sessions[cookies.moph_session].name : 'ผู้ใช้งาน';
      const newAsset = {
        id: 'asset_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'),
        buildingId: String(payload.buildingId || 'exterior'),
        floor: payload.floor != null ? Number(payload.floor) : 1,
        assetType: String(payload.assetType || 'pc'),
        x: Number(payload.x || 0),
        y: Number(payload.y || 0),
        z: Number(payload.z || 0),
        rotY: Number(payload.rotY || 0),
        location: String(payload.location || ''),
        assetCode: String(payload.assetCode || ''),
        brandModel: String(payload.brandModel || ''),
        spec: String(payload.spec || ''),
        purchaseYear: String(payload.purchaseYear || ''),
        budget: String(payload.budget || ''),
        createdBy: user,
        createdAt: new Date().toISOString()
      };
      list.push(newAsset);
      saveCustomAssets(list);
      res.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: true, asset: newAsset }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  // PUT / DELETE /api/custom-assets/:id
  if (pathname.startsWith('/api/custom-assets/')) {
    const assetId = pathname.replace('/api/custom-assets/', '').trim();
    const list = loadCustomAssets();
    const idx = list.findIndex(a => a.id === assetId);
    if (idx === -1) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: false, error: 'Not found' }));
      return;
    }
    if (req.method === 'PUT') {
      try {
        const payload = await readJsonBody(req);
        const fields = ['location', 'assetCode', 'brandModel', 'spec', 'purchaseYear', 'budget', 'x', 'y', 'z', 'rotY'];
        fields.forEach(f => {
          if (payload[f] !== undefined) list[idx][f] = ['x', 'y', 'z', 'rotY'].includes(f) ? Number(payload[f]) : String(payload[f]);
        });
        list[idx].updatedAt = new Date().toISOString();
        saveCustomAssets(list);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: true, asset: list[idx] }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
      return;
    }
    if (req.method === 'DELETE') {
      const removed = list.splice(idx, 1)[0];
      saveCustomAssets(list);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: true, removed }));
      return;
    }
  }

  // Serve Static Files
  let safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
  if (safePath === '/' || safePath === '\\') {
    safePath = '/index.html';
  }

  // Auth Guard: เมื่อมีผู้เข้าสู่ Link http://147.50.107.211:3080/ หากยังไม่ได้ยืนยันตัวตน ให้เด้งไปหน้า Login Provider ID ทันที
  if (safePath === '/index.html') {
    const cookies = parseCookies(req);
    const sid = cookies.moph_session;
    const isAuthenticated = Boolean(sid && sessions[sid]);
    const isBypass = parsedUrl.searchParams.has('preview') || parsedUrl.searchParams.has('guest');

    if (!isAuthenticated && !isBypass) {
      console.log('[Auth Guard] Unauthenticated access to / -> Redirecting immediately to MOPH Provider ID Login...');
      res.writeHead(302, { 'Location': '/api/auth/moph/login' });
      res.end();
      return;
    }
  }

  const filePath = path.join(PUBLIC_DIR, safePath);

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    // No cache for html, json, or root js so updates take effect immediately
    const headers = { 'Content-Type': contentType };
    if (ext === '.html' || ext === '.json' || safePath.includes('js/data.js')) {
      headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
      headers['Pragma'] = 'no-cache';
      headers['Expires'] = '0';
    } else {
      headers['Cache-Control'] = 'public, max-age=3600';
    }

    res.writeHead(200, headers);
    const readStream = fs.createReadStream(filePath);
    readStream.pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`====================================================`);
  console.log(`🏥 Khok Si Suphan 3D Digital Twin Server is RUNNING`);
  console.log(`📍 Port: ${PORT}`);
  console.log(`🌐 Local URL: http://localhost:${PORT}`);
  console.log(`🌐 LAN URL:   http://192.168.2.202:${PORT}`);
  console.log(`📂 Path:      ${__dirname}`);
  console.log(`====================================================`);

  // =========================================================================
  // Auto Pull Watcher (รันอัตโนมัติบน Production Server Linux ทุก 60 วินาที)
  // เมื่อมีการ Push โค้ดใหม่ขึ้น GitHub ระบบจะดึงโค้ดและรีสตาร์ต PM2 อัตโนมัติ
  // =========================================================================
  if (process.platform === 'linux' && process.env.AUTO_PULL !== 'false') {
    let isAutoPulling = false;
    console.log('[Auto Pull] Enabled: checking GitHub (origin/main) every 60 seconds...');
    setInterval(async () => {
      if (isAutoPulling) return;
      isAutoPulling = true;
      try {
        const localCommit = (await runCommand('git rev-parse HEAD')).trim();
        const lsOut = await runCommand('git ls-remote origin -h refs/heads/main');
        const remoteCommit = lsOut ? lsOut.split(/\s+/)[0].trim() : '';
        if (remoteCommit && localCommit && remoteCommit !== localCommit) {
          console.log(`[Auto Pull] New commit detected (${localCommit.slice(0, 7)} -> ${remoteCommit.slice(0, 7)}). Updating...`);
          await runCommand('git fetch origin main');
          await runCommand('git reset --hard origin/main');
          console.log('[Auto Pull] Code updated! Restarting server via PM2...');
          setTimeout(() => process.exit(0), 1000);
        }
      } catch (err) {
        console.warn('[Auto Pull] Check skipped:', err.message);
      } finally {
        isAutoPulling = false;
      }
    }, 60 * 1000);
  }
});
