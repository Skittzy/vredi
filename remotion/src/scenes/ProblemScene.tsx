import React from 'react';
import { AbsoluteFill } from 'remotion';
import { C, useVO } from '../constants';
import { fontFamily } from '../fonts';
import { GradientBackground } from '../components/GradientBackground';
import { Icon } from '../components/Icon';
import { Kicker, Reveal } from '../components/Text';

// English translations of the recorded interview answers in docs/interviews.md.
const QUOTES = [
  { text: '“I don’t want to throw them away, and some things I don’t know what to do with.”', who: 'Bozomir, 60, Aerodrom', word: 'i' },
  { text: '“I haven’t had the time to throw them away.”', who: 'Marina, 43, Kisela Voda', word: 'just' },
];

const TABS = [
  { label: 'pazar3.mk · “old watch”', x: 1180, y: 190, r: -5 },
  { label: 'reklama5.mk · “chairs”', x: 1300, y: 320, r: 4 },
  { label: 'Where do old things go?', x: 1150, y: 450, r: -2 },
  { label: 'Is this worth anything?', x: 1330, y: 580, r: 6 },
];

export const ProblemScene: React.FC = () => {
  const { at, enter, frame } = useVO('problem');
  const head = enter(at('when'));
  const bin = enter(at('bin'), 9);
  return (
    <AbsoluteFill style={{ fontFamily }}>
      <GradientBackground variant="alarm" />
      <div style={{ position: 'absolute', left: 150, top: 150, width: 900 }}>
        <Reveal p={head}><Kicker color={C.coral}>What we heard</Kicker></Reveal>
        <Reveal p={head} style={{ marginTop: 18 }}>
          <div style={{ fontSize: 64, fontWeight: 800, color: '#fff', letterSpacing: -2 }}>We asked people in Skopje.</div>
        </Reveal>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 26, marginTop: 50 }}>
          {QUOTES.map((q) => {
            const p = enter(at(q.word));
            return (
              <Reveal key={q.who} p={p} dx={-40} dy={0}>
                <div style={{ borderLeft: `6px solid ${C.lime}`, padding: '10px 0 10px 30px' }}>
                  <div style={{ fontSize: 38, fontWeight: 700, color: '#fff', lineHeight: 1.25, letterSpacing: -0.5 }}>{q.text}</div>
                  <div style={{ fontSize: 24, fontWeight: 600, color: C.paleText, marginTop: 10 }}>{q.who}</div>
                </div>
              </Reveal>
            );
          })}
        </div>
        <Reveal p={enter(at('just'))} style={{ marginTop: 26 }}>
          <div style={{ fontSize: 19, color: 'rgba(196,210,204,0.7)' }}>Translated from recorded interviews · docs/interviews.md</div>
        </Reveal>
      </div>
      {TABS.map((tab, i) => {
        const p = enter(at('so') - 3.2 + i * 0.35, 11);
        const jitter = Math.sin(frame / 3 + i) * 2 * p;
        return (
          <div key={tab.label} style={{
            position: 'absolute', left: tab.x + jitter, top: tab.y, opacity: Math.min(1, p) * (1 - bin * 0.6),
            transform: `rotate(${tab.r}deg) scale(${(0.7 + 0.3 * p) * (1 - bin * 0.25)})`,
            width: 470, borderRadius: 18, background: '#1A2A26', border: '1.5px solid rgba(255,255,255,0.12)', overflow: 'hidden',
            boxShadow: '0 20px 40px rgba(0,0,0,0.35)',
          }}>
            <div style={{ display: 'flex', gap: 7, padding: '12px 16px', background: 'rgba(255,255,255,0.05)' }}>
              {['#F36D59', '#E8B84A', '#6BC46D'].map((c) => <span key={c} style={{ width: 12, height: 12, borderRadius: 6, background: c }} />)}
            </div>
            <div style={{ padding: '18px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 24, fontWeight: 700, color: '#E8EDE9' }}>{tab.label}</span>
              <span style={{ fontSize: 26, fontWeight: 800, color: C.coral }}>???</span>
            </div>
          </div>
        );
      })}
      <div style={{ position: 'absolute', left: 1470, top: 720, opacity: bin, transform: `scale(${0.5 + bin * 0.5})` }}>
        <div style={{ width: 150, height: 150, borderRadius: 75, background: 'rgba(243,109,89,0.18)', display: 'grid', placeItems: 'center' }}>
          <Icon name="bin" size={86} color={C.coral} stroke={1.6} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
