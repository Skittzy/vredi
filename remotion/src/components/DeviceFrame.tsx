import React from 'react';
import { C } from '../constants';
import { fontFamily } from '../fonts';

export const PHONE_W = 390;
export const PHONE_H = 844;

/** iPhone-style mockup at native 390x844 points; scale it from the outside. */
export const DeviceFrame: React.FC<{ children: React.ReactNode; dark?: boolean; style?: React.CSSProperties }> = ({
  children, dark = false, style,
}) => (
  <div style={{
    width: PHONE_W + 24, height: PHONE_H + 24, padding: 12, borderRadius: 68, background: '#0B0F0E',
    boxShadow: '0 50px 90px rgba(7,23,19,0.35), 0 0 0 2px #2A302E inset', position: 'relative', ...style,
  }}>
    <div style={{
      width: PHONE_W, height: PHONE_H, borderRadius: 56, overflow: 'hidden', position: 'relative',
      background: dark ? '#071713' : C.canvas, fontFamily,
    }}>
      {children}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: 54, display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', padding: '4px 34px 0 40px', color: dark ? '#fff' : C.ink,
        fontSize: 16, fontWeight: 700, zIndex: 20, pointerEvents: 'none',
      }}>
        <span>9:41</span>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span style={{ display: 'flex', gap: 2, alignItems: 'flex-end' }}>
            {[5, 7, 9, 11].map((h) => <span key={h} style={{ width: 3, height: h, borderRadius: 1, background: 'currentColor' }} />)}
          </span>
          <span style={{ width: 24, height: 12, borderRadius: 4, border: '1.5px solid currentColor', padding: 1.5, opacity: 0.9 }}>
            <span style={{ display: 'block', width: '80%', height: '100%', borderRadius: 2, background: 'currentColor' }} />
          </span>
        </span>
      </div>
      <div style={{ position: 'absolute', top: 11, left: '50%', marginLeft: -62, width: 124, height: 36, borderRadius: 20, background: '#000', zIndex: 21 }} />
      <div style={{ position: 'absolute', bottom: 8, left: '50%', marginLeft: -68, width: 136, height: 5, borderRadius: 3, background: dark ? '#fff' : C.ink, opacity: 0.8, zIndex: 21 }} />
    </div>
  </div>
);
