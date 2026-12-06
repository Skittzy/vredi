import React from 'react';
import { interpolate } from 'remotion';
import { C, useVO } from '../constants';
import { fontFamily } from '../fonts';
import { Headline, Kicker, Reveal } from '../components/Text';
import { HistoryMock } from '../mockups/HistoryMock';
import { MapMock } from '../mockups/MapMock';
import { FeatureLayout } from './FeatureLayout';

const Stat: React.FC<{ value: string; label: string; p: number }> = ({ value, label, p }) => (
  <Reveal p={p}>
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 18, fontFamily }}>
      <span style={{ fontSize: 70, fontWeight: 800, color: C.teal, letterSpacing: -2 }}>{value}</span>
      <span style={{ fontSize: 30, fontWeight: 600, color: C.ink }}>{label}</span>
    </div>
  </Reveal>
);

export const RouteScene: React.FC = () => {
  const { at, enter, t } = useVO('route');
  const every = at('every');
  const swap = interpolate(t, [every - 0.3, every + 0.2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <FeatureLayout
      phoneIn={enter(-0.4)}
      phone={
        <>
          <div style={{ position: 'absolute', inset: 0, opacity: 1 - swap }}>
            <MapMock pins={interpolate(t, [at('points'), at('verified')], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} card={enter(at('verified'))} />
          </div>
          <div style={{ position: 'absolute', inset: 0, opacity: swap, background: C.canvas }}>
            <HistoryMock rows={interpolate(t, [every, every + 1.4], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
          </div>
        </>
      }
    >
      <Reveal p={enter(at('not'))}><Kicker>04 · Give, recycle, remember</Kicker></Reveal>
      <Reveal p={enter(at('not'))}><Headline>Not worth selling?<br />Still a next step.</Headline></Reveal>
      <Stat value="8" label="destinations verified by phone" p={enter(at('verified'))} />
      <Stat value="Map" label="of public recycling points" p={enter(at('nearest'))} />
      <Stat value="History" label="saved on your device" p={enter(every)} />
    </FeatureLayout>
  );
};
