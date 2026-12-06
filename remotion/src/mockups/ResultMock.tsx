import React from 'react';
import { C } from '../constants';
import { Icon } from '../components/Icon';

const LISTINGS = [
  { src: 'P3', color: C.coral, title: 'Casio G-Shock GA-2100 black', meta: 'Pazar3 · 3 days ago', price: '4,800 MKD' },
  { src: 'R5', color: '#3D6FD9', title: 'G-Shock GA-2100, original box', meta: 'Reklama5 · 9 days ago', price: '5,200 MKD' },
  { src: 'P3', color: C.coral, title: 'GA-2100 replacement strap', meta: 'Accessory, not the same item', price: '900 MKD', rejected: true },
];

export const ResultMock: React.FC<{ card: number; rows: number[]; reject: number }> = ({ card, rows, reject }) => (
  <div style={{ position: 'absolute', inset: 0, padding: '70px 20px 0' }}>
    <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
      <div style={{ width: 76, height: 76, borderRadius: 22, background: '#2A302E', display: 'grid', placeItems: 'center' }}>
        <Icon name="watch" size={44} color="#E8EDE9" />
      </div>
      <div>
        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 2, color: C.teal }}>OUR RECOMMENDATION</div>
        <div style={{ fontSize: 36, fontWeight: 800, color: C.ink, letterSpacing: -1, lineHeight: 1.05 }}>Sell</div>
        <div style={{ fontSize: 14, color: C.muted }}>Casio G-Shock GA-2100</div>
      </div>
    </div>
    <div style={{
      marginTop: 18, borderRadius: 24, background: C.lime, padding: '18px 20px', opacity: Math.min(1, card),
      transform: `scale(${0.94 + 0.06 * Math.min(1, card)})`,
    }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, letterSpacing: 1, color: '#fff', background: C.teal, borderRadius: 999, padding: '6px 11px' }}>
        <Icon name="tag" size={14} color="#fff" stroke={2.2} /> LOCAL-LISTING ESTIMATE
      </div>
      <div style={{ fontSize: 36, fontWeight: 800, color: C.ink, marginTop: 12, letterSpacing: -1 }}>4,200–5,400 MKD</div>
      <div style={{ fontSize: 13, color: C.ink, opacity: 0.75, marginTop: 6, lineHeight: 1.35 }}>Medium confidence. Asking prices are not confirmed sales.</div>
    </div>
    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20, fontSize: 12, fontWeight: 800, letterSpacing: 1.6, color: C.teal }}>
      <span>COMPARED WITH REAL LISTINGS</span><span style={{ color: C.muted, letterSpacing: 0 }}>2 used</span>
    </div>
    <div style={{ marginTop: 8 }}>
      {LISTINGS.map((l, i) => {
        const p = Math.min(1, rows[i] ?? 0);
        const out = l.rejected ? Math.min(1, reject) : 0;
        return (
          <div key={l.title} style={{
            display: 'flex', alignItems: 'center', gap: 12, padding: '12px 4px', borderTop: `1px solid ${C.line}`,
            opacity: p * (1 - out * 0.55), transform: `translateX(${(1 - p) * 40}px)`,
          }}>
            <div style={{ width: 40, height: 40, borderRadius: 12, background: l.color, color: '#fff', fontWeight: 800, fontSize: 14, display: 'grid', placeItems: 'center' }}>{l.src}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: C.ink, textDecoration: out > 0.5 ? 'line-through' : 'none' }}>{l.title}</div>
              <div style={{ fontSize: 12, color: out > 0.5 ? C.error : C.muted, fontWeight: out > 0.5 ? 700 : 500 }}>{out > 0.5 ? 'Rejected: accessory, not the same item' : l.meta}</div>
            </div>
            <div style={{ fontSize: 14, fontWeight: 800, color: C.ink, textDecoration: out > 0.5 ? 'line-through' : 'none' }}>{l.price}</div>
          </div>
        );
      })}
    </div>
  </div>
);
