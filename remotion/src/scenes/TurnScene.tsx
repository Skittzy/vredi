import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { C, useVO } from '../constants';
import { fontFamily } from '../fonts';
import { GradientBackground } from '../components/GradientBackground';
import { Icon, IconName } from '../components/Icon';
import { Pill, Reveal, VrediLogo } from '../components/Text';

const ROUTES: { label: string; icon: IconName; bg: string; word: string }[] = [
  { label: 'Sell', icon: 'tag', bg: C.lime, word: 'sell' },
  { label: 'Give away', icon: 'heart', bg: C.mint, word: 'give' },
  { label: 'Recycle', icon: 'recycle', bg: C.sage, word: 'recycle' },
];

export const TurnScene: React.FC = () => {
  const { at, enter, t } = useVO('turn');
  const logo = enter(at('vredi'), 10);
  const light = interpolate(t, [at('meet') - 0.2, at('vredi') + 0.2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const sub = enter(at('one'));
  return (
    <AbsoluteFill style={{ fontFamily }}>
      <GradientBackground variant="night" />
      <AbsoluteFill style={{ opacity: light }}><GradientBackground variant="light" /></AbsoluteFill>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 44, paddingBottom: 90 }}>
        <Reveal p={enter(at('meet'))} dy={10}>
          <div style={{ fontSize: 34, fontWeight: 700, color: C.teal, letterSpacing: 4, textTransform: 'uppercase' }}>Meet</div>
        </Reveal>
        <div style={{ transform: `scale(${0.7 + 0.3 * logo})`, opacity: Math.min(1, logo) }}>
          <VrediLogo size={150} />
        </div>
        <Reveal p={sub}>
          <div style={{ fontSize: 50, fontWeight: 700, color: C.ink, letterSpacing: -1 }}>One photo. A clear next step.</div>
        </Reveal>
        <div style={{ display: 'flex', gap: 24 }}>
          {ROUTES.map((r) => {
            const p = enter(at(r.word), 12);
            return (
              <Reveal key={r.label} p={p} dy={30}>
                <Pill bg={r.bg} size={34} style={{ transform: `scale(${0.85 + 0.15 * Math.min(1, p)})` }}>
                  <Icon name={r.icon} size={34} color={C.ink} stroke={2.2} />{r.label}
                </Pill>
              </Reveal>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
