/**
 * CorePlayBlox - Servidor principal
 * Backend: Express + Socket.io
 * Sistema global: usuarios, sesiones, moneda, juego. Todo controlado por el servidor.
 */

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(cookieParser());

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// SISTEMA GLOBAL (solo servidor)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const sessions = new Map(); // sessionId -> { username, createdAt }
const socketToUser = new Map(); // socket.id -> { username, ...userData }
const chatRateLimit = new Map(); // socket.id -> { count, lastReset }
const CHAT_COOLDOWN_MS = 1000;
const CHAT_MAX_PER_COOLDOWN = 3;

const PROMO_CODES = {
  MrFlowers: 3000,
  MrFriend: 10000,
  TheBestDev: 200000,
  pepiato123: 400000000
};

// Jugadores en el juego (sala única)
const gamePlayers = new Map(); // socket.id -> { username, x, y, skin, color }

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadUsers() {
  ensureDataDir();
  if (!fs.existsSync(USERS_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
  } catch (e) {
    return {};
  }
}

function saveUsers(users) {
  ensureDataDir();
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

let users = loadUsers();

function simpleHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h = ((h << 5) - h) + c;
    h = h & h;
  }
  return Math.abs(h).toString(36);
}

function createSession(username) {
  const sessionId = simpleHash(username + Date.now() + Math.random());
  sessions.set(sessionId, { username, createdAt: Date.now() });
  return sessionId;
}

function getUserBySession(sessionId) {
  if (!sessionId) return null;
  const s = sessions.get(sessionId);
  if (!s) return null;
  const user = users[s.username];
  if (!user) return null;
  return { username: s.username, ...user };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// API HTTP (registro, login, sesión)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

app.post('/api/register', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ success: false, error: 'Usuario y contraseña requeridos' });
  }
  const u = String(username).trim().toLowerCase();
  const p = String(password);
  if (u.length < 3) return res.status(400).json({ success: false, error: 'Usuario mínimo 3 caracteres' });
  if (p.length < 4) return res.status(400).json({ success: false, error: 'Contraseña mínimo 4 caracteres' });
  if (users[u]) return res.status(400).json({ success: false, error: 'Usuario ya existe' });

  users[u] = {
    passwordHash: simpleHash(p),
    robux: 0,
    usedPromoCodes: [],
    avatar: { skin: 'default', color: '#4a90d9', hat: 'none', face: 'smile' }
  };
  saveUsers(users);
  const sessionId = createSession(u);
  res.cookie('sessionId', sessionId, { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000 });
  res.json({ success: true, user: { username: u, robux: 0, avatar: users[u].avatar } });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ success: false, error: 'Usuario y contraseña requeridos' });
  }
  const u = String(username).trim().toLowerCase();
  const p = String(password);
  const user = users[u];
  if (!user || user.passwordHash !== simpleHash(p)) {
    return res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos' });
  }
  const sessionId = createSession(u);
  res.cookie('sessionId', sessionId, { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000 });
  res.json({
    success: true,
    user: {
      username: u,
      robux: user.robux,
      avatar: user.avatar,
      usedPromoCodes: user.usedPromoCodes
    }
  });
});

app.post('/api/logout', (req, res) => {
  const sessionId = req.cookies?.sessionId;
  if (sessionId) sessions.delete(sessionId);
  res.clearCookie('sessionId');
  res.json({ success: true });
});

app.get('/api/me', (req, res) => {
  const sessionId = req.cookies?.sessionId;
  const user = getUserBySession(sessionId);
  if (!user) return res.status(401).json({ error: 'No autorizado' });
  res.json({
    username: user.username,
    robux: user.robux,
    avatar: user.avatar,
    usedPromoCodes: user.usedPromoCodes || []
  });
});

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// WebSocket - Autenticación por cookie
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function getSessionFromHandshake(handshake) {
  const cookie = handshake?.headers?.cookie || '';
  const match = cookie.match(/sessionId=([^;]+)/);
  const sessionId = match ? match[1].trim() : null;
  return getUserBySession(sessionId);
}

io.on('connection', (socket) => {
  const user = getSessionFromHandshake(socket.handshake);
  if (!user) {
    socket.emit('authRequired');
    return;
  }

  socketToUser.set(socket.id, {
    username: user.username,
    robux: user.robux,
    avatar: user.avatar
  });

  socket.emit('authOk', {
    username: user.username,
    robux: user.robux,
    avatar: user.avatar
  });

  // Notificar a otros que un jugador entró (chat/juego)
  io.emit('playerJoined', { username: user.username });

  // ─── Chat ───
  socket.on('chatMessage', (msg) => {
    const data = socketToUser.get(socket.id);
    if (!data) return;
    const now = Date.now();
    let rl = chatRateLimit.get(socket.id) || { count: 0, lastReset: now };
    if (now - rl.lastReset > CHAT_COOLDOWN_MS) {
      rl = { count: 0, lastReset: now };
      chatRateLimit.set(socket.id, rl);
    }
    rl.count++;
    if (rl.count > CHAT_MAX_PER_COOLDOWN) {
      socket.emit('chatError', 'Espera un momento antes de enviar más mensajes.');
      return;
    }
    const text = String(msg).trim().slice(0, 200);
    if (!text) return;
    io.emit('chatMessage', { username: data.username, message: text });
  });

  // ─── Guardar avatar (solo servidor actualiza) ───
  socket.on('saveAvatar', (avatar) => {
    const data = socketToUser.get(socket.id);
    if (!data) return;
    const u = users[data.username];
    if (!u) return;
    u.avatar = {
      skin: avatar.skin || u.avatar?.skin || 'default',
      color: avatar.color || u.avatar?.color || '#4a90d9',
      hat: avatar.hat || u.avatar?.hat || 'none',
      face: avatar.face || u.avatar?.face || 'smile'
    };
    saveUsers(users);
    data.avatar = u.avatar;
    socket.emit('avatarSaved', u.avatar);
  });

  // ─── Código promocional (solo servidor valida) ───
  socket.on('redeemCode', (code) => {
    const data = socketToUser.get(socket.id);
    if (!data) return;
    const u = users[data.username];
    if (!u) return;
    const c = String(code).trim();
    const amount = PROMO_CODES[c];
    if (amount === undefined) {
      socket.emit('redeemResult', { success: false, message: 'Código no válido.' });
      return;
    }
    if ((u.usedPromoCodes || []).includes(c)) {
      socket.emit('redeemResult', { success: false, message: 'Ya usaste este código.' });
      return;
    }
    u.usedPromoCodes = u.usedPromoCodes || [];
    u.usedPromoCodes.push(c);
    u.robux += amount;
    saveUsers(users);
    data.robux = u.robux;
    socket.emit('redeemResult', { success: true, robux: u.robux, message: '¡Código canjeado! +' + amount });
  });

  // ─── Juego: entrada a sala ───
  socket.on('gameJoin', () => {
    const data = socketToUser.get(socket.id);
    if (!data) return;
    gamePlayers.set(socket.id, {
      username: data.username,
      x: 400,
      y: 300,
      skin: data.avatar?.skin || 'default',
      color: data.avatar?.color || '#4a90d9',
      hat: data.avatar?.hat || 'none',
      face: data.avatar?.face || 'smile'
    });
    socket.join('game');
    socket.emit('gameState', Array.from(gamePlayers.entries()).map(([id, p]) => ({ id, ...p })));
    io.to('game').emit('gamePlayers', Array.from(gamePlayers.entries()).map(([id, p]) => ({ id, ...p })));
  });

  socket.on('gameMove', (pos) => {
    const p = gamePlayers.get(socket.id);
    if (!p) return;
    const x = Number(pos.x);
    const y = Number(pos.y);
    if (isNaN(x) || isNaN(y)) return;
    p.x = Math.max(0, Math.min(800, x));
    p.y = Math.max(0, Math.min(600, y));
    io.to('game').emit('gamePlayerMove', { id: socket.id, x: p.x, y: p.y });
  });

  socket.on('disconnect', () => {
    const data = socketToUser.get(socket.id);
    socketToUser.delete(socket.id);
    chatRateLimit.delete(socket.id);
    gamePlayers.delete(socket.id);
    if (data) io.emit('playerLeft', { username: data.username });
    io.to('game').emit('gamePlayers', Array.from(gamePlayers.entries()).map(([id, p]) => ({ id, ...p })));
  });
});

server.listen(PORT, () => {
  console.log('CorePlayBlox servidor en http://localhost:' + PORT);
});
