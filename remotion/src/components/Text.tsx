import React from 'react';
import { C } from '../constants';
import { fontFamily } from '../fonts';

/** Opacity + slide driven by a 0..1 progress value (usually a spring). */
export const Reveal: React.FC<{ p: number; dy?: number; dx?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({
  p, dy = 26, dx = 0, children, style,
}) => (
  <div style={{ opacity: Math.min(1, p), transform: `translate(${(1 - p) * dx}px, ${(1 - p) * dy}px)`, ...style }}>
    {children}
  </div>
);

export const Kicker: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = C.teal }) => (
  <div style={{ fontFamily, fontSize: 24, fontWeight: 800, letterSpacing: 4, textTransform: 'uppercase', color }}>{children}</div>
);

export const Headline: React.FC<{ children: React.ReactNode; color?: string; size?: number }> = ({ children, color = C.ink, size = 84 }) => (
  <div style={{ fontFamily, fontSize: size, fontWeight: 800, lineHeight: 1.02, letterSpacing: -2.5, color }}>{children}</div>
);

export const Body: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = C.muted }) => (
  <div style={{ fontFamily, fontSize: 32, fontWeight: 500, lineHeight: 1.4, color, maxWidth: 720 }}>{children}</div>
);

export const Pill: React.FC<{ children: React.ReactNode; bg: string; color?: string; size?: number; style?: React.CSSProperties }> = ({
  children, bg, color = C.ink, size = 26, style,
}) => (
  <div style={{
    display: 'inline-flex', alignItems: 'center', gap: 10, fontFamily, fontSize: size, fontWeight: 700, color,
    background: bg, borderRadius: 999, padding: `${size * 0.45}px ${size * 0.9}px`, ...style,
  }}>{children}</div>
);

export const VrediLogo: React.FC<{ size?: number; color?: string }> = ({ size = 64, color = C.ink }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: size * 0.3 }}>
    <div style={{ width: size, height: size, borderRadius: size * 0.28, background: C.lime, display: 'grid', placeItems: 'center' }}>
      <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill={C.ink}>
        <path d="M13 2c.7 5.2 2.8 7.3 8 8-5.2.7-7.3 2.8-8 8-.7-5.2-2.8-7.3-8-8 5.2-.7 7.3-2.8 8-8z" />
        <path d="M5 15c.3 2.3 1.2 3.2 3.5 3.5-2.3.3-3.2 1.2-3.5 3.5-.3-2.3-1.2-3.2-3.5-3.5 2.3-.3 3.2-1.2 3.5-3.5z" />
      </svg>
    </div>
    <span style={{ fontFamily, fontSize: size * 0.92, fontWeight: 800, letterSpacing: -size * 0.03, color }}>Vredi</span>
  </div>
);
