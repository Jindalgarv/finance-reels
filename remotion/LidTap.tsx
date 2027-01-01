// LidTap reel, in the style of the HoldPad reel: the MacBook's screen wakes up and roasts the owner who only stares at it.
// Everything is a function of time; the times come from public/tech/lidtap.json (tools/lidtap_mix.py).
import React from 'react';
import {AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {createWorld, drawFace, Face, onScreen, Vec, WorldState} from './lidWorld';

export type LidTapProps = {
  total: number;
  cues: Record<string, number>;
  mouth: number[]; mouth2: number[];
  lines: {who: string; start: number; end: number; words: [string, number, number][]}[];
};
const SW = 1600, SH = 1000;
const INK = '#2A1200', DARK = '#1B0E3D';

// ---------- motion ----------
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const out3 = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const io = (x: number) => { const c = clamp(x); return c * c * (3 - 2 * c); };
const up = (t: number, a: number, d: number) => out3((t - a) / d);
const within = (t: number, a: number, b: number, f = 0.12) => Math.min(up(t, a, f), 1 - up(t, b, f));
const spring = (t: number, a: number, f = 13, d = 8) => (t <= a ? 0 : 1 - Math.exp(-d * (t - a)) * Math.cos(f * (t - a)));
const hit = (t: number, a: number, d = 9) => (t < a ? 0 : Math.exp(-d * (t - a)));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

// the corner zones, where a finger lands
const TL = [0.085, 0.13], TR = [0.915, 0.13], BL = [0.085, 0.87], BR = [0.915, 0.87];
type Tap = {at: number; p: number[]};

// ---------- the story ----------
const story = (t: number, d: LidTapProps) => {
  const c = d.cues, L = d.lines;
  const line = L.findIndex((l, n) => t >= (n ? l.start - 0.08 : 0) && t < l.end + 0.1);
  const on = spring(t, c.alive - 0.02, 9, 7);
  const taps: Tap[] = [{at: c.alive, p: TR}, {at: c.right, p: TR}, {at: c.left, p: TL}, {at: c.play, p: BL}, {at: c.guard, p: BR}, {at: c.back, p: BR},
    {at: c.cal, p: TL}, {at: c.cal + 0.32, p: TR}, {at: c.cal + 0.64, p: BL}, {at: c.cal + 0.96, p: BR}];
  const hot = taps.reduce((a, x) => Math.max(a, hit(t, x.at, 10)), 0);
  const last = [...taps].reverse().find((x) => t >= x.at);

  // the finger flies in for each tap and leaves after it
  let finger: WorldState['finger'] = {u: 1, v: 1, h: 3, show: false};
  const groups = [[0], [1], [2], [3], [4], [5], [6], [7], [8], [9]].map((g) => g.map((i) => taps[i]));
  for (const [x] of groups) {
    const inn = 0.34, hold = 0.07, outt = 0.34;
    if (t < x.at - inn || t > x.at + hold + outt) continue;
    const q = t < x.at ? (x.at - t) / inn : t < x.at + hold ? 0 : (t - x.at - hold) / outt;
    const near = finger.show && finger.h < 1.6 * Math.pow(q, 1.5);
    if (!near) finger = {u: x.p[0] + (x.p[0] < 0.5 ? -0.16 : 0.16) * q * q, v: x.p[1] + 0.22 * q * q, h: 1.6 * Math.pow(q, 1.5), show: true};
  }

  // ---------- faces ----------
  const m = d.mouth[Math.round(t * 30)] ?? 0, m2 = d.mouth2[Math.round(t * 30)] ?? 0;
  const f: Face = {lookX: 0.14 * Math.sin(t * 1.7), lookY: 0.12, open: m, brow: 0.25, smug: 0, happy: 0, blink: (t * 0.41) % 1 < 0.045 && t > 1 ? 1 : 0, size: 1 + 0.05 * m};
  if (line === 0) { f.brow = 1; f.blink = 0; f.lookX = 0.1; f.open = Math.max(m, t < 0.25 ? 0.9 : 0); }
  else if (line === 2) { f.brow = t < c.stare1 - 2.2 ? 0.5 : -1; f.lookX = 0.4 * Math.sin(t * 3.1); }
  else if (line === 4) { f.smug = 1; f.brow = 0; f.blink = t < c.kone ? 0.35 : 0; if (t > c.kone) { f.lookX = 1; f.lookY = -0.9; } }
  else if (line === 5) { f.brow = 0.8; const n = [c.right, c.left, c.play].map((a) => t > a - 0.45 && t < a + 0.3); if (n[0]) { f.lookX = 1; f.lookY = -0.7; } if (n[1]) { f.lookX = -1; f.lookY = -0.7; } if (n[2]) { f.lookX = -1; f.lookY = 0.8; } }
  else if (line === 6) f.happy = 1;
  else if (line === 7) { f.brow = 0.6; f.smug = t < c.meet - 0.1 ? 1 : 0; if (t > c.meet && t < c.guard) { f.brow = 1; f.lookX = 0.95 * Math.sign(Math.sin((t - c.meet) * 9)); } }
  else if (line === 9) { f.brow = 1; f.happy = t > c.free ? 1 : 0; f.smug = t < c.sensor ? 1 : 0; }
  else if (line === 11) { f.brow = 0.5; f.lookY = t < c.cal - 0.2 ? 0.9 : 0; }
  else if (t >= c.end) { f.happy = 1; f.size *= 1 + 0.03 * Math.sin(t * 13); }
  if (hot > 0.35) { f.happy = 1; f.size *= 1 - 0.07 * hot; }
  const dance = within(t, c.music, c.meet - 0.25, 0.12);
  if (dance > 0.5 && line !== 7) f.happy = 1;
  // the owner: bored, then amazed
  const o: Face = {lookX: 0.1 * Math.sin(t * 1.1), lookY: 0.15, open: m2, brow: 0.1, smug: 0, happy: 0, blink: 0.45, size: 1};
  if (line === 1) { o.brow = 1; o.blink = 0; o.size = 1.1; o.lookX = 0.8 * Math.sin(t * 14); o.open = Math.max(0.35, m2); }
  else if (line === 2) { o.blink = 0.6 + 0.06 * Math.sin(t * 2); o.brow = -0.15; o.lookX = 0; o.lookY = 0.25; o.open = 0.16; }
  else if (line === 3) { o.brow = -0.5; o.smug = 1; o.blink = 0.35; }
  else if (line === 6 || line === 8) { o.brow = 1; o.blink = 0; o.size = 1.06; o.happy = line === 8 && t > L[8].end - 0.5 ? 1 : 0; }
  else if (line === 10) { o.brow = 0.6; o.blink = 0; o.smug = 1; }
  const ownerOn = [1, 3, 6, 8, 10].some((n) => t >= L[n].start - 0.06 && t < L[n + 1].start - 0.05) || (t >= c.stare1 - 0.04 && t < c.stare1 + 0.62);

  // ---------- camera: hard cuts and quick whips, never still ----------
  // a shot of the glass: centre (u, v), visible width, turn, height, roll
  type Shot = {from: number; pos: Vec; at: Vec; fov: number; roll: number; owner?: boolean};
  const look = (from: number, u: number, v: number, w: number, yaw = 0, el = 0.3, roll = 0, fov = 36): Shot => {
    const at = onScreen(u, v), r = w / 2 / (Math.tan((fov * Math.PI) / 360) * 0.5625);
    return {from, at, fov, roll, pos: [at[0] + r * Math.sin(yaw) * Math.cos(el), at[1] + r * Math.sin(el), at[2] + r * Math.cos(yaw) * Math.cos(el)]};
  };
  const guy = (from: number, yaw: number, near: number, roll = 0): Shot => ({from, pos: [yaw, 2.75, 3.2 - near], at: [0, 2.12, 3.2], fov: 36, roll, owner: true});
  const shots: Shot[] = [
    look(0, 0.5, 0.5, 2.5, 0, 0.3),
    guy(L[1].start - 0.06, 0.5, 7.4, 0.04),
    look(L[2].start - 0.05, 0.5, 0.52, 2.2, 0.22, 0.28, -0.05),
    look(c.itna - 0.05, 0.5, 0.62, 3.9, -0.3, 0.34, 0.03),
    guy(c.stare1 - 0.04, -0.4, 6.6, -0.03),
    look(c.stare1 + 0.62, 0.5, 0.5, 2.0, -0.2, 0.28, 0.05),
    guy(L[3].start - 0.05, 0.9, 7.2, 0.03),
    look(L[4].start - 0.05, 0.5, 0.5, 2.3, -0.24, 0.28, 0.05),
    look(c.kone - 0.1, 0.62, 0.42, 3.5, 0.2, 0.32, -0.02),
    look(c.right - 0.3, 0.55, 0.62, 3.95, 0.16, 0.34, 0.02),
    look(c.left - 0.3, 0.45, 0.62, 3.95, -0.16, 0.34, -0.02),
    look(c.play - 0.32, 0.48, 0.66, 3.9, -0.1, 0.34, 0.02),
    guy(L[6].start - 0.06, -0.7, 7.0, 0.04),
    look(L[7].start - 0.05, 0.5, 0.5, 2.3, 0.22, 0.28, -0.04),
    look(c.meet - 0.1, 0.5, 0.6, 3.85, 0, 0.32, 0),
    look(c.guard - 0.28, 0.53, 0.63, 3.9, 0.17, 0.34, 0.02),
    look(c.gayab - 0.06, 0.5, 0.52, 2.7, 0, 0.3, 0),
    guy(L[8].start - 0.06, 0.6, 6.8, -0.03),
    look(L[9].start - 0.05, 0.5, 0.6, 3.85, -0.2, 0.32, 0.03),
    look(c.name - 0.08, 0.5, 0.58, 3.8, 0, 0.32, 0),
    guy(L[10].start - 0.05, -0.6, 7.0, 0.03),
    look(L[11].start - 0.05, 0.5, 0.58, 3.8, 0.12, 0.32, -0.02),
    look(c.cal - 0.35, 0.5, 0.62, 4.0, 0, 0.34, 0),
    look(c.cta - 0.1, 0.5, 0.45, 2.7, -0.1, 0.3, 0.02),
    look(c.typeA - 0.1, 0.5, 0.58, 3.8, 0, 0.32, 0),
  ];
  let i = 0; while (i < shots.length - 1 && t >= shots[i + 1].from) i++;
  const s = shots[i], prev = shots[Math.max(0, i - 1)];
  const cut = i === 0 || !!s.owner || !!prev.owner; // never fly through the lid
  const k = cut ? 1 : out3((t - s.from) / 0.3), age = t - s.from;
  const v = (a: Vec, b: Vec) => a.map((x, j) => mix(x, b[j], k)) as Vec;
  const p = v(prev.pos, s.pos), a = v(prev.at, s.at);
  const push = 1 - 0.035 * Math.min(age, 2) + (cut && i ? 0.07 * (1 - out3(age / 0.25)) : 0) + (i === 0 ? 0.16 * (1 - spring(t, -0.12, 10, 6)) : 0);
  const sh = 0.05 * hit(t, c.alive, 5) + 0.02 * hit(t, 0.12, 6) + 0.02 * hit(t, c.name, 7) + 0.008 * hot + 0.02 * (hit(t, c.meet, 8) + hit(t, c.meet + 0.16, 8));
  const cam = {
    pos: [a[0] + (p[0] - a[0]) * push + 0.02 * Math.sin(t * 1.3) + sh * Math.sin(t * 77), a[1] + (p[1] - a[1]) * push + 0.015 * Math.sin(t * 1.9) + sh * Math.sin(t * 91), a[2] + (p[2] - a[2]) * push] as Vec,
    at: a, fov: mix(prev.fov, s.fov, k), roll: mix(cut ? s.roll : prev.roll, s.roll, k),
  };
  const hidden = within(t, c.guard, c.back, 0.1);
  const desk = io((t - c.right) / 0.34) - io((t - c.left) / 0.34);
  const world: WorldState = {
    t, on, cam, finger: s.owner ? {...finger, show: false} : finger,
    glow: t < c.alive ? '#8C7CFF' : desk > 0.5 ? '#38C8FF' : '#FFC933', dim: 1 - 0.8 * hidden,
    ring: last && t < last.at + 0.6 ? {u: last.p[0], v: last.p[1], age: t - last.at} : null,
    kick: {amt: hot, side: last && last.p[0] < 0.5 ? -1 : 1},
    shake: 0.5 * hit(t, c.alive, 6) + 0.4 * hit(t, 0.12, 8) + 0.25 * dance * Math.abs(Math.sin((t - c.music) * 6.6)),
    burst: t >= c.alive ? t - c.alive : -1,
    owner: {show: !!s.owner || ownerOn, face: o, nod: line === 1 ? hit(t, L[1].start, 3) * Math.sin(t * 30) : 0.3 * Math.sin(t * 2)},
  };
  if (!s.owner) world.owner.show = false;
  return {world, line, face: f, desk, dance, hidden, hot, last};
};

// ---------- the character, drawn on the Mac's screen ----------
const drawScreen = (g: CanvasRenderingContext2D, t: number, d: LidTapProps, s: ReturnType<typeof story>) => {
  const c = d.cues, {face: f, world: w, desk, dance} = s;
  const box = (x: number, y: number, ww: number, h: number, r: number, fill: string | CanvasGradient) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, ww, h, r); g.fill(); };
  const text = (str: string, x: number, y: number, size: number, fill: string, weight = 800, align: CanvasTextAlign = 'left') => { g.font = `${weight} ${size}px "HP Inter"`; g.textAlign = align; g.fillStyle = fill; g.textBaseline = 'middle'; g.fillText(str, x, y); };
  const at = (x: number, y: number, k: number, draw: () => void, rot = 0) => { if (k <= 0.01) return; g.save(); g.translate(x, y); g.rotate(rot); g.scale(k, k); draw(); g.restore(); };
  const tick = (x: number, y: number, r: number, ok: boolean) => { g.fillStyle = ok ? '#1DB954' : '#E5385D'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = r * 0.27; g.lineCap = g.lineJoin = 'round'; g.beginPath(); const q = r / 56; if (ok) { g.moveTo(x - 24 * q, y + 2 * q); g.lineTo(x - 6 * q, y + 22 * q); g.lineTo(x + 26 * q, y - 20 * q); } else { g.moveTo(x - 20 * q, y - 20 * q); g.lineTo(x + 20 * q, y + 20 * q); g.moveTo(x + 20 * q, y - 20 * q); g.lineTo(x - 20 * q, y + 20 * q); } g.stroke(); };

  // asleep: a dark screen with a face
  const dark = g.createRadialGradient(SW / 2, SH / 2, 100, SW / 2, SH / 2, 1000); dark.addColorStop(0, '#34344A'); dark.addColorStop(1, '#14131F');
  g.fillStyle = dark; g.fillRect(0, 0, SW, SH);
  if (w.on > 0) {
    // colour floods out of the corner that was tapped
    g.save(); g.beginPath(); g.arc(TR[0] * SW, TR[1] * SH, w.on * 1900, 0, 7); g.clip();
    for (const n of [0, 1]) { // two desktops, side by side
      const x = (n - desk) * SW; if (x <= -SW || x >= SW) continue;
      g.save(); g.translate(x, 0); g.beginPath(); g.rect(0, 0, SW, SH); g.clip();
      const sky = g.createLinearGradient(0, 0, SW, SH);
      (n ? ['#7BE3FF', '#35B2FF', '#4B5DFF'] : ['#FFD84A', '#FFB01F', '#FF7A2B']).forEach((q, i) => sky.addColorStop(i / 2, q));
      g.fillStyle = sky; g.fillRect(0, 0, SW, SH);
      g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.moveTo(0, SH); g.lineTo(0, n ? 760 : 840); g.quadraticCurveTo(420, n ? 560 : 950, 860, 800); g.quadraticCurveTo(1240, n ? 980 : 640, SW, n ? 700 : 820); g.lineTo(SW, SH); g.fill();
      g.restore();
    }
    g.restore();
  }
  const zones = Math.min(up(t, c.alive + 0.05, 0.3), 1 - up(t, c.meet - 0.25, 0.2));
  const label = (p: number[], k: number, lit: number, kind: number) => at(p[0] * SW, p[1] * SH, k * (1 + 0.2 * lit), () => {
    g.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * lit})`; g.beginPath(); g.arc(0, 0, 74, 0, 7); g.fill();
    g.strokeStyle = g.fillStyle = lit > 0.4 ? '#6A2BFF' : INK; g.lineWidth = 15; g.lineCap = g.lineJoin = 'round'; g.beginPath();
    if (kind === 0) { g.moveTo(34, 0); g.lineTo(-32, 0); g.moveTo(-8, -26); g.lineTo(-34, 0); g.lineTo(-8, 26); g.stroke(); }
    if (kind === 1) { g.moveTo(-34, 0); g.lineTo(32, 0); g.moveTo(8, -26); g.lineTo(34, 0); g.lineTo(8, 26); g.stroke(); }
    if (kind === 2) { g.moveTo(-36, -28); g.lineTo(2, 0); g.lineTo(-36, 28); g.closePath(); g.fill(); g.fillRect(12, -29, 9, 58); g.fillRect(31, -29, 9, 58); }
    if (kind === 3) { g.roundRect(-28, -4, 56, 40, 8); g.fill(); g.beginPath(); g.arc(0, -6, 19, Math.PI, 0); g.stroke(); }
  });
  const litAt = (a: number) => hit(t, a, 4);
  if (zones > 0) { label(TL, zones, litAt(c.left), 0); label(TR, zones, Math.max(litAt(c.right), litAt(c.alive)), 1); label(BL, zones, litAt(c.play), 2); label(BR, zones, 0, 3); }

  // where the face sits, and how big
  let fx = SW / 2, fy = 500, fk = 1.18;
  const go = (k: number, x: number, y: number, z: number) => { fx = mix(fx, x, k); fy = mix(fy, y, k); fk = mix(fk, z, k); };
  go(within(t, c.right - 0.15, d.lines[6].start + 0.8, 0.25), SW / 2, 420, 1.0);
  go(within(t, c.meet - 0.12, c.gayab + 0.3, 0.2), SW / 2, 700, 0.66);
  go(within(t, c.jaadu + 0.2, c.cta - 0.1, 0.25), SW / 2, 335, 0.82);
  go(up(t, c.typeA - 0.12, 0.25), SW / 2, 260, 0.72);
  if (w.on > 0) fx += 70 * (hit(t, c.left, 5) - hit(t, c.right, 5)) * Math.cos((t - c.alive) * 5);
  const face = (ink: string, brow = ink) => { g.save(); g.translate(fx, fy + 26 * dance * Math.sin((t - c.music) * 13)); g.rotate(0.09 * dance * Math.sin((t - c.music) * 6.5)); g.scale(fk * f.size, fk * f.size); drawFace(g, f, ink, brow);
    if (dance > 0.02) { g.globalAlpha = dance; g.strokeStyle = '#6A2BFF'; g.lineWidth = 34; g.lineCap = 'round'; g.beginPath(); g.arc(0, -10, 292, Math.PI * 1.06, Math.PI * 1.94); g.stroke(); box(-340, -100, 92, 190, 42, '#6A2BFF'); box(248, -100, 92, 190, 42, '#6A2BFF'); }
    g.restore(); };
  if (w.on < 0.35) face('#15131F', '#FFC933');

  // ---- what is on the screen besides the face ----
  const pill = (str: string, a: number, b: number) => { const k = Math.min(spring(t, a, 14, 9), 1 - up(t, b, 0.12)); at(SW / 2, 850, k, () => { box(-330, -78, 660, 156, 78, '#171A1F'); text(str, 0, 6, 92, '#fff', 800, 'center'); }); };
  if (t > c.alive && t < c.meet) { pill('Desktop 2', c.right + 0.05, c.left - 0.1); pill('Desktop 1', c.left + 0.05, c.play - 0.1); }
  const song = Math.min(spring(t, c.play + 0.02, 12, 8), 1 - up(t, c.meet - 0.3, 0.15));
  if (t < c.meet) at(SW / 2 + 40, 835, song, () => {
    box(-480, -125, 960, 250, 48, '#fff'); const art = g.createLinearGradient(-450, -95, -260, 95); art.addColorStop(0, '#FF4F9A'); art.addColorStop(1, '#6A2BFF'); box(-450, -95, 190, 190, 30, art);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(-372, 38, 24, 0, 7); g.arc(-312, 24, 24, 0, 7); g.fill(); g.fillRect(-358, -52, 11, 92); g.fillRect(-298, -64, 11, 90); g.fillRect(-358, -64, 71, 22);
    text('Chai Break', -220, -42, 84, DARK);
    for (let i = 0; i < 27; i++) { const h = t >= c.music ? (0.2 + 0.8 * Math.abs(Math.sin(t * (6 + (i % 5) * 1.3) + i * 1.9))) * 84 : 9; box(-220 + i * 24, 96 - h, 15, h, 7, '#FF4F7B'); }
  });
  const meet = Math.min(spring(t, c.meet - 0.12, 13, 10), 1);
  if (t > c.meet - 0.12 && t < c.back) {
    g.fillStyle = `rgba(22,18,46,${clamp(meet)})`; g.fillRect(0, 0, SW, SH);
    const person = (x: number, shirt: string, skin: string, k: number) => at(x, 265, meet, () => {
      g.save(); g.beginPath(); g.roundRect(-350, -215, 700, 430, 44); g.clip(); g.fillStyle = k ? '#FFB9D6' : '#B7E8FF'; g.fillRect(-350, -215, 700, 430);
      g.fillStyle = shirt; g.beginPath(); g.ellipse(0, 235, 190, 130, 0, 0, 7); g.fill(); g.fillStyle = k ? '#2A1420' : '#4A2A1A'; g.beginPath(); g.arc(0, -28, 122, 0, 7); g.fill(); if (k) g.fillRect(-122, -28, 244, 130);
      g.fillStyle = skin; g.beginPath(); g.ellipse(0, 4, 100, 112, 0, 0, 7); g.fill(); g.fillStyle = '#1B1330'; g.beginPath(); g.arc(-38, -6, 12, 0, 7); g.arc(38, -6, 12, 0, 7); g.fill(); g.strokeStyle = '#7A1420'; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.arc(0, 34, 30, 0.2, Math.PI - 0.2); g.stroke(); g.restore();
    });
    person(410, '#6A2BFF', '#E0A67C', 0); person(1190, '#FF7A2B', '#C98A5E', 1);
    const control = (x: number, off: number, kind: number) => at(x, 720, meet * (1 + 0.25 * hit(t, off, 8)), () => {
      const no = t >= off; g.fillStyle = no ? '#E5385D' : '#1DB954'; g.beginPath(); g.arc(0, 0, 150, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 17; g.lineCap = 'round';
      if (kind) { g.beginPath(); g.roundRect(-82, -48, 112, 96, 22); g.fill(); g.beginPath(); g.moveTo(42, -6); g.lineTo(86, -40); g.lineTo(86, 40); g.lineTo(42, 6); g.fill(); }
      else { g.beginPath(); g.roundRect(-32, -84, 64, 108, 32); g.fill(); g.beginPath(); g.arc(0, -10, 62, 0.15, Math.PI - 0.15); g.stroke(); g.beginPath(); g.moveTo(0, 54); g.lineTo(0, 84); g.stroke(); }
      if (no) { g.strokeStyle = '#E5385D'; g.lineWidth = 44; g.beginPath(); g.moveTo(-84, -84); g.lineTo(84, 84); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 18; g.beginPath(); g.moveTo(-84, -84); g.lineTo(84, 84); g.stroke(); }
    });
    control(290, c.mic, 0); control(1310, c.camera, 1);
    if (t < c.gayab) { box(fx - 300, fy - 215, 600, 430, 60, '#FFC933'); face(INK); }
    if (t > c.meet && t < c.guard) { const b = Math.floor((t - c.meet) * 8) % 2; if (b) { g.strokeStyle = '#E5385D'; g.lineWidth = 34; g.strokeRect(17, 17, SW - 34, SH - 34); } }
    // the curtain falls: nothing left but two eyes in the dark
    const q = up(t, c.gayab - 0.04, 0.2);
    if (q > 0) {
      g.fillStyle = '#07060D'; g.fillRect(0, 0, SW, SH * q);
      if (t > c.gayab + 0.2) [-1, 1].forEach((e) => { const b = (t - c.gayab) % 0.9 > 0.76 ? 0.08 : 1; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(SW / 2 + e * 150, 480, 84, 92 * b, 0, 0, 7); g.fill(); if (b > 0.5) { g.fillStyle = '#07060D'; g.beginPath(); g.arc(SW / 2 + e * 150 + 40 * Math.sin(t * 7), 490, 44, 0, 7); g.fill(); } });
    }
    return;
  }
  // after that: the sensor, the name, the Macs, learning your taps, the comment
  if (t > c.back && t < c.name - 0.05 && t > c.jaadu) {
    const k = spring(t, c.sensor - 0.05, 12, 8);
    at(SW / 2, 795, k, () => {
      box(-680, -150, 1360, 300, 60, '#171A1F'); g.strokeStyle = '#FFC933'; g.lineWidth = 14; g.lineJoin = 'round'; g.beginPath();
      for (let i = 0; i <= 130; i++) { const u = i / 130, e = Math.exp(-Math.pow((((u - (t - c.sensor) * 0.55) % 0.5) + 0.5) % 0.5 - 0.25, 2) * 260); g.lineTo(-620 + u * 1240, (6 + 105 * e) * Math.sin(i * 0.95)); } g.stroke();
    });
  } else if (t >= c.name - 0.05 && t < c.ask + 0.02) {
    at(SW / 2, 740, spring(t, c.name - 0.06, 12, 8), () => text('LidTap', 0, 0, 330, DARK, 800, 'center'));
    at(1350, 930, spring(t, c.free, 14, 8), () => { box(-190, -72, 380, 144, 38, '#6A2BFF'); text('FREE', 0, 6, 108, '#fff', 800, 'center'); }, -0.05);
  } else if (t > c.ask && t < c.cal - 0.3) {
    ([['M2 ya naya', true], ['M1 Pro / Max', true], ['M1 Air', false]] as [string, boolean][]).forEach(([str, ok], i) => at(290 + i * 510, 790, spring(t, c.chip - 0.1 + i * 0.16, 13, 9), () => { box(-242, -165, 484, 330, 48, ok ? '#fff' : 'rgba(255,255,255,.62)'); text(str, 0, -82, 68, DARK, 800, 'center'); tick(0, 62, 66, ok); }));
  } else if (t >= c.cal - 0.3 && t < c.cta - 0.08) {
    [TL, TR, BL, BR].forEach((p, i) => { const a = c.cal + i * 0.32, k = spring(t, c.cal - 0.3 + i * 0.04, 13, 9), done = t >= a; at(p[0] * SW, p[1] * SH, k * (1 + 0.25 * hit(t, a, 9)), () => { if (done) tick(0, 0, 88, true); else { g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(0, 0, 88, 0, 7); g.fill(); g.fillStyle = '#6A2BFF'; g.beginPath(); g.arc(0, 0, 32 + 8 * Math.sin(t * 12), 0, 7); g.fill(); } }); });
    const n = [0, 1, 2, 3].filter((i) => t >= c.cal + i * 0.32).length;
    at(SW / 2, 790, spring(t, c.cal - 0.25, 13, 9), () => { text('2 minute setup', 0, -38, 118, DARK, 800, 'center'); box(-400, 60, 800, 46, 23, 'rgba(42,18,0,.2)'); if (n) box(-400, 60, 800 * mix((n - 1) / 4, n / 4, up(t, c.cal + (n - 1) * 0.32, 0.25)), 46, 23, '#6A2BFF'); });
  } else if (t >= c.typeA - 0.12) {
    const n = Math.floor(clamp((t - c.typeA - 0.05) / (c.typeB - c.typeA - 0.05)) * 6 + 1e-3), word = 'lidtap'.slice(0, n), sent = t > c.typeB + 0.06;
    at(SW / 2, 590, spring(t, c.typeA - 0.12, 12, 8), () => {
      box(-620, -95, 1240, 190, 95, '#fff'); text(word || 'Comment...', -530, 5, 112, word ? DARK : '#B6AECB', word ? 800 : 600);
      g.fillStyle = sent ? '#FF4F9A' : '#D8D3E6'; g.beginPath(); g.arc(520, 0, 70 * (1 + 0.25 * hit(t, c.typeB + 0.06, 12)), 0, 7); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 16; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(520, 32); g.lineTo(520, -30); g.moveTo(491, -4); g.lineTo(520, -32); g.lineTo(549, -4); g.stroke();
    });
    const q = spring(t, c.dm + 0.08, 12, 8);
    at(SW / 2, 838 + (1 - q) * 60, q, () => { box(-620, -125, 1240, 250, 64, DARK); text('LidTap ka link', -540, -36, 112, '#FFC933'); text('DM mein aa gaya', -537, 62, 70, '#fff', 700); });
  }
  if (w.on >= 0.35) face(INK);
};

// ---------- captions: two or three big words at a time, in the speaker's colour ----------
const PUNCH = /oye|comment|desktop|gaana|lidtap|free|dekh|ghoorta|chalega|dm|gayab|band|sensor/i;
const Captions: React.FC<{t: number; d: LidTapProps}> = ({t, d}) => {
  const l = d.lines.find((x, i) => t >= (i ? x.start - 0.02 : 0) && t < (d.lines[i + 1]?.start ?? d.total + 9) - 0.02);
  if (!l || t > d.lines[d.lines.length - 1].end + 0.35) return null;
  const groups: [string, number, number][][] = [[]];
  l.words.forEach((w, i) => {
    const cur = groups[groups.length - 1]; cur.push(w);
    const next = l.words[i + 1];
    if (next && (/[,.!?]$/.test(w[0]) || cur.length >= 3 || (cur.map((x) => x[0]).join(' ') + next[0]).length > 15)) groups.push([]);
  });
  const g = [...groups].reverse().find((x) => t >= x[0][1] - 0.04) ?? groups[0];
  const pad = l.who === 'screen';
  return (
    <div style={{position: 'absolute', left: 50, right: 50, top: 1366, height: 250, display: 'flex', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', gap: '0 26px', fontFamily: 'HP Baloo', fontWeight: 800, lineHeight: 0.98, transform: `rotate(${pad ? -2.2 : 1.8}deg)`}}>
      {g.map((w, i) => {
        const s = w[1] - 0.04, k = l === d.lines[0] && w === l.words[0] ? 1 : t < s ? 0 : spring(t, s, 15, 11), big = PUNCH.test(w[0]);
        return <span key={i} style={{fontSize: big ? 148 : 116, color: big ? (pad ? '#FFD23F' : '#5FE3FF') : pad ? '#fff' : '#D3F7FF', opacity: clamp(k * 3), transform: `scale(${0.6 + 0.4 * k}) translateY(${(1 - k) * 34}px)`, WebkitTextStroke: '18px #14062E', paintOrder: 'stroke fill', textShadow: '0 12px 0 #14062E'}}>{w[0].replace(/[,.]$/, '')}</span>;
      })}
    </div>
  );
};

export const LidTap: React.FC<LidTapProps> = (d) => {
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
  const s = story(t, d);
  React.useLayoutEffect(() => {
    if (!ready || !canvas.current) return;
    world.current ??= createWorld(canvas.current, width, height, [SW, SH]);
    drawScreen(world.current.screen, t, d, s);
    world.current.render(s.world);
    continueRender(wait);
  });
  return (
    <AbsoluteFill style={{background: '#14062E'}}>
      <Audio src={staticFile('tech/lidtap.m4a')} />
      <canvas ref={canvas} width={width} height={height} style={{position: 'absolute', width, height}} />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 42%,rgba(0,0,0,0) 55%,rgba(10,2,30,.55) 100%)'}} />
      <AbsoluteFill style={{background: '#FFF4D6', opacity: 0.85 * hit(t, d.cues.alive, 9)}} />
      <Captions t={t} d={d} />
    </AbsoluteFill>
  );
};
