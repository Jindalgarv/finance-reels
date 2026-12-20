import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Poppins';
import {ChartSpec, ReelProps, Scene, Word} from './types';
import {COLORS, FPS, PAD_SEC} from './constants';
import {StoryImage, StoryOverlay} from './StoryFx';

const {fontFamily} = loadFont('normal', {weights: ['500', '700', '800'], subsets: ['latin', 'devanagari']});

const sceneFrames = (s: Scene) => Math.ceil((s.durationSec + PAD_SEC) * FPS);

// ---------- Backgrounds ----------

const GradientBg: React.FC<{seed: number}> = ({seed}) => {
  const frame = useCurrentFrame();
  const angle = (seed * 47 + frame * 0.3) % 360;
  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(${angle}deg, ${COLORS.bg} 0%, ${COLORS.bg2} 60%, #2A1B5C 100%)`,
      }}
    />
  );
};

// Ken Burns: slow zoom and pan; direction alternates per scene
const KenBurnsImage: React.FC<{src: string; index: number; frames: number}> = ({src, index, frames}) => {
  const frame = useCurrentFrame();
  const t = frame / Math.max(frames, 1);
  const zoomIn = index % 2 === 0;
  const scale = zoomIn ? 1.08 + 0.14 * t : 1.22 - 0.14 * t;
  const dx = (index % 3 === 0 ? -1 : 1) * 30 * t;
  return (
    <AbsoluteFill style={{backgroundColor: COLORS.bg, overflow: 'hidden'}}>
      <Img
        src={staticFile(src)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${scale}) translateX(${dx}px)`,
        }}
      />
      {/* darken top and bottom so text stays readable */}
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(180deg, rgba(11,16,32,0.55) 0%, rgba(11,16,32,0.05) 35%, rgba(11,16,32,0.25) 55%, rgba(11,16,32,0.85) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};

// ---------- Title card ----------

const TitleCard: React.FC<{text: string}> = ({text}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame, fps, config: {damping: 12}});
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', padding: 80}}>
      <div
        style={{
          fontFamily,
          fontWeight: 800,
          fontSize: 104,
          lineHeight: 1.1,
          color: COLORS.text,
          textAlign: 'center',
          transform: `scale(${0.7 + 0.3 * s}) translateY(${(1 - s) * 60}px)`,
          opacity: s,
          marginTop: -260,
        }}
      >
        {text}
      </div>
      <div
        style={{
          marginTop: 36,
          width: interpolate(frame, [8, 30], [0, 360], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}),
          height: 12,
          borderRadius: 6,
          background: COLORS.accent,
        }}
      />
    </AbsoluteFill>
  );
};

// ---------- Charts ----------

const fmt = (v: number, c: ChartSpec) => {
  const n = Number.isInteger(v) ? v.toLocaleString('en-IN') : v.toLocaleString('en-IN', {maximumFractionDigits: 2});
  if (!c.unit) return n;
  return c.unitPosition === 'suffix' ? `${n}${c.unit}` : `${c.unit}${n}`;
};

const BarChart: React.FC<{c: ChartSpec}> = ({c}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const max = Math.max(...c.values, 0.0001);
  const H = 760;
  const n = c.values.length;
  const barW = Math.min(180, (900 - (n - 1) * 36) / n);
  return (
    <div style={{display: 'flex', alignItems: 'flex-end', gap: 36, height: H + 140, justifyContent: 'center'}}>
      {c.values.map((v, i) => {
        const p = spring({frame: frame - 6 - i * 6, fps, config: {damping: 14}});
        const h = (v / max) * H * p;
        const hi = c.highlightIndex === i;
        return (
          <div key={i} style={{display: 'flex', flexDirection: 'column', alignItems: 'center', width: barW}}>
            <div
              style={{
                fontFamily,
                fontWeight: 700,
                fontSize: 40,
                color: hi ? COLORS.accent : COLORS.text,
                marginBottom: 12,
                opacity: p,
                whiteSpace: 'nowrap',
              }}
            >
              {fmt(Math.round(v * p * 100) / 100, c)}
            </div>
            <div
              style={{
                width: '100%',
                height: h,
                borderRadius: 16,
                background: hi ? COLORS.accent : COLORS.bar,
                boxShadow: hi ? `0 0 40px ${COLORS.accent}66` : 'none',
              }}
            />
            <div
              style={{
                fontFamily,
                fontWeight: 500,
                fontSize: 34,
                color: COLORS.muted,
                marginTop: 16,
                textAlign: 'center',
              }}
            >
              {c.labels[i]}
            </div>
          </div>
        );
      })}
    </div>
  );
};

const LineChart: React.FC<{c: ChartSpec}> = ({c}) => {
  const frame = useCurrentFrame();
  const W = 900;
  const H = 700;
  const max = Math.max(...c.values);
  const min = Math.min(0, ...c.values);
  const pts = c.values.map((v, i) => {
    const x = (i / Math.max(c.values.length - 1, 1)) * W;
    const y = H - ((v - min) / (max - min || 1)) * H;
    return [x, y] as const;
  });
  const d = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x},${y}`).join(' ');
  const progress = interpolate(frame, [6, 60], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const len = 4000;
  const last = pts[pts.length - 1];
  return (
    <div style={{position: 'relative', width: W, height: H + 120}}>
      <svg width={W} height={H} style={{overflow: 'visible'}}>
        <line x1={0} y1={H} x2={W} y2={H} stroke={COLORS.muted} strokeWidth={3} opacity={0.5} />
        <path
          d={d}
          fill="none"
          stroke={COLORS.accent}
          strokeWidth={12}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={len}
          strokeDashoffset={len * (1 - progress)}
        />
        {pts.map(([x, y], i) => {
          const visible = progress >= i / Math.max(pts.length - 1, 1);
          return visible ? <circle key={i} cx={x} cy={y} r={14} fill={COLORS.accent} /> : null;
        })}
      </svg>
      <div
        style={{
          position: 'absolute',
          left: Math.min(last[0] - 260, W - 320),
          top: last[1] - 100,
          fontFamily,
          fontWeight: 800,
          fontSize: 56,
          color: COLORS.accent,
          opacity: progress >= 1 ? 1 : 0,
          whiteSpace: 'nowrap',
        }}
      >
        {fmt(c.values[c.values.length - 1], c)}
      </div>
      <div style={{display: 'flex', justifyContent: 'space-between', marginTop: 20}}>
        {c.labels.map((l, i) => (
          <div key={i} style={{fontFamily, fontSize: 34, color: COLORS.muted}}>
            {l}
          </div>
        ))}
      </div>
    </div>
  );
};

const ChartScene: React.FC<{c: ChartSpec}> = ({c}) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 10], [0, 1], {extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{alignItems: 'center', paddingTop: 260, opacity: o}}>
      <div
        style={{
          fontFamily,
          fontWeight: 700,
          fontSize: 56,
          color: COLORS.text,
          textAlign: 'center',
          padding: '0 70px',
          marginBottom: 60,
        }}
      >
        {c.title}
      </div>
      {c.kind === 'line' ? <LineChart c={c} /> : <BarChart c={c} />}
    </AbsoluteFill>
  );
};

// ---------- On-screen key text ----------

const OnscreenText: React.FC<{text: string}> = ({text}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: frame - 4, fps, config: {damping: 13}});
  return (
    <div
      style={{
        position: 'absolute',
        top: 230,
        left: 70,
        right: 70,
        display: 'flex',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          fontFamily,
          fontWeight: 800,
          fontSize: 66,
          lineHeight: 1.15,
          color: COLORS.bg,
          background: COLORS.accent,
          padding: '18px 34px',
          borderRadius: 22,
          textAlign: 'center',
          transform: `scale(${0.6 + 0.4 * s})`,
          opacity: s,
        }}
      >
        {text}
      </div>
    </div>
  );
};

// ---------- Captions (word by word, groups of up to 4) ----------

const groupWords = (words: Word[], size = 4): Word[][] => {
  const groups: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    cur.push(w);
    const endsSentence = /[.!?,:;]$/.test(w.text);
    if (cur.length >= size || endsSentence) {
      groups.push(cur);
      cur = [];
    }
  }
  if (cur.length) groups.push(cur);
  return groups;
};

const Captions: React.FC<{words: Word[]}> = ({words}) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  if (!words.length) return null;
  const groups = groupWords(words);
  const g =
    groups.find((gr) => t >= gr[0].start - 0.05 && t <= gr[gr.length - 1].end + 0.15) ??
    [...groups].reverse().find((gr) => t >= gr[0].start);
  if (!g) return null;
  return (
    <div
      style={{
        position: 'absolute',
        bottom: 430,
        left: 60,
        right: 60,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: '0 22px',
      }}
    >
      {g.map((w, i) => {
        const active = t >= w.start && t < w.end;
        return (
          <span
            key={i}
            style={{
              fontFamily,
              fontWeight: 800,
              fontSize: 78,
              color: active ? COLORS.accent : COLORS.text,
              textShadow: '0 6px 24px rgba(0,0,0,0.85), 0 0 4px rgba(0,0,0,0.9)',
              transform: active ? 'scale(1.08)' : 'scale(1)',
              display: 'inline-block',
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};

// ---------- Scene ----------

const SceneView: React.FC<{scene: Scene; index: number; story?: boolean}> = ({scene, index, story}) => {
  const frame = useCurrentFrame();
  const frames = sceneFrames(scene);
  // simple transition: fade + slight slide in at scene start
  const enter = interpolate(frame, [0, 8], [0, 1], {extrapolateRight: 'clamp'});
  const v = scene.visual;
  return (
    <AbsoluteFill style={story ? {} : {opacity: index === 0 ? 1 : enter, transform: `translateY(${(1 - enter) * 40}px)`}}>
      {story && v.type === 'image' ? (
        <StoryImage src={v.src} index={index} frames={frames} fx={scene.fx ?? []} />
      ) : v.type === 'image' ? (
        <KenBurnsImage src={v.src} index={index} frames={frames} />
      ) : (
        <GradientBg seed={index} />
      )}
      {story ? <StoryOverlay index={index} frames={frames} fx={scene.fx ?? []} /> : null}
      {v.type === 'title' && <TitleCard text={v.text} />}
      {v.type === 'chart' && <ChartScene c={v.chart} />}
      {scene.onscreen && v.type !== 'title' && v.type !== 'chart' && <OnscreenText text={scene.onscreen} />}
      <Captions words={scene.words} />
      {scene.audio ? <Audio src={staticFile(scene.audio)} /> : null}
    </AbsoluteFill>
  );
};

// ---------- Overlays ----------

const ProgressBar: React.FC<{total: number}> = ({total}) => {
  const frame = useCurrentFrame();
  return (
    <div style={{position: 'absolute', top: 0, left: 0, height: 10, width: `${(frame / total) * 100}%`, background: COLORS.accent}} />
  );
};

export const Reel: React.FC<ReelProps> = (props) => {
  const {durationInFrames} = useVideoConfig();
  let from = 0;
  const seqs = props.scenes.map((s, i) => {
    const f = sceneFrames(s);
    const el = (
      <Sequence key={i} from={from} durationInFrames={f}>
        <SceneView scene={s} index={i} story={props.mode === 'story'} />
      </Sequence>
    );
    from += f;
    return el;
  });
  return (
    <AbsoluteFill style={{backgroundColor: COLORS.bg}}>
      {seqs}
      {props.music ? <Audio src={staticFile(props.music)} volume={0.08} loop /> : null}
      <ProgressBar total={durationInFrames} />
      <div
        style={{
          position: 'absolute',
          top: 60,
          left: 0,
          right: 0,
          textAlign: 'center',
          fontFamily,
          fontWeight: 700,
          fontSize: 38,
          color: COLORS.text,
          opacity: 0.85,
          textShadow: '0 2px 10px rgba(0,0,0,0.8)',
        }}
      >
        {props.handle}
      </div>
      <div
        style={{
          position: 'absolute',
          top: 112,
          left: 0,
          right: 0,
          textAlign: 'center',
          fontFamily,
          fontWeight: 500,
          fontSize: 28,
          color: COLORS.muted,
          opacity: 0.8,
        }}
      >
        {props.disclaimer}
      </div>
    </AbsoluteFill>
  );
};
