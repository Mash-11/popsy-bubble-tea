// 3D Popsy can-bottle: clear can, aluminium lid, straw, milky tea with
// drips and foam, boba pearls, and the Popsy logo printed on the front.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const CAN_R = 1;
const CAN_H = 3.6;

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return `#${c.getHexString()}`;
}

// Liquid texture: flavour colour body, creamy foam on top, caramel / brown sugar drips.
function paintLiquid(ctx, w, h, hex) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, shade(hex, 0.12));
  g.addColorStop(0.55, hex);
  g.addColorStop(0.85, shade(hex, -0.1));
  g.addColorStop(1, shade(hex, -0.3));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // drips
  const rnd = mulberry(7);
  ctx.fillStyle = shade(hex, -0.28);
  for (let i = 0; i < 22; i++) {
    const x = rnd() * w;
    const len = h * (0.25 + rnd() * 0.55);
    const wid = 6 + rnd() * 18;
    ctx.globalAlpha = 0.35 + rnd() * 0.35;
    ctx.beginPath();
    ctx.moveTo(x - wid / 2, h * 0.1);
    ctx.bezierCurveTo(x - wid / 2, len * 0.6, x - wid * 0.2, len, x, len + wid);
    ctx.bezierCurveTo(x + wid * 0.2, len, x + wid / 2, len * 0.6, x + wid / 2, h * 0.1);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // foam band
  const f = ctx.createLinearGradient(0, 0, 0, h * 0.16);
  f.addColorStop(0, '#fffaf0');
  f.addColorStop(0.8, '#f6ead6');
  f.addColorStop(1, 'rgba(246,234,214,0)');
  ctx.fillStyle = f;
  ctx.fillRect(0, 0, w, h * 0.16);
  // foam bubbles
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.5})`;
    ctx.beginPath();
    ctx.arc(rnd() * w, rnd() * h * 0.12, 1 + rnd() * 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function initCan(canvas, { logo = '/assets/img/logo.svg', color = '#7a4127' } = {}) {
  const isSmall = window.matchMedia('(max-width: 760px)').matches;
  const lowPower = isSmall || (navigator.hardwareConcurrency || 4) <= 4;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0.2, 11);

  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 5, 4);
  scene.add(key, new THREE.AmbientLight(0xfff1d6, 0.5));
  const rim = new THREE.PointLight(0xffc21a, 25, 20);
  rim.position.set(-4, 1, -2);
  scene.add(rim);

  const root = new THREE.Group(); // scroll / pointer transforms
  const can = new THREE.Group(); // idle motion
  root.add(can);
  scene.add(root);

  // ── liquid
  const liqCanvas = document.createElement('canvas');
  liqCanvas.width = 512; liqCanvas.height = 512;
  const liqCtx = liqCanvas.getContext('2d');
  paintLiquid(liqCtx, 512, 512, color);
  const liqTex = new THREE.CanvasTexture(liqCanvas);
  liqTex.colorSpace = THREE.SRGBColorSpace;
  const liquidH = CAN_H * 0.86;
  const liquid = new THREE.Mesh(
    new THREE.CylinderGeometry(CAN_R * 0.95, CAN_R * 0.95, liquidH, 64, 1, false),
    new THREE.MeshStandardMaterial({ map: liqTex, roughness: 0.35, metalness: 0 }),
  );
  liquid.position.y = -CAN_H / 2 + liquidH / 2 + 0.04;
  can.add(liquid);
  const foamTop = new THREE.Mesh(
    new THREE.CircleGeometry(CAN_R * 0.95, 48),
    new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.8 }),
  );
  foamTop.rotation.x = -Math.PI / 2;
  foamTop.position.y = liquid.position.y + liquidH / 2;
  can.add(foamTop);

  // ── pearls (inside, bottom)
  const pearlGeo = new THREE.SphereGeometry(0.13, 20, 16);
  const pearlMat = new THREE.MeshPhysicalMaterial({ color: 0x1a0d07, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1 });
  const PEARLS = 70;
  const pearls = new THREE.InstancedMesh(pearlGeo, pearlMat, PEARLS);
  const pearlBase = [];
  const rnd = mulberry(42);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < PEARLS; i++) {
    const a = rnd() * Math.PI * 2;
    const layer = Math.floor(i / 28);
    const r = layer === 0 ? 0.55 + rnd() * 0.3 : 0.86 + rnd() * 0.04; // outer pearls press against the wall
    const p = new THREE.Vector3(Math.cos(a) * r, -CAN_H / 2 + 0.18 + layer * 0.22 + rnd() * 0.08, Math.sin(a) * r);
    pearlBase.push({ p, phase: rnd() * Math.PI * 2 });
    m4.setPosition(p);
    pearls.setMatrixAt(i, m4);
  }
  can.add(pearls);

  // ── clear can body
  const glassMat = lowPower
    ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false })
    : new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, thickness: 0.15, roughness: 0.04, ior: 1.45, clearcoat: 1, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(CAN_R, CAN_R, CAN_H, 72, 1, true), glassMat);
  body.renderOrder = 2;
  can.add(body);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(CAN_R, 48), glassMat);
  bottom.rotation.x = Math.PI / 2;
  bottom.position.y = -CAN_H / 2;
  can.add(bottom);

  // ── aluminium lid
  const alu = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, metalness: 1, roughness: 0.22 });
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(CAN_R * 0.97, CAN_R * 0.99, 0.16, 64), alu);
  lid.position.y = CAN_H / 2 + 0.06;
  can.add(lid);
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(CAN_R * 0.98, 0.06, 16, 72), alu);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = CAN_H / 2 + 0.15;
  can.add(rimRing);
  const neck = new THREE.Mesh(new THREE.TorusGeometry(CAN_R * 1.0, 0.035, 12, 72), alu);
  neck.rotation.x = Math.PI / 2;
  neck.position.y = CAN_H / 2 - 0.02;
  can.add(neck);

  // ── straw
  const straw = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 2.6, 24, 1, true),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
  );
  straw.position.set(0.32, CAN_H / 2 + 0.7, -0.1);
  straw.rotation.z = -0.12;
  can.add(straw);

  // ── logo label printed on the front
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 1024; labelCanvas.height = 1024;
  const labelTex = new THREE.CanvasTexture(labelCanvas);
  labelTex.colorSpace = THREE.SRGBColorSpace;
  labelTex.anisotropy = 8;
  const arc = 1.5; // radians of wrap
  const labelH = (arc * CAN_R * 1.006); // keep the logo round on the curved surface
  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(CAN_R * 1.006, CAN_R * 1.006, labelH, 48, 1, true, -arc / 2, arc),
    new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  label.position.y = -0.1;
  label.renderOrder = 3;
  can.add(label);
  loadImage(logo)
    .then((img) => {
      const c = labelCanvas.getContext('2d');
      c.clearRect(0, 0, 1024, 1024);
      c.drawImage(img, 32, 32, 960, 960);
      labelTex.needsUpdate = true;
    })
    .catch(() => {});

  // ── floating pearls around the can
  const floaters = [];
  const fMat = new THREE.MeshPhysicalMaterial({ color: 0x2a140b, roughness: 0.2, clearcoat: 1 });
  for (let i = 0; i < (lowPower ? 9 : 16); i++) {
    const s = 0.18 + rnd() * 0.35;
    const m = new THREE.Mesh(new THREE.SphereGeometry(s, 24, 18), fMat);
    const ang = rnd() * Math.PI * 2;
    const rad = 2.4 + rnd() * 3;
    m.userData = { ang, rad, y: (rnd() - 0.5) * 6, speed: 0.1 + rnd() * 0.25, bob: rnd() * Math.PI * 2 };
    scene.add(m);
    floaters.push(m);
  }

  // ── state
  const state = { scroll: 0, px: 0, py: 0, tx: 0, ty: 0, color: new THREE.Color(color), visible: true, intro: 0 };

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // keep the can a sensible size on portrait screens
    camera.position.z = w / h < 0.8 ? 16.5 : 11;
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

  const clock = new THREE.Timer();
  let raf;
  function tick() {
    raf = requestAnimationFrame(tick);
    if (!state.visible) return;
    clock.update();
    const t = clock.getElapsed();
    state.px += (state.tx - state.px) * 0.05;
    state.py += (state.ty - state.py) * 0.05;

    const s = state.scroll;
    can.rotation.y = Math.sin(t * 0.6) * 0.55 + s * Math.PI * 2;
    can.rotation.z = Math.sin(t * 0.8) * 0.05;
    can.position.y = Math.sin(t * 1.1) * 0.12;
    root.rotation.x = state.py * 0.18 + 0.12 - s * 0.4;
    root.rotation.y = state.px * 0.35;
    root.position.x = s * 3.2;
    root.position.y = -s * 1.2 + (1 - state.intro) * -6;
    const sc = (1 - s * 0.35) * (0.6 + state.intro * 0.4);
    root.scale.setScalar(sc);

    for (let i = 0; i < PEARLS; i++) {
      const { p, phase } = pearlBase[i];
      m4.setPosition(p.x, p.y + Math.sin(t * 1.5 + phase) * 0.02, p.z);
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
  tick();

  // Smooth flavour change: repaint the liquid while blending colours.
  let colorTween = null;
  function setFlavor(hex) {
    const from = state.color.clone();
    const to = new THREE.Color(hex);
    const start = performance.now();
    cancelAnimationFrame(colorTween);
    const step = (now) => {
      const k = Math.min(1, (now - start) / 600);
      const e = 1 - Math.pow(1 - k, 3);
      state.color.copy(from).lerp(to, e);
      paintLiquid(liqCtx, 512, 512, `#${state.color.getHexString()}`);
      liqTex.needsUpdate = true;
      if (k < 1) colorTween = requestAnimationFrame(step);
    };
    colorTween = requestAnimationFrame(step);
  }

  return {
    state,
    setFlavor,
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
