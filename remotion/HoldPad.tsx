// HoldPad reel: an animated MacBook demo of github.com/jindalgarv/holdpad.
// Look: "Braun / Swiss orange" from Garv's styles folder. Light grid, one headline, one visual,
// no pills, no HUD, no "//". The on-screen pad copies the app's own overlay (Overlay.swift).
import React from 'react';
import {AbsoluteFill, Audio, Img, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

type Word = {text: string; start: number; end: number};
export type HoldPadProps = {
  total: number;
  scenes: {key: string; start: number; voiceEnd: number; end: number; words: Word[]}[];
  cues: Record<string, number>;
};

const INK = '#11151C';
const SOFT = '#646B78';
const ORANGE = '#FF5500';
const SANS = 'HP Inter';
const MONO = 'HP Mono';

/** Loads this reel's fonts only when it is rendered, so the other reels never wait for them. */
const useFonts = () => {
  const [wait] = React.useState(() => delayRender('HoldPad fonts'));
  React.useEffect(() => {
    Promise.all(
      [
        [SANS, 'fonts/inter.woff2'],
        [MONO, 'fonts/jetbrains-mono.woff2'],
      ].map(([name, file]) =>
        new FontFace(name, `url(${staticFile(file)})`, {weight: '100 900'}).load().then((f) => (document.fonts as any).add(f)),
      ),
    ).then(() => continueRender(wait), cancelRender);
  }, [wait]);
};

// ---------- motion helpers ----------
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const out3 = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const inOut = (x: number) => {
  const c = clamp(x);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
};
const ease = (t: number, from: number, dur: number) => out3((t - from) / dur);
const pop = (t: number, from: number) => {
  const x = t - from;
  return x <= 0 ? 0 : 1 - Math.exp(-9 * x) * Math.cos(11 * x);
};
/** On between a and b, with a short fade at each end. */
const window_ = (t: number, a: number, b: number, f = 0.18) => Math.min(ease(t, a, f), 1 - ease(t, b, f));
/** Moves through [time, value] points, easing in and out of each. */
const track = (t: number, pts: [number, number][]) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [t1, v1] = pts[i];
    const [t0, v0] = pts[i - 1];
    if (t <= t1) return v0 + (v1 - v0) * inOut((t - t0) / Math.max(t1 - t0, 0.001));
  }
  return pts[pts.length - 1][1];
};

// ---------- the pad's geometry, in fractions of its size (0,0 is top left) ----------
type P = [number, number];
const ASPECT = 1.6;
const levelY = (v: number) => 0.856 - 0.588 * v;
const CIRCLE: P[] = Array.from({length: 61}, (_, i) => {
  const a = (i / 60) * 2 * Math.PI;
  return [0.5 + (0.27 * Math.sin(a)) / ASPECT, 0.58 - 0.27 * Math.cos(a)];
});
const Z: P[] = [[0.37, 0.36], [0.63, 0.36], [0.37, 0.84], [0.63, 0.84]];
const N: P[] = [[0.39, 0.84], [0.39, 0.36], [0.61, 0.84], [0.61, 0.36]];

/** The part of a stroke drawn so far. */
const partial = (pts: P[], k: number): P[] => {
  const len = pts.slice(1).map((p, i) => Math.hypot((p[0] - pts[i][0]) * ASPECT, p[1] - pts[i][1]));
  let left = clamp(k) * len.reduce((a, b) => a + b, 0);
  const res: P[] = [pts[0]];
  for (let i = 0; i < len.length; i++) {
    if (left >= len[i]) {
      res.push(pts[i + 1]);
      left -= len[i];
    } else {
      const f = left / len[i];
      res.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]);
      break;
    }
  }
  return res;
};
const pathOf = (pts: P[], w: number, h: number) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0] * w} ${p[1] * h}`).join('');

// ---------- everything that is true at time t ----------
const stateAt = (t: number, d: HoldPadProps) => {
  const c = d.cues;
  const S = Object.fromEntries(d.scenes.map((s) => [s.key, s]));
  const held = t >= c.press && t < c.release;
  const volume = track(t, [[c.volLand + 0.05, 0.38], [c.volPeak, 0.92], [c.volPeak + 0.15, 0.92], [c.volEnd - 0.05, 0.62]]);
  const brightness = track(t, [[c.briLand + 0.1, 0.8], [c.briLow, 0.18], [c.briLow + 0.15, 0.18], [c.briEnd - 0.15, 0.96]]);
  const strokes = [
    {pts: CIRCLE, a: c.circleStart, b: c.circleEnd, name: 'Circle', until: S.undo.start},
    {pts: Z, a: c.zStart, b: c.zEnd, name: 'Z', until: S.custom.start},
    {pts: N, a: c.nStart, b: c.nEnd, name: 'N', until: S.release.start},
  ];
  const stroke = strokes.find((s) => t >= s.a && t < s.until);
  const drawn = stroke ? partial(stroke.pts, inOut((t - stroke.a) / (stroke.b - stroke.a))) : null;

  // finger: position and how firmly it is there
  let finger: P = [0.5, 0.55];
  let touch = 0;
  const tap = (at: number, x: number) => {
    const k = Math.min(ease(t, at - 0.16, 0.14), 1 - ease(t, at + 0.12, 0.16));
    if (k > touch) {
      touch = k;
      finger = [x, 0.12];
    }
  };
  const wander = (x: number): P => [0.5 + 0.2 * Math.sin(x * 2.1), 0.55 + 0.16 * Math.sin(x * 3.3 + 0.8)];
  if (t < c.flash - 0.1) {
    finger = wander(t);
    touch = 1 - ease(t, c.flash - 0.35, 0.2);
  } else if (t > c.volLand - 0.2 && t < c.volEnd + 0.3) {
    finger = [0.95, levelY(volume)];
    touch = window_(t, c.volLand - 0.12, c.volEnd);
  } else if (t > c.briLand - 0.2 && t < c.briEnd + 0.3) {
    finger = [0.05, levelY(brightness)];
    touch = window_(t, c.briLand - 0.12, c.briEnd);
  } else if (stroke && drawn && t < stroke.b + 0.25) {
    finger = drawn[drawn.length - 1];
    touch = window_(t, stroke.a - 0.05, stroke.b + 0.02);
  } else if (t > c.release + 0.35) {
    finger = wander(t - c.release - 0.35);
    touch = ease(t, c.release + 0.35, 0.2);
  }
  tap(c.pause, 0.5);
  tap(c.play, 0.5);
  tap(c.next, 0.84);
  return {c, S, held, volume, brightness, stroke, drawn, finger, touch, wander};
};
type St = ReturnType<typeof stateAt>;

// ---------- icons ----------
const PlayPause: React.FC<{color: string}> = ({color}) => (
  <svg width="26" height="18" viewBox="0 0 26 18" fill={color}><path d="M1 1v16l13-8zM17 1h3.200v16h-3.200zM22 1h3.200v16h-3.200z" /></svg>
);
const Skip: React.FC<{color: string; back?: boolean}> = ({color, back}) => (
  <svg width="28" height="18" viewBox="0 0 28 18" fill={color} style={{transform: back ? 'scaleX(-1)' : undefined}}><path d="M1 1v16l13-8zM14 1v16l13-8z" /></svg>
);
const OptionGlyph: React.FC<{size: number; color: string; w?: number}> = ({size, color, w = 9}) => (
  <svg width={size} height={size} viewBox="0 0 100 100" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 26h24l28 50h24M62 26h26" />
  </svg>
);

// ---------- the app's own on-screen pad, 400 x 250 ----------
const AMBER = 'rgb(255,179,36)';
const Overlay: React.FC<{t: number; st: St}> = ({t, st}) => {
  const {c, S, volume, brightness, stroke, drawn, finger, touch} = st;
  const volOn = t >= c.volLand && t < c.volEnd + 0.05;
  const briOn = t >= c.briLand && t < c.briEnd + 0.05;
  const hot = [c.pause, c.play].some((x) => Math.abs(t - x) < 0.13) ? 1 : Math.abs(t - c.next) < 0.13 ? 2 : -1;
  const paused = t >= c.pause && t < c.play;
  const drawing = stroke && t < stroke.b;
  const result = stroke && !drawing && t < stroke.b + 1.2;
  const shown = Math.min(ease(t, c.padOn, 0.2), 1 - ease(t, c.release, 0.16));
  if (shown <= 0) return null;
  const slider = (left: boolean, v: number, on: boolean) => (
    <div style={{position: 'absolute', [left ? 'left' : 'right']: on ? 10 : 14, top: 67, width: on ? 20 : 12, height: 147, borderRadius: 10, background: 'rgba(255,255,255,.08)', overflow: 'hidden'}}>
      <div style={{position: 'absolute', bottom: 0, width: '100%', height: `${v * 100}%`, background: on ? AMBER : 'rgba(255,255,255,.42)'}} />
    </div>
  );
  const big = volOn || t < c.volEnd + 0.5 && t > c.volEnd ? ['Volume', volume] : briOn || (t > c.briEnd && t < c.briEnd + 0.4) ? ['Brightness', brightness] : null;
  const middle: React.CSSProperties = {position: 'absolute', left: 40, right: 40, top: 55, bottom: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,.92)', textAlign: 'center'};
  return (
    <div style={{position: 'absolute', left: '50%', bottom: 26, width: 400, height: 250, marginLeft: -200, opacity: shown, transform: `translateY(${(1 - shown) * 16}px)`, borderRadius: 22, background: 'rgb(23,26,31)', border: '1px solid rgba(255,255,255,.14)', boxSizing: 'border-box', boxShadow: '0 18px 44px rgba(17,21,28,.35)', overflow: 'hidden', fontFamily: SANS}}>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{position: 'absolute', left: 8 + i * 130, top: 8, width: 122, height: 45, borderRadius: 12, background: hot === i ? AMBER : 'rgba(255,255,255,.08)', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
          {i === 1 ? <PlayPause color={hot === 1 ? '#171a1f' : '#ebecee'} /> : <Skip back={i === 0} color={hot === i ? '#171a1f' : '#ebecee'} />}
        </div>
      ))}
      {slider(true, brightness, briOn)}
      {slider(false, volume, volOn)}
      {big ? (
        <div style={middle}>
          <div style={{fontSize: 46, fontWeight: 600, lineHeight: 1.05, fontVariantNumeric: 'tabular-nums'}}>{Math.round((big[1] as number) * 100)}%</div>
          <div style={{fontSize: 14, color: 'rgba(255,255,255,.64)'}}>{big[0]}</div>
        </div>
      ) : result ? (
        <div style={middle}>
          <svg width="34" height="34" viewBox="0 0 34 34"><circle cx="17" cy="17" r="15" fill={AMBER} /><path d="M10 17.500l5 5 9-11" fill="none" stroke="#171a1f" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <div style={{fontSize: 19, fontWeight: 600, marginTop: 8}}>{stroke!.name}</div>
        </div>
      ) : drawing ? null : t < S.circle.start ? (
        <div style={middle}>
          <div style={{fontSize: 21, fontWeight: 600, opacity: paused ? 0.64 : 1}}>{t < c.next ? SONGS[0].title : SONGS[1].title}</div>
          <div style={{fontSize: 14, marginTop: 5, color: 'rgba(255,255,255,.64)'}}>{paused ? 'Paused' : t < c.next ? SONGS[0].artist : SONGS[1].artist}</div>
        </div>
      ) : (
        <div style={{...middle, flexDirection: 'row', gap: 26}}>
          {([['Circle', CIRCLE], ['Z', Z], ['N', N]] as [string, P[]][]).map(([name, pts]) => (
            <div key={name} style={{fontSize: 12, color: 'rgba(255,255,255,.64)'}}>
              <svg width="64" height="40" viewBox="0 0 64 40" style={{display: 'block', marginBottom: 6}}>
                <path d={pathOf(pts, 64, 40)} fill="none" stroke="rgba(255,255,255,.64)" strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {name}
            </div>
          ))}
        </div>
      )}
      <svg width="400" height="250" style={{position: 'absolute', left: -1, top: -1}}>
        {drawn && t < stroke!.b + 1.2 ? <path d={pathOf(drawn, 400, 250)} fill="none" stroke={AMBER} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" opacity={drawing ? 1 : 0.18} /> : null}
        {touch > 0 ? <circle cx={finger[0] * 400} cy={finger[1] * 250} r="10.500" fill="rgba(255,255,255,.28)" stroke="rgba(255,255,255,.85)" strokeWidth="1.500" opacity={touch} /> : null}
      </svg>
    </div>
  );
};

// ---------- what's on the Mac's screen ----------
const SONGS = [
  {title: 'Chai Break', artist: 'Lo-fi beats', a: '#FF5500', b: '#FFD9C4'},
  {title: 'Raat Ki Drive', artist: 'Synth mix', a: '#1B4DFF', b: '#C9D6FF'},
];
const Cover: React.FC<{i: number; size: number}> = ({i, size}) => (
  <svg width={size} height={size} viewBox="0 0 100 100" style={{borderRadius: 14, display: 'block'}}>
    <rect width="100" height="100" fill={SONGS[i].b} />
    {i === 0 ? <><circle cx="50" cy="50" r="32" fill={SONGS[0].a} /><circle cx="50" cy="50" r="10" fill={SONGS[0].b} /></> : <><rect y="58" width="100" height="42" fill={SONGS[1].a} /><circle cx="66" cy="42" r="18" fill="#fff" /></>}
  </svg>
);
const Photo: React.FC<{i: number}> = ({i}) => (
  <svg width="100%" height="100%" viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice" style={{display: 'block'}}>
    <rect width="160" height="120" fill={['#DCE7F5', '#FFE3D3', '#DDF0E6'][i]} />
    {i === 0 ? <><path d="M0 120V84l42-38 34 32 26-20 58 48v14z" fill="#5B7FA8" /><circle cx="122" cy="30" r="12" fill="#fff" /></> : null}
    {i === 1 ? <><circle cx="80" cy="66" r="27" fill={ORANGE} /><rect y="70" width="160" height="50" fill="#33425E" /><path d="M58 82h44M64 92h32M70 102h20" stroke={ORANGE} strokeWidth="4" strokeLinecap="round" /></> : null}
    {i === 2 ? <><path d="M80 112V60" stroke="#2F6B4D" strokeWidth="6" /><circle cx="80" cy="46" r="28" fill="#4FA277" /><circle cx="60" cy="60" r="16" fill="#3C8A62" /></> : null}
  </svg>
);
const card: React.CSSProperties = {position: 'absolute', background: '#fff', borderRadius: 18, boxShadow: '0 14px 40px rgba(17,21,28,.12)', fontFamily: SANS, color: INK};

const Screen: React.FC<{t: number; st: St; w: number; h: number}> = ({t, st, w, h}) => {
  const {c, S, volume, brightness, wander} = st;
  const song = t < c.next ? 0 : 1;
  const paused = t >= c.pause && t < c.play;
  const photosIn = ease(t, S.circle.start - 0.1, 0.35);
  const musicOut = photosIn;
  const played = t - (t >= c.play ? c.play - c.pause : paused ? t - c.pause : 0);
  const gone = ease(t, c.delete, 0.22) * (1 - pop(t, c.restore));
  const sel = ease(t, c.select, c.shutter - c.select - 0.08);
  const flash = t >= c.shutter ? Math.exp(-(t - c.shutter) * 9) : 0;
  const thumb = Math.min(pop(t, c.shutter + 0.12), 1 - ease(t, S.undo.start + 0.1, 0.25));
  const notes = pop(t, c.notes);
  // photo grid geometry
  const pw = 236, ph = 178, gx = (w - pw * 3 - 40) / 2, gy = 52;
  const cur = wander(t < c.flash ? t : t - c.release - 0.35);
  const cursorOn = t < c.press || t > c.release + 0.2;
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: 'linear-gradient(160deg,#EEF2F8 0%,#DDE5F0 55%,#F6DCCB 100%)'}}>
      <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: 26, background: 'rgba(255,255,255,.55)'}}>
        <div style={{position: 'absolute', right: 14, top: 4}}><OptionGlyph size={18} color={INK} w={10} /></div>
      </div>
      {musicOut < 1 ? (
        <div style={{...card, left: (w - 560) / 2, top: 50, width: 560, height: 182, opacity: 1 - musicOut, transform: `translateY(${-30 * musicOut}px)`}}>
          <div style={{position: 'absolute', left: 20, top: 20, transform: `scale(${1 - 0.06 * Math.exp(-Math.abs(t - c.next) * 9)})`}}><Cover i={song} size={142} /></div>
          <div style={{position: 'absolute', left: 188, top: 26, fontSize: 32, fontWeight: 800, letterSpacing: '-0.04em'}}>{SONGS[song].title}</div>
          <div style={{position: 'absolute', left: 188, top: 68, fontSize: 19, color: SOFT}}>{SONGS[song].artist}</div>
          <div style={{position: 'absolute', left: 188, right: 26, bottom: 54, height: 34, display: 'flex', alignItems: 'flex-end', gap: 5}}>
            {Array.from({length: 26}, (_, i) => {
              const b = paused ? 0.08 : (0.25 + 0.75 * Math.abs(Math.sin(played * (3 + (i % 5)) + i * 1.7))) * (0.15 + 0.85 * volume);
              return <div key={i} style={{flex: 1, height: `${b * 100}%`, borderRadius: 3, background: paused ? '#C9CED8' : SONGS[song].a}} />;
            })}
          </div>
          <div style={{position: 'absolute', left: 188, right: 26, bottom: 28, height: 6, borderRadius: 3, background: '#E8EBF0'}}>
            <div style={{height: 6, borderRadius: 3, background: INK, width: `${(song ? (t - c.next) * 1.5 : 18 + played * 1.5)}%`}} />
          </div>
        </div>
      ) : null}
      {photosIn > 0 ? (
        <div style={{opacity: photosIn, transform: `translateY(${30 * (1 - photosIn)}px)`}}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{...card, left: gx + i * (pw + 20), top: gy, width: pw, height: ph, overflow: 'hidden', opacity: i === 1 ? 1 - clamp(gone) : 1, transform: i === 1 ? `scale(${1 - 0.35 * gone})` : undefined}}><Photo i={i} /></div>
          ))}
        </div>
      ) : null}
      {t > c.select && t < c.shutter + 0.02 ? (
        <div style={{position: 'absolute', left: gx + pw + 8, top: gy - 12, width: (pw + 24) * sel, height: (ph + 24) * sel, border: '2.500px solid #11151C', background: 'rgba(17,21,28,.14)', boxSizing: 'border-box'}} />
      ) : null}
      {thumb > 0 && t > c.shutter ? (
        <div style={{...card, right: 20, bottom: 26, width: 190, height: 143, padding: 7, boxSizing: 'border-box', borderRadius: 14, opacity: clamp(thumb), transform: `translateX(${(1 - thumb) * 120}px)`}}><div style={{height: '100%', borderRadius: 9, overflow: 'hidden'}}><Photo i={1} /></div></div>
      ) : null}
      {notes > 0 ? (
        <div style={{...card, left: (w - 600) / 2, top: 44, width: 600, height: 204, opacity: clamp(notes * 1.4) * (1 - ease(t, c.about, 0.3)), transform: `scale(${0.8 + 0.2 * notes})`, transformOrigin: '50% 100%'}}>
          <div style={{position: 'absolute', left: 30, top: 22, fontSize: 36, fontWeight: 800, letterSpacing: '-0.045em'}}>Notes</div>
          {[420, 500, 300].map((x, i) => <div key={i} style={{position: 'absolute', left: 30, top: 88 + i * 34, height: 10, width: x * ease(t, c.notes + 0.2 + i * 0.12, 0.4), borderRadius: 5, background: i === 0 ? ORANGE : '#DDE1E9'}} />)}
        </div>
      ) : null}
      <Overlay t={t} st={st} />
      {cursorOn ? <svg width="30" height="42" viewBox="0 0 20 28" style={{position: 'absolute', left: cur[0] * w, top: cur[1] * h}}><path d="M2 2v20l5-4.500 3.500 8 3.500-1.500-3.500-8h7z" fill="#11151C" stroke="#fff" strokeWidth="1.600" /></svg> : null}
      <div style={{position: 'absolute', inset: 0, background: '#05070B', opacity: (1 - clamp(brightness / 0.8)) * 0.82}} />
      <div style={{position: 'absolute', inset: 0, background: '#fff', opacity: flash}} />
    </div>
  );
};

// ---------- the MacBook ----------
const LAP = {w: 960, screenH: 590, keyY: 650, padX: 192, padY: 748, padW: 576, padH: 360, h: 1134};
const KEYS: [string, number][] = [['fn', 64], ['ctrl', 64], ['opt', 64], ['cmd', 80], ['', 308], ['cmd', 80], ['OPT', 76], ['<', 46], ['^', 46], ['>', 46]];

const Laptop: React.FC<{t: number; st: St}> = ({t, st}) => {
  const {c, held, drawn, stroke, finger, touch, volume, brightness} = st;
  const press = held ? ease(t, c.press, 0.1) : 1 - ease(t, c.release, 0.14);
  const down = t < c.press ? 0 : press;
  const zones = Math.min(ease(t, c.padOn, 0.35), 1 - ease(t, c.release, 0.25));
  const tease = t < c.press ? Math.min(ease(t, c.flash, 0.18), 1 - ease(t, c.flash + 0.9, 0.35)) : 0;
  const lit = Math.max(zones, tease);
  const {padW: W, padH: H} = LAP;
  const volOn = t >= c.volLand && t < c.volEnd;
  const briOn = t >= c.briLand && t < c.briEnd;
  const strip = [c.pause, c.play].some((x) => Math.abs(t - x) < 0.16) ? 1 : Math.abs(t - c.next) < 0.16 ? 2 : -1;
  let x = 26;
  return (
    <div style={{position: 'absolute', width: LAP.w, height: LAP.h}}>
      {/* lid */}
      <div style={{position: 'absolute', left: 12, top: 0, width: LAP.w - 24, height: LAP.screenH, borderRadius: 30, background: '#15181E', boxShadow: '0 30px 70px rgba(17,21,28,.16)'}}>
        <div style={{position: 'absolute', left: 14, top: 14, right: 14, bottom: 16, borderRadius: 18, overflow: 'hidden'}}><Screen t={t} st={st} w={LAP.w - 52} h={LAP.screenH - 30} /></div>
      </div>
      {/* hinge and deck */}
      <div style={{position: 'absolute', left: 60, right: 60, top: LAP.screenH, height: 16, background: 'linear-gradient(#22262D,#8E949E)'}} />
      <div style={{position: 'absolute', left: 0, right: 0, top: LAP.screenH + 12, bottom: 0, borderRadius: '14px 14px 46px 46px', background: 'linear-gradient(180deg,#E9EBEF 0%,#DADDE3 100%)', boxShadow: '0 40px 80px rgba(17,21,28,.16), inset 0 2px 0 #fff, inset 0 -3px 0 rgba(17,21,28,.10)'}} />
      {KEYS.map(([k, w], i) => {
        const left = x;
        x += w + 4;
        const isOpt = k === 'OPT';
        return (
          <div key={i} style={{position: 'absolute', left, top: LAP.keyY - 14 + (isOpt ? down * 5 : 0), width: w, height: 80, borderRadius: 13, boxSizing: 'border-box', background: isOpt && down > 0 ? `rgba(255,85,0,${down})` : '#fff', backgroundColor: isOpt && down > 0 ? ORANGE : '#FBFBFC', boxShadow: isOpt && down > 0 ? '0 0 34px rgba(255,85,0,.55), 0 1px 0 #C24000' : '0 6px 0 #C4C8D0, 0 8px 14px rgba(17,21,28,.12)', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
            {k === 'opt' || isOpt ? <OptionGlyph size={34} color={isOpt && down > 0 ? '#fff' : isOpt ? INK : '#A3A9B4'} /> : null}
          </div>
        );
      })}
      {/* trackpad */}
      <div style={{position: 'absolute', left: LAP.padX, top: LAP.padY, width: W, height: H, borderRadius: 26, background: 'linear-gradient(180deg,#F6F7F9,#ECEEF2)', boxShadow: `0 0 0 2px rgba(17,21,28,.10), inset 0 2px 0 #fff, 0 0 ${60 * lit}px rgba(255,85,0,${0.35 * lit})`, overflow: 'hidden'}}>
        <svg width={W} height={H} style={{position: 'absolute'}}>
          <g opacity={lit}>
            {[0, 1, 2].map((i) => <rect key={i} x={12 + i * (W - 16) / 3} y={12} width={(W - 16) / 3 - 8} height={H * 0.22 - 14} rx={16} fill={ORANGE} opacity={strip === i ? 0.95 : 0.13} />)}
            {([[12, brightness, briOn], [W * 0.9 + 4, volume, volOn]] as [number, number, boolean][]).map(([left, v, on], i) => (
              <g key={i}>
                <rect x={left} y={H * 0.268} width={W * 0.1 - 16} height={H * 0.588} rx={20} fill={ORANGE} opacity={0.13} />
                {on ? <rect x={left} y={H * levelY(v)} width={W * 0.1 - 16} height={H * 0.588 * v} rx={20} fill={ORANGE} /> : null}
              </g>
            ))}
          </g>
          {drawn ? <path d={pathOf(drawn, W, H)} fill="none" stroke={ORANGE} strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" opacity={1 - ease(t, stroke!.b + 0.5, 0.4)} /> : null}
        </svg>
      </div>
      {/* the finger, as a plain touch point */}
      {touch > 0 ? (
        <div style={{position: 'absolute', left: LAP.padX + finger[0] * W - 33, top: LAP.padY + finger[1] * H - 33, width: 66, height: 66, borderRadius: 33, background: 'rgba(17,21,28,.86)', border: '5px solid #fff', boxSizing: 'border-box', boxShadow: '0 10px 24px rgba(17,21,28,.35)', opacity: touch, transform: `scale(${1.45 - 0.45 * touch})`}} />
      ) : null}
    </div>
  );
};

// ---------- text ----------
const Headline: React.FC<{t: number; from: number; to: number; size?: number; sub?: string; children: React.ReactNode}> = ({t, from, to, size = 150, sub, children}) => {
  if (t < from || t >= to) return null;
  const k = from <= 0 ? 1 : ease(t, from, 0.26);
  return (
    <div style={{position: 'absolute', left: 60, right: 60, top: 150, height: 252, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', fontFamily: SANS}}>
      <div style={{overflow: 'hidden', padding: '0 20px 14px'}}>
        <div style={{fontSize: size, lineHeight: 1.02, fontWeight: 800, letterSpacing: '-0.055em', color: INK, whiteSpace: 'nowrap', textAlign: 'center', transform: `translateY(${(1 - k) * 105}%)`, fontVariantNumeric: 'tabular-nums'}}>{children}</div>
      </div>
      {sub ? <div style={{fontFamily: MONO, fontWeight: 600, fontSize: 30, letterSpacing: '0.16em', color: SOFT, opacity: k}}>{sub}</div> : null}
    </div>
  );
};
const Dot = () => <span style={{color: ORANGE}}>.</span>;

const Subtitles: React.FC<{t: number; d: HoldPadProps}> = ({t, d}) => {
  const s = d.scenes.find((x) => t >= x.start - 0.05 && t < x.end);
  if (!s) return null;
  // one phrase at a time; long phrases are cut in half, a lone word joins the next phrase
  const phrases: Word[][] = [[]];
  s.words.forEach((w, i) => {
    const cur = phrases[phrases.length - 1];
    cur.push(w);
    if (/[,.!?]$/.test(w.text) && cur.length > 1 && i < s.words.length - 1) phrases.push([]);
  });
  const lines = phrases.flatMap((p) => (p.length > 5 ? [p.slice(0, Math.ceil(p.length / 2)), p.slice(Math.ceil(p.length / 2))] : [p]));
  const line = [...lines].reverse().find((l) => t >= l[0].start - 0.06) ?? lines[0];
  if (t > s.voiceEnd + 0.5) return null;
  return (
    <div style={{position: 'absolute', left: 70, right: 70, top: 1494, textAlign: 'center', fontFamily: SANS, fontWeight: 700, fontSize: 54, lineHeight: 1.2, letterSpacing: '-0.03em', color: INK}}>
      {line.map((w, i) => <span key={i} style={{opacity: t >= w.start - 0.04 || (w === s.words[0] && t < 0.5) ? 1 : 0.28}}>{w.text}{' '}</span>)}
    </div>
  );
};

// ---------- closing cards ----------
const About: React.FC<{t: number; st: St}> = ({t, st}) => {
  const {c} = st;
  if (t < c.about || t > c.cta + 0.3) return null;
  const k = pop(t, c.about + 0.15);
  const leave = ease(t, c.cta - 0.1, 0.3);
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: 560, textAlign: 'center', fontFamily: SANS, opacity: clamp(k * 1.5) * (1 - leave), transform: `translateY(${-60 * leave}px)`}}>
      <Img src={staticFile('tech/holdpad-icon.png')} style={{width: 400, height: 400, transform: `scale(${0.75 + 0.25 * k})`}} />
      <div style={{fontSize: 170, fontWeight: 800, letterSpacing: '-0.055em', color: INK, lineHeight: 1.1}}>HoldPad</div>
      <div style={{fontFamily: MONO, fontWeight: 600, fontSize: 34, letterSpacing: '0.14em', color: SOFT, marginTop: 14, opacity: ease(t, c.about + 0.7, 0.4)}}>FREE FOR MAC</div>
    </div>
  );
};

const Cta: React.FC<{t: number; st: St}> = ({t, st}) => {
  const {c} = st;
  if (t < c.cta) return null;
  const k = pop(t, c.cta + 0.1);
  const typed = 'HoldPad'.slice(0, Math.floor(clamp((t - c.typeStart) / (c.typeEnd - c.typeStart)) * 7 + 0.001));
  const sent = t >= c.send;
  const dm = pop(t, c.dm + 0.1);
  const tapK = 1 - 0.08 * Math.exp(-Math.abs(t - c.send) * 14);
  const row: React.CSSProperties = {position: 'absolute', left: 90, width: 900, background: '#fff', boxShadow: '0 24px 60px rgba(17,21,28,.08)', fontFamily: SANS, color: INK, boxSizing: 'border-box'};
  return (
    <>
      <div style={{...row, top: 640, height: 150, borderRadius: 75, opacity: clamp(k * 1.5), transform: `translateY(${(1 - k) * 60}px)`}}>
        <div style={{position: 'absolute', left: 52, top: 47, fontSize: 46, fontWeight: typed ? 700 : 500, color: typed ? INK : '#A3A9B4', letterSpacing: '-0.03em'}}>
          {typed || 'Add a comment'}
          {typed && !sent && Math.floor(t * 3) % 2 === 0 ? <span style={{color: ORANGE, fontWeight: 400}}>|</span> : null}
        </div>
        <div style={{position: 'absolute', right: 22, top: 22, width: 106, height: 106, borderRadius: 53, background: typed.length === 7 ? ORANGE : '#D5D9E0', transform: `scale(${tapK})`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
          <svg width="46" height="46" viewBox="0 0 46 46" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"><path d="M23 40V7M9 20L23 6l14 14" /></svg>
        </div>
      </div>
      <svg width="4" height="110" style={{position: 'absolute', left: 538, top: 812}}><line x1="2" y1="0" x2="2" y2={110 * ease(t, c.send + 0.02, 0.3)} stroke={ORANGE} strokeWidth="4" strokeDasharray="4 12" strokeLinecap="round" /></svg>
      <div style={{...row, top: 944, height: 300, borderRadius: 40, opacity: clamp(dm * 1.5), transform: `translateY(${(1 - dm) * 70}px)`}}>
        <Img src={staticFile('tech/holdpad-icon.png')} style={{position: 'absolute', left: 34, top: 44, width: 212, height: 212}} />
        <div style={{position: 'absolute', left: 280, top: 74, fontSize: 68, fontWeight: 800, letterSpacing: '-0.05em'}}>HoldPad ka link</div>
        <div style={{position: 'absolute', left: 283, top: 172, fontFamily: MONO, fontWeight: 600, fontSize: 32, color: ORANGE}}>Tap to open</div>
      </div>
    </>
  );
};

// ---------- the whole reel ----------
export const HoldPad: React.FC<HoldPadProps> = (d) => {
  useFonts();
  const {fps} = useVideoConfig();
  const t = useCurrentFrame() / fps;
  const st = stateAt(t, d);
  const {c, S, volume, brightness} = st;
  // camera: close on the key when it is pressed, a little closer on the trackpad for drawing
  const zoom = track(t, [[S.hold.start - 0.1, 1], [c.press - 0.1, 1.7], [c.padOn + 0.15, 1.7], [c.padOn + 0.95, 1]]);
  const fx = track(t, [[S.hold.start - 0.1, 480], [c.press - 0.1, 700], [c.padOn + 0.15, 700], [c.padOn + 0.95, 480]]);
  const base = 0.93;
  const drop = inOut((t - c.about) / 0.5);
  const show = (from: number, to: number, node: React.ReactNode, o: {size?: number; sub?: string} = {}) => <Headline t={t} from={from} to={to} {...o}>{node}</Headline>;
  return (
    <AbsoluteFill style={{background: '#F3F4F7'}}>
      <Audio src={staticFile('tech/holdpad-mix.m4a')} />
      <AbsoluteFill style={{backgroundImage: 'linear-gradient(rgba(17,21,28,.055) 1px,transparent 1px),linear-gradient(90deg,rgba(17,21,28,.055) 1px,transparent 1px),linear-gradient(rgba(17,21,28,.022) 1px,transparent 1px),linear-gradient(90deg,rgba(17,21,28,.022) 1px,transparent 1px)', backgroundSize: '96px 96px,96px 96px,24px 24px,24px 24px', backgroundPosition: '60px 0'}} />
      {drop < 1 ? (
        <div style={{position: 'absolute', left: 60, top: 412 + drop * 1700, transformOrigin: '0 0', transform: `translate(${480 - fx * zoom * base}px, ${(zoom - 1) * -640}px) scale(${zoom * base})`}}><Laptop t={t} st={st} /></div>
      ) : null}
      {/* keeps the headline and subtitles clear when the camera is close */}
      <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: 440, background: 'linear-gradient(#F3F4F7 88%,rgba(243,244,247,0))', opacity: clamp((zoom - 1) * 5)}} />
      <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: 470, background: 'linear-gradient(rgba(243,244,247,0),#F3F4F7 14%)', opacity: clamp((zoom - 1) * 5)}} />

      {show(0, S.hold.start - 0.05, <>Trackpad ka<br />secret mode<Dot /></>, {size: 96})}
      {show(S.hold.start - 0.05, S.volume.start, <span style={{display: 'inline-flex', alignItems: 'center', gap: 34}}>Hold <OptionGlyph size={140} color={ORANGE} w={13} /></span>)}
      {show(S.volume.start, S.brightness.start, <>{Math.round(volume * 100)}<span style={{color: ORANGE}}>%</span></>, {sub: 'VOLUME'})}
      {show(S.brightness.start, S.media.start, <>{Math.round(brightness * 100)}<span style={{color: ORANGE}}>%</span></>, {sub: 'BRIGHTNESS'})}
      {show(S.media.start, c.pause, <>Tap<Dot /></>)}
      {show(c.pause, c.play, <>Pause<Dot /></>)}
      {show(c.play, c.next, <>Play<Dot /></>)}
      {show(c.next, S.circle.start, <>Next<Dot /></>)}
      {show(S.circle.start, c.shutter, <>Circle<Dot /></>)}
      {show(c.shutter, S.undo.start, <>Screenshot<Dot /></>)}
      {show(S.undo.start, c.restore, <>Oops<Dot /></>)}
      {show(c.restore, S.custom.start, <>Undo<Dot /></>)}
      {show(S.custom.start, c.notes, <>Your shape<Dot /></>)}
      {show(c.notes, S.release.start, <>Notes<Dot /></>)}
      {show(S.release.start, c.about, <>Normal<Dot /></>)}
      {show(c.cta, d.total + 1, <>Comment karo<Dot /></>, {size: 122})}
      <About t={t} st={st} />
      <Cta t={t} st={st} />
      <Subtitles t={t} d={d} />
    </AbsoluteFill>
  );
};
