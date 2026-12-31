// MacTap reel, second version, in the style of the HoldPad reel: the empty palm rest wakes up and roasts its owner.
// Everything is a function of time; the times come from public/tech/mactap-v2.json (tools/mactap_v2_mix.py).
import React from 'react';
import {AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {createWorld, Face, Vec, WorldState} from './palmWorld';

export type MacTapV2Props = {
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
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

// ---------- the story ----------
const away = (t: number, a: number, hold = 0.075) => (t < a ? a - t : Math.max(0, t - a - hold)); // a touch lasts a moment
const story = (t: number, d: MacTapV2Props) => {
  const c = d.cues, L = d.lines;
  const line = L.findIndex((l, n) => t >= (n ? l.start - 0.08 : 0) && t < l.end + 0.1);
  const on = spring(t, c.alive - 0.02, 9, 7);
  const side = io((t - c.right + 0.12) / 0.3) * (1 - io((t - c.cta + 0.25) / 0.3));
  // the taps, in groups: [first tap, ..., when the lights go out]
  const taps = [[c.alive], [c.c1], [c.p1, c.p2], [c.u1], [c.m1, c.m2], [c.s1, c.s2, c.s3]];
  const all = taps.flat();
  const g = [...taps].reverse().find((x) => t >= x[0] - 0.12) ?? [];
  const dots = g.filter((x) => t >= x).length * (t < c.name - 0.3 ? 1 : 0);
  const hot = all.reduce((a, x) => Math.max(a, hit(t, x, 10)), 0);
  const rings = all.filter((x) => t >= x && t < x + 0.55).map((x) => ({side: x >= c.right ? 1 : 0, age: t - x}));

  // the pointing finger: position in trackpad fractions, and height above the metal
  const LX = -0.44, RX = 1.44, TY = 0.56;
  let finger: Vec = [-1.1, 1.7, 2];
  const go = (k: number, x: number, y: number, h = 0) => { if (k > 0) finger = [mix(finger[0], x, k), mix(finger[1], y, k), mix(finger[2], h, k)]; };
  if (t < c.main) { // startled: it jumps back when the metal speaks
    const s = hit(t, c.kaun - 0.06, 2.2);
    go(1 - up(t, c.main - 0.25, 0.25), -0.7 - 0.12 * s, 1.15 + 0.2 * s, 0.7 + 0.75 * s + 0.03 * Math.sin(t * 34) * s);
  }
  const tapH = 0.26 * Math.min(1, ...all.map((x) => Math.pow(clamp(away(t, x) / 0.12), 0.8)));
  go(within(t, c.alive - 0.5, c.right - 0.05, 0.25), LX, TY, tapH);
  if (t >= c.right - 0.05) { finger = [2.1, 1.7, 2]; go(within(t, c.right - 0.02, c.jaadu + 0.3, 0.22), RX, TY, tapH + 0.12 * within(t, c.waah, c.m1 - 0.3, 0.2)); }
  // the lazy hand that only ever rests there
  const drop = (a: number, b: number) => Math.min(up(t, a - 0.14, 0.14), 1 - up(t, b, 0.2));
  const down = Math.max(drop(c.haath1, c.haath1 + 0.42), drop(c.haath2, c.lift));
  const flop = {side: 0, h: 1.5 * (1 - down) + 0.05 * hit(t, c.haath2, 6) * Math.abs(Math.sin((t - c.haath2) * 16)), show: t > c.haath1 - 0.14 && t < c.lift + 0.2};

  // the face
  const m = d.mouth[Math.round(t * 30)] ?? 0;
  const blinkAt = (t * 0.41) % 1;
  const f: Face = {lookX: 0.12 * Math.sin(t * 1.7), lookY: 0.25, open: m, brow: 0.25, smug: 0, happy: 0, blink: blinkAt < 0.045 && t > 1 ? 1 : 0, size: 1.12 + 0.05 * m};
  if (line === 0) { f.brow = 1; f.lookY = 0.1; f.blink = 0; f.open = Math.max(m, t < 0.25 ? 0.9 : 0); }
  else if (line === 1) { f.brow = 0; f.smug = 1; f.lookX = -0.7; }
  else if (line === 2) { f.brow = t < c.haath1 - 1.6 ? 0.5 : -1; f.lookX = 0.45 * Math.sin(t * 3.1); f.lookY = 0.1; if (down > 0.5) { f.blink = 0.4; f.lookX = -0.5; f.lookY = 0.6; } }
  else if (line === 3) { f.brow = -0.7; f.blink = 0.45; f.lookX = 0.8; f.lookY = -0.3; }
  else if (line === 4) { f.smug = 1; f.brow = 0; f.blink = t < c.alive - 0.6 ? 0.3 : 0; f.lookX = -0.6; f.lookY = 0.3; }
  else if (line === 5) f.brow = 0.8;
  else if (line === 6 || line === 8) f.happy = 1;
  else if (line === 7) { f.brow = 0.6; f.smug = t < c.m1 - 0.3 ? 1 : 0; }
  else if (line === 9) { f.happy = t < c.name ? 1 : 0; f.brow = 1; }
  else if (line === 10) { f.brow = 0.2; f.smug = 1; f.lookX = -0.6; f.lookY = -0.4; }
  else if (line === 11) { f.brow = 0.5; f.lookY = -0.5; f.lookX = -0.4; f.happy = t > c.set + 0.9 ? 1 : 0; }
  else if (t >= c.end) { f.happy = 1; f.size *= 1 + 0.03 * Math.sin(t * 13); }
  if (hot > 0.35 && t < c.name) { f.happy = 1; f.size *= 1 - 0.08 * hot; } // squints at each tap
  const dance = within(t, c.music, c.s1 - 0.15, 0.1); f.lookY += 0.9 * dance * Math.sin((t - c.music) * 13); f.size *= 1 + 0.05 * dance * Math.sin((t - c.music) * 13);

  // ---------- camera: hard cuts and quick whips, never still ----------
  type Shot = [number, Vec, Vec, number, number]; // from, position, target, fov, roll
  const P = 1.325;
  const shots: Shot[] = [
    [0, [-P + 0.05, 2.5, 2.75], [-P, 0, 0.74], 34, 0],
    [c.kaun - 0.08, [-0.1, 3.3, 5.6], [-0.75, 0.35, 0.35], 40, 0.03],
    [c.main - 0.05, [-P + 0.45, 2.1, 3.2], [-P + 0.04, 0, 0.68], 36, -0.05],
    [c.khaali, [-0.35, 2.9, 3.9], [-0.95, 0.2, 0.45], 38, 0.03],
    [c.itna - 0.05, [-P - 0.2, 2.2, 3.1], [-P + 0.06, 0, 0.7], 35, -0.03],
    [c.haath1 - 0.3, [-P + 0.55, 2.6, 3.6], [-P + 0.12, 0.05, 0.66], 37, 0],
    [c.haath2 - 0.22, [-P + 0.25, 2.2, 3.0], [-P + 0.05, 0.03, 0.72], 35, 0.05],
    [L[3].start - 0.05, [0.4, 2.9, 5.0], [-0.72, 0.42, 0.25], 40, -0.03],
    [L[4].start + 0.05, [-P + 0.3, 2.0, 3.1], [-P, 0, 0.72], 36, 0.05],
    [c.alive - 0.16, [-0.6, 3.6, 5.3], [-0.7, 0.52, 0.0], 45, 0],
    [c.c1 - 0.12, [-0.35, 3.0, 5.3], [-0.7, 0.57, -0.1], 45, 0.03],
    [c.p1 - 0.1, [-0.95, 3.0, 5.2], [-0.7, 0.57, -0.1], 45, -0.03],
    [c.right - 0.08, [0.4, 3.0, 5.3], [0.7, 0.57, -0.1], 45, 0.03],
    [c.waah, [0.7, 3.3, 5.6], [0.7, 0.58, -0.1], 44, 0],
    [L[7].start - 0.05, [P - 0.25, 2.1, 3.1], [P, 0, 0.72], 36, -0.04],
    [c.m1 - 0.25, [0.95, 3.0, 5.2], [0.7, 0.57, -0.1], 45, -0.02],
    [c.s1 - 0.15, [0.4, 3.0, 5.2], [0.7, 0.57, -0.1], 45, 0.03],
    [L[8].start - 0.05, [0.1, 3.0, 5.5], [0.7, 0.55, 0.0], 44, -0.03],
    [L[9].start - 0.03, [P - 0.3, 2.2, 3.2], [P, 0.05, 0.7], 36, 0.04],
    [c.name - 0.1, [0.55, 2.7, 5.5], [0.64, 0.64, -0.3], 45, 0],
    [L[10].start - 0.03, [0.15, 2.8, 5.2], [0.72, 0.52, 0.1], 43, -0.03],
    [L[11].start - 0.05, [0.85, 2.8, 5.4], [0.68, 0.6, -0.2], 45, 0.02],
    [c.cta - 0.12, [-P, 2.15, 2.95], [-P, 0, 0.74], 35, 0],
    [c.typeA - 0.08, [-0.55, 2.8, 5.5], [-0.68, 0.58, -0.1], 45, 0],
  ];
  let i = 0; while (i < shots.length - 1 && t >= shots[i + 1][0]) i++;
  const [from, pos, at, fov, roll] = shots[i], prev = shots[Math.max(0, i - 1)];
  const k = i ? out3((t - from) / 0.3) : 1, age = t - from;
  const v = (a: Vec, b: Vec) => a.map((x, j) => mix(x, b[j], k)) as Vec;
  const p = v(prev[1], pos), a = v(prev[2], at);
  const push = 1 - 0.035 * Math.min(age, 2) - 0.05 * hit(t, c.shutter, 10) + (i === 0 ? 0.16 * (1 - spring(t, -0.12, 10, 6)) : 0);
  const sh = 0.05 * hit(t, c.alive, 5) + 0.02 * hit(t, 0.12, 6) + 0.025 * (hit(t, c.haath1, 9) + hit(t, c.haath2, 9)) + 0.02 * hit(t, c.name, 7) + 0.008 * hot;
  const cam = {
    pos: [a[0] + (p[0] - a[0]) * push + 0.02 * Math.sin(t * 1.3) + sh * Math.sin(t * 77), a[1] + (p[1] - a[1]) * push + 0.015 * Math.sin(t * 1.9) + sh * Math.sin(t * 91), a[2] + (p[2] - a[2]) * push] as Vec,
    at: a, fov: mix(prev[3], fov, k), roll: mix(prev[4], roll, k),
  };
  const world: WorldState = {
    t, on, side, face: f, dots, hot, cam, finger, fingerTilt: finger[2], flop, rings,
    shake: 0.7 * hit(t, c.alive, 6) + 0.4 * hit(t, 0.12, 8) + 0.5 * (hit(t, c.haath1, 10) + hit(t, c.haath2, 10)) + 0.3 * dance * Math.abs(Math.sin((t - c.music) * 6.6)),
    burst: t >= c.alive ? t - c.alive : -1,
  };
  return {world, line, dots, side};
};

// ---------- the Mac's screen, drawn on a canvas ----------
const drawScreen = (g: CanvasRenderingContext2D, t: number, d: MacTapV2Props, w: WorldState) => {
  const c = d.cues;
  const box = (x: number, y: number, ww: number, h: number, r: number, fill: string | CanvasGradient) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, ww, h, r); g.fill(); };
  const text = (s: string, x: number, y: number, size: number, fill: string, weight = 800, align: CanvasTextAlign = 'left', font = 'HP Inter') => { g.font = `${weight} ${size}px "${font}"`; g.textAlign = align; g.fillStyle = fill; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const sky = g.createLinearGradient(0, 0, SW, SH); sky.addColorStop(0, '#2B1B78'); sky.addColorStop(0.55, '#7A2BC4'); sky.addColorStop(1, '#FF5E8A');
  g.fillStyle = sky; g.fillRect(0, 0, SW, SH);
  const photo = (x: number, y: number, ww: number, h: number, k: number) => {
    g.save(); g.beginPath(); g.roundRect(x, y, ww, h, 26); g.clip();
    const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, ['#FFB45E', '#4FD1FF', '#A98BFF'][k % 3]); s.addColorStop(1, ['#FF4F7B', '#2B6BFF', '#FF7AC2'][k % 3]);
    g.fillStyle = s; g.fillRect(x, y, ww, h);
    g.fillStyle = '#FFF3C4'; g.beginPath(); g.arc(x + ww * 0.7, y + h * 0.36, h * 0.15, 0, 7); g.fill();
    g.fillStyle = 'rgba(40,10,70,.75)'; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + h * 0.72); g.lineTo(x + ww * 0.28, y + h * 0.4); g.lineTo(x + ww * 0.52, y + h * 0.74); g.lineTo(x + ww * 0.72, y + h * 0.56); g.lineTo(x + ww, y + h * 0.84); g.lineTo(x + ww, y + h); g.fill();
    g.restore();
  };
  // the camera looks at the side that is being tapped, so the picture follows it
  const ox = w.side > 0.5 ? 640 + 150 : 640 - 150;
  g.save(); g.translate(ox - 640, 0);
  if (t < c.alive) {
    box(310, -20, 660, SH + 40, 0, '#F6F4FB');
    for (let i = 0; i < 6; i++) {
      const y = 30 + i * 600 - t * 40; if (y < -620 || y > SH) continue;
      box(340, y, 600, 570, 30, '#fff'); g.fillStyle = ['#FFC933', '#38C8FF', '#FF4F9A'][i % 3]; g.beginPath(); g.arc(394, y + 52, 28, 0, 7); g.fill();
      box(440, y + 32, 190, 16, 8, '#D8D3E6'); box(440, y + 58, 120, 14, 7, '#E8E4F2'); photo(364, y + 100, 552, 370, i); box(364, y + 496, 380, 18, 9, '#D8D3E6'); box(364, y + 526, 250, 16, 8, '#E8E4F2');
    }
  } else if (t < c.waah + 0.75) {
    // one photo: copied, pasted next to itself, and undone
    const second = spring(t, c.paste - 0.02, 14, 9) * (1 - up(t, c.undo - 0.02, 0.16)), shift = 215 * io((t - c.p1) / 0.3) * (1 - io((t - c.undo) / 0.35));
    const sel = up(t, c.alive + 0.15, 0.25) * (1 - up(t, c.p2, 0.2)), jump = 1 + 0.12 * hit(t, c.copy, 9);
    const card = (x: number, k: number, on: number) => { if (k <= 0.02) return; g.save(); g.translate(x, 245); g.scale(k, k); box(-205, -180, 410, 360, 34, '#fff'); photo(-187, -162, 374, 324, 1); if (on > 0) { g.strokeStyle = `rgba(255,201,51,${on})`; g.lineWidth = 16; g.beginPath(); g.roundRect(-205, -180, 410, 360, 34); g.stroke(); } g.restore(); };
    card(640 - shift, jump, sel); card(640 + 215, second, hit(t, c.paste, 3));
    const cp = hit(t, c.copy, 3.2); if (cp > 0.03 && t < c.paste) { g.save(); g.globalAlpha = Math.min(1, cp * 1.6); g.translate(26 * (1 - cp) * 3, -50 * (1 - cp)); g.globalAlpha *= 0.75; g.translate(640, 245); g.scale(0.9, 0.9); photo(-187, -162, 374, 324, 1); g.restore(); }
  } else if (t < c.jaadu + 0.9) {
    // the song starts, then a screenshot of it
    const playing = t >= c.music, k = spring(t, c.waah + 0.75, 12, 8);
    const player = () => {
      box(-440, -165, 880, 330, 44, 'rgba(255,255,255,.97)'); photo(-412, -137, 274, 274, 0); text('Chai Break', -104, -82, 76, '#1B0E3D');
      for (let i = 0; i < 25; i++) { const h = playing ? (0.2 + 0.8 * Math.abs(Math.sin(t * (6 + (i % 5) * 1.3) + i * 1.9))) * 128 : 10; box(-104 + i * 20, 118 - h, 13, h, 6, '#FF4F7B'); }
    };
    g.save(); g.translate(640, 245); g.scale(k, k); player(); g.restore();
    const sel = up(t, c.s2, c.shutter - c.s2);
    if (t > c.s2 && t < c.shutter + 0.05) { g.strokeStyle = '#FFC933'; g.lineWidth = 9; g.setLineDash([24, 14]); g.strokeRect(170, 50, 940 * sel, 390 * sel); g.setLineDash([]); }
    if (t > c.shutter) { const q = up(t, c.shutter + 0.1, 0.35), s = mix(1, 0.42, q); g.save(); g.translate(640 + 250 * q, 245 + 200 * q); g.rotate(0.07 * q); g.scale(s, s); box(-470, -195, 940, 390, 40, '#FFC933'); player(); g.restore(); }
  } else if (t < c.m2chip) {
    const k = spring(t, c.name - 0.06, 12, 8);
    if (k > 0) {
      g.save(); g.translate(640, 235); g.scale(k, k); // a knock on a laptop, drawn for this reel: it is not the app's own icon
      g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = 22; g.beginPath(); g.roundRect(-150, -120, 300, 190, 24); g.stroke(); g.beginPath(); g.moveTo(-205, 116); g.lineTo(205, 116); g.stroke();
      const b = 0.5 + 0.5 * Math.sin(t * 9); g.fillStyle = '#FFC933'; g.beginPath(); g.arc(0, -25, 26, 0, 7); g.fill(); g.strokeStyle = '#FFC933'; g.lineWidth = 12; g.beginPath(); g.arc(0, -25, 44 + 12 * b, 0, 7); g.stroke(); g.restore();
      text('MacTap', 640, 490, 180 * Math.min(1, k), '#fff', 800, 'center');
      const q = spring(t, c.free, 14, 8); if (q > 0) { g.save(); g.translate(640, 670); g.rotate(-0.04); g.scale(q, q); box(-165, -62, 330, 124, 32, '#FFC933'); text('FREE', 0, 5, 92, '#1B0E3D', 800, 'center'); g.restore(); }
    }
  } else if (t < c.set - 0.06) {
    ([['M2 ya usse naya', true], ['M1 Pro / Max', true], ['M1 Air', false]] as [string, boolean][]).forEach(([s, ok], i) => {
      const k = spring(t, c.m2chip + i * 0.22, 13, 9); if (k <= 0) return;
      g.save(); g.translate(640, 165 + i * 225); g.scale(k, k); box(-440, -92, 880, 184, 48, ok ? '#fff' : 'rgba(255,255,255,.55)'); text(s, -395, 5, 80, '#1B0E3D');
      g.fillStyle = ok ? '#1DB954' : '#E5385D'; g.beginPath(); g.arc(352, 0, 56, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 15; g.lineCap = g.lineJoin = 'round'; g.beginPath();
      if (ok) { g.moveTo(328, 2); g.lineTo(346, 22); g.lineTo(378, -20); } else { g.moveTo(332, -20); g.lineTo(372, 20); g.moveTo(372, -20); g.lineTo(332, 20); } g.stroke(); g.restore();
    });
  } else if (t < c.cta - 0.05) {
    const names = ['Copy', 'Paste', 'Undo', 'Play', 'Mute', 'Lock', 'Save', 'Screenshot'], tick = (t - c.set) / 0.32;
    [0, 1, 2].forEach((j) => {
      const q = Math.max(0, tick - j * 0.33), n = Math.floor(q), y = 165 + j * 225, k = spring(t, c.set - 0.06 + j * 0.06, 13, 9);
      g.save(); g.translate(640, y); g.scale(k, k); box(-440, -92, 880, 184, 48, '#fff'); for (let i = 0; i <= j; i++) { g.fillStyle = '#6A2BFF'; g.beginPath(); g.arc(-372 + i * 62, 0, 24, 0, 7); g.fill(); }
      g.beginPath(); g.rect(-170, -92, 600, 184); g.clip(); text(names[(n * 3 + j * 2) % names.length], -160, 5 + 110 * (1 - out3((q - n) * 3)), 98, ['#E0338A', '#1277FF', '#E07A00'][j]); g.restore();
    });
  } else {
    // comment, then the DM
    const k = spring(t, c.typeA - 0.12, 12, 8), n = Math.floor(clamp((t - c.typeA - 0.05) / (c.typeB - c.typeA - 0.05)) * 6 + 1e-3);
    const word = 'mactap'.slice(0, n), sent = t > c.typeB + 0.06;
    g.save(); g.translate(640, 210); g.scale(k, k);
    box(-440, -80, 880, 160, 80, '#fff'); text(word || 'Comment...', -370, 4, 90, word ? '#1B0E3D' : '#B6AECB', word ? 800 : 600);
    g.fillStyle = sent ? '#FF4F9A' : '#D8D3E6'; g.beginPath(); g.arc(360, 0, 58 * (1 + 0.25 * hit(t, c.typeB + 0.06, 12)), 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 13; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(360, 26); g.lineTo(360, -24); g.moveTo(337, -3); g.lineTo(360, -26); g.lineTo(383, -3); g.stroke();
    g.restore();
    const q = spring(t, c.dm + 0.08, 12, 8);
    if (q > 0) { g.save(); g.translate(640, 460 + (1 - q) * 60); g.scale(q, q); box(-440, -115, 880, 230, 60, '#FFC933'); text('MacTap ka link', -385, -30, 92, '#1B0E3D'); text('DM mein aa gaya', -383, 54, 58, '#7A4B00', 700); g.restore(); }
  }
  // what the taps did, as a pill under the picture
  const acts: [number, number, number, string][] = [[c.c1, c.copy, 1, 'Copy'], [c.p1, c.paste, 2, 'Paste'], [c.u1, c.undo, 1, 'Undo'], [c.m1, c.music, 2, 'Gaana'], [c.s1, c.shutter - 0.12, 3, 'Screenshot']];
  const act = [...acts].reverse().find((x) => t >= x[0] - 0.12);
  const ov = act ? Math.min(up(t, c.c1 - 0.12, 0.2), 1 - up(t, c.name - 0.35, 0.15)) * (t > c.waah + 0.6 && t < c.m1 - 0.12 ? 0 : 1) : 0;
  if (act && ov > 0) {
    const [a, b, n, label] = act, k = spring(t, b - 0.02, 14, 9);
    g.save(); g.globalAlpha = ov; g.translate(640, 640 + (1 - ov) * 60); g.shadowColor = 'rgba(10,0,40,.5)'; g.shadowBlur = 40; box(-440, -105, 880, 210, 56, '#171A1F'); g.shadowBlur = 0; g.shadowColor = 'transparent';
    for (let i = 0; i < n; i++) { const lit = i < w.dots && t >= a; g.fillStyle = lit ? '#FFB324' : 'rgba(255,255,255,.18)'; g.beginPath(); g.arc(-366 + i * 78, 0, lit ? 32 : 26, 0, 7); g.fill(); }
    if (k > 0) { g.save(); g.translate(-366 + n * 78 + 10, 6); g.scale(k, k); text(label, 0, 0, label.length > 6 ? 92 : 124, '#fff'); g.restore(); }
    g.restore();
  }
  g.restore();
  const fl = hit(t, c.shutter, 9); if (fl > 0.01) { g.fillStyle = `rgba(255,255,255,${fl})`; g.fillRect(0, 0, SW, SH); }
};

// ---------- captions: two or three big words at a time, in the speaker's colour ----------
const PUNCH = /oye|comment|copy|paste|undo|gaana|screenshot|mactap|free|dekh|haath|chalega|dm/i;
const Captions: React.FC<{t: number; d: MacTapV2Props}> = ({t, d}) => {
  const l = d.lines.find((x, i) => t >= (i ? x.start - 0.02 : 0) && t < (d.lines[i + 1]?.start ?? d.total + 9) - 0.02);
  if (!l || t > d.lines[d.lines.length - 1].end + 0.35) return null;
  const groups: [string, number, number][][] = [[]];
  l.words.forEach((w, i) => {
    const cur = groups[groups.length - 1]; cur.push(w);
    const next = l.words[i + 1];
    if (next && (/[,.!?]$/.test(w[0]) || cur.length >= 3 || (cur.map((x) => x[0]).join(' ') + next[0]).length > 15)) groups.push([]);
  });
  const g = [...groups].reverse().find((x) => t >= x[0][1] - 0.04) ?? groups[0];
  const pad = l.who === 'palm';
  if (g[0][1] >= d.cues.name - 0.01 && t < d.cues.ask - 0.03) return null; // the name is already big on the Mac's screen
  return (
    <div style={{position: 'absolute', left: 50, right: 50, top: 1366, height: 250, display: 'flex', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', gap: '0 26px', fontFamily: 'HP Baloo', fontWeight: 800, lineHeight: 0.98, transform: `rotate(${pad ? -2.2 : 1.8}deg)`}}>
      {g.map((w, i) => {
        const s = w[1] - 0.04, k = l === d.lines[0] && w === l.words[0] ? 1 : t < s ? 0 : spring(t, s, 15, 11), big = PUNCH.test(w[0]);
        return <span key={i} style={{fontSize: big ? 148 : 116, color: big ? (pad ? '#FFD23F' : '#5FE3FF') : pad ? '#fff' : '#D3F7FF', opacity: clamp(k * 3), transform: `scale(${0.6 + 0.4 * k}) translateY(${(1 - k) * 34}px)`, WebkitTextStroke: '18px #14062E', paintOrder: 'stroke fill', textShadow: '0 12px 0 #14062E'}}>{w[0].replace(/[,.]$/, '')}</span>;
      })}
    </div>
  );
};

export const MacTapV2: React.FC<MacTapV2Props> = (d) => {
  const {fps, width, height} = useVideoConfig();
  const t = useCurrentFrame() / fps;
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const world = React.useRef<ReturnType<typeof createWorld> | null>(null);
  const [ready, setReady] = React.useState(false);
  const [wait] = React.useState(() => delayRender('fonts'));
  React.useEffect(() => {
    const fonts = [['HP Inter', 'fonts/inter.woff2'], ['HP Baloo', 'fonts/baloo2-800.woff2']].map(([n, f]) => new FontFace(n, `url(${staticFile(f)})`, {weight: '100 900'}).load().then((x) => (document.fonts as any).add(x)));
    Promise.all(fonts).then(() => setReady(true), cancelRender);
  }, []);
  const {world: s} = story(t, d);
  React.useLayoutEffect(() => {
    if (!ready || !canvas.current) return;
    world.current ??= createWorld(canvas.current, width, height, [SW, SH]);
    drawScreen(world.current.screen, t, d, s);
    world.current.render(s);
    continueRender(wait);
  });
  const flash = Math.max(0.85 * hit(t, d.cues.alive, 9), 0.55 * hit(t, d.cues.shutter, 11));
  return (
    <AbsoluteFill style={{background: '#14062E'}}>
      <Audio src={staticFile('tech/mactap-v2.m4a')} />
      <canvas ref={canvas} width={width} height={height} style={{position: 'absolute', width, height}} />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 42%,rgba(0,0,0,0) 55%,rgba(10,2,30,.55) 100%)'}} />
      <AbsoluteFill style={{background: '#FFF4D6', opacity: flash}} />
      <Captions t={t} d={d} />
    </AbsoluteFill>
  );
};
