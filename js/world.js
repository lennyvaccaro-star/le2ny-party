import * as THREE from 'three';

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  return renderer;
}

// Flocons qui tombent
export function createSnow(scene, area = 40, count = 1500, center = new THREE.Vector3()) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = center.x + (Math.random() - 0.5) * area;
    pos[i * 3 + 1] = Math.random() * 14;
    pos[i * 3 + 2] = center.z + (Math.random() - 0.5) * area;
    speed[i] = 0.4 + Math.random() * 0.8;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(255,255,255,0.8)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.PointsMaterial({ size: 0.12, map: tex, transparent: true, depthWrite: false });
  const pts = new THREE.Points(geo, m);
  scene.add(pts);
  let time = 0;
  return {
    points: pts,
    update(dt) {
      time += dt;
      for (let i = 0; i < count; i++) {
        pos[i * 3 + 1] -= speed[i] * dt;
        pos[i * 3] += Math.sin(time + i) * 0.15 * dt;
        if (pos[i * 3 + 1] < 0) pos[i * 3 + 1] = 14;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

// Sapin de Noël avec boules et étoile
export function makeTree(scale = 1, lights = []) {
  const g = new THREE.Group();
  const green = new THREE.MeshStandardMaterial({ color: '#1f6b3a', roughness: 0.8 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.5, 10), new THREE.MeshStandardMaterial({ color: '#5b3a1e' }));
  trunk.position.y = 0.25;
  g.add(trunk);
  const levels = [[1.0, 1.1, 0.9], [0.8, 1.0, 1.55], [0.58, 0.85, 2.15], [0.36, 0.7, 2.65]];
  const ballColors = ['#e63946', '#f4c430', '#4cc9f0', '#ffffff', '#ff7ab8'];
  for (const [r, h, y] of levels) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 18), green);
    c.position.y = y;
    c.castShadow = true;
    g.add(c);
    for (let i = 0; i < 7; i++) {
      const ang = Math.random() * Math.PI * 2;
      const hh = Math.random() * 0.6;
      const rr = r * (1 - hh / h * 1.1) * 0.95 + 0.02;
      const col = ballColors[Math.floor(Math.random() * ballColors.length)];
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: col, metalness: 0.6, roughness: 0.2, emissive: col, emissiveIntensity: 0.25 }));
      b.position.set(Math.cos(ang) * rr, y - h / 2 + hh + 0.05, Math.sin(ang) * rr);
      g.add(b);
      lights.push(b);
    }
  }
  const star = new THREE.Mesh(starGeometry(0.22, 0.09), new THREE.MeshStandardMaterial({ color: '#ffd84a', emissive: '#ffb700', emissiveIntensity: 1.2 }));
  star.position.y = 3.1;
  g.add(star);
  g.scale.setScalar(scale);
  return g;
}

function starGeometry(R, r) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const rad = i % 2 === 0 ? R : r;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    i === 0 ? s.moveTo(x, y) : s.lineTo(x, y);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }).translate(0, 0, -0.025);
}

// Guirlande lumineuse entre deux points
export function makeStringLights(from, to, n, out) {
  const g = new THREE.Group();
  const colors = ['#ff3b3b', '#ffd23b', '#3bff7a', '#3bb7ff', '#ff6bd6'];
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = new THREE.Vector3().lerpVectors(from, to, t);
    p.y -= Math.sin(t * Math.PI) * 0.4;
    pts.push(p);
    const col = colors[i % colors.length];
    const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.5 });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), m);
    b.position.copy(p);
    b.position.y -= 0.06;
    g.add(b);
    out.push(b);
  }
  const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#203020' }));
  g.add(wire);
  return g;
}

export function twinkle(lights, time) {
  for (let i = 0; i < lights.length; i++) {
    const m = lights[i].material;
    m.emissiveIntensity = (m.userData.base ?? (m.userData.base = m.emissiveIntensity)) * (0.55 + 0.45 * Math.sin(time * 2.2 + i * 1.7));
  }
}

// Cadeau emballé
export function makeGift(size, color, ribbon = '#f4c430') {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.8, size), new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
  box.position.y = size * 0.4;
  box.castShadow = true;
  g.add(box);
  const rm = new THREE.MeshStandardMaterial({ color: ribbon, metalness: 0.4, roughness: 0.3 });
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(size * 1.02, size * 0.82, size * 0.15), rm);
  r1.position.y = size * 0.4; g.add(r1);
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(size * 0.15, size * 0.82, size * 1.02), rm);
  r2.position.y = size * 0.4; g.add(r2);
  const bow = new THREE.Mesh(new THREE.TorusKnotGeometry(size * 0.1, size * 0.03, 32, 6), rm);
  bow.position.y = size * 0.85; g.add(bow);
  return g;
}
