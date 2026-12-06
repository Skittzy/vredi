import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { C, CROSSFADE, FPS, LEAD, SCENES, SceneId } from './constants';
import { SyncedCaption } from './components/SyncedCaption';
import { AskScene } from './scenes/AskScene';
import { ClosingScene } from './scenes/ClosingScene';
import { HookScene } from './scenes/HookScene';
import { PriceScene } from './scenes/PriceScene';
import { ProblemScene } from './scenes/ProblemScene';
import { RouteScene } from './scenes/RouteScene';
import { SnapScene } from './scenes/SnapScene';
import { TurnScene } from './scenes/TurnScene';

const COMPONENTS: Record<SceneId, React.FC> = {
  hook: HookScene, problem: ProblemScene, turn: TurnScene, snap: SnapScene,
  ask: AskScene, price: PriceScene, route: RouteScene, closing: ClosingScene,
};

const FADE = Math.round(CROSSFADE * FPS);

const SceneFade: React.FC<{ duration: number; first: boolean; last: boolean; children: React.ReactNode }> = ({ duration, first, last, children }) => {
  const frame = useCurrentFrame();
  const fadeIn = first ? 1 : interpolate(frame, [0, FADE], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = last ? 1 : interpolate(frame, [duration - FADE, duration], [1, 0], { extrapolateLeft: 'clamp' });
  return <AbsoluteFill style={{ opacity: Math.min(fadeIn, fadeOut) }}>{children}</AbsoluteFill>;
};

export const DemoVideo: React.FC = () => (
  <AbsoluteFill style={{ background: C.night }}>
    {SCENES.map((scene, i) => {
      const Scene = COMPONENTS[scene.id];
      return (
        <Sequence key={scene.id} from={scene.from} durationInFrames={scene.durationInFrames} name={scene.id}>
          <SceneFade duration={scene.durationInFrames} first={i === 0} last={i === SCENES.length - 1}>
            <Scene />
            <SyncedCaption scene={scene.id} />
          </SceneFade>
          <Sequence from={Math.round(LEAD * FPS)} layout="none">
            <Audio src={staticFile(`audio/${scene.id}.mp3`)} />
          </Sequence>
        </Sequence>
      );
    })}
  </AbsoluteFill>
);
