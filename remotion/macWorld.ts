// The 3D world of the MacTap reel: a MacBook that is a talking character (face on its screen, cartoon arms),
// the owner's gloves, and a dusty old laptop. Plain three.js, drawn once per video frame from the time alone.
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';

export type Vec = [number, number, number];
export type Ring = {x: number; z: number; age: number; color: string};
export type MacWorldState = {
  t: number;
  jump: number; shake: number; // whole laptop
  turn: number; lean: number; roll: number; // body turn, lid lean (+ forward), body roll
  armL: Vec; armR: Vec; arms: number; // the Mac's own gloves, 0 = tucked away
  hand: {pos: Vec; rot: Vec; open: boolean; show: boolean};
  rings: Ring[];
  mood: number; // 0 normal, 1 sad and blue
  disco: number;
  old: number; // 0 hidden, 1 the old laptop is in place of the Mac
  oldBump: number;
  burst: number; burstZ: number;
  cam: {pos: Vec; at: Vec; fov: number; roll: number};
};
export const DECK_Y = 0.06;

const rnd = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const gloveMat = () => new THREE.MeshStandardMaterial({color: '#F7F4EE', roughness: 0.55});
const FLAT: Vec = [Math.PI / 2, 0, 0];

const capsule = (root: THREE.Group, m: THREE.Material) => (r: number, l: number, pos: Vec, rot: Vec = FLAT) => {
  const x = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 8, 18), m);
  x.position.set(...pos); x.rotation.set(...rot); x.castShadow = true; root.add(x);
};

/** The owner's glove. Origin at the fingertip (pointing) or under the fingers (open). The arm runs along +Z. */
const makeHand = (sleeve: string, open: boolean) => {
  const root = new THREE.Group(), m = gloveMat(), cap = capsule(root, m);
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.3, 28, 20), m);
  if (open) {
    [-0.27, -0.09, 0.09, 0.27].forEach((x, i) => cap(0.092, 0.42 - (i === 0 || i === 3 ? 0.1 : 0), [x, 0, 0.12 + (i === 0 || i === 3 ? 0.05 : 0)], [Math.PI / 2, 0, -x * 0.35]));
    cap(0.095, 0.3, [-0.4, 0.0, 0.58], [Math.PI / 2, 0, 0.75]);
    palm.scale.set(1.25, 0.5, 1.05); palm.position.set(0, 0.02, 0.62);
  } else {
    cap(0.098, 0.52, [0, 0, 0.34]);
    [0.17, 0.335, 0.47].forEach((x, i) => cap(0.095 - i * 0.006, 0.17, [x, -0.03, 0.66 + i * 0.045]));
    cap(0.092, 0.24, [-0.12, 0.02, 0.8], [Math.PI / 2, 0, -0.55]);
    palm.scale.set(1.02, 0.72, 1.05); palm.position.set(0.17, 0.02, 0.88);
  }
  palm.castShadow = true; root.add(palm);
  const cx = open ? 0 : 0.17, cz = open ? 0.98 : 1.2;
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.075, 14, 30), m);
  cuff.position.set(cx, 0.02, cz); cuff.castShadow = true; root.add(cuff);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.33, 3.4, 28), new THREE.MeshStandardMaterial({color: sleeve, roughness: 0.8}));
  arm.rotation.x = Math.PI / 2; arm.position.set(cx, 0.02, cz + 1.72); arm.castShadow = true; root.add(arm);
  return root;
};

/** The Mac's own little glove, and the bendy arm that joins it to the lid. */
const makeArm = (scene: THREE.Object3D, side: number) => {
  const g = new THREE.Group(), m = gloveMat(), cap = capsule(g, m);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.19, 24, 18), m); ball.scale.set(1, 1.05, 0.75); ball.castShadow = true; g.add(ball);
  [-0.12, 0, 0.12].forEach((x) => cap(0.068, 0.15, [x, 0.21, 0], [0, 0, -x * 1.6]));
  cap(0.065, 0.12, [-side * 0.2, 0.05, 0.02], [0, 0, side * 0.9]);
  scene.add(g);
  const mat = new THREE.MeshStandardMaterial({color: '#23252F', roughness: 0.5});
  const tube = new THREE.Mesh(new THREE.BufferGeometry(), mat); tube.castShadow = true; scene.add(tube);
  return (to: Vec, k: number) => {
    g.visible = tube.visible = k > 0.02; if (!g.visible) return;
    const a = new THREE.Vector3(side * 1.82, 1.0, -1.5), b = new THREE.Vector3(...to).lerpVectors(a, new THREE.Vector3(...to), k);
    const mid = a.clone().lerp(b, 0.5).add(new THREE.Vector3(side * 0.42, -0.28, 0.12));
    tube.geometry.dispose();
    tube.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 20, 0.055, 10);
    g.position.copy(b); g.scale.setScalar(0.4 + 0.75 * k);
    const d = b.clone().sub(mid); g.rotation.set(0, 0, Math.atan2(-d.x, d.y) * 0.8);
  };
};

const texture = (draw: (g: CanvasRenderingContext2D) => void, w = 128, h = 128) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; return x;
};

const makeLaptop = (body: string, metalness: number, size: [number, number]) => {
  const mac = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({color: body, roughness: 0.38, metalness});
  const deck = new THREE.Mesh(new RoundedBoxGeometry(3.7, 0.11, 2.6, 5, 0.05), metal);
  deck.castShadow = deck.receiveShadow = true; mac.add(deck);
  const well = new THREE.Mesh(new RoundedBoxGeometry(3.3, 0.02, 1.2, 3, 0.01), new THREE.MeshStandardMaterial({color: '#0D0E14', roughness: 0.8}));
  well.position.set(0, 0.05, -0.52); well.receiveShadow = true; mac.add(well);
  const keyMat = new THREE.MeshStandardMaterial({color: '#23252F', roughness: 0.6});
  const u = 0.2, gap = 0.028;
  const addKey = (x: number, z: number, wide: number) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(wide, 0.05, u, 2, 0.02), keyMat);
    m.position.set(x, 0.085, z); m.castShadow = m.receiveShadow = true; mac.add(m);
  };
  ['1234567890-=', 'QWERTYUIOP[]', 'ASDFGHJKL;\'', 'ZXCVBNM,./'].forEach((row, r) => {
    const n = row.length, z = -0.98 + r * (u + gap), side = (3.2 - n * (u + gap) + gap) / 2;
    addKey(-1.6 + (side - gap) / 2, z, side - gap); addKey(1.6 - (side - gap) / 2, z, side - gap);
    [...row].forEach((ch, i) => {
      const x = -1.6 + side + u / 2 + i * (u + gap); addKey(x, z, u);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, map: texture((g) => { g.fillStyle = '#DDE1F0'; g.font = '600 74px "HP Inter"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 64, 68); })}));
      p.rotation.x = -Math.PI / 2; p.position.set(x, 0.1115, z); mac.add(p);
    });
  });
  let kx = -1.6; [0.22, 0.22, 0.22, 0.27, 1.0, 0.27, 0.24, 0.2, 0.2, 0.136].forEach((wd) => { addKey(kx + wd / 2, -0.98 + 4 * (u + gap), wd); kx += wd + gap; });
  const pad = new THREE.Mesh(new RoundedBoxGeometry(1.62, 0.012, 1.0, 3, 0.006), new THREE.MeshStandardMaterial({color: body, roughness: 0.22, metalness: metalness * 0.8}));
  pad.position.set(0, 0.056, 0.72); pad.receiveShadow = true; mac.add(pad);
  const line = new THREE.Mesh(new RoundedBoxGeometry(1.65, 0.008, 1.03, 3, 0.004), new THREE.MeshStandardMaterial({color: '#4A4E5C', roughness: 0.8}));
  line.position.set(0, 0.0545, 0.72); mac.add(line);
  const lid = new THREE.Group(); lid.position.set(0, 0.05, -1.27); mac.add(lid);
  const back = new THREE.Mesh(new RoundedBoxGeometry(3.7, 2.4, 0.06, 5, 0.03), new THREE.MeshStandardMaterial({color: '#0B0C11', roughness: 0.4}));
  back.position.set(0, 1.2, -0.035); back.castShadow = true; lid.add(back);
  const canvas = document.createElement('canvas'); [canvas.width, canvas.height] = size;
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.52, 2.2), new THREE.MeshBasicMaterial({map: tex, toneMapped: false}));
  screen.position.set(0, 1.21, 0.001); lid.add(screen);
  return {mac, lid, tex, g: canvas.getContext('2d')!};
};

export const createMacWorld = (canvas: HTMLCanvasElement, w: number, h: number, size: [number, number]) => {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.34;

  const uni = {t: {value: 0}, disco: {value: 0}, sad: {value: 0}};
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: uni,
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    // warm room with slow sunburst rays; blue when sad, spinning colours in the disco
    fragmentShader: `varying vec3 p; uniform float t, disco, sad;
      vec3 hue(float h){ return clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.); }
      void main(){ float k = smoothstep(-.35,.75,p.y); vec3 c = mix(vec3(.62,.10,.05), vec3(.20,.015,.16), k);
        float a = atan(p.y-.12, p.x); float r = smoothstep(.45,.55,fract(a*2.546+t*.03));
        c *= 1.+.22*r; vec3 d = hue(fract(a*.159+t*.35))*mix(.10,.42,r); c = mix(c,d,disco);
        c = mix(c, mix(vec3(.02,.06,.20),vec3(.01,.02,.07),k), sad); gl_FragColor = vec4(c,1.); }`,
  })));
  const deskMat = new THREE.MeshStandardMaterial({color: '#0E8F92', roughness: 0.6});
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), deskMat);
  desk.rotation.x = -Math.PI / 2; desk.position.y = -0.07; desk.receiveShadow = true; scene.add(desk);

  const key = new THREE.DirectionalLight('#FFF1DC', 2.5);
  key.position.set(-2.6, 5.6, 3.4); key.castShadow = true; key.shadow.mapSize.set(1536, 1536);
  Object.assign(key.shadow.camera, {left: -3.8, right: 3.8, top: 3.8, bottom: -3.8, near: 1, far: 15}); key.shadow.radius = 5; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; scene.add(key);
  const rim = new THREE.PointLight('#FFB23D', 24, 12, 1.8); rim.position.set(3, 1.8, -1.2); scene.add(rim);
  const cool = new THREE.PointLight('#5AE4FF', 18, 12, 1.8); cool.position.set(-3.2, 1.4, 0.8); scene.add(cool);
  const glow = new THREE.PointLight('#FFFFFF', 7, 6, 1.6); glow.position.set(0, 1.1, -0.2); scene.add(glow);

  const A = makeLaptop('#A9ADBA', 0.75, size); scene.add(A.mac);
  const armL = makeArm(A.mac, -1), armR = makeArm(A.mac, 1);
  const B = makeLaptop('#8E7F63', 0.25, size); scene.add(B.mac);
  { // dust and cobwebs on the old one
    const web = texture((g) => { g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3; for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 250, Math.sin(a) * 250); g.stroke(); } for (let r = 50; r < 250; r += 45) { g.beginPath(); for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2, q = r * (i % 2 ? 0.93 : 1); i ? g.lineTo(Math.cos(a) * q, Math.sin(a) * q) : g.moveTo(q, 0); } g.stroke(); } }, 256, 256);
    [[-1.4, 2.0, 1], [1.45, 2.05, -1]].forEach(([x, y, s]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.85), new THREE.MeshBasicMaterial({map: web, transparent: true, depthWrite: false, side: THREE.DoubleSide})); m.scale.x = s; m.position.set(x, y - 0.03, 0.02); B.lid.add(m); });
    const N = 260, d = new THREE.InstancedMesh(new THREE.SphereGeometry(0.02, 6, 5), new THREE.MeshStandardMaterial({color: '#D9CDB0', roughness: 1}), N), M = new THREE.Matrix4();
    for (let i = 0; i < N; i++) { M.makeScale(1 + rnd(i, 3), 0.35, 1 + rnd(i, 4)); M.setPosition((rnd(i, 1) - 0.5) * 3.5, i % 3 ? 0.062 : 0.115, i % 3 ? 0.15 + rnd(i, 2) * 1.1 : -1 + rnd(i, 2) * 1.1); d.setMatrixAt(i, M); }
    B.mac.add(d);
  }
  const point = makeHand('#E8364F', false), palm = makeHand('#E8364F', true); scene.add(point, palm);

  const rings = Array.from({length: 6}, () => { const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, toneMapped: false})); m.rotation.x = -Math.PI / 2; m.renderOrder = 3; scene.add(m); return m; });

  const N = 150, bits = new THREE.InstancedMesh(new THREE.BoxGeometry(0.075, 0.012, 0.05), new THREE.MeshStandardMaterial({roughness: 0.5}), N);
  ['#FFC933', '#FF4F9A', '#38C8FF', '#FFFFFF', '#7BE36A'].forEach((c, j) => { for (let i = j; i < N; i += 5) bits.setColorAt(i, new THREE.Color(c)); });
  bits.frustumCulled = false; scene.add(bits);
  const camera = new THREE.PerspectiveCamera(35, w / h, 0.05, 80);
  camera.setViewOffset(w, h, 0, h * 0.07, w, h); // everything sits a little high, leaving room for the captions
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), col = new THREE.Color();

  const render = (s: MacWorldState) => {
    uni.t.value = s.t; uni.disco.value = s.disco; uni.sad.value = s.mood;
    const L = 1 - 0.72 * s.mood, dk = 1 - 0.45 * s.disco;
    key.intensity = 2.5 * L * dk; rim.intensity = 24 * L; cool.intensity = 18 * (1 - 0.3 * s.mood); scene.environmentIntensity = 0.34 * L * dk;
    rim.color.set('#FFB23D').lerp(col.setHSL((s.t * 0.9) % 1, 1, 0.55), s.disco); cool.color.set('#5AE4FF').lerp(col.setHSL((s.t * 0.9 + 0.5) % 1, 1, 0.55), s.disco);
    if (s.disco > 0) { rim.intensity += 40 * s.disco; cool.intensity += 40 * s.disco; }
    const isOld = s.old > 0.5; A.mac.visible = !isOld; B.mac.visible = isOld;
    const X = isOld ? B : A;
    X.tex.needsUpdate = true;
    X.mac.position.set(Math.sin(s.t * 71) * 0.03 * s.shake, s.jump + Math.abs(Math.sin(s.t * 53)) * 0.05 * s.shake + (isOld ? 0.03 * s.oldBump : 0), 0);
    X.mac.rotation.set(0, s.turn, s.roll + Math.sin(s.t * 61) * 0.012 * s.shake);
    X.lid.rotation.x = -0.24 + s.lean;
    armL(s.armL, s.arms); armR(s.armR, s.arms);
    const hand = s.hand.open ? palm : point;
    point.visible = s.hand.show && !s.hand.open; palm.visible = s.hand.show && s.hand.open;
    hand.position.set(...s.hand.pos); hand.rotation.set(...s.hand.rot, 'YXZ');
    rings.forEach((m, i) => {
      const r = s.rings[i]; m.visible = !!r && r.age >= 0 && r.age < 0.6; if (!m.visible) return;
      const k = 1 - Math.pow(1 - r.age / 0.6, 3); m.position.set(r.x, DECK_Y + 0.014 + i * 0.001, r.z); m.scale.setScalar(0.12 + 0.75 * k);
      const mat = m.material as THREE.MeshBasicMaterial; mat.color.set(r.color); mat.opacity = 1 - k;
    });
    bits.visible = s.burst >= 0 && s.burst < 2.2;
    if (bits.visible) {
      for (let i = 0; i < N; i++) {
        const a = rnd(i, 1) * 6.283, v = 0.5 + 2.1 * rnd(i, 2), up = 3 + 3.4 * rnd(i, 3), b = s.burst, drag = (1 - Math.exp(-1.6 * b)) / 1.6;
        E.set(b * 9 * rnd(i, 4), b * 7 * rnd(i, 5), b * 8 * rnd(i, 6));
        const k = Math.max(0, 1 - Math.max(0, b - 1.5) / 0.7);
        M.compose(new THREE.Vector3(Math.cos(a) * v * drag, 0.2 + up * drag - 1.9 * b * b, s.burstZ + Math.sin(a) * v * drag), Q.setFromEuler(E), new THREE.Vector3(k, k, k)); bits.setMatrixAt(i, M);
      }
      bits.instanceMatrix.needsUpdate = true;
    }
    camera.position.set(...s.cam.pos); camera.fov = s.cam.fov; camera.up.set(0, 1, 0); camera.lookAt(...s.cam.at); camera.rotateZ(s.cam.roll); camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
  return {render, screen: A.g, oldScreen: B.g};
};
