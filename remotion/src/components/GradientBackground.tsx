import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C } from '../constants';

type Variant = 'night' | 'light' | 'alarm';

const PALETTES: Record<Variant, { base: string; orbA: string; orbB: string }> = {
  night: { base: C.night, orbA: 'rgba(0,127,110,0.38)', orbB: 'rgba(215,255,66,0.12)' },
  alarm: { base: C.night, orbA: 'rgba(243,109,89,0.28)', orbB: 'rgba(0,127,110,0.22)' },
  light: { base: C.canvas, orbA: 'rgba(216,244,232,0.95)', orbB: 'rgba(215,255,66,0.28)' },
};

/** Full-frame ground with two orbs drifting on slow sine paths. */
export const GradientBackground: React.FC<{ variant?: Variant }> = ({ variant = 'night' }) => {
  const frame = useCurrentFrame();
  const p = PALETTES[variant];
  const ax = 20 + Math.sin(frame / 90) * 8;
  const ay = 25 + Math.cos(frame / 110) * 10;
  const bx = 78 + Math.cos(frame / 100) * 7;
  const by = 72 + Math.sin(frame / 80) * 9;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at ${ax}% ${ay}%, ${p.orbA} 0%, transparent 42%),
          radial-gradient(circle at ${bx}% ${by}%, ${p.orbB} 0%, transparent 38%), ${p.base}`,
      }}
    />
  );
};
