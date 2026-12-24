// HoldPad reel, second version: the trackpad wakes up and roasts its owner.
// Everything is a function of time; the times come from public/tech/holdpad-v2.json (tools/holdpad_v2_mix.py).
import React from 'react';
import {AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {createWorld, Face, Vec, WorldState} from './padWorld';

export type V2Props = {
  total: number;
  cues: Record<string, number>;
  mouth: number[];
  lines: {who: string; start: number; end: number; words: [string, number, number][]}[];
};
type C = Record<string, number>;
const SW = 1280, SH = 800;

// ---------- motion ----------
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const out3 = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const io = (x: number) => { const c = clamp(x); return c * c * (3 - 2 * c); };
const up = (t: number, a: number, d: number) => out3((t - a) / d);
const within = (t: number, a: number, b: number, f = 0.12) => Math.min(up(t, a, f), 1 - up(t, b, f));
const spring = (t: number, a: number, f = 13, d = 8) => (t <= a ? 0 : 1 - Math.exp(-d * (t - a)) * Math.cos(f * (t - a)));
const hit = (t: number, a: number, d = 9) => (t < a ? 0 : Math.exp(-d * (t - a)));
const keys = (t: number, pts: [number, number][]) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * io((t - pts[i - 1][0]) / Math.max(1e-3, pts[i][0] - pts[i - 1][0]));
  return pts[pts.length - 1][1];
};

// ---------- strokes ----------
type P = [number, number];
const CIRCLE: P[] = Array.from({length: 49}, (_, i) => { const a = (i / 48) * 2 * Math.PI; return [0.5 + (0.27 * Math.sin(a)) / 1.6, 0.6 - 0.27 * Math.cos(a)]; });
const Z: P[] = [[0.36, 0.36], [0.64, 0.36], [0.36, 0.86], [0.64, 0.86]];
const partial = (pts: P[], k: number): P[] => {
  const len = pts.slice(1).map((p, i) => Math.hypot((p[0] - pts[i][0]) * 1.6, p[1] - pts[i][1]));
  let left = clamp(k) * len.reduce((a, b) => a + b, 0);
  const res: P[] = [pts[0]];
  for (let i = 0; i < len.length; i++) {
    const f = Math.min(1, left / len[i]);
    res.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]);
    left -= len[i]; if (left <= 0) break;
  }
  return res;
};

// ---------- the story ----------
const story = (t: number, d: V2Props) => {
  const c = d.cues, L = d.lines;
  const line = L.findIndex((l, n) => t >= (n ? l.start - 0.08 : 0) && t < l.end + 0.1);
  const on = t < c.release ? spring(t, c.alive - 0.05, 9, 7) : Math.max(1 - up(t, c.release + 0.1, 0.25), spring(t, c.cta - 0.05, 9, 7));
  const key = t < c.release ? up(t, c.press, 0.08) : Math.max(1 - up(t, c.release + 0.08, 0.1), up(t, c.cta - 0.15, 0.08));
  const presser = t < c.release ? up(t, c.press - 0.42, 0.4) : Math.max(1 - up(t, c.release + 0.12, 0.35), up(t, c.cta - 0.5, 0.35));
  const volume = keys(t, [[c.volA + 0.15, 0.35], [c.volB - 0.1, 0.98], [c.volB + 0.12, 0.98], [c.briA + 0.1, 0.62]]);
  const brightness = keys(t, [[c.briA + 0.12, 0.85], [c.briA + 0.62, 0.05], [c.briA + 0.8, 0.05], [c.briB, 1]]);
  const levelY = (v: number) => (618 - 446 * v) / 640;

  // the finger: position on the pad and height above it
  const scrollY = (x: number) => 0.78 - 0.5 * io((x % 0.78) / 0.5); // drag up, then lift and return
  const lift = (x: number) => (x % 0.78 > 0.5 ? 0.16 * Math.sin((((x % 0.78) - 0.5) / 0.28) * Math.PI) : 0);
  let finger: Vec = [1.45, 1.3, 0.55]; // resting, off to the side
  let touching = 0;
  const go = (k: number, x: number, y: number, h = 0) => { if (k <= 0) return; finger = [finger[0] + (x - finger[0]) * k, finger[1] + (y - finger[1]) * k, finger[2] + (h - finger[2]) * k]; touching = Math.max(touching, h < 0.05 ? k : 0); };
  if (t < c.main) { // startled: it jumps back when the pad speaks
    const s = hit(t, c.kaun - 0.06, 2.2);
    finger = [0.9 + 0.12 * s, 1.0 + 0.2 * s, 0.7 + 0.75 * s + 0.03 * Math.sin(t * 34) * s];
  }
  const roast = within(t, c.scroll1 - 0.5, c.main + 7.2, 0.3); // acting out "scroll, all day scroll"
  if (roast > 0) go(roast, 0.77, scrollY(t), lift(t));
  go(within(t, c.volA - 0.12, c.briA + 0.02, 0.14), 0.943, levelY(volume));
  go(within(t, c.briA + 0.02, c.briB + 0.08, 0.14), 0.057, levelY(brightness));
  go(within(t, c.tap - 0.3, c.tap + 0.28, 0.16), 0.83, 0.13, 0.16 * (1 - within(t, c.tap - 0.04, c.tap + 0.1, 0.05)));
  let stroke: P[] | null = null, strokeAlpha = 0;
  for (const [pts, a, b, until] of [[CIRCLE, c.circleA, c.circleB, c.zA - 0.1], [Z, c.zA, c.zB, c.jaadu + 0.2]] as [P[], number, number, number][]) {
    if (t >= a - 0.2 && t < until) {
      const q = partial(pts, io((t - a) / (b - a)));
      const tip = q[q.length - 1];
      go(within(t, a - 0.16, b + 0.12, 0.14), tip[0], tip[1]);
      if (t >= a) { stroke = q; strokeAlpha = 1 - up(t, until - 0.25, 0.25); }
    }
  }
  const back = within(t, c.release + 0.35, c.cta - 0.1, 0.2);
  if (back > 0) go(back, 0.6, scrollY(t), lift(t));

  // the face
  const m = d.mouth[Math.round(t * 30)] ?? 0;
  const blinkAt = (t * 0.41) % 1;
  const f: Face = {lookX: 0.12 * Math.sin(t * 1.7), lookY: 0.25, open: m, brow: 0.25, smug: 0, happy: 0, blink: blinkAt < 0.045 && t > 1 ? 1 : 0, size: 1.12 + 0.05 * m};
  if (line === 0) { f.brow = 1; f.lookY = 0.1; f.blink = 0; f.open = Math.max(m, t < 0.25 ? 0.9 : 0); }
  else if (line === 1) { f.brow = 0; f.smug = 1; f.lookX = 0.7; }
  else if (line === 2) { f.brow = t < c.scroll1 - 1.7 ? 0.5 : -1; f.lookX = 0.45 * Math.sin(t * 3.1); f.lookY = 0.1; }
  else if (line === 3) { f.brow = -0.7; f.blink = 0.45; f.lookX = 0.8; f.lookY = 0.4; }
  else if (line === 4) { f.smug = 1; f.brow = 0; f.blink = t < c.press ? 0.35 : 0; f.lookX = 0.75; f.lookY = -0.6; }
  else if (line === 5) f.brow = 0.8;
  else if (line === 6 || line === 8) { f.happy = 1; }
  else if (line === 7) { f.brow = 0.6; f.smug = t < c.circleA ? 1 : 0; }
  else if (line === 9) { f.happy = t < c.name ? 1 : 0; f.brow = 1; }
  else if (line === 10) { f.brow = 0.2; f.smug = 1; f.lookX = 0.8; }
  else if (line === 11) { f.blink = 0.35; f.brow = 0; }
  else if (t >= c.end) { f.happy = 1; f.size *= 1 + 0.03 * Math.sin(t * 13); }
  if (touching > 0.5 && roast === 0) { f.lookX = clamp((finger[0] - 0.5) * 2.6, -1, 1); f.lookY = clamp((finger[1] - 0.55) * 2.6, -1, 1); f.happy = 0; f.blink = 0; }

  // ---------- camera: hard cuts and quick whips, never still ----------
  type Shot = [number, Vec, Vec, number, number]; // from, position, target, fov, roll
  const shots: Shot[] = [
    [0, [0.05, 2.7, 2.7], [0, 0, 0.72], 34, 0],
    [c.kaun - 0.08, [0.9, 3.3, 5.6], [0.12, 0.35, 0.35], 40, 0.03],
    [c.main - 0.05, [-0.45, 2.1, 3.2], [0, 0.0, 0.66], 36, -0.05],
    [L[2].words[3][1] - 0.08, [0.35, 2.9, 3.9], [0.05, 0.25, 0.4], 38, 0.03],
    [c.scroll1 - 0.04, [0.15, 2.35, 2.95], [0.1, 0.0, 0.7], 34, 0],
    [c.scroll2 - 0.04, [0.12, 1.95, 2.45], [0.08, 0.0, 0.7], 33, 0.05],
    [L[3].start - 0.05, [1.5, 2.9, 5.0], [0.15, 0.45, 0.2], 40, -0.03],
    [L[4].start + 0.1, [-0.3, 2.0, 3.1], [0, 0, 0.7], 36, 0.05],
    [c.press - 0.32, [1.15, 1.75, 1.75], [0.72, 0.05, -0.02], 38, 0.04],
    [c.alive - 0.16, [0, 3.9, 4.7], [0, 0.42, 0.18], 42, 0],
    [c.volA + 0.05, [0.9, 2.8, 4.1], [0.24, 0.34, 0.1], 40, 0.035],
    [c.briA, [-0.9, 2.8, 4.1], [-0.24, 0.34, 0.1], 40, -0.035],
    [c.tap - 0.35, [0.45, 2.8, 4.0], [0.15, 0.36, 0.05], 40, 0.02],
    [c.waah, [0.0, 3.3, 5.2], [0, 0.55, 0.0], 42, 0],
    [L[7].start - 0.05, [-0.25, 2.1, 3.1], [0, 0.0, 0.7], 36, -0.04],
    [c.circleA - 0.2, [0.0, 3.7, 2.9], [0, 0.0, 0.62], 36, 0],
    [c.shutter - 0.16, [0.0, 2.3, 4.7], [0, 0.56, -0.3], 42, 0],
    [c.zA - 0.2, [0.1, 3.4, 4.3], [0, 0.3, 0.12], 40, 0],
    [L[8].start - 0.05, [1.2, 3.0, 5.0], [0.12, 0.45, 0.2], 40, -0.03],
    [L[9].start - 0.03, [-0.3, 2.2, 3.2], [0, 0.05, 0.66], 36, 0.04],
    [c.name - 0.1, [0, 2.3, 4.7], [0, 0.66, -0.35], 41, 0],
    [L[10].start - 0.03, [1.2, 2.7, 4.6], [0.12, 0.3, 0.3], 39, -0.03],
    [L[11].start, [0.35, 2.6, 3.7], [0.1, 0.1, 0.5], 38, 0.03],
    [c.cta - 0.12, [0, 2.15, 2.9], [0, 0.0, 0.7], 35, 0],
    [c.typeA - 0.08, [0, 2.8, 5.0], [0, 0.42, -0.05], 42, 0],
  ];
  let i = 0; while (i < shots.length - 1 && t >= shots[i + 1][0]) i++;
  const [from, pos, at, fov, roll] = shots[i], prev = shots[Math.max(0, i - 1)];
  const k = i ? out3((t - from) / 0.3) : 1, age = t - from;
  const mix = (a: number, b: number) => a + (b - a) * k;
  const v = (a: Vec, b: Vec) => a.map((x, j) => mix(x, b[j])) as Vec;
  const p = v(prev[1], pos), a = v(prev[2], at);
  const push = 1 - 0.035 * Math.min(age, 2) - 0.05 * hit(t, c.shutter, 10) - (i === 0 ? 0.16 * (1 - spring(t, -0.12, 10, 6)) * -1 : 0);
  const sh = 0.05 * hit(t, c.alive, 5) + 0.02 * hit(t, 0.12, 6) + 0.025 * (hit(t, c.scroll1, 9) + hit(t, c.scroll2, 9)) + 0.02 * hit(t, c.name, 7);
  const cam = {
    pos: [a[0] + (p[0] - a[0]) * push + 0.02 * Math.sin(t * 1.3) + sh * Math.sin(t * 77), a[1] + (p[1] - a[1]) * push + 0.015 * Math.sin(t * 1.9) + sh * Math.sin(t * 91), a[2] + (p[2] - a[2]) * push] as Vec,
    at: a, fov: mix(prev[3], fov), roll: mix(prev[4], roll),
  };
  const loud = Math.max(0, volume - 0.6) / 0.4 * within(t, c.volA, c.briA + 0.1, 0.1);
  const world: WorldState = {
    t, on, face: f, volume, brightness, key, presser, stroke, strokeAlpha, cam, finger, fingerTilt: finger[2],
    hot: t > c.volA && t < c.briA ? 'volume' : t > c.briA && t < c.briB + 0.1 ? 'brightness' : Math.abs(t - c.tap - 0.04) < 0.1 ? 'next' : '',
    shake: loud + 0.7 * hit(t, c.alive, 6) + 0.4 * hit(t, 0.12, 8) + 0.5 * (hit(t, c.scroll1, 10) + hit(t, c.scroll2, 10)),
    burst: t >= c.alive ? t - c.alive : -1,
  };
  return {world, line, touching, back, roast};
};

// ---------- the Mac's screen, drawn on a canvas ----------
const drawScreen = (g: CanvasRenderingContext2D, t: number, d: V2Props, w: WorldState, icon: HTMLImageElement) => {
  const c = d.cues;
  const box = (x: number, y: number, ww: number, h: number, r: number, fill: string | CanvasGradient) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, ww, h, r); g.fill(); };
  const text = (s: string, x: number, y: number, size: number, fill: string, weight = 800, align: CanvasTextAlign = 'left', font = 'HP Inter') => { g.font = `${weight} ${size}px "${font}"`; g.textAlign = align; g.fillStyle = fill; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const sky = g.createLinearGradient(0, 0, SW, SH); sky.addColorStop(0, '#2B1B78'); sky.addColorStop(0.55, '#7A2BC4'); sky.addColorStop(1, '#FF5E8A');
  g.fillStyle = sky; g.fillRect(0, 0, SW, SH);
  const feed = t < c.alive || (t >= c.release + 0.2 && t < c.cta - 0.05);
  const photo = (x: number, y: number, ww: number, h: number, k: number) => {
    g.save(); g.beginPath(); g.roundRect(x, y, ww, h, 26); g.clip();
    const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, ['#FFB45E', '#4FD1FF', '#A98BFF'][k % 3]); s.addColorStop(1, ['#FF4F7B', '#2B6BFF', '#FF7AC2'][k % 3]);
    g.fillStyle = s; g.fillRect(x, y, ww, h);
    g.fillStyle = '#FFF3C4'; g.beginPath(); g.arc(x + ww * 0.7, y + h * 0.36, h * 0.15, 0, 7); g.fill();
    g.fillStyle = 'rgba(40,10,70,.75)'; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + h * 0.72); g.lineTo(x + ww * 0.28, y + h * 0.4); g.lineTo(x + ww * 0.52, y + h * 0.74); g.lineTo(x + ww * 0.72, y + h * 0.56); g.lineTo(x + ww, y + h * 0.84); g.lineTo(x + ww, y + h); g.fill();
    g.restore();
  };
  if (feed) {
    box(310, -20, 660, SH + 40, 0, '#F6F4FB');
    const n = Math.floor(t / 0.78), frac = io((t % 0.78) / 0.5);
    const moving = t > c.scroll1 - 0.5;
    const off = moving ? (n + frac) * 330 : t * 40;
    for (let i = 0; i < 40; i++) {
      const y = 30 + i * 600 - (off % 12000);
      if (y < -620 || y > SH) continue;
      box(340, y, 600, 570, 30, '#fff'); g.fillStyle = ['#FFC933', '#38C8FF', '#FF4F9A'][i % 3]; g.beginPath(); g.arc(394, y + 52, 28, 0, 7); g.fill();
      box(440, y + 32, 190, 16, 8, '#D8D3E6'); box(440, y + 58, 120, 14, 7, '#E8E4F2'); photo(364, y + 100, 552, 370, i); box(364, y + 496, 380, 18, 9, '#D8D3E6'); box(364, y + 526, 250, 16, 8, '#E8E4F2');
    }
  } else if (t < c.waah + 0.75) {
    const two = t >= c.tap + 0.04;
    box(240, 60, 800, 320, 40, 'rgba(255,255,255,.96)');
    const flip = 1 - 0.12 * hit(t, c.tap, 10);
    g.save(); g.translate(400, 220); g.scale(flip, flip); photo(-120, -120, 240, 240, two ? 1 : 0); g.restore();
    text(two ? 'Raat Ki Drive' : 'Chai Break', 560, 136, 60, '#1B0E3D');
    for (let i = 0; i < 24; i++) {
      const h = (0.2 + 0.8 * Math.abs(Math.sin(t * (6 + (i % 5) * 1.3) + i * 1.9))) * (0.12 + 0.88 * w.volume) * 150;
      box(560 + i * 18.5, 338 - h, 12, h, 6, two ? '#2B6BFF' : '#FF4F7B');
    }
  } else if (t < c.jaadu + 0.9) {
    // photos: one gets captured, then deleted, then brought back
    const gone = up(t, c.zA - 0.14, 0.14) * (1 - spring(t, c.undo, 14, 9));
    [0, 1, 2].forEach((i) => {
      const s = i === 1 ? 1 - gone : 1; if (s <= 0.02) return;
      g.save(); g.translate(640 + (i - 1) * 372, 215); g.scale(s, s); photo(-172, -145, 344, 290, i); g.restore();
    });
    const sel = up(t, c.circleB - 0.05, c.shutter - c.circleB);
    if (t > c.circleB - 0.05 && t < c.shutter + 0.05) { g.strokeStyle = '#fff'; g.lineWidth = 8; g.setLineDash([22, 14]); g.strokeRect(450, 52, 380 * sel, 326 * sel); g.setLineDash([]); }
    if (t > c.shutter) {
      const k = up(t, c.shutter + 0.08, 0.35), z = 1 - up(t, c.zA - 0.1, 0.3);
      if (z > 0) { g.save(); g.globalAlpha = z; g.translate(640 + 440 * k, 215 + 390 * k); g.rotate(0.06 * k); const s = 1 - 0.3 * k; g.scale(s, s); box(-190, -160, 380, 320, 30, '#fff'); photo(-172, -145, 344, 290, 1); g.restore(); }
    }
  } else if (t < c.cta) {
    const k = spring(t, c.name - 0.06, 12, 8);
    if (k > 0) {
      g.save(); g.translate(640, 270); g.scale(k, k); g.drawImage(icon, -190, -190, 380, 380); g.restore();
      text('HoldPad', 640, 535, 150 * Math.min(1, k), '#fff', 800, 'center');
      const q = spring(t, c.free, 14, 8); if (q > 0) { g.save(); g.translate(640, 690); g.rotate(-0.04); g.scale(q, q); box(-150, -58, 300, 116, 30, '#FFC933'); text('FREE', 0, 5, 84, '#1B0E3D', 800, 'center'); g.restore(); }
    }
  } else {
    // comment, then the DM
    const k = spring(t, c.typeA - 0.12, 12, 8), n = Math.floor(clamp((t - c.typeA - 0.05) / (c.typeB - c.typeA - 0.05)) * 7 + 1e-3);
    const word = 'holdpad'.slice(0, n), sent = t > c.typeB + 0.06;
    g.save(); g.translate(640, 300); g.scale(k, k);
    box(-460, -80, 920, 160, 80, '#fff'); text(word || 'Comment...', -390, 4, 84, word ? '#1B0E3D' : '#B6AECB', word ? 800 : 600);
    g.fillStyle = sent ? '#FF4F9A' : '#D8D3E6'; g.beginPath(); g.arc(380, 0, 58 * (1 + 0.25 * hit(t, c.typeB + 0.06, 12)), 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 13; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(380, 26); g.lineTo(380, -24); g.moveTo(357, -3); g.lineTo(380, -26); g.lineTo(403, -3); g.stroke();
    g.restore();
    const q = spring(t, c.dm + 0.08, 12, 8);
    if (q > 0) {
      g.save(); g.translate(640, 555 + (1 - q) * 60); g.scale(q, q); box(-460, -120, 920, 240, 60, '#FFC933'); g.drawImage(icon, -430, -98, 196, 196);
      text('HoldPad ka link', -205, -30, 82, '#1B0E3D'); text('DM mein aa gaya', -203, 52, 50, '#7A4B00', 700); g.restore();
    }
  }
  // the app's own on-screen pad
  const ov = t < c.release + 0.3 ? Math.min(up(t, c.alive + 0.05, 0.2), 1 - up(t, c.name - 0.3, 0.15)) : 0;
  if (ov > 0) {
    const W = 560, H = 350, x0 = (SW - W) / 2, y0 = SH - H - 30 + (1 - ov) * 60;
    g.save(); g.globalAlpha = ov; g.translate(x0, y0); g.shadowColor = 'rgba(10,0,40,.5)'; g.shadowBlur = 40; box(0, 0, W, H, 32, '#171A1F'); g.shadowBlur = 0; g.shadowColor = 'transparent';
    const A = '#FFB324';
    for (let i = 0; i < 3; i++) { const on = i === 2 && w.hot === 'next'; box(12 + i * 182, 12, 172, 62, 17, on ? A : 'rgba(255,255,255,.1)'); g.fillStyle = on ? '#171A1F' : '#EBECEE'; g.beginPath(); const x = 98 + i * 182; const tri = (dx: number, s: number) => { g.moveTo(x + dx - 8 * s, 31); g.lineTo(x + dx + 9 * s, 43); g.lineTo(x + dx - 8 * s, 55); g.closePath(); }; if (i === 1) { tri(-8, 1); g.rect(x + 7, 31, 5, 24); g.rect(x + 16, 31, 5, 24); } else { tri(-9, i ? 1 : -1); tri(9, i ? 1 : -1); } g.fill(); }
    ([[20, w.brightness, w.hot === 'brightness'], [W - 20, w.volume, w.hot === 'volume']] as [number, number, boolean][]).forEach(([x, v, on], i) => {
      const ww = on ? 28 : 17, xx = i ? x - ww + (on ? 6 : 0) : x - (on ? 6 : 0);
      g.save(); g.beginPath(); g.roundRect(xx, 94, ww, 206, 14); g.clip(); g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(xx, 94, ww, 206); g.fillStyle = on ? A : 'rgba(255,255,255,.45)'; g.fillRect(xx, 94 + 206 * (1 - v), ww, 206 * v); g.restore();
    });
    if (w.hot === 'volume' || w.hot === 'brightness') { text(`${Math.round((w.hot === 'volume' ? w.volume : w.brightness) * 100)}%`, W / 2, 196, 84, '#fff', 700, 'center'); text(w.hot === 'volume' ? 'Volume' : 'Brightness', W / 2, 258, 28, '#A7ABB2', 500, 'center'); }
    else if (w.stroke) { g.strokeStyle = A; g.lineWidth = 9; g.lineCap = g.lineJoin = 'round'; g.beginPath(); w.stroke.forEach((p, i) => (i ? g.lineTo(p[0] * W, p[1] * H) : g.moveTo(p[0] * W, p[1] * H))); g.stroke(); }
    else text(t < c.waah + 0.75 ? (t < c.tap + 0.04 ? 'Chai Break' : 'Raat Ki Drive') : 'Circle   Z', W / 2, 200, 38, '#EBECEE', 600, 'center');
    g.restore();
  }
  g.fillStyle = `rgba(3,1,12,${0.93 * (1 - w.brightness) * (w.hot === 'brightness' ? 1 : 0.4)})`; g.fillRect(0, 0, SW, SH);
  const fl = hit(t, c.shutter, 9); if (fl > 0.01) { g.fillStyle = `rgba(255,255,255,${fl})`; g.fillRect(0, 0, SW, SH); }
};

// ---------- captions: two or three big words at a time, in the speaker's colour ----------
const PUNCH = /oye|comment|trackpad|scroll|volume|brightness|change|screenshot|undo|holdpad|free|dekh|dm/i;
const Captions: React.FC<{t: number; d: V2Props}> = ({t, d}) => {
  const l = d.lines.find((x, i) => t >= (i ? x.start - 0.02 : 0) && t < (d.lines[i + 1]?.start ?? d.total + 9) - 0.02);
  if (!l || t > d.lines[d.lines.length - 1].end + 0.35) return null;
  const groups: [string, number, number][][] = [[]];
  l.words.forEach((w, i) => {
    const cur = groups[groups.length - 1]; cur.push(w);
    const next = l.words[i + 1];
    if (next && (/[,.!?]$/.test(w[0]) || cur.length >= 3 || (cur.map((x) => x[0]).join(' ') + next[0]).length > 15)) groups.push([]);
  });
  const g = [...groups].reverse().find((x) => t >= x[0][1] - 0.04) ?? groups[0];
  const pad = l.who === 'pad';
  if (g[0][1] >= d.cues.name - 0.01 && t < d.cues.scrollQ - 0.03) return null; // the name is already big on the Mac's screen
  return (
    <div style={{position: 'absolute', left: 50, right: 50, top: 1366, height: 250, display: 'flex', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', gap: '0 26px', fontFamily: 'HP Baloo', fontWeight: 800, lineHeight: 0.98, transform: `rotate(${pad ? -2.2 : 1.8}deg)`}}>
      {g.map((w, i) => {
        const s = w[1] - 0.04, k = l === d.lines[0] && w === l.words[0] ? 1 : t < s ? 0 : spring(t, s, 15, 11), big = PUNCH.test(w[0]);
        return <span key={i} style={{fontSize: big ? 148 : 116, color: big ? (pad ? '#FFD23F' : '#5FE3FF') : pad ? '#fff' : '#D3F7FF', opacity: clamp(k * 3), transform: `scale(${0.6 + 0.4 * k}) translateY(${(1 - k) * 34}px)`, WebkitTextStroke: '18px #14062E', paintOrder: 'stroke fill', textShadow: '0 12px 0 #14062E'}}>{w[0].replace(/[,.]$/, '')}</span>;
      })}
    </div>
  );
};

export const HoldPadV2: React.FC<V2Props> = (d) => {
  const {fps, width, height} = useVideoConfig();
  const t = useCurrentFrame() / fps;
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const world = React.useRef<ReturnType<typeof createWorld> | null>(null);
  const [icon, setIcon] = React.useState<HTMLImageElement | null>(null);
  const [wait] = React.useState(() => delayRender('fonts and icon'));
  React.useEffect(() => {
    const img = new Image(); img.src = staticFile('tech/holdpad-icon.png');
    const fonts = [['HP Inter', 'fonts/inter.woff2'], ['HP Baloo', 'fonts/baloo2-800.woff2']].map(([n, f]) => new FontFace(n, `url(${staticFile(f)})`, {weight: '100 900'}).load().then((x) => (document.fonts as any).add(x)));
    Promise.all([img.decode(), ...fonts]).then(() => setIcon(img), cancelRender);
  }, []);
  const {world: s} = story(t, d);
  React.useLayoutEffect(() => {
    if (!icon || !canvas.current) return;
    world.current ??= createWorld(canvas.current, width, height, [SW, SH]);
    drawScreen(world.current.screen, t, d, s, icon);
    world.current.render(s);
    continueRender(wait);
  });
  const flash = Math.max(0.85 * hit(t, d.cues.alive, 9), 0.55 * hit(t, d.cues.shutter, 11));
  return (
    <AbsoluteFill style={{background: '#14062E'}}>
      <Audio src={staticFile('tech/holdpad-v2.m4a')} />
      <canvas ref={canvas} width={width} height={height} style={{position: 'absolute', width, height}} />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 42%,rgba(0,0,0,0) 55%,rgba(10,2,30,.55) 100%)'}} />
      <AbsoluteFill style={{background: '#FFF4D6', opacity: flash}} />
      <Captions t={t} d={d} />
    </AbsoluteFill>
  );
};
