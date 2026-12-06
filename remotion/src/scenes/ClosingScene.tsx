import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { C, useVO } from '../constants';
import { fontFamily } from '../fonts';
import { GradientBackground } from '../components/GradientBackground';
import { Icon } from '../components/Icon';
import { Reveal, VrediLogo } from '../components/Text';

const STEPS = ['Photo', 'Identify', 'Research', 'Validate listings', 'Price', 'Decide', 'Route'];
const BADGES = ['Expo · React Native', 'FastAPI', 'OpenAI tool calls', '171 cached listings', '8 verified destinations'];

export const ClosingScene: React.FC = () => {
  const { at, enter, t } = useVO('closing');
  const tagline = at('don');
  const out = interpolate(t, [tagline - 0.4, tagline], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const stepsP = interpolate(t, [at('identity') - 0.2, at('explicit') + 0.6], [0, STEPS.length], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const end = enter(tagline, 12);
  const end2 = enter(at('see'), 12);
  return (
    <AbsoluteFill style={{ fontFamily }}>
      <GradientBackground variant="night" />
      <AbsoluteFill style={{ opacity: out, alignItems: 'center', justifyContent: 'center', gap: 60, paddingBottom: 120 }}>
        <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 4, color: C.lime, textTransform: 'uppercase' }}>Behind one photo</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {STEPS.map((s, i) => {
            const p = Math.max(0, Math.min(1, stepsP - i));
            return (
              <React.Fragment key={s}>
                <div style={{
                  opacity: p, transform: `translateY(${(1 - p) * 20}px)`, padding: '20px 24px', borderRadius: 20,
                  background: i === 3 ? C.lime : 'rgba(255,255,255,0.08)', color: i === 3 ? C.ink : '#fff',
                  border: '1.5px solid rgba(255,255,255,0.14)', fontSize: 28, fontWeight: 700,
                }}>{s}</div>
                {i < STEPS.length - 1 && <div style={{ opacity: p }}><Icon name="arrow" size={28} color={C.paleText} /></div>}
              </React.Fragment>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 16 }}>
          {BADGES.map((b, i) => (
            <Reveal key={b} p={enter(at('explicit') + i * 0.12)}>
              <div style={{ fontSize: 24, fontWeight: 700, color: C.paleText, padding: '10px 20px', borderRadius: 999, border: '1.5px solid rgba(196,210,204,0.35)' }}>{b}</div>
            </Reveal>
          ))}
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 50, paddingBottom: 60 }}>
        <div style={{ textAlign: 'center' }}>
          <Reveal p={end}><div style={{ fontSize: 120, fontWeight: 800, color: '#fff', letterSpacing: -4.5, lineHeight: 1.02 }}>Don’t throw it away.</div></Reveal>
          <Reveal p={end2}><div style={{ fontSize: 120, fontWeight: 800, color: C.lime, letterSpacing: -4.5, lineHeight: 1.02 }}>See what it’s worth.</div></Reveal>
        </div>
        <Reveal p={enter(at('worth') + 0.4)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 30 }}>
            <VrediLogo size={72} color="#fff" />
            <span style={{ fontSize: 26, color: C.paleText, fontWeight: 600 }}>AI Student Hackathon · AI Tech Summit “Filip Avramchev” 2026</span>
          </div>
        </Reveal>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
