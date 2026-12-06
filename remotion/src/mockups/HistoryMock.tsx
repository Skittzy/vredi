import React from 'react';
import { C } from '../constants';
import { Icon, IconName } from '../components/Icon';

const ITEMS: { icon: IconName; name: string; meta: string; status: string; bg: string }[] = [
  { icon: 'watch', name: 'Casio G-Shock GA-2100', meta: 'Sell · today', status: 'Sold', bg: C.lime },
  { icon: 'chair', name: 'Wooden chairs', meta: 'Give · yesterday', status: 'Given away', bg: C.mint },
  { icon: 'recycle', name: 'Plastic bottle', meta: 'Recycle · 2 days ago', status: 'Recycled', bg: C.sage },
  { icon: 'coffee', name: 'Coffee machine', meta: 'Sell · last week', status: 'No decision', bg: C.surface },
];

export const HistoryMock: React.FC<{ rows: number }> = ({ rows }) => (
  <div style={{ position: 'absolute', inset: 0, padding: '70px 20px 0' }}>
    <div style={{ fontSize: 30, fontWeight: 800, color: C.ink, letterSpacing: -0.6 }}>Previous checks</div>
    <div style={{ fontSize: 14, color: C.muted, marginTop: 6 }}>Photos and completed checks are saved on this device.</div>
    <div style={{ height: 44, borderRadius: 14, background: C.surface, display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px', color: C.muted, fontSize: 14, marginTop: 16 }}>
      <Icon name="search" size={18} color={C.muted} /> Search saved items
    </div>
    <div style={{ marginTop: 12 }}>
      {ITEMS.map((it, i) => {
        const p = Math.max(0, Math.min(1, rows * ITEMS.length - i));
        return (
          <div key={it.name} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 2px', borderBottom: `1px solid ${C.line}`, opacity: p, transform: `translateY(${(1 - p) * 16}px)` }}>
            <div style={{ width: 52, height: 52, borderRadius: 16, background: '#2A302E', display: 'grid', placeItems: 'center' }}>
              <Icon name={it.icon} size={28} color="#E8EDE9" />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: C.ink }}>{it.name}</div>
              <div style={{ fontSize: 13, color: C.muted }}>{it.meta}</div>
            </div>
            <div style={{ fontSize: 12, fontWeight: 800, color: C.ink, background: it.bg, borderRadius: 999, padding: '6px 10px' }}>{it.status}</div>
          </div>
        );
      })}
    </div>
    <div style={{ position: 'absolute', left: 20, right: 20, bottom: 26, height: 70, borderRadius: 26, background: '#fff', boxShadow: '0 8px 18px rgba(16,42,36,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'space-around' }}>
      {([['home', 'Home'], ['camera', 'Camera'], ['list', 'History']] as const).map(([ic, label]) => (
        <div key={label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, color: label === 'History' ? C.teal : C.muted, fontSize: 12, fontWeight: 700 }}>
          <Icon name={ic} size={24} color={label === 'History' ? C.teal : C.muted} />{label}
        </div>
      ))}
    </div>
  </div>
);
