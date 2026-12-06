import React from 'react';
import { Composition } from 'remotion';
import { DemoVideo } from './DemoVideo';
import { FPS, HEIGHT, TOTAL_FRAMES, WIDTH } from './constants';

export const RemotionRoot: React.FC = () => (
  <Composition id="VrediDemo" component={DemoVideo} durationInFrames={TOTAL_FRAMES} fps={FPS} width={WIDTH} height={HEIGHT} />
);
