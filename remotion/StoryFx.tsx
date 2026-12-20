import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, random, staticFile, useCurrentFrame} from 'remotion';

// Cinematic motion for story episodes: two camera moves per image, drifting particles,
// film grain, breathing vignette, and optional shake / flash / rain cues.

const ease = Easing.bezier(0.45, 0, 0.55, 1);

export const StoryImage: React.FC<{src: string; index: number; frames: number; fx: string[]}> = ({src, index, frames, fx}) => {
  const frame = useCurrentFrame();
  // shot 1: slow push toward the face (upper third); shot 2: drift down/sideways
  const half = Math.max(frames / 2, 1);
  const p1 = ease(Math.min(frame / half, 1));
  const p2 = ease(Math.max(0, Math.min((frame - half) / half, 1)));
  const dir = index % 2 === 0 ? 1 : -1;
  const scale = 1.12 + 0.18 * p1 + 0.06 * p2;
  const tx = dir * (-25 * p1 + 45 * p2);
  const ty = 40 * p1 - 30 * p2; // positive moves image down = camera looks up toward faces
  // handheld micro-movement
  const hx = Math.sin(frame / 23 + index) * 3;
  const hy = Math.cos(frame / 29 + index) * 3;
  // shake on shock cue, during the first 20 frames
  const shake = fx.includes('shake') && frame < 20 ? (1 - frame / 20) * 18 : 0;
  const sx = shake * (random(`sx${frame}`) - 0.5) * 2;
  const sy = shake * (random(`sy${frame}`) - 0.5) * 2;
  return (
    <AbsoluteFill style={{backgroundColor: '#000', overflow: 'hidden'}}>
      <Img
        src={staticFile(src)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `translate(${tx + hx + sx}px, ${ty + hy + sy}px) scale(${scale})`,
          filter: `saturate(1.1) contrast(1.06) brightness(${1 + 0.04 * Math.sin(frame / 17)})`,
        }}
      />
    </AbsoluteFill>
  );
};

const Particles: React.FC<{seed: number; rain: boolean}> = ({seed, rain}) => {
  const frame = useCurrentFrame();
  const n = rain ? 90 : 28;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {new Array(n).fill(0).map((_, i) => {
        const r = (k: string) => random(`${seed}-${i}-${k}`);
        if (rain) {
          const speed = 38 + r('v') * 20;
          const y = ((r('y') * 2200 + frame * speed) % 2200) - 200;
          const x = r('x') * 1180 - 50 + y * 0.12;
          return <div key={i} style={{position: 'absolute', left: x, top: y, width: 3, height: 70 + r('h') * 50,
            background: 'linear-gradient(transparent, rgba(200,220,255,0.55))', transform: 'rotate(-7deg)'}} />;
        }
        const size = 6 + r('s') * 22;
        const x = (r('x') * 1080 + Math.sin(frame / (40 + r('f') * 40) + i) * 40) % 1080;
        const y = ((r('y') * 2000 - frame * (0.6 + r('v') * 1.4)) % 2000 + 2000) % 2000;
        const o = 0.15 + 0.35 * (0.5 + 0.5 * Math.sin(frame / 15 + i));
        return <div key={i} style={{position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,220,150,0.9), rgba(255,200,120,0) 70%)', opacity: o, filter: 'blur(1px)'}} />;
      })}
    </AbsoluteFill>
  );
};

const Grain: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: 0.09, mixBlendMode: 'overlay', pointerEvents: 'none'}}>
      <svg width="100%" height="100%">
        <filter id="g">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={frame % 30} />
        </filter>
        <rect width="100%" height="100%" filter="url(#g)" />
      </svg>
    </AbsoluteFill>
  );
};

export const StoryOverlay: React.FC<{index: number; frames: number; fx: string[]}> = ({index, fx}) => {
  const frame = useCurrentFrame();
  const flash = fx.includes('flash') ? interpolate(frame, [0, 3, 14], [0, 0.9, 0], {extrapolateRight: 'clamp'}) : 0;
  const vig = 0.55 + 0.08 * Math.sin(frame / 20);
  const enter = interpolate(frame, [0, 10], [1, 0], {extrapolateRight: 'clamp'});
  return (
    <>
      <Particles seed={index} rain={fx.includes('rain')} />
      <Grain />
      <AbsoluteFill style={{background: `radial-gradient(ellipse at 50% 40%, rgba(0,0,0,0) 45%, rgba(0,0,0,${vig}) 100%)`}} />
      <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0) 25%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.8) 100%)'}} />
      {index > 0 ? <AbsoluteFill style={{backgroundColor: '#000', opacity: enter}} /> : null}
      {flash ? <AbsoluteFill style={{backgroundColor: '#fff', opacity: flash}} /> : null}
    </>
  );
};
