import * as THREE from 'three';
import { buildAvatar, makeLabel } from './avatar.js?v=6';
import { createSnow, makeTree, makeStringLights, twinkle, makeGift } from './world.js?v=6';
import { sfx } from './audio.js?v=6';

// Dimensions d'un court de double (mètres)
const HALF_W = 5.485;       // demi-largeur double
const SINGLE_W = 4.115;     // demi-largeur simple (carrés de service)
const HALF_L = 11.885;      // demi-longueur
const SERVICE_Z = 6.4;
const NET_H = 0.95;
const BALL_R = 0.07;
const G = 9.8;
const STEP = 1 / 120;
const FRONT_Z = 3.0;
const BACK_Z = 11.6;
const TEAM_COLORS = { A: '#e63946', B: '#2a9d8f' };
const TEAM_NAMES = { A: 'Rouge', B: 'Verte' };

const ELF = (i) => ({ skin: ['#f6d7c3', '#c99a6e', '#eac09a'][i % 3], shirt: '#1e8a3c', hairColor: ['#a5672f', '#e6c27a', '#1b1b1b'][i % 3], hair: 'court', hat: 'lutin', hand: 'droite' });

export class Tennis {
  constructor(app, players, gamesToWin = 3) {
    this.app = app;
    this.gamesToWin = gamesToWin;
    this.time = 0;
    this.lights = [];
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 300);
    this.camera.position.set(0, 9, 24);
    this.camPos = new THREE.Vector3(0, 8.2, 23.5);
    this.camLook = new THREE.Vector3(0, 0, -3);
    this.camTarget = this.camLook.clone();
    this.setupTeams(players);
    this.buildScene();
    this.buildHud();
    this.score = { A: 0, B: 0 };       // points du jeu en cours
    this.games = { A: 0, B: 0 };
    this.servingTeam = 'A';
    this.serverIdx = { A: 0, B: 0 };
    this.pointNo = 0;
    this.ball = { pos: new THREE.Vector3(0, -5, 0), vel: new THREE.Vector3(), live: false, lastTeam: null, bounces: 0, serve: false };
    this.acc = 0;
    this.startPoint(true);
  }

  // ---------- Équipes : les humains d'abord, des lutins complètent ----------
  setupTeams(humans) {
    const h = humans.slice(0, 4);
    let A, B;
    if (h.length === 1) { A = [h[0], null]; B = [null, null]; }
    else if (h.length === 2) { A = [h[0], null]; B = [h[1], null]; }
    else if (h.length === 3) { A = [h[0], h[1]]; B = [h[2], null]; }
    else { A = [h[0], h[1]]; B = [h[2], h[3]]; }
    let elf = 0;
    const mk = (p, team, k) => {
      const cpu = !p;
      const avatar = cpu ? ELF(elf) : { hand: 'droite', ...p.avatar };
      const name = cpu ? `Lutin ${++elf}` : p.name;
      return { id: cpu ? `cpu-${team}${k}` : p.id, human: !cpu, name, avatar, color: cpu ? '#1e8a3c' : p.color, team, k,
        pos: new THREE.Vector3(), target: new THREE.Vector3(), swingT: -1, swingType: 'fore', cooldown: 0, role: k === 0 ? 'back' : 'front' };
    };
    this.teams = { A: A.map((p, k) => mk(p, 'A', k)), B: B.map((p, k) => mk(p, 'B', k)) };
    this.all = [...this.teams.A, ...this.teams.B];
  }

  sideOf(team) { return team === 'A' ? 1 : -1; }   // A joue côté z > 0
  other(team) { return team === 'A' ? 'B' : 'A'; }

  // ---------- Décor : le village du Père Noël ----------
  buildScene() {
    const s = this.scene;
    s.background = new THREE.Color('#0d1f3d');
    s.fog = new THREE.Fog('#0d1f3d', 35, 90);
    const starGeo = new THREE.BufferGeometry();
    const sp = [];
    for (let i = 0; i < 700; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.42;
      sp.push(Math.cos(th) * Math.sin(ph) * 120, Math.cos(ph) * 70 + 10, Math.sin(th) * Math.sin(ph) * 120);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    s.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#fff', size: 0.5, fog: false })));

    s.add(new THREE.HemisphereLight('#a9c1ff', '#ffffff', 0.6));
    const moon = new THREE.DirectionalLight('#dfe8ff', 1.25);
    moon.position.set(-10, 22, 10);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 70 });
    moon.shadow.bias = -0.0005;
    s.add(moon);
    for (const z of [-9, 9]) {
      const w = new THREE.PointLight('#ffc27a', 25, 22, 1.4);
      w.position.set(0, 7, z);
      s.add(w);
    }

    const snowMat = new THREE.MeshStandardMaterial({ color: '#eef3ff', roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), snowMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    s.add(ground);

    // Court : fond rouge, terrain vert sapin, lignes blanches
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2 + 7, HALF_L * 2 + 12), new THREE.MeshStandardMaterial({ color: '#8b1e2d', roughness: 0.85 }));
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.005;
    outer.receiveShadow = true;
    s.add(outer);
    const court = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HALF_L * 2), new THREE.MeshStandardMaterial({ color: '#1f6b3a', roughness: 0.8 }));
    court.rotation.x = -Math.PI / 2;
    court.receiveShadow = true;
    s.add(court);
    const lineM = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const line = (x1, z1, x2, z2) => {
      const w = 0.06;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(w, Math.abs(x2 - x1)), Math.max(w, Math.abs(z2 - z1))), lineM);
      m.rotation.x = -Math.PI / 2;
      m.position.set((x1 + x2) / 2, 0.004, (z1 + z2) / 2);
      s.add(m);
    };
    for (const sz of [-1, 1]) {
      line(-HALF_W, sz * HALF_L, HALF_W, sz * HALF_L);
      line(-SINGLE_W, sz * SERVICE_Z, SINGLE_W, sz * SERVICE_Z);
      line(-0.0, sz * HALF_L, 0.0, sz * (HALF_L - 0.2));
    }
    for (const sx of [-1, 1]) {
      line(sx * HALF_W, -HALF_L, sx * HALF_W, HALF_L);
      line(sx * SINGLE_W, -HALF_L, sx * SINGLE_W, HALF_L);
    }
    line(0, -SERVICE_Z, 0, SERVICE_Z);

    // Filet avec guirlande
    const netTex = this.makeNetTexture();
    const net = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2 + 1.8, NET_H), new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    net.position.set(0, NET_H / 2, 0);
    s.add(net);
    const band = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2 + 1.8, 0.07, 0.03), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
    band.position.set(0, NET_H, 0);
    s.add(band);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 10), new THREE.MeshStandardMaterial({ map: this.makeCandyTexture(), roughness: 0.4 }));
      post.position.set(sx * (HALF_W + 0.9), 0.55, 0);
      post.castShadow = true;
      s.add(post);
    }
    s.add(makeStringLights(new THREE.Vector3(-HALF_W - 0.9, NET_H + 0.15, 0), new THREE.Vector3(HALF_W + 0.9, NET_H + 0.15, 0), 26, this.lights));

    // Chalets tout autour
    const chaletSpots = [
      [-16, -22, 0.4], [-6, -27, 0], [6, -27, 0], [16, -22, -0.4],
      [-19, -6, Math.PI / 2], [-19, 8, Math.PI / 2], [19, -6, -Math.PI / 2], [19, 8, -Math.PI / 2],
      [-15, 25, Math.PI - 0.4], [15, 25, Math.PI + 0.4],
    ];
    chaletSpots.forEach(([x, z, r], i) => {
      const c = this.makeChalet(i);
      c.position.set(x, 0, z);
      c.rotation.y = r;
      s.add(c);
    });
    // Le grand atelier du Père Noël au fond
    const atelier = this.makeChalet(99, 2.1);
    atelier.position.set(0, 0, -34);
    s.add(atelier);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.2), new THREE.MeshBasicMaterial({ map: this.makeSignTexture() }));
    sign.position.set(0, 10.5, -31.2);
    s.add(sign);

    // Sapins
    const treeSpots = [[-11, -16], [11, -16], [-12, 16], [12, 16], [-23, 0], [23, 0], [-10, -30], [10, -30], [-26, -18], [26, -18], [-26, 18], [26, 18]];
    treeSpots.forEach(([x, z]) => {
      const t = makeTree(1 + Math.random() * 0.6, this.lights);
      t.position.set(x, 0, z);
      s.add(t);
    });
    const big = makeTree(3, this.lights);
    big.position.set(-9, 0, -24);
    s.add(big);
    const giftCols = ['#e63946', '#2a9d8f', '#7b61ff', '#f4a261', '#1d7a46', '#ffffff'];
    for (let i = 0; i < 10; i++) {
      const g = makeGift(0.4 + Math.random() * 0.4, giftCols[i % 6], i % 2 ? '#f4c430' : '#e63946');
      g.position.set(-9 + (Math.random() - 0.5) * 4, 0, -24 + (Math.random() - 0.5) * 3 + 2);
      g.rotation.y = Math.random() * 3;
      s.add(g);
    }
    // Guirlandes entre les chalets (côtés)
    for (const sx of [-1, 1]) {
      for (let z = -16; z < 16; z += 8) s.add(makeStringLights(new THREE.Vector3(sx * 11, 4.5, z), new THREE.Vector3(sx * 11, 4.5, z + 8), 12, this.lights));
      for (let z = -16; z <= 16; z += 8) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.6, 8), new THREE.MeshStandardMaterial({ map: this.makeCandyTexture(), roughness: 0.4 }));
        pole.position.set(sx * 11, 2.3, z);
        s.add(pole);
      }
    }

    // Gradins avec lutins et rennes
    this.fans = [];
    for (const sx of [-1, 1]) {
      for (let row = 0; row < 3; row++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5 + row * 0.5, 18), new THREE.MeshStandardMaterial({ color: row % 2 ? '#7a1f2b' : '#5b3a1e', roughness: 0.8 }));
        step.position.set(sx * (8 + row * 1.2), (0.5 + row * 0.5) / 2, 0);
        step.receiveShadow = true;
        s.add(step);
        for (let k = 0; k < 6; k++) {
          const isDeer = (k + row) % 3 === 0;
          const f = isDeer ? this.makeReindeer() : buildAvatar(ELF(k + row));
          f.scale.setScalar(isDeer ? 0.9 : 0.75);
          const baseY = 0.5 + row * 0.5;
          f.position.set(sx * (8 + row * 1.2), baseY, -7.5 + k * 3 + (row % 2) * 1.2);
          f.rotation.y = -sx * Math.PI / 2;
          s.add(f);
          this.fans.push({ m: f, baseY, ph: Math.random() * 6, deer: isDeer });
        }
      }
    }

    this.snow = createSnow(s, 60, 2600, new THREE.Vector3(0, 0, -2));

    // Balle + ombre
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 1.6, 20, 14), new THREE.MeshStandardMaterial({ color: '#e8ff3a', emissive: '#c8e000', emissiveIntensity: 0.35, roughness: 0.6 }));
    this.ballMesh.castShadow = true;
    s.add(this.ballMesh);
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    s.add(this.ballShadow);
    // Traînée
    this.trail = [];
    for (let i = 0; i < 10; i++) {
      const t = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 1.4 * (1 - i / 12), 8, 6), new THREE.MeshBasicMaterial({ color: '#f6ff9a', transparent: true, opacity: 0.35 * (1 - i / 10), depthWrite: false }));
      s.add(t);
      this.trail.push(t);
    }
    this.trailPts = [];

    // Joueurs avec raquette
    this.all.forEach((p) => {
      const av = buildAvatar(p.avatar);
      const label = makeLabel(p.name, p.human ? p.color : '#9ff0b5');
      label.position.y = 2.1;
      av.add(label);
      const arm = av.userData.arms[p.avatar.hand === 'gauche' ? 'left' : 'right'];
      arm.add(this.makeRacket(TEAM_COLORS[p.team]));
      // Petit brassard aux couleurs de l'équipe
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 20), new THREE.MeshStandardMaterial({ color: TEAM_COLORS[p.team], emissive: TEAM_COLORS[p.team], emissiveIntensity: 0.3 }));
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = 0.62;
      av.add(cuff);
      s.add(av);
      p.mesh = av;
      p.arm = arm;
    });
  }

  makeRacket(color) {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.28, 8), new THREE.MeshStandardMaterial({ color: '#222' }));
    handle.position.y = 0.12;
    g.add(handle);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.017, 8, 24), new THREE.MeshStandardMaterial({ color, metalness: 0.4, roughness: 0.3 }));
    frame.scale.set(1, 1.25, 1);
    frame.position.y = 0.43;
    frame.rotation.y = Math.PI / 2;
    g.add(frame);
    const strings = new THREE.Mesh(new THREE.CircleGeometry(0.135, 20), new THREE.MeshBasicMaterial({ color: '#f4f4f4', transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
    strings.scale.set(1, 1.25, 1);
    strings.position.y = 0.43;
    strings.rotation.y = Math.PI / 2;
    g.add(strings);
    g.position.set(0, -0.44, 0);
    g.rotation.x = 1.15;
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }

  makeChalet(i, scale = 1) {
    const g = new THREE.Group();
    const woods = ['#7a4a22', '#8b5a2b', '#6b3d1c', '#9b6a3b'];
    const roofs = ['#b3202b', '#1d6b3a', '#7a1f2b', '#2b4b7a'];
    const W = 5 * scale, H = 3.2 * scale, D = 4.2 * scale;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), new THREE.MeshStandardMaterial({ color: woods[i % 4], roughness: 0.9 }));
    walls.position.y = H / 2;
    walls.castShadow = true; walls.receiveShadow = true;
    g.add(walls);
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-W / 2 - 0.4, 0); roofShape.lineTo(0, H * 0.75); roofShape.lineTo(W / 2 + 0.4, 0); roofShape.closePath();
    const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: D + 0.6, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: roofs[i % 4], roughness: 0.7 }));
    roof.position.set(0, H, -D / 2 - 0.3);
    roof.castShadow = true;
    g.add(roof);
    const snowCap = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: D + 0.7, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }));
    snowCap.scale.set(0.98, 0.35, 1);
    snowCap.position.set(0, H + H * 0.75 * 0.66, -D / 2 - 0.35);
    g.add(snowCap);
    const winM = new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffb347', emissiveIntensity: 1.3 });
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.9 * scale, 0.8 * scale), winM);
      w.position.set(sx * W * 0.28, H * 0.58, D / 2 + 0.01);
      g.add(w);
    }
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9 * scale, 1.7 * scale), new THREE.MeshStandardMaterial({ color: '#3b2312' }));
    door.position.set(0, 0.85 * scale, D / 2 + 0.01);
    g.add(door);
    const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.22 * scale, 0.07 * scale, 8, 18), new THREE.MeshStandardMaterial({ color: '#1e6b35' }));
    wreath.position.set(0, 1.25 * scale, D / 2 + 0.06);
    g.add(wreath);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.6 * scale, 1.4 * scale, 0.6 * scale), new THREE.MeshStandardMaterial({ color: '#7a3b2e' }));
    chimney.position.set(W * 0.25, H + 1.1 * scale, 0);
    g.add(chimney);
    return g;
  }

  makeReindeer() {
    const g = new THREE.Group();
    const brown = new THREE.MeshStandardMaterial({ color: '#8b5a2b', roughness: 0.8 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.5, 6, 12), brown);
    body.rotation.z = Math.PI / 2;
    body.position.y = 0.75;
    g.add(body);
    for (const [x, z] of [[-0.3, -0.15], [-0.3, 0.15], [0.3, -0.15], [0.3, 0.15]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 6), brown);
      leg.position.set(x, 0.3, z);
      g.add(leg);
    }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.45, 8), brown);
    neck.position.set(0.45, 1.05, 0);
    neck.rotation.z = -0.5;
    g.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), brown);
    head.scale.set(1.3, 0.9, 0.9);
    head.position.set(0.62, 1.3, 0);
    g.add(head);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshStandardMaterial({ color: '#ff1e1e', emissive: '#ff0000', emissiveIntensity: 0.8 }));
    nose.position.set(0.85, 1.28, 0);
    g.add(nose);
    const ant = new THREE.MeshStandardMaterial({ color: '#d9b98a' });
    for (const z of [-0.1, 0.1]) {
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.4, 6), ant);
      a.position.set(0.55, 1.6, z * 1.5);
      a.rotation.x = z * 4;
      g.add(a);
    }
    g.rotation.y = 0;
    const holder = new THREE.Group();
    g.rotation.y = -Math.PI / 2; // tête vers l'avant (+z)
    holder.add(g);
    return holder;
  }

  makeNetTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 64;
    const x = c.getContext('2d');
    x.strokeStyle = 'rgba(255,255,255,0.75)';
    x.lineWidth = 1.5;
    for (let i = 0; i <= 512; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.stroke(); }
    for (let j = 0; j <= 64; j += 8) { x.beginPath(); x.moveTo(0, j); x.lineTo(512, j); x.stroke(); }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(3, 1);
    return t;
  }

  makeCandyTexture() {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#d62828';
    for (let i = -64; i < 128; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 8, 0); x.lineTo(i + 72, 64); x.lineTo(i + 64, 64); x.fill(); }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 6);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  makeSignTexture() {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 250;
    const x = c.getContext('2d');
    x.fillStyle = '#5a1020'; x.fillRect(0, 0, 1024, 250);
    x.strokeStyle = '#f4c430'; x.lineWidth = 10; x.strokeRect(10, 10, 1004, 230);
    x.fillStyle = '#fff'; x.font = 'bold 96px "Trebuchet MS", sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.shadowColor = '#ffcc33'; x.shadowBlur = 20;
    x.fillText('Atelier du Père Noël', 512, 105);
    x.font = 'bold 48px "Trebuchet MS", sans-serif'; x.fillStyle = '#f4c430';
    x.fillText('★ LE2NY Party · Tennis ★', 512, 195);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // ---------- HUD ----------
  buildHud() {
    this.app.hud.innerHTML = `
      <div class="tn-board" id="tn-board"></div>
      <div class="bw-banner" id="tn-banner"></div>
      <div class="bw-help" id="tn-help"></div>`;
    this.el = { board: this.app.hud.querySelector('#tn-board'), banner: this.app.hud.querySelector('#tn-banner'), help: this.app.hud.querySelector('#tn-help') };
  }

  banner(text, cls = '', ms = 1800) {
    const b = this.el.banner;
    b.textContent = text;
    b.className = 'bw-banner show ' + cls;
    clearTimeout(this._bt);
    if (ms) this._bt = setTimeout(() => (b.className = 'bw-banner'), ms);
  }

  pointLabel(team) {
    const a = this.score[team], b = this.score[this.other(team)];
    if (a >= 3 && b >= 3) return a === b ? '40' : a > b ? 'AV' : '40';
    return ['0', '15', '30', '40'][Math.min(3, a)];
  }

  scoreText() {
    const a = this.score.A, b = this.score.B;
    if (a >= 3 && b >= 3) {
      if (a === b) return 'Égalité';
      return `Avantage ${TEAM_NAMES[a > b ? 'A' : 'B']}`;
    }
    return `${this.pointLabel('A')} - ${this.pointLabel('B')}`;
  }

  renderBoard() {
    const row = (t) => `<tr style="--c:${TEAM_COLORS[t]}">
      <th><i></i>${this.teams[t].map((p) => esc(p.name)).join(' & ')}${this.servingTeam === t && this.phase !== 'end' ? ' <span class="srv">🎾</span>' : ''}</th>
      <td class="g">${this.games[t]}</td><td class="p">${this.phase === 'end' ? '' : this.pointLabel(t)}</td></tr>`;
    this.el.board.innerHTML = `<table><tr class="hd"><th>Premier à ${this.gamesToWin} jeu${this.gamesToWin > 1 ? 'x' : ''}</th><td>Jeux</td><td>Points</td></tr>${row('A')}${row('B')}</table>`;
  }

  // ---------- Déroulé d'un point ----------
  get server() { return this.teams[this.servingTeam][this.serverIdx[this.servingTeam]]; }

  startPoint(first = false) {
    this.phase = 'serve';
    this.phaseT = first ? -1.5 : 0;
    this.plan = null;
    this.ball.live = false;
    this.ball.bounces = 0;
    this.trailPts = [];
    const st = this.servingTeam, rt = this.other(st);
    const srv = this.server;
    const deuce = this.pointNo % 2 === 0;
    // Le serveur au fond, son partenaire au filet ; côté receveur : un au fond, un au filet
    this.teams[st].forEach((p) => { p.role = p === srv ? 'back' : 'front'; });
    const recvIdx = (this.serverIdx[rt] + (deuce ? 0 : 1)) % this.teams[rt].length;
    this.teams[rt].forEach((p, k) => { p.role = k === recvIdx ? 'back' : 'front'; });
    const ss = this.sideOf(st), rs = this.sideOf(rt);
    // À droite du serveur sur le côté "égalité"
    const srvX = (deuce ? 1 : -1) * 1.4 * ss;
    srv.pos.set(srvX, 0, ss * (HALF_L + 0.4));
    srv.target.copy(srv.pos);
    this.serveX = srvX;
    this.teams[st].forEach((p) => { if (p !== srv) { p.pos.set(-srvX * 1.3, 0, ss * FRONT_Z); p.target.copy(p.pos); } });
    this.teams[rt].forEach((p) => {
      if (p.role === 'back') p.pos.set(-srvX * 1.5, 0, rs * (HALF_L - 0.5));
      else p.pos.set(srvX * 1.3, 0, rs * FRONT_Z);
      p.target.copy(p.pos);
    });
    this.all.forEach((p) => { p.swingT = -1; p.cooldown = 0; p.pendingHit = null; });
    this.ball.pos.set(srv.pos.x + 0.3 * ss, 1.0, srv.pos.z);
    this.renderBoard();
    this.el.help.innerHTML = srv.human
      ? `<b>${esc(srv.name)}</b> sert : fais un geste de raquette avec ton téléphone !`
      : 'Balance ton téléphone comme une raquette <b>au moment où la balle arrive</b> !';
    this.syncControllers();
  }

  syncControllers() {
    this.all.filter((p) => p.human).forEach((p) => {
      this.app.send(p.id, {
        t: 'tennis', phase: this.phase, team: TEAM_NAMES[p.team], color: TEAM_COLORS[p.team],
        serving: this.phase === 'serve' && this.server === p, score: this.scoreText(),
        games: `${this.games.A} - ${this.games.B}`,
        win: this.phase === 'end' ? this.winner === p.team : undefined,
        winner: this.phase === 'end' ? TEAM_NAMES[this.winner] : undefined,
      });
    });
  }

  input(pid, m) {
    if (this.phase === 'end') {
      if (m.t === 'btn' && m.b === 'again') this.app.restartGame();
      if (m.t === 'btn' && m.b === 'menu') this.app.backToLobby();
      return;
    }
    if (m.t !== 'swing') return;
    const p = this.all.find((q) => q.id === pid);
    if (!p) return;
    const power = Math.max(0.15, Math.min(1, m.power ?? 0.6));
    if (this.phase === 'serve' && this.server === p && this.phaseT > 0.3) return this.doServe(power);
    if (this.phase !== 'rally' || p.cooldown > 0) return;
    const plan = this.plan;
    if (plan && plan.p === p) {
      const err = this.time - plan.tc; // < 0 = en avance
      if (err > -0.5 && err < 0.25) {
        // En avance : on garde le coup et il part au moment où la balle arrive
        if (err < 0) { p.pendingHit = { power, err }; p.cooldown = 0.6; return; }
        return this.hit(p, power, err);
      }
    }
    // Coup dans le vide
    this.startSwing(p, this.ball.pos.x * this.sideOf(p.team) < p.pos.x * this.sideOf(p.team) ? 'back' : 'fore');
    p.cooldown = 0.35;
  }

  doServe(power) {
    const srv = this.server;
    const ss = this.sideOf(this.servingTeam);
    const deuce = this.pointNo % 2 === 0;
    // Diagonale vers le carré de service adverse
    const tx = (deuce ? -1 : 1) * ss * (1.2 + Math.random() * 2.2);
    const tz = -ss * (SERVICE_Z - 1.2 - Math.random() * 2.2);
    this.ball.pos.set(srv.pos.x + 0.35 * ss * (srv.avatar.hand === 'gauche' ? -1 : 1) * -1, 2.7, srv.pos.z - ss * 0.2);
    this.launchTo(new THREE.Vector3(tx, 0, tz), 17 + power * 11, 1.25);
    this.startSwing(srv, 'serve');
    this.ball.serve = true;
    this.ball.live = true;
    this.el.help.innerHTML = 'Balance ton téléphone comme une raquette <b>au moment où la balle arrive</b> !';
    this.ball.lastTeam = this.servingTeam;
    this.ball.bounces = 0;
    this.phase = 'rally';
    sfx('hit', power);
    this.planReturn();
    this.syncControllers();
  }

  hit(p, power, err) {
    const s = this.sideOf(p.team);
    const volley = this.plan.volley;
    // Le moment de la frappe oriente la balle : en avance = croisé, en retard = décroisé
    const hand = p.avatar.hand === 'gauche' ? -1 : 1;
    const base = (Math.random() - 0.5) * 5;
    let tx = base + err * 9 * hand * s + (Math.random() - 0.5) * 0.8;
    tx = THREE.MathUtils.clamp(tx, -HALF_W - 0.6, HALF_W + 0.6);
    const depth = volley ? 3.5 + power * 4 : 6 + power * 4.8 + (Math.random() - 0.5) * 1.2;
    const tz = -s * Math.min(depth, HALF_L + 0.5);
    const speed = (volley ? 15 : 12) + power * 13;
    this.launchTo(new THREE.Vector3(tx, 0, tz), speed, volley ? 1.15 : 1.35);
    if (!(p.swingT >= 0 && p.swingT < 0.2)) this.startSwing(p, this.plan.stroke);
    p.pendingHit = null;
    this.ball.serve = false;
    this.ball.lastTeam = p.team;
    this.ball.bounces = 0;
    this.plan = null;
    p.cooldown = 0.35;
    sfx('hit', power);
    if (p.human) this.app.send(p.id, { t: 'vibrate', ms: power > 0.75 ? [40, 30, 60] : 50 });
    this.planReturn();
  }

  // Lance la balle de sa position vers un point au sol, en passant au-dessus du filet
  launchTo(target, speed, netClear) {
    const b = this.ball;
    const from = b.pos.clone();
    const dx = target.x - from.x, dz = target.z - from.z;
    const dist = Math.hypot(dx, dz);
    let T = dist / speed;
    for (let it = 0; it < 30; it++) {
      const vy = (target.y - from.y + 0.5 * G * T * T) / T;
      const tn = Math.abs(from.z) / Math.abs(dz / T);
      const yNet = from.y + vy * tn - 0.5 * G * tn * tn;
      if (Math.sign(from.z) === Math.sign(target.z) || yNet > netClear) break;
      T *= 1.06;
    }
    const vy = (target.y - from.y + 0.5 * G * T * T) / T;
    b.vel.set(dx / T, vy, dz / T);
  }

  // Simule la trajectoire pour savoir où et quand l'équipe adverse peut frapper
  simulate(maxT = 4) {
    const pos = this.ball.pos.clone(), vel = this.ball.vel.clone();
    const pts = [];
    let bounces = 0, t = 0, firstBounce = null;
    while (t < maxT) {
      vel.y -= G * STEP;
      pos.addScaledVector(vel, STEP);
      t += STEP;
      if (pos.y < BALL_R && vel.y < 0) {
        pos.y = BALL_R; vel.y = -vel.y * 0.72; vel.x *= 0.86; vel.z *= 0.86;
        bounces++;
        if (!firstBounce) firstBounce = { pos: pos.clone(), t };
        if (bounces >= 2) break;
      }
      pts.push({ t, pos: pos.clone(), bounces });
    }
    return { pts, firstBounce };
  }

  planReturn() {
    const team = this.other(this.ball.lastTeam);
    const s = this.sideOf(team);
    const { pts, firstBounce } = this.simulate();
    this.plan = null;
    if (!firstBounce) return;
    const fb = firstBounce.pos;
    const inCourt = this.ball.serve
      ? Math.abs(fb.z) <= SERVICE_Z + 0.05 && Math.abs(fb.x) <= SINGLE_W + 0.05 && Math.sign(fb.z) === s
      : Math.abs(fb.x) <= HALF_W + 0.05 && Math.abs(fb.z) <= HALF_L + 0.05 && Math.sign(fb.z) === s;
    if (!inCourt) return; // la balle sort : on la laisse passer
    const front = this.teams[team].find((p) => p.role === 'front');
    const back = this.teams[team].find((p) => p.role === 'back') || this.teams[team][0];
    // Volée au filet ?
    if (!this.ball.serve && front && Math.random() < 0.75) {
      const v = pts.find((q) => q.bounces === 0 && q.pos.z * s > 1.2 && q.pos.z * s < FRONT_Z + 1.6 && q.pos.y > 0.35 && q.pos.y < 1.9);
      if (v && Math.abs(v.pos.x - front.pos.x) < 6.5 * v.t + 0.6) return this.setPlan(front, v, true);
    }
    // Coup après le rebond, quand la balle est à bonne hauteur
    const after = pts.filter((q) => q.bounces === 1 && q.t > firstBounce.t + 0.12);
    let c = after.find((q) => q.pos.y < 1.25 && q.t > firstBounce.t + 0.35) || after[Math.floor(after.length * 0.5)];
    if (c && Math.abs(c.pos.z) > HALF_L + 2.5) c = after.find((q) => Math.abs(q.pos.z) <= HALF_L + 2.5) || c;
    if (c) this.setPlan(back, c, false);
  }

  setPlan(p, q, volley) {
    const s = this.sideOf(p.team);
    const right = new THREE.Vector3(s, 0, 0); // la droite du joueur
    const hand = p.avatar.hand === 'gauche' ? -1 : 1;
    // Coup droit ou revers : le côté le plus proche
    const foreSpot = q.pos.clone().addScaledVector(right, -0.75 * hand);
    const backSpot = q.pos.clone().addScaledVector(right, 0.75 * hand);
    const fore = foreSpot.distanceTo(p.pos) <= backSpot.distanceTo(p.pos) + 0.8;
    const spot = fore ? foreSpot : backSpot;
    spot.y = 0;
    spot.z += s * 0.25;
    this.plan = { p, tc: this.time + q.t, point: q.pos.clone(), spot, volley, stroke: fore ? 'fore' : 'back', cpuSkill: 0.78 + Math.random() * 0.12 };
    p.target.copy(spot);
  }

  startSwing(p, type) { p.swingT = 0; p.swingType = type; }

  pointTo(team, reason) {
    if (this.phase !== 'rally') return;
    this.phase = 'point';
    this.phaseT = 0;
    this.plan = null;
    this.score[team]++;
    const msgs = { net: 'Dans le filet !', out: 'Faute ! Balle dehors', double: '' };
    const humanScorer = this.teams[team].some((p) => p.human);
    let text = `Point ${TEAM_NAMES[team]} !`;
    if (reason !== 'double') text = `${msgs[reason]}  •  Point ${TEAM_NAMES[team]}`;
    const a = this.score[team], b = this.score[this.other(team)];
    if (a >= 4 && a - b >= 2) {
      this.games[team]++;
      this.score = { A: 0, B: 0 };
      this.pointNo = 0;
      if (this.games[team] >= this.gamesToWin) {
        this.winner = team;
        this.endT = 0;
        this.banner(`Jeu ${TEAM_NAMES[team]} !`, 'strike', 1800);
        sfx('strike');
        this.pendingEnd = true;
      } else {
        this.banner(`Jeu ${TEAM_NAMES[team]} !`, 'strike', 1800);
        sfx('strike');
        this.serverIdx[this.servingTeam] = (this.serverIdx[this.servingTeam] + 1) % this.teams[this.servingTeam].length;
        this.servingTeam = this.other(this.servingTeam);
      }
    } else {
      this.pointNo++;
      this.banner(text, reason === 'double' ? 'spare' : 'gutter', 1700);
      sfx(humanScorer ? 'spare' : 'click');
    }
    this.fanCheer = 1.5;
    this.renderBoard();
    this.syncControllers();
  }

  endGame() {
    this.phase = 'end';
    this.pendingEnd = false;
    this.renderBoard();
    this.el.help.innerHTML = '';
    sfx('win');
    this.banner(`🏆 L'équipe ${TEAM_NAMES[this.winner]} gagne !`, 'win', 0);
    this.ball.pos.set(0, -5, 0);
    // Les gagnants au centre, les autres derrière
    this.teams[this.winner].forEach((p, k) => { p.pos.set(-0.8 + k * 1.6, 0, 3); p.target.copy(p.pos); });
    this.teams[this.other(this.winner)].forEach((p, k) => { p.pos.set(-2.6 + k * 5.2, 0, 0.8); p.target.copy(p.pos); });
    this.syncControllers();
  }

  // ---------- Boucle ----------
  update(dt) {
    this.time += dt;
    this.phaseT = (this.phaseT ?? 0) + dt;
    this.snow.update(dt);
    twinkle(this.lights, this.time);

    // Physique de la balle (pas fixe, comme la simulation)
    if (this.phase === 'rally' || this.phase === 'point') {
      this.acc += dt;
      while (this.acc >= STEP) { this.acc -= STEP; this.stepBall(); }
    } else this.acc = 0;

    // Service : la balle dans la main du serveur
    if (this.phase === 'serve') {
      const srv = this.server;
      const ss = this.sideOf(this.servingTeam);
      this.ball.pos.set(srv.pos.x - 0.3 * ss, 1.0 + Math.abs(Math.sin(this.time * 3)) * 0.15, srv.pos.z - ss * 0.15);
      if (!srv.human && this.phaseT > 1.4) this.doServe(0.45 + Math.random() * 0.4);
    }

    // IA : les lutins frappent au bon moment
    const plan = this.plan;
    if (this.phase === 'rally' && plan && !plan.p.human && this.time >= plan.tc - 0.02) {
      if (Math.random() < plan.cpuSkill) this.hit(plan.p, 0.4 + Math.random() * 0.4, (Math.random() - 0.5) * 0.3);
      else { this.startSwing(plan.p, plan.stroke); this.plan = null; }
    }
    // Coup d'un humain enregistré en avance
    if (this.phase === 'rally' && plan && plan.p.human && plan.p.pendingHit) {
      if (this.time >= plan.tc - 0.12 && plan.p.swingT < 0) this.startSwing(plan.p, plan.stroke);
      if (this.time >= plan.tc) this.hit(plan.p, plan.p.pendingHit.power, plan.p.pendingHit.err);
    }
    // Un humain qui n'a pas frappé à temps
    if (this.phase === 'rally' && plan && plan.p.human && this.time > plan.tc + 0.3) this.plan = null;

    if (this.phase === 'point' && this.phaseT > 2.0) {
      if (this.pendingEnd) this.endGame();
      else this.startPoint();
    }

    this.updatePlayers(dt);
    this.updateFans(dt);

    // Balle, ombre, traînée
    this.ballMesh.position.copy(this.ball.pos);
    this.ballShadow.position.set(this.ball.pos.x, 0.01, this.ball.pos.z);
    this.ballShadow.visible = this.ball.pos.y > -1;
    if (this.phase === 'rally' || this.phase === 'point') {
      this.trailPts.unshift(this.ball.pos.clone());
      this.trailPts.length = Math.min(this.trailPts.length, this.trail.length * 2);
    } else this.trailPts = [];
    this.trail.forEach((t, i) => {
      const q = this.trailPts[i * 2 + 1];
      t.visible = !!q && this.ball.vel.length() > 8;
      if (q) t.position.copy(q);
    });

    // Caméra derrière l'équipe Rouge, qui suit un peu la balle
    if (this.phase === 'end') {
      const a = this.time * 0.25;
      this.camPos.set(Math.sin(a) * 2.5, 2.2, 8.5);
      this.camLook.set(0, 1.4, 2.5);
    } else {
      this.camPos.set(THREE.MathUtils.clamp(this.ball.pos.x * 0.25, -2, 2), 8.2, 23.5);
      this.camLook.set(THREE.MathUtils.clamp(this.ball.pos.x * 0.2, -2, 2), 0.5, -1.5);
    }
    const k = Math.min(1, dt * 2.5);
    this.camera.position.lerp(this.camPos, k);
    this.camTarget.lerp(this.camLook, k);
    this.camera.lookAt(this.camTarget);
  }

  stepBall() {
    const b = this.ball;
    if (!b.live) return;
    const prevZ = b.pos.z;
    b.vel.y -= G * STEP;
    b.pos.addScaledVector(b.vel, STEP);
    // Filet
    if (Math.sign(prevZ) !== Math.sign(b.pos.z) && b.pos.y < NET_H + BALL_R && Math.abs(b.pos.x) < HALF_W + 0.9) {
      b.pos.z = prevZ;
      b.vel.set(b.vel.x * 0.2, -1, -b.vel.z * 0.15);
      this.pointTo(this.other(b.lastTeam), 'net');
      return;
    }
    // Rebond
    if (b.pos.y < BALL_R && b.vel.y < 0) {
      b.pos.y = BALL_R;
      b.vel.y = -b.vel.y * 0.72; b.vel.x *= 0.86; b.vel.z *= 0.86;
      if (this.phase !== 'rally') { if (b.vel.length() < 0.5) b.live = false; return; }
      sfx('click');
      const recv = this.other(b.lastTeam);
      const side = Math.sign(b.pos.z) === this.sideOf(recv) ? recv : b.lastTeam;
      if (side === b.lastTeam) return this.pointTo(recv, 'net');
      b.bounces++;
      if (b.bounces === 1) {
        const inCourt = b.serve
          ? Math.abs(b.pos.z) <= SERVICE_Z + 0.05 && Math.abs(b.pos.x) <= SINGLE_W + 0.05
          : Math.abs(b.pos.x) <= HALF_W + 0.05 && Math.abs(b.pos.z) <= HALF_L + 0.05;
        if (!inCourt) return this.pointTo(recv, 'out');
      } else return this.pointTo(b.lastTeam, 'double');
    }
  }

  updatePlayers(dt) {
    const b = this.ball;
    this.all.forEach((p) => {
      const s = this.sideOf(p.team);
      p.cooldown = Math.max(0, p.cooldown - dt);
      // Où aller
      if (this.phase === 'rally' && !(this.plan && this.plan.p === p)) {
        const coming = b.lastTeam !== p.team;
        if (p.role === 'front') p.target.set(THREE.MathUtils.clamp(b.pos.x * 0.5, -3.5, 3.5) + (p.k ? 0.6 : -0.6) * s, 0, s * FRONT_Z);
        else p.target.set(THREE.MathUtils.clamp(b.pos.x * 0.6, -4.5, 4.5), 0, s * (coming ? BACK_Z : BACK_Z - 0.6));
      }
      const d = p.target.clone().sub(p.pos);
      d.y = 0;
      const maxStep = 7.5 * dt;
      const moving = d.length() > 0.05;
      if (d.length() > maxStep) d.setLength(maxStep);
      if (this.phase !== 'serve' && this.phase !== 'end') p.pos.add(d);
      const m = p.mesh;
      m.position.set(p.pos.x, moving && this.phase === 'rally' ? Math.abs(Math.sin(this.time * 14 + p.k)) * 0.08 : 0, p.pos.z);
      let yaw = s > 0 ? Math.PI : 0;
      const arm = p.arm;
      const other = m.userData.arms[p.avatar.hand === 'gauche' ? 'right' : 'left'];
      // Animation de frappe
      if (p.swingT >= 0) {
        p.swingT += dt;
        const k = Math.min(1, p.swingT / 0.32);
        const hand = p.avatar.hand === 'gauche' ? -1 : 1;
        if (p.swingType === 'serve') {
          arm.rotation.x = THREE.MathUtils.lerp(-3.0, -0.4, k);
          arm.rotation.z = 0;
        } else {
          const dir = p.swingType === 'fore' ? 1 : -1;
          arm.rotation.x = -1.4;
          arm.rotation.z = hand * THREE.MathUtils.lerp(dir * 1.2, -dir * 1.0, k) * -1;
          yaw += hand * dir * THREE.MathUtils.lerp(0.9, -0.9, k);
        }
        if (p.swingT > 0.45) { p.swingT = -1; arm.rotation.z = 0; }
      } else {
        const live = p.human ? this.app.armOf(p.id) : null;
        let target = -0.9; // raquette prête
        if (this.phase === 'serve' && this.server === p) target = -0.5;
        if (live != null) target = Math.max(-2.9, Math.min(1.5, -live));
        arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, target, Math.min(1, dt * 12));
        arm.rotation.z = THREE.MathUtils.lerp(arm.rotation.z, 0, Math.min(1, dt * 8));
        // Regarde la balle
        if (this.phase === 'rally') yaw += THREE.MathUtils.clamp(Math.atan2(b.pos.x - p.pos.x, Math.abs(b.pos.z - p.pos.z) + 1) * -s * 0.6, -0.6, 0.6);
      }
      if (this.phase === 'end') {
        const win = p.team === this.winner;
        yaw = 0;
        if (win) {
          m.position.y = Math.abs(Math.sin(this.time * 6 + p.k)) * 0.45;
          arm.rotation.x = -2.8 + Math.sin(this.time * 8) * 0.2;
          other.rotation.x = -2.8 + Math.cos(this.time * 8) * 0.2;
        } else {
          arm.rotation.x = 0.2; other.rotation.x = 0.2;
          m.userData.headG.rotation.x = 0.35;
        }
      } else other.rotation.x = THREE.MathUtils.lerp(other.rotation.x, -0.3, dt * 4);
      m.rotation.y = yaw;
    });
  }

  updateFans(dt) {
    this.fanCheer = Math.max(0, (this.fanCheer || 0) - dt);
    const cheer = this.fanCheer > 0 || this.phase === 'end';
    this.fans.forEach((f) => {
      f.ph += dt;
      const amp = cheer ? 0.3 : 0.05;
      f.m.position.y = f.baseY + Math.abs(Math.sin(f.ph * (cheer ? 9 : 2.5))) * amp;
      if (!f.deer && f.m.userData.arms) {
        const up = cheer ? -2.7 + Math.sin(f.ph * 12) * 0.3 : -0.2;
        f.m.userData.arms.right.rotation.x = THREE.MathUtils.lerp(f.m.userData.arms.right.rotation.x, up, dt * 8);
        f.m.userData.arms.left.rotation.x = THREE.MathUtils.lerp(f.m.userData.arms.left.rotation.x, up, dt * 8);
      }
    });
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  dispose() { this.app.hud.innerHTML = ''; }
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
