// MacTap reel: a MacBook that gets slapped turns out to be a drama queen, and teaches its owner to tap softly.
// Everything is a function of time; the times come from public/tech/mactap.json (tools/mactap_mix.py).
import React from 'react';
import {AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {createMacWorld, MacWorldState, Ring, Vec} from './macWorld';

export type MacTapProps = {
  total: number;
  cues: Record<string, number>;
  mouth: number[];
  lines: {who: string; start: number; end: number; words: [string, number, number][]}[];
};
const SW = 1280, SH = 800;
const YEL = '#FFD23F', INK = '#1A0B2E', PINK = '#FF4F9A', CYAN = '#5FE3FF', GREEN = '#7BE36A';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const out3 = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const io = (x: number) => { const c = clamp(x); return c * c * (3 - 2 * c); };
const up = (t: number, a: number, d: number) => out3((t - a) / d);
const within = (t: number, a: number, b: number, f = 0.15) => Math.min(up(t, a, f), 1 - up(t, b, f));
const spring = (t: number, a: number, f = 13, d = 8) => (t <= a ? 0 : 1 - Math.exp(-d * (t - a)) * Math.cos(f * (t - a)));
const hit = (t: number, a: number, d = 9) => (t < a ? 0 : Math.exp(-d * (t - a)));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const v3 = (a: Vec, b: Vec, k: number) => a.map((x, i) => mix(x, b[i], k)) as Vec;

/** Time away from a touch that lasts a moment, so that the hand is seen resting on the metal. */
const away = (t: number, a: number, hold = 0.075) => (t < a ? a - t : Math.max(0, t - a - hold));

type Face = {
  lookX: number; lookY: number; open: number; blink: number;
  brow: number; // -1 angry .. 1 raised
  worry: number; // inner ends of the brows go up
  smile: number; // -1 sad .. 1 smiling mouth
  happy: number; tears: number; sweat: number; print: number; flat: number; blush: number;
};
type Mood = 'red' | 'violet' | 'blue' | 'sun' | 'grey' | 'mint';
const MOODS: Record<Mood, [string, string]> = {red: ['#FF7A5C', '#D81E5B'], violet: ['#9A6BFF', '#5B2BD0'], blue: ['#3E6FD8', '#122A78'], sun: ['#FFD84A', '#FF8A2B'], grey: ['#A9A4B8', '#6C6780'], mint: ['#5FF0C8', '#12A6A0']};

// ---------- the story ----------
const story = (t: number, d: MacTapProps) => {
  const c = d.cues, L = d.lines;
  const line = L.findIndex((l, n) => t < (L[n + 1]?.start ?? 1e9) - 0.05);
  const m = d.mouth[Math.round(t * 30)] ?? 0;
  const sad = within(t, c.sad - 0.1, c.zero - 0.05, 0.3);
  const disco = within(t, c.music, c.sad - 0.1, 0.1);
  const old = t >= c.old && t < c.dry ? 1 : t >= c.tabla - 0.12 && t < c.cta - 0.1 ? 1 : 0;
  const beat = Math.abs(Math.sin((t - c.music) * Math.PI * (126 / 60)));

  // ----- face -----
  const blinkAt = (t * 0.37 + 0.2) % 1;
  const f: Face = {lookX: 0.15 * Math.sin(t * 1.9), lookY: 0.1, open: m, blink: blinkAt < 0.04 ? 1 : 0, brow: 0.2, worry: 0, smile: 0.6, happy: 0, tears: 0, sweat: 0, print: 0, flat: 0, blush: 0};
  let mood: Mood = 'violet';
  f.print = t < c.music ? 1 - 0.6 * up(t, c.demo, 0.4) : 0;
  if (line === 1) { mood = 'red'; f.brow = 1; f.worry = 1; f.smile = -0.8; f.tears = 0.9; f.blink = 0; f.lookX = 0; f.lookY = -0.1; f.open = Math.max(m, 0.18); }
  else if (line === 3) { mood = 'violet'; f.brow = -0.4; f.worry = 0.5; f.smile = -1; f.lookX = 0.95; f.lookY = 0.1; f.tears = 0.35; f.blink = 0.15; }
  else if (line === 4) { mood = 'violet'; f.worry = 1; f.brow = 0.7; f.smile = -0.5; f.sweat = 1; f.lookX = -0.55; f.lookY = -0.8; f.blink = 0; }
  else if (line === 5 && t < c.demo) { mood = 'red'; f.brow = t < c.halka ? 0.9 : 0; f.worry = t < c.halka ? 1 : 0.3; f.smile = t < c.halka ? -0.6 : 0.2; f.sweat = 1 - up(t, c.halka, 0.3); f.lookX = -0.3; f.lookY = t < c.halka ? -0.6 : 0.2; f.blink = 0; }
  else if (line >= 5 && line <= 7 && t < c.music) { mood = 'mint'; f.brow = 0.5; const r = t >= L[6].start; f.lookX = r ? 0.8 : -0.8; f.lookY = 0.95; f.blink = 0; }
  else if (t >= c.music && t < c.sad - 0.05) { mood = 'sun'; f.happy = 1; f.smile = 1; f.open = Math.max(m, 0.35 + 0.35 * beat); f.blush = 1; }
  else if (line === 9) { mood = 'blue'; f.worry = 1; f.brow = 0.2; f.smile = -1; f.tears = 1; f.lookY = 0.5; f.lookX = -0.2; f.blink = 0.25; }
  else if (line === 10) { mood = 'blue'; f.worry = 1; f.brow = 0.5; f.smile = -0.7; f.tears = 0.6; f.lookY = -0.3; f.lookX = 0.2; f.blink = 0.1; }
  else if (line === 11 || line === 12) { mood = 'sun'; f.brow = 0.8; f.smile = 1; f.happy = t < c.zero + 0.5 ? 1 : 0; f.blush = 1; f.lookY = t > c.cards ? 0.9 : 0; }
  else if (line === 13) { mood = 'grey'; f.flat = 1; f.blink = 0.5; f.brow = -0.1; f.smile = 0; f.lookX = 0; f.lookY = 0; f.open = m * 0.4; }
  else if (t >= c.cta - 0.1) {
    mood = 'sun'; f.brow = 0.6; f.smile = 1; f.blush = 0.6; if (t > c.typeA && t < c.end) f.lookY = 0.9;
    const scare = within(t, c.end + 0.2, c.pat, 0.08); // a hand comes in: it flinches, and then it is only a pat
    if (scare > 0.05) { mood = 'red'; f.worry = 1; f.brow = 1; f.smile = -0.8; f.sweat = 1; f.lookX = -0.5; f.lookY = -0.7; f.blink = 0; f.open = 0.25; f.blush = 0; }
    if (t >= c.pat) { f.happy = 1; f.blush = 1; f.open = 0.2; }
  }

  // ----- the owner's hand -----
  const LP: Vec = [-1.32, 0.17, 0.88], RP: Vec = [1.32, 0.17, 0.88];
  const RL: Vec = [-0.52, -0.55, 0.1], RR: Vec = [-0.52, 0.5, -0.1];
  let hand: MacWorldState['hand'] = {pos: [-4, 3, 4], rot: RL, open: false, show: false};
  const tapH = (taps: number[], top: number, w = 0.13) => top * Math.min(1, ...taps.map((x) => Math.pow(clamp(away(t, x) / w), 0.8)));
  const put = (a: number, b: number, at: Vec, rot: Vec, open: boolean, h: number) => {
    if (t < a - 0.25 || t > b + 0.25) return;
    const k = within(t, a - 0.25, b, 0.25), side = Math.sign(at[0]) || -1;
    hand = {pos: [at[0] + side * 1.6 * (1 - k), at[1] + h + 1.7 * (1 - k), at[2] + 1.5 * (1 - k)], rot, open, show: true};
  };
  if (t < c.face + 0.3) {
    const lift = 1.35 * Math.min(1, Math.pow(clamp(away(t, c.slap1) / 0.13), 0.7), Math.pow(clamp(away(t, c.slap2) / 0.13), 0.7));
    const go = up(t, c.slap2 + 0.45, 0.4);
    hand = {pos: [LP[0] - 1.8 * go, LP[1] + lift * (1 - 0.35 * go) + 1.2 * go, LP[2] + 1.6 * go], rot: [-0.45 - 0.35 * lift, -0.5, 0.05], open: true, show: go < 0.98};
  }
  if (line === 4 || (line === 5 && t < c.halka + 0.2)) { // the hand rises for another slap, then thinks again
    const k = Math.min(up(t, L[4].start + 0.35, 0.8), 1 - up(t, c.halka - 0.1, 0.3));
    hand = {pos: [-1.55 - 1.6 * (1 - k), 1.75 + 0.06 * Math.sin(t * 9), 0.95 + 1.2 * (1 - k)], rot: [-1.05, -0.5, 0.1], open: true, show: k > 0.02};
  }
  const left = [c.tap1, c.tap2a, c.tap2b], right = [c.tap3, c.tap4a, c.tap4b];
  put(c.demo, c.paste + 0.3, LP, RL, false, tapH(left, 0.3));
  put(L[6].start + 0.25, c.music + 0.25, RP, RR, false, tapH(right, 0.3));
  if (disco > 0 && t > c.music + 0.6) put(c.music + 0.85, c.sad - 0.35, LP, RL, false, 0.4 * Math.abs(Math.cos((t - c.music) * Math.PI * (126 / 60))));
  if (line === 10) { const a = L[10].start + 0.15; if (t > a - 0.25) put(a, c.zero - 0.2, [1.05, 2.42, -1.75], [-0.35, 0.45, 0], true, 0.12 * Math.abs(Math.sin((t - a) * 7))); }
  if (old && t >= c.tabla - 0.12) put(c.tabla - 0.4, c.cta, [-0.95 + 0.5 * (Math.floor((t - c.tabla) / 0.13) % 2), 0.17, 0.85], [-0.55, -0.35, 0], true, 0.3 * Math.abs(Math.cos(((t - c.tabla) / 0.13) * Math.PI)));
  if (t > c.end + 0.15) {
    const k = up(t, c.end + 0.15, 0.3), down = up(t, c.pat - 0.18, 0.2), pat = t > c.pat ? 0.1 * Math.abs(Math.sin((t - c.pat) * 11)) : 0;
    hand = {pos: v3(v3([-3.4, 3.2, 1.2], [-1.35, 3.25, -0.7], k), [-0.75, 2.5 + pat, -1.75], down), rot: [mix(-1, -0.4, down), -0.55, 0], open: true, show: true};
  }

  // ----- the Mac's body -----
  const allTaps = [...left, ...right];
  const nudge = allTaps.reduce((a, x) => a + hit(t, x, 14), 0);
  const scareEnd = within(t, c.end + 0.2, c.pat, 0.1);
  const duck = line === 4 ? 0.1 * up(t, L[4].start + 0.5, 0.5) : line === 5 ? 0.34 * within(t, L[5].start - 0.05, c.halka + 0.1, 0.12) : 0;
  const dance = disco * Math.sin((t - c.music) * Math.PI * (126 / 60));
  const lean = -0.05 * hit(t, c.slap1, 8) - 0.1 * hit(t, c.slap2, 7) + duck + 0.28 * scareEnd + 0.2 * sad + 0.05 * Math.sin(t * 2.1) + 0.07 * m * (line === 1 ? -1 : 1) - 0.04 * nudge + 0.05 * dance;
  const turn = line === 3 ? 0.42 * up(t, L[3].start, 0.35) : line === 4 ? 0.42 * (1 - up(t, L[4].start + 0.2, 0.3)) : 0.16 * dance;
  let armL: Vec = [-2.0, 0.55, -0.9], armR: Vec = [2.0, 0.55, -0.9]; // hands on hips
  let arms = within(t, c.face, L[2].start - 0.1, 0.15) + within(t, L[3].start, c.demo - 0.1, 0.2) + within(t, c.music, c.old - 0.1, 0.2) + within(t, c.dry, c.tabla - 0.12, 0.1) + up(t, c.cta - 0.1, 0.2);
  arms = clamp(arms);
  const wob = (s: number, a = 0.1) => a * Math.sin(t * s);
  if (line === 1) { armL = [-1.75 + wob(23, 0.05), 2.35, -0.95]; armR = [1.75 - wob(21, 0.05), 2.35, -0.95]; }
  else if (line === 3) { armL = [0.42, 0.42, -0.35]; armR = [-0.42, 0.62, -0.42]; } // crossed
  else if (line === 4) { armL = [-1.0, 0.95, -0.6]; armR = [1.0, 0.95, -0.6]; }
  else if (line === 5) { armL = [-1.25, 1.75 + wob(19, 0.12), -0.5]; armR = [1.25, 1.75 - wob(19, 0.12), -0.5]; }
  else if (disco > 0) { armL = [-2.1, 1.7 + 0.55 * dance, -1]; armR = [2.1, 1.7 - 0.55 * dance, -1]; }
  else if (line === 9 || line === 10) { armL = [-0.78 + wob(5, 0.05), 1.02, -0.72]; armR = [1.85, 0.4, -0.7]; }
  else if (line === 11) { const k = spring(t, c.zero, 12, 7); armL = [-2.15, 1.2 + 0.95 * k * (t < c.cards ? 1 : 0.4), -0.9]; armR = [2.15, 1.2 + 0.95 * k * (t < c.cards ? 1 : 0.4), -0.9]; }
  else if (t >= c.cta - 0.1) {
    armL = [-2.0, 1.3 + wob(8, 0.18), -0.8]; armR = [2.0, 1.3 - wob(8, 0.18), -0.8];
    if (scareEnd > 0) { armL = v3(armL, [-0.95, 2.0, -0.7], scareEnd); armR = v3(armR, [0.95, 2.0, -0.7], scareEnd); }
  }

  const rings: Ring[] = [];
  const addRing = (x: number, p: Vec, color: string, z = p[2]) => { if (t >= x && t < x + 0.6) rings.push({x: p[0], z, age: t - x, color}); };
  addRing(c.slap1, LP, '#fff'); addRing(c.slap2, LP, YEL);
  left.forEach((x) => addRing(x, LP, YEL)); right.forEach((x) => addRing(x, RP, CYAN));

  // ----- camera: hard cuts and quick whips -----
  type Shot = [number, Vec, Vec, number, number];
  const face: Vec = [0, 1.32, -1.5];
  const shots: Shot[] = [
    [0, [-0.75, 2.9, 5.9], [-0.35, 0.85, -0.4], 48, 0.04],
    // soap-opera triple zoom
    [c.face - 0.03, [0, 1.9, 5.6], face, 45, 0],
    [c.face + 0.38, [-0.5, 1.6, 4.3], face, 43, -0.06],
    [c.face + 0.76, [0.35, 1.5, 3.1], face, 45, 0.07],
    [L[2].start - 0.05, [0.2, 2.1, 5.0], [0, 1.1, -1.1], 46, 0],
    [L[2].words[2][1] - 0.05, [-0.1, 1.9, 4.6], [0, 1.15, -1.4], 45, -0.02],
    [L[3].start - 0.05, [-0.9, 2.0, 5.6], [0.1, 1.05, -1.0], 47, -0.03],
    [L[4].start - 0.03, [0.9, 2.6, 6.8], [-0.35, 1.15, -0.7], 48, 0.03],
    [L[5].start - 0.05, [0, 1.8, 4.7], face, 45, -0.05],
    [c.demo - 0.15, [-1.15, 3.2, 5.9], [-0.6, 0.85, -0.55], 47, 0.02],
    [L[6].start + 0.05, [1.15, 3.2, 5.9], [0.6, 0.85, -0.55], 47, -0.02],
    [c.music - 0.04, [0, 2.5, 7.4], [0, 1.15, -0.7], 48, 0],
    [c.music + 1.1, [-1.5, 2.1, 6.4], [-0.1, 1.1, -0.8], 48, 0.06],
    [mix(c.music, c.sad, 0.68), [1.3, 2.7, 6.6], [0, 1.1, -0.8], 48, -0.06],
    [c.sad - 0.1, [0.15, 1.7, 5.3], [0, 1.2, -1.4], 46, 0],
    [L[10].start - 0.03, [0.7, 2.6, 6.9], [0.2, 1.35, -1.0], 47, 0.02],
    [c.zero - 0.04, [0, 1.7, 4.4], face, 46, -0.04],
    [c.name - 0.12, [0, 2.0, 5.9], [0, 1.15, -1.1], 47, 0],
    [c.old - 0.06, [-0.4, 2.6, 6.6], [0, 1.0, -0.7], 47, -0.03],
    [c.dry - 0.03, [0, 1.6, 4.5], face, 45, 0],
    [c.tabla - 0.12, [0.3, 3.0, 6.3], [-0.05, 0.95, -0.6], 47, 0.03],
    [c.cta - 0.1, [0, 1.8, 4.9], face, 46, 0],
    [c.typeA - 0.08, [0, 2.0, 5.7], [0, 1.15, -1.2], 47, 0],
    [c.end + 0.12, [0.3, 2.5, 7.0], [-0.1, 1.45, -1.0], 48, 0.02],
  ];
  let i = 0; while (i < shots.length - 1 && t >= shots[i + 1][0]) i++;
  const [from, pos, at, fov, roll] = shots[i], prev = shots[Math.max(0, i - 1)], age = t - from;
  const cut = [c.old - 0.06, c.dry - 0.03, c.tabla - 0.12, c.cta - 0.1].includes(from);
  const k = i && !cut ? out3(age / 0.28) : 1;
  const p = v3(prev[1], pos, k), a = v3(prev[2], at, k);
  const slow = i === 13 || line === 9 ? 0.05 : 0.025;
  const push = 1 - slow * Math.min(age, 2.5);
  const sh = 0.09 * hit(t, c.slap1, 9) + 0.12 * hit(t, c.slap2, 8) + 0.02 * nudge + 0.04 * hit(t, c.music, 6) + 0.04 * hit(t, c.name, 7);
  const cam = {
    pos: [a[0] + (p[0] - a[0]) * push + 0.03 * Math.sin(t * 1.3) + sh * Math.sin(t * 77), a[1] + (p[1] - a[1]) * push + 0.02 * Math.sin(t * 1.9) + sh * Math.sin(t * 91), a[2] + (p[2] - a[2]) * push] as Vec,
    at: a, fov: mix(prev[3], fov, k), roll: mix(prev[4], roll, k) + 0.02 * dance,
  };
  const world: MacWorldState = {
    t, jump: 0.35 * within(t, c.face, c.face + 0.12, 0.12) + 0.16 * disco * beat + 0.12 * hit(t, c.zero, 5) * Math.abs(Math.sin((t - c.zero) * 9)),
    shake: 1.2 * hit(t, c.slap1, 8) + 1.6 * hit(t, c.slap2, 6) + 0.25 * nudge + (line === 1 ? 0.35 * m : 0) + 0.3 * scareEnd,
    turn, lean, roll: 0.05 * dance + (line === 9 ? 0.02 * Math.sin(t * 14) * m : 0),
    armL, armR, arms, hand, rings, mood: sad, disco, old, oldBump: t >= c.tabla ? Math.abs(Math.sin(((t - c.tabla) / 0.13) * Math.PI)) : 0,
    burst: t >= c.name && t < c.name + 2.2 ? t - c.name : t >= c.music && t < c.music + 2.2 ? t - c.music : -1, burstZ: t >= c.name ? -2.3 : 0.3, cam,
  };
  return {world, f, mood, line, old, sad, disco, beat};
};
type S = ReturnType<typeof story>;

// ---------- screens ----------
type G = CanvasRenderingContext2D;
const box = (g: G, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
const text = (g: G, s: string, x: number, y: number, size: number, fill: string, weight = 800, align: CanvasTextAlign = 'left', font = 'HP Inter') => { g.font = `${weight} ${size}px "${font}"`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = fill; g.fillText(s, x, y); };

const drawFace = (g: G, cx: number, cy: number, k: number, f: Face, t: number) => {
  g.save(); g.translate(cx + f.lookX * 26, cy + f.lookY * 18); g.scale(k, k); g.lineCap = g.lineJoin = 'round';
  if (f.blush > 0) for (const s of [-1, 1]) { g.fillStyle = `rgba(255,60,110,${0.45 * f.blush})`; g.beginPath(); g.ellipse(s * 300, 70, 78, 46, 0, 0, 7); g.fill(); }
  if (f.print > 0) { // the red hand print of the slap
    g.save(); g.translate(-318, 78); g.rotate(-0.35); g.globalAlpha = f.print * 0.85; g.fillStyle = '#B3002D';
    g.beginPath(); g.ellipse(0, 22, 58, 52, 0, 0, 7); g.fill();
    [-42, -15, 13, 40].forEach((x, i) => { g.beginPath(); g.roundRect(x - 12, -92 + (i === 0 || i === 3 ? 18 : 0), 25, 96, 13); g.fill(); });
    g.save(); g.translate(56, 10); g.rotate(0.9); g.beginPath(); g.roundRect(-12, -62, 25, 72, 13); g.fill(); g.restore(); g.restore();
  }
  for (const s of [-1, 1]) {
    const ex = s * 165, ey = -70;
    if (f.happy > 0.5) { g.strokeStyle = INK; g.lineWidth = 30; g.beginPath(); g.arc(ex, ey + 42, 78, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); }
    else {
      const ry = 112 * Math.max(0.06, 1 - f.blink) * (1 + 0.12 * Math.max(0, f.brow));
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(ex, ey, 98, ry, 0, 0, 7); g.fill();
      if (f.blink < 0.75) {
        g.save(); g.clip();
        const px = ex + f.lookX * 46, py = ey + f.lookY * 50, pr = f.worry > 0.8 && f.brow > 0.6 ? 38 : 54;
        g.fillStyle = INK; g.beginPath(); g.arc(px, py, pr, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(px + pr * 0.33, py - pr * 0.36, pr * 0.32, 0, 7); g.fill();
        if (f.tears > 0) { g.beginPath(); g.arc(px - pr * 0.4, py + pr * 0.35, pr * 0.2, 0, 7); g.fill(); g.fillStyle = 'rgba(140,215,255,.8)'; g.beginPath(); g.ellipse(ex, ey + ry * (1.15 - 0.35 * f.tears) + 4 * Math.sin(t * 9 + s), 100, ry * 0.42, 0, 0, 7); g.fill(); }
        g.restore();
      }
    }
    // brow: inner end is towards the nose
    const y = ey - 148 - 34 * Math.max(0, f.brow) + 46 * f.flat, inner = -46 * f.worry + 44 * Math.max(0, -f.brow), outer = 26 * f.worry - 8 * Math.max(0, -f.brow);
    g.strokeStyle = INK; g.lineWidth = 32; g.beginPath(); g.moveTo(ex - s * 78, y + inner + 6); g.quadraticCurveTo(ex, y - 18 * (1 - f.flat) * (1 - f.worry), ex + s * 82, y + outer + 12); g.stroke();
  }
  // mouth
  const my = 128, o = f.open;
  if (o < 0.08 || f.flat) {
    g.strokeStyle = INK; g.lineWidth = 24; g.beginPath(); const bend = 52 * f.smile * (1 - f.flat), wob = f.smile < -0.6 ? 7 * Math.sin(t * 21) : 0;
    if (f.flat && o > 0.05) { g.fillStyle = '#5A0E1C'; g.beginPath(); g.roundRect(-70, my - 6, 140, 18 + 70 * o, 14); g.fill(); g.stroke(); }
    else { g.moveTo(-86, my - bend * 0.35 + wob); g.quadraticCurveTo(0, my + bend + wob, 86, my - bend * 0.35 - wob); g.stroke(); }
  } else {
    const w = 96 + 44 * o + 24 * Math.max(0, f.smile), h = 26 + 128 * o, top = -26 * f.smile;
    const lips = new Path2D(); lips.moveTo(-w, my - top * 0.2 + (f.smile < 0 ? h * 0.55 : 0)); lips.quadraticCurveTo(0, my + (f.smile < 0 ? -h * 0.55 : 12), w, my + (f.smile < 0 ? h * 0.55 : 0) - top * 0.2);
    lips.bezierCurveTo(w * 0.92, my + h * (f.smile < 0 ? 1.15 : 1.3), -w * 0.92, my + h * (f.smile < 0 ? 1.15 : 1.3), -w, my - top * 0.2 + (f.smile < 0 ? h * 0.55 : 0)); lips.closePath();
    g.fillStyle = '#5A0E1C'; g.fill(lips); g.save(); g.clip(lips);
    if (f.smile >= 0) { g.fillStyle = '#fff'; g.fillRect(-w, my - 30, w * 2, 44 + 14 * o); }
    g.fillStyle = '#FF5D73'; g.beginPath(); g.ellipse(0, my + h * 1.05, w * 0.6, h * 0.42, 0, 0, 7); g.fill(); g.restore();
    g.strokeStyle = INK; g.lineWidth = 12; g.stroke(lips);
  }
  if (f.tears > 0) for (const s of [-1, 1]) { // streams and drops
    g.fillStyle = 'rgba(150,222,255,.92)';
    if (f.tears > 0.7) { g.beginPath(); g.moveTo(s * 150, 26); g.bezierCurveTo(s * 158, 120, s * 172, 200, s * 164 + 6 * Math.sin(t * 12), 330); g.lineTo(s * 214 + 6 * Math.sin(t * 12 + 1), 330); g.bezierCurveTo(s * 222, 200, s * 212, 110, s * 206, 22); g.closePath(); g.fill(); }
    for (let i = 0; i < 2; i++) { const q = (t * 1.1 + i * 0.5 + (s > 0 ? 0.25 : 0)) % 1, r = 20 * f.tears + 6; g.globalAlpha = 1 - q * q; g.beginPath(); g.arc(s * (186 + 60 * q), 20 + 300 * q * q, r, 0, 7); g.fill(); g.beginPath(); g.moveTo(s * (186 + 60 * q) - r * 0.8, 14 + 300 * q * q); g.lineTo(s * (186 + 60 * q), 20 + 300 * q * q - r * 2.1); g.lineTo(s * (186 + 60 * q) + r * 0.8, 14 + 300 * q * q); g.fill(); g.globalAlpha = 1; }
  }
  if (f.sweat > 0) { const q = (t * 0.9) % 1; g.fillStyle = `rgba(190,238,255,${f.sweat})`; for (const [x, y] of [[-330, -190], [340, -150]]) { const yy = y + 60 * q; g.beginPath(); g.arc(x, yy, 26, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - 23, yy - 10); g.lineTo(x, yy - 62); g.lineTo(x + 23, yy - 10); g.fill(); } }
  g.restore();
};

const NOTE = 'Boss, kal chhutti chahiye';
const drawNote = (g: G, y0: number, rows: number, o: {select?: number; pop?: number; frozen?: number; t: number}) => {
  box(g, 90, y0, SW - 180, SH - y0 + 40, 36, '#FFFFFF'); box(g, 90, y0, SW - 180, 66, 36, '#E9E4F5'); g.fillRect(90, y0 + 40, SW - 180, 26);
  ['#FF5F57', '#FEBC2E', '#28C840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(134 + i * 42, y0 + 33, 13, 0, 7); g.fill(); });
  for (let i = 0; i < 2; i++) {
    const k = i === 0 ? 1 : clamp(rows - 1, 0, 1.2); if (k <= 0.01) continue;
    const y = y0 + 142 + i * 112;
    g.save(); g.translate(SW / 2, y); g.scale(k, k);
    if (i === 0 && o.select) box(g, -505, -48, 1010 * o.select, 96, 14, '#A9D8FF');
    if (i === 1) box(g, -505, -48, 1010, 96, 14, `rgba(255,210,63,${0.35 + 0.65 * (o.pop ?? 0)})`);
    text(g, NOTE, 0, 4, 78, INK, 800, 'center'); g.restore();
  }
};

const drawScreen = (g: G, t: number, d: MacTapProps, s: S) => {
  const c = d.cues, L = d.lines, {f, mood} = s;
  const [a, b] = MOODS[mood], bg = g.createLinearGradient(0, 0, 0, SH); bg.addColorStop(0, a); bg.addColorStop(1, b); g.fillStyle = bg; g.fillRect(0, 0, SW, SH);
  if (t < c.face || (t >= L[2].start - 0.05 && t < L[3].start - 0.05)) {
    // a frozen notes window; the double slap pastes
    const w = g.createLinearGradient(0, 0, SW, SH); w.addColorStop(0, '#2B7BFF'); w.addColorStop(1, '#8A3BFF'); g.fillStyle = w; g.fillRect(0, 0, SW, SH);
    drawNote(g, 150, 1 + spring(t, c.slap2 + 0.04, 15, 9), {pop: t < c.face ? hit(t, c.slap2, 3) : 0.5 + 0.5 * Math.sin(t * 9), t});
    if (t < c.slap2 + 0.05) { g.fillStyle = 'rgba(20,10,40,.25)'; g.fillRect(0, 0, SW, SH); for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(${i * 45},90%,58%)`; g.beginPath(); g.moveTo(640, 545); g.arc(640, 545, 92, i * 0.785 + t * 5, (i + 1) * 0.785 + t * 5); g.fill(); } }
    else { const q = spring(t, c.slap2 + 0.1, 13, 8); g.save(); g.translate(960, 560); g.rotate(-0.06); g.scale(q, q); box(g, -210, -72, 420, 144, 44, PINK); text(g, 'PASTED', 0, 6, 92, '#fff', 800, 'center'); g.restore(); }
    return;
  }
  if (t >= c.demo - 0.1 && t < c.music) {
    const k = up(t, c.demo - 0.1, 0.25), pasted = spring(t, c.paste - 0.02, 15, 9) * (1 - up(t, c.undo - 0.02, 0.14));
    drawFace(g, 640, mix(400, 205, k), mix(1, 0.58, k), f, t);
    drawNote(g, mix(840, 420, k), 1 + pasted, {select: up(t, c.demo + 0.15, 0.25) * (1 - up(t, c.paste, 0.2)), pop: hit(t, c.paste, 3), t});
    const fl = hit(t, c.copy, 7) * 0.7; if (fl > 0.02 && t < c.paste) box(g, 90, 420, SW - 180, 420, 36, `rgba(255,255,255,${fl})`);
    return;
  }
  if (s.disco > 0.02 && t < c.sad - 0.05) {
    for (let i = 0; i < 16; i++) { const h = (0.25 + 0.75 * Math.abs(Math.sin(t * (7 + (i % 5) * 1.4) + i * 1.9))) * (0.55 + 0.45 * s.beat) * 420; box(g, 24 + i * 78, SH - h, 60, h + 40, 18, `hsla(${(i * 22 + t * 160) % 360},95%,60%,.85)`); }
    drawFace(g, 640, 380 - 26 * s.beat, 1.02, f, t); return;
  }
  if (s.sad > 0.02) { // rain on its own screen
    g.strokeStyle = 'rgba(170,205,255,.5)'; g.lineWidth = 7; g.lineCap = 'round';
    for (let i = 0; i < 46; i++) { const x = (i * 197) % 1340 - 20, y = ((i * 331 + t * (1050 + (i % 4) * 160)) % 960) - 80; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 14, y + 66); g.stroke(); }
    drawFace(g, 640, 390, 1, f, t); return;
  }
  if (t >= c.name - 0.1 && t < c.old) {
    const k = up(t, c.name - 0.1, 0.2), n = spring(t, c.name - 0.04, 12, 8);
    drawFace(g, 640, mix(400, 190, k), mix(1, 0.54, k), f, t);
    if (t < c.cards - 0.05) {
      g.save(); g.translate(640, 560); g.scale(n, n); box(g, -510, -130, 1020, 260, 70, INK); text(g, 'MacTap', 0, 12, 236, YEL, 800, 'center', 'HP Baloo'); g.restore();
    } else { // you choose what each tap does
      const all = ['Copy', 'Paste', 'Undo', 'Play', 'Mute', 'Lock', 'Save', 'Next'], tick = (t - c.cards) / 0.3;
      [0, 1].forEach((j) => {
        const n2 = Math.max(0, Math.floor(tick - j * 0.5)), fr = clamp((tick - j * 0.5) - n2) , y = 500 + j * 180, lab = all[(n2 * 3 + j * 4) % all.length];
        const q = spring(t, c.cards - 0.04 + j * 0.08, 13, 8);
        g.save(); g.translate(640, y); g.scale(q, q); box(g, -520, -78, 1040, 156, 48, '#fff'); text(g, j ? '2 tap' : '1 tap', -470, 5, 92, INK); text(g, '→', -160, 0, 92, PINK, 800);
        g.beginPath(); g.rect(-20, -78, 540, 156); g.clip(); text(g, lab, 40, 5 + 90 * (1 - out3(fr * 3)), 104, j ? '#1277FF' : '#D81E5B', 800); g.restore();
      });
    }
    return;
  }
  if (t >= c.typeA - 0.12) {
    const show = 1 - up(t, c.end + 0.1, 0.15), k = up(t, c.typeA - 0.12, 0.22) * show;
    drawFace(g, 640, mix(400, 180, k), mix(1, 0.52, k), f, t);
    if (show > 0.02) {
      const q = spring(t, c.typeA - 0.1, 12, 8) * show, n = Math.floor(clamp((t - c.typeA - 0.05) / (c.typeB - c.typeA - 0.05)) * 6 + 1e-3), word = 'mactap'.slice(0, n), sent = t > c.typeB + 0.06;
      g.save(); g.translate(640, 455); g.scale(q, q); box(g, -500, -80, 1000, 160, 80, '#fff'); text(g, word || 'Comment...', -430, 4, 96, word ? INK : '#B6AECB', word ? 800 : 600);
      g.fillStyle = sent ? PINK : '#D8D3E6'; g.beginPath(); g.arc(420, 0, 58 * (1 + 0.25 * hit(t, c.typeB + 0.06, 12)), 0, 7); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 13; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(420, 26); g.lineTo(420, -24); g.moveTo(397, -3); g.lineTo(420, -26); g.lineTo(443, -3); g.stroke(); g.restore();
      const m = spring(t, c.dm + 0.06, 12, 8) * show;
      if (m > 0) { g.save(); g.translate(640, 660); g.scale(m, m); box(g, -500, -95, 1000, 190, 60, INK); text(g, 'MacTap ka link', -440, -26, 84, YEL); text(g, 'DM mein aa gaya', -438, 48, 54, '#fff', 700); g.restore(); }
    }
    return;
  }
  drawFace(g, 640, 400, 1.06, f, t);
};

// the old laptop: a sleepy grandfather who only knows the tabla
const drawOld = (g: G, t: number, d: MacTapProps) => {
  const c = d.cues, play = t >= c.tabla;
  g.fillStyle = '#4C5A44'; g.fillRect(0, 0, SW, SH); g.fillStyle = 'rgba(0,0,0,.13)'; for (let y = 0; y < SH; y += 12) g.fillRect(0, y, SW, 5);
  g.save(); g.translate(640, 390 + (play ? 14 * Math.sin(t * 24) : 8 * Math.sin(t * 2))); g.rotate(play ? 0.05 * Math.sin(t * 12) : 0); g.lineCap = 'round';
  const pale = '#DDE8C8';
  for (const s of [-1, 1]) {
    g.strokeStyle = pale; g.lineWidth = 20; g.beginPath(); g.arc(s * 170, -60, 104, 0, 7); g.stroke(); // glasses
    g.lineWidth = 24; g.beginPath(); if (play) g.arc(s * 170, -30, 54, Math.PI * 1.1, Math.PI * 1.9); else g.arc(s * 170, -86, 54, Math.PI * 0.1, Math.PI * 0.9); g.stroke();
    g.fillStyle = pale; g.beginPath(); g.moveTo(0, 70); g.bezierCurveTo(s * 80, 30, s * 190, 70, s * 250, 40); g.bezierCurveTo(s * 220, 150, s * 80, 150, 0, 104); g.fill(); // moustache
    g.lineWidth = 34; g.beginPath(); g.moveTo(s * 100, -200); g.quadraticCurveTo(s * 170, -232, s * 250, -196); g.stroke();
  }
  g.lineWidth = 20; g.beginPath(); g.moveTo(-66, -60); g.quadraticCurveTo(0, -92, 66, -60); g.stroke();
  if (play) { g.fillStyle = '#26301F'; g.beginPath(); g.ellipse(0, 165, 58, 34, 0, 0, 7); g.fill(); }
  g.restore();
  if (play) ['TA', 'DHIN', 'NA', 'DHA'].forEach((w, i) => { const q = ((t - c.tabla) * 1.5 + i * 0.25) % 1; g.save(); g.globalAlpha = 1 - q; g.translate([190, 1080, 250, 1040][i], [300, 230, 640, 620][i] - 120 * q); g.rotate([-0.2, 0.2, 0.15, -0.15][i]); text(g, w, 0, 0, 92, YEL, 800, 'center', 'HP Baloo'); g.restore(); });
  else for (let i = 0; i < 3; i++) { const q = (t * 0.5 + i / 3) % 1; g.save(); g.globalAlpha = 1 - q; text(g, 'z', 960 + 170 * q, 230 - 190 * q, 70 + 70 * q, pale, 800, 'center', 'HP Baloo'); g.restore(); }
};

// ---------- big words over the picture ----------
const Pop: React.FC<{t: number; a: number; b: number; children: React.ReactNode; color: string; tilt?: number; size?: number; ink?: string; top?: number}> = ({t, a, b, children, color, tilt = -4, size = 122, ink = INK, top = 190}) => {
  if (t < a || t > b) return null;
  const k = spring(t, a - 0.02, 14, 9), o = 1 - up(t, b - 0.12, 0.12);
  return <div style={{position: 'absolute', left: 0, right: 0, top, display: 'flex', justifyContent: 'center', opacity: o, transform: `rotate(${tilt}deg) scale(${k})`}}><div style={{fontFamily: 'HP Baloo', fontWeight: 800, fontSize: size, lineHeight: 0.95, whiteSpace: 'nowrap', textAlign: 'center', color: ink, background: color, padding: '34px 56px 14px', borderRadius: 60, boxShadow: `0 16px 0 ${INK}`}}>{children}</div></div>;
};

const PUNCH = /thappad|paste|copy|undo|tap!|gaana|zero|mactap|tabla|comment|dm|sorry|talent|free|hang/i;
const Captions: React.FC<{t: number; d: MacTapProps}> = ({t, d}) => {
  const l = d.lines.find((x, i) => t >= (i ? x.start - 0.02 : 0) && t < (d.lines[i + 1]?.start ?? d.total + 9) - 0.02);
  if (!l || t > l.end + 0.45) return null;
  const groups: [string, number, number][][] = [[]];
  l.words.forEach((w, i) => {
    const cur = groups[groups.length - 1]; cur.push(w);
    const next = l.words[i + 1];
    if (next && (/[,.!?]$/.test(w[0]) || cur.length >= 3 || (cur.map((x) => x[0]).join(' ') + next[0]).length > 15)) groups.push([]);
  });
  const g = [...groups].reverse().find((x) => t >= x[0][1] - 0.04) ?? groups[0], mac = l.who === 'mac';
  return (
    <div style={{position: 'absolute', left: 50, right: 50, top: 1330, height: 270, display: 'flex', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', gap: '0 26px', fontFamily: 'HP Baloo', fontWeight: 800, lineHeight: 0.98, transform: `rotate(${mac ? -2.2 : 1.8}deg)`}}>
      {g.map((w, i) => {
        const s = w[1] - 0.04, k = l === d.lines[0] && w === l.words[0] ? 1 : t < s ? 0 : spring(t, s, 15, 11), big = PUNCH.test(w[0]);
        return <span key={i} style={{fontSize: big ? 148 : 118, color: big ? (mac ? YEL : CYAN) : mac ? '#fff' : '#D3F7FF', opacity: clamp(k * 3), transform: `scale(${0.6 + 0.4 * k}) translateY(${(1 - k) * 34}px)`, WebkitTextStroke: `18px ${INK}`, paintOrder: 'stroke fill', textShadow: `0 12px 0 ${INK}`}}>{w[0].replace(/[,.]$/, '')}</span>;
      })}
    </div>
  );
};

export const MacTap: React.FC<MacTapProps> = (d) => {
  const {fps, width, height} = useVideoConfig();
  const t = useCurrentFrame() / fps, c = d.cues;
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const world = React.useRef<ReturnType<typeof createMacWorld> | null>(null);
  const [ready, setReady] = React.useState(false);
  const [wait] = React.useState(() => delayRender('fonts'));
  React.useEffect(() => {
    Promise.all([['HP Inter', 'fonts/inter.woff2'], ['HP Baloo', 'fonts/baloo2-800.woff2']].map(([n, f]) => new FontFace(n, `url(${staticFile(f)})`, {weight: '100 900'}).load().then((x) => (document.fonts as any).add(x)))).then(() => setReady(true), cancelRender);
  }, []);
  const s = story(t, d);
  React.useLayoutEffect(() => {
    if (!ready || !canvas.current) return;
    world.current ??= createMacWorld(canvas.current, width, height, [SW, SH]);
    if (s.old) drawOld(world.current.oldScreen, t, d); else drawScreen(world.current.screen, t, d, s);
    world.current.render(s.world);
    continueRender(wait);
  });
  const flash = Math.max(0.5 * hit(t, c.slap1, 14), 0.7 * hit(t, c.slap2, 11), 0.5 * hit(t, c.music, 9), t < c.name + 1 ? 0.4 * hit(t, c.name, 9) : 0);
  const zoomFlash = [c.face, c.face + 0.38, c.face + 0.76].reduce((a, x) => a + hit(t, x, 16), 0);
  return (
    <AbsoluteFill style={{background: INK}}>
      <Audio src={staticFile('tech/mactap.m4a')} />
      <canvas ref={canvas} width={width} height={height} style={{position: 'absolute', width, height}} />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 42%,rgba(0,0,0,0) 55%,rgba(20,4,24,.5) 100%)'}} />
      <AbsoluteFill style={{background: '#FFF4D6', opacity: flash}} />
      <AbsoluteFill style={{background: '#FF1F4B', opacity: 0.35 * clamp(zoomFlash)}} />
      <Pop t={t} a={c.slap1} b={c.slap2 - 0.02} color={YEL} tilt={-9} size={230} top={130}>DHAP!</Pop>
      <Pop t={t} a={c.slap2} b={c.face - 0.02} color={PINK} ink="#fff" tilt={6} size={230} top={130}>DHAP!</Pop>
      <Pop t={t} a={c.tap1} b={c.tap2a - 0.05} color={YEL}>1 tap = Copy</Pop>
      <Pop t={t} a={c.tap2b} b={d.lines[6].start} color={YEL} tilt={3}>2 tap = Paste</Pop>
      <Pop t={t} a={c.tap3} b={c.tap4a - 0.05} color={CYAN} tilt={3}>1 tap = Undo</Pop>
      <Pop t={t} a={c.tap4b} b={c.music + 1} color={CYAN}>2 tap = Gaana</Pop>
      <Pop t={t} a={c.free} b={c.cards - 0.05} color={GREEN} tilt={-5} size={190} top={150}>FREE</Pop>
      <Pop t={t} a={c.tabla + 0.1} b={c.cta - 0.1} color="#fff" tilt={-2} size={86} top={190}>Chalega: M2 ya naya,<br />ya M1 Pro / Max</Pop>
      <Captions t={t} d={d} />
    </AbsoluteFill>
  );
};
