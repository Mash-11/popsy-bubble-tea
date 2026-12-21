// 3D Popsy can, modelled on the Ahyensode renders: a tall slim clear can,
// aluminium can-end with a pull tab, marbled milky tea, boba pearls at the
// bottom and the Popsy logo printed straight onto the plastic.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// Proportions from the reference (diameter : height ≈ 1 : 3.1)
const R = 0.62;
const H = 3.8;
const NECK = 0.22; // height of the tapered shoulder under the lid
const TOP_R = R * 0.9;

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Cream marbling that floats over the coloured tea (painted once, alpha texture).
function marbleTexture() {
  const w = 1024, h = 1024;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const rnd = mulberry(11);
  ctx.filter = 'blur(10px)';
  for (let i = 0; i < 34; i++) {
    const y0 = rnd() * h;
    const amp = 40 + rnd() * 140;
    const freq = 1 + Math.floor(rnd() * 3);
    const phase = rnd() * Math.PI * 2;
    ctx.beginPath();
    for (let x = -20; x <= w + 20; x += 16) {
      const y = y0 + Math.sin((x / w) * Math.PI * 2 * freq + phase) * amp;
      if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    const light = rnd() > 0.4;
    ctx.strokeStyle = light ? `rgba(255,246,232,${0.18 + rnd() * 0.38})` : `rgba(50,24,10,${0.14 + rnd() * 0.2})`;
    ctx.lineWidth = 6 + rnd() * (light ? 38 : 20);
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  // milk foam at the very top
  ctx.filter = 'blur(6px)';
  const g = ctx.createLinearGradient(0, 0, 0, h * 0.12);
  g.addColorStop(0, 'rgba(255,250,240,0.95)');
  g.addColorStop(1, 'rgba(255,250,240,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, -10, w, h * 0.13);
  ctx.filter = 'none';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// The logo exactly as printed on the can: teal cup icon, dark POPSY / BUBBLE,
// teal TEA and two red arcs. Transparent background.
async function logoTexture() {
  try { await document.fonts.load('800 80px Poppins'); await document.fonts.load('500 60px Poppins'); } catch { /* fallback font */ }
  const s = 1024;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const teal = '#3fa69b', dark = '#3a2a22', red = '#d94f5c';
  const cx = s / 2;

  // arcs
  ctx.strokeStyle = red;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, 560, 390, Math.PI * 0.62, Math.PI * 1.22); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, 560, 390, Math.PI * 1.78, Math.PI * 2.38); ctx.stroke();

  // cup icon
  ctx.strokeStyle = teal;
  ctx.lineWidth = 12;
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(cx - 6, 210); ctx.lineTo(cx + 22, 120); ctx.stroke(); // straw
  ctx.beginPath(); ctx.moveTo(cx - 92, 268); ctx.quadraticCurveTo(cx - 88, 200, cx, 198); ctx.quadraticCurveTo(cx + 88, 200, cx + 92, 268); ctx.stroke(); // dome
  ctx.strokeRect(cx - 108, 268, 216, 30); // lid rim
  ctx.beginPath(); ctx.moveTo(cx - 92, 298); ctx.lineTo(cx - 72, 420); ctx.lineTo(cx + 72, 420); ctx.lineTo(cx + 92, 298); ctx.stroke(); // cup
  ctx.lineWidth = 8;
  [[cx - 18, 340, 18], [cx + 14, 372, 15], [cx - 30, 390, 13]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); });

  // words
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = dark;
  ctx.font = '500 104px Poppins, Arial, sans-serif';
  ctx.fillText('POPSY', cx, 548);
  ctx.font = '800 150px Poppins, "Arial Black", sans-serif';
  ctx.fillText('BUBBLE', cx, 690);
  ctx.fillStyle = teal;
  ctx.font = '500 120px Poppins, Arial, sans-serif';
  ctx.fillText('TEA', cx, 820);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Profile of the clear can body (revolved).
function bodyProfile() {
  const pts = [];
  const yb = -H / 2;
  pts.push(new THREE.Vector2(0.001, yb + 0.03));
  // rounded bottom edge
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    pts.push(new THREE.Vector2(R - 0.08 + Math.sin(a) * 0.08, yb + 0.08 - Math.cos(a) * 0.08));
  }
  const yShoulder = H / 2 - NECK;
  pts.push(new THREE.Vector2(R, yShoulder));
  // shoulder curve to the neck
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    const e = t * t * (3 - 2 * t);
    pts.push(new THREE.Vector2(R - (R - TOP_R) * e, yShoulder + t * NECK));
  }
  return pts;
}

// Aluminium can-end: double seam bead, countersink, flat panel.
function lidProfile() {
  const y = H / 2;
  return [
    new THREE.Vector2(0.001, y + 0.02),
    new THREE.Vector2(TOP_R * 0.78, y + 0.02),
    new THREE.Vector2(TOP_R * 0.86, y + 0.0),
    new THREE.Vector2(TOP_R * 0.9, y - 0.02), // countersink
    new THREE.Vector2(TOP_R * 0.94, y + 0.05),
    new THREE.Vector2(TOP_R * 1.0, y + 0.085), // seam top
    new THREE.Vector2(TOP_R * 1.06, y + 0.07),
    new THREE.Vector2(TOP_R * 1.065, y + 0.0),
    new THREE.Vector2(TOP_R * 1.03, y - 0.05),
    new THREE.Vector2(TOP_R * 0.98, y - 0.06),
  ];
}

function pullTab() {
  const shape = new THREE.Shape();
  const w = 0.16, l = 0.34, r = 0.07;
  shape.moveTo(-w / 2 + r, 0);
  shape.lineTo(w / 2 - r, 0);
  shape.quadraticCurveTo(w / 2, 0, w / 2, r);
  shape.lineTo(w / 2, l - r);
  shape.quadraticCurveTo(w / 2, l, w / 2 - r, l);
  shape.lineTo(-w / 2 + r, l);
  shape.quadraticCurveTo(-w / 2, l, -w / 2, l - r);
  shape.lineTo(-w / 2, r);
  shape.quadraticCurveTo(-w / 2, 0, -w / 2 + r, 0);
  const hole = new THREE.Path();
  hole.absellipse(0, l * 0.66, 0.045, 0.07, 0, Math.PI * 2, false, 0);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 16 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  g.addColorStop(0, 'rgba(60,30,0,0.45)');
  g.addColorStop(1, 'rgba(60,30,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export function initCan(canvas, { color = '#7a4127', studio = false, hideCan = false } = {}) {
  const isSmall = window.matchMedia('(max-width: 760px)').matches;
  const lowPower = studio || isSmall || (navigator.hardwareConcurrency || 4) <= 4;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: studio || window.devicePixelRatio < 2, alpha: true, powerPreference: lowPower ? 'default' : 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.25 : 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0.4, 11);

  const key = new THREE.DirectionalLight(0xfff3dc, 2.4);
  key.position.set(-3, 5, 4);
  const fill = new THREE.DirectionalLight(0xffd27a, 1.2);
  fill.position.set(4, 1, 2);
  scene.add(key, fill, new THREE.AmbientLight(0xfff1d6, 0.45));

  const root = new THREE.Group();
  const can = new THREE.Group();
  root.add(can);
  scene.add(root);

  // ── tea (coloured core) + cream marbling layer
  const teaH = H - NECK - 0.12;
  const teaY = -H / 2 + 0.04 + teaH / 2;
  const teaMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.45 });
  const tea = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.955, R * 0.955, teaH, 64), teaMat);
  tea.position.y = teaY;
  can.add(tea);
  const marble = new THREE.Mesh(
    new THREE.CylinderGeometry(R * 0.96, R * 0.96, teaH, 64, 1, true),
    new THREE.MeshStandardMaterial({ map: marbleTexture(), transparent: true, roughness: 0.4, depthWrite: false }),
  );
  marble.position.y = teaY;
  can.add(marble);

  // ── pearls pressed against the bottom
  const pearlGeo = new THREE.SphereGeometry(0.095, 18, 14);
  const pearlMat = new THREE.MeshPhysicalMaterial({ color: 0x1c0e07, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 });
  const PEARLS = 110;
  const pearls = new THREE.InstancedMesh(pearlGeo, pearlMat, PEARLS);
  const pearlBase = [];
  const rnd = mulberry(5);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < PEARLS; i++) {
    const layer = Math.floor(i / 22); // 5 loose layers, thinning out as they rise
    const a = rnd() * Math.PI * 2;
    const r = 0.46 + rnd() * 0.05; // against the wall so they show through the plastic
    const p = new THREE.Vector3(Math.cos(a) * r, -H / 2 + 0.12 + layer * 0.15 + rnd() * 0.12 + (layer > 2 ? rnd() * 0.4 : 0), Math.sin(a) * r);
    pearlBase.push({ p, phase: rnd() * Math.PI * 2 });
    m4.setPosition(p);
    pearls.setMatrixAt(i, m4);
  }
  can.add(pearls);

  // ── clear plastic body
  const glassMat = lowPower
    ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false })
    : new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, thickness: 0.08, roughness: 0.03, ior: 1.45, clearcoat: 1, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const body = new THREE.Mesh(new THREE.LatheGeometry(bodyProfile(), 72), glassMat);
  body.renderOrder = 2;
  can.add(body);

  // ── aluminium can-end + pull tab
  const alu = new THREE.MeshStandardMaterial({ color: 0xe6e8ec, metalness: 1, roughness: 0.2, side: THREE.DoubleSide });
  const lid = new THREE.Mesh(new THREE.LatheGeometry(lidProfile(), 72), alu);
  can.add(lid);
  const tab = new THREE.Mesh(pullTab(), new THREE.MeshStandardMaterial({ color: 0xd9dce1, metalness: 1, roughness: 0.25 }));
  tab.position.set(0, H / 2 + 0.035, 0.05);
  tab.rotation.y = Math.PI;
  can.add(tab);
  const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.02, 16), alu);
  rivet.position.set(0, H / 2 + 0.04, 0.02);
  can.add(rivet);
  const score = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.006, 6, 40, Math.PI * 1.6), new THREE.MeshStandardMaterial({ color: 0xb8bcc3, metalness: 1, roughness: 0.35 }));
  score.rotation.x = -Math.PI / 2;
  score.rotation.z = Math.PI * 1.7;
  score.position.set(0, H / 2 + 0.025, -0.18);
  can.add(score);

  // ── printed logo (wraps ~110° around the front)
  const arc = 1.9;
  const labelH = arc * R * 1.03;
  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(R * 1.004, R * 1.004, labelH, 48, 1, true, -arc / 2, arc),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }),
  );
  label.position.y = 0.18;
  label.renderOrder = 3;
  can.add(label);
  const logoReady = logoTexture().then((tex) => {
    label.material.map = tex;
    label.material.opacity = 1;
    label.material.needsUpdate = true;
  });

  // soft ground shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -H / 2 - 0.02;
  root.add(shadow);

  // floating pearls
  const floaters = [];
  // popping boba in the brand colours: glossy, a little see-through, with a soft inner glow
  const BOBA = [0xe8175d, 0x0fa3a8, 0xff6a00, 0x8e3fb5, 0x23b35a];
  const fMats = BOBA.map((c) => new THREE.MeshPhysicalMaterial({
    color: c, emissive: c, emissiveIntensity: 0.12, roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03,
    transparent: true, opacity: 0.9, depthWrite: false,
  }));
  for (let i = 0; i < (studio ? 0 : lowPower ? 7 : 12); i++) {
    const s = 0.12 + rnd() * 0.2;
    const m = new THREE.Mesh(new THREE.SphereGeometry(s, 24, 18), fMats[i % fMats.length]);
    m.userData = { ang: rnd() * Math.PI * 2, rad: 2.2 + rnd() * 2.6, y: (rnd() - 0.5) * 4, speed: 0.08 + rnd() * 0.2, bob: rnd() * Math.PI * 2 };
    scene.add(m);
    floaters.push(m);
  }

  const state = { scroll: 0, px: 0, py: 0, tx: 0, ty: 0, visible: true, intro: 0 };
  // photo mode: the can itself is a rendered image, this scene only carries the floating pearls
  if (hideCan) { can.visible = false; shadow.visible = false; state.intro = 1; }

  // Studio mode: no loop, no listeners. Renders still frames of the can in any flavour.
  if (studio) {
    shadow.visible = false;
    state.intro = 1;
    const w = canvas.width;
    const h = canvas.height;
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.set(0, 0.25, 9.4);
    camera.updateProjectionMatrix();
    return {
      ready: logoReady.catch(() => {}),
      shot(hex, turn = 0) {
        teaMat.color.set(hex);
        frame(0);
        can.rotation.y = turn;
        can.position.y = 0;
        root.rotation.set(0.06, 0, 0);
        renderer.render(scene, camera);
        return canvas.toDataURL('image/webp', 0.9);
      },
      dispose() { renderer.dispose(); },
    };
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = w / h < 0.8 ? 14 : 10.5;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  function onPointer(e) {
    state.tx = (e.clientX / window.innerWidth) * 2 - 1;
    state.ty = (e.clientY / window.innerHeight) * 2 - 1;
  }
  window.addEventListener('pointermove', onPointer, { passive: true });

  const io = new IntersectionObserver(([entry]) => { state.visible = entry.isIntersecting; });
  io.observe(canvas);

  const timer = new THREE.Timer();
  let raf;
  function frame(t) {
    state.px += (state.tx - state.px) * 0.05;
    state.py += (state.ty - state.py) * 0.05;
    const s = state.scroll;
    can.rotation.y = Math.sin(t * 0.5) * 0.45 + s * Math.PI * 2;
    can.rotation.z = Math.sin(t * 0.7) * 0.03;
    can.position.y = Math.sin(t * 1.0) * 0.08 + 0.1;
    shadow.scale.setScalar(1 - Math.sin(t * 1.0) * 0.05);
    root.rotation.x = state.py * 0.12 + 0.08;
    root.rotation.y = state.px * 0.3;
    root.position.x = s * 2.6;
    root.position.y = -s * 0.8 + (1 - state.intro) * -6;
    root.scale.setScalar((1 - s * 0.3) * (0.6 + state.intro * 0.4));
    marble.material.map.offset.x = t * 0.004;

    for (let i = 0; i < PEARLS; i++) {
      const { p, phase } = pearlBase[i];
      m4.setPosition(p.x, p.y + Math.sin(t * 1.3 + phase) * 0.012, p.z);
      pearls.setMatrixAt(i, m4);
    }
    pearls.instanceMatrix.needsUpdate = true;
    for (const f of floaters) {
      const u = f.userData;
      const a = u.ang + t * u.speed;
      f.position.set(Math.cos(a) * u.rad, u.y + Math.sin(t + u.bob) * 0.3 - s * 3, Math.sin(a) * u.rad - 1.5);
    }
    renderer.render(scene, camera);
  }
  function tick() {
    raf = requestAnimationFrame(tick);
    if (!state.visible) return;
    timer.update();
    frame(timer.getElapsed());
  }
  tick();

  let colorTween = null;
  function setFlavor(hex) {
    const from = teaMat.color.clone();
    const to = new THREE.Color(hex);
    const start = performance.now();
    cancelAnimationFrame(colorTween);
    const step = (now) => {
      const k = Math.min(1, (now - start) / 650);
      teaMat.color.copy(from).lerp(to, 1 - Math.pow(1 - k, 3));
      if (k < 1) colorTween = requestAnimationFrame(step);
    };
    colorTween = requestAnimationFrame(step);
  }

  return {
    state,
    setFlavor,
    frame,
    setScroll(v) { state.scroll = v; },
    dispose() {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointer);
      renderer.dispose();
    },
  };
}
