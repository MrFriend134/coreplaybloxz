/**
 * CorePlayBlox - Cliente principal
 * Maneja: auth, menú, socket, chat, avatar, robux, juego multijugador
 */

(function () {
  'use strict';

  // ─── Estado global del cliente ───
  let currentUser = null;
  let socket = null;
  let gamePlayers = {}; // id -> { username, x, y, skin, color, hat, face }
  let myPlayerId = null;
  let gameLoopId = null;
  let keys = {};
  let localX = 400, localY = 300;
  let gameKeyDownHandler = null;
  let gameKeyUpHandler = null;
  const SPEED = 4;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => root.querySelectorAll(sel);

  // ─── Pantallas ───
  function showScreen(id) {
    $$('.screen').forEach(el => el.classList.remove('active'));
    const screen = $(`#${id}`);
    if (screen) screen.classList.add('active');
  }

  function showSection(sectionId) {
    $$('.content-section').forEach(el => el.classList.remove('active'));
    $$('.nav-btn').forEach(el => el.classList.remove('active'));
    const section = $(`#section-${sectionId}`);
    const btn = $(`.nav-btn[data-section="${sectionId}"]`);
    if (section) section.classList.add('active');
    if (btn) btn.classList.add('active');
  }

  // ─── Auth: comprobar sesión al cargar ───
  async function checkSession() {
    try {
      const res = await fetch('/api/me', { credentials: 'include' });
      if (res.ok) {
        const user = await res.json();
        setUser(user);
        showScreen('main-screen');
        showSection('games');
        connectSocket();
        return true;
      }
    } catch (e) {
      console.warn('No sesión:', e);
    }
    showScreen('auth-screen');
    return false;
  }

  function setUser(user) {
    currentUser = user;
    $('#header-username').textContent = user.username || '';
    $('#header-robux').textContent = (user.robux ?? 0).toLocaleString();
    $('#robux-balance').textContent = (user.robux ?? 0).toLocaleString();
    $('#settings-username').textContent = user.username || '';
    if (user.avatar) renderAvatarPreview(user.avatar);
  }

  // ─── Tabs login/registro ───
  function initAuthTabs() {
    $$('#auth-tabs .auth-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        $$('#auth-tabs .auth-tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        $('#login-form').classList.toggle('hidden', tab !== 'login');
        $('#register-form').classList.toggle('hidden', tab !== 'register');
        $('#auth-error').textContent = '';
        $('#register-error').textContent = '';
      });
    });
  }

  // ─── Login ───
  function initLogin() {
    const form = $('#login-form');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = $('#login-username').value.trim();
      const password = $('#login-password').value;
      const errEl = $('#auth-error');
      const submitBtn = form.querySelector('button[type="submit"]');
      errEl.textContent = '';
      submitBtn.disabled = true;
      try {
        const res = await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ username, password })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          setUser(data.user);
          showScreen('main-screen');
          showSection('games');
          connectSocket();
          return;
        }
        errEl.textContent = data.error || 'Error al iniciar sesión';
      } catch (err) {
        errEl.textContent = 'Error de conexión. ¿Está el servidor en marcha?';
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  // ─── Registro ───
  function initRegister() {
    const form = $('#register-form');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = $('#register-username').value.trim().toLowerCase();
      const password = $('#register-password').value;
      const errEl = $('#register-error');
      const submitBtn = form.querySelector('button[type="submit"]');
      errEl.textContent = '';
      submitBtn.disabled = true;
      try {
        const res = await fetch('/api/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ username, password })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          setUser(data.user);
          showScreen('main-screen');
          showSection('games');
          connectSocket();
          return;
        }
        errEl.textContent = data.error || 'Error al registrarse';
      } catch (err) {
        errEl.textContent = 'Error de conexión. ¿Está el servidor en marcha?';
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  // ─── Logout ───
  function initLogout() {
    $('#btn-logout')?.addEventListener('click', async () => {
      await fetch('/api/logout', { method: 'POST', credentials: 'include' });
      if (socket) socket.disconnect();
      socket = null;
      currentUser = null;
      showScreen('auth-screen');
    });
  }

  // ─── Socket ───
  function connectSocket() {
    if (socket) return;
    socket = io({ withCredentials: true });
    socket.on('connect', () => {});
    socket.on('authRequired', () => {});
    socket.on('authOk', (user) => {
      if (user.robux !== undefined) {
        currentUser.robux = user.robux;
        $('#header-robux').textContent = user.robux.toLocaleString();
        $('#robux-balance').textContent = user.robux.toLocaleString();
      }
      if (user.avatar) currentUser.avatar = user.avatar;
    });
    socket.on('playerJoined', (data) => {
      addChatSystemMessage(data.username + ' se unió.');
    });
    socket.on('playerLeft', (data) => {
      addChatSystemMessage(data.username + ' se fue.');
    });
    socket.on('chatMessage', (data) => {
      appendChatMessage(data.username, data.message);
    });
    socket.on('chatError', (msg) => {
      const el = $('#chat-error');
      if (el) el.textContent = msg;
    });
    socket.on('avatarSaved', (avatar) => {
      if (currentUser) currentUser.avatar = avatar;
      renderAvatarPreview(avatar);
    });
    socket.on('redeemResult', (data) => {
      const el = $('#promo-result');
      if (!el) return;
      el.textContent = data.message || '';
      el.classList.remove('success', 'fail');
      el.classList.add(data.success ? 'success' : 'fail');
      if (data.success && data.robux !== undefined) {
        currentUser.robux = data.robux;
        $('#header-robux').textContent = data.robux.toLocaleString();
        $('#robux-balance').textContent = data.robux.toLocaleString();
      }
    });
    socket.on('gameState', (players) => {
      gamePlayers = {};
      players.forEach(p => { gamePlayers[p.id] = p; });
    });
    socket.on('gamePlayers', (players) => {
      gamePlayers = {};
      players.forEach(p => { gamePlayers[p.id] = p; });
    });
    socket.on('gamePlayerMove', (data) => {
      if (gamePlayers[data.id]) {
        gamePlayers[data.id].x = data.x;
        gamePlayers[data.id].y = data.y;
      }
    });
  }

  // ─── Navegación menú ───
  function initNav() {
    $$('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const section = btn.dataset.section;
        if (section) {
          showSection(section);
          if (section === 'avatar' && currentUser?.avatar) {
            const a = currentUser.avatar;
            const skinEl = $('#avatar-skin'), colorEl = $('#avatar-color'), hatEl = $('#avatar-hat'), faceEl = $('#avatar-face');
            if (skinEl) skinEl.value = a.skin || 'default';
            if (colorEl) colorEl.value = a.color || '#4a90d9';
            if (hatEl) hatEl.value = a.hat || 'none';
            if (faceEl) faceEl.value = a.face || 'smile';
            renderAvatarPreview(getAvatarFromForm());
          }
        }
      });
    });
  }

  // ─── Chat ───
  function addChatSystemMessage(text) {
    const wrap = $('#chat-messages');
    if (!wrap) return;
    const div = document.createElement('div');
    div.className = 'chat-message system';
    div.innerHTML = '<span class="sender">Sistema</span>' + escapeHtml(text);
    wrap.appendChild(div);
    wrap.scrollTop = wrap.scrollHeight;
  }

  function appendChatMessage(username, message) {
    const wrap = $('#chat-messages');
    if (!wrap) return;
    const div = document.createElement('div');
    div.className = 'chat-message';
    div.innerHTML = '<span class="sender">' + escapeHtml(username) + '</span>' + escapeHtml(message);
    wrap.appendChild(div);
    wrap.scrollTop = wrap.scrollHeight;
  }

  function escapeHtml(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  function initChat() {
    const input = $('#chat-input');
    const sendBtn = $('#chat-send');
    const errEl = $('#chat-error');
    function send() {
      const text = input?.value?.trim();
      if (!text || !socket) return;
      socket.emit('chatMessage', text);
      input.value = '';
      errEl.textContent = '';
    }
    sendBtn?.addEventListener('click', send);
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') send();
    });
  }

  // ─── Avatar ───
  function getAvatarFromForm() {
    return {
      skin: $('#avatar-skin')?.value || 'default',
      color: $('#avatar-color')?.value || '#4a90d9',
      hat: $('#avatar-hat')?.value || 'none',
      face: $('#avatar-face')?.value || 'smile'
    };
  }

  function renderAvatarPreview(avatar) {
    const canvas = $('#avatar-preview');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = 120, h = 160;
    ctx.clearRect(0, 0, w, h);
    const skin = avatar?.skin || 'default';
    const color = avatar?.color || '#4a90d9';
    const hat = avatar?.hat || 'none';
    const face = avatar?.face || 'smile';

    // Cuerpo (torso + piernas) – skins
    const skinFill = skin === 'dark' ? '#2d2d2d' : skin === 'light' ? '#f5deb3' : skin === 'neon' ? '#00ff88' : '#c9a86c';
    ctx.fillStyle = skinFill;
    ctx.beginPath();
    ctx.roundRect(35, 55, 50, 45, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(38, 100, 22, 55, 4);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(60, 100, 22, 55, 4);
    ctx.fill();

    // Camiseta (color)
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(36, 56, 48, 35, 5);
    ctx.fill();

    // Cabeza
    ctx.fillStyle = skinFill;
    ctx.beginPath();
    ctx.arc(60, 42, 22, 0, Math.PI * 2);
    ctx.fill();

    // Sombrero
    if (hat === 'cap') {
      ctx.fillStyle = '#333';
      ctx.beginPath();
      ctx.ellipse(60, 28, 24, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (hat === 'crown') {
      ctx.fillStyle = '#ffd700';
      ctx.beginPath();
      ctx.moveTo(45, 35); ctx.lineTo(52, 22); ctx.lineTo(60, 30); ctx.lineTo(68, 22); ctx.lineTo(75, 35);
      ctx.closePath();
      ctx.fill();
    } else if (hat === 'tophat') {
      ctx.fillStyle = '#1a1a1a';
      ctx.fillRect(42, 15, 36, 25);
      ctx.beginPath();
      ctx.ellipse(60, 15, 22, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ojos y boca (face)
    ctx.fillStyle = '#333';
    if (face === 'smile') {
      ctx.beginPath();
      ctx.arc(52, 40, 3, 0, Math.PI * 2);
      ctx.arc(68, 40, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(60, 48, 8, 0.2 * Math.PI, 0.8 * Math.PI);
      ctx.stroke();
    } else if (face === 'cool') {
      ctx.beginPath();
      ctx.arc(52, 39, 3, 0, Math.PI * 2);
      ctx.arc(68, 39, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(48, 52);
      ctx.lineTo(72, 52);
      ctx.stroke();
    } else if (face === 'wink') {
      ctx.beginPath();
      ctx.arc(52, 40, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(65, 40);
      ctx.lineTo(71, 44);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(60, 48, 8, 0.2 * Math.PI, 0.8 * Math.PI);
      ctx.stroke();
    }
  }

  function initAvatar() {
    const loadForm = () => {
      if (!currentUser?.avatar) return;
      const a = currentUser.avatar;
      const skinEl = $('#avatar-skin');
      const colorEl = $('#avatar-color');
      const hatEl = $('#avatar-hat');
      const faceEl = $('#avatar-face');
      if (skinEl) skinEl.value = a.skin || 'default';
      if (colorEl) colorEl.value = a.color || '#4a90d9';
      if (hatEl) hatEl.value = a.hat || 'none';
      if (faceEl) faceEl.value = a.face || 'smile';
    };
    $('#avatar-skin')?.addEventListener('change', () => renderAvatarPreview(getAvatarFromForm()));
    $('#avatar-color')?.addEventListener('input', () => renderAvatarPreview(getAvatarFromForm()));
    $('#avatar-hat')?.addEventListener('change', () => renderAvatarPreview(getAvatarFromForm()));
    $('#avatar-face')?.addEventListener('change', () => renderAvatarPreview(getAvatarFromForm()));
    $('#avatar-save')?.addEventListener('click', () => {
      const avatar = getAvatarFromForm();
      if (socket) socket.emit('saveAvatar', avatar);
    });
    if (currentUser?.avatar) loadForm();
  }

  // ─── Robux / códigos ───
  function initRobux() {
    $('#promo-redeem')?.addEventListener('click', () => {
      const input = $('#promo-input');
      const code = input?.value?.trim();
      if (!code || !socket) return;
      socket.emit('redeemCode', code);
      input.value = '';
    });
    $('#promo-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('#promo-redeem')?.click();
    });
  }

  // ─── Juego: Play y canvas ───
  function startGame() {
    showScreen('game-screen');
    const canvas = $('#game-canvas');
    if (!canvas || !socket) return;
    gamePlayers = {};
    myPlayerId = socket.id;
    localX = 400;
    localY = 300;
    socket.emit('gameJoin');

    // Teclado
    keys = {};
    gameKeyDownHandler = function (e) {
      keys[e.key] = true;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].indexOf(e.key) >= 0) e.preventDefault();
    };
    gameKeyUpHandler = function (e) {
      keys[e.key] = false;
      e.preventDefault();
    };
    document.addEventListener('keydown', gameKeyDownHandler);
    document.addEventListener('keyup', gameKeyUpHandler);

    function gameLoop() {
      if (keys['ArrowLeft']) localX = Math.max(0, localX - SPEED);
      if (keys['ArrowRight']) localX = Math.min(800 - 24, localX + SPEED);
      if (keys['ArrowUp']) localY = Math.max(0, localY - SPEED);
      if (keys['ArrowDown']) localY = Math.min(600 - 48, localY + SPEED);
      socket.emit('gameMove', { x: localX, y: localY });

      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#1a1a2e';
      ctx.fillRect(0, 0, 800, 600);

      // Suelo
      ctx.fillStyle = '#16213e';
      ctx.fillRect(0, 560, 800, 40);
      ctx.strokeStyle = '#333';
      ctx.strokeRect(0, 560, 800, 40);

      // Plataformas decorativas
      ctx.fillStyle = '#0f3460';
      ctx.fillRect(100, 450, 120, 20);
      ctx.fillRect(580, 450, 120, 20);
      ctx.fillRect(350, 350, 100, 20);

      // Mantener nuestro jugador en lista con posición local
      gamePlayers[myPlayerId] = { ...(gamePlayers[myPlayerId] || {}), x: localX, y: localY, username: currentUser?.username, skin: currentUser?.avatar?.skin || 'default', color: currentUser?.avatar?.color || '#4a90d9', hat: currentUser?.avatar?.hat || 'none', face: currentUser?.avatar?.face || 'smile' };

      Object.keys(gamePlayers).forEach(id => {
        const p = gamePlayers[id];
        if (!p) return;
        const isMe = id === myPlayerId;
        const px = isMe ? localX : p.x;
        const py = isMe ? localY : p.y;
        drawGameAvatar(ctx, px, py, p.color || '#4a90d9', p.skin || 'default', p.hat || 'none', p.face || 'smile', isMe);
        ctx.fillStyle = '#fff';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(p.username || '?', px + 12, py - 8);
      });

      gameLoopId = requestAnimationFrame(gameLoop);
    }

    gameLoop();
  }

  function drawGameAvatar(ctx, x, y, color, skin, hat, face, isMe) {
    const skinFill = skin === 'dark' ? '#2d2d2d' : skin === 'light' ? '#f5deb3' : skin === 'neon' ? '#00ff88' : '#c9a86c';
    const scale = 0.5;
    const ox = x + 12, oy = y + 24;

    if (isMe) {
      ctx.strokeStyle = '#4ecca3';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 2, y - 2, 26, 50);
    }

    ctx.fillStyle = skinFill;
    ctx.beginPath();
    ctx.roundRect(ox - 12 * scale, oy - 20, 24 * scale, 20 * scale, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(ox - 14 * scale, oy - 45, 8 * scale, 12 * scale, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(ox + 6 * scale, oy - 45, 8 * scale, 12 * scale, 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(ox - 11 * scale, oy - 18, 22 * scale, 16 * scale, 2);
    ctx.fill();

    ctx.fillStyle = skinFill;
    ctx.beginPath();
    ctx.arc(ox, oy - 52, 10 * scale, 0, Math.PI * 2);
    ctx.fill();

    if (hat === 'cap') {
      ctx.fillStyle = '#333';
      ctx.beginPath();
      ctx.ellipse(ox, oy - 58, 12 * scale, 4 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (hat === 'crown') {
      ctx.fillStyle = '#ffd700';
      ctx.beginPath();
      ctx.moveTo(ox - 8, oy - 55); ctx.lineTo(ox - 4, oy - 62); ctx.lineTo(ox, oy - 58); ctx.lineTo(ox + 4, oy - 62); ctx.lineTo(ox + 8, oy - 55);
      ctx.closePath();
      ctx.fill();
    } else if (hat === 'tophat') {
      ctx.fillStyle = '#1a1a1a';
      ctx.fillRect(ox - 8, oy - 68, 16, 12);
      ctx.beginPath();
      ctx.ellipse(ox, oy - 68, 10 * scale, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.arc(ox - 4, oy - 54, 1.5, 0, Math.PI * 2);
    ctx.arc(ox + 4, oy - 54, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function exitGame() {
    document.removeEventListener('keydown', gameKeyDown);
    document.removeEventListener('keyup', gameKeyUp);
    if (gameLoopId) cancelAnimationFrame(gameLoopId);
    gameLoopId = null;
    showScreen('main-screen');
    showSection('games');
  }

  let gameKeyDown, gameKeyUp;
  function initGame() {
    $('.game-card .btn-play')?.addEventListener('click', startGame);
    $('#game-back')?.addEventListener('click', exitGame);
  }

  // ─── Inicio ───
  function init() {
    initAuthTabs();
    initLogin();
    initRegister();
    initLogout();
    initNav();
    initChat();
    initRobux();
    initGame();
    checkSession().then(ok => {
      if (ok) initAvatar();
    });
    // Si ya estamos en main-screen (por checkSession), cargar avatar
    setTimeout(() => {
      if (currentUser && $('#section-avatar')) initAvatar();
    }, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
