// The 3D world of the second MacTap reel, a sibling of the HoldPad reel's: a MacBook whose empty palm rest is a
// talking character, and the owner's cartoon gloves. Plain three.js, drawn once per video frame from the time alone.
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';

export type Vec = [number, number, number];
export type Face = {
  lookX: number; lookY: number; // -1..1
  open: number; // mouth, 0..1
  brow: number; // -1 angry .. 1 surprised
  smug: number; // one brow up, lopsided mouth
  happy: number; // eyes closed in arcs
  blink: number;
  size: number;
};
export type WorldState = {
  t: number;
  on: number; // 0 bare metal, 1 MacTap colours
  side: number; // where the face is: 0 the left palm rest, 1 the right one
  face: Face;
  dots: number; // taps counted so far on the side with the face
  hot: number; // 1 just after a tap
  finger: Vec; fingerTilt: number; // tip, in trackpad fractions plus height
  flop: {side: number; h: number; show: boolean}; // the lazy open hand that rests on the metal
  rings: {side: number; age: number}[];
  shake: number;
  burst: number; // seconds since the metal came alive, or -1
  cam: {pos: Vec; at: Vec; fov: number; roll: number};
};

export const PAD = {w: 1.62, d: 1.0125, x: 0, z: 0.72, y: 0.056};
export const PALM = {w: 0.95, d: 1.0, x: 1.325, z: 0.72}; // one on each side of the trackpad
const YELLOW = '#FFC933';

const roundRect = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
};

// ---------- the character's face and the tap counter, on a palm rest ----------
const PW = 1024, PH = 1078;
const drawPalm = (g: CanvasRenderingContext2D, s: WorldState, tile: number) => {
  const {on, face: f} = s;
  const here = Math.max(0, 1 - Math.abs(s.side - tile) * 2); // the face shrinks away here and grows back there
  g.clearRect(0, 0, PW, PH);
  if (on > 0) {
    // colour floods out from the middle
    g.save();
    g.beginPath(); g.arc(PW / 2, PH / 2, on * 780, 0, 7); g.clip();
    const lit = g.createLinearGradient(0, 0, PW, PH);
    lit.addColorStop(0, '#FFD84A'); lit.addColorStop(0.55, '#FFB01F'); lit.addColorStop(1, '#FF7A2B');
    g.fillStyle = lit; g.fillRect(0, 0, PW, PH);
    if (here > 0) { g.fillStyle = `rgba(255,255,255,${0.5 * s.hot * here})`; g.fillRect(0, 0, PW, PH); }
    for (let i = 0; i < 3; i++) { // one light for each tap
      const lit2 = here > 0.5 && i < s.dots;
      g.beginPath(); g.arc(PW / 2 + (i - 1) * 190, 128, 62 * (lit2 && i === s.dots - 1 ? 1 + 0.25 * s.hot : 1), 0, 7);
      g.fillStyle = lit2 ? '#fff' : 'rgba(90,30,0,.22)'; g.fill();
      if (lit2) { g.lineWidth = 16; g.strokeStyle = '#6A2BFF'; g.stroke(); }
    }
    g.restore();
  }
  if (here <= 0.01) return;
  // face
  const cx = PW / 2 + f.lookX * 16, cy = PH * (0.5 + 0.09 * on) + f.lookY * 12;
  const k = f.size * here * (1.42 - 0.12 * on);
  g.save(); g.translate(cx, cy); g.scale(k, k);
  const ink = on > 0.4 ? '#2A1200' : '#1B1330';
  const squash = 1 - f.blink;
  for (const side of [-1, 1]) {
    const ex = side * 150, ey = -60;
    if (f.happy > 0.5) {
      g.strokeStyle = ink; g.lineWidth = 26; g.lineCap = 'round';
      g.beginPath(); g.arc(ex, ey + 34, 68, Math.PI * 1.12, Math.PI * 1.88); g.stroke();
    } else {
      g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(ex, ey, 86, 98 * Math.max(0.06, squash) * (1 + 0.14 * Math.max(0, f.brow)), 0, 0, 7);
      g.strokeStyle = ink; g.lineWidth = 18 * (1 - on); if (on < 1) g.stroke(); g.fill();
      if (squash > 0.3) {
        g.save(); g.clip();
        const px = ex + f.lookX * 42, py = ey + f.lookY * 46;
        g.fillStyle = ink; g.beginPath(); g.arc(px, py, 46, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(px + 15, py - 17, 14, 0, 7); g.fill();
        g.restore();
      }
    }
    // brows
    g.lineCap = 'round';
    const lift = -128 - 34 * Math.max(0, f.brow) - (side > 0 ? 34 * f.smug : -14 * f.smug);
    const slope = Math.max(0, -f.brow) * 40;
    g.beginPath(); g.moveTo(ex - side * 66, ey + lift + slope + 8); g.quadraticCurveTo(ex, ey + lift - 14, ex + side * 72, ey + lift - slope * 0.4 + 14);
    g.strokeStyle = ink; g.lineWidth = on > 0.4 ? 28 : 46; g.stroke(); if (on <= 0.4) { g.strokeStyle = YELLOW; g.lineWidth = 28; g.stroke(); }
  }
  // mouth
  const mw = 92 + 34 * f.open, mh = 8 + 104 * f.open, my = 104;
  g.save(); g.translate(18 * f.smug, 0); g.rotate(-0.1 * f.smug);
  if (f.open < 0.08) {
    g.strokeStyle = ink; g.lineWidth = 20; g.beginPath();
    g.moveTo(-74, my - 6); g.quadraticCurveTo(0, my + 48, 74, my - 6); g.stroke();
  } else {
    g.beginPath(); g.moveTo(-mw, my - 14); g.quadraticCurveTo(0, my - 28, mw, my - 14); g.bezierCurveTo(mw * 0.95, my + mh * 1.3, -mw * 0.95, my + mh * 1.3, -mw, my - 14); g.closePath();
    g.fillStyle = on > 0.4 ? '#4A0E12' : '#7A1420'; if (on < 1) { g.strokeStyle = ink; g.lineWidth = 16 * (1 - on); g.stroke(); } g.fill(); g.save(); g.clip();
    g.fillStyle = '#fff'; g.fillRect(-mw, my - 34, mw * 2, 16 + 20 * f.open);
    g.fillStyle = '#FF5D73'; g.beginPath(); g.ellipse(0, my + mh * 1.02, mw * 0.62, mh * 0.46, 0, 0, 7); g.fill();
    g.restore();
  }
  g.restore(); g.restore();
};

const glove = () => new THREE.MeshStandardMaterial({color: '#F7F4EE', roughness: 0.55});
/** A cartoon glove, pointing or open. The fingertip is at the origin; the arm runs along +Z and up. */
const makeHand = (sleeve: string, open = false) => {
  const root = new THREE.Group();
  const m = glove();
  const cap = (r: number, l: number, pos: Vec, rot: Vec = [0, 0, 0]) => {
    const x = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 8, 18), m);
    x.position.set(...pos); x.rotation.set(...rot); x.castShadow = true; root.add(x);
  };
  const flat: Vec = [Math.PI / 2, 0, 0];
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.3, 28, 20), m);
  if (open) {
    [-0.27, -0.09, 0.09, 0.27].forEach((x, i) => { const s = i === 0 || i === 3; cap(0.092, s ? 0.32 : 0.42, [x, 0, s ? 0.17 : 0.12], [Math.PI / 2, 0, -x * 0.35]); });
    cap(0.095, 0.3, [-0.4, 0, 0.58], [Math.PI / 2, 0, 0.75]);
    palm.scale.set(1.25, 0.5, 1.05); palm.position.set(0, 0.02, 0.62);
  } else {
    cap(0.098, 0.52, [0, 0, 0.34], flat); // index
    palm.scale.set(1.02, 0.72, 1.05); palm.position.set(0.17, 0.02, 0.88);
    [0.17, 0.335, 0.47].forEach((x, i) => cap(0.095 - i * 0.006, 0.17, [x, -0.03, 0.66 + i * 0.045], flat)); // curled
    cap(0.092, 0.24, [-0.12, 0.02, 0.8], [Math.PI / 2, 0, -0.55]); // thumb
  }
  palm.castShadow = true; root.add(palm);
  const cx = open ? 0 : 0.17, cz = open ? 0.98 : 1.2;
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.075, 14, 30), m);
  cuff.position.set(cx, 0.02, cz); cuff.castShadow = true; root.add(cuff);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.33, 2.4, 28), new THREE.MeshStandardMaterial({color: sleeve, roughness: 0.8}));
  arm.rotation.x = Math.PI / 2; arm.position.set(cx, 0.02, cz + 1.22); arm.castShadow = true; root.add(arm);
  return root;
};

const labelTexture = (draw: (g: CanvasRenderingContext2D) => void, w = 128, h = 128) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace;
  return x;
};

export const createWorld = (canvas: HTMLCanvasElement, w: number, h: number, screenSize: [number, number]) => {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env; scene.environmentIntensity = 0.32;

  // backdrop: a big soft gradient dome and a desk
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: {hue: {value: 0}},
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 p; uniform float hue; void main(){ float k = smoothstep(-.5,.55,p.y); vec3 a = mix(vec3(.10,.03,.30),vec3(.42,.05,.36),hue); vec3 b = mix(vec3(.02,.015,.09),vec3(.09,.02,.20),hue); gl_FragColor = vec4(mix(a,b,k),1.); }',
  }));
  scene.add(dome);
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({color: '#4B22B8', roughness: 0.62}));
  desk.rotation.x = -Math.PI / 2; desk.position.y = -0.07; desk.receiveShadow = true; scene.add(desk);

  const key = new THREE.DirectionalLight('#FFF1DC', 2.5);
  key.position.set(-2.6, 5.4, 2.8); key.castShadow = true; key.shadow.mapSize.set(1536, 1536);
  Object.assign(key.shadow.camera, {left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 14}); key.shadow.radius = 5; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.PointLight('#FF3DA5', 26, 12, 1.8); rim.position.set(3, 1.8, -1.4); scene.add(rim);
  const cool = new THREE.PointLight('#38C8FF', 18, 12, 1.8); cool.position.set(-3.2, 1.4, 0.6); scene.add(cool);
  const padLight = new THREE.PointLight(YELLOW, 0, 5, 1.8); padLight.position.set(-PALM.x, 0.9, PAD.z); scene.add(padLight);
  const screenLight = new THREE.PointLight('#BFD4FF', 5, 6, 1.6); screenLight.position.set(0, 1.1, -0.4); scene.add(screenLight);

  // laptop
  const mac = new THREE.Group(); scene.add(mac);
  const metal = new THREE.MeshStandardMaterial({color: '#A9ADBA', roughness: 0.36, metalness: 0.75});
  const deck = new THREE.Mesh(new RoundedBoxGeometry(3.7, 0.11, 2.6, 5, 0.05), metal);
  deck.castShadow = deck.receiveShadow = true; mac.add(deck);
  const well = new THREE.Mesh(new RoundedBoxGeometry(3.3, 0.02, 1.2, 3, 0.01), new THREE.MeshStandardMaterial({color: '#0D0E14', roughness: 0.8}));
  well.position.set(0, 0.05, -0.52); well.receiveShadow = true; mac.add(well);
  const keyMat = new THREE.MeshStandardMaterial({color: '#23252F', roughness: 0.6});
  const u = 0.2, gap = 0.028;
  const addKey = (x: number, z: number, wide: number, mat: THREE.Material = keyMat) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(wide, 0.05, u, 3, 0.02), mat);
    m.position.set(x, 0.085, z); m.castShadow = m.receiveShadow = true; mac.add(m);
    return m;
  };
  const letters = ['1234567890-=', 'QWERTYUIOP[]', 'ASDFGHJKL;\'', 'ZXCVBNM,./'];
  const glyphMat = (draw: (g: CanvasRenderingContext2D) => void) => new THREE.MeshBasicMaterial({map: labelTexture(draw), transparent: true, depthWrite: false});
  letters.forEach((row, r) => {
    const n = row.length, z = -0.98 + r * (u + gap), side = (3.2 - n * (u + gap) + gap) / 2;
    addKey(-1.6 + (side - gap) / 2, z, side - gap); addKey(1.6 - (side - gap) / 2, z, side - gap);
    [...row].forEach((ch, i) => {
      const x = -1.6 + side + u / 2 + i * (u + gap);
      addKey(x, z, u);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), glyphMat((g) => { g.fillStyle = '#DDE1F0'; g.font = '600 74px "HP Inter"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 64, 68); }));
      p.rotation.x = -Math.PI / 2; p.position.set(x, 0.1115, z); mac.add(p);
    });
  });
  let kx = -1.6;
  const zb = -0.98 + 4 * (u + gap);
  ([['fn', 0.22], ['ctrl', 0.22], ['opt', 0.22], ['cmd', 0.27], ['sp', 1.0], ['cmd', 0.27], ['OPT', 0.24], ['l', 0.2], ['u', 0.2], ['r', 0.136]] as [string, number][]).forEach(([n, wd]) => {
    const x = kx + wd / 2; kx += wd + gap;
    addKey(x, zb, wd); void n;
  });
  // lid and screen
  const lid = new THREE.Group(); lid.position.set(0, 0.05, -1.27); lid.rotation.x = -0.3; mac.add(lid);
  const back = new THREE.Mesh(new RoundedBoxGeometry(3.7, 2.4, 0.06, 5, 0.03), new THREE.MeshStandardMaterial({color: '#0B0C11', roughness: 0.4}));
  back.position.set(0, 1.2, -0.035); back.castShadow = true; lid.add(back);
  const screenCanvas = document.createElement('canvas'); [screenCanvas.width, screenCanvas.height] = screenSize;
  const screenTex = new THREE.CanvasTexture(screenCanvas); screenTex.colorSpace = THREE.SRGBColorSpace; screenTex.anisotropy = 4;
  const screenMat = new THREE.MeshBasicMaterial({map: screenTex, toneMapped: false});
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.52, 2.2), screenMat);
  screen.position.set(0, 1.21, 0.001); lid.add(screen);

  // the trackpad stays an ordinary trackpad; the two palm rests are the character
  const rounded = (w: number, d: number, r: number) => { const shape = new THREE.Shape(), a = w / 2, b = d / 2;
    shape.moveTo(-a + r, -b); shape.lineTo(a - r, -b); shape.quadraticCurveTo(a, -b, a, -b + r); shape.lineTo(a, b - r); shape.quadraticCurveTo(a, b, a - r, b); shape.lineTo(-a + r, b); shape.quadraticCurveTo(-a, b, -a, b - r); shape.lineTo(-a, -b + r); shape.quadraticCurveTo(-a, -b, -a + r, -b);
    const geo = new THREE.ShapeGeometry(shape, 10), p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / d + 0.5);
    return geo; };
  const flatOn = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number) => { const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.set(x, PAD.y + y, PAD.z); mac.add(m); return m; };
  flatOn(rounded(PAD.w, PAD.d, 0.09), new THREE.MeshStandardMaterial({color: '#2B2D38', roughness: 0.62, metalness: 0.1}), 0, 0.002).receiveShadow = true;
  const glowTex = labelTexture((g) => { const r = g.createRadialGradient(128, 128, 20, 128, 128, 128); r.addColorStop(0, 'rgba(255,170,40,.9)'); r.addColorStop(1, 'rgba(255,120,20,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }, 256, 256);
  const palms = [-1, 1].map((side) => {
    const c = document.createElement('canvas'); c.width = PW; c.height = PH;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const geo = rounded(PALM.w, PALM.d, 0.1);
    const glow = flatOn(new THREE.PlaneGeometry(2.3, 2.3), new THREE.MeshBasicMaterial({map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0}), side * PALM.x, 0.001);
    flatOn(geo, new THREE.MeshBasicMaterial({map: tex, toneMapped: false, transparent: true, depthWrite: false}), side * PALM.x, 0.003).renderOrder = 1;
    const shade = flatOn(geo, new THREE.ShadowMaterial({opacity: 0}), side * PALM.x, 0.005); shade.receiveShadow = true; shade.renderOrder = 2; // the glove's shadow lands on the glow
    const rings = [0, 1, 2].map((i) => { const m = flatOn(new THREE.RingGeometry(0.82, 1, 48), new THREE.MeshBasicMaterial({color: '#6A2BFF', transparent: true, depthWrite: false, toneMapped: false}), side * PALM.x, 0.007 + i * 0.001); m.renderOrder = 3; return m; });
    return {g: c.getContext('2d')!, tex, glow, shade, rings};
  });

  const hand = makeHand('#12B5CB'); scene.add(hand);
  const lazy = makeHand('#12B5CB', true); scene.add(lazy);

  // confetti for the moment it comes alive
  const N = 130, bits = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.012, 0.045), new THREE.MeshStandardMaterial({roughness: 0.5}), N);
  const rnd = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  ['#FFC933', '#FF4F9A', '#38C8FF', '#FFFFFF', '#8B5CFF'].forEach((c, j) => { for (let i = j; i < N; i += 5) bits.setColorAt(i, new THREE.Color(c)); });
  bits.frustumCulled = false; scene.add(bits);
  const camera = new THREE.PerspectiveCamera(35, w / h, 0.05, 80);
  // everything sits a little above the middle of the picture, leaving room for the captions
  camera.setViewOffset(w, h, 0, h * 0.07, w, h);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();

  const render = (s: WorldState) => {
    palms.forEach((p, i) => {
      drawPalm(p.g, s, i); p.tex.needsUpdate = true;
      (p.glow.material as THREE.MeshBasicMaterial).opacity = 0.34 * s.on; (p.shade.material as THREE.ShadowMaterial).opacity = 0.32 * s.on;
      const mine = s.rings.filter((r) => r.side === i);
      p.rings.forEach((m, n) => { const r = mine[n]; m.visible = !!r; if (!r) return; const k = 1 - Math.pow(1 - r.age / 0.55, 3); m.scale.setScalar(0.1 + 0.55 * k); (m.material as THREE.MeshBasicMaterial).opacity = 1 - k; });
    });
    screenTex.needsUpdate = true;
    (dome.material as THREE.ShaderMaterial).uniforms.hue.value = s.on;
    padLight.intensity = 2.2 * s.on * (1 + 0.25 * s.face.open); padLight.position.x = (s.side * 2 - 1) * PALM.x;
    const dim = 1;
    screenLight.intensity = 9 * dim;
    key.intensity = 2.5 * (0.3 + 0.7 * dim); rim.intensity = 26 * (0.35 + 0.65 * dim); cool.intensity = 18 * (0.35 + 0.65 * dim);
    scene.environmentIntensity = 0.32 * (0.25 + 0.75 * dim);
    mac.position.set(Math.sin(s.t * 71) * 0.022 * s.shake, Math.abs(Math.sin(s.t * 53)) * 0.045 * s.shake, 0);
    mac.rotation.z = Math.sin(s.t * 61) * 0.012 * s.shake;
    const [fx, fy, fh] = s.finger;
    hand.position.set(PAD.x + (fx - 0.5) * PAD.w, PAD.y + 0.075 + fh, PAD.z + (fy - 0.5) * PAD.d);
    hand.rotation.set(-0.5 - 0.2 * s.fingerTilt, fx < 0.4 ? 0.42 - 0.9 * Math.min(1, (0.4 - fx) / 0.3) : 0.42, 0.12, 'YXZ');
    hand.visible = fh < 1.9;
    lazy.visible = s.flop.show;
    lazy.position.set((s.flop.side * 2 - 1) * PALM.x - 0.02, PAD.y + 0.1 + s.flop.h, PAD.z + 0.1); lazy.rotation.set(-0.36 - 0.25 * s.flop.h, s.flop.side ? 0.5 : -0.5, 0, 'YXZ');
    bits.visible = s.burst >= 0 && s.burst < 2.2;
    if (bits.visible) {
      for (let i = 0; i < N; i++) {
        const a = rnd(i, 1) * 6.283, v = 0.5 + 1.9 * rnd(i, 2), up = 2.6 + 2.8 * rnd(i, 3), b = s.burst;
        const drag = (1 - Math.exp(-1.6 * b)) / 1.6;
        E.set(b * 9 * rnd(i, 4), b * 7 * rnd(i, 5), b * 8 * rnd(i, 6));
        const k = Math.max(0, 1 - Math.max(0, b - 1.5) / 0.7);
        M.compose(new THREE.Vector3(-PALM.x + Math.cos(a) * v * drag, PAD.y + up * drag - 1.9 * b * b, PAD.z + Math.sin(a) * v * drag), Q.setFromEuler(E), new THREE.Vector3(k, k, k));
        bits.setMatrixAt(i, M);
      }
      bits.instanceMatrix.needsUpdate = true;
    }
    camera.position.set(...s.cam.pos); camera.fov = s.cam.fov; camera.up.set(0, 1, 0); camera.lookAt(...s.cam.at); camera.rotateZ(s.cam.roll); camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
  return {render, screen: screenCanvas.getContext('2d')!};
};
