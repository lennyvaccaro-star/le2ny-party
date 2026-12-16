import * as THREE from 'three';
import { PEER_PREFIX, PLAYER_COLORS, makeRoomCode, randomAvatar } from './shared.js?v=6';
import { buildAvatar, makeLabel } from './avatar.js?v=6';
import { createRenderer, createSnow, makeTree, makeGift, twinkle } from './world.js?v=6';
import { Bowling } from './bowling.js?v=6';
import { Tennis } from './tennis.js?v=6';
import { unlockAudio, sfx, startMusic, toggleMusic } from './audio.js?v=6';

const $ = (s) => document.querySelector(s);
const canvas = $('#scene');
const renderer = createRenderer(canvas);
const hud = $('#hud');

const GAMES = [
  { id: 'bowling', name: 'Bowling', emoji: '🎳', ready: true },
  { id: 'tennis', name: 'Tennis', emoji: '🎾', ready: true },
  { id: 'golf', name: 'Golf', emoji: '⛳', ready: false },
  { id: 'karts', name: 'Course de karts', emoji: '🏎️', ready: false },
];

const OPTIONS = {
  bowling: { label: 'Bowling :', key: 'frames', values: [3, 5, 10], text: (v) => `${v} frames` },
  tennis: { label: 'Tennis (double) :', key: 'tennisGames', values: [1, 3, 5], text: (v) => `${v} jeu${v > 1 ? 'x' : ''}` },
};

const app = {
  players: [], // {id, name, avatar, color, slot, conn, connected}
  game: null,
  selectedGame: 'bowling',
  frames: 5,
  tennisGames: 3,
  hud,
  send(id, msg) {
    const p = app.players.find((q) => q.id === id);
    if (p && p.conn && p.conn.open) try { p.conn.send(msg); } catch (e) { /* ignore */ }
  },
  // Angle du bras envoyé par le téléphone (null si rien reçu récemment)
  armOf(id) {
    const p = app.players.find((q) => q.id === id);
    return p && p.arm != null && performance.now() - p.armT < 700 ? p.arm : null;
  },
  broadcast(msg) { app.players.forEach((p) => app.send(p.id, msg)); },
  restartGame() { startGame(); },
  backToLobby() { showLobby(); },
};
window.__app = app;

// ---------- Réseau (PeerJS) ----------
let peer = null;
let roomCode = null;
const urlCode = new URLSearchParams(location.search).get('room');

function openRoom(code) {
  roomCode = code || localStorage.getItem('le2ny-room') || makeRoomCode();
  if (typeof Peer === 'undefined') { setNetStatus('Connexion impossible (bibliothèque réseau non chargée)', true); return; }
  peer = new Peer(PEER_PREFIX + roomCode, { debug: 0 });
  peer.on('open', () => {
    localStorage.setItem('le2ny-room', roomCode);
    setNetStatus('');
    renderQR();
  });
  peer.on('error', (err) => {
    if (err.type === 'unavailable-id') {
      peer.destroy();
      localStorage.removeItem('le2ny-room');
      openRoom(makeRoomCode());
    } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
      setNetStatus('Pas de connexion internet… nouvel essai dans 3 s', true);
      setTimeout(() => { if (peer.disconnected && !peer.destroyed) peer.reconnect(); }, 3000);
    }
  });
  peer.on('disconnected', () => { setTimeout(() => !peer.destroyed && peer.reconnect(), 1500); });
  peer.on('connection', (conn) => {
    conn.on('data', (m) => onMessage(conn, m));
    conn.on('close', () => onClose(conn));
  });
}

function controllerURL() {
  const u = new URL('manette.html', location.href);
  u.search = '?r=' + roomCode;
  return u.toString();
}

function setNetStatus(t, err) {
  const el = $('#net-status');
  if (!el) return;
  el.textContent = t;
  el.className = err ? 'err' : '';
}

function onMessage(conn, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hello') {
    let p = app.players.find((q) => q.id === m.cid);
    if (!p) {
      if (app.game) { conn.send({ t: 'busy' }); return; }
      if (app.players.length >= 4) { conn.send({ t: 'full' }); return; }
      const used = app.players.map((q) => q.slot);
      const slot = [0, 1, 2, 3].find((s) => !used.includes(s));
      p = { id: m.cid, slot, color: PLAYER_COLORS[slot] };
      app.players.push(p);
      app.players.sort((a, b) => a.slot - b.slot);
      sfx('join');
    }
    p.conn = conn;
    p.connected = true;
    p.name = String(m.name || 'Joueur').slice(0, 14);
    p.avatar = m.avatar || randomAvatar();
    conn.peerCid = p.id;
    conn.send({ t: 'welcome', slot: p.slot, color: p.color, screen: app.game ? 'game' : 'lobby' });
    if (app.game) { app.game.syncControllers?.(); }
    else refreshLobby();
    return;
  }
  const p = app.players.find((q) => q.id === conn.peerCid);
  if (!p) return;
  if (m.t === 'arm') { p.arm = m.a; p.armT = performance.now(); return; }
  handleInput(p.id, m);
}

function onClose(conn) {
  const p = app.players.find((q) => q.id === conn.peerCid && q.conn === conn);
  if (!p) return;
  p.connected = false;
  if (!app.game) {
    // Dans le salon, on garde la place 20 s au cas où le téléphone se reconnecte
    setTimeout(() => {
      if (!p.connected && !app.game) { app.players = app.players.filter((q) => q !== p); refreshLobby(); }
    }, 20000);
    refreshLobby();
  }
}

function handleInput(id, m) {
  if (m.t === 'btn' && m.b === 'start' && !app.game) return startGame();
  if (m.t === 'btn' && m.b === 'game' && !app.game) { app.selectedGame = m.game; refreshLobby(); return; }
  if (app.game) app.game.input(id, m);
}

// ---------- Salon (lobby) ----------
const lobby = {
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 200),
  lights: [],
  avatars: new Map(),
  time: 0,
};
(function buildLobby() {
  const s = lobby.scene;
  s.background = new THREE.Color('#0b1a33');
  s.fog = new THREE.Fog('#0b1a33', 12, 40);
  s.add(new THREE.HemisphereLight('#a8c0ff', '#ffffff', 0.7));
  const d = new THREE.DirectionalLight('#ffffff', 1.2);
  d.position.set(3, 8, 6);
  d.castShadow = true;
  d.shadow.mapSize.set(1024, 1024);
  Object.assign(d.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  s.add(d);
  const warm = new THREE.PointLight('#ffb36b', 12, 10, 1.5);
  warm.position.set(0, 2.5, 3);
  s.add(warm);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshStandardMaterial({ color: '#eef3ff', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  s.add(ground);
  const stage = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.2, 48), new THREE.MeshStandardMaterial({ color: '#8b1e2d', roughness: 0.6 }));
  stage.position.y = 0.1;
  stage.receiveShadow = true;
  s.add(stage);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.05, 8, 64), new THREE.MeshStandardMaterial({ color: '#f4c430', metalness: 0.8, roughness: 0.3 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.2;
  s.add(rim);
  const tree = makeTree(1.6, lobby.lights);
  tree.position.set(0, 0.2, -2.2);
  s.add(tree);
  const cols = ['#e63946', '#2a9d8f', '#7b61ff', '#f4a261', '#1d7a46', '#ffffff'];
  for (let i = 0; i < 9; i++) {
    const g = makeGift(0.25 + Math.random() * 0.25, cols[i % cols.length], i % 2 ? '#f4c430' : '#e63946');
    const a = -0.6 + (i / 8) * 1.2 + Math.PI * 1.5;
    g.position.set(Math.cos(a) * 1.2, 0.2, -2.2 + Math.sin(a) * -0.9 + 0.1);
    g.rotation.y = Math.random() * 3;
    s.add(g);
  }
  for (let i = 0; i < 30; i++) {
    const t = makeTree(0.6 + Math.random() * 0.7, lobby.lights);
    const a = Math.random() * Math.PI - Math.PI;
    const r = 9 + Math.random() * 14;
    t.position.set(Math.cos(a) * r, 0, Math.sin(a) * r - 2);
    s.add(t);
  }
  lobby.snow = createSnow(s, 30, 1500, new THREE.Vector3(0, 0, -2));
  lobby.camera.position.set(0, 2.1, 7.2);
  lobby.camera.lookAt(0, 1.2, 0);
})();

function refreshLobby() {
  // Avatars 3D sur l'estrade
  const ids = new Set(app.players.map((p) => p.id));
  for (const [id, m] of lobby.avatars) if (!ids.has(id)) { lobby.scene.remove(m); lobby.avatars.delete(id); }
  app.players.forEach((p) => {
    const key = JSON.stringify(p.avatar) + p.name + p.color;
    let m = lobby.avatars.get(p.id);
    if (m && m.userData.key !== key) { lobby.scene.remove(m); m = null; }
    if (!m) {
      m = buildAvatar(p.avatar);
      const label = makeLabel(p.name, p.color);
      label.position.y = 2.05;
      m.add(label);
      m.userData.key = key;
      m.userData.pop = 0;
      lobby.scene.add(m);
      lobby.avatars.set(p.id, m);
    }
    const xs = [-1.65, -0.55, 0.55, 1.65];
    m.position.set(xs[p.slot], 0.2, 0.6);
  });

  // Cartes joueurs (HTML)
  const slots = [0, 1, 2, 3].map((s) => {
    const p = app.players.find((q) => q.slot === s);
    if (!p) return `<div class="slot empty"><span>Joueur ${s + 1}</span><em>Scanne le QR code</em></div>`;
    return `<div class="slot" style="--c:${p.color}"><span>Joueur ${s + 1}</span><b>${esc(p.name)}</b>${p.connected ? '' : '<em>déconnecté…</em>'}</div>`;
  }).join('');
  $('#slots').innerHTML = slots;
  $('#games').innerHTML = GAMES.map((g) => `
    <button class="game ${g.id === app.selectedGame ? 'sel' : ''} ${g.ready ? '' : 'soon'}" data-game="${g.id}" ${g.ready ? '' : 'disabled'}>
      <span class="em">${g.emoji}</span><span>${g.name}</span>${g.ready ? '' : '<small>Bientôt</small>'}
    </button>`).join('');
  // Réglages du jeu choisi
  const opt = OPTIONS[app.selectedGame];
  $('#opt-label').textContent = opt ? opt.label : '';
  $('#frames').innerHTML = opt ? opt.values.map((v) => `<button data-f="${v}" class="${app[opt.key] === v ? 'sel' : ''}">${opt.text(v)}</button>`).join('') : '';
  $('#start').disabled = app.players.length === 0;
  $('#start').textContent = app.players.length ? `C'est parti ! (${app.players.length} joueur${app.players.length > 1 ? 's' : ''})` : 'En attente de joueurs…';
  app.broadcast({ t: 'lobby', players: app.players.map((p) => ({ name: p.name, color: p.color, slot: p.slot })), game: app.selectedGame });
}

function renderQR() {
  const url = controllerURL();
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  $('#qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  $('#room').textContent = roomCode;
  $('#url').textContent = url.replace(/^https?:\/\//, '');
}

function showLobby() {
  if (app.game) { app.game.dispose(); app.game = null; }
  hud.innerHTML = '';
  document.body.classList.remove('ingame');
  // On retire les joueurs déconnectés
  app.players = app.players.filter((p) => p.connected || p.id === 'kbd');
  refreshLobby();
  app.broadcast({ t: 'screen', screen: 'lobby' });
}

function startGame() {
  if (!app.players.length) return;
  unlockAudio();
  if (app.game) app.game.dispose();
  document.body.classList.add('ingame');
  app.broadcast({ t: 'screen', screen: 'game', game: app.selectedGame });
  if (app.selectedGame === 'bowling') app.game = new Bowling(app, app.players, app.frames);
  if (app.selectedGame === 'tennis') app.game = new Tennis(app, app.players, app.tennisGames);
}

// ---------- Boutons du Mac ----------
$('#games').addEventListener('click', (e) => {
  const b = e.target.closest('[data-game]');
  if (!b || b.disabled) return;
  app.selectedGame = b.dataset.game;
  sfx('click');
  refreshLobby();
});
$('#frames').addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]');
  if (!b) return;
  app[OPTIONS[app.selectedGame].key] = +b.dataset.f;
  sfx('click');
  refreshLobby();
});
$('#start').addEventListener('click', () => startGame());
$('#kbd').addEventListener('click', () => {
  if (app.players.find((p) => p.id === 'kbd') || app.players.length >= 4) return;
  const used = app.players.map((q) => q.slot);
  const slot = [0, 1, 2, 3].find((s) => !used.includes(s));
  app.players.push({ id: 'kbd', name: 'Clavier', avatar: randomAvatar(), slot, color: PLAYER_COLORS[slot], connected: true });
  app.players.sort((a, b) => a.slot - b.slot);
  sfx('join');
  refreshLobby();
});
$('#music').addEventListener('click', () => { unlockAudio(); $('#music').textContent = toggleMusic() ? '🔔 Musique' : '🔕 Musique'; });
$('#fs').addEventListener('click', () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.();
});
document.addEventListener('pointerdown', () => { unlockAudio(); startMusic(); }, { once: true });

// Joueur clavier (pour tester sans téléphone) : flèches, Q/D pour viser, Espace maintenu puis relâché pour lancer
let kbdHold = null;
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && app.game) return showLobby();
  if (!app.game || !app.players.find((p) => p.id === 'kbd')) return;
  const map = { ArrowLeft: 'left', ArrowRight: 'right', q: 'aimL', a: 'aimL', d: 'aimR' };
  if (map[e.key]) app.game.input('kbd', { t: 'btn', b: map[e.key] });
  if (app.game instanceof Tennis) {
    if (e.code === 'Space' && !e.repeat) app.game.input('kbd', { t: 'swing', power: 0.6 + Math.random() * 0.3 });
    if (e.key === 'Enter' && app.game.phase === 'end') app.game.input('kbd', { t: 'btn', b: 'again' });
    return;
  }
  if (e.code === 'Space' && !e.repeat) { kbdHold = performance.now(); app.game.input('kbd', { t: 'grip', down: true }); }
  if ((e.key === 'b' || e.key === 'B') && !e.repeat) { app.game.input('kbd', { t: 'grip', down: true }); app.game.input('kbd', { t: 'grip', down: false, power: 0.6, spin: 0, backward: true }); }
  if (e.key === 'Enter' && app.game.phase === 'end') app.game.input('kbd', { t: 'btn', b: 'again' });
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && kbdHold && app.game) {
    const held = (performance.now() - kbdHold) / 1000;
    const power = Math.min(1, 0.25 + held * 0.6);
    app.game.input('kbd', { t: 'grip', down: false, power, spin: (Math.random() - 0.5) * 0.4 });
    kbdHold = null;
  }
});

// ---------- Boucle de rendu ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (app.game) {
    app.game.update(dt);
    renderer.render(app.game.scene, app.game.camera);
  } else {
    lobby.time += dt;
    lobby.snow.update(dt);
    twinkle(lobby.lights, lobby.time);
    let i = 0;
    for (const [id, m] of lobby.avatars) {
      m.rotation.y = Math.sin(lobby.time * 0.8 + i) * 0.35;
      m.position.y = 0.2 + Math.abs(Math.sin(lobby.time * 2.5 + i * 1.3)) * 0.06;
      const p = app.players.find((q) => q.id === id);
      const handSide = p && p.avatar.hand === 'gauche' ? 'left' : 'right';
      const otherSide = handSide === 'left' ? 'right' : 'left';
      const live = app.armOf(id);
      const ha = m.userData.arms[handSide];
      if (live != null) ha.rotation.x = THREE.MathUtils.lerp(ha.rotation.x, Math.max(-2.9, Math.min(2.6, -live)), Math.min(1, dt * 15));
      else ha.rotation.x = Math.sin(lobby.time * 2.5 + i) * 0.3;
      m.userData.arms[otherSide].rotation.x = -Math.sin(lobby.time * 2.5 + i) * 0.3;
      i++;
    }
    renderer.render(lobby.scene, lobby.camera);
  }
  requestAnimationFrame(loop);
}
window.__renderOnce = (dt = 1 / 60) => {
  if (app.game) { app.game.update(dt); renderer.render(app.game.scene, app.game.camera); }
  else renderer.render(lobby.scene, lobby.camera);
};
if (!new URLSearchParams(location.search).has('noloop')) requestAnimationFrame(loop);

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  lobby.camera.aspect = window.innerWidth / window.innerHeight;
  lobby.camera.updateProjectionMatrix();
  app.game?.resize();
});
lobby.camera.aspect = window.innerWidth / window.innerHeight;
lobby.camera.updateProjectionMatrix();

refreshLobby();
openRoom(urlCode);

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
