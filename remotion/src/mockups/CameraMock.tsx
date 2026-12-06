import React from 'react';
import { interpolate } from 'remotion';
import { C } from '../constants';
import { Icon } from '../components/Icon';

// A desk photo with three objects; the watch is the one the user taps.
const WATCH = { x: 118, y: 318, w: 150, h: 196 };

export const CameraMock: React.FC<{ tap: number; select: number; focus: number; sheet: number }> = ({ tap, select, focus, sheet }) => {
  const ripple = interpolate(tap, [0, 1], [0, 1], { extrapolateRight: 'clamp' });
  const pad = interpolate(select, [0, 1], [70, 14]);
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#071713' }}>
      {/* photo */}
      <div style={{ position: 'absolute', inset: '0 0 150px 0', background: 'linear-gradient(170deg,#6E5642 0%,#8C6E52 45%,#5A4533 100%)' }}>
        <div style={{ position: 'absolute', inset: 0, background: 'repeating-linear-gradient(100deg, rgba(255,255,255,0.04) 0 3px, transparent 3px 22px)' }} />
        {/* mug */}
        <div style={{ position: 'absolute', left: 250, top: 150, opacity: 1 - focus * 0.6, filter: `blur(${focus * 3}px)` }}>
          <div style={{ width: 92, height: 104, borderRadius: '10px 10px 26px 26px', background: '#E9E4DA', boxShadow: '0 16px 20px rgba(0,0,0,0.3)' }} />
          <div style={{ position: 'absolute', right: -28, top: 22, width: 38, height: 48, borderRadius: 20, border: '9px solid #E9E4DA' }} />
        </div>
        {/* keys */}
        <div style={{ position: 'absolute', left: 250, top: 560, opacity: 1 - focus * 0.6, filter: `blur(${focus * 3}px)`, transform: 'rotate(-18deg)' }}>
          <div style={{ width: 44, height: 44, borderRadius: 22, border: '6px solid #C9CDD0' }} />
          <div style={{ width: 86, height: 16, marginTop: -30, marginLeft: 34, borderRadius: 4, background: '#B8BEC2' }} />
        </div>
        {/* watch */}
        <div style={{ position: 'absolute', left: WATCH.x + 25, top: WATCH.y, width: 100, height: WATCH.h }}>
          <div style={{ position: 'absolute', left: 22, width: 56, height: WATCH.h, borderRadius: 16, background: '#1B1F1E' }} />
          <div style={{ position: 'absolute', top: 48, width: 100, height: 100, borderRadius: 26, background: '#2A302E', border: '6px solid #3A423F', boxShadow: '0 14px 24px rgba(0,0,0,0.4)' }}>
            <div style={{ position: 'absolute', inset: 10, borderRadius: 50, background: '#111514', border: '2px solid #4A5450' }} />
            <div style={{ position: 'absolute', left: 42, top: 18, width: 4, height: 28, background: '#E8EDE9', borderRadius: 2, transformOrigin: 'bottom', transform: 'rotate(40deg)' }} />
            <div style={{ position: 'absolute', left: 42, top: 26, width: 4, height: 20, background: C.lime, borderRadius: 2, transformOrigin: 'bottom', transform: 'rotate(-60deg)' }} />
          </div>
        </div>
        {/* tap ripple */}
        {tap > 0 && ripple < 1 && (
          <div style={{
            position: 'absolute', left: WATCH.x + 75 - 40, top: WATCH.y + 98 - 40, width: 80, height: 80, borderRadius: 40,
            border: '4px solid #fff', opacity: 1 - ripple, transform: `scale(${0.4 + ripple * 1.2})`,
          }} />
        )}
        {/* selection box */}
        {select > 0 && (
          <div style={{
            position: 'absolute', left: WATCH.x - pad, top: WATCH.y - pad, width: WATCH.w + pad * 2, height: WATCH.h + pad * 2,
            border: `4px solid ${C.lime}`, borderRadius: 22, opacity: Math.min(1, select),
            boxShadow: `0 0 0 2000px rgba(7,23,19,${0.42 * focus})`,
          }}>
            <div style={{ position: 'absolute', top: -38, left: 0, background: C.lime, color: C.ink, fontWeight: 800, fontSize: 16, padding: '6px 12px', borderRadius: 10 }}>
              Watch
            </div>
          </div>
        )}
      </div>
      {/* bottom sheet */}
      <div style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, height: 210, borderRadius: '28px 28px 0 0', background: C.canvas,
        padding: '22px 22px', transform: `translateY(${(1 - sheet) * 90}px)`,
      }}>
        <div style={{ fontSize: 19, fontWeight: 800, color: C.ink }}>Check this item?</div>
        <div style={{ fontSize: 14, color: C.muted, marginTop: 4 }}>Tap another object or use the whole photo.</div>
        <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
          <div style={{ flex: 1, height: 52, borderRadius: 16, background: C.ink, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontWeight: 800, fontSize: 16 }}>
            <Icon name="check" size={20} color={C.lime} stroke={2.6} /> Check the watch
          </div>
          <div style={{ width: 110, height: 52, borderRadius: 16, background: C.surface, color: C.ink, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 14 }}>
            Whole photo
          </div>
        </div>
      </div>
    </div>
  );
};
