// The film: real takes of the app, cropped to what matters, with type, the timeline graphic and sound.
// Every product screen comes from a recorded take. Nothing here draws a picture of the app.
import React from 'react';
import {
  AbsoluteFill, Audio, Easing, Freeze, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig,
} from 'remotion';
import plan from '../public/plan.json';

const NAVY = '#0B1B33';
const INK = '#F4F7FB';
const ACCENT = '#FFB454';
const FONT = '"Segoe UI", Inter, system-ui, sans-serif';

type PaneSpec = {x: number; y: number; w: number; h: number; dx: number; dy: number; dw: number; dh: number};
type Part = {start: number; frames: number; panes: PaneSpec[]};
type Scene = {n: number; from: number; frames: number; audio: string; take: string | null; parts: Part[]; shortened: boolean; kicker: string; note: string};

const Backdrop: React.FC = () => {
  const f = useCurrentFrame();
  const x = 30 + 20 * Math.sin(f / 240);
  const y = 25 + 15 * Math.cos(f / 300);
  return <AbsoluteFill style={{background: `radial-gradient(1400px 900px at ${x}% ${y}%, #1D3D6B 0%, ${NAVY} 60%, #060E1C 100%)`}} />;
};

// Large type that rises in and settles.
const Line: React.FC<{text: string; delay?: number; size?: number; color?: string}> = ({text, delay = 0, size = 92, color = INK}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: f - delay, fps, config: {damping: 200}});
  return (
    <div style={{fontFamily: FONT, fontWeight: 700, fontSize: size, color, letterSpacing: -1.5, opacity: s, transform: `translateY(${(1 - s) * 34}px)`, textAlign: 'center', lineHeight: 1.15}}>
      {text}
    </div>
  );
};

const Tag: React.FC<{text: string}> = ({text}) => (
  <div style={{position: 'absolute', left: 60, bottom: 26, fontFamily: FONT, fontSize: 22, fontWeight: 600, color: INK, opacity: 0.85, letterSpacing: 0.3}}>{text}</div>
);

const ColdOpen: React.FC = () => {
  const f = useCurrentFrame();
  const out = interpolate(f, [plan.openFrames - 15, plan.openFrames], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{background: '#000', justifyContent: 'center', alignItems: 'center', gap: 30, opacity: out}}>
      <Line text="3,100 customers charged twice." size={96} />
      <Line text="Everyone approved it." delay={60} size={70} color={ACCENT} />
      <Tag text="Sample data" />
    </AbsoluteFill>
  );
};

// One crop of the take, placed on the film. The whole take is scaled and shifted, so the footage itself is untouched.
const Pane: React.FC<{spec: PaneSpec; src: string; startFrom: number}> = ({spec, src, startFrom}) => {
  const scale = spec.dw / spec.w;
  return (
    <div style={{position: 'absolute', left: spec.dx, top: spec.dy, width: spec.dw, height: spec.dh, overflow: 'hidden', borderRadius: 14, background: '#fff', boxShadow: '0 30px 90px rgba(0,0,0,.5)'}}>
      <OffthreadVideo src={src} startFrom={startFrom} muted style={{position: 'absolute', width: 1920 * scale, height: 1080 * scale, left: -spec.x * scale, top: -spec.y * scale, maxWidth: 'none'}} />
    </div>
  );
};

// The recorded take, in order, cutting only the marked waits. If a take runs short, its last frame holds.
const Footage: React.FC<{scene: Scene}> = ({scene}) => {
  let at = 0;
  const used = scene.parts.reduce((a, p) => a + p.frames, 0);
  const src = staticFile(`${scene.take}.mp4`);
  const last = scene.parts[scene.parts.length - 1];
  const items = scene.parts.map((p, i) => {
    const el = (
      <Sequence key={i} from={at} durationInFrames={p.frames}>
        {p.panes.map((spec) => <Pane key={spec.dx} spec={spec} src={src} startFrom={p.start} />)}
      </Sequence>
    );
    at += p.frames;
    return el;
  });
  return (
    <>
      {items}
      {used < scene.frames && (
        <Sequence from={used} durationInFrames={scene.frames - used}>
          <Freeze frame={0}>
            <>{last.panes.map((spec) => <Pane key={spec.dx} spec={spec} src={src} startFrom={last.start + last.frames - 1} />)}</>
          </Freeze>
        </Sequence>
      )}
    </>
  );
};

const Window: React.FC<{scene: Scene}> = ({scene}) => (
  <AbsoluteFill>
    <Footage scene={scene} />
    <Tag text={scene.shortened ? 'Sample data  ·  agent wait shortened' : 'Sample data'} />
    {scene.note && <div style={{position: 'absolute', left: 110, top: 250, fontFamily: FONT, fontSize: 40, fontWeight: 700, color: INK}}>{scene.note}</div>}
    <div style={{position: 'absolute', right: 60, bottom: 24, fontFamily: FONT, fontSize: 24, fontWeight: 700, color: ACCENT, letterSpacing: 2.5}}>{scene.kicker}</div>
  </AbsoluteFill>
);

// A diagram of the story, not a picture of the app. It runs backward, then gives way to the real slider.
const STOPS = [
  {when: 'Nov 2025', what: 'A warning', x: 200},
  {when: 'Feb 2026', what: 'Another warning', x: 660},
  {when: 'May 14, 2026', what: 'Approved', x: 1120},
  {when: 'Aug 2026', what: 'Charged twice', x: 1580},
];

const Timeline: React.FC<{frames: number}> = ({frames}) => {
  const f = useCurrentFrame();
  const appear = interpolate(f, [0, 8], [0, 1], {extrapolateRight: 'clamp'});
  const leave = interpolate(f, [frames - 6, frames], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const head = interpolate(f, [30, frames - 30], [1580, 1120], {easing: Easing.bezier(0.6, 0, 0.2, 1), extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{background: '#060E1C', opacity: appear * leave, fontFamily: FONT}}>
      <div style={{position: 'absolute', top: 540, left: 200, width: 1380, height: 6, background: 'rgba(255,255,255,.22)', borderRadius: 3}} />
      <div style={{position: 'absolute', top: 540, left: 200, width: head - 200, height: 6, background: ACCENT, borderRadius: 3}} />
      {STOPS.map((s) => {
        const faded = s.x > head + 1;
        return (
          <div key={s.when} style={{position: 'absolute', left: s.x - 170, width: 340, top: 400, textAlign: 'center', opacity: faded ? 0.18 : 1}}>
            <div style={{fontSize: 34, fontWeight: 700, color: INK}}>{s.when}</div>
            <div style={{fontSize: 28, color: '#B9C6D8', marginTop: 8}}>{s.what}</div>
            <div style={{margin: '42px auto 0', width: 26, height: 26, borderRadius: 13, background: s.x <= head + 1 ? ACCENT : '#3B4A61'}} />
          </div>
        );
      })}
      <div style={{position: 'absolute', left: head - 3, top: 480, width: 6, height: 130, background: INK, borderRadius: 3, boxShadow: `0 0 24px ${ACCENT}`}} />
    </AbsoluteFill>
  );
};

const Close: React.FC = () => (
  <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', gap: 26}}>
    <Backdrop />
    <Line text="Knew Then" size={140} />
    <Line text="Ask before you decide." delay={25} size={56} color={ACCENT} />
    <div style={{position: 'absolute', bottom: 80}}><Line text="Built on Forge. AI through Rovo." delay={55} size={32} color="#B9C6D8" /></div>
  </AbsoluteFill>
);

export const Film: React.FC = () => {
  const scenes = plan.scenes as Scene[];
  const f = useCurrentFrame();
  // Music sits under the voice, and comes up alone at the open and the close.
  const lastStart = scenes[scenes.length - 1].from;
  const music = interpolate(f, [0, plan.openFrames, plan.openFrames + 30, lastStart, lastStart + 40, plan.totalFrames - 90, plan.totalFrames], [0.32, 0.32, 0.1, 0.1, 0.18, 0.18, 0], {extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{background: NAVY}}>
      <Backdrop />
      {(plan as {music?: boolean}).music !== false && <Audio src={staticFile('music.mp3')} volume={music} />}
      <Sequence durationInFrames={plan.openFrames}><ColdOpen /></Sequence>
      {scenes.map((s) => (
        <Sequence key={s.n} from={s.from} durationInFrames={s.frames}>
          <Audio src={staticFile(s.audio)} />
          {s.take ? <Window scene={s} /> : <Close />}
          {s.n === 2 && <Sequence durationInFrames={plan.timelineFrames}><Timeline frames={plan.timelineFrames} /></Sequence>}
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
