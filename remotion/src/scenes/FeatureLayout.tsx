import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { DeviceFrame } from '../components/DeviceFrame';
import { GradientBackground } from '../components/GradientBackground';

/** Journey layout: narrative text on the left, the phone on the right. */
export const FeatureLayout: React.FC<{ phoneIn: number; phone: React.ReactNode; phoneDark?: boolean; children: React.ReactNode }> = ({
  phoneIn, phone, phoneDark, children,
}) => (
  <AbsoluteFill>
    <GradientBackground variant="light" />
    <div style={{ position: 'absolute', left: 150, top: 0, bottom: 120, width: 860, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 28 }}>
      {children}
    </div>
    <div style={{
      position: 'absolute', left: 1230, top: 72, transformOrigin: 'top left',
      transform: `translateY(${interpolate(phoneIn, [0, 1], [180, 0])}px) scale(0.92) rotate(${interpolate(phoneIn, [0, 1], [4, 0])}deg)`,
      opacity: Math.min(1, phoneIn * 1.5),
    }}>
      <DeviceFrame dark={phoneDark}>{phone}</DeviceFrame>
    </div>
  </AbsoluteFill>
);
