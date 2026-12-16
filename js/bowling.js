import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { buildAvatar, makeLabel } from './avatar.js?v=5';
import { createSnow, makeTree, makeStringLights, twinkle, makeGift } from './world.js?v=5';
import { sfx, rollStart, rollStop } from './audio.js?v=5';

// Dimensions (mètres)
const LANE_HALF = 0.53;
const GUTTER_W = 0.24;
const HEAD_PIN_Z = -18.29;
const LANE_END_Z = -19.25;
const BALL_R = 0.109;
const PIN_H = 0.38;
const PIN_SPACING = 0.3048;
const ROW_DZ = 0.264;

function pinSpots() {
  const spots = [];
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i <= row; i++) {
      spots.push(new THREE.Vector3((i - row / 2) * PIN_SPACING, PIN_H / 2, HEAD_PIN_Z - row * ROW_DZ));
    }
  }
  return spots;
}

export class Bowling {
  constructor(app, players, nFrames = 5) {
    this.app = app;
    this.players = players.map((p) => ({ ...p, rolls: [], frames: [] }));
    this.nFrames = nFrames;
    this.frame = 0;
    this.turn = 0; // index joueur
    this.phase = 'intro';
    this.time = 0;
    this.lights = [];
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.05, 200);
    this.camTarget = new THREE.Vector3();
    this.camPos = new THREE.Vector3(0, 6, 8);
    this.camLook = new THREE.Vector3(0, 0, -18);
    this.camera.position.set(0, 6, 8);
    this.aim = { x: 0, angle: 0, spin: 0 };
    this.buildScene();
    this.buildPhysics();
    this.buildHud();
    this.resetAllPins();
    this.startTurn(true);
  }

  // ---------- Décor ----------
  buildScene() {
    const s = this.scene;
    s.background = new THREE.Color('#0b1a33');
    s.fog = new THREE.Fog('#0b1a33', 18, 55);

    // Ciel étoilé
    const starGeo = new THREE.BufferGeometry();
    const sp = [];
    for (let i = 0; i < 800; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.45;
      const r = 90;
      sp.push(Math.cos(th) * Math.sin(ph) * r, Math.cos(ph) * r * 0.6 + 8, Math.sin(th) * Math.sin(ph) * r - 10);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    s.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.35, fog: false })));
    const moon = new THREE.Mesh(new THREE.SphereGeometry(3, 24, 16), new THREE.MeshBasicMaterial({ color: '#fff6d8', fog: false }));
    moon.position.set(-30, 35, -70);
    s.add(moon);

    s.add(new THREE.HemisphereLight('#9fb8ff', '#ffffff', 0.55));
    const moonLight = new THREE.DirectionalLight('#cfdcff', 1.1);
    moonLight.position.set(-6, 14, 2);
    moonLight.target.position.set(0, 0, -9);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(2048, 2048);
    Object.assign(moonLight.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 });
    moonLight.shadow.bias = -0.0005;
    s.add(moonLight, moonLight.target);
    const warm1 = new THREE.PointLight('#ffb36b', 18, 12, 1.6);
    warm1.position.set(0, 3, HEAD_PIN_Z + 1.5);
    const warm2 = new THREE.PointLight('#ffcf9e', 10, 10, 1.6);
    warm2.position.set(0, 3, 2);
    s.add(warm1, warm2);

    // Sol enneigé
    const snowMat = new THREE.MeshStandardMaterial({ color: '#eef3ff', roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), snowMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.62;
    ground.receiveShadow = true;
    s.add(ground);
    // Bosses de neige
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1 + Math.random() * 2, 16, 8), snowMat);
      const side = Math.random() < 0.5 ? -1 : 1;
      m.position.set(side * (4 + Math.random() * 20), -0.9 - Math.random(), 6 - Math.random() * 40);
      m.scale.y = 0.4;
      s.add(m);
    }

    // Piste en bois
    const laneTex = this.makeLaneTexture();
    const laneLen = 1.5 - LANE_END_Z;
    const lane = new THREE.Mesh(new THREE.BoxGeometry(LANE_HALF * 2, 0.6, laneLen), [
      new THREE.MeshStandardMaterial({ color: '#8a5a33' }), new THREE.MeshStandardMaterial({ color: '#8a5a33' }),
      new THREE.MeshStandardMaterial({ map: laneTex, roughness: 0.25, metalness: 0.05 }),
      new THREE.MeshStandardMaterial({ color: '#8a5a33' }), new THREE.MeshStandardMaterial({ color: '#8a5a33' }), new THREE.MeshStandardMaterial({ color: '#8a5a33' }),
    ]);
    lane.position.set(0, -0.3, (1.5 + LANE_END_Z) / 2);
    lane.receiveShadow = true;
    s.add(lane);
    // Zone d'élan (plus large)
    const approach = new THREE.Mesh(new THREE.BoxGeometry(10, 0.6, 8.5), new THREE.MeshStandardMaterial({ color: '#c99b63', roughness: 0.4 }));
    approach.position.set(0, -0.3, 5.75);
    approach.receiveShadow = true;
    s.add(approach);
    // Ligne de faute
    const foul = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.002, 0.03), new THREE.MeshBasicMaterial({ color: '#d62828' }));
    foul.position.set(0, 0.002, 0.02);
    s.add(foul);

    // Gouttières
    const gutterMat = new THREE.MeshStandardMaterial({ color: '#9aa3ad', metalness: 0.7, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const gut = new THREE.Mesh(new THREE.CylinderGeometry(GUTTER_W / 2, GUTTER_W / 2, laneLen, 16, 1, true, -Math.PI / 2, Math.PI), gutterMat);
      gut.material.side = THREE.DoubleSide;
      gut.rotation.x = Math.PI / 2;
      gut.position.set(side * (LANE_HALF + GUTTER_W / 2), 0, (1.5 + LANE_END_Z) / 2);
      s.add(gut);
      // Rebord rouge et blanc (sucre d'orge)
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, laneLen), new THREE.MeshStandardMaterial({ map: this.makeCandyTexture(), roughness: 0.4 }));
      rail.position.set(side * (LANE_HALF + GUTTER_W + 0.04), 0.0, (1.5 + LANE_END_Z) / 2);
      rail.castShadow = true;
      s.add(rail);
    }

    // Fond de piste : arche avec enseigne
    const archMat = new THREE.MeshStandardMaterial({ color: '#7a1f2b', roughness: 0.7 });
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 0.4), archMat);
    archTop.position.set(0, 1.6, LANE_END_Z - 0.6);
    s.add(archTop);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.95), new THREE.MeshBasicMaterial({ map: this.makeSignTexture() }));
    sign.position.set(0, 1.6, LANE_END_Z - 0.39);
    s.add(sign);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.8, 0.4), archMat);
      post.position.set(side * 1.55, 0.5, LANE_END_Z - 0.6);
      s.add(post);
    }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.6), new THREE.MeshStandardMaterial({ color: '#141414' }));
    back.position.set(0, 0.2, LANE_END_Z - 1.3);
    s.add(back);
    const pitFloor = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.1, 1.4), new THREE.MeshStandardMaterial({ color: '#1c1c1c' }));
    pitFloor.position.set(0, -0.62, LANE_END_Z - 0.65);
    s.add(pitFloor);

    // Pistes voisines décoratives
    const pinMatDeco = this.makePinMaterial();
    for (const side of [-1, 1]) {
      const n = lane.clone();
      n.position.x = side * 3.4;
      s.add(n);
      for (const sp of pinSpots()) {
        const p = new THREE.Mesh(this.pinGeometry(), pinMatDeco);
        p.position.set(sp.x + side * 3.4, PIN_H / 2, sp.z);
        s.add(p);
      }
    }

    // Sapins le long de la piste
    for (let z = 2; z > -20; z -= 4.5) {
      for (const side of [-1, 1]) {
        const t = makeTree(0.7 + Math.random() * 0.4, this.lights);
        t.position.set(side * (5.6 + Math.random() * 1.5), -0.62, z + Math.random());
        s.add(t);
      }
    }
    const bigTree = makeTree(1.4, this.lights);
    bigTree.position.set(-4.8, -0.62, 8.8);
    s.add(bigTree);
    const giftColors = ['#e63946', '#2a9d8f', '#7b61ff', '#f4a261', '#1d7a46'];
    for (let i = 0; i < 8; i++) {
      const g = makeGift(0.3 + Math.random() * 0.25, giftColors[i % 5], i % 2 ? '#ffffff' : '#f4c430');
      g.position.set(-4.8 + (Math.random() - 0.5) * 2.4, 0, 8.8 + (Math.random() - 0.5) * 2);
      g.position.y = -0.62;
      g.rotation.y = Math.random() * 3;
      s.add(g);
    }

    // Poteaux + guirlandes lumineuses au-dessus de la piste
    const poleMat = new THREE.MeshStandardMaterial({ color: '#2a2a2a', metalness: 0.5 });
    for (let z = -2; z > -19; z -= 5) {
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.6, 8), poleMat);
        pole.position.set(side * 2.2, 1.18, z);
        s.add(pole);
      }
      s.add(makeStringLights(new THREE.Vector3(-2.2, 2.9, z), new THREE.Vector3(2.2, 2.9, z), 14, this.lights));
      if (z - 5 > -19) {
        for (const side of [-1, 1]) s.add(makeStringLights(new THREE.Vector3(side * 2.2, 2.9, z), new THREE.Vector3(side * 2.2, 2.9, z - 5), 14, this.lights));
      }
    }

    this.snow = createSnow(s, 30, 1800, new THREE.Vector3(0, 0, -6));
    this.buildCrowd();

    // Flèche de visée
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(-0.04, 0); arrowShape.lineTo(0.04, 0); arrowShape.lineTo(0.04, 2.2); arrowShape.lineTo(0.12, 2.2);
    arrowShape.lineTo(0, 2.6); arrowShape.lineTo(-0.12, 2.2); arrowShape.lineTo(-0.04, 2.2); arrowShape.closePath();
    this.aimArrow = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.75, depthWrite: false }));
    this.aimArrow.rotation.x = -Math.PI / 2;
    this.aimArrow.position.y = 0.01;
    s.add(this.aimArrow);

    // Quilles
    this.pinMat = this.makePinMaterial();
    this.pinMeshes = pinSpots().map(() => {
      const m = new THREE.Mesh(this.pinGeometry(), this.pinMat);
      m.castShadow = true;
      s.add(m);
      return m;
    });

    // Boule
    this.ballMesh = new THREE.Group();
    const ballCore = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 24), new THREE.MeshStandardMaterial({ color: '#e63946', metalness: 0.35, roughness: 0.18 }));
    ballCore.castShadow = true;
    this.ballMesh.add(ballCore);
    this.ballCore = ballCore;
    const holeM = new THREE.MeshBasicMaterial({ color: '#111' });
    for (const [a, b] of [[0, 0], [0.32, 0.25], [0.32, -0.25]]) {
      const h = new THREE.Mesh(new THREE.CircleGeometry(0.016, 12), holeM);
      const dir = new THREE.Vector3(Math.sin(b), Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b)).normalize();
      h.position.copy(dir.clone().multiplyScalar(BALL_R + 0.0015));
      h.lookAt(dir.clone().multiplyScalar(2));
      this.ballMesh.add(h);
    }
    // Petit flocon blanc dessiné sur la boule
    const flake = new THREE.Mesh(new THREE.CircleGeometry(0.03, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    flake.position.set(0, 0, -BALL_R - 0.001);
    flake.rotation.y = Math.PI;
    this.ballMesh.add(flake);
    s.add(this.ballMesh);

    // Avatars des joueurs
    this.players.forEach((p, i) => {
      const av = buildAvatar(p.avatar);
      const label = makeLabel(p.name, p.color);
      label.position.y = 2.05;
      av.add(label);
      s.add(av);
      p.mesh = av;
      const spots = [[1.95, 1.8], [-1.95, 1.8], [2.4, 2.7], [-2.4, 2.7]];
      p.bench = new THREE.Vector3(spots[i][0], 0, spots[i][1]);
      p.benchRot = Math.PI + Math.sign(spots[i][0]) * 0.5;
      av.position.copy(p.bench);
      av.rotation.y = p.benchRot;
    });
  }

  pinGeometry() {
    if (this._pinGeo) return this._pinGeo;
    const prof = [[0, 0], [0.03, 0], [0.045, 0.015], [0.057, 0.08], [0.06, 0.12], [0.056, 0.165], [0.04, 0.22], [0.026, 0.26], [0.024, 0.28], [0.03, 0.315], [0.032, 0.34], [0.027, 0.365], [0.014, 0.379], [0, 0.382]];
    const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 20);
    g.translate(0, -PIN_H / 2, 0);
    const pos = g.attributes.position;
    const col = [];
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + PIN_H / 2;
      const red = (y > 0.235 && y < 0.25) || (y > 0.262 && y < 0.275);
      col.push(...(red ? [0.85, 0.08, 0.12] : [1, 1, 1]));
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    this._pinGeo = g;
    return g;
  }

  makePinMaterial() {
    return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.05 });
  }

  makeLaneTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 2048;
    const x = c.getContext('2d');
    const boards = 39;
    for (let i = 0; i < boards; i++) {
      const l = 70 + Math.random() * 10;
      x.fillStyle = `hsl(${30 + Math.random() * 6}, 55%, ${l - 8}%)`;
      x.fillRect((i / boards) * 256, 0, 256 / boards + 1, 2048);
      x.fillStyle = 'rgba(90,50,20,0.25)';
      x.fillRect((i / boards) * 256, 0, 1, 2048);
    }
    // Flèches de visée (à ~4,5 m de la ligne de faute)
    const laneLen = 1.5 - LANE_END_Z;
    const yAt = (z) => ((1.5 - z) / laneLen) * 2048;
    x.fillStyle = '#7a1020';
    for (let k = -3; k <= 3; k++) {
      const cx = 128 + k * 5 * (256 / boards);
      const cy = yAt(-4.6) + Math.abs(k) * 14;
      x.beginPath(); x.moveTo(cx, cy - 20); x.lineTo(cx - 4, cy + 6); x.lineTo(cx + 4, cy + 6); x.closePath(); x.fill();
      x.beginPath(); x.arc(cx, yAt(-2.2), 2.5, 0, Math.PI * 2); x.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.flipY = true;
    // La texture est appliquée sur la face supérieure : on oriente pour que le haut de l'image soit côté joueur
    t.rotation = Math.PI;
    t.center.set(0.5, 0.5);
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
    t.repeat.set(1, 120);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  makeSignTexture() {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 300;
    const x = c.getContext('2d');
    x.fillStyle = '#5a1020'; x.fillRect(0, 0, 1024, 300);
    x.strokeStyle = '#f4c430'; x.lineWidth = 10; x.strokeRect(12, 12, 1000, 276);
    x.fillStyle = '#ffffff';
    x.font = 'bold 120px "Trebuchet MS", sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.shadowColor = '#ffcc33'; x.shadowBlur = 25;
    x.fillText('LE2NY PARTY', 512, 130);
    x.font = 'bold 54px "Trebuchet MS", sans-serif';
    x.fillStyle = '#f4c430';
    x.fillText('★ Bowling de Noël ★', 512, 235);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // ---------- Physique ----------
  buildPhysics() {
    const w = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
    w.allowSleep = true;
    w.solver.iterations = 12;
    this.world = w;
    const laneM = new CANNON.Material('lane');
    const ballM = new CANNON.Material('ball');
    const pinM = new CANNON.Material('pin');
    w.addContactMaterial(new CANNON.ContactMaterial(ballM, laneM, { friction: 0.04, restitution: 0.05 }));
    w.addContactMaterial(new CANNON.ContactMaterial(pinM, laneM, { friction: 0.35, restitution: 0.2 }));
    w.addContactMaterial(new CANNON.ContactMaterial(ballM, pinM, { friction: 0.1, restitution: 0.45 }));
    w.addContactMaterial(new CANNON.ContactMaterial(pinM, pinM, { friction: 0.2, restitution: 0.55 }));

    const box = (hx, hy, hz, x, y, z, m = laneM) => {
      const b = new CANNON.Body({ mass: 0, material: m, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)) });
      b.position.set(x, y, z);
      w.addBody(b);
      return b;
    };
    const laneLen = 1.5 - LANE_END_Z;
    const zc = (1.5 + LANE_END_Z) / 2;
    box(LANE_HALF, 0.3, laneLen / 2, 0, -0.3, zc);
    for (const side of [-1, 1]) {
      box(GUTTER_W / 2, 0.3, laneLen / 2, side * (LANE_HALF + GUTTER_W / 2), -0.3 - 0.1, zc); // fond de gouttière
      box(0.04, 0.3, laneLen / 2, side * (LANE_HALF + GUTTER_W + 0.04), -0.2, zc); // rebord
      box(0.15, 1.5, 1, side * 1.4, 0, LANE_END_Z - 0.8); // côtés de la fosse
    }
    box(1.5, 0.05, 0.8, 0, -0.62, LANE_END_Z - 0.7); // fond de fosse
    box(1.5, 1, 0.1, 0, 0, LANE_END_Z - 1.35); // rideau du fond
    box(5, 0.3, 4.25, 0, -0.3, 5.75); // zone d'élan (pour les lancers en arrière)
    box(5, 1, 0.1, 0, 0.5, 10.1); // mur derrière la foule

    this.ball = new CANNON.Body({ mass: 6.5, material: ballM, shape: new CANNON.Sphere(BALL_R), linearDamping: 0.02, angularDamping: 0.02 });
    this.ball.allowSleep = false;
    w.addBody(this.ball);

    this.pinBodies = pinSpots().map(() => {
      const b = new CANNON.Body({ mass: 1.55, material: pinM, linearDamping: 0.15, angularDamping: 0.35 });
      b.addShape(new CANNON.Cylinder(0.035, 0.058, PIN_H * 0.72, 10), new CANNON.Vec3(0, -PIN_H * 0.14, 0));
      b.addShape(new CANNON.Cylinder(0.028, 0.03, PIN_H * 0.28, 8), new CANNON.Vec3(0, PIN_H * 0.36, 0));
      b.sleepSpeedLimit = 0.05;
      b.sleepTimeLimit = 0.4;
      w.addBody(b);
      return b;
    });
  }

  resetAllPins() {
    pinSpots().forEach((sp, i) => {
      const b = this.pinBodies[i];
      if (!b.world) this.world.addBody(b);
      b.position.set(sp.x, sp.y + 0.001, sp.z);
      b.quaternion.set(0, 0, 0, 1);
      b.velocity.setZero(); b.angularVelocity.setZero();
      b.sleep();
      this.pinMeshes[i].visible = true;
    });
    this.syncMeshes();
  }

  standingPins() {
    const up = new CANNON.Vec3();
    return this.pinBodies.map((b) => {
      if (!b.world) return false;
      b.quaternion.vmult(new CANNON.Vec3(0, 1, 0), up);
      return up.y > 0.85 && b.position.y > 0.1 && Math.abs(b.position.x) < LANE_HALF + 0.05 && b.position.z > LANE_END_Z;
    });
  }

  sweepFallen() {
    const st = this.standingPins();
    this.pinBodies.forEach((b, i) => {
      if (!st[i] && b.world) { this.world.removeBody(b); this.pinMeshes[i].visible = false; }
      else if (b.world) { b.velocity.setZero(); b.angularVelocity.setZero(); b.sleep(); }
    });
  }

  syncMeshes() {
    this.pinBodies.forEach((b, i) => {
      this.pinMeshes[i].position.copy(b.position);
      this.pinMeshes[i].quaternion.copy(b.quaternion);
    });
    this.ballMesh.position.copy(this.ball.position);
    this.ballMesh.quaternion.copy(this.ball.quaternion);
  }

  // ---------- HUD ----------
  buildHud() {
    const hud = this.app.hud;
    hud.innerHTML = `
      <div class="bw-board" id="bw-board"></div>
      <div class="bw-banner" id="bw-banner"></div>
      <div class="bw-help" id="bw-help"></div>
      <div class="bw-speed" id="bw-speed"></div>`;
    this.el = {
      board: hud.querySelector('#bw-board'),
      banner: hud.querySelector('#bw-banner'),
      help: hud.querySelector('#bw-help'),
      speed: hud.querySelector('#bw-speed'),
    };
    this.renderBoard();
  }

  banner(text, cls = '', ms = 1800) {
    const b = this.el.banner;
    b.textContent = text;
    b.className = 'bw-banner show ' + cls;
    clearTimeout(this._bt);
    if (ms) this._bt = setTimeout(() => (b.className = 'bw-banner'), ms);
  }

  renderBoard() {
    const rows = this.players.map((p, pi) => {
      const fr = scoreFrames(p.rolls, this.nFrames);
      const cells = [];
      for (let f = 0; f < this.nFrames; f++) {
        const d = fr[f] || { marks: [], total: null };
        const last = f === this.nFrames - 1;
        const nMarks = last ? 3 : 2;
        const marks = Array.from({ length: nMarks }, (_, k) => `<span>${d.marks[k] ?? ''}</span>`).join('');
        const cur = pi === this.turn && f === this.frame && this.phase !== 'end' ? ' cur' : '';
        cells.push(`<td class="fr${last ? ' last' : ''}${cur}"><div class="mk">${marks}</div><div class="tt">${d.total ?? ''}</div></td>`);
      }
      const total = fr.reduce((a, d) => (d.total != null ? d.total : a), 0);
      return `<tr class="${pi === this.turn && this.phase !== 'end' ? 'active' : ''}"><th style="--c:${p.color}"><i></i>${esc(p.name)}</th>${cells.join('')}<td class="sum">${total}</td></tr>`;
    });
    const head = Array.from({ length: this.nFrames }, (_, i) => `<td>${i + 1}</td>`).join('');
    this.el.board.innerHTML = `<table><tr class="hd"><th></th>${head}<td>Total</td></tr>${rows.join('')}</table>`;
  }

  // ---------- Déroulé ----------
  get current() { return this.players[this.turn]; }

  startTurn(first = false) {
    const p = this.current;
    this.phase = first ? 'intro' : 'aim';
    this.rollInFrame = 0;
    this.frameRolls = [];
    this.aim = { x: 0, angle: 0, spin: 0 };
    this.resetAllPins();
    this.placeBallForAim();
    this.resetCrowd();
    // Le joueur actif s'avance, les autres attendent sur le côté
    this.players.forEach((q) => {
      q.mesh.position.copy(q.bench);
      q.mesh.rotation.set(0, q.benchRot, 0);
      q.mesh.userData.arms.right.rotation.x = 0;
      q.mesh.userData.arms.left.rotation.x = 0;
    });
    this.renderBoard();
    this.setBallColor(p.color);
    this.banner(`${p.name}, à toi !`, 'turn', 1600);
    this.el.help.innerHTML = 'Bouge avec ◀ ▶, vise avec ↺ ↻, puis <b>maintiens le gros bouton</b>, balance le bras et <b>lâche</b> pour lancer !';
    this.el.speed.textContent = '';
    this.el.help.style.display = '';
    if (first) {
      this.camPos.set(0, 4, -8);
      this.camLook.set(0, 0, HEAD_PIN_Z);
      this.introT = 0;
    } else this.phase = 'aim';
    this.syncControllers();
  }

  placeBallForAim() {
    this.ball.velocity.setZero(); this.ball.angularVelocity.setZero();
    this.ball.position.set(this.aim.x, BALL_R + 0.02, 0.9);
    this.ball.quaternion.set(0, 0, 0, 1);
    this.ball.type = CANNON.Body.KINEMATIC;
  }

  syncControllers() {
    const cur = this.current;
    this.players.forEach((p) => {
      this.app.send(p.id, {
        t: 'bowl', phase: this.phase, myTurn: p.id === cur.id, current: cur.name,
        frame: this.frame + 1, nFrames: this.nFrames, spin: this.aim.spin,
      });
    });
  }

  input(pid, m) {
    if (this.phase === 'end') {
      if (m.t === 'btn' && m.b === 'again') this.app.restartGame();
      if (m.t === 'btn' && m.b === 'menu') this.app.backToLobby();
      return;
    }
    if (pid !== this.current.id) return;
    if (this.phase !== 'aim' && this.phase !== 'grip') return;
    if (m.t === 'btn') {
      if (m.b === 'left') this.aim.x = Math.max(-0.42, this.aim.x - 0.05);
      if (m.b === 'right') this.aim.x = Math.min(0.42, this.aim.x + 0.05);
      if (m.b === 'aimL') this.aim.angle = Math.max(-0.06, this.aim.angle - 0.01);
      if (m.b === 'aimR') this.aim.angle = Math.min(0.06, this.aim.angle + 0.01);
      if (this.phase === 'aim') this.placeBallForAim();
    }
    if (m.t === 'grip' && m.down && this.phase === 'aim') {
      this.phase = 'grip';
      this.gripT = 0;
    }
    if (m.t === 'grip' && !m.down && this.phase === 'grip') {
      // Comme sur la Wii : lâcher la boule quand le bras est encore en arrière = elle part derrière !
      const live = this.app.armOf(pid);
      const backward = !!m.backward || (live != null && armTarget(live) > 1.25);
      this.throwBall(m.power ?? 0.5, m.spin ?? 0, backward);
    }
  }

  throwBall(power, spin, backward = false) {
    power = Math.max(0.12, Math.min(1, power));
    spin = Math.max(-1, Math.min(1, spin));
    this.phase = 'release';
    this.releaseT = 0;
    this.releaseFrom = 1.9;
    this.pending = { power, spin, backward };
    this.syncControllers();
  }

  launch() {
    const { power, spin, backward } = this.pending;
    this.backward = backward;
    if (backward) return this.launchBackward(power);
    const speed = 4.2 + power * 7.3; // m/s
    this.spin = spin;
    this.ball.type = CANNON.Body.DYNAMIC;
    this.ball.mass = 6.5; this.ball.updateMassProperties();
    this.ball.position.set(this.aim.x, BALL_R + 0.005, 0.3);
    this.wasGutter = false;
    this.ball.velocity.set(Math.sin(this.aim.angle) * speed, 0, -Math.cos(this.aim.angle) * speed);
    this.ball.angularVelocity.set(-speed / BALL_R, 0, 0);
    this.ball.wakeUp();
    this.phase = 'rolling';
    this.el.help.style.display = 'none';
    this.rollT = 0;
    this.settleT = 0;
    this.standingBefore = this.standingPins().filter(Boolean).length;
    this.hitSound = false;
    this.el.speed.textContent = `${Math.round(speed * 3.6)} km/h`;
    sfx('throw');
    rollStart();
    this.syncControllers();
  }

  launchBackward(power) {
    const speed = 3 + power * 4;
    const hand = this.ballMesh.position;
    this.ball.type = CANNON.Body.DYNAMIC;
    this.ball.mass = 6.5; this.ball.updateMassProperties();
    this.ball.position.set(hand.x, Math.max(BALL_R + 0.01, hand.y), Math.max(1.7, hand.z + 0.2));
    this.ball.velocity.set((Math.random() - 0.5) * 0.6, 0, speed);
    this.ball.angularVelocity.set(speed / BALL_R, 0, 0);
    this.ball.wakeUp();
    this.wasGutter = false;
    this.phase = 'rolling';
    this.el.help.style.display = 'none';
    this.rollT = 0;
    this.settleT = 0;
    this.standingBefore = this.standingPins().filter(Boolean).length;
    this.hitSound = true;
    this.el.speed.textContent = '';
    this.crowd.forEach((c) => { c.panic = 0.01; });
    sfx('oops');
    rollStart();
    this.syncControllers();
  }

  // ---------- La foule aux têtes de mèmes (derrière le joueur) ----------
  buildCrowd() {
    this.crowd = [];
    const loader = new THREE.TextureLoader();
    const exts = ['jpg', 'png', 'jpeg', 'webp', 'gif', 'JPG', 'PNG', 'JPEG'];
    const shirts = ['#e63946', '#2a9d8f', '#f4a261', '#7b61ff', '#1d7a46', '#2f6fde', '#ff7ab8', '#f4c430', '#222', '#fff'];
    const N = 10;
    for (let i = 0; i < N; i++) {
      const g = new THREE.Group();
      const shirt = new THREE.MeshStandardMaterial({ color: shirts[i], roughness: 0.6 });
      const dark = new THREE.MeshStandardMaterial({ color: '#2b2f45' });
      for (const sx of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.36, 4, 8), dark);
        leg.position.set(sx * 0.09, 0.28, 0); g.add(leg);
      }
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.28, 6, 12), shirt);
      body.position.y = 0.8; g.add(body);
      const arms = [];
      for (const sx of [-1, 1]) {
        const piv = new THREE.Group();
        piv.position.set(sx * 0.24, 0.98, 0);
        const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.3, 4, 8), shirt);
        a.position.y = -0.19; piv.add(a);
        g.add(piv); arms.push(piv);
      }
      // Tête carrée : l'image du mème sur les 4 côtés
      const side = new THREE.MeshStandardMaterial({ color: '#ffffff', map: this.memePlaceholder(i + 1) });
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), [side, side, side, side, side, side]);
      head.position.y = 1.33;
      g.add(head);
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      // Charge memes/1.jpg (ou .png, .webp…) s'il existe
      const tryLoad = (k) => {
        if (k >= exts.length) return;
        loader.load(`memes/${i + 1}.${exts[k]}`, (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          side.map = squareCrop(tex);
          side.needsUpdate = true;
        }, undefined, () => tryLoad(k + 1));
      };
      tryLoad(0);
      const row = i < 5 ? 0 : 1;
      const base = new THREE.Vector3(-2.4 + (i % 5) * 1.2 + (row ? 0.6 : 0), 0, 6.6 + row * 1.3);
      g.position.copy(base);
      g.rotation.y = Math.PI;
      this.scene.add(g);
      this.crowd.push({ g, base, arms, head, panic: 0, hit: false, phase: Math.random() * 6, spin: 0, vel: new THREE.Vector3() });
    }
  }

  memePlaceholder(n) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    const hue = (n * 37) % 360;
    x.fillStyle = `hsl(${hue},70%,55%)`; x.fillRect(0, 0, 256, 256);
    x.fillStyle = '#fff'; x.font = 'bold 120px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(String(n), 128, 115);
    x.font = 'bold 28px sans-serif'; x.fillText('ton mème ici', 128, 205);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  resetCrowd() {
    if (!this.crowd) return;
    this.crowd.forEach((c) => {
      c.panic = 0; c.hit = false; c.spin = 0; c.vel.set(0, 0, 0);
      c.g.position.copy(c.base);
      c.g.rotation.set(0, Math.PI, 0);
    });
  }

  updateCrowd(dt) {
    const ball = this.ball.position;
    this.crowd.forEach((c, i) => {
      c.phase += dt;
      if (c.hit) {
        // Touché : il s'envole en tournant puis retombe à plat
        c.vel.y -= 9.8 * dt;
        c.g.position.addScaledVector(c.vel, dt);
        if (c.g.position.y < 0) { c.g.position.y = 0; c.vel.set(0, 0, 0); }
        c.g.rotation.y += c.spin * dt;
        c.spin *= 0.98;
        c.g.rotation.x = THREE.MathUtils.lerp(c.g.rotation.x, -Math.PI / 2, Math.min(1, dt * 4));
        return;
      }
      if (c.panic > 0) {
        // Panique : ils sautent et courent en rond, bras en l'air
        c.panic += dt;
        const r = 0.45;
        const a = c.panic * 6 + i;
        c.g.position.set(c.base.x + Math.cos(a) * r, Math.abs(Math.sin(c.panic * 11 + i)) * 0.35, c.base.z + Math.sin(a) * r);
        c.g.rotation.y = -a;
        c.arms[0].rotation.z = -2.6 + Math.sin(c.panic * 20) * 0.4;
        c.arms[1].rotation.z = 2.6 + Math.cos(c.panic * 20) * 0.4;
        // La boule les percute
        if (this.backward && ball.distanceTo(new THREE.Vector3(c.g.position.x, BALL_R, c.g.position.z)) < 0.42) {
          c.hit = true;
          const v = this.ball.velocity;
          c.vel.set(v.x * 0.5 + (Math.random() - 0.5) * 1.5, 4 + Math.random() * 2, Math.max(1.5, v.z * 0.6));
          c.spin = (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 6);
          sfx('boing');
        }
      } else {
        // Attente tranquille
        c.g.position.y = Math.abs(Math.sin(c.phase * 2 + i)) * 0.04;
        c.arms[0].rotation.z = -0.15; c.arms[1].rotation.z = 0.15;
        c.g.rotation.y = Math.PI + Math.sin(c.phase * 0.7 + i) * 0.3;
      }
    });
  }

  afterRoll() {
    rollStop();
    const standingNow = this.standingPins().filter(Boolean).length;
    const knocked = this.standingBefore - standingNow;
    const p = this.current;
    p.rolls.push(knocked);
    this.frameRolls.push(knocked);
    const fr = this.frameRolls;
    const last = this.frame === this.nFrames - 1;
    let done = false;
    let resetPins = false;
    let msg = `${knocked} quille${knocked > 1 ? 's' : ''}`;
    let cls = '';
    const gutter = this.wasGutter && knocked === 0;

    if (!last) {
      if (fr.length === 1 && knocked === 10) { msg = 'STRIKE !'; cls = 'strike'; done = true; }
      else if (fr.length === 2) { if (fr[0] + fr[1] === 10) { msg = 'SPARE !'; cls = 'spare'; } done = true; }
    } else {
      if (fr.length === 1) { if (knocked === 10) { msg = 'STRIKE !'; cls = 'strike'; resetPins = true; } }
      else if (fr.length === 2) {
        if (fr[0] === 10) { if (knocked === 10) { msg = 'STRIKE !'; cls = 'strike'; } resetPins = true; if (knocked !== 10) resetPins = false; }
        else if (fr[0] + fr[1] === 10) { msg = 'SPARE !'; cls = 'spare'; resetPins = true; }
        else done = true;
      } else done = true;
    }
    if (this.backward) { msg = 'Oups… mauvais sens ! 😱'; cls = 'gutter'; this.backward = false; }
    else if (gutter) { msg = 'Gouttière…'; cls = 'gutter'; sfx('gutter'); }
    else if (cls === 'strike') { sfx('strike'); this.app.send(p.id, { t: 'vibrate', ms: [80, 60, 80, 60, 200] }); }
    else if (cls === 'spare') sfx('spare');
    this.banner(msg, cls, 2000);
    this.renderBoard();

    this.phase = 'result';
    this.resultT = 0;
    this.resultNext = () => {
      if (done) this.nextPlayer();
      else {
        if (resetPins) this.resetAllPins(); else this.sweepFallen();
        this.syncMeshes();
        this.placeBallForAim();
        this.phase = 'aim';
        this.el.help.style.display = '';
        this.syncControllers();
      }
    };
  }

  nextPlayer() {
    this.turn++;
    if (this.turn >= this.players.length) { this.turn = 0; this.frame++; }
    if (this.frame >= this.nFrames) return this.endGame();
    this.startTurn();
  }

  endGame() {
    this.phase = 'end';
    this.renderBoard();
    const totals = this.players.map((p) => ({ p, t: totalScore(p.rolls, this.nFrames) })).sort((a, b) => b.t - a.t);
    const best = totals[0];
    sfx('win');
    this.el.help.innerHTML = '';
    this.banner(`🏆 ${best.p.name} gagne avec ${best.t} points !`, 'win', 0);
    // Podium
    totals.forEach(({ p }, rank) => {
      const xs = [0, -0.9, 0.9, 1.8];
      p.mesh.position.set(xs[rank] ?? 2.6, rank === 0 ? 0.5 : rank === 1 ? 0.3 : rank === 2 ? 0.15 : 0, 2.2);
      p.mesh.rotation.set(0, 0, 0);
    });
    this.podium = new THREE.Group();
    [[0, 0.5, '#f4c430'], [-0.9, 0.3, '#c0c0c0'], [0.9, 0.15, '#cd7f32']].slice(0, totals.length).forEach(([x, h, c]) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, h, 0.8), new THREE.MeshStandardMaterial({ color: c, metalness: 0.5, roughness: 0.3 }));
      b.position.set(x, h / 2, 2.2);
      this.podium.add(b);
    });
    this.scene.add(this.podium);
    this.players.forEach((p) => this.app.send(p.id, { t: 'bowl', phase: 'end', winner: best.p.name, myScore: totalScore(p.rolls, this.nFrames) }));
  }

  // ---------- Boucle ----------
  update(dt) {
    this.time += dt;
    this.snow.update(dt);
    twinkle(this.lights, this.time);
    const p = this.current;
    const av = p.mesh;
    const arm = handArm(p);
    const live = this.app.armOf(p.id); // angle du téléphone (null si pas de capteur)
    const side = p.avatar.hand === 'gauche' ? -1 : 1;
    if (this.phase === 'intro') {
      this.introT += dt;
      if (this.introT > 1.8) { this.phase = 'aim'; this.syncControllers(); }
    }
    if (this.phase === 'result') {
      this.resultT += dt;
      if (this.resultT > 2.3) { this.phase = 'next'; this.resultNext(); }
    }

    if (this.phase === 'aim' || this.phase === 'grip' || this.phase === 'intro') {
      // Le joueur se place pour que sa main (droite ou gauche) soit derrière la boule
      av.position.lerp(new THREE.Vector3(this.aim.x + 0.25 * side, 0, 1.25), Math.min(1, dt * 6));
      av.rotation.y = Math.PI - this.aim.angle;
      if (live != null) {
        // Le bras suit le téléphone, comme sur la Wii
        arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, armTarget(live), Math.min(1, dt * 18));
      } else if (this.phase === 'grip') {
        arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, 1.9, Math.min(1, dt * 5)); // bras en arrière
      } else {
        arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, -0.35, Math.min(1, dt * 5));
      }
      if (this.phase === 'grip') this.gripT += dt;
      // La boule reste dans la main
      av.updateMatrixWorld(true);
      const hand = new THREE.Vector3(0, -0.42 - BALL_R * 0.6, 0.02);
      arm.localToWorld(hand);
      this.ball.position.set(hand.x, Math.max(BALL_R, hand.y), hand.z);
      this.aimArrow.visible = this.phase !== 'intro';
      this.aimArrow.position.set(this.aim.x, 0.012, -0.3);
      this.aimArrow.rotation.z = -this.aim.angle * 6;
      if (this.phase !== 'intro') {
        this.camPos.set(this.aim.x * 0.6, 1.95, 4.0);
        this.camLook.set(this.aim.x * 0.4, 0.0, -14);
      }
    } else if (this.phase === 'release' && this.pending.backward) {
      this.launch();
    } else if (this.phase === 'release') {
      if (this.releaseT === 0) this.releaseFrom = Math.max(arm.rotation.x, 0.6);
      this.releaseT += dt;
      arm.rotation.x = THREE.MathUtils.lerp(this.releaseFrom, -1.0, Math.min(1, this.releaseT / 0.28));
      av.position.z = THREE.MathUtils.lerp(av.position.z, 0.55, Math.min(1, dt * 8));
      av.updateMatrixWorld(true);
      const hand = new THREE.Vector3(0, -0.42, 0);
      arm.localToWorld(hand);
      this.ball.position.set(hand.x, Math.max(BALL_R, hand.y), hand.z);
      if (this.releaseT >= 0.2) this.launch();
    } else if (this.phase === 'rolling' || this.phase === 'result') {
      const target = live != null ? armTarget(live) : -0.3;
      arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, target, Math.min(1, dt * (live != null ? 12 : 2)));
    }

    if (this.phase === 'rolling') {
      this.rollT += dt;
      const b = this.ball;
      // Effet (crochet) qui s'accentue en fin de piste
      if (!this.backward && b.position.z < -1 && b.position.z > HEAD_PIN_Z + 0.5 && Math.abs(b.position.x) < LANE_HALF) {
        const prog = Math.min(1, Math.max(0, (-b.position.z - 5) / 11));
        b.velocity.x += this.spin * 2.4 * prog * prog * dt;
      }
      if (!this.backward && Math.abs(b.position.x) > LANE_HALF + 0.02 && b.position.y < BALL_R && b.position.z > HEAD_PIN_Z + 0.3) {
        this.wasGutter = true;
        const side = Math.sign(b.position.x);
        b.velocity.x = (side * (LANE_HALF + GUTTER_W / 2) - b.position.x) * 4;
      }
      if (!this.hitSound) {
        const anyMoving = this.pinBodies.some((pb) => pb.world && pb.sleepState !== CANNON.Body.SLEEPING && pb.velocity.length() > 0.3);
        if (anyMoving) { this.hitSound = true; rollStop(); sfx('pins', Math.min(1, b.velocity.length() / 9)); }
      }
      const ballDone = (this.backward && this.rollT > 3.2) || b.position.z < LANE_END_Z - 0.3 || b.position.y < -0.3 || this.rollT > 9 || (b.velocity.length() < 0.15 && this.rollT > 1);
      if (ballDone) {
        this.settleT += dt;
        const moving = this.pinBodies.some((pb) => pb.world && pb.velocity.length() > 0.05);
        if ((this.settleT > 1.2 && !moving) || this.settleT > 3.5) this.afterRoll();
      }
      if (this.backward) {
        // La caméra se retourne vers la foule
        this.camPos.set(0, 2.3, 0.6);
        this.camLook.set(b.position.x * 0.4, 0.6, 7.2);
      } else {
        // Caméra : suit la boule puis se pose devant les quilles
        const bz = Math.max(b.position.z, HEAD_PIN_Z + 4.2);
        this.camPos.set(b.position.x * 0.5, 0.85 + (bz < -10 ? 0.25 : 0), bz + 2.8);
        this.camLook.set(b.position.x * 0.3, 0.15, Math.min(bz - 8, HEAD_PIN_Z));
      }
    }
    if (this.phase === 'rolling' || this.phase === 'result') {
      // On garde la caméra sur les quilles pendant le résultat
    }
    if (this.phase === 'end') {
      const t = this.time * 0.3;
      this.camPos.set(Math.sin(t) * 1.2, 1.4, 5.6);
      this.camLook.set(0, 1.75, 2.2);
      this.players.forEach((q, i) => {
        const live = this.app.armOf(q.id) != null;
        const other = q.avatar.hand === 'gauche' ? 'right' : 'left';
        if (!live) handArm(q).rotation.x = -2.6 + Math.sin(this.time * 6 + i) * 0.4;
        q.mesh.userData.arms[other].rotation.x = -2.6 + Math.cos(this.time * 6 + i) * 0.4;
      });
    }
    // Spectateurs qui se balancent ; leur bras suit aussi leur téléphone
    this.players.forEach((q, i) => {
      if (q !== p && this.phase !== 'end') q.mesh.position.y = Math.abs(Math.sin(this.time * 3 + i)) * 0.03;
      const a = this.app.armOf(q.id);
      if (a != null && (q !== p || this.phase === 'end')) {
        const qa = handArm(q);
        qa.rotation.x = THREE.MathUtils.lerp(qa.rotation.x, armTarget(a), Math.min(1, dt * 15));
      }
    });

    this.updateCrowd(dt);
    if (this.ball.type === CANNON.Body.DYNAMIC || this.phase === 'result') this.world.step(1 / 120, dt, 10);
    this.syncMeshes();
    if (this.ball.type === CANNON.Body.KINEMATIC) this.ballMesh.position.copy(this.ball.position);

    // Lissage caméra
    const k = Math.min(1, dt * (this.phase === 'rolling' ? 5 : 3));
    this.camera.position.lerp(this.camPos, k);
    this.camTarget.lerp(this.camLook, k);
    this.camera.lookAt(this.camTarget);
  }

  setBallColor(c) { this.ballCore.material.color.set(c); }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    rollStop();
    this.app.hud.innerHTML = '';
  }
}

// Recadre une image en carré (centre) pour la tête
function squareCrop(tex) {
  const img = tex.image;
  if (!img || !img.width) return tex;
  const s = Math.min(img.width, img.height);
  tex.repeat.set(s / img.width, s / img.height);
  tex.offset.set((1 - s / img.width) / 2, (1 - s / img.height) / 2);
  return tex;
}

// Bras qui tient la manette
export function handArm(p) {
  return p.mesh.userData.arms[p.avatar && p.avatar.hand === 'gauche' ? 'left' : 'right'];
}
// Angle du téléphone -> rotation du bras (téléphone à plat = bras le long du corps)
export function armTarget(a) {
  return Math.max(-2.9, Math.min(2.6, -a));
}

// ---------- Score ----------
export function scoreFrames(rolls, nFrames) {
  const frames = [];
  let i = 0;
  let total = 0;
  for (let f = 0; f < nFrames; f++) {
    const last = f === nFrames - 1;
    const r1 = rolls[i], r2 = rolls[i + 1], r3 = rolls[i + 2];
    if (r1 === undefined) break;
    if (!last) {
      if (r1 === 10) {
        const ok = r2 !== undefined && r3 !== undefined;
        total += ok ? 10 + r2 + r3 : 0;
        frames.push({ marks: ['', 'X'], total: ok ? total : null });
        i += 1;
      } else {
        const m2 = r2 === undefined ? undefined : r1 + r2 === 10 ? '/' : mark(r2);
        let ok = r2 !== undefined;
        if (ok && r1 + r2 === 10) ok = r3 !== undefined;
        if (ok) total += r1 + r2 + (r1 + r2 === 10 ? r3 : 0);
        frames.push({ marks: [mark(r1), m2], total: ok ? total : null });
        i += 2;
      }
    } else {
      const rs = rolls.slice(i, i + 3);
      const marks = [];
      marks[0] = rs[0] === 10 ? 'X' : mark(rs[0]);
      if (rs[1] !== undefined) marks[1] = rs[0] === 10 ? (rs[1] === 10 ? 'X' : mark(rs[1])) : rs[0] + rs[1] === 10 ? '/' : mark(rs[1]);
      if (rs[2] !== undefined) {
        if (rs[0] === 10 && rs[1] !== 10) marks[2] = rs[1] + rs[2] === 10 ? '/' : mark(rs[2]);
        else marks[2] = rs[2] === 10 ? 'X' : mark(rs[2]);
      }
      const needThird = rs[0] === 10 || rs[0] + (rs[1] ?? 0) === 10;
      const complete = rs.length >= (needThird ? 3 : 2);
      if (complete) total += rs.reduce((a, b) => a + b, 0);
      frames.push({ marks, total: complete ? total : null });
    }
  }
  return frames;
}

function mark(n) { return n === undefined ? undefined : n === 0 ? '-' : String(n); }

export function totalScore(rolls, nFrames) {
  const fr = scoreFrames(rolls, nFrames);
  let t = 0;
  for (const f of fr) if (f.total != null) t = f.total;
  return t;
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
