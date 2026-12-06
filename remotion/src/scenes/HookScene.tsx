import React from 'react';
import { AbsoluteFill } from 'remotion';
import { C, useVO } from '../constants';
import { fontFamily } from '../fonts';
import { GradientBackground } from '../components/GradientBackground';
import { Icon, IconName } from '../components/Icon';
import { Reveal } from '../components/Text';

const OBJECTS: { icon: IconName; x: number; y: number; r: number; word: string }[] = [
  { icon: 'watch', x: 1270, y: 170, r: -8, word: 'watch' },
  { icon: 'chair', x: 1500, y: 430, r: 6, word: 'chairs' },
  { icon: 'coffee', x: 1220, y: 640, r: -4, word: 'worth' },
];

export const HookScene: React.FC = () => {
  const { at, enter, frame } = useVO('hook');
  const lines = [
    { text: 'A watch in a drawer.', p: enter(at('a'), 20) },
    { text: 'Chairs in the basement.', p: enter(at('chairs'), 20) },
  ];
  const q = enter(at('is'), 20);
  const worth = enter(at('worth'), 12);
  return (
    <AbsoluteFill style={{ fontFamily }}>
      <GradientBackground variant="night" />
      <div style={{ position: 'absolute', left: 150, top: 250, width: 1000 }}>
        {lines.map((l) => (
          <Reveal key={l.text} p={l.p}>
            <div style={{ fontSize: 76, fontWeight: 800, letterSpacing: -2.5, color: C.paleText, lineHeight: 1.15 }}>{l.text}</div>
          </Reveal>
        ))}
        <Reveal p={q} style={{ marginTop: 34 }}>
          <div style={{ fontSize: 104, fontWeight: 800, letterSpacing: -4, color: '#fff', lineHeight: 1.02, transform: `scale(${1 + Math.sin(worth * Math.PI) * 0.03})`, transformOrigin: 'left center' }}>
            Worth something<span style={{ color: C.lime }}>…</span>
            <br />or just in the way?
          </div>
        </Reveal>
      </div>
      {OBJECTS.map((o, i) => {
        const p = enter(at(o.word), 14);
        const bob = Math.sin((frame + i * 20) / 22) * 10;
        return (
          <div key={o.icon} style={{
            position: 'absolute', left: o.x, top: o.y + bob, opacity: Math.min(1, p),
            transform: `scale(${0.6 + 0.4 * p}) rotate(${o.r}deg)`,
          }}>
            <div style={{ width: 210, height: 210, borderRadius: 48, background: 'rgba(255,255,255,0.06)', border: '1.5px solid rgba(255,255,255,0.12)', display: 'grid', placeItems: 'center' }}>
              <Icon name={o.icon} size={120} color="#E8EDE9" stroke={1.3} />
            </div>
            <div style={{ position: 'absolute', right: -26, top: -22, background: C.lime, color: C.ink, fontWeight: 800, fontSize: 30, padding: '8px 18px', borderRadius: 999, transform: 'rotate(8deg)' }}>? MKD</div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
