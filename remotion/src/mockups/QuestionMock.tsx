import React from 'react';
import { C } from '../constants';
import { Icon } from '../components/Icon';

const CANDIDATES = [
  { name: 'Casio G-Shock GA-2100', source: 'Source: manufacturer page' },
  { name: 'Casio G-Shock GA-B2100', source: 'Source: retailer listing' },
];

export const QuestionMock: React.FC<{ cards: number[]; confirm: number; unknown: number }> = ({ cards, confirm, unknown }) => (
  <div style={{ position: 'absolute', inset: 0, padding: '74px 22px 0' }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <div style={{ width: 64, height: 64, borderRadius: 18, background: '#2A302E', display: 'grid', placeItems: 'center' }}>
        <Icon name="watch" size={38} color="#E8EDE9" />
      </div>
      <div style={{ fontSize: 14, fontWeight: 800, color: C.teal, background: C.mint, padding: '7px 12px', borderRadius: 999 }}>Question 1 of 2</div>
    </div>
    <div style={{ fontSize: 30, fontWeight: 800, color: C.ink, marginTop: 22, letterSpacing: -0.6, lineHeight: 1.1 }}>Which model is it?</div>
    <div style={{ fontSize: 15, color: C.muted, marginTop: 8, lineHeight: 1.4 }}>Your answer may change the recommendation and estimated price.</div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 20 }}>
      {CANDIDATES.map((c, i) => {
        const chosen = i === 0 && confirm > 0.5;
        return (
          <div key={c.name} style={{
            opacity: Math.min(1, cards[i]), transform: `translateY(${(1 - cards[i]) * 20}px)`,
            borderRadius: 18, padding: '14px 16px', background: chosen ? C.ink : C.surface,
            border: `2px solid ${chosen ? C.ink : 'transparent'}`, display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: chosen ? '#fff' : C.ink }}>{c.name}</div>
              <div style={{ fontSize: 13, color: chosen ? C.paleText : C.muted, marginTop: 3 }}>{c.source}</div>
            </div>
            <div style={{ width: 28, height: 28, borderRadius: 14, border: `2px solid ${chosen ? C.lime : C.line}`, background: chosen ? C.lime : 'transparent', display: 'grid', placeItems: 'center' }}>
              {chosen && <Icon name="check" size={18} color={C.ink} stroke={3} />}
            </div>
          </div>
        );
      })}
    </div>
    <div style={{ display: 'flex', gap: 10, marginTop: 14, opacity: Math.min(1, cards[1] ?? 0) }}>
      <div style={{ flex: 1, height: 50, borderRadius: 16, border: `1.5px solid ${C.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 14, fontWeight: 700, color: C.ink }}>
        <Icon name="camera" size={18} color={C.teal} /> Photograph the label
      </div>
      <div style={{
        width: 128, height: 50, borderRadius: 16, display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 800,
        background: unknown > 0.5 ? C.lime : 'transparent', border: `1.5px solid ${unknown > 0.5 ? C.lime : C.line}`, color: C.ink,
        transform: `scale(${1 + Math.sin(Math.min(1, unknown) * Math.PI) * 0.08})`,
      }}>
        I don’t know
      </div>
    </div>
    <div style={{ marginTop: 18, borderRadius: 16, background: '#fff', border: `1.5px solid ${C.line}`, padding: '14px 16px', fontSize: 15, color: C.muted, opacity: Math.min(1, cards[1] ?? 0) }}>
      Or write a short answer
    </div>
  </div>
);
