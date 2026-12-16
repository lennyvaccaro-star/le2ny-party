import { PEER_PREFIX, AVATAR, randomAvatar } from './shared.js?v=6';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
let room = (params.get('r') || '').toUpperCase();

// Identifiant stable du téléphone (pour retrouver sa place après une reconnexion)
let cid = localStorage.getItem('le2ny-cid');
if (!cid) { cid = Math.random().toString(36).slice(2, 10); localStorage.setItem('le2ny-cid', cid); }
let profile = JSON.parse(localStorage.getItem('le2ny-profile') || 'null') || { name: '', avatar: randomAvatar() };

let peer = null, conn = null, joined = false, me = null;

function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
}
function toast(t) {
  const el = $('#toast');
  el.textContent = t; el.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('on'), 2200);
}
function overlay(msg) {
  $('#conn-overlay').classList.toggle('on', !!msg);
  if (msg) $('#conn-msg').textContent = msg;
}
function send(m) { if (conn && conn.open) conn.send(m); }
function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* */ } }

// ---------- Écran code ----------
$('#code-go').onclick = () => {
  const v = $('#code-in').value.trim().toUpperCase();
  if (v.length !== 4) return toast('Le code fait 4 lettres');
  room = v;
  history.replaceState(null, '', '?r=' + room);
  show('s-profile');
};

// ---------- Éditeur de perso ----------
function buildEditor() {
  $('#name').value = profile.name;
  const sw = (key, list) => {
    $('#o-' + key).innerHTML = list.map((c) => `<button data-v="${c}" style="background:${c}"></button>`).join('');
  };
  const chips = (key, list) => {
    $('#o-' + key).innerHTML = list.map((o) => `<button data-v="${o.id}">${o.label}</button>`).join('');
  };
  sw('skin', AVATAR.skins); sw('shirt', AVATAR.shirts); sw('hairColor', AVATAR.hairColors);
  chips('hair', AVATAR.hairs); chips('hat', AVATAR.hats); chips('hand', AVATAR.hands);
  if (!profile.avatar.hand) profile.avatar.hand = 'droite';
  ['skin', 'shirt', 'hairColor', 'hair', 'hat', 'hand'].forEach((key) => {
    const box = $('#o-' + key);
    box.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      profile.avatar[key] = b.dataset.v;
      markSel(); drawPreview();
    };
  });
  markSel(); drawPreview();
}
function markSel() {
  ['skin', 'shirt', 'hairColor', 'hair', 'hat', 'hand'].forEach((key) => {
    $('#o-' + key).querySelectorAll('button').forEach((b) => b.classList.toggle('sel', b.dataset.v === profile.avatar[key]));
  });
}
function drawPreview() {
  const c = $('#preview'), x = c.getContext('2d'), a = profile.avatar;
  x.clearRect(0, 0, 300, 300);
  // corps
  x.fillStyle = a.shirt;
  x.beginPath(); x.ellipse(150, 285, 85, 70, 0, Math.PI, 0); x.fill();
  // cheveux longs derrière
  if (a.hair === 'long') { x.fillStyle = a.hairColor; x.beginPath(); x.ellipse(150, 165, 82, 95, 0, 0, Math.PI * 2); x.fill(); }
  // tête
  x.fillStyle = a.skin;
  x.beginPath(); x.ellipse(150, 150, 68, 76, 0, 0, Math.PI * 2); x.fill();
  // cheveux
  x.fillStyle = a.hairColor;
  if (a.hair !== 'chauve') {
    x.beginPath(); x.ellipse(150, 118, 72, 52, 0, Math.PI, 0); x.fill();
    x.fillRect(78, 112, 144, 12);
    if (a.hair === 'pics') for (let i = 0; i < 7; i++) { x.beginPath(); const bx = 92 + i * 19; x.moveTo(bx - 12, 90); x.lineTo(bx, 50 + (i % 2) * 10); x.lineTo(bx + 12, 90); x.fill(); }
    if (a.hair === 'chignon') { x.beginPath(); x.arc(150, 58, 26, 0, Math.PI * 2); x.fill(); }
  }
  // yeux, joues, sourire
  x.fillStyle = '#141414';
  x.beginPath(); x.ellipse(124, 150, 7, 11, 0, 0, Math.PI * 2); x.ellipse(176, 150, 7, 11, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = 'rgba(255,120,120,.5)';
  x.beginPath(); x.ellipse(103, 178, 11, 7, 0, 0, Math.PI * 2); x.ellipse(197, 178, 11, 7, 0, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#6b2b2b'; x.lineWidth = 5; x.lineCap = 'round';
  x.beginPath(); x.arc(150, 180, 18, 0.2, Math.PI - 0.2); x.stroke();
  // chapeaux
  if (a.hat === 'pere-noel' || a.hat === 'lutin') {
    x.fillStyle = a.hat === 'lutin' ? '#1e8a3c' : '#d62828';
    x.beginPath(); x.moveTo(82, 100); x.quadraticCurveTo(150, -10, 230, a.hat === 'lutin' ? 20 : 40); x.lineTo(218, 100); x.fill();
    x.fillStyle = a.hat === 'lutin' ? '#f4c430' : '#fff';
    x.beginPath(); x.arc(232, a.hat === 'lutin' ? 20 : 42, 16, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.roundRect ? x.roundRect(72, 90, 156, 26, 13) : x.rect(72, 90, 156, 26); x.fill();
  } else if (a.hat === 'renne') {
    x.strokeStyle = '#7a4a22'; x.lineWidth = 9;
    for (const s of [-1, 1]) {
      x.beginPath(); x.moveTo(150 + s * 40, 85); x.lineTo(150 + s * 70, 25); x.moveTo(150 + s * 56, 55); x.lineTo(150 + s * 90, 45); x.stroke();
    }
    x.fillStyle = '#ff1e1e'; x.beginPath(); x.arc(150, 168, 12, 0, Math.PI * 2); x.fill();
  } else if (a.hat === 'couronne') {
    x.fillStyle = '#f4c430';
    x.beginPath(); x.moveTo(95, 95); x.lineTo(95, 50); x.lineTo(122, 75); x.lineTo(150, 40); x.lineTo(178, 75); x.lineTo(205, 50); x.lineTo(205, 95); x.fill();
  }
}
$('#name').oninput = (e) => { profile.name = e.target.value; };

$('#join').onclick = async () => {
  profile.name = $('#name').value.trim() || 'Joueur';
  localStorage.setItem('le2ny-profile', JSON.stringify(profile));
  await askMotion();
  keepAwake();
  connect();
};

// ---------- Capteurs de mouvement ----------
let motionOK = false;
const samples = [];
async function askMotion() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const r = await DeviceMotionEvent.requestPermission();
      if (r !== 'granted') toast('Mouvements refusés : la force sera calculée autrement');
    }
  } catch (e) { /* */ }
  window.addEventListener('devicemotion', onMotion);
}
function onMotion(e) {
  const r = e.rotationRate || {}, a = e.acceleration || {};
  if (r.alpha == null && a.x == null) return;
  motionOK = true;
  samples.push({ t: performance.now(), al: r.alpha || 0, be: r.beta || 0, ga: r.gamma || 0, ax: a.x || 0, ay: a.y || 0, az: a.z || 0 });
  while (samples.length && samples[0].t < performance.now() - 2500) samples.shift();
  trackArm(e);
}

// ---------- Suivi du bras (le bras du perso suit l'inclinaison du téléphone) ----------
// Téléphone tenu écran vers le haut, bout du téléphone vers l'avant = bras le long du corps.
// Angle de tangage calculé avec la gravité, lissé avec le gyroscope pour être réactif.
// Le sens des axes de la gravité dépend du téléphone (iPhone et Android sont inversés) : on le détecte tout seul
let gzSign = 0, armSamples = 0;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
let armAngle = null, armT = 0, gyroCorr = 0, lastPitchG = null, lastArmSend = 0;
function trackArm(e) {
  const g = e.accelerationIncludingGravity;
  if (!g || g.y == null) return;
  const now = performance.now();
  const dt = armT ? Math.min(0.1, (now - armT) / 1000) : 0;
  armT = now;
  // Tangage par rapport au téléphone posé à plat (iOS renvoie les axes inversés)
  armSamples++;
  // Quand on regarde l'écran (sans tenir le gros bouton), l'écran est tourné vers le haut : ça donne le sens de l'axe z
  if (!gripping && Math.abs(g.z) > 4) gzSign = gzSign * 0.97 + Math.sign(g.z) * 0.03;
  const flip = gzSign >= 0 ? 1 : -1;
  const pitchG = Math.atan2(flip * g.y, flip * g.z);
  const beta = ((e.rotationRate && e.rotationRate.beta) || 0) * Math.PI / 180;
  // Le sens du gyroscope varie selon les téléphones : on l'apprend en le comparant à la gravité
  if (lastPitchG != null && dt > 0) {
    const dP = wrap(pitchG - lastPitchG) / dt;
    if (Math.abs(beta) < 3 && Math.abs(dP) < 3) gyroCorr = gyroCorr * 0.995 + beta * dP;
  }
  lastPitchG = pitchG;
  const sign = gyroCorr >= 0 ? 1 : -1;
  if (armAngle == null) armAngle = pitchG;
  else {
    armAngle = wrap(armAngle + sign * beta * dt);
    armAngle = wrap(armAngle + 0.06 * wrap(pitchG - armAngle));
  }
  if (joined && now - lastArmSend > 33) {
    lastArmSend = now;
    send({ t: 'arm', a: Math.round(armAngle * 100) / 100 });
  }
}
let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) { /* */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && joined) keepAwake(); });

// Réglage de la sensibilité : en dessous de "Min" = lancer tout doux, au-dessus de "Max" = force maximale
const CAL = { rotMin: 150, rotMax: 1300, accMin: 6, accMax: 45 };
let lastSwing = null;

// Calcule la force et l'effet du geste entre l'appui et le lâcher
function analyseSwing(t0, t1) {
  const win = samples.filter((s) => s.t >= Math.max(t0, t1 - 1500) && s.t <= t1 + 30);
  if (!motionOK || win.length < 3) {
    const held = (t1 - t0) / 1000;
    return { power: Math.min(0.9, 0.3 + held * 0.35), spin: 0, motion: false };
  }
  // On ne garde que l'élan vers l'avant (les 0,6 dernière seconde avant le lâcher)
  const fwd = win.filter((s) => s.t > t1 - 600);
  let peakRot = 0, peakAcc = 0;
  for (const s of (fwd.length >= 3 ? fwd : win)) {
    peakRot = Math.max(peakRot, Math.hypot(s.al, s.be, s.ga));
    peakAcc = Math.max(peakAcc, Math.hypot(s.ax, s.ay, s.az));
  }
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const pRot = clamp01((peakRot - CAL.rotMin) / (CAL.rotMax - CAL.rotMin));
  const pAcc = clamp01((peakAcc - CAL.accMin) / (CAL.accMax - CAL.accMin));
  // Moyenne des deux mesures : un seul capteur qui sature ne bloque plus la force au maximum
  const power = Math.max(0.12, Math.min(1, 0.5 * pRot + 0.5 * pAcc));
  lastSwing = { peakRot: Math.round(peakRot), peakAcc: Math.round(peakAcc), power };
  // Effet : rotation du poignet autour de l'axe long du téléphone juste avant le lâcher
  const last = win.filter((s) => s.t > t1 - 250);
  const g = last.reduce((a, s) => a + s.ga, 0) / Math.max(1, last.length);
  const spin = Math.max(-1, Math.min(1, -g / 350));
  return { power, spin, motion: true };
}

// ---------- Connexion ----------
let retry = null;
function connect() {
  overlay('Connexion à l\'écran…');
  if (!peer || peer.destroyed) {
    peer = new Peer({ debug: 0 });
    peer.on('open', openConn);
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') overlay('Écran introuvable. Vérifie le code ou rescanne le QR code.');
      else overlay('Problème de connexion… nouvel essai');
      scheduleRetry();
    });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* */ } });
  } else if (peer.open) openConn();
}
function openConn() {
  conn = peer.connect(PEER_PREFIX + room, { reliable: true });
  conn.on('open', () => {
    clearTimeout(retry);
    send({ t: 'hello', cid, name: profile.name, avatar: profile.avatar });
  });
  conn.on('data', onData);
  conn.on('close', () => { if (joined) { overlay('Connexion perdue… reconnexion'); scheduleRetry(); } });
}
function scheduleRetry() {
  clearTimeout(retry);
  retry = setTimeout(() => { if (!conn || !conn.open) connect(); }, 2500);
}

function onData(m) {
  if (m.t === 'welcome') {
    joined = true; me = m;
    overlay(null);
    document.documentElement.style.setProperty('--c', m.color);
    $('#me-badge').textContent = 'Joueur ' + (m.slot + 1);
    $('#bw-badge').textContent = profile.name;
    $('#me-name').textContent = profile.name;
    vibrate(60);
    if (m.screen === 'lobby') show('s-lobby');
  } else if (m.t === 'full') { overlay(null); toast('La partie est complète (4 joueurs)'); show('s-profile'); }
  else if (m.t === 'busy') { overlay('Une partie est en cours… attends la fin'); scheduleRetry(); }
  else if (m.t === 'lobby') {
    $('#lobby-list').innerHTML = m.players.map((p) => `<div style="--pc:${p.color}">J${p.slot + 1} · ${esc(p.name)}</div>`).join('');
  } else if (m.t === 'screen') {
    if (m.screen === 'lobby') show('s-lobby');
    else if (m.game === 'bowling') { show('s-bowl'); setBowl('wait', 'C\'est parti !'); }
    else if (m.game === 'tennis') { show('s-tennis'); setTennis(false); }
  } else if (m.t === 'bowl') onBowl(m);
  else if (m.t === 'tennis') onTennis(m);
  else if (m.t === 'vibrate') vibrate(m.ms);
}

$('#go').onclick = () => send({ t: 'btn', b: 'start' });
$('#edit').onclick = () => { buildEditor(); show('s-profile'); };

// ---------- Bowling ----------
function setBowl(mode, msg) {
  $('#bw-wait').classList.toggle('on', mode === 'wait');
  $('#bw-play').classList.toggle('on', mode === 'play');
  $('#bw-end').classList.toggle('on', mode === 'end');
  if (msg && mode === 'wait') $('#bw-wait-msg').textContent = msg;
}
let lastPhase = null;
function onBowl(m) {
  if (document.querySelector('#s-bowl:not(.on)')) show('s-bowl');
  if (m.phase === 'end') {
    setBowl('end');
    $('#bw-end-msg').innerHTML = `${esc(m.winner)} gagne !<br><small>Ton score : ${m.myScore}</small>`;
    return;
  }
  $('#bw-info').textContent = `Frame ${m.frame}/${m.nFrames}`;
  if (m.myTurn && (m.phase === 'aim' || m.phase === 'grip')) {
    setBowl('play');
    if (lastPhase !== 'aim' && m.phase === 'aim') vibrate([40, 40, 40]);
  } else if (m.myTurn) setBowl('wait', m.phase === 'intro' ? 'Prépare-toi…' : 'Belle boule ! 🎳');
  else setBowl('wait', `Au tour de ${m.current}`);
  lastPhase = m.phase;
}

// Boutons qui se répètent quand on les maintient
document.querySelectorAll('[data-rep]').forEach((b) => {
  let iv = null;
  const start = (e) => {
    e.preventDefault();
    b.classList.add('down');
    send({ t: 'btn', b: b.dataset.rep });
    clearInterval(iv);
    iv = setInterval(() => send({ t: 'btn', b: b.dataset.rep }), 110);
  };
  const stop = () => { b.classList.remove('down'); clearInterval(iv); };
  b.addEventListener('pointerdown', start);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => b.addEventListener(ev, stop));
});
document.querySelectorAll('[data-btn]').forEach((b) => b.addEventListener('click', () => send({ t: 'btn', b: b.dataset.btn })));

// Gros bouton : maintenir = tenir la boule, lâcher = lancer
const grip = $('#grip');
let gripT0 = 0, gripping = false;
grip.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  try { grip.setPointerCapture(e.pointerId); } catch (_) { /* */ }
  gripping = true; gripT0 = performance.now();
  grip.classList.add('down');
  vibrate(20);
  send({ t: 'grip', down: true });
});
const release = () => {
  if (!gripping) return;
  gripping = false;
  grip.classList.remove('down');
  const r = analyseSwing(gripT0, performance.now());
  vibrate(r.power > 0.7 ? [30, 30, 60] : 40);
  // Bras encore en arrière au moment du lâcher = la boule part derrière !
  const backward = armAngle != null && -armAngle > 1.2;
  send({ t: 'grip', down: false, power: r.power, spin: r.spin, arm: armAngle, backward });
  if (!r.motion) toast('Astuce : balance le bras pendant que tu maintiens !');
  else if (lastSwing) toast(`Force ${Math.round(lastSwing.power * 100)} % · ${lastSwing.peakRot}°/s · ${lastSwing.peakAcc} m/s²`);
};
grip.addEventListener('pointerup', release);
grip.addEventListener('pointercancel', release);
// Empêche le menu / la loupe sur appui long
document.addEventListener('contextmenu', (e) => e.preventDefault());

// Petit indicateur pour vérifier que les capteurs marchent
setInterval(() => {
  const el = document.getElementById('bw-arm');
  if (!el) return;
  if (!armSamples) el.textContent = '⚠️ Aucun mouvement reçu : recharge la page et accepte l\'accès aux mouvements';
  else el.textContent = `Capteurs ✓ · bras ${Math.round(-(armAngle || 0) * 180 / Math.PI)}°`;
}, 250);

// ---------- Tennis ----------
function setTennis(end) {
  $('#tn-play').classList.toggle('on', !end);
  $('#tn-end').classList.toggle('on', end);
}
function onTennis(m) {
  if (!$('#s-tennis').classList.contains('on')) show('s-tennis');
  $('#tn-team').textContent = 'Équipe ' + m.team;
  $('#tn-team').style.background = m.color;
  $('#tn-games').textContent = 'Jeux ' + m.games;
  if (m.phase === 'end') {
    setTennis(true);
    $('#tn-end-icon').textContent = m.win ? '🏆' : '🎄';
    $('#tn-end-msg').innerHTML = m.win ? 'Victoire ! 🎉' : `L'équipe ${esc(m.winner)} gagne…`;
    return;
  }
  setTennis(false);
  $('#tn-score').textContent = m.score;
  $('#s-tennis').classList.toggle('myserve', !!m.serving);
  $('#tn-msg').textContent = m.serving ? 'À toi de servir : fais un geste de raquette !' : 'Frappe quand la balle arrive !';
  if (m.serving) vibrate([30, 40, 30]);
}
// Détection du coup de raquette : un geste rapide déclenche la frappe
let lastTennisSwing = 0, swingPeak = 0, swingTimer = null;
function tennisMotion(e) {
  if (!$('#s-tennis').classList.contains('on')) return;
  const r = e.rotationRate || {}, a = e.acceleration || {};
  const rot = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0);
  const acc = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
  const now = performance.now();
  if (swingTimer) { swingPeak = Math.max(swingPeak, rot / 1100 + acc / 50); return; }
  if (now - lastTennisSwing < 500) return;
  if (rot > 300 || acc > 14) {
    lastTennisSwing = now;
    swingPeak = rot / 1100 + acc / 50;
    // On attend un tout petit peu pour mesurer la force du geste
    swingTimer = setTimeout(() => {
      swingTimer = null;
      const power = Math.max(0.2, Math.min(1, swingPeak));
      send({ t: 'swing', power });
      vibrate(25);
    }, 70);
  }
}
window.addEventListener('devicemotion', tennisMotion);
$('#tn-tap').addEventListener('click', () => { send({ t: 'swing', power: 0.6 }); vibrate(25); });
setInterval(() => {
  const el = document.getElementById('tn-arm');
  if (el) el.textContent = armSamples ? 'Capteurs ✓' : '⚠️ Aucun mouvement reçu : utilise le bouton Frapper';
}, 500);

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// ---------- Démarrage ----------
if (!room) show('s-code');
else { buildEditor(); show('s-profile'); }
$('#code-go').addEventListener('click', () => buildEditor());
