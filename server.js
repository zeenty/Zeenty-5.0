/**
 * REMIX LAB – serwer (czysty Node.js)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3847;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function uuid() { return crypto.randomUUID(); }

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(salt + ':' + key.toString('hex'));
    });
  });
}

function verifyPassword(password, stored) {
  return new Promise((resolve, reject) => {
    const [salt, key] = stored.split(':');
    if (!salt || !key) return resolve(false);
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) reject(err);
      else resolve(derived.toString('hex') === key);
    });
  });
}


function loadDb() {
  try {
    if (fs.existsSync(DB_FILE)) return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) { console.error('DB read', e.message); }
  return { users: [], sessions: {}, data: {} };
}

function saveDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function userData(db, userId) {
  if (!db.data[userId]) {
    db.data[userId] = { releases: [], creators: [], messages: [], contractStatus: 'none', publisher: {} };
  }
  return db.data[userId];
}

function publicUser(u) {
  return { id: u.id, username: u.username, displayName: u.displayName, email: u.email || '', role: u.role, createdAt: u.createdAt };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  });
  res.end(body);
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
  };
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

function getToken(req) {
  return (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
}

function authUser(req) {
  const token = getToken(req);
  if (!token) return null;
  const db = loadDb();
  const session = db.sessions[token];
  if (!session) return null;
  const user = db.users.find(u => u.id === session.userId);
  if (!user) return null;
  return { db, token, user };
}

async function handleApi(req, res, method, pathname) {
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    });
    return res.end();
  }

  try {
    if (method === 'POST' && pathname === '/api/register') {
      const body = await readBody(req);
      const username = String(body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      const displayName = String(body.displayName || '').trim() || username;
      const email = String(body.email || '').trim().toLowerCase();
      if (!username || username.length < 3) return send(res, 400, { error: 'Login min. 3 znaki' });
      if (password.length < 6) return send(res, 400, { error: 'Hasło min. 6 znaków' });
      const db = loadDb();
      if (db.users.some(u => u.username === username)) return send(res, 400, { error: 'Ten login jest już zajęty' });
      const isFirst = db.users.length === 0;
      const hash = await hashPassword(password);
      const user = {
        id: uuid(), username, displayName, email, passwordHash: hash,
        role: isFirst ? 'admin' : 'member', createdAt: new Date().toISOString(),
      };
      db.users.push(user);
      const ud = userData(db, user.id);
      ud.messages.push({
        id: uuid(), date: new Date().toISOString(),
        title: isFirst ? 'Konto administratora utworzone' : 'Witaj w REMIX LAB',
        body: isFirst
          ? 'Jesteś administratorem. Zatwierdzasz kontrakty i wydania.'
          : 'Podpisz umowę – admin musi ją zatwierdzić przed publikacją.',
      });
      const token = uuid();
      db.sessions[token] = { userId: user.id, createdAt: new Date().toISOString() };
      saveDb(db);
      return send(res, 200, { token, user: publicUser(user) });
    }

    if (method === 'POST' && pathname === '/api/login') {
      const body = await readBody(req);
      const username = String(body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      const db = loadDb();
      const user = db.users.find(u => u.username === username);
      if (!user) return send(res, 401, { error: 'Nieprawidłowy login lub hasło' });
      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) return send(res, 401, { error: 'Nieprawidłowy login lub hasło' });
      const token = uuid();
      db.sessions[token] = { userId: user.id, createdAt: new Date().toISOString() };
      saveDb(db);
      return send(res, 200, { token, user: publicUser(user) });
    }

    const auth = authUser(req);
    if (!auth && pathname.startsWith('/api/')) return send(res, 401, { error: 'Wymagane logowanie' });

    if (method === 'POST' && pathname === '/api/logout') {
      delete auth.db.sessions[auth.token];
      saveDb(auth.db);
      return send(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/me') {
      const ud = userData(auth.db, auth.user.id);
      return send(res, 200, { user: publicUser(auth.user), contractStatus: ud.contractStatus || 'none' });
    }

    if (method === 'GET' && pathname === '/api/dashboard') {
      const ud = userData(auth.db, auth.user.id);
      let pendingContracts = 0, pendingReleases = 0;
      if (auth.user.role === 'admin') {
        auth.db.users.forEach(u => {
          if (u.role === 'admin') return;
          const d = userData(auth.db, u.id);
          if (d.contractStatus === 'pending') pendingContracts++;
          (d.releases || []).forEach(r => { if (r.status === 'Oczekuje') pendingReleases++; });
        });
      }
      return send(res, 200, {
        user: publicUser(auth.user),
        contractStatus: ud.contractStatus || 'none',
        releasesCount: (ud.releases || []).length,
        creatorsCount: (ud.creators || []).length,
        messages: (ud.messages || []).slice(0, 5),
        pendingContracts, pendingReleases,
      });
    }

    if (method === 'GET' && pathname === '/api/contract') {
      const ud = userData(auth.db, auth.user.id);
      return send(res, 200, { status: ud.contractStatus || 'none', submittedAt: ud.contractSubmittedAt || null });
    }

    if (method === 'POST' && pathname === '/api/contract/sign') {
      const ud = userData(auth.db, auth.user.id);
      const status = auth.user.role === 'admin' ? 'active' : 'pending';
      ud.contractStatus = status;
      ud.contractSubmittedAt = new Date().toISOString();
      ud.messages = ud.messages || [];
      ud.messages.unshift({
        id: uuid(), date: new Date().toISOString(),
        title: status === 'active' ? 'Umowa aktywna' : 'Umowa wysłana do zatwierdzenia',
        body: status === 'active' ? 'Twoja umowa jest aktywna.' : 'Czeka na zatwierdzenie przez administratora.',
      });
      saveDb(auth.db);
      return send(res, 200, { status });
    }

    if (method === 'POST' && pathname === '/api/contract/terminate') {
      const ud = userData(auth.db, auth.user.id);
      ud.contractStatus = 'none';
      ud.messages = ud.messages || [];
      ud.messages.unshift({ id: uuid(), date: new Date().toISOString(), title: 'Umowa wypowiedziana', body: 'Podpisz ponownie.' });
      saveDb(auth.db);
      return send(res, 200, { status: 'none' });
    }

    if (method === 'GET' && pathname === '/api/releases') {
      return send(res, 200, { releases: userData(auth.db, auth.user.id).releases || [] });
    }

    const releaseOne = pathname.match(/^\/api\/releases\/([^/]+)$/);
    if (method === 'GET' && releaseOne) {
      const r = (userData(auth.db, auth.user.id).releases || []).find(x => x.id === releaseOne[1]);
      if (!r) return send(res, 404, { error: 'Nie znaleziono' });
      return send(res, 200, { release: r });
    }

    if (method === 'POST' && pathname === '/api/releases') {
      const body = await readBody(req);
      const ud = userData(auth.db, auth.user.id);
      const title = String(body.title || '').trim();
      if (!title) return send(res, 400, { error: 'Podaj tytuł' });
      const publish = !!body.submit;
      if (publish) {
        if (!body.rightsDeclared) return send(res, 400, { error: 'Wymagane oświadczenie o prawach' });
        if (ud.contractStatus !== 'active') {
          return send(res, 403, { error: ud.contractStatus === 'pending' ? 'Umowa czeka na admina' : 'Najpierw podpisz umowę' });
        }
      }
      const release = {
        id: uuid(), title,
        version: String(body.version || '').trim(),
        releaseDate: body.releaseDate || null,
        genre: String(body.genre || '').trim(),
        type: body.type || 'Single',
        pLine: String(body.pLine || '').trim(),
        cLine: String(body.cLine || '').trim(),
        platforms: { tiktok: !!body.platforms?.tiktok, youtube: !!body.platforms?.youtube, soundcloud: !!body.platforms?.soundcloud },
        status: publish ? 'Oczekuje' : 'Draft',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        submittedAt: publish ? new Date().toISOString() : null,
      };
      ud.releases = ud.releases || [];
      ud.releases.unshift(release);
      if (publish) {
        ud.messages = ud.messages || [];
        ud.messages.unshift({ id: uuid(), date: new Date().toISOString(), title: 'Wydanie wysłane do zatwierdzenia', body: '„' + release.title + '” czeka na admina.' });
      }
      saveDb(auth.db);
      return send(res, 200, { release });
    }

    if (method === 'PUT' && releaseOne) {
      const body = await readBody(req);
      const ud = userData(auth.db, auth.user.id);
      const idx = (ud.releases || []).findIndex(x => x.id === releaseOne[1]);
      if (idx < 0) return send(res, 404, { error: 'Nie znaleziono' });
      const title = String(body.title || '').trim();
      if (!title) return send(res, 400, { error: 'Podaj tytuł' });
      const publish = !!body.submit;
      if (publish) {
        if (!body.rightsDeclared) return send(res, 400, { error: 'Wymagane oświadczenie o prawach' });
        if (ud.contractStatus !== 'active') return send(res, 403, { error: 'Umowa musi być aktywna' });
      }
      const prev = ud.releases[idx];
      const release = {
        ...prev, title,
        version: String(body.version || '').trim(),
        releaseDate: body.releaseDate || null,
        genre: String(body.genre || '').trim(),
        type: body.type || 'Single',
        pLine: String(body.pLine || '').trim(),
        cLine: String(body.cLine || '').trim(),
        platforms: { tiktok: !!body.platforms?.tiktok, youtube: !!body.platforms?.youtube, soundcloud: !!body.platforms?.soundcloud },
        status: publish ? 'Oczekuje' : 'Draft',
        updatedAt: new Date().toISOString(),
        submittedAt: publish ? new Date().toISOString() : prev.submittedAt,
      };
      ud.releases[idx] = release;
      if (publish) {
        ud.messages = ud.messages || [];
        ud.messages.unshift({ id: uuid(), date: new Date().toISOString(), title: 'Wydanie wysłane do zatwierdzenia', body: '„' + release.title + '” czeka na admina.' });
      }
      saveDb(auth.db);
      return send(res, 200, { release });
    }

    if (method === 'DELETE' && releaseOne) {
      const ud = userData(auth.db, auth.user.id);
      ud.releases = (ud.releases || []).filter(x => x.id !== releaseOne[1]);
      saveDb(auth.db);
      return send(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/creators') {
      return send(res, 200, { creators: userData(auth.db, auth.user.id).creators || [] });
    }

    if (method === 'POST' && pathname === '/api/creators') {
      const body = await readBody(req);
      const name = String(body.name || '').trim();
      if (!name) return send(res, 400, { error: 'Podaj nazwę' });
      const role = String(body.role || 'Twórca').trim();
      const ud = userData(auth.db, auth.user.id);
      const c = { id: uuid(), name, role };
      ud.creators = ud.creators || [];
      ud.creators.push(c);
      saveDb(auth.db);
      return send(res, 200, { creator: c });
    }

    const creatorOne = pathname.match(/^\/api\/creators\/([^/]+)$/);
    if (method === 'DELETE' && creatorOne) {
      const ud = userData(auth.db, auth.user.id);
      ud.creators = (ud.creators || []).filter(c => c.id !== creatorOne[1]);
      saveDb(auth.db);
      return send(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/messages') {
      return send(res, 200, { messages: userData(auth.db, auth.user.id).messages || [] });
    }

    if (method === 'GET' && pathname === '/api/publisher') {
      const ud = userData(auth.db, auth.user.id);
      return send(res, 200, { user: publicUser(auth.user), publisher: ud.publisher || {}, contractStatus: ud.contractStatus || 'none' });
    }

    if (method === 'PUT' && pathname === '/api/publisher') {
      const body = await readBody(req);
      const ud = userData(auth.db, auth.user.id);
      ud.publisher = { name: String(body.name || '').trim(), web: String(body.web || '').trim() };
      saveDb(auth.db);
      return send(res, 200, { publisher: ud.publisher });
    }

    if (pathname.startsWith('/api/admin/') && auth.user.role !== 'admin') {
      return send(res, 403, { error: 'Tylko administrator' });
    }

    if (method === 'GET' && pathname === '/api/admin/queue') {
      const contracts = [], releases = [];
      auth.db.users.forEach(u => {
        const d = userData(auth.db, u.id);
        if (u.role !== 'admin' && d.contractStatus === 'pending') {
          contracts.push({ userId: u.id, username: u.username, displayName: u.displayName, submittedAt: d.contractSubmittedAt || u.createdAt });
        }
        (d.releases || []).forEach(r => {
          if (r.status === 'Oczekuje') releases.push({ ...r, ownerId: u.id, ownerName: u.displayName || u.username });
        });
      });
      return send(res, 200, { contracts, releases });
    }

    const contractApprove = pathname.match(/^\/api\/admin\/contract\/([^/]+)\/approve$/);
    if (method === 'POST' && contractApprove) {
      const u = auth.db.users.find(x => x.id === contractApprove[1]);
      if (!u) return send(res, 404, { error: 'Użytkownik nie istnieje' });
      const d = userData(auth.db, u.id);
      d.contractStatus = 'active';
      d.messages = d.messages || [];
      d.messages.unshift({ id: uuid(), date: new Date().toISOString(), title: 'Umowa zatwierdzona', body: 'Administrator zaakceptował umowę.' });
      saveDb(auth.db);
      return send(res, 200, { ok: true });
    }

    const contractReject = pathname.match(/^\/api\/admin\/contract\/([^/]+)\/reject$/);
    if (method === 'POST' && contractReject) {
      const u = auth.db.users.find(x => x.id === contractReject[1]);
      if (!u) return send(res, 404, { error: 'Użytkownik nie istnieje' });
      const d = userData(auth.db, u.id);
      d.contractStatus = 'none';
      d.messages = d.messages || [];
      d.messages.unshift({ id: uuid(), date: new Date().toISOString(), title: 'Umowa odrzucona', body: 'Podpisz ponownie.' });
      saveDb(auth.db);
      return send(res, 200, { ok: true });
    }

    const relApprove = pathname.match(/^\/api\/admin\/release\/([^/]+)\/([^/]+)\/approve$/);
    if (method === 'POST' && relApprove) {
      const d = userData(auth.db, relApprove[1]);
      const idx = (d.releases || []).findIndex(r => r.id === relApprove[2]);
      if (idx < 0) return send(res, 404, { error: 'Wydanie nie istnieje' });
      d.releases[idx].status = 'Opublikowane';
      d.releases[idx].approvedAt = new Date().toISOString();
      d.messages = d.messages || [];
      d.messages.unshift({ id: uuid(), date: new Date().toISOString(), title: 'Wydanie opublikowane', body: '„' + d.releases[idx].title + '” zatwierdzone.' });
      saveDb(auth.db);
      return send(res, 200, { ok: true });
    }

    const relReject = pathname.match(/^\/api\/admin\/release\/([^/]+)\/([^/]+)\/reject$/);
    if (method === 'POST' && relReject) {
      const d = userData(auth.db, relReject[1]);
      const idx = (d.releases || []).findIndex(r => r.id === relReject[2]);
      if (idx < 0) return send(res, 404, { error: 'Wydanie nie istnieje' });
      d.releases[idx].status = 'Odrzucone';
      d.messages = d.messages || [];
      d.messages.unshift({ id: uuid(), date: new Date().toISOString(), title: 'Wydanie odrzucone', body: '„' + d.releases[idx].title + '” odrzucone.' });
      saveDb(auth.db);
      return send(res, 200, { ok: true });
    }

    return send(res, 404, { error: 'Nie znaleziono endpointu' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: e.message || 'Błąd serwera' });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname;
  const method = req.method || 'GET';
  if (pathname.startsWith('/api/')) return handleApi(req, res, method, pathname);
  let filePath = path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(PUBLIC)) { res.writeHead(403); return res.end('Forbidden'); }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) filePath = path.join(PUBLIC, 'index.html');
  sendFile(res, filePath);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('REMIX LAB: http://localhost:' + PORT);
  console.log('Pierwsze konto = administrator.');
});
