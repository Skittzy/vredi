import React from 'react';
import { C } from '../constants';
import { Icon } from '../components/Icon';

const PINS = [
  { x: 90, y: 250, c: C.teal }, { x: 250, y: 190, c: C.teal }, { x: 300, y: 330, c: '#3D6FD9' },
  { x: 150, y: 400, c: C.teal }, { x: 60, y: 520, c: '#3D6FD9' }, { x: 280, y: 480, c: C.teal },
];

export const MapMock: React.FC<{ pins: number; card: number }> = ({ pins, card }) => (
  <div style={{ position: 'absolute', inset: 0, background: '#E8EBE3' }}>
    <svg width="390" height="844" style={{ position: 'absolute', inset: 0 }}>
      <path d="M-20 300 C 100 280, 200 360, 420 320" stroke="#A9CFE0" strokeWidth="26" fill="none" />
      {[
        'M0 150 L390 210', 'M40 0 L120 844', 'M260 0 L210 844', 'M0 460 L390 420', 'M0 620 L390 700', 'M330 0 L390 400',
      ].map((d) => <path key={d} d={d} stroke="#fff" strokeWidth="11" fill="none" />)}
      {['M0 380 L390 360', 'M180 0 L160 844', 'M0 540 L390 560'].map((d) => <path key={d} d={d} stroke="#fff" strokeWidth="5" fill="none" />)}
      <rect x="200" y="560" width="90" height="70" rx="10" fill="#CFE3C9" />
      <rect x="60" y="80" width="70" height="50" rx="10" fill="#CFE3C9" />
    </svg>
    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: '62px 16px 14px', background: 'rgba(245,244,238,0.95)', borderRadius: '0 0 24px 24px' }}>
      <div style={{ height: 44, borderRadius: 14, background: '#fff', display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px', color: C.muted, fontSize: 14 }}>
        <Icon name="search" size={18} color={C.muted} /> Search locations
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        {['All', 'Electronics', 'Batteries', 'Packaging'].map((f, i) => (
          <div key={f} style={{ fontSize: 13, fontWeight: 700, padding: '7px 11px', borderRadius: 999, background: i === 1 ? C.ink : '#fff', color: i === 1 ? '#fff' : C.ink }}>{f}</div>
        ))}
      </div>
    </div>
    {PINS.map((p, i) => {
      const s = Math.max(0, Math.min(1, pins * PINS.length - i));
      return (
        <div key={i} style={{ position: 'absolute', left: p.x, top: p.y + 60, transform: `translate(-50%,-100%) scale(${s})`, transformOrigin: 'bottom center' }}>
          <Icon name="pin" size={34} color="#fff" fill={p.c} stroke={1.6} />
        </div>
      );
    })}
    <div style={{
      position: 'absolute', left: 12, right: 12, bottom: 22, borderRadius: 24, background: C.canvas, padding: 16,
      boxShadow: '0 12px 28px rgba(16,42,36,0.2)', transform: `translateY(${(1 - card) * 240}px)`,
    }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <div style={{ width: 46, height: 46, borderRadius: 14, background: C.mint, display: 'grid', placeItems: 'center' }}>
          <Icon name="recycle" size={26} color={C.teal} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 17, fontWeight: 800, color: C.ink }}>Ekon Elektron</div>
          <div style={{ fontSize: 13, color: C.muted }}>Recycler · electronics, appliances, batteries</div>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 12, fontSize: 13, fontWeight: 800, color: C.teal }}>
        <Icon name="check" size={16} color={C.teal} stroke={2.6} /> Verified by phone · 20 Sep 2026
      </div>
      <div style={{ marginTop: 12, height: 46, borderRadius: 14, background: C.ink, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 15 }}>Directions</div>
    </div>
  </div>
);
