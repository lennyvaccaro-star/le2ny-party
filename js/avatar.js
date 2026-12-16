import * as THREE from 'three';

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...opts });

// Personnage façon "Mii" construit avec des formes simples
export function buildAvatar(a) {
  const g = new THREE.Group();
  const skin = mat(a.skin, { roughness: 0.75 });
  const shirt = mat(a.shirt);
  const pants = mat('#2b2f45');
  const hairM = mat(a.hairColor, { roughness: 0.9 });

  // Jambes
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.38, 6, 12), pants);
    leg.position.set(side * 0.1, 0.3, 0);
    leg.castShadow = true;
    g.add(leg);
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 8), mat('#1a1a1a'));
    shoe.scale.set(1, 0.6, 1.5);
    shoe.position.set(side * 0.1, 0.05, 0.03);
    g.add(shoe);
  }
  // Corps
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.3, 8, 16), shirt);
  body.position.y = 0.83;
  body.scale.set(1, 1, 0.8);
  body.castShadow = true;
  g.add(body);

  // Bras (pivot à l'épaule)
  const arms = {};
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.25, 1.0, 0);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.32, 6, 10), shirt);
    arm.position.y = -0.2;
    arm.castShadow = true;
    pivot.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), skin);
    hand.position.y = -0.42;
    pivot.add(hand);
    pivot.rotation.z = side * 0.12;
    g.add(pivot);
    arms[side === 1 ? 'right' : 'left'] = pivot;
  }

  // Tête
  const headG = new THREE.Group();
  headG.position.y = 1.36;
  g.add(headG);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 24, 18), skin);
  head.scale.set(1, 1.08, 1);
  head.castShadow = true;
  headG.add(head);
  const eyeM = mat('#141414', { roughness: 0.3 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), eyeM);
    eye.scale.set(0.8, 1.3, 0.6);
    eye.position.set(side * 0.075, 0.03, 0.195);
    headG.add(eye);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mat('#ff8a8a', { transparent: true, opacity: 0.55 }));
    cheek.scale.set(1, 0.6, 0.3);
    cheek.position.set(side * 0.13, -0.05, 0.17);
    headG.add(cheek);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.01, 6, 16, Math.PI), mat('#6b2b2b'));
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.06, 0.2);
  headG.add(smile);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), skin);
  nose.position.set(0, -0.01, 0.215);
  headG.add(nose);

  // Cheveux
  const hairTop = () => {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.225, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hairM);
    h.scale.set(1, 1.0, 1);
    h.position.y = 0.03;
    h.rotation.x = -0.25;
    return h;
  };
  if (a.hair === 'court') {
    headG.add(hairTop());
  } else if (a.hair === 'long') {
    headG.add(hairTop());
    const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.22, 6, 14), hairM);
    back.scale.set(1.1, 1, 0.55);
    back.position.set(0, -0.12, -0.1);
    headG.add(back);
  } else if (a.hair === 'pics') {
    headG.add(hairTop());
    for (let i = 0; i < 9; i++) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 6), hairM);
      const ang = (i / 9) * Math.PI * 2;
      s.position.set(Math.cos(ang) * 0.1, 0.2, Math.sin(ang) * 0.1 - 0.02);
      s.rotation.set(Math.sin(ang) * 0.6, 0, -Math.cos(ang) * 0.6);
      headG.add(s);
    }
  } else if (a.hair === 'chignon') {
    headG.add(hairTop());
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), hairM);
    bun.position.set(0, 0.22, -0.08);
    headG.add(bun);
  }

  // Chapeaux de Noël
  if (a.hat === 'pere-noel' || a.hat === 'lutin') {
    const red = a.hat === 'lutin' ? mat('#1e8a3c') : mat('#d62828');
    const white = mat('#ffffff', { roughness: 1 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.045, 10, 24), white);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.12;
    headG.add(band);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, a.hat === 'lutin' ? 0.45 : 0.34, 20), red);
    cone.position.set(0, 0.3, -0.03);
    cone.rotation.x = -0.35;
    headG.add(cone);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), a.hat === 'lutin' ? mat('#f4c430') : white);
    pom.position.set(0, a.hat === 'lutin' ? 0.5 : 0.44, -0.12);
    headG.add(pom);
  } else if (a.hat === 'renne') {
    const brown = mat('#7a4a22');
    for (const side of [-1, 1]) {
      const main = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.26, 8), brown);
      main.position.set(side * 0.12, 0.28, 0);
      main.rotation.z = -side * 0.35;
      headG.add(main);
      for (const k of [0.3, 0.6]) {
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.12, 6), brown);
        br.position.set(side * (0.12 + k * 0.09), 0.2 + k * 0.2, 0);
        br.rotation.z = side * 0.9;
        headG.add(br);
      }
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), mat('#ff1e1e', { emissive: '#ff0000', emissiveIntensity: 0.6 }));
    nose.position.set(0, -0.01, 0.225);
    headG.add(nose);
  } else if (a.hat === 'couronne') {
    const gold = mat('#f4c430', { metalness: 0.8, roughness: 0.25 });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 20, 1, true), gold);
    ring.position.y = 0.2;
    headG.add(ring);
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 6), gold);
      const ang = (i / 6) * Math.PI * 2;
      p.position.set(Math.cos(ang) * 0.16, 0.27, Math.sin(ang) * 0.16);
      headG.add(p);
    }
  }

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData = { arms, headG, body };
  return g;
}

// Petite étiquette de nom au-dessus d'un perso
export function makeLabel(text, color = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.font = 'bold 64px "Trebuchet MS", sans-serif';
  const w = Math.min(500, x.measureText(text).width + 60);
  x.fillStyle = 'rgba(0,0,0,0.55)';
  roundRect(x, (512 - w) / 2, 14, w, 100, 40);
  x.fill();
  x.fillStyle = color;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.scale.set(1.2, 0.3, 1);
  s.renderOrder = 10;
  return s;
}

function roundRect(x, X, Y, W, H, r) {
  x.beginPath();
  x.moveTo(X + r, Y);
  x.arcTo(X + W, Y, X + W, Y + H, r);
  x.arcTo(X + W, Y + H, X, Y + H, r);
  x.arcTo(X, Y + H, X, Y, r);
  x.arcTo(X, Y, X + W, Y, r);
  x.closePath();
}
